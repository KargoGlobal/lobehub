import { VOICE_LEAD_IN } from './board';
import type { StoryWord } from './types';

export interface CaptionCue {
  end: number;
  start: number;
  text: string;
}

const MAX_WORDS = 6;
const MAX_CHARS = 34;
const PAUSE_SECONDS = 0.45;
/** Weights for `splitPhrase`, in squared characters. */
const CUE_COST = 200;
const MID_CLAUSE_COST = 40;

/** Even spacing by word length: used when no transcript came back. */
export const estimateWords = (script: string, voiceSeconds: number): StoryWord[] => {
  const words = script.trim().split(/\s+/).filter(Boolean);
  const weights = words.map((w) => w.length + 2 + (/[!,.:;?]$/.test(w) ? 3 : 0));
  const total = weights.reduce((a, b) => a + b, 0);
  let at = 0;
  return words.map((text, i) => {
    const start = at;
    at += (weights[i] / total) * voiceSeconds;
    return { end: at, start, text };
  });
};

/**
 * The transcript decides timing, the script decides spelling: brand names come
 * back from speech recognition in all sorts of ways. When the counts differ the
 * script words are spread over the transcript's timing.
 */
export const alignScript = (script: string, heard: StoryWord[]): StoryWord[] => {
  const words = script.trim().split(/\s+/).filter(Boolean);
  if (heard.length === 0 || words.length === 0) return [];
  return words.map((text, i) => {
    const from = (i / words.length) * heard.length;
    const to = ((i + 1) / words.length) * heard.length;
    const first = heard[Math.min(heard.length - 1, Math.floor(from))];
    const last = heard[Math.min(heard.length - 1, Math.max(0, Math.ceil(to) - 1))];
    return { end: last.end, start: first.start, text };
  });
};

const textOf = (words: StoryWord[]) => words.map((w) => w.text).join(' ');

/**
 * Splits one sentence into as few captions as fit, of about equal length, so
 * none ends up as a single leftover word. Breaking after a comma is preferred.
 */
const splitPhrase = (words: StoryWord[]): StoryWord[][] => {
  const target =
    textOf(words).length /
    Math.max(Math.ceil(words.length / MAX_WORDS), Math.ceil(textOf(words).length / MAX_CHARS));
  // best[i] = cheapest way to caption the first i words.
  const best: { cost: number; from: number }[] = [{ cost: 0, from: 0 }];
  for (let end = 1; end <= words.length; end++) {
    best[end] = { cost: Infinity, from: end - 1 };
    for (let from = Math.max(0, end - MAX_WORDS); from < end; from++) {
      const { length } = textOf(words.slice(from, end));
      if (length > MAX_CHARS && end - from > 1) continue;
      const midClause = end < words.length && !/[,:;–—]$/.test(words[end - 1].text);
      const cost =
        best[from].cost + CUE_COST + (length - target) ** 2 + (midClause ? MID_CLAUSE_COST : 0);
      if (cost < best[end].cost) best[end] = { cost, from };
    }
  }
  const parts: StoryWord[][] = [];
  for (let end = words.length; end > 0; end = best[end].from) {
    parts.unshift(words.slice(best[end].from, end));
  }
  return parts;
};

/** Groups words into short captions in spot time (lead-in and tempo applied). */
export const buildCaptions = (words: StoryWord[], tempo = 1): CaptionCue[] => {
  const at = (t: number) => Math.round((VOICE_LEAD_IN + t / tempo) * 1000) / 1000;
  const phrases: StoryWord[][] = [];
  for (const [i, word] of words.entries()) {
    const previous = words[i - 1];
    const starts =
      !previous || word.start - previous.end > PAUSE_SECONDS || /[!.?]$/.test(previous.text);
    if (starts) phrases.push([word]);
    else phrases.at(-1)!.push(word);
  }
  const cues = phrases.flatMap(splitPhrase).map((group) => ({
    end: at(group.at(-1)!.end),
    start: at(group[0].start),
    text: textOf(group),
  }));
  // Short gaps flicker on a TV; hold each phrase until the next one starts.
  return cues.map((cue, i) => {
    const next = cues[i + 1];
    if (!next) return { ...cue, end: cue.end + 0.3 };
    return { ...cue, end: next.start - cue.end < 0.5 ? next.start : cue.end + 0.2 };
  });
};
