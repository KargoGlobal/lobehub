import {
  actionableIssues,
  createShot,
  isBetterVerdict,
  SHOTS_MAX,
  SHOTS_MIN,
} from '@/libs/storyteller';
import type {
  StoryAudio,
  StoryBoard,
  StoryBoardOption,
  StoryBrief,
  StoryFinish,
  StoryProject,
  StoryShot,
  StoryShotState,
} from '@/libs/storyteller/types';
import { storytellerService } from '@/services/storyteller';

import type { StoryState, StoryStore } from './index';
import { createProject, endCardKey, shotState } from './plan';

const SAVE_DELAY_MS = 1200;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

type Set = (patch: Partial<StoryState> | ((s: StoryState) => Partial<StoryState>)) => void;
type ProjectPatch = (project: StoryProject) => Partial<StoryProject>;

/** Everything up to an approved storyboard: the project, its boards, stills and review. */
export class StoryEditing {
  protected readonly set: Set;
  protected readonly get: () => StoryStore;
  protected saveTimer?: ReturnType<typeof setTimeout>;
  protected saving: Promise<void> = Promise.resolve();

  constructor(set: Set, get: () => StoryStore) {
    this.set = set;
    this.get = get;
  }

  // ---------------------------------------------------------------- project

  setConfig = (config: StoryState['config']) => this.set({ config });
  setModels = (models: StoryState['models']) => this.set({ models });
  selectShot = (selectedShotId?: string) => this.set({ selectedShotId });

  protected load = (project?: StoryProject) => {
    this.set((s) => ({
      errors: {},
      jobs: {},
      key: s.key + 1,
      project,
      saveState: 'saved',
      selectedShotId: project?.board?.shots[0]?.id,
    }));
  };

  create = (patch?: Partial<StoryProject>) => this.load(createProject(patch));

  /**
   * Call before another project takes over. Waits for clips being ordered, since
   * those are paid for and must be on record. False if the work can't be saved.
   */
  protected leave = async (): Promise<boolean> => {
    await Promise.allSettled(this.ordering);
    await this.flush();
    return this.get().saveState !== 'error';
  };
  protected readonly ordering = new Set<Promise<unknown>>();

  /** Starts an empty project. False, and nothing changes, if the open one can't be saved. */
  startOver = async (): Promise<boolean> => {
    if (!(await this.leave())) return false;
    this.create();
    return true;
  };

  protected patch = (key: number, patch: ProjectPatch, save = true) => {
    const state = this.get();
    if (state.key !== key || !state.project) return;
    this.set({ project: { ...state.project, ...patch(state.project) } });
    if (save) this.queueSave();
  };

  protected queueSave = () => {
    clearTimeout(this.saveTimer);
    this.set({ saveState: 'saving' });
    this.saveTimer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
  };

  /** Saves run one after another, so the first one's id is there for the next. */
  flush = () => {
    clearTimeout(this.saveTimer);
    this.saving = this.saving.then(async () => {
      const { key, project, saveState } = this.get();
      if (!project || saveState === 'saved') return;
      // Nothing worth keeping yet.
      if (!project.id && !project.brief.text && !project.brief.photoUrl && !project.board) return;
      try {
        const { id } = await storytellerService.saveProject(project as any);
        if (!project.id) this.patch(key, () => ({ id }), false);
        // Anything typed while this was saving has queued its own save.
        const now = this.get();
        const unchanged =
          now.key === key && (now.project === project || (!project.id && now.project?.id === id));
        if (unchanged) this.set({ saveState: 'saved' });
      } catch (error) {
        console.error('[storyteller] save failed:', error);
        if (this.get().key === key) this.set({ saveState: 'error' });
      }
    });
    return this.saving;
  };

  /** Runs one step with its spinner and error; never throws. Resolves to whether it worked. */
  protected run = async (job: string, key: number, work: () => Promise<void>): Promise<boolean> => {
    // A step that outlived its project must not carry on in the next one.
    if (this.get().key !== key || this.get().jobs[job]) return false;
    this.set((s) => {
      const { [job]: _, ...errors } = s.errors;
      return { errors, jobs: { ...s.jobs, [job]: true } };
    });
    let failure: string | undefined;
    try {
      await work();
    } catch (error) {
      console.error(`[storyteller] ${job} failed:`, error);
      failure = messageOf(error);
    }
    if (this.get().key === key) {
      this.set((s) => {
        const { [job]: _, ...jobs } = s.jobs;
        return { errors: failure ? { ...s.errors, [job]: failure } : s.errors, jobs };
      });
    }
    return !failure;
  };

  // ---------------------------------------------------------------- edits

  editBrief = (patch: Partial<StoryBrief>) => {
    this.patch(this.get().key, (p) => ({ brief: { ...p.brief, ...patch } }));
    // What went wrong was about the brief as it was.
    this.set((s) => {
      const { describe: _, ...errors } = s.errors;
      return { errors };
    });
  };

  editProject = (
    patch: Partial<Pick<StoryProject, 'budgetUsd' | 'product' | 'quality' | 'title'>>,
  ) => this.patch(this.get().key, () => patch);

  editAudio = (patch: Partial<StoryAudio>) =>
    this.patch(this.get().key, (p) => ({ audio: { ...p.audio, ...patch }, finalUrl: undefined }));

  editFinish = (patch: Partial<StoryFinish>) =>
    this.patch(this.get().key, (p) => ({
      finalUrl: undefined,
      finish: { ...p.finish, ...patch },
    }));

  editBoard = (patch: Partial<StoryBoard>) =>
    this.patch(this.get().key, (p) =>
      p.board ? { board: { ...p.board, ...patch }, finalUrl: undefined } : {},
    );

  editShot = (id: string, patch: Partial<StoryShot>) =>
    this.editShots((shots) => shots.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  protected editShots = (edit: (shots: StoryShot[]) => StoryShot[]) =>
    this.patch(this.get().key, (p) => {
      if (!p.board) return {};
      const shots = edit(p.board.shots);
      return {
        board: {
          ...p.board,
          shots: shots.map((s, i) => (i === 0 ? { ...s, transitionIn: 'cut' } : s)),
        },
        finalUrl: undefined,
        // The review was of a different story.
        verdict: undefined,
      };
    });

  addShot = (afterId?: string) => {
    const { project } = this.get();
    if (!project?.board || project.board.shots.length >= SHOTS_MAX) return;
    const shot = createShot();
    this.editShots((shots) => {
      const at = shots.findIndex((s) => s.id === afterId);
      return at < 0 ? [...shots, shot] : [...shots.slice(0, at + 1), shot, ...shots.slice(at + 1)];
    });
    this.selectShot(shot.id);
  };

  removeShot = (id: string) => {
    const shots = this.get().project?.board?.shots ?? [];
    if (shots.length <= SHOTS_MIN) return;
    const at = shots.findIndex((s) => s.id === id);
    this.editShots((list) => list.filter((s) => s.id !== id));
    if (this.get().selectedShotId === id) this.selectShot((shots[at + 1] ?? shots[at - 1])?.id);
  };

  moveShot = (id: string, by: -1 | 1) =>
    this.editShots((shots) => {
      const from = shots.findIndex((s) => s.id === id);
      const to = from + by;
      if (from < 0 || to < 0 || to >= shots.length) return shots;
      const next = [...shots];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });

  protected patchShotState = (
    key: number,
    id: string,
    patch: (state: StoryShotState) => Partial<StoryShotState>,
    save = true,
  ) =>
    this.patch(
      key,
      (p) => {
        const state = shotState(p, id);
        return { shots: { ...p.shots, [id]: { ...state, ...patch(state) } } };
      },
      save,
    );

  pinRoute = (id: string, pinnedRoute?: StoryShotState['pinnedRoute']) =>
    this.patchShotState(this.get().key, id, () => ({ pinnedRoute }));

  selectTake = (id: string, selectedTakeId?: string) => {
    const { key } = this.get();
    this.patchShotState(key, id, () => ({ selectedTakeId }));
    this.patch(key, () => ({ finalUrl: undefined }));
  };

  setFrame = (id: string, frameUrl: string) => {
    const { key, project } = this.get();
    const text = project?.board?.shots.find((s) => s.id === id)?.frame;
    this.patchShotState(key, id, () => ({
      frameText: text,
      frameUploaded: true,
      frameUrl,
      selectedTakeId: undefined,
    }));
    this.patch(key, () => ({ finalUrl: undefined, verdict: undefined }));
  };

  // ---------------------------------------------------------------- boards

  /** Reads the brief, then has every kind of story directed side by side. */
  direct = async () => {
    const { config, key, project } = this.get();
    if (!config || !project) return;
    const { brief } = project;
    this.patch(key, (p) => ({
      board: undefined,
      options: config.archetypes.map((a) => ({ archetypeId: a.id })),
      shots: {},
      title: p.title || brief.text.trim().split(/[\n!.?]/)[0].slice(0, 60),
    }));
    const ok = await this.run('describe', key, async () => {
      const product = await storytellerService.describe({ brief });
      this.patch(key, () => ({ product }));
    });
    if (!ok) {
      this.patch(key, () => ({ options: [] }));
      return;
    }
    if (this.get().key !== key) return;
    await Promise.all(config.archetypes.map((a) => this.directOption(a.id)));
  };

  directOption = async (archetypeId: string): Promise<void> => {
    const { key, project } = this.get();
    // Closed before the photo was read, so there is nothing to direct from yet.
    if (!project?.product) return this.direct();
    const { brief, product } = project;
    const patchOption = (patch: Partial<StoryBoardOption>) =>
      this.patch(key, (p) => ({
        options: p.options.map((o) => (o.archetypeId === archetypeId ? { ...o, ...patch } : o)),
      }));
    await this.run(`option:${archetypeId}`, key, async () => {
      patchOption({ board: undefined, error: undefined, previewUrl: undefined });
      const board = await storytellerService.direct({ archetypeId, brief, product });
      patchOption({ board });
      // A missing picture shouldn't cost the person the board; it is drawn again when picked.
      try {
        const { url } = await storytellerService.drawFrame({
          aspectRatio: brief.aspectRatio,
          photoUrl: brief.photoUrl,
          product,
          shot: board.shots[0],
          styleBible: board.styleBible,
        });
        patchOption({ previewUrl: url });
      } catch (error) {
        console.error('[storyteller] preview still failed:', error);
      }
    });
  };

  pickOption = async (archetypeId: string) => {
    const { key, project } = this.get();
    const option = project?.options.find((o) => o.archetypeId === archetypeId);
    if (!option?.board) return;
    const first = option.board.shots[0];
    this.patch(key, (p) => ({
      archetypeId,
      board: option.board,
      finalUrl: undefined,
      // Shot ids belong to one board, so stills and clips made for it earlier are still right.
      shots:
        option.previewUrl && !p.shots[first.id]?.frameUrl
          ? {
              ...p.shots,
              [first.id]: { frameText: first.frame, frameUrl: option.previewUrl, takes: [] },
            }
          : p.shots,
      verdict: undefined,
    }));
    this.selectShot(first.id);
    await this.drawMissingFrames();
    if (this.get().key === key) await this.review();
  };

  /** Back to the options; the picked board keeps any edits made to it. */
  backToOptions = () =>
    this.patch(this.get().key, (p) => ({
      board: undefined,
      options: p.options.map((o) =>
        o.archetypeId === p.archetypeId ? { ...o, board: p.board } : o,
      ),
    }));

  /** Back to the photo and text, to have new boards directed from them. */
  backToBrief = () => this.patch(this.get().key, () => ({ options: [] }));

  // ---------------------------------------------------------------- frames

  /** Another shot's still to match people and place to: the first one that has any. */
  protected styleReference = (project: StoryProject, exceptId: string) =>
    project.board?.shots
      .filter((s) => s.id !== exceptId)
      .map((s) => shotState(project, s.id).frameUrl)
      .find(Boolean);

  drawFrame = async (id: string, correction?: string): Promise<boolean> => {
    const { key, project } = this.get();
    const shot = project?.board?.shots.find((s) => s.id === id);
    if (!project?.board || !shot?.frame.trim()) return false;
    return this.run(`frame:${id}`, key, async () => {
      const { url } = await storytellerService.drawFrame({
        aspectRatio: project.brief.aspectRatio,
        correction,
        photoUrl: project.brief.photoUrl,
        product: project.product,
        shot: { beat: shot.beat, frame: shot.frame },
        styleBible: project.board!.styleBible,
        styleReferenceUrl: this.styleReference(project, id),
      });
      this.patchShotState(key, id, () => ({
        frameText: shot.frame,
        frameUploaded: undefined,
        frameUrl: url,
        // The old clip starts from the old picture.
        selectedTakeId: undefined,
      }));
      this.patch(key, () => ({ finalUrl: undefined, verdict: undefined }));
    });
  };

  drawMissingFrames = async () => {
    const pending = () => {
      const { project } = this.get();
      if (!project?.board) return [];
      return project.board.shots.filter(
        (s) => s.frame.trim() && !shotState(project, s.id).frameUrl,
      );
    };
    const { key, project } = this.get();
    // The first still sets the look the others are matched to, so it goes alone.
    const first = pending()[0];
    if (first && project && !this.styleReference(project, first.id)) {
      await this.drawFrame(first.id);
      if (this.get().key !== key) return;
    }
    await Promise.all(pending().map((s) => this.drawFrame(s.id)));
  };

  drawEndCard = async (): Promise<boolean> => {
    const { key, project } = this.get();
    const photoUrl = project?.brief.photoUrl;
    if (!project || !photoUrl) return true;
    return this.run('endCard', key, async () => {
      const { url } = await storytellerService.drawEndCard({
        aspectRatio: project.brief.aspectRatio,
        color: project.finish.endCardColor,
        photoUrl,
        product: project.product,
      });
      this.patch(key, (p) => ({
        finalUrl: undefined,
        finish: { ...p.finish, endCardFor: endCardKey(project), endCardUrl: url },
      }));
    });
  };

  // ---------------------------------------------------------------- review

  protected frameUrls = (project: StoryProject) =>
    (project.board?.shots ?? []).map((s) => shotState(project, s.id).frameUrl);

  review = async () => {
    const { key, project } = this.get();
    const urls = project ? this.frameUrls(project) : [];
    if (!project?.board || urls.length === 0 || urls.some((u) => !u)) return;
    const { board } = project;
    await this.run('review', key, async () => {
      const verdict = await storytellerService.judge({ board, frameUrls: urls as string[] });
      this.patch(key, (p) => (p.board === board ? { verdict } : {}));
    });
  };

  /**
   * Rewrites what the review found, redraws only the stills whose text changed,
   * reviews again, and keeps the new version only if it scores better.
   */
  fixIssues = async (): Promise<'kept' | 'improved' | undefined> => {
    const { key, project } = this.get();
    const { archetypeId, board, brief, product, verdict } = project ?? {};
    const issues = actionableIssues(verdict);
    if (!project || !archetypeId || !board || !brief || !product || issues.length === 0) return;
    let outcome: 'kept' | 'improved' | undefined;
    await this.run('fix', key, async () => {
      const revised = await storytellerService.revise({
        archetypeId,
        board,
        brief,
        issues,
        product,
      });
      const old = new Map(board.shots.map((s) => [s.id, s]));
      const changed = revised.shots.filter((s) => old.get(s.id)?.frame !== s.frame);
      const kept = revised.shots.find((s) => !changed.includes(s));
      const redrawn = new Map<string, { frameText: string; frameUrl: string }>();
      const redraw = async (shot: StoryShot, styleReferenceUrl?: string) => {
        const { url } = await storytellerService.drawFrame({
          aspectRatio: brief.aspectRatio,
          photoUrl: brief.photoUrl,
          product,
          shot: { beat: shot.beat, frame: shot.frame },
          styleBible: revised.styleBible,
          styleReferenceUrl,
        });
        redrawn.set(shot.id, { frameText: shot.frame, frameUrl: url });
        return url;
      };
      // With no untouched still to match, the first redrawn one sets the look and goes alone.
      const alone = kept ? [] : changed.slice(0, 1);
      let reference = kept && shotState(project, kept.id).frameUrl;
      for (const shot of alone) reference = await redraw(shot);
      await Promise.all(changed.slice(alone.length).map((shot) => redraw(shot, reference)));
      const frameUrls = revised.shots.map(
        (s) => redrawn.get(s.id)?.frameUrl ?? shotState(project, s.id).frameUrl!,
      );
      const next = await storytellerService.judge({ board: revised, frameUrls });
      if (!isBetterVerdict(next, verdict!)) {
        outcome = 'kept';
        return;
      }
      this.patch(key, (p) => {
        // Edited by hand meanwhile: the person's version wins.
        if (p.board !== board) {
          outcome = 'kept';
          return {};
        }
        outcome = 'improved';
        const shots = { ...p.shots };
        for (const [id, frame] of redrawn) {
          shots[id] = {
            ...shotState(p, id),
            ...frame,
            frameUploaded: undefined,
            selectedTakeId: undefined,
          };
        }
        return { board: revised, finalUrl: undefined, shots, verdict: next };
      });
    });
    return outcome;
  };
}
