import { useCallback } from 'react';
import { useLocation } from 'react-router';

import { useWorkspaceAwareNavigate } from '@/features/Workspace/useWorkspaceAwareNavigate';

/**
 * The topic list only sets `?topic=`, which means nothing on a page under
 * `/image` or `/video`. There, go to the main page instead. Returns whether it did.
 */
export const useOpenGenerationPage = (namespace: 'image' | 'video') => {
  const { pathname } = useLocation();
  const navigate = useWorkspaceAwareNavigate();

  return useCallback(
    (topicId?: string) => {
      if (!pathname.includes(`/${namespace}/`)) return false;
      void navigate(topicId ? `/${namespace}?topic=${topicId}` : `/${namespace}`);
      return true;
    },
    [namespace, navigate, pathname],
  );
};
