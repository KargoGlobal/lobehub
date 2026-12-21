import type { EnabledProviderWithModels } from 'model-bank';

import type { StoryAspectRatio, StoryQuality, StoryRoute } from './types';

/**
 * What the planner needs to know about a video model, read from its model-bank
 * card. No model ids appear in this file: enabling a new card that takes a
 * start frame is all it takes to make it a candidate.
 */
export interface ClipModel {
  aspectRatios?: string[];
  description: string;
  /** Allowed clip lengths in seconds, ascending. */
  durations: number[];
  hasAudioToggle: boolean;
  id: string;
  name: string;
  /** USD per generated second at `resolution`. */
  pricePerSecond: number;
  provider: string;
  releasedAt?: string;
  resolution?: string;
}

type ModelEntry = EnabledProviderWithModels['children'][number] & {
  description?: string;
  pricing?: { units?: unknown[] };
};

const readDurations = (schema: any): number[] => {
  if (!schema) return [];
  if (Array.isArray(schema.enum)) {
    return schema.enum
      .map(Number)
      .filter((n: number) => Number.isFinite(n) && n > 0)
      .sort((a: number, b: number) => a - b);
  }
  if (typeof schema.min !== 'number' || typeof schema.max !== 'number') return [];
  const step = schema.step > 0 ? schema.step : 1;
  const out: number[] = [];
  for (let s = schema.min; s <= schema.max + 1e-9; s += step) out.push(s);
  return out;
};

export const toClipModel = (provider: string, card: ModelEntry): ClipModel | undefined => {
  const params = card.parameters as Record<string, any> | undefined;
  // Every shot starts from an approved still, so a start frame is a must.
  if (!params?.imageUrl) return;
  const durations = readDurations(params.duration);
  if (durations.length === 0) return;
  const units = card.pricing?.units as
    { name: string; rate?: number; strategy: string; unit: string }[] | undefined;
  const unit = units?.find(
    (u) => u.name === 'videoGeneration' && u.unit === 'second' && u.strategy === 'fixed',
  );
  if (!unit?.rate) return;
  return {
    aspectRatios: params.aspectRatio?.enum,
    description: card.description ?? '',
    durations,
    hasAudioToggle: Boolean(params.generateAudio),
    id: card.id,
    name: card.displayName ?? card.id,
    pricePerSecond: unit.rate,
    provider,
    releasedAt: card.releasedAt,
    resolution: params.resolution?.default,
  };
};

export const listClipModels = (providers: EnabledProviderWithModels[]): ClipModel[] =>
  providers
    .flatMap((p) => p.children.map((card) => toClipModel(p.id, card as ModelEntry)))
    .filter((m): m is ClipModel => Boolean(m))
    .sort((a, b) => a.pricePerSecond - b.pricePerSecond);

/** Shortest allowed clip that covers the shot; undefined when none is long enough. */
export const clipSecondsFor = (model: ClipModel, neededSeconds: number): number | undefined =>
  model.durations.find((d) => d >= neededSeconds - 1e-6);

export interface ClipQuote {
  cost: number;
  model: ClipModel;
  seconds: number;
}

export const quoteClip = (model: ClipModel, neededSeconds: number): ClipQuote | undefined => {
  const seconds = clipSecondsFor(model, neededSeconds);
  if (seconds === undefined) return;
  return { cost: Math.round(seconds * model.pricePerSecond * 100) / 100, model, seconds };
};

/** Everything that can make the shot, cheapest first. */
export const quoteAll = (models: ClipModel[], neededSeconds: number): ClipQuote[] =>
  models
    .map((m) => quoteClip(m, neededSeconds))
    .filter((q): q is ClipQuote => Boolean(q))
    .sort((a, b) => a.cost - b.cost);

export const isSameRoute = (a?: StoryRoute, b?: { id: string; provider: string }) =>
  Boolean(a && b && a.model === b.id && a.provider === b.provider);

/**
 * The pick when nobody (person or model) has chosen: cheapest for a draft; for
 * a final, the priciest option that still fits the shot's share of the budget.
 */
export const defaultQuote = (
  quotes: ClipQuote[],
  quality: StoryQuality,
  shareUsd: number,
): ClipQuote | undefined => {
  if (quality === 'draft' || quotes.length === 0) return quotes[0];
  return quotes.findLast((q) => q.cost <= shareUsd) ?? quotes[0];
};

/** Only sends parameters the card declares, so no model gets a field it rejects. */
export const buildClipParams = (
  quote: ClipQuote,
  input: { aspectRatio: StoryAspectRatio; frameUrl: string; prompt: string },
): Record<string, unknown> & { prompt: string } => {
  const { model, seconds } = quote;
  const params: Record<string, unknown> & { prompt: string } = {
    duration: seconds,
    imageUrl: input.frameUrl,
    prompt: input.prompt,
  };
  if (model.aspectRatios?.includes(input.aspectRatio)) params.aspectRatio = input.aspectRatio;
  if (model.resolution) params.resolution = model.resolution;
  // The cut replaces clip audio, so a cheaper silent render loses nothing.
  if (model.hasAudioToggle) params.generateAudio = false;
  return params;
};
