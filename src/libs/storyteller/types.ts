/**
 * Storyteller: one product photo and a brief become a directed, multi-shot spot.
 *
 * `StoryBoard` is a plain JSON contract (logline, style bible, ordered shots,
 * voiceover, music, tagline). Everything that belongs to this app — frames,
 * takes, model choices, budget — lives next to it in `StoryProject`, so the
 * board can come from any director, in-process or remote.
 */

export const STORY_BEATS = [
  'hook',
  'context',
  'problem',
  'reveal',
  'demo',
  'proof',
  'payoff',
] as const;
export type StoryBeat = (typeof STORY_BEATS)[number];

export const STORY_TRANSITIONS = ['cut', 'crossfade', 'dip-to-black'] as const;
export type StoryTransition = (typeof STORY_TRANSITIONS)[number];

export const STORY_LENGTHS = [15, 30] as const;
export type StoryLength = (typeof STORY_LENGTHS)[number];

export const STORY_ASPECT_RATIOS = ['16:9', '9:16', '1:1'] as const;
export type StoryAspectRatio = (typeof STORY_ASPECT_RATIOS)[number];

export interface StoryShot {
  beat: StoryBeat;
  durationSec: number;
  /** What the opening still of the shot shows. */
  frame: string;
  /** Stable across edits, reorders and revisions; frames and takes hang off it. */
  id: string;
  /** What moves, and how the camera moves, during the shot. */
  motion: string;
  /** Why the shot is there, for the person editing. */
  note: string;
  transitionIn: StoryTransition;
  transitionReason: string;
}

export interface StoryBoard {
  logline: string;
  musicId: string;
  musicReason: string;
  shots: StoryShot[];
  styleBible: string;
  tagline: string;
  voiceover: string;
}

/** What the director is told about the uploaded photo. */
export interface StoryProduct {
  category: string;
  /** Exact shape, material, colour and label details every frame has to keep. */
  look: string;
  name: string;
  /** Words legible on the product; nothing else may be claimed as printed. */
  visibleText: string;
}

export interface StoryBrand {
  colors: string[];
  logoUrl?: string;
  name: string;
  notes?: string;
}

export interface StoryBrief {
  aspectRatio: StoryAspectRatio;
  brand?: StoryBrand;
  lengthSec: StoryLength;
  photoUrl?: string;
  text: string;
}

export type StoryIssueKind = 'continuity' | 'logic';
export type StoryIssueSeverity = 'major' | 'minor' | 'notable';

export interface StoryIssue {
  /** The shot contradicts another shot rather than just being unclear. */
  contradiction: boolean;
  description: string;
  kind: StoryIssueKind;
  severity: StoryIssueSeverity;
  /** 1-based shot numbers as the judge saw them. */
  shots: number[];
}

export interface StoryVerdict {
  continuity: number;
  idea: number;
  issues: StoryIssue[];
  logic: number;
  retelling: string;
}

export interface StoryTakeCheck {
  issues: string[];
  /** What to change when the take is not usable; `none` when it is. */
  repair: 'frame' | 'model' | 'motion' | 'none';
  /** Replacement motion or frame text for the repair. */
  revisedText?: string;
  usable: boolean;
}

export interface StoryTake {
  asyncTaskId: string;
  check?: StoryTakeCheck;
  /** Quoted when submitted, in USD. */
  cost: number;
  error?: string;
  generationId: string;
  id: string;
  model: string;
  provider: string;
  /** Length of the generated clip; the cut trims it to the shot. */
  seconds: number;
  status: 'error' | 'processing' | 'success';
  url?: string;
}

export interface StoryRoute {
  model: string;
  provider: string;
  reason?: string;
}

export interface StoryShotState {
  frameError?: string;
  /** The `frame` text the current still was drawn from, to spot a stale one. */
  frameText?: string;
  /** The person's own picture, so never redrawn unasked. */
  frameUploaded?: boolean;
  frameUrl?: string;
  /** Set by the person; wins over whatever was routed. */
  pinnedRoute?: StoryRoute;
  route?: StoryRoute;
  selectedTakeId?: string;
  takes: StoryTake[];
}

export interface StoryBoardOption {
  archetypeId: string;
  board?: StoryBoard;
  error?: string;
  previewUrl?: string;
}

export interface StoryWord {
  end: number;
  start: number;
  text: string;
}

export interface StoryAudio {
  /** The style the current music was made for, to spot a stale one. */
  musicFor?: string;
  musicUrl?: string;
  voice: string;
  voiceDurationSec?: number;
  /** The script and voice the current voiceover was read from. */
  voiceFor?: string;
  voiceUrl?: string;
  words?: StoryWord[];
}

export interface StoryFinish {
  captions: boolean;
  ctvLoudness: boolean;
  endCardColor: string;
  /** The product on the end card colour; `endCardFor` spots a stale one. */
  endCardFor?: string;
  endCardUrl?: string;
  /** Short line shown at the top of the picture for the whole spot. */
  message: string;
  showLogo: boolean;
}

export type StoryQuality = 'draft' | 'final';

export interface StoryProject {
  archetypeId?: string;
  audio: StoryAudio;
  board?: StoryBoard;
  brief: StoryBrief;
  budgetUsd: number;
  finalUrl?: string;
  finish: StoryFinish;
  id?: string;
  options: StoryBoardOption[];
  product?: StoryProduct;
  quality: StoryQuality;
  shots: Record<string, StoryShotState>;
  spentUsd: number;
  title: string;
  /** Where this project's clips show up in the regular video feed. */
  topicId?: string;
  verdict?: StoryVerdict;
  version: 1;
}

export interface StoryArchetype {
  /** What each beat has to do in this kind of story. */
  beatNotes: Partial<Record<StoryBeat, string>>;
  beats: StoryBeat[];
  /** The order for a 15s spot, which has no room for five beats. */
  beatsShort: StoryBeat[];
  description: string;
  id: string;
  name: string;
  norms: string[];
}

export interface StoryMusicStyle {
  id: string;
  name: string;
  prompt: string;
}

/**
 * Everything that decides taste rather than mechanics. The app ships a generic
 * pack; a deployment can load its own at runtime without touching the code.
 */
export interface DirectionPack {
  archetypes: StoryArchetype[];
  /** Craft rules for the director. */
  director: string;
  /** Rules for drawing stills. */
  frame: string;
  id: string;
  /** Six questions the judge scores 0-2. */
  ideaChecks: string[];
  judge: string;
  /** Rules for turning a still into a clip. */
  motion: string;
  music: StoryMusicStyle[];
  name: string;
}
