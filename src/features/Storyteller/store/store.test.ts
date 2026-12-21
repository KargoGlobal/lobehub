import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ClipModel } from '@/libs/storyteller';
import type { StoryBoard, StoryProject } from '@/libs/storyteller/types';
import { AsyncTaskStatus } from '@/types/asyncTask';

import { initialStoryState, useStoryStore } from './index';
import { createProject, layoutSpot, quoteShots, voiceKey } from './plan';

const api = vi.hoisted(() => ({
  checkTake: vi.fn(),
  describe: vi.fn(),
  direct: vi.fn(),
  drawEndCard: vi.fn(),
  drawFrame: vi.fn(),
  finish: vi.fn(),
  getProject: vi.fn(),
  judge: vi.fn(),
  revise: vi.fn(),
  route: vi.fn(),
  saveProject: vi.fn(),
  transcribe: vi.fn(),
}));
const createVideo = vi.hoisted(() => vi.fn());
const getGenerationStatus = vi.hoisted(() => vi.fn());
vi.mock('@/services/storyteller', () => ({ storytellerService: api }));
vi.mock('@/services/video', () => ({ videoService: { createVideo } }));
vi.mock('@/services/generation', () => ({ generationService: { getGenerationStatus } }));
vi.mock('@/services/generationTopic', () => ({
  generationTopicService: { createTopic: vi.fn(async () => 'topic') },
}));
const generateVoice = vi.hoisted(() => vi.fn());
vi.mock('@/services/voice', () => ({ voiceService: { generate: generateVoice } }));
vi.mock('@/services/finalCut', () => ({ finalCutService: { pollUntilDone: vi.fn() } }));

const model = (id: string, pricePerSecond: number, durations = [4, 6, 8]): ClipModel => ({
  description: '',
  durations,
  hasAudioToggle: true,
  id,
  name: id,
  pricePerSecond,
  provider: 'fal',
});
const cheap = model('cheap', 0.1);
const strong = model('strong', 0.4);

const board = (): StoryBoard => ({
  logline: 'A cup that waits.',
  musicId: 'm',
  musicReason: '',
  shots: ['a', 'b', 'c'].map((id, i) => ({
    beat: (['hook', 'demo', 'payoff'] as const)[i],
    durationSec: 4,
    frame: `frame ${id}`,
    id,
    motion: `motion ${id}`,
    note: '',
    transitionIn: 'cut',
    transitionReason: '',
  })),
  styleBible: 'Warm light.',
  tagline: 'Still hot.',
  voiceover: 'One two three.',
});

const withStills = (patch: Partial<StoryProject> = {}) =>
  createProject({
    archetypeId: 'x',
    board: board(),
    brief: { aspectRatio: '16:9', lengthSec: 15, photoUrl: '/f/photo', text: 'A cup' },
    id: 'project',
    product: { category: 'cup', look: '', name: 'Cup', visibleText: '' },
    shots: Object.fromEntries(
      ['a', 'b', 'c'].map((id) => [
        id,
        { frameText: `frame ${id}`, frameUrl: `/f/${id}`, takes: [] },
      ]),
    ),
    ...patch,
  });

const store = () => useStoryStore.getState();
const load = (project: StoryProject) =>
  useStoryStore.setState({
    ...initialStoryState,
    config: { archetypes: [], missingProviders: [], motion: 'No cuts.', music: [], name: 'x' },
    key: store().key + 1,
    models: [cheap, strong],
    project,
  });

let clip = 0;
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  clip = 0;
  api.saveProject.mockResolvedValue({ id: 'project' });
  api.checkTake.mockResolvedValue({ issues: [], repair: 'none', usable: true });
  api.route.mockResolvedValue([]);
  createVideo.mockImplementation(async () => ({
    data: { generations: [{ asyncTaskId: `task${++clip}`, id: `gen${clip}` }] },
  }));
  getGenerationStatus.mockImplementation(async (id: string) => ({
    error: null,
    generation: { asset: { url: `/clips/${id}` } },
    status: AsyncTaskStatus.Success,
  }));
});
afterEach(() => vi.useRealTimers());

describe('pricing', () => {
  it('lets a pinned model win, then the routed one, then the budget default', () => {
    const project = withStills({ budgetUsd: 3 });
    const quotes = (p: StoryProject) => quoteShots(p, [cheap, strong], layoutSpot(p));
    // $1 a shot does not buy the $1.60 clip.
    expect(quotes(project).a.quote?.model.id).toBe('cheap');
    project.shots.a.route = { model: 'strong', provider: 'fal' };
    expect(quotes(project).a.quote?.model.id).toBe('strong');
    project.shots.a.pinnedRoute = { model: 'cheap', provider: 'fal' };
    expect(quotes(project).a).toMatchObject({ isPinned: true, quote: { cost: 0.4 } });
  });

  it('falls back when a pinned model has been switched off', () => {
    const project = withStills();
    project.shots.a.pinnedRoute = { model: 'retired', provider: 'fal' };
    const quote = quoteShots(project, [cheap], layoutSpot(project)).a;
    expect(quote).toMatchObject({ isPinned: false, quote: { model: { id: 'cheap' } } });
  });
});

describe('layoutSpot', () => {
  it('ignores a voiceover read from an older script', () => {
    const project = withStills();
    project.audio = {
      voice: 'Rachel',
      voiceDurationSec: 30,
      voiceFor: voiceKey(project),
      voiceUrl: '/f/v',
    };
    expect(layoutSpot(project).voice.extraEndCardSeconds).toBeGreaterThan(0);
    project.board!.voiceover = 'Something else entirely.';
    expect(layoutSpot(project)).toMatchObject({ captions: [], voice: { extraEndCardSeconds: 0 } });
  });
});

describe('making clips', () => {
  it('generates, checks and selects a clip for every shot, in one feed topic', async () => {
    load(withStills({ quality: 'draft' }));
    await store().actions.makeClips();
    const { project } = store();
    expect(createVideo).toHaveBeenCalledTimes(3);
    expect(createVideo.mock.calls[0][0]).toMatchObject({
      generationTopicId: 'topic',
      model: 'cheap',
      params: { duration: 4, generateAudio: false, imageUrl: '/f/a' },
    });
    // The last shot also covers the fade to the end card, so it needs the 6s clip.
    expect(project!.spentUsd).toBeCloseTo(1.4);
    for (const id of ['a', 'b', 'c']) {
      const state = project!.shots[id];
      expect(state.selectedTakeId).toBe(state.takes[0].id);
      expect(state.takes[0].status).toBe('success');
    }
    // Nothing left to make, so nothing more is bought.
    await store().actions.makeClips();
    expect(createVideo).toHaveBeenCalledTimes(3);
  });

  it('never goes over budget, even with shots submitted side by side', async () => {
    load(withStills({ budgetUsd: 1, quality: 'draft' }));
    await store().actions.makeClips();
    expect(createVideo).toHaveBeenCalledTimes(2);
    expect(store().project!.spentUsd).toBeCloseTo(0.8);
    expect(store().errors['clip:c']).toBe('OVER_BUDGET');
  });

  it('counts a clip as paid for once it is being made', async () => {
    load(withStills({ quality: 'draft' }));
    let release!: (v: unknown) => void;
    createVideo.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    const making = store().actions.makeClips(['a']);
    await vi.waitFor(() => expect(createVideo).toHaveBeenCalled());
    expect(store().actions.estimate().missing).toBe(2);
    release({ data: { generations: [{ asyncTaskId: 'task', id: 'gen' }] } });
    await making;
    expect(store().actions.estimate().missing).toBe(2);
  });

  it('gives the money back when a request is refused', async () => {
    load(withStills({ quality: 'draft' }));
    createVideo.mockRejectedValue(new Error('refused'));
    await store().actions.makeClips(['a']);
    expect(store().project!.spentUsd).toBe(0);
    expect(store().errors['clip:a']).toBe('refused');
  });

  it('retries a bad take once with the suggested motion, then leaves it to the person', async () => {
    load(withStills({ quality: 'draft' }));
    api.checkTake.mockResolvedValue({
      issues: ['The lid melts.'],
      repair: 'motion',
      revisedText: 'Hold still.',
      usable: false,
    });
    await store().actions.makeClips(['a']);
    expect(createVideo).toHaveBeenCalledTimes(2);
    expect(createVideo.mock.calls[1][0].params.prompt).toContain('Hold still.');
    expect(store().project!.shots.a.takes).toHaveLength(2);
  });

  it('refuses a routing that costs more than what is left', async () => {
    load(withStills({ budgetUsd: 3 }));
    api.route.mockResolvedValue([1, 2, 3].map((shot) => ({ option: 1, reason: 'x', shot })));
    await store().actions.makeClips();
    expect(createVideo.mock.calls.map(([c]) => c.model)).toEqual(['cheap', 'cheap', 'cheap']);
  });

  it('drops late answers once another project is open', async () => {
    load(withStills({ quality: 'draft' }));
    let release!: (v: unknown) => void;
    api.drawFrame.mockReturnValue(new Promise((resolve) => (release = resolve)));
    const drawing = store().actions.drawFrame('a');
    load(withStills({ id: 'other', title: 'Other' }));
    release({ url: '/f/late' });
    await drawing;
    expect(store().project!.shots.a.frameUrl).toBe('/f/a');
  });
});

describe('fixing issues', () => {
  const verdict = (logic: number) => ({
    continuity: 8,
    idea: 8,
    issues: [
      {
        contradiction: false,
        description: 'The cup vanishes.',
        kind: 'logic' as const,
        severity: 'major' as const,
        shots: [2],
      },
    ],
    logic,
    retelling: '',
  });
  const revised = () => {
    const next = board();
    next.shots[1].frame = 'frame b, with the cup';
    return next;
  };

  it('redraws only the shots that changed and keeps a better version', async () => {
    load(withStills({ verdict: verdict(5) }));
    api.revise.mockResolvedValue(revised());
    api.drawFrame.mockResolvedValue({ url: '/f/b2' });
    api.judge.mockResolvedValue({ ...verdict(9), issues: [] });
    expect(await store().actions.fixIssues()).toBe('improved');
    expect(api.drawFrame).toHaveBeenCalledTimes(1);
    expect(store().project!.shots.b.frameUrl).toBe('/f/b2');
    expect(store().project!.shots.a.frameUrl).toBe('/f/a');
  });

  it('matches every redrawn shot to the first one when all of them changed', async () => {
    load(withStills({ verdict: verdict(5) }));
    const next = board();
    for (const shot of next.shots) shot.frame += ' at night';
    api.revise.mockResolvedValue(next);
    api.drawFrame.mockImplementation(async ({ shot }) => ({ url: `/f/${shot.beat}` }));
    api.judge.mockResolvedValue(verdict(9));
    await store().actions.fixIssues();
    expect(api.drawFrame.mock.calls.map(([input]) => input.styleReferenceUrl)).toEqual([
      undefined,
      '/f/hook',
      '/f/hook',
    ]);
  });

  it('leaves the board alone when the rewrite scores no better', async () => {
    load(withStills({ verdict: verdict(5) }));
    api.revise.mockResolvedValue(revised());
    api.drawFrame.mockResolvedValue({ url: '/f/b2' });
    api.judge.mockResolvedValue(verdict(5));
    expect(await store().actions.fixIssues()).toBe('kept');
    expect(store().project!.board!.shots[1].frame).toBe('frame b');
  });
});

describe('saving', () => {
  it('waits for typing to stop, then saves once and keeps the new id', async () => {
    load(createProject());
    api.saveProject.mockResolvedValue({ id: 'new' });
    store().actions.editBrief({ text: 'A' });
    store().actions.editBrief({ text: 'A cup' });
    expect(api.saveProject).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    expect(api.saveProject).toHaveBeenCalledTimes(1);
    expect(store()).toMatchObject({ project: { id: 'new' }, saveState: 'saved' });
  });

  it('keeps saying so when a save fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    load(createProject());
    api.saveProject.mockRejectedValue(new Error('offline'));
    store().actions.editBrief({ text: 'A' });
    await vi.runAllTimersAsync();
    expect(store().saveState).toBe('error');
  });
});

describe('leaving a story', () => {
  const late = () => {
    let release!: (v: unknown) => void;
    const promise = new Promise((resolve) => (release = resolve));
    return { promise, release };
  };
  const other = () => withStills({ id: 'other', quality: 'draft' });

  it('buys nothing in the next story when the voice for the last one arrives', async () => {
    load(withStills({ quality: 'draft' }));
    const voice = late();
    generateVoice.mockReturnValue(voice.promise);
    api.drawEndCard.mockResolvedValue({ url: '/f/end' });
    const producing = store().actions.produce();
    load(other());
    voice.release({ fileId: 'v' });
    await vi.runAllTimersAsync();
    await producing;
    expect(createVideo).not.toHaveBeenCalled();
  });

  it('waits for a clip being ordered, so the paid clip is on record', async () => {
    load(withStills({ quality: 'draft' }));
    const order = late();
    createVideo.mockReturnValueOnce(order.promise);
    void store().actions.makeClips(['a']);
    await vi.waitFor(() => expect(createVideo).toHaveBeenCalled());
    api.getProject.mockResolvedValue(other());
    const opening = store().actions.open('other');
    await Promise.resolve();
    expect(store().project!.id).toBe('project');
    order.release({ data: { generations: [{ asyncTaskId: 'task', id: 'gen' }] } });
    await opening;
    const saved = api.saveProject.mock.calls.map(([p]) => p).findLast((p) => p.id === 'project');
    expect(saved.shots.a.takes).toHaveLength(1);
    expect(store().project!.id).toBe('other');
  });

  it('keeps the story open when it cannot be saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    load(withStills());
    api.saveProject.mockRejectedValue(new Error('offline'));
    store().actions.editProject({ title: 'Mine' });
    expect(await store().actions.startOver()).toBe(false);
    await expect(store().actions.open('other')).rejects.toThrow('Not saved');
    expect(store().project).toMatchObject({ id: 'project', title: 'Mine' });
  });
});

describe('storyboards', () => {
  it('keeps stills and clips when the same board is picked again', async () => {
    const project = withStills();
    project.options = [{ archetypeId: 'x', board: board(), previewUrl: '/f/preview' }];
    project.shots.b.takes = [
      { asyncTaskId: 't', cost: 1, generationId: 'g', id: 'k', model: 'cheap', provider: 'fal', seconds: 4, status: 'success' },
    ];
    project.shots.b.selectedTakeId = 'k';
    load(project);
    store().actions.backToOptions();
    await store().actions.pickOption('x');
    expect(store().project!.shots).toEqual(project.shots);
    expect(api.drawFrame).not.toHaveBeenCalled();
  });

  it('reads the photo again when a story was left before that finished', async () => {
    load(createProject({ options: [{ archetypeId: 'x' }] }));
    useStoryStore.setState((s) => ({
      config: { ...s.config!, archetypes: [{ beats: [], beatsShort: [], description: '', id: 'x', name: 'X' }] },
    }));
    api.describe.mockResolvedValue({ category: '', look: '', name: 'Cup', visibleText: '' });
    api.direct.mockResolvedValue(board());
    api.drawFrame.mockResolvedValue({ url: '/f/1' });
    await store().actions.directOption('x');
    expect(store().project!.options[0].board).toBeDefined();
  });
});

describe('spending with care', () => {
  it('buys no clips when the voiceover failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    load(withStills({ quality: 'draft' }));
    generateVoice.mockRejectedValue(new Error('no voice'));
    api.drawEndCard.mockResolvedValue({ url: '/f/end' });
    await store().actions.produce();
    expect(store().errors.voice).toBe('no voice');
    expect(createVideo).not.toHaveBeenCalled();
  });

  it('never redraws an uploaded still, and keeps the clip made from it', async () => {
    load(withStills({ quality: 'draft' }));
    store().actions.setFrame('a', '/f/mine');
    api.checkTake.mockResolvedValue({ issues: ['Blurry.'], repair: 'frame', usable: false });
    await store().actions.makeClips(['a']);
    expect(api.drawFrame).not.toHaveBeenCalled();
    expect(store().project!.shots.a).toMatchObject({ frameUrl: '/f/mine' });
    expect(store().project!.shots.a.selectedTakeId).toBeDefined();
  });

  it('puts the first clip back when the second try fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    load(withStills({ quality: 'draft' }));
    api.checkTake.mockResolvedValue({ issues: ['Blurry.'], repair: 'frame', usable: false });
    api.drawFrame.mockResolvedValue({ url: '/f/a2' });
    createVideo
      .mockResolvedValueOnce({ data: { generations: [{ asyncTaskId: 't1', id: 'g1' }] } })
      .mockRejectedValueOnce(new Error('refused'));
    await store().actions.makeClips(['a']);
    const { selectedTakeId, takes } = store().project!.shots.a;
    expect(selectedTakeId).toBe(takes[0].id);
  });
});
