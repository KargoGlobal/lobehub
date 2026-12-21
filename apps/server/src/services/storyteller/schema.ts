import { z } from 'zod';

import { STORY_ASPECT_RATIOS, STORY_BEATS, STORY_TRANSITIONS } from '@/libs/storyteller/types';

const short = z.string().max(400);
const long = z.string().max(6000);
const beat = z.enum(STORY_BEATS);

export const productSchema = z.object({
  category: short,
  look: long,
  name: short,
  visibleText: long,
});

export const briefSchema = z.object({
  aspectRatio: z.enum(STORY_ASPECT_RATIOS),
  brand: z
    .object({
      colors: z.array(z.string().max(20)).max(10),
      logoUrl: z.string().optional(),
      name: short,
      notes: long.optional(),
    })
    .optional(),
  lengthSec: z.union([z.literal(15), z.literal(30)]),
  photoUrl: z.string().optional(),
  text: long,
});

/** What a director returns: no ids yet. */
export const directedShotSchema = z.object({
  beat,
  durationSec: z.number(),
  frame: long,
  motion: long,
  note: long.default(''),
  transitionIn: z.enum(STORY_TRANSITIONS).catch('cut'),
  transitionReason: long.default(''),
});

export const shotSchema = directedShotSchema.extend({ id: z.string().min(1).max(40) });

const boardFields = {
  logline: long,
  musicId: short,
  musicReason: long.default(''),
  styleBible: long,
  tagline: short,
  voiceover: long,
};
export const directedBoardSchema = z.object({
  ...boardFields,
  shots: z.array(directedShotSchema).min(1).max(12),
});
export const boardSchema = z.object({ ...boardFields, shots: z.array(shotSchema).min(1).max(12) });

export const issueSchema = z.object({
  contradiction: z.boolean(),
  description: long,
  kind: z.enum(['logic', 'continuity']),
  severity: z.enum(['major', 'notable', 'minor']),
  shots: z.array(z.number()),
});

export const reviewSchema = z.object({
  idea: z.array(z.number()),
  issues: z.array(issueSchema),
  retelling: long,
});

export const takeCheckSchema = z.object({
  issues: z.array(long),
  repair: z.enum(['none', 'motion', 'frame', 'model']),
  revisedText: long.optional(),
  usable: z.boolean(),
});

export const routesSchema = z.object({
  routes: z.array(z.object({ option: z.number(), reason: z.string(), shot: z.number() })),
});

export const directionPackSchema = z.object({
  archetypes: z
    .array(
      z.object({
        beatNotes: z.record(z.string(), z.string()),
        beats: z.array(beat).min(2).max(9),
        beatsShort: z.array(beat).min(2).max(6),
        description: z.string(),
        id: z.string().min(1),
        name: z.string().min(1),
        norms: z.array(z.string()),
      }),
    )
    .min(1)
    .max(8),
  director: z.string().min(1),
  frame: z.string(),
  id: z.string().min(1),
  ideaChecks: z.array(z.string()).min(1).max(10),
  judge: z.string().min(1),
  motion: z.string(),
  music: z
    .array(z.object({ id: z.string().min(1), name: z.string().min(1), prompt: z.string().min(1) }))
    .min(1),
  name: z.string().min(1),
});

const frac = z.number().min(-1).max(2);
/** Everything the finishing pass needs, already timed by the client. */
export const spotPlanSchema = z.object({
  aspectRatio: z.enum(STORY_ASPECT_RATIOS),
  clips: z
    .array(
      z.object({
        /** Picture the clip supplies, blend with the next shot included. */
        clipSeconds: z.number().min(0.5).max(20),
        /** A finished clip, or… */
        generationId: z.string().optional(),
        start: z.number().min(0).max(120),
        /** …a still, held for the shot (animatic export). */
        stillUrl: z.string().optional(),
        transition: z.enum(STORY_TRANSITIONS),
      }),
    )
    .min(1)
    .max(12),
  ctvLoudness: z.boolean(),
  endCard: z.object({
    color: z.string().regex(/^#[\da-f]{6}$/i),
    imageUrl: z.string().optional(),
    seconds: z.number().min(1).max(20),
    start: z.number().min(0).max(120),
  }),
  musicUrl: z.string().optional(),
  /** Captions, tagline and logo. Positions are fractions of the canvas. */
  overlays: z
    .array(
      z
        .object({
          end: z.number().min(0).max(140),
          height: frac.optional(),
          /** Transparent PNG, base64 without the data: prefix. */
          png: z.string().max(1_500_000).optional(),
          start: z.number().min(0).max(140),
          url: z.string().optional(),
          width: frac,
          x: frac,
          y: frac,
        })
        .refine((o) => Boolean(o.png) !== Boolean(o.url), 'overlay needs either png or url'),
    )
    .max(60),
  voice: z.object({ tempo: z.number().min(1).max(1.5), url: z.string() }).optional(),
});
export type SpotPlan = z.infer<typeof spotPlanSchema>;

const MAX_PROJECT_BYTES = 400_000;
/** The client owns the shape; the server only keeps it honest about size and basics. */
export const projectSchema = z
  .object({ id: z.string().uuid().optional(), title: short, version: z.literal(1) })
  .passthrough()
  .refine((p) => JSON.stringify(p).length < MAX_PROJECT_BYTES, 'project is too large');
