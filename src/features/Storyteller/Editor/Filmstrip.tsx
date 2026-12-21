'use client';

import { Flexbox } from '@lobehub/ui';
import { Button, Text } from '@lobehub/ui/base-ui';
import { CircleAlert, CircleCheck, Image, LoaderCircle, Plus, SquareDashed } from 'lucide-react';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import { SHOTS_MAX } from '@/libs/storyteller';
import type { StoryShot } from '@/libs/storyteller/types';

import { useStoryStore } from '../store';
import { EMPTY_SHOT, selectedTake } from '../store/plan';
import { styles } from '../style';

const ICONS = {
  check: CircleAlert,
  clip: CircleCheck,
  drawing: LoaderCircle,
  error: CircleAlert,
  generating: LoaderCircle,
  none: SquareDashed,
  still: Image,
};

const useShotStatus = (id: string): keyof typeof ICONS =>
  useStoryStore((s) => {
    if (s.jobs[`clip:${id}`]) return 'generating';
    if (s.jobs[`frame:${id}`]) return 'drawing';
    if (s.errors[`clip:${id}`] || s.errors[`frame:${id}`]) return 'error';
    const state = s.project?.shots[id];
    const take = state && selectedTake(state);
    if (take) return take.check?.usable === false ? 'check' : 'clip';
    return state?.frameUrl ? 'still' : 'none';
  });

const FilmItem = memo<{ index: number; shot: StoryShot }>(({ index, shot }) => {
  const { t } = useTranslation('storyteller');
  const actions = useStoryStore((s) => s.actions);
  const selected = useStoryStore((s) => s.selectedShotId === shot.id);
  const frameUrl = useStoryStore((s) => (s.project?.shots[shot.id] ?? EMPTY_SHOT).frameUrl);
  const status = useShotStatus(shot.id);
  const Icon = ICONS[status];

  return (
    <button
      aria-pressed={selected}
      className={styles.filmItem}
      type={'button'}
      onClick={() => actions.selectShot(shot.id)}
    >
      <div className={styles.thumb} style={{ aspectRatio: '16 / 9' }}>
        {frameUrl && <img alt={''} className={styles.media} src={frameUrl} />}
      </div>
      <Flexbox gap={4} padding={8}>
        <Flexbox horizontal align={'center'} justify={'space-between'}>
          <Text ellipsis fontSize={12} weight={500}>
            {index + 1}. {t(`beat.${shot.beat}`)}
          </Text>
          <span className={styles.label}>{shot.durationSec}s</span>
        </Flexbox>
        <Flexbox horizontal align={'center'} className={styles.label} gap={4}>
          <Icon aria-hidden size={12} />
          {t(`shot.status.${status}`)}
        </Flexbox>
      </Flexbox>
    </button>
  );
});

FilmItem.displayName = 'StorytellerFilmItem';

const Filmstrip = memo(() => {
  const { t } = useTranslation('storyteller');
  const actions = useStoryStore((s) => s.actions);
  const shots = useStoryStore((s) => s.project?.board?.shots ?? []);
  const selectedId = useStoryStore((s) => s.selectedShotId);

  return (
    <div className={styles.film}>
      {shots.map((shot, i) => (
        <FilmItem index={i} key={shot.id} shot={shot} />
      ))}
      {shots.length < SHOTS_MAX && (
        <Button
          icon={Plus}
          style={{ flexShrink: 0, height: 'auto' }}
          type={'text'}
          onClick={() => actions.addShot(selectedId)}
        >
          {t('action.addShot')}
        </Button>
      )}
    </div>
  );
});

Filmstrip.displayName = 'StorytellerFilmstrip';

export default Filmstrip;
