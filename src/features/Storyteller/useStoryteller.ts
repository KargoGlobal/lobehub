import isEqual from 'fast-deep-equal';
import { useEffect, useMemo } from 'react';

import { listClipModels } from '@/libs/storyteller';
import { useClientDataSWR } from '@/libs/swr';
import { storytellerService } from '@/services/storyteller';
import { aiProviderSelectors, useAiInfraStore } from '@/store/aiInfra';

import { useStoryStore } from './store';

export const useProjectList = () =>
  useClientDataSWR('storyteller/projects', () => storytellerService.listProjects());

/** Hands the store what it plans with: the kinds of story, and the models switched on. */
export const useStoryContext = () => {
  const actions = useStoryStore((s) => s.actions);
  const { data, error, isLoading, mutate } = useClientDataSWR('storyteller/config', () =>
    storytellerService.getConfig(),
  );
  const providers = useAiInfraStore(aiProviderSelectors.enabledVideoModelList, isEqual);
  const models = useMemo(() => listClipModels(providers), [providers]);

  useEffect(() => {
    if (data) actions.setConfig(data);
  }, [actions, data]);
  useEffect(() => actions.setModels(models), [actions, models]);

  return { error, isLoading, ready: Boolean(data), retry: () => void mutate() };
};
