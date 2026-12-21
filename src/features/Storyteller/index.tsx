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
      const { project, saveState } = useStoryStore.getState();
      toast.error(t(saveState === 'error' ? 'error.unsaved' : 'error.open'));
      if (!project) actions.create();
      void setProjectId(project?.id ?? null);
    });
  }, [actions, projectId, setProjectId, t]);
  useEffect(() => {
    if (openId && !projectId) void setProjectId(openId);
    // An address that names a project wins; the effect above opens it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);
  // The story stays open, and its work carries on, while the person looks at another page.
  useEffect(() => () => void actions.flush(), [actions]);

  const back = async () => {
    if (await actions.startOver()) void setProjectId(null);
    else toast.error(t('error.unsaved'));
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
