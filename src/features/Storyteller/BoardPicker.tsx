'use client';

import { Flexbox } from '@lobehub/ui';
import { Button, Skeleton, Text } from '@lobehub/ui/base-ui';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import type { StoryBoardOption } from '@/libs/storyteller/types';

import { isBusy, useStoryStore } from './store';
import { styles } from './style';
import { useErrorText } from './useErrorText';

const BoardCard = memo<{ option: StoryBoardOption }>(({ option }) => {
  const { t } = useTranslation('storyteller');
  const actions = useStoryStore((s) => s.actions);
  const job = `option:${option.archetypeId}`;
  const errorText = useErrorText();
  const working = useStoryStore((s) => Boolean(s.jobs[job]));
  const waiting = useStoryStore((s) => Boolean(s.jobs.describe));
  const error = useStoryStore((s) => s.errors[job]);
  const archetype = useStoryStore((s) =>
    s.config?.archetypes.find((a) => a.id === option.archetypeId),
  );
  const ratio = useStoryStore((s) => s.project?.brief.aspectRatio ?? '16:9').replace(':', ' / ');
  const { board, previewUrl } = option;

  return (
    <Flexbox aria-busy={working || waiting} className={styles.card}>
      <div className={styles.thumb} style={{ aspectRatio: ratio, maxHeight: 360 }}>
        {previewUrl ? (
          <img alt={board?.logline ?? ''} className={styles.media} src={previewUrl} />
        ) : (
          (working || waiting) && <Skeleton height={'100%'} radius={0} width={'100%'} />
        )}
      </div>
      <Flexbox flex={1} gap={12} padding={16}>
        <Flexbox gap={4}>
          <Text as={'h2'} fontSize={16} weight={600}>
            {archetype?.name ?? option.archetypeId}
          </Text>
          <Text type={'secondary'}>{board?.logline ?? archetype?.description}</Text>
        </Flexbox>
        {board && (
          <Text fontSize={12} type={'secondary'}>
            {board.shots.map((s) => `${t(`beat.${s.beat}`)} ${s.durationSec}s`).join(' · ')}
          </Text>
        )}
        {board && <Text italic>“{board.voiceover}”</Text>}
        {!board && (working || waiting) && (
          <Text role={'status'} type={'secondary'}>
            {t('archetype.working')}
          </Text>
        )}
        {error && (
          <Text role={'alert'} type={'danger'}>
            {t('archetype.failed', { error: errorText(error) })}
          </Text>
        )}
        <Flexbox flex={1} />
        {board ? (
          <Button block onClick={() => void actions.pickOption(option.archetypeId)}>
            {t('action.use')}
          </Button>
        ) : (
          !working &&
          !waiting && (
            <Button block onClick={() => void actions.directOption(option.archetypeId)}>
              {t('action.retry')}
            </Button>
          )
        )}
      </Flexbox>
    </Flexbox>
  );
});

BoardCard.displayName = 'StorytellerBoardCard';

const BoardPicker = memo(() => {
  const { t } = useTranslation('storyteller');
  const actions = useStoryStore((s) => s.actions);
  const options = useStoryStore((s) => s.project?.options ?? []);
  const busy = useStoryStore((s) => isBusy(s.jobs, 'describe') || isBusy(s.jobs, 'option'));

  return (
    <div className={styles.scroll}>
      <Flexbox className={styles.content} gap={24}>
        <Flexbox horizontal align={'flex-start'} gap={16} justify={'space-between'} wrap={'wrap'}>
          <Flexbox gap={4}>
            <Text as={'h1'} fontSize={20} weight={600}>
              {t('boards.title')}
            </Text>
            <Text type={'secondary'}>{t('boards.subtitle')}</Text>
          </Flexbox>
          <Button disabled={busy} onClick={actions.backToBrief}>
            {t('action.editBrief')}
          </Button>
        </Flexbox>
        <div className={styles.cards}>
          {options.map((option) => (
            <BoardCard key={option.archetypeId} option={option} />
          ))}
        </div>
      </Flexbox>
    </div>
  );
});

BoardPicker.displayName = 'StorytellerBoardPicker';

export default BoardPicker;
