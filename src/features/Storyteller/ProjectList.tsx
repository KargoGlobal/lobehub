'use client';

import { Flexbox } from '@lobehub/ui';
import { ActionIcon, confirmModal, Skeleton, Text } from '@lobehub/ui/base-ui';
import { Clapperboard, Trash2 } from 'lucide-react';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import AsyncBoundary from '@/components/AsyncBoundary';
import { storytellerService } from '@/services/storyteller';

import { styles } from './style';
import { useProjectList } from './useStoryteller';

/** Nothing is shown until there is something to come back to. */
const ProjectList = memo<{ onOpen: (id: string) => void }>(({ onOpen }) => {
  const { t } = useTranslation(['storyteller', 'common']);
  const { data, error, isLoading, mutate } = useProjectList();
  if (data?.length === 0) return null;

  return (
    <Flexbox gap={12}>
      <Text weight={500}>{t('projects.title')}</Text>
      <AsyncBoundary
        data={data}
        error={error}
        isLoading={isLoading}
        loading={<Skeleton.Text rows={4} />}
        onRetry={() => void mutate()}
      >
        <div className={styles.cards}>
          {data?.map((project) => (
            <Flexbox className={styles.card} key={project.id} style={{ position: 'relative' }}>
              <button
                className={styles.filmItem}
                style={{ border: 0, borderRadius: 0, flex: 'none' }}
                type={'button'}
                onClick={() => onOpen(project.id)}
              >
                <div className={styles.thumb} style={{ aspectRatio: '16 / 9' }}>
                  {project.coverUrl ? (
                    <img alt={''} className={styles.media} loading={'lazy'} src={project.coverUrl} />
                  ) : (
                    <Flexbox align={'center'} height={'100%'} justify={'center'}>
                      <Clapperboard size={24} />
                    </Flexbox>
                  )}
                </div>
                <Flexbox gap={4} padding={12} style={{ paddingInlineEnd: 44 }}>
                  <Text ellipsis>{project.title || t('header.untitled')}</Text>
                  <span className={styles.label}>
                    {new Date(project.updatedAt).toLocaleDateString()}
                  </span>
                </Flexbox>
              </button>
              <ActionIcon
                icon={Trash2}
                size={'small'}
                style={{ insetBlockEnd: 16, insetInlineEnd: 8, position: 'absolute' }}
                title={t('projects.delete')}
                onClick={() =>
                  confirmModal({
                    cancelText: t('cancel', { ns: 'common' }),
                    content: t('projects.deleteBody'),
                    okButtonProps: { danger: true },
                    okText: t('projects.delete'),
                    onOk: async () => {
                      await storytellerService.removeProject(project.id);
                      await mutate();
                    },
                    title: t('projects.delete'),
                  })
                }
              />
            </Flexbox>
          ))}
        </div>
      </AsyncBoundary>
    </Flexbox>
  );
});

ProjectList.displayName = 'StorytellerProjectList';

export default ProjectList;
