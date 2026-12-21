'use client';

import { Flexbox } from '@lobehub/ui';
import { Skeleton, toast } from '@lobehub/ui/base-ui';
import { memo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import AsyncBoundary from '@/components/AsyncBoundary';
import { useQueryState } from '@/hooks/useQueryParam';

import BoardPicker from './BoardPicker';
import BriefStep from './BriefStep';
import Editor from './Editor';
import Header from './Header';
import { useStoryStore } from './store';
import { styles } from './style';
import { useStoryContext } from './useStoryteller';

/** Brief, then storyboards to pick from, then the editor. The project decides which one shows. */
const Storyteller = memo(() => {
  const { t } = useTranslation('storyteller');
  const context = useStoryContext();
  const [projectId, setProjectId] = useQueryState('project');
  const actions = useStoryStore((s) => s.actions);
  const openId = useStoryStore((s) => s.project?.id);
  const step = useStoryStore((s) => {
    if (s.project?.board) return 'editor';
    return s.project?.options.length ? 'boards' : 'brief';
  });

  // The address opens a project; a first save puts the new project in the address.
  useEffect(() => {
    if (!projectId) {
      if (!useStoryStore.getState().project) actions.create();
      return;
    }
    actions.open(projectId).catch((error) => {
      console.error('[storyteller] open failed:', error);
      toast.error(t('error.open'));
      actions.create();
      void setProjectId(null);
    });
  }, [actions, projectId, setProjectId, t]);
  useEffect(() => {
    if (openId && openId !== projectId) void setProjectId(openId);
    // Only a new id may change the address, not the other way round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);
  useEffect(() => () => void actions.close(), [actions]);

  const back = async () => {
    await actions.close();
    actions.create();
    void setProjectId(null);
  };

  return (
    <Flexbox height={'100%'} width={'100%'}>
      <Header onBack={() => void back()} />
      <AsyncBoundary
        data={context.ready || undefined}
        error={context.error}
        isLoading={context.isLoading}
        loading={
          <div className={styles.content}>
            <Skeleton.Text rows={4} />
          </div>
        }
        onRetry={context.retry}
      >
        {step === 'editor' && <Editor />}
        {step === 'boards' && <BoardPicker />}
        {step === 'brief' && <BriefStep onOpen={(id) => void setProjectId(id)} />}
      </AsyncBoundary>
    </Flexbox>
  );
});

Storyteller.displayName = 'Storyteller';

export default Storyteller;
