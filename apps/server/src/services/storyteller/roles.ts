export interface StoryModelRef {
  model: string;
  provider: string;
}

/**
 * Which model does which job. Change one without a code change by setting
 * `STORYTELLER_MODELS`, for example `{"judge":"google:gemini-4-neon"}` — any
 * provider this deployment has credentials for works, as long as it supports
 * structured output (director, judge, router, watcher), image editing (frame)
 * or word-level transcription (transcribe).
 *
 * Video models are not a role: every enabled model that takes a start frame is
 * a candidate for every shot.
 */
export const STORY_ROLE_DEFAULTS = {
  /** Writes and revises boards. */
  director: 'fal:anthropic/claude-opus-5.5',
  /** Draws stills from the product photo. */
  frame: 'fal:google/nano-banana-3',
  /** Reviews boards. A different family from the director, so it isn't grading itself. */
  judge: 'fal:google/gemini-4-neon',
  /** Picks a video model per shot. */
  router: 'fal:anthropic/claude-sonnet-5.5',
  transcribe: 'fal:fal-ai/elevenlabs/speech-to-text/scribe-v2',
  /** Looks at generated clips, and at the product photo. */
  watcher: 'fal:anthropic/claude-sonnet-5.5',
} as const;
export type StoryRole = keyof typeof STORY_ROLE_DEFAULTS;

const parseRef = (value: string): StoryModelRef => {
  const at = value.indexOf(':');
  if (at < 1 || at === value.length - 1) {
    throw new Error(`Storyteller model must look like "provider:model", got "${value}"`);
  }
  return { model: value.slice(at + 1), provider: value.slice(0, at) };
};

export const resolveStoryRole = (role: StoryRole): StoryModelRef => {
  const overrides = process.env.STORYTELLER_MODELS;
  if (overrides) {
    try {
      const value = JSON.parse(overrides)[role];
      if (typeof value === 'string') return parseRef(value);
    } catch (error) {
      console.error(`[storyteller] ignoring STORYTELLER_MODELS for ${role}:`, error);
    }
  }
  return parseRef(STORY_ROLE_DEFAULTS[role]);
};
