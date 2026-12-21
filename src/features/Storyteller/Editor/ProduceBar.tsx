'use client';

import { Flexbox } from '@lobehub/ui';
import { Button, InputNumber, Popover, Segmented, Text } from '@lobehub/ui/base-ui';
import { Download } from 'lucide-react';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import type { StoryQuality } from '@/libs/storyteller/types';

import Field from '../Field';
import { isBusy, useStoryStore } from '../store';
import { selectedTake, shotState } from '../store/plan';
import { styles } from '../style';
import { useErrorText } from '../useErrorText';
import { usd } from './ShotPanel';

const ProduceBar = memo(() => {
  const { t } = useTranslation('storyteller');
  const actions = useStoryStore((s) => s.actions);
  const errorText = useErrorText();
  const project = useStoryStore((s) => s.project)!;
  const { budgetUsd, finalUrl, quality, spentUsd } = project;
  const busy = useStoryStore(
    (s) =>
      ['clip', 'route', 'voice', 'music', 'finish', 'endCard', 'frame', 'fix'].some((job) =>
        isBusy(s.jobs, job),
      ),
  );
  const finishing = useStoryStore((s) => Boolean(s.jobs.finish));
  const filming = useStoryStore((s) => isBusy(s.jobs, 'clip'));
  const producing = filming || finishing;
  const errors = useStoryStore((s) => s.errors);
  const failures = (['voice', 'music', 'endCard', 'finish'] as const).filter((k) => errors[k]);
  const { missing, total } = actions.estimate();
  const left = Math.max(0, budgetUsd - spentUsd);
  const short = missing > 0 && total > left + 1e-6;
  // Neither a clip nor a cut can be made from a shot without a picture.
  const empty = project.board!.shots.flatMap((s, i) => {
    const state = shotState(project, s.id);
    return state.frameUrl || selectedTake(state) ? [] : [i + 1];
  });
  const blocked = empty.length > 0;

  return (
    <Flexbox gap={8}>
      <Flexbox horizontal align={'center'} gap={12} wrap={'wrap'}>
        <Segmented
          size={'small'}
          value={quality}
          options={[
            { label: t('quality.draft'), title: t('quality.hintDraft'), value: 'draft' },
            { label: t('quality.final'), title: t('quality.hintFinal'), value: 'final' },
          ]}
          onChange={(v) => actions.editProject({ quality: v as StoryQuality })}
        />
        <Popover
          trigger={'click'}
          content={
            <div style={{ width: 240 }}>
              <Field hint={t('budget.limitHint')} label={t('budget.limit')}>
                <InputNumber
                  aria-label={t('budget.limit')}
                  max={500}
                  min={0}
                  prefix={'$'}
                  value={budgetUsd}
                  onChange={(v) => actions.editProject({ budgetUsd: Number(v) || 0 })}
                />
              </Field>
            </div>
          }
        >
          <Button size={'small'} type={'text'}>
            {t('budget.left', { left: usd(left), total: usd(budgetUsd) })}
          </Button>
        </Popover>
        {missing > 0 && !short && (
          <span className={styles.label}>
            {t('budget.missing', { cost: usd(total), count: missing })}
          </span>
        )}
        <Flexbox flex={1} />
        {finalUrl && (
          <Button download href={finalUrl} icon={Download} target={'_blank'}>
            {t('action.download')}
          </Button>
        )}
        {missing > 0 || filming ? (
          <>
            <Button disabled={busy || blocked} onClick={() => void actions.finish()}>
              {t(finishing ? 'action.finishing' : 'action.finish')}
            </Button>
            <Button
              disabled={(busy && !producing) || short || blocked}
              loading={producing}
              type={'primary'}
              onClick={() => void actions.produce()}
            >
              {t(producing ? 'action.generating' : 'action.generate')}
            </Button>
          </>
        ) : (
          <Button
            disabled={(busy && !producing) || blocked}
            loading={producing}
            type={finalUrl ? 'default' : 'primary'}
            onClick={() => void actions.finish()}
          >
            {t(finishing ? 'action.finishing' : 'action.recut')}
          </Button>
        )}
      </Flexbox>
      {short && (
        <Text type={'warning'}>{t('budget.over', { cost: usd(total), left: usd(left) })}</Text>
      )}
      {blocked && !busy && (
        <Text type={'warning'}>
          {t('error.noStill', { count: empty.length, shots: empty.join(', ') })}
        </Text>
      )}
      {failures.map((step) => (
        <Text key={step} role={'alert'} type={'danger'}>
          {t(`error.${step}`, { error: errorText(errors[step]) })}
        </Text>
      ))}
    </Flexbox>
  );
});

ProduceBar.displayName = 'StorytellerProduceBar';

export default ProduceBar;
