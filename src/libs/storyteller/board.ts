import { nanoid } from 'nanoid';

import type { StoryArchetype, StoryBeat, StoryBoard, StoryLength, StoryShot } from './types';

export const SHOT_SECONDS_MIN = 2;
export const SHOT_SECONDS_MAX = 8;
export const SHOTS_MIN = 2;
export const SHOTS_MAX = 10;
export const END_CARD_SECONDS = 3;
export const TRANSITION_SECONDS = 0.5;
export const TAGLINE_WORDS_MAX = 6;

/** Natural ad read, before the 8% that pauses and product names cost. */
const WORDS_PER_SECOND = 2.6 * 0.92;
export const VOICE_LEAD_IN = 0.3;
export const VOICE_LEAD_OUT = 0.5;
/** Past this a voice sounds rushed; the end card holds longer instead. */
export const VOICE_TEMPO_MAX = 1.25;

const round = (value: number, step: number) => Math.round(value / step) * step;

export const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

export const wordBudget = (spotSeconds: number) => {
  const speakable = Math.max(0, spotSeconds - VOICE_LEAD_IN - VOICE_LEAD_OUT);
  const target = Math.round(speakable * WORDS_PER_SECOND);
  return { max: Math.floor(target * 1.08), min: Math.ceil(target * 0.8), target };
};

export const beatsFor = (archetype: StoryArchetype, lengthSec: StoryLength): StoryBeat[] =>
  lengthSec === 15 ? archetype.beatsShort : archetype.beats;

/**
 * CTV slots are exact, so shot lengths are fitted to fill the spot to the
 * half second. Relative pacing is kept as far as the per-shot limits allow.
 */
export const fitDurations = (durations: number[], totalSeconds: number): number[] => {
  if (durations.length === 0) return [];
  const target = Math.min(
    Math.max(totalSeconds, durations.length * SHOT_SECONDS_MIN),
    durations.length * SHOT_SECONDS_MAX,
  );
  const safe = durations.map((d) => (Number.isFinite(d) && d > 0 ? d : target / durations.length));
  const sum = safe.reduce((a, b) => a + b, 0);
  const clamp = (d: number) => Math.min(SHOT_SECONDS_MAX, Math.max(SHOT_SECONDS_MIN, d));
  const fitted = safe.map((d) => clamp(round((d / sum) * target, 0.5)));

  // Rounding and clamping leave at most a few half seconds to hand out.
  for (let guard = 0; guard < 200; guard++) {
    const diff = target - fitted.reduce((a, b) => a + b, 0);
    if (Math.abs(diff) < 0.25) break;
    const step = diff > 0 ? 0.5 : -0.5;
    let pick = -1;
    for (const [i, d] of fitted.entries()) {
      if (clamp(d + step) !== d + step) continue;
      if (pick === -1 || (step > 0 ? d < fitted[pick] : d > fitted[pick])) pick = i;
    }
    if (pick === -1) break;
    fitted[pick] += step;
  }
  return fitted;
};

export const boardSeconds = (board: Pick<StoryBoard, 'shots'>) =>
  board.shots.reduce((sum, shot) => sum + shot.durationSec, 0) + END_CARD_SECONDS;

export const createShot = (patch: Partial<StoryShot> = {}): StoryShot => ({
  beat: 'demo',
  durationSec: 3,
  frame: '',
  id: nanoid(8),
  motion: '',
  note: '',
  transitionIn: 'cut',
  transitionReason: '',
  ...patch,
});

export interface BoardRules {
  beats: StoryBeat[];
  lengthSec: number;
  musicIds: string[];
}

/** Problems a director can act on, worded so they can be sent straight back. */
export const findBoardProblems = (board: StoryBoard, rules: BoardRules): string[] => {
  const problems: string[] = [];
  const beats = board.shots.map((shot) => shot.beat);
  if (beats.join() !== rules.beats.join()) {
    problems.push(
      `shots must be these ${rules.beats.length} beats in this order: ${rules.beats.join(', ')}. You gave: ${beats.join(', ') || 'none'}.`,
    );
  }
  if (!board.logline.trim()) problems.push('logline is empty.');
  if (!board.styleBible.trim()) problems.push('styleBible is empty.');
  for (const [i, shot] of board.shots.entries()) {
    if (!shot.frame.trim()) problems.push(`shot ${i + 1} has no frame description.`);
    if (!shot.motion.trim()) problems.push(`shot ${i + 1} has no motion.`);
  }
  if (board.shots.slice(1).filter((s) => s.transitionIn === 'dip-to-black').length > 1) {
    problems.push('dip-to-black is used more than once.');
  }
  const words = countWords(board.voiceover);
  const budget = wordBudget(rules.lengthSec);
  if (words < budget.min || words > budget.max) {
    problems.push(
      `voiceover is ${words} words; a ${rules.lengthSec}s spot needs ${budget.min} to ${budget.max}.`,
    );
  }
  const taglineWords = countWords(board.tagline);
  if (taglineWords < 1 || taglineWords > TAGLINE_WORDS_MAX) {
    problems.push(`tagline must be 1 to ${TAGLINE_WORDS_MAX} words; it is ${taglineWords}.`);
  }
  if (!rules.musicIds.includes(board.musicId)) {
    problems.push(`musicId must be one of: ${rules.musicIds.join(', ')}.`);
  }
  return problems;
};

/** Same beats in the same order: good enough to keep when only the polish missed. */
export const hasRightBeats = (board: StoryBoard, beats: StoryBeat[]) =>
  board.shots.map((shot) => shot.beat).join() === beats.join();

/**
 * Makes a director's answer safe to use: exact length, first shot cut in, known
 * music. `keepIds` carries shot ids over a revision so untouched shots keep
 * their frames and takes.
 */
export const normalizeBoard = (
  board: StoryBoard,
  rules: BoardRules,
  keepIds: string[] = [],
): StoryBoard => {
  const durations = fitDurations(
    board.shots.map((shot) => shot.durationSec),
    rules.lengthSec - END_CARD_SECONDS,
  );
  return {
    ...board,
    musicId: rules.musicIds.includes(board.musicId) ? board.musicId : rules.musicIds[0],
    shots: board.shots.map((shot, i) => ({
      ...shot,
      durationSec: durations[i],
      id: keepIds[i] ?? shot.id ?? nanoid(8),
      transitionIn: i === 0 ? 'cut' : shot.transitionIn,
    })),
    tagline: board.tagline.trim().split(/\s+/).slice(0, TAGLINE_WORDS_MAX).join(' '),
  };
};

export interface TimelineShot {
  /** Seconds of picture the clip has to supply, overlap included. */
  clipSeconds: number;
  id: string;
  seconds: number;
  start: number;
  /** Seconds this shot blends with the one before it. */
  transitionSeconds: number;
}

export interface StoryTimeline {
  endCard: { seconds: number; start: number; transitionSeconds: number };
  shots: TimelineShot[];
  totalSeconds: number;
}

/**
 * Where everything sits in the cut. A blend borrows its overlap from the tail
 * of the outgoing clip, so transitions never change the length of the spot.
 */
export const buildTimeline = (
  board: Pick<StoryBoard, 'shots'>,
  endCardSeconds = END_CARD_SECONDS,
): StoryTimeline => {
  const blend = (index: number) => {
    if (index === 0) return 0;
    if (index >= board.shots.length) return TRANSITION_SECONDS;
    return board.shots[index].transitionIn === 'cut' ? 0 : TRANSITION_SECONDS;
  };
  let start = 0;
  const shots = board.shots.map((shot, i) => {
    const entry: TimelineShot = {
      clipSeconds: shot.durationSec + blend(i + 1),
      id: shot.id,
      seconds: shot.durationSec,
      start,
      transitionSeconds: blend(i),
    };
    start += shot.durationSec;
    return entry;
  });
  return {
    endCard: {
      seconds: endCardSeconds,
      start,
      transitionSeconds: board.shots.length > 0 ? TRANSITION_SECONDS : 0,
    },
    shots,
    totalSeconds: start + endCardSeconds,
  };
};

export interface VoiceFit {
  /** Extra hold on the end card, when speeding up alone can't make it fit. */
  extraEndCardSeconds: number;
  tempo: number;
}

export const fitVoice = (voiceSeconds: number, spotSeconds: number): VoiceFit => {
  const room = spotSeconds - VOICE_LEAD_IN - VOICE_LEAD_OUT;
  if (!(voiceSeconds > 0) || room <= 0 || voiceSeconds <= room) {
    return { extraEndCardSeconds: 0, tempo: 1 };
  }
  const tempo = Math.min(VOICE_TEMPO_MAX, voiceSeconds / room);
  const overflow = voiceSeconds / tempo - room;
  return { extraEndCardSeconds: overflow > 0.05 ? Math.ceil(overflow * 2) / 2 : 0, tempo };
};

/** Splits the script over the shots by time, for the judge and for the editor. */
export const splitVoiceover = (board: Pick<StoryBoard, 'shots' | 'voiceover'>): string[] => {
  const words = board.voiceover.trim().split(/\s+/).filter(Boolean);
  const total = boardSeconds(board);
  let elapsed = 0;
  let used = 0;
  return board.shots.map((shot) => {
    elapsed += shot.durationSec;
    const until = Math.round((elapsed / total) * words.length);
    const part = words.slice(used, until).join(' ');
    used = until;
    return part;
  });
};
