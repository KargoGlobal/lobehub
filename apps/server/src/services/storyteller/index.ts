import { type LobeChatDatabase } from '@lobechat/database';
import { LOBE_DEFAULT_MODEL_LIST } from 'model-bank';
import { nanoid } from 'nanoid';
import { z } from 'zod';

import {
  beatsFor,
  BOARD_SCHEMA,
  describePrompt,
  type DirectInput,
  directPrompt,
  findBoardProblems,
  framePrompt,
  hasRightBeats,
  judgePrompt,
  normalizeBoard,
  PRODUCT_SCHEMA,
  retryPrompt,
  revisePrompt,
  ROUTE_SCHEMA,
  scoreVerdict,
  STORY_BAD_ANSWER,
  STORY_PHOTO_SHOWS_FACE,
  TAKE_SCHEMA,
  takePrompt,
  VERDICT_SCHEMA,
} from '@/libs/storyteller';
import type {
  StoryBoard,
  StoryBrief,
  StoryIssue,
  StoryProduct,
  StoryShot,
  StoryTakeCheck,
  StoryVerdict,
  StoryWord,
} from '@/libs/storyteller/types';
import { initModelRuntimeFromDB } from '@/server/modules/ModelRuntime';
import { AiGenerationService } from '@/server/services/aiGeneration';
import { FileService, getFileProxyUrl } from '@/server/services/file';
import { getProviderUrlForKey } from '@/server/services/generation/providerUrl';

import { makeRoomForText } from './endCard';
import { loadDirectionPack } from './pack';
import { resolveStoryRole, STORY_ROLE_DEFAULTS, type StoryModelRef, type StoryRole } from './roles';
import {
  directedBoardSchema,
  productSchema,
  reviewSchema,
  routesSchema,
  takeCheckSchema,
} from './schema';
import { SpotService } from './spot';

interface AskInput<T extends z.ZodTypeAny> {
  /** Provider-fetchable URLs or data URIs. */
  images?: string[];
  parse: T;
  prompt: string;
  role: StoryRole;
  schema: { name: string; schema: unknown };
  system?: string;
}

export interface DrawFrameInput {
  aspectRatio: StoryBrief['aspectRatio'];
  correction?: string;
  model?: StoryModelRef;
  photoUrl?: string;
  product?: StoryProduct;
  shot: Pick<StoryShot, 'beat' | 'frame'>;
  styleBible: string;
  /** An approved still from the same spot, to hold people and place steady. */
  styleReferenceUrl?: string;
}

/** Runtimes throw plain objects; without this the person would see an empty message. */
const toError = (error: unknown): Error => {
  if (error instanceof z.ZodError) return new Error(STORY_BAD_ANSWER);
  if (error instanceof Error) return error;
  const { error: inner, errorType } = (error ?? {}) as {
    error?: { message?: string };
    errorType?: string;
  };
  if (errorType === 'InvalidProviderAPIKey') return new Error(errorType);
  return new Error(inner?.message || String(errorType || 'The model request failed'));
};

/** One method per step. Each is short enough for a request, so a reload loses at most one. */
export class StorytellerService {
  private readonly ai: AiGenerationService;
  private readonly fileService: FileService;

  constructor(
    private readonly db: LobeChatDatabase,
    private readonly userId: string,
    private readonly workspaceId?: string,
  ) {
    this.ai = new AiGenerationService(db, userId, workspaceId);
    this.fileService = new FileService(db, userId, workspaceId);
  }

  getPack = () => loadDirectionPack(this.fileService);

  /** Providers the planning steps need that this person has no key for. */
  missingProviders = async (): Promise<string[]> => {
    const roles = Object.keys(STORY_ROLE_DEFAULTS) as StoryRole[];
    const providers = [...new Set(roles.map((role) => resolveStoryRole(role).provider))];
    const missing = await Promise.all(
      providers.map(async (provider) => {
        try {
          await initModelRuntimeFromDB(this.db, this.userId, provider, this.workspaceId);
          return [];
        } catch (error) {
          if ((error as { errorType?: string })?.errorType === 'InvalidProviderAPIKey') {
            return [provider];
          }
          throw error;
        }
      }),
    );
    return missing.flat();
  };

  /**
   * Only this app's own `/f/{id}` files are accepted, so a request can't point
   * the server, or a provider acting for it, at anything else in the bucket.
   */
  resolveFileKey = async (url: string): Promise<string> => {
    const { pathname } = new URL(url, 'http://local');
    const key = pathname.startsWith('/f/')
      ? await this.fileService.getKeyFromFullUrl(new URL(url, 'http://local').toString())
      : null;
    if (!key) throw new Error('This file is not stored in this app');
    return key;
  };

  private toProviderUrl = async (url: string) =>
    getProviderUrlForKey(this.fileService, await this.resolveFileKey(url));

  /** Structured call with one retry, for the odd answer that isn't valid JSON. */
  private async ask<T extends z.ZodTypeAny>(input: AskInput<T>): Promise<z.infer<T>> {
    const { model, provider } = resolveStoryRole(input.role);
    const messages = [
      ...(input.system ? [{ content: input.system, role: 'system' as const }] : []),
      {
        content: [
          { text: input.prompt, type: 'text' as const },
          ...(input.images ?? []).map((url) => ({
            image_url: { url },
            type: 'image_url' as const,
          })),
        ],
        role: 'user' as const,
      },
    ];
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const answer = await this.ai.generateObject({
          messages: messages as any,
          model,
          provider,
          schema: input.schema as any,
        });
        return input.parse.parse(answer);
      } catch (error) {
        lastError = error;
        console.error(`[storyteller] ${input.role} attempt ${attempt + 1} failed:`, error);
      }
    }
    throw toError(lastError);
  }

  async describe(brief: StoryBrief): Promise<StoryProduct> {
    const { showsFace, ...product } = await this.ask({
      images: brief.photoUrl ? [await this.toProviderUrl(brief.photoUrl)] : [],
      parse: productSchema.extend({ showsFace: z.boolean() }),
      prompt: describePrompt(brief),
      role: 'watcher',
      schema: PRODUCT_SCHEMA,
    });
    // Every shot is redrawn from this photo, so a face in it would be too.
    if (brief.photoUrl && showsFace) throw new Error(STORY_PHOTO_SHOWS_FACE);
    return product;
  }

  private async directInput(
    brief: StoryBrief,
    product: StoryProduct,
    archetypeId: string,
  ): Promise<DirectInput> {
    const pack = await this.getPack();
    const archetype = pack.archetypes.find((a) => a.id === archetypeId);
    if (!archetype) throw new Error(`Unknown kind of story: ${archetypeId}`);
    return { archetype, beats: beatsFor(archetype, brief.lengthSec), brief, pack, product };
  }

  /** Validate, retry once with the problems spelled out, keep a near miss with the right beats. */
  private async directUntilValid(input: DirectInput, prompt: string, keepIds?: string[]) {
    const rules = {
      beats: input.beats,
      lengthSec: input.brief.lengthSec,
      musicIds: input.pack.music.map((m) => m.id),
    };
    const photo = input.brief.photoUrl ? [await this.toProviderUrl(input.brief.photoUrl)] : [];
    let nearMiss: StoryBoard | undefined;
    let next = prompt;
    for (let attempt = 0; attempt < 2; attempt++) {
      const raw = await this.ask({
        images: photo,
        parse: directedBoardSchema,
        prompt: next,
        role: 'director',
        schema: BOARD_SCHEMA,
        system: input.pack.director,
      });
      const board: StoryBoard = {
        ...raw,
        shots: raw.shots.map((shot) => ({ ...shot, id: nanoid(8) })),
      };
      const problems = findBoardProblems(board, rules);
      if (problems.length === 0) return normalizeBoard(board, rules, keepIds);
      if (hasRightBeats(board, input.beats)) nearMiss = board;
      next = prompt + retryPrompt(problems);
    }
    if (!nearMiss) throw new Error('The director could not make a storyboard with the right shots');
    return normalizeBoard(nearMiss, rules, keepIds);
  }

  async direct(brief: StoryBrief, product: StoryProduct, archetypeId: string) {
    const input = await this.directInput(brief, product, archetypeId);
    return this.directUntilValid(input, directPrompt(input));
  }

  async revise(
    brief: StoryBrief,
    product: StoryProduct,
    archetypeId: string,
    board: StoryBoard,
    issues: StoryIssue[],
  ) {
    const input = await this.directInput(brief, product, archetypeId);
    // The person may have added, dropped or reordered shots: hold the revision to their board.
    input.beats = board.shots.map((shot) => shot.beat);
    return this.directUntilValid(
      input,
      revisePrompt(input, board, issues),
      board.shots.map((shot) => shot.id),
    );
  }

  async judge(board: StoryBoard, frameUrls: string[]): Promise<StoryVerdict> {
    const pack = await this.getPack();
    return scoreVerdict(
      await this.ask({
        images: await Promise.all(frameUrls.map(this.toProviderUrl)),
        parse: reviewSchema,
        prompt: judgePrompt(board, pack),
        role: 'judge',
        schema: VERDICT_SCHEMA,
        system: pack.judge,
      }),
    );
  }

  /** Sends only what the image model's card declares, like the video side does. */
  private async createStill(
    ref: StoryModelRef,
    prompt: string,
    aspectRatio: StoryBrief['aspectRatio'],
    imageUrls: string[],
  ): Promise<string> {
    const card = LOBE_DEFAULT_MODEL_LIST.find(
      (m) => m.id === ref.model && m.providerId === ref.provider,
    );
    const declared = (card as { parameters?: Record<string, any> } | undefined)?.parameters;
    const params: Record<string, unknown> = { prompt };
    if (!declared || declared.aspectRatio?.enum?.includes(aspectRatio)) {
      params.aspectRatio = aspectRatio;
    }
    if (declared?.resolution?.default) params.resolution = declared.resolution.default;
    if (imageUrls.length > 0 && (!declared || declared.imageUrls)) {
      params.imageUrls = imageUrls.slice(0, declared?.imageUrls?.maxCount ?? imageUrls.length);
    }

    const runtime = await initModelRuntimeFromDB(
      this.db,
      this.userId,
      ref.provider,
      this.workspaceId,
    );
    const result = await runtime
      .createImage({ model: ref.model, params: params as any })
      .catch((error) => {
        throw toError(error);
      });
    if (!result?.imageUrl) throw new Error('The image model returned no picture');

    const { fileId } = await this.fileService.uploadFromUrl(
      result.imageUrl,
      `generations/storyteller/still_${nanoid()}.png`,
    );
    // Projects are reopened days later, so never hand out a link that expires.
    return getFileProxyUrl(fileId);
  }

  async drawFrame(input: DrawFrameInput): Promise<string> {
    const pack = await this.getPack();
    const useStyle = Boolean(input.styleReferenceUrl);
    // A picture of the product would put it in the one shot it must stay out of.
    const usePhoto = Boolean(input.photoUrl) && input.shot.beat !== 'problem';
    const images = await Promise.all(
      [usePhoto && input.photoUrl, useStyle && input.styleReferenceUrl]
        .filter((url): url is string => Boolean(url))
        .map(this.toProviderUrl),
    );
    return this.createStill(
      input.model ?? resolveStoryRole('frame'),
      framePrompt({
        board: { styleBible: input.styleBible },
        correction: input.correction,
        hasPhoto: usePhoto,
        hasStyleReference: useStyle,
        pack,
        product: input.product,
        shot: input.shot,
      }),
      input.aspectRatio,
      images,
    );
  }

  async drawEndCard(input: {
    aspectRatio: StoryBrief['aspectRatio'];
    color: string;
    model?: StoryModelRef;
    photoUrl: string;
    product?: StoryProduct;
  }): Promise<string> {
    const url = await this.createStill(
      input.model ?? resolveStoryRole('frame'),
      `Studio pack shot of the product in the reference image${input.product ? ` (${input.product.name}: ${input.product.look})` : ''}. Keep its shape, proportions, colours and label exactly as they are.
The whole product stands upright, centred, in the upper 60% of the picture, about half the picture high, with a soft contact shadow. The background is one seamless, even ${input.color} surface from edge to edge, with nothing else on it. The lower third is empty background. No added text, logos, props, borders or watermarks.`,
      input.aspectRatio,
      [await this.toProviderUrl(input.photoUrl)],
    );
    const picture = await this.fileService.getFileByteArray(await this.resolveFileKey(url));
    const fitted = await makeRoomForText(Buffer.from(picture));
    if (!fitted) return url;
    const { fileId } = await this.fileService.uploadFromBuffer(
      fitted,
      'image/png',
      `generations/storyteller/end_card_${nanoid()}.png`,
    );
    return getFileProxyUrl(fileId);
  }

  /** `prompt` is built by the client-side planner from its own quotes. */
  async route(prompt: string) {
    const { routes } = await this.ask({
      parse: routesSchema,
      prompt,
      role: 'router',
      schema: ROUTE_SCHEMA,
    });
    return routes;
  }

  async checkTake(input: {
    clipKey: string;
    frameUrl: string;
    product?: StoryProduct;
    shot: StoryShot;
    usedSeconds: number;
  }): Promise<StoryTakeCheck> {
    const spot = new SpotService(this.db, this.userId, this.workspaceId);
    const [still, frames] = await Promise.all([
      this.toProviderUrl(input.frameUrl),
      spot.sampleClip(input.clipKey, input.usedSeconds),
    ]);
    const check = await this.ask({
      images: [still, ...frames],
      parse: takeCheckSchema,
      prompt: takePrompt(input.shot, input.product),
      role: 'watcher',
      schema: TAKE_SCHEMA,
    });
    return check.usable ? { ...check, repair: 'none' } : check;
  }

  /** Word timings of a finished read; empty when the model has none to give. */
  async transcribe(voiceUrl: string): Promise<StoryWord[]> {
    const { model, provider } = resolveStoryRole('transcribe');
    const bytes = await this.fileService.getFileByteArray(await this.resolveFileKey(voiceUrl));
    const runtime = await initModelRuntimeFromDB(this.db, this.userId, provider, this.workspaceId);
    const result = await runtime.transcribe({
      file: new Blob([Buffer.from(bytes)], { type: 'audio/mpeg' }),
      fileName: 'voice.mp3',
      model,
    });
    return result?.words ?? [];
  }
}
