import { useMemo } from 'react';

import { useStoryStore } from '../store';
import { layoutSpot } from '../store/plan';

/** Timing of the open project. Only call inside the editor, where a board exists. */
export const useSpotLayout = () => {
  const project = useStoryStore((s) => s.project)!;
  return useMemo(() => layoutSpot(project), [project]);
};
