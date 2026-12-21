import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { withScopedPermission } from '@/business/server/trpc-middlewares/rbacPermission';
import {
  requireWorkspaceRoleWhenScoped,
  wsCompatProcedure,
} from '@/business/server/trpc-middlewares/workspaceAuth';
import { AsyncTaskModel } from '@/database/models/asyncTask';
import { GenerationModel } from '@/database/models/generation';
import { getServerDB } from '@/database/server';
import type { StoryProject } from '@/libs/storyteller/types';
import { router } from '@/libs/trpc/lambda';
import { serverDatabase } from '@/libs/trpc/lambda/middleware';
import { StorytellerService } from '@/server/services/storyteller';
import {
  boardSchema,
  briefSchema,
  issueSchema,
  productSchema,
  projectSchema,
  shotSchema,
  type SpotPlan,
  spotPlanSchema,
} from '@/server/services/storyteller/schema';
import { type SpotJob, SpotService } from '@/server/services/storyteller/spot';
import { after } from '@/server/utils/scheduleAfterResponse';
import {
  AsyncTaskError,
  AsyncTaskErrorType,
  AsyncTaskStatus,
  AsyncTaskType,
  type FinalCutExportTaskMetadata,
} from '@/types/asyncTask';

/** Same gate as the other file-producing video tools (voice, final cut). */
const storyProcedure = wsCompatProcedure
  .use(serverDatabase)
  .use(requireWorkspaceRoleWhenScoped('member'))
  .use(withScopedPermission('file:upload'))
  .use(async ({ ctx, next }) => {
    const wsId = ctx.workspaceId ?? undefined;
    return next({
      ctx: {
        asyncTaskModel: new AsyncTaskModel(ctx.serverDB, ctx.userId, wsId),
        generationModel: new GenerationModel(ctx.serverDB, ctx.userId, wsId),
        story: new StorytellerService(ctx.serverDB, ctx.userId, wsId),
      },
    });
  });

const modelRef = z.object({ model: z.string().min(1), provider: z.string().min(1) });
const projectId = z.object({ id: z.string().uuid() });

export interface StoryProjectSummary {
  coverUrl?: string;
  finalUrl?: string;
  id: string;
  title: string;
  updatedAt: Date;
}

/** Clips are looked up by generation id, which checks who owns them. */
const clipKeyOf = async (generationModel: GenerationModel, generationId: string) => {
  const generation = await generationModel.findById(generationId);
  const key = (generation?.asset as { url?: string } | null | undefined)?.url;
  if (!key) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Clip not found' });
  return key;
};

const toSpotJob = async (
  plan: SpotPlan,
  story: StorytellerService,
  generationModel: GenerationModel,
): Promise<SpotJob> => {
  const keyOf = async (url?: string) => (url ? story.resolveFileKey(url) : undefined);
  const { musicUrl, voice, ...rest } = plan;
  return {
    ...rest,
    clips: await Promise.all(
      plan.clips.map(async ({ generationId, stillUrl, ...clip }) => {
        if (!generationId && !stillUrl) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'Every shot needs a clip or a still' });
        }
        return {
          ...clip,
          clipKey: generationId ? await clipKeyOf(generationModel, generationId) : undefined,
          stillKey: generationId ? undefined : await keyOf(stillUrl),
        };
      }),
    ),
    endCard: { ...plan.endCard, imageKey: await keyOf(plan.endCard.imageUrl) },
    musicKey: await keyOf(musicUrl),
    overlays: await Promise.all(
      plan.overlays.map(async ({ url, ...o }) => ({ ...o, key: await keyOf(url) })),
    ),
    voice: voice && { key: await story.resolveFileKey(voice.url), tempo: voice.tempo },
  };
};

export const storytellerRouter = router({
  checkTake: storyProcedure
    .input(
      z.object({
        frameUrl: z.string(),
        generationId: z.string(),
        product: productSchema.optional(),
        shot: shotSchema,
        usedSeconds: z.number().min(0.5).max(20),
      }),
    )
    .mutation(async ({ ctx, input: { generationId, ...input } }) =>
      ctx.story.checkTake({
        ...input,
        clipKey: await clipKeyOf(ctx.generationModel, generationId),
      }),
    ),

  /** The planning and judging prompts stay on the server; motion and music text ends up in the feed anyway. */
  config: storyProcedure.query(async ({ ctx }) => {
    const [pack, missingProviders] = await Promise.all([
      ctx.story.getPack(),
      ctx.story.missingProviders(),
    ]);
    return {
      archetypes: pack.archetypes.map(({ beats, beatsShort, description, id, name }) => ({
        beats,
        beatsShort,
        description,
        id,
        name,
      })),
      missingProviders,
      motion: pack.motion,
      music: pack.music,
      name: pack.name,
    };
  }),

  describe: storyProcedure
    .input(z.object({ brief: briefSchema }))
    .mutation(({ ctx, input }) => ctx.story.describe(input.brief)),

  direct: storyProcedure
    .input(z.object({ archetypeId: z.string(), brief: briefSchema, product: productSchema }))
    .mutation(({ ctx, input }) => ctx.story.direct(input.brief, input.product, input.archetypeId)),

  drawEndCard: storyProcedure
    .input(
      z.object({
        aspectRatio: briefSchema.shape.aspectRatio,
        color: z.string().regex(/^#[\da-f]{6}$/i),
        model: modelRef.optional(),
        photoUrl: z.string(),
        product: productSchema.optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => ({ url: await ctx.story.drawEndCard(input) })),

  drawFrame: storyProcedure
    .input(
      z.object({
        aspectRatio: briefSchema.shape.aspectRatio,
        correction: z.string().max(2000).optional(),
        model: modelRef.optional(),
        photoUrl: z.string().optional(),
        product: productSchema.optional(),
        shot: shotSchema.pick({ beat: true, frame: true }),
        styleBible: z.string().max(6000),
        styleReferenceUrl: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => ({ url: await ctx.story.drawFrame(input) })),

  /** Renders after the response; poll it with `finalCut.status`, like any other export. */
  finish: storyProcedure.input(spotPlanSchema).mutation(async ({ ctx, input }) => {
    const { asyncTaskModel, userId } = ctx;
    const wsId = ctx.workspaceId ?? undefined;
    // Every reference is resolved before a task exists, so a bad one fails the request.
    const job = await toSpotJob(input, ctx.story, ctx.generationModel);
    const taskId = await asyncTaskModel.create({
      status: AsyncTaskStatus.Processing,
      type: AsyncTaskType.FinalCutExport,
    });

    after(async () => {
      try {
        const service = new SpotService(await getServerDB(), userId, wsId);
        const metadata: FinalCutExportTaskMetadata = await service.assembleSpot(job);
        await asyncTaskModel.update(taskId, { metadata, status: AsyncTaskStatus.Success });
      } catch (error) {
        console.error('[storyteller] export failed for task %s:', taskId, error);
        await asyncTaskModel.update(taskId, {
          error: new AsyncTaskError(
            AsyncTaskErrorType.ServerError,
            error instanceof Error ? error.message.slice(0, 500) : String(error),
          ),
          status: AsyncTaskStatus.Error,
        });
      }
    });
    return { taskId };
  }),

  get: storyProcedure.input(projectId).query(async ({ ctx, input }): Promise<StoryProject> => {
    const row = await ctx.asyncTaskModel.findById(input.id);
    if (row?.type !== AsyncTaskType.StorytellerProject) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Storyteller project not found' });
    }
    return { ...(row.metadata as StoryProject), id: row.id };
  }),

  judge: storyProcedure
    .input(z.object({ board: boardSchema, frameUrls: z.array(z.string()).min(1).max(12) }))
    .mutation(({ ctx, input }) => ctx.story.judge(input.board, input.frameUrls)),

  list: storyProcedure.query(async ({ ctx }): Promise<StoryProjectSummary[]> => {
    const rows = await ctx.asyncTaskModel.listByType(AsyncTaskType.StorytellerProject);
    return rows.map((row) => {
      const project = row.metadata as StoryProject;
      const firstShot = project.board?.shots[0]?.id;
      return {
        coverUrl:
          (firstShot && project.shots?.[firstShot]?.frameUrl) || project.brief?.photoUrl || undefined,
        finalUrl: project.finalUrl,
        id: row.id,
        title: project.title,
        updatedAt: row.updatedAt,
      };
    });
  }),

  remove: storyProcedure.input(projectId).mutation(async ({ ctx, input }) => {
    const row = await ctx.asyncTaskModel.findById(input.id);
    if (row?.type !== AsyncTaskType.StorytellerProject) return;
    await ctx.asyncTaskModel.delete(input.id);
  }),

  revise: storyProcedure
    .input(
      z.object({
        archetypeId: z.string(),
        board: boardSchema,
        brief: briefSchema,
        issues: z.array(issueSchema).min(1).max(40),
        product: productSchema,
      }),
    )
    .mutation(({ ctx, input }) =>
      ctx.story.revise(
        input.brief,
        input.product,
        input.archetypeId,
        input.board,
        input.issues,
      ),
    ),

  route: storyProcedure
    .input(z.object({ prompt: z.string().min(1).max(40_000) }))
    .mutation(({ ctx, input }) => ctx.story.route(input.prompt)),

  /**
   * Projects live in `async_tasks` as finished rows, so the timeout sweep leaves
   * them alone and the feature needs no schema change.
   */
  save: storyProcedure
    .input(z.object({ project: projectSchema }))
    .mutation(async ({ ctx, input }): Promise<{ id: string }> => {
      const { id, ...project } = input.project;
      if (id) {
        const row = await ctx.asyncTaskModel.findById(id);
        if (row?.type !== AsyncTaskType.StorytellerProject) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Storyteller project not found' });
        }
        await ctx.asyncTaskModel.update(id, { metadata: project });
        return { id };
      }
      const created = await ctx.asyncTaskModel.create({
        metadata: project,
        status: AsyncTaskStatus.Success,
        type: AsyncTaskType.StorytellerProject,
      });
      return { id: created };
    }),

  transcribe: storyProcedure
    .input(z.object({ voiceUrl: z.string() }))
    .mutation(({ ctx, input }) => ctx.story.transcribe(input.voiceUrl)),
});

export type StorytellerRouter = typeof storytellerRouter;
