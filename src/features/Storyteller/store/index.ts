import { shallow } from 'zustand/shallow';
import { createWithEqualityFn } from 'zustand/traditional';

import type { ClipModel } from '@/libs/storyteller';
import type {
  StoryArchetype,
  StoryBoard,
  StoryMusicStyle,
  StoryProject,
  StoryShot,
  StoryShotState,
} from '@/libs/storyteller/types';

import { StoryActions } from './actions';

export interface StoryConfig {
  archetypes: Pick<StoryArchetype, 'beats' | 'beatsShort' | 'description' | 'id' | 'name'>[];
  /** Without a key for these nothing can be planned or drawn. */
  missingProviders: string[];
  motion: string;
  music: StoryMusicStyle[];
  name: string;
}

/**
 * Work in flight, by step: `describe`, `option:<archetype>`, `frame:<shot>`,
 * `clip:<shot>`, `review`, `fix`, `route`, `voice`, `music`, `endCard`, `finish`.
 */
export type StoryJob = string;

export interface StoryState {
  config?: StoryConfig;
  /** Last failure per step, cleared when the step runs again. */
  errors: Record<StoryJob, string>;
  jobs: Record<StoryJob, true>;
  /** Changes with every project opened, so late answers can't land in the wrong one. */
  key: number;
  models: ClipModel[];
  project?: StoryProject;
  saveState: 'error' | 'saved' | 'saving';
  selectedShotId?: string;
}

export interface StoryStore extends StoryState {
  actions: StoryActions;
}

export const initialStoryState: StoryState = {
  errors: {},
  jobs: {},
  key: 0,
  models: [],
  saveState: 'saved',
};

export const useStoryStore = createWithEqualityFn<StoryStore>()(
  (set, get) => ({ ...initialStoryState, actions: new StoryActions(set, get) }),
  shallow,
);

export const isBusy = (jobs: StoryState['jobs'], prefix: string) =>
  Object.keys(jobs).some((job) => job === prefix || job.startsWith(`${prefix}:`));

export type { StoryBoard, StoryProject, StoryShot, StoryShotState };
