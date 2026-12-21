import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { STORY_BAD_ANSWER, STORY_PHOTO_SHOWS_FACE } from '@/libs/storyteller';

const KNOWN = {
  InvalidProviderAPIKey: 'error.badKey',
  OVER_BUDGET: 'error.overBudget',
  [STORY_BAD_ANSWER]: 'error.badAnswer',
  [STORY_PHOTO_SHOWS_FACE]: 'error.photoShowsFace',
} as const;

/** Error codes in words. Anything else is already a sentence from the server. */
export const useErrorText = () => {
  const { t } = useTranslation('storyteller');
  return useCallback(
    (error: string) => {
      const code = (Object.keys(KNOWN) as (keyof typeof KNOWN)[]).find((c) => error.includes(c));
      return code ? t(KNOWN[code]) : error;
    },
    [t],
  );
};
