'use client';

import { Flexbox } from '@lobehub/ui';
import { Button, Text, toast } from '@lobehub/ui/base-ui';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import { actionableIssues } from '@/libs/storyteller';

import { useStoryStore } from '../store';
import { shotState } from '../store/plan';
import { styles } from '../style';
import { useErrorText } from '../useErrorText';

const ReviewPanel = memo(() => {
  const { t } = useTranslation('storyteller');
  const actions = useStoryStore((s) => s.actions);
  const project = useStoryStore((s) => s.project)!;
  const jobs = useStoryStore((s) => s.jobs);
  const failure = useStoryStore((s) => s.errors.review ?? s.errors.fix);
  const errorText = useErrorText();
  const { verdict } = project;
  const shots = project.board!.shots;
  const complete = shots.every((s) => shotState(project, s.id).frameUrl);
  const drawing = Object.keys(jobs).some((job) => job.startsWith('frame:'));
  const reviewing = Boolean(jobs.review);
  const fixing = Boolean(jobs.fix);

  const alert = failure && (
    <Text role={'alert'} type={'danger'}>
      {t('error.review', { error: errorText(failure) })}
    </Text>
  );

  return (
    <Flexbox gap={20} padding={16}>
      {verdict ? (
        <>
          <Flexbox horizontal gap={24}>
            {(['idea', 'logic', 'continuity'] as const).map((k) => (
              <Flexbox gap={4} key={k}>
                <span className={styles.label}>{t(`review.${k}`)}</span>
                <Text fontSize={20} weight={600}>
                  {verdict[k]}/10
                </Text>
              </Flexbox>
            ))}
          </Flexbox>
          {actionableIssues(verdict).length > 0 && (
            <Button
              block
              loading={fixing}
              onClick={async () => {
                const outcome = await actions.fixIssues();
                if (outcome) toast.success(t(`fix.${outcome}`));
              }}
            >
              {t(fixing ? 'action.fixing' : 'action.fix')}
            </Button>
          )}
          {alert}
          <Text type={'secondary'}>{verdict.retelling}</Text>
          {verdict.issues.length === 0 && <Text>{t('review.clean')}</Text>}
          {verdict.issues.map((issue, i) => (
            <Flexbox gap={4} key={i}>
              <Flexbox horizontal gap={8}>
                <Text fontSize={12} type={issue.severity === 'minor' ? 'secondary' : 'warning'}>
                  {t(`review.severity.${issue.severity}`)}
                </Text>
                {issue.shots.length > 0 && (
                  <button
                    className={styles.label}
                    style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0 }}
                    type={'button'}
                    onClick={() => actions.selectShot(shots[issue.shots[0] - 1]?.id)}
                  >
                    {t('review.shots', { shots: issue.shots.join(', ') })}
                  </button>
                )}
              </Flexbox>
              <Text>{issue.description}</Text>
            </Flexbox>
          ))}
        </>
      ) : (
        <>
          <Text type={'secondary'}>{t(reviewing ? 'review.running' : 'review.stale')}</Text>
          <Button
            block
            disabled={!complete || drawing}
            loading={reviewing}
            onClick={() => void actions.review()}
          >
            {t(reviewing ? 'review.running' : 'review.run')}
          </Button>
          {alert}
        </>
      )}
    </Flexbox>
  );
});

ReviewPanel.displayName = 'StorytellerReviewPanel';

export default ReviewPanel;
