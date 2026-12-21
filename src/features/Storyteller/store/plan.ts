import {
  alignScript,
  buildCaptions,
  buildTimeline,
  type CaptionCue,
  type ClipModel,
  type ClipQuote,
  defaultQuote,
  END_CARD_SECONDS,
  estimateWords,
  fitVoice,
  isSameRoute,
  quoteAll,
  type StoryTimeline,
  type VoiceFit,
} from '@/libs/storyteller';
import type { StoryProject, StoryShotState, StoryTake } from '@/libs/storyteller/types';

export const EMPTY_SHOT: StoryShotState = { takes: [] };

export const shotState = (project: StoryProject, id: string): StoryShotState =>
  project.shots[id] ?? EMPTY_SHOT;

export const selectedTake = (state: StoryShotState): StoryTake | undefined =>
  state.takes.find((take) => take.id === state.selectedTakeId && take.status === 'success');

export const voiceKey = (project: StoryProject) =>
  `${project.audio.voice}|${project.board?.voiceover.trim() ?? ''}`;

export const endCardKey = (project: StoryProject) =>
  `${project.finish.endCardColor}|${project.brief.photoUrl ?? ''}|${project.brief.aspectRatio}`;

export interface SpotLayout {
  captions: CaptionCue[];
  timeline: StoryTimeline;
  voice: VoiceFit;
}

/** The one timing calculation: the preview, the prices and the export all use it. */
export const layoutSpot = (project: StoryProject): SpotLayout => {
  const board = project.board ?? { shots: [], voiceover: '' };
  const base = buildTimeline(board);
  const { audio } = project;
  const hasVoice = Boolean(audio.voiceUrl && audio.voiceFor === voiceKey(project));
  const voice = fitVoice(hasVoice ? (audio.voiceDurationSec ?? 0) : 0, base.totalSeconds);
  const timeline = buildTimeline(board, END_CARD_SECONDS + voice.extraEndCardSeconds);
  if (!project.finish.captions || !hasVoice || !audio.voiceDurationSec) {
    return { captions: [], timeline, voice };
  }
  const words = audio.words?.length
    ? alignScript(board.voiceover, audio.words)
    : estimateWords(board.voiceover, audio.voiceDurationSec);
  // The end card has its own words; captions stop where it starts.
  const captions = buildCaptions(words, voice.tempo)
    .filter((cue) => cue.start < timeline.endCard.start)
    .map((cue) => ({ ...cue, end: Math.min(cue.end, timeline.endCard.start) }));
  return { captions, timeline, voice };
};

export interface ShotQuote {
  isPinned: boolean;
  options: ClipQuote[];
  quote?: ClipQuote;
}

/**
 * What a shot will be made with, and for how much. The person's pick wins, then
 * the routed one, then a price-based default. A pick that can't make a shot this
 * long, or whose model has since been switched off, falls through.
 */
export const quoteShots = (
  project: StoryProject,
  models: ClipModel[],
  layout: SpotLayout,
): Record<string, ShotQuote> => {
  const share = project.budgetUsd / Math.max(1, layout.timeline.shots.length);
  return Object.fromEntries(
    layout.timeline.shots.map((shot) => {
      const state = shotState(project, shot.id);
      const options = quoteAll(models, shot.clipSeconds);
      const pinned = options.find((q) => isSameRoute(state.pinnedRoute, q.model));
      const routed = options.find((q) => isSameRoute(state.route, q.model));
      const quote = pinned ?? routed ?? defaultQuote(options, project.quality, share);
      return [shot.id, { isPinned: Boolean(pinned), options, quote }];
    }),
  );
};

export const createProject = (patch: Partial<StoryProject> = {}): StoryProject => ({
  audio: { voice: 'Rachel' },
  brief: { aspectRatio: '16:9', lengthSec: 15, text: '' },
  budgetUsd: 10,
  finish: {
    captions: true,
    ctvLoudness: true,
    endCardColor: '#1f2a37',
    message: '',
    showLogo: true,
  },
  options: [],
  quality: 'final',
  shots: {},
  spentUsd: 0,
  title: '',
  version: 1,
  ...patch,
});
