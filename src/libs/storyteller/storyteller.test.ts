import { fal } from 'model-bank';
import { describe, expect, it } from 'vitest';

import {
  boardSeconds,
  buildTimeline,
  createShot,
  findBoardProblems,
  fitDurations,
  fitVoice,
  normalizeBoard,
  splitVoiceover,
  wordBudget,
} from './board';
import { alignScript, buildCaptions, estimateWords } from './captions';
import { DEFAULT_DIRECTION_PACK } from './defaultPack';
import { isBetterVerdict, scoreVerdict } from './judge';
import { buildClipParams, defaultQuote, listClipModels, quoteAll } from './models';
import type { StoryBoard, StoryIssue } from './types';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const script = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');

const board = (over: Partial<StoryBoard> = {}): StoryBoard => ({
  logline: 'One idea.',
  musicId: 'warm-acoustic',
  musicReason: '',
  shots: [
    createShot({ beat: 'hook', durationSec: 3, frame: 'a', id: 'a', motion: 'm' }),
    createShot({
      beat: 'reveal',
      durationSec: 4,
      frame: 'b',
      id: 'b',
      motion: 'm',
      transitionIn: 'crossfade',
    }),
    createShot({ beat: 'demo', durationSec: 2, frame: 'c', id: 'c', motion: 'm' }),
    createShot({ beat: 'payoff', durationSec: 3, frame: 'd', id: 'd', motion: 'm' }),
  ],
  styleBible: 'World.',
  tagline: 'Made to last',
  voiceover: script(wordBudget(15).target),
  ...over,
});
const rules = {
  beats: ['hook', 'reveal', 'demo', 'payoff'] as StoryBoard['shots'][number]['beat'][],
  lengthSec: 15,
  musicIds: DEFAULT_DIRECTION_PACK.music.map((m) => m.id),
};

describe('board', () => {
  it.each([
    [[3, 3, 3, 3], 12],
    [[8, 8, 8, 8], 12],
    [[1, 9, 2, 2], 12],
    [[5, 5, 5, 5, 5], 27],
    [[Number.NaN, 4, 0, 3, 6], 27],
  ])('fits %j into exactly %d seconds', (durations, total) => {
    const fitted = fitDurations(durations, total);
    expect(sum(fitted)).toBe(total);
    expect(Math.min(...fitted)).toBeGreaterThanOrEqual(2);
    expect(Math.max(...fitted)).toBeLessThanOrEqual(8);
  });

  it('accepts a good board and names every problem in a bad one', () => {
    expect(findBoardProblems(board(), rules)).toEqual([]);
    const problems = findBoardProblems(
      board({ musicId: 'x', shots: board().shots.slice(1), tagline: '', voiceover: 'too short' }),
      rules,
    );
    expect(problems).toHaveLength(4);
  });

  it('normalizes to the exact spot length and keeps ids over a revision', () => {
    const next = normalizeBoard(
      board({ shots: board().shots.map((s) => ({ ...s, durationSec: 7, id: '' })) }),
      rules,
      ['a', 'b', 'c', 'd'],
    );
    expect(boardSeconds(next)).toBe(15);
    expect(next.shots.map((s) => s.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(next.shots[0].transitionIn).toBe('cut');
  });

  it('keeps the spot length when shots blend, by asking the outgoing clip for more', () => {
    const timeline = buildTimeline(board());
    expect(timeline.totalSeconds).toBe(15);
    expect(timeline.shots.map((s) => s.start)).toEqual([0, 3, 7, 9]);
    // a hands over 0.5s to b's crossfade; d hands over 0.5s to the end card
    expect(timeline.shots.map((s) => s.clipSeconds)).toEqual([3.5, 4, 2, 3.5]);
    expect(timeline.endCard.start).toBe(12);
  });

  it('speeds a long voiceover up to the limit, then holds the end card', () => {
    expect(fitVoice(10, 15)).toEqual({ extraEndCardSeconds: 0, tempo: 1 });
    expect(fitVoice(15, 15).tempo).toBeCloseTo(15 / 14.2);
    expect(fitVoice(20, 15)).toEqual({ extraEndCardSeconds: 2, tempo: 1.25 });
  });

  it('splits the script over shots and leaves the rest to the end card', () => {
    const parts = splitVoiceover(board());
    expect(parts).toHaveLength(4);
    expect(board().voiceover.startsWith(parts.join(' '))).toBe(true);
  });
});

describe('clip models', () => {
  const models = listClipModels([
    { children: fal.filter((m) => m.enabled), id: 'fal', name: 'fal', source: 'builtin' } as any,
  ]);

  it('reads usable models from the cards alone', () => {
    expect(models.length).toBeGreaterThan(3);
    for (const m of models) {
      expect(m.pricePerSecond).toBeGreaterThan(0);
      expect(m.durations.length).toBeGreaterThan(0);
    }
    // No start frame or no length control means it can't make a shot.
    expect(models.some((m) => m.id.includes('reference-to-video'))).toBe(false);
  });

  it('picks up a model that did not exist when this was written', () => {
    const [model] = listClipModels([
      {
        children: [
          {
            id: 'new/model',
            parameters: { duration: { max: 9, min: 3 }, imageUrl: { default: null }, prompt: {} },
            pricing: {
              units: [{ name: 'videoGeneration', rate: 0.1, strategy: 'fixed', unit: 'second' }],
            },
          },
        ],
        id: 'other',
      } as any,
    ]);
    expect(model).toMatchObject({ id: 'new/model', provider: 'other' });
    expect(quoteAll([model], 3.5)[0]).toMatchObject({ cost: 0.4, seconds: 4 });
    const params = buildClipParams(quoteAll([model], 3.5)[0], {
      aspectRatio: '16:9',
      frameUrl: 'https://x/f.png',
      prompt: 'p',
    });
    expect(params).toEqual({ duration: 4, imageUrl: 'https://x/f.png', prompt: 'p' });
  });

  it('goes cheapest for drafts and as good as the share allows for finals', () => {
    const quotes = quoteAll(models, 4);
    expect(defaultQuote(quotes, 'draft', 100)).toBe(quotes[0]);
    expect(defaultQuote(quotes, 'final', 1)!.cost).toBeLessThanOrEqual(1);
    expect(defaultQuote(quotes, 'final', 1)!.cost).toBeGreaterThanOrEqual(quotes[0].cost);
    expect(defaultQuote(quotes, 'final', 0)).toBe(quotes[0]);
  });
});

describe('verdict', () => {
  const issue = (over: Partial<StoryIssue>): StoryIssue => ({
    contradiction: false,
    description: '',
    kind: 'logic',
    severity: 'major',
    shots: [1],
    ...over,
  });

  it('scores each axis on its own and never below zero', () => {
    const v = scoreVerdict({
      idea: [2, 1, 1, 2, 0, 0],
      issues: [
        issue({ contradiction: true }),
        issue({ severity: 'minor' }),
        issue({ kind: 'continuity', severity: 'notable' }),
      ],
      retelling: '',
    });
    expect(v).toMatchObject({ continuity: 8.5, idea: 5, logic: 6.4 });
    expect(
      scoreVerdict({ idea: [], issues: Array.from({ length: 5 }, () => issue({})), retelling: '' })
        .logic,
    ).toBe(0);
  });

  it('refuses a fix that trades the idea away', () => {
    const base = { idea: 7, issues: [], logic: 6, continuity: 6, retelling: '' };
    expect(isBetterVerdict({ ...base, logic: 9 }, base)).toBe(true);
    expect(isBetterVerdict({ ...base, idea: 5, logic: 9 }, base)).toBe(false);
    expect(isBetterVerdict(base, base)).toBe(false);
  });
});

describe('captions', () => {
  it.each([
    ['And out here, dark is really dark.', ['And out here,', 'dark is really dark.']],
    ['The sun goes down fast on your first night out.', 2],
    ['Usually that is when your first coffee goes cold.', 2],
  ])('leaves no single word stranded: %s', (line, expected) => {
    const texts = buildCaptions(estimateWords(line, 3)).map((c) => c.text);
    if (typeof expected === 'number') expect(texts).toHaveLength(expected);
    else expect(texts).toEqual(expected);
    expect(texts.join(' ')).toBe(line);
    for (const text of texts) expect(text.split(' ').length).toBeGreaterThan(1);
  });

  it('keeps script spelling on transcript timing', () => {
    const heard = [
      { end: 0.4, start: 0, text: 'Meet' },
      { end: 1, start: 0.5, text: 'Vell' },
      { end: 1.4, start: 1, text: 'oh' },
    ];
    expect(alignScript('Meet Vello.', heard).map((w) => w.text)).toEqual(['Meet', 'Vello.']);
    expect(alignScript('Meet Vello.', heard)[1].end).toBe(1.4);
  });

  it('groups short phrases in order, without overlaps, faster when sped up', () => {
    const text = 'Cold mornings start here. One cup, one minute, and the whole house wakes up.';
    const cues = buildCaptions(estimateWords(text, 6));
    expect(cues.map((c) => c.text).join(' ')).toBe(text);
    for (const [i, c] of cues.entries()) {
      expect(c.end).toBeGreaterThan(c.start);
      expect(c.text.length).toBeLessThanOrEqual(36);
      if (i > 0) expect(c.start).toBeGreaterThanOrEqual(cues[i - 1].end);
    }
    expect(buildCaptions(estimateWords(text, 6), 1.25).at(-1)!.end).toBeLessThan(cues.at(-1)!.end);
  });
});

describe('default pack', () => {
  it('has shot orders that can fill both spot lengths', () => {
    for (const a of DEFAULT_DIRECTION_PACK.archetypes) {
      expect(sum(fitDurations(a.beats.map(() => 4), 27))).toBe(27);
      expect(sum(fitDurations(a.beatsShort.map(() => 4), 12))).toBe(12);
    }
    expect(DEFAULT_DIRECTION_PACK.ideaChecks).toHaveLength(6);
  });
});
