import { nanoid } from 'nanoid';

import { buildClipParams, type ClipQuote, motionPrompt, routePrompt } from '@/libs/storyteller';
import type { StoryTake } from '@/libs/storyteller/types';
import { finalCutService } from '@/services/finalCut';
import { generationService } from '@/services/generation';
import { generationTopicService } from '@/services/generationTopic';
import { storytellerService } from '@/services/storyteller';
import { videoService } from '@/services/video';
import { voiceService } from '@/services/voice';
import { AsyncTaskStatus, type IAsyncTaskError } from '@/types/asyncTask';

import { LOGO_BOX, renderText, toBase64 } from '../overlays';
import { StoryEditing } from './editing';
import { endCardKey, layoutSpot, quoteShots, selectedTake, shotState, voiceKey } from './plan';

export const VOICE_MODEL = 'elevenlabs/tts/eleven-v4';
export const MUSIC_MODEL = 'fal-ai/elevenlabs/music';

const POLL_MS = 5000;
/** One automatic second try per shot; after that a person should look at it. */
const MAX_AUTO_REPAIRS = 1;

/** Links by file id keep working; storage links can expire. */
export const fileUrl = (fileId: string) => `${window.location.origin}/f/${fileId}`;

const readDuration = (url: string) =>
  new Promise<number>((resolve, reject) => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', () => resolve(audio.duration), { once: true });
    audio.addEventListener('error', () => reject(new Error('Audio could not be read')), {
      once: true,
    });
    audio.src = url;
  });

/** Adds what costs real money: voice, music, clips and the finished cut. */
export class StoryActions extends StoryEditing {
  open = async (id: string) => {
    if (this.get().project?.id === id) return;
    if (!(await this.leave())) throw new Error('Not saved');
    this.load(await storytellerService.getProject(id));
    this.resume();
  };

  /** Picks clips up where a closed tab left them, and renews links to finished ones. */
  protected resume = () => {
    const { key, project } = this.get();
    if (!project) return;
    for (const [shotId, state] of Object.entries(project.shots)) {
      for (const take of state.takes) {
        if (take.status === 'processing') {
          void this.run(`clip:${shotId}`, key, async () => {
            await this.follow(key, shotId, take);
          });
        } else if (take.status === 'success') {
          void generationService
            .getGenerationStatus(take.generationId, take.asyncTaskId)
            .then(({ generation }) => {
              const url = generation?.asset?.url;
              if (url) this.patchTake(key, shotId, take.id, { url }, false);
            })
            .catch(() => undefined);
        }
      }
    }
  };

  // ---------------------------------------------------------------- sound

  makeVoice = async (): Promise<boolean> => {
    const { key, project } = this.get();
    const text = project?.board?.voiceover.trim();
    if (!project || !text) return true;
    return this.run('voice', key, async () => {
      const voiceFor = voiceKey(project);
      const { fileId } = await voiceService.generate({
        kind: 'speech',
        model: VOICE_MODEL,
        params: {},
        provider: 'fal',
        text,
        voice: project.audio.voice,
      });
      const voiceUrl = fileUrl(fileId);
      const [voiceDurationSec, words] = await Promise.all([
        readDuration(voiceUrl),
        // Captions fall back to even spacing without word timings.
        storytellerService.transcribe(voiceUrl).catch(() => []),
      ]);
      this.patch(key, (p) => ({
        audio: { ...p.audio, voiceDurationSec, voiceFor, voiceUrl, words },
        finalUrl: undefined,
      }));
    });
  };

  makeMusic = async (): Promise<boolean> => {
    const { config, key, project } = this.get();
    const style = config?.music.find((m) => m.id === project?.board?.musicId);
    if (!project || !style) return true;
    return this.run('music', key, async () => {
      const { fileId } = await voiceService.generate({
        kind: 'music',
        model: MUSIC_MODEL,
        params: {
          instrumental: true,
          lengthMs: Math.ceil(layoutSpot(project).timeline.totalSeconds + 1) * 1000,
        },
        provider: 'fal',
        text: style.prompt,
      });
      this.patch(key, (p) => ({
        audio: { ...p.audio, musicFor: style.id, musicUrl: fileUrl(fileId) },
        finalUrl: undefined,
      }));
    });
  };

  // ---------------------------------------------------------------- clips

  /** What is left to spend. Clips that failed were still quoted, so they count. */
  protected room = () => {
    const { project } = this.get();
    return project ? project.budgetUsd - project.spentUsd : 0;
  };

  protected quotes = () => {
    const { models, project } = this.get();
    return project ? quoteShots(project, models, layoutSpot(project)) : {};
  };

  /** Lets the router choose models for shots nobody has pinned. Prices alone decide if it can't. */
  routeShots = async (ids: string[]) => {
    const { key, project } = this.get();
    if (!project?.board || project.quality === 'draft') return;
    const quotes = this.quotes();
    const open = project.board.shots
      .filter((s) => ids.includes(s.id) && !quotes[s.id]?.isPinned)
      .map((shot) => ({ quotes: quotes[shot.id]?.options ?? [], shot }))
      .filter((s) => s.quotes.length > 1);
    if (open.length === 0) return;
    const budget = this.room();
    await this.run('route', key, async () => {
      const routes = await storytellerService.route(routePrompt(open, budget));
      const picks = open.map(({ quotes: options, shot }, i) => {
        const pick = routes.find((r) => r.shot === i + 1);
        const quote = pick && options[pick.option];
        return quote ? { quote, reason: pick.reason, shot } : undefined;
      });
      const total = picks.reduce((sum, p) => sum + (p?.quote.cost ?? 0), 0);
      if (total > budget) throw new Error('Routed over budget');
      for (const p of picks) {
        if (!p) continue;
        const { id: model, provider } = p.quote.model;
        this.patchShotState(key, p.shot.id, () => ({
          route: { model, provider, reason: p.reason },
        }));
      }
    });
    // Defaults cover for a failed routing, so it is not something to show.
    this.set((s) => {
      const { route: _, ...errors } = s.errors;
      return { errors };
    });
  };

  /** Generates clips for these shots (default: every shot without one). */
  makeClips = async (ids?: string[]) => {
    const { key, project } = this.get();
    if (!project?.board) return;
    const wanted =
      ids ??
      project.board.shots
        .filter((s) => {
          const state = shotState(project, s.id);
          return state.frameUrl && !selectedTake(state);
        })
        .map((s) => s.id);
    if (wanted.length === 0) return;
    await this.routeShots(wanted);
    if (this.get().key !== key) return;
    await Promise.all(
      wanted.map((id) => this.run(`clip:${id}`, key, () => this.makeClip(key, id))),
    );
    await this.flush();
  };

  protected topic = async (key: number): Promise<string> => {
    const { project } = this.get();
    if (project?.topicId) return project.topicId;
    this.creatingTopic ??= generationTopicService
      .createTopic('video', undefined, project?.title || 'Storyteller')
      .finally(() => {
        this.creatingTopic = undefined;
      });
    const topicId = await this.creatingTopic;
    this.patch(key, () => ({ topicId }));
    return topicId;
  };
  protected creatingTopic?: Promise<string>;

  protected makeClip = async (key: number, shotId: string) => {
    const made: string[] = [];
    try {
      await this.makeUsableClip(key, shotId, made);
    } finally {
      // Redrawing the still took the first clip out of the cut. With no better one, it goes back.
      this.patchShotState(key, shotId, (s) => {
        const last = s.takes.findLast((t) => made.includes(t.id) && t.status === 'success');
        return s.selectedTakeId || !last ? {} : { selectedTakeId: last.id };
      });
    }
  };

  protected makeUsableClip = async (key: number, shotId: string, made: string[]) => {
    let quote = this.quotes()[shotId]?.quote;
    let motion: string | undefined;
    for (let attempt = 0; attempt <= MAX_AUTO_REPAIRS; attempt++) {
      if (!quote) throw new Error('No enabled video model can make a shot this long');
      const order = this.submit(key, shotId, quote, motion);
      this.ordering.add(order);
      const take = await order.finally(() => this.ordering.delete(order));
      made.push(take.id);
      const done = await this.follow(key, shotId, take);
      if (!done?.check || done.check.usable || attempt === MAX_AUTO_REPAIRS) return;

      const { repair, revisedText } = done.check;
      const { project } = this.get();
      if (this.get().key !== key || !project) return;
      if (repair === 'frame') {
        if (shotState(project, shotId).frameUploaded) return;
        if (!(await this.drawFrame(shotId, revisedText || done.check.issues.join(' ')))) return;
      } else if (repair === 'model') {
        const current = quote;
        const options = this.quotes()[shotId]?.options ?? [];
        // A different model, stepping up in price before stepping down.
        quote =
          options.find((q) => q.cost > current.cost && q.cost <= this.room()) ??
          options.findLast((q) => q.cost < current.cost);
      } else if (revisedText) motion = revisedText;
      if (!quote || quote.cost > this.room()) return;
    }
  };

  protected submit = async (
    key: number,
    shotId: string,
    quote: ClipQuote,
    motion?: string,
  ): Promise<StoryTake> => {
    const { config, project } = this.get();
    const shot = project?.board?.shots.find((s) => s.id === shotId);
    const frameUrl = project && shotState(project, shotId).frameUrl;
    if (this.get().key !== key || !shot || !frameUrl) throw new Error('This shot has no still yet');
    if (quote.cost > this.room() + 1e-6) throw new Error('OVER_BUDGET');

    // Reserved before the request, so parallel shots can't spend the same dollar.
    this.patch(key, (p) => ({ spentUsd: p.spentUsd + quote.cost }));
    try {
      const generationTopicId = await this.topic(key);
      const result = await videoService.createVideo({
        generationTopicId,
        model: quote.model.id,
        params: buildClipParams(quote, {
          aspectRatio: project.brief.aspectRatio,
          frameUrl,
          prompt: motionPrompt({ motion: motion ?? shot.motion }, { motion: config?.motion ?? '' }),
        }) as any,
        provider: quote.model.provider,
      });
      const generation = result.data?.generations?.[0];
      const { asyncTaskId, id: generationId } = generation ?? {};
      if (!generationId || !asyncTaskId) throw new Error('The video model did not accept this shot');
      const take: StoryTake = {
        asyncTaskId,
        cost: quote.cost,
        generationId,
        id: nanoid(8),
        model: quote.model.id,
        provider: quote.model.provider,
        seconds: quote.seconds,
        status: 'processing',
      };
      this.patchShotState(key, shotId, (s) => ({ takes: [...s.takes, take] }));
      // Paid for from here on, so it is saved at once rather than on the timer.
      void this.flush();
      return take;
    } catch (error) {
      this.patch(key, (p) => ({ spentUsd: Math.max(0, p.spentUsd - quote.cost) }));
      throw error;
    }
  };

  protected patchTake = (
    key: number,
    shotId: string,
    takeId: string,
    patch: Partial<StoryTake>,
    save = true,
  ) =>
    this.patchShotState(
      key,
      shotId,
      (s) => ({ takes: s.takes.map((t) => (t.id === takeId ? { ...t, ...patch } : t)) }),
      save,
    );

  /** Waits for a clip, looks at it, and puts it in the cut if it is usable. */
  protected follow = async (key: number, shotId: string, take: StoryTake): Promise<StoryTake | undefined> => {
    let misses = 0;
    let url: string | undefined;
    while (this.get().key === key) {
      try {
        const result = await generationService.getGenerationStatus(
          take.generationId,
          take.asyncTaskId,
        );
        misses = 0;
        if (result.status === AsyncTaskStatus.Error) {
          const body = result.error?.body;
          const error = (typeof body === 'string' ? body : body?.detail) || 'Generation failed';
          this.patchTake(key, shotId, take.id, { error, status: 'error' });
          throw new Error(error);
        }
        if (result.status === AsyncTaskStatus.Success) {
          url = result.generation?.asset?.url ?? undefined;
          break;
        }
      } catch (error) {
        const failed = this.findTake(shotId, take.id)?.status === 'error';
        // A dropped connection is not a failed clip.
        if (failed || ++misses > 5) throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
    const { project } = this.get();
    const shot = project?.board?.shots.find((s) => s.id === shotId);
    if (this.get().key !== key || !project || !shot) return;
    this.patchTake(key, shotId, take.id, { status: 'success', url });

    const frameUrl = shotState(project, shotId).frameUrl;
    const usedSeconds =
      layoutSpot(project).timeline.shots.find((s) => s.id === shotId)?.clipSeconds ??
      shot.durationSec;
    // An unchecked clip is still a clip: a failed check leaves the call to the person.
    const check = frameUrl
      ? await storytellerService
          .checkTake({
            frameUrl,
            generationId: take.generationId,
            product: project.product,
            shot,
            usedSeconds,
          })
          .catch((error) => {
            console.error('[storyteller] take check failed:', error);
            return undefined;
          })
      : undefined;
    if (check) this.patchTake(key, shotId, take.id, { check });
    this.patchShotState(key, shotId, (s) => {
      const current = s.takes.find((t) => t.id === s.selectedTakeId);
      const better = !current?.url || !check || check.usable || !current.check?.usable;
      return better ? { selectedTakeId: take.id } : {};
    });
    this.patch(key, () => ({ finalUrl: undefined }));
    return this.findTake(shotId, take.id);
  };

  protected findTake = (shotId: string, takeId: string) => {
    const { project } = this.get();
    return project ? shotState(project, shotId).takes.find((t) => t.id === takeId) : undefined;
  };

  // ---------------------------------------------------------------- finish

  /** Everything still missing (voice, music, end card, clips), then the cut. */
  produce = async () => {
    const { key, project } = this.get();
    if (!project?.board) return;
    // Clips cost the most, so they wait until the rest is known to work.
    const ready = await Promise.all([this.prepareSound(), this.prepareEndCard()]);
    if (ready.includes(false) || this.get().key !== key) return;
    await this.makeClips();
    if (this.get().key !== key) return;
    const now = this.get().project;
    if (now?.board?.shots.every((s) => selectedTake(shotState(now, s.id)))) await this.finish();
  };

  protected prepareSound = async (): Promise<boolean> => {
    const { project } = this.get();
    if (!project) return true;
    const { audio, board } = project;
    const made = await Promise.all([
      (audio.voiceUrl && audio.voiceFor === voiceKey(project)) || this.makeVoice(),
      (audio.musicUrl && audio.musicFor === board?.musicId) || this.makeMusic(),
    ]);
    return made.every(Boolean);
  };

  protected prepareEndCard = async (): Promise<boolean> => {
    const { project } = this.get();
    if (!project || project.finish.endCardFor === endCardKey(project)) return true;
    return this.drawEndCard();
  };

  /** Cuts the spot from what is there. Shots without a clip hold their still. */
  finish = async () => {
    const { key } = this.get();
    await Promise.all([this.prepareSound(), this.prepareEndCard()]);
    const { project } = this.get();
    if (!project?.board || this.get().key !== key) return;
    const { board, brief, finish } = project;
    await this.run('finish', key, async () => {
      const { captions, timeline, voice } = layoutSpot(project);
      const { endCard, totalSeconds } = timeline;
      const text = (
        content: string,
        role: 'caption' | 'message' | 'tagline',
        start: number,
        end: number,
      ) => {
        const overlay = renderText(content, role, brief.aspectRatio, finish.endCardColor);
        if (!overlay) return [];
        const { src, ...box } = overlay;
        return [{ ...box, end, png: toBase64(src), start }];
      };
      const hasVoice = project.audio.voiceUrl && project.audio.voiceFor === voiceKey(project);
      const { taskId } = await storytellerService.finish({
        aspectRatio: brief.aspectRatio,
        clips: board.shots.map((shot, i) => {
          const state = shotState(project, shot.id);
          const take = selectedTake(state);
          return {
            clipSeconds: timeline.shots[i].clipSeconds,
            generationId: take?.generationId,
            start: timeline.shots[i].start,
            stillUrl: take ? undefined : state.frameUrl,
            transition: shot.transitionIn,
          };
        }),
        ctvLoudness: finish.ctvLoudness,
        endCard: {
          color: finish.endCardColor,
          imageUrl: finish.endCardFor === endCardKey(project) ? finish.endCardUrl : undefined,
          seconds: endCard.seconds,
          start: endCard.start,
        },
        musicUrl: project.audio.musicFor === board.musicId ? project.audio.musicUrl : undefined,
        overlays: [
          ...text(finish.message, 'message', 0, endCard.start),
          ...captions.flatMap((c) => text(c.text, 'caption', c.start, c.end)),
          ...text(board.tagline, 'tagline', endCard.start + 0.4, totalSeconds + 1),
          ...(finish.showLogo && brief.brand?.logoUrl
            ? [
                {
                  ...LOGO_BOX,
                  end: totalSeconds + 1,
                  start: endCard.start + 0.4,
                  url: brief.brand.logoUrl,
                },
              ]
            : []),
        ],
        voice: hasVoice ? { tempo: voice.tempo, url: project.audio.voiceUrl! } : undefined,
      });
      const result = await finalCutService.pollUntilDone(taskId);
      if (result.status !== AsyncTaskStatus.Success || !result.url) {
        const { body } = (result.error ?? {}) as Partial<IAsyncTaskError>;
        throw new Error((typeof body === 'string' ? body : body?.detail) || 'Export failed');
      }
      this.patch(key, () => ({ finalUrl: result.url }));
    });
    await this.flush();
  };

  /** What the missing clips will cost, for the budget line. */
  estimate = () => {
    const { jobs, models, project } = this.get();
    if (!project?.board) return { missing: 0, total: 0 };
    const quotes = quoteShots(project, models, layoutSpot(project));
    // A clip being made is already paid for.
    const missing = project.board.shots.filter(
      (s) => !jobs[`clip:${s.id}`] && !selectedTake(shotState(project, s.id)),
    );
    return {
      missing: missing.length,
      total: missing.reduce((sum, s) => sum + (quotes[s.id]?.quote?.cost ?? 0), 0),
    };
  };
}

