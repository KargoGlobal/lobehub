'use client';

import { Flexbox } from '@lobehub/ui';
import { ActionIcon, Button, Select, SliderWithInput, Text, TextArea } from '@lobehub/ui/base-ui';
import { ChevronLeft, ChevronRight, RefreshCw, Trash2, Upload } from 'lucide-react';
import { memo, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { SHOT_SECONDS_MAX, SHOT_SECONDS_MIN, SHOTS_MIN } from '@/libs/storyteller';
import {
  STORY_BEATS,
  STORY_TRANSITIONS,
  type StoryBeat,
  type StoryTransition,
} from '@/libs/storyteller/types';
import { CAMERA_MOVES } from '@/routes/(main)/(create)/video/features/CameraDirector/compiler';

import Field from '../Field';
import { useStoryStore } from '../store';
import { quoteShots, shotState } from '../store/plan';
import { styles } from '../style';
import { useErrorText } from '../useErrorText';
import { useImageUpload } from '../useImageUpload';
import { useSpotLayout } from './useSpot';

const AUTO = 'auto';
export const usd = (n: number) => `$${n.toFixed(2)}`;

/** Every take stays; one of them, or the still, is in the cut. */
const Takes = memo<{ id: string }>(({ id }) => {
  const { t } = useTranslation('storyteller');
  const actions = useStoryStore((s) => s.actions);
  const state = useStoryStore((s) => s.project?.shots[id]);
  const takes = state?.takes.filter((take) => take.status === 'success') ?? [];
  if (!state || takes.length === 0) return null;
  const current = takes.find((take) => take.id === state.selectedTakeId);

  return (
    <Field label={t('shot.takes')}>
      <Flexbox horizontal gap={8} wrap={'wrap'}>
        <button
          aria-label={t('shot.takeStill')}
          aria-pressed={!current}
          className={styles.take}
          title={t('shot.takeStill')}
          type={'button'}
          onClick={() => actions.selectTake(id)}
        >
          {state.frameUrl && <img alt={''} className={styles.media} src={state.frameUrl} />}
        </button>
        {takes.map((take, i) => (
          <button
            aria-label={t('shot.take', { number: i + 1 })}
            aria-pressed={take === current}
            className={styles.take}
            key={take.id}
            title={`${t('shot.take', { number: i + 1 })} · ${take.model} · ${usd(take.cost)}`}
            type={'button'}
            onClick={() => actions.selectTake(id, take.id)}
          >
            <video muted className={styles.media} preload={'metadata'} src={take.url} />
          </button>
        ))}
      </Flexbox>
      {current?.check && (
        <Text fontSize={12} type={current.check.usable ? 'secondary' : 'warning'}>
          {current.check.usable
            ? t('shot.check.ok')
            : t('shot.check.issues', { issues: current.check.issues.join(' ') })}
        </Text>
      )}
    </Field>
  );
});

Takes.displayName = 'StorytellerTakes';

const ShotPanel = memo(() => {
  const { t } = useTranslation('storyteller');
  const actions = useStoryStore((s) => s.actions);
  const project = useStoryStore((s) => s.project)!;
  const models = useStoryStore((s) => s.models);
  const selectedId = useStoryStore((s) => s.selectedShotId);
  const jobs = useStoryStore((s) => s.jobs);
  const errors = useStoryStore((s) => s.errors);
  const errorText = useErrorText();
  const layout = useSpotLayout();
  const picker = useRef<HTMLInputElement>(null);
  const { upload, uploading } = useImageUpload((url) => actions.setFrame(selectedId!, url));

  const shots = project.board!.shots;
  const index = shots.findIndex((s) => s.id === selectedId);
  const shot = shots[index];
  if (!shot) return null;

  const state = shotState(project, shot.id);
  const { isPinned, options, quote } = quoteShots(project, models, layout)[shot.id];
  const drawing = Boolean(jobs[`frame:${shot.id}`]);
  const generating = Boolean(jobs[`clip:${shot.id}`]);
  const error = errors[`frame:${shot.id}`] ?? errors[`clip:${shot.id}`];
  const stale = Boolean(state.frameUrl && state.frameText !== shot.frame);

  return (
    <Flexbox gap={20} padding={16}>
      <Flexbox horizontal align={'center'} justify={'space-between'}>
        <Text weight={600}>{t('shot.label', { number: index + 1 })}</Text>
        <Flexbox horizontal gap={4}>
          <ActionIcon
            disabled={index === 0}
            icon={ChevronLeft}
            size={'small'}
            title={t('shot.moveEarlier')}
            onClick={() => actions.moveShot(shot.id, -1)}
          />
          <ActionIcon
            disabled={index === shots.length - 1}
            icon={ChevronRight}
            size={'small'}
            title={t('shot.moveLater')}
            onClick={() => actions.moveShot(shot.id, 1)}
          />
          <ActionIcon
            disabled={shots.length <= SHOTS_MIN}
            icon={Trash2}
            size={'small'}
            title={t('shot.remove')}
            onClick={() => actions.removeShot(shot.id)}
          />
        </Flexbox>
      </Flexbox>

      <Field hint={stale ? t('shot.stale') : undefined} label={t('shot.frame')}>
        <TextArea
          aria-label={t('shot.frame')}
          rows={5}
          value={shot.frame}
          onChange={(e) => actions.editShot(shot.id, { frame: e.target.value })}
        />
        <Flexbox horizontal gap={8}>
          <Button
            disabled={!shot.frame.trim() || generating}
            icon={RefreshCw}
            loading={drawing}
            size={'small'}
            onClick={() => void actions.drawFrame(shot.id)}
          >
            {t(drawing ? 'shot.redrawing' : 'shot.redraw')}
          </Button>
          <Button
            disabled={drawing || generating}
            icon={Upload}
            loading={uploading}
            size={'small'}
            onClick={() => picker.current?.click()}
          >
            {t('shot.upload')}
          </Button>
          <input
            hidden
            accept={'image/png,image/jpeg,image/webp'}
            ref={picker}
            type={'file'}
            onChange={(e) => {
              void upload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </Flexbox>
      </Field>

      <Field
        label={t('shot.motion')}
        extra={
          <Select
            aria-label={t('shot.camera')}
            options={CAMERA_MOVES.map(({ id, label }) => ({ label, value: id }))}
            placeholder={t('shot.camera')}
            size={'small'}
            value={null as any}
            variant={'borderless'}
            onChange={(id) => {
              const move = CAMERA_MOVES.find((m) => m.id === id);
              if (!move) return;
              actions.editShot(shot.id, {
                motion: `${shot.motion.trim()} Camera: ${move.label.toLowerCase()}.`.trim(),
              });
            }}
          />
        }
      >
        <TextArea
          aria-label={t('shot.motion')}
          rows={3}
          value={shot.motion}
          onChange={(e) => actions.editShot(shot.id, { motion: e.target.value })}
        />
      </Field>

      <Field label={t('shot.duration')}>
        <SliderWithInput
          max={SHOT_SECONDS_MAX}
          min={SHOT_SECONDS_MIN}
          step={0.5}
          value={shot.durationSec}
          onChange={(v) => actions.editShot(shot.id, { durationSec: Number(v) })}
        />
      </Field>

      <Flexbox horizontal gap={12}>
        <Flexbox flex={1}>
          <Field label={t('shot.beat')}>
            <Select
              options={STORY_BEATS.map((b) => ({ label: t(`beat.${b}`), value: b }))}
              value={shot.beat}
              onChange={(v) => actions.editShot(shot.id, { beat: v as StoryBeat })}
            />
          </Field>
        </Flexbox>
        {index > 0 && (
          <Flexbox flex={1}>
            <Field label={t('shot.transition')}>
              <Select
                value={shot.transitionIn}
                options={STORY_TRANSITIONS.map((v) => ({
                  label: t(`transition.${v}`),
                  value: v,
                }))}
                onChange={(v) =>
                  actions.editShot(shot.id, { transitionIn: v as StoryTransition })
                }
              />
            </Field>
          </Flexbox>
        )}
      </Flexbox>

      <Field
        label={t('shot.model')}
        hint={
          !isPinned && quote
            ? t('shot.autoReason', {
                model: quote.model.name,
                reason: state.route?.model === quote.model.id ? (state.route.reason ?? '') : '',
              })
            : undefined
        }
      >
        <Select
          value={isPinned && quote ? `${quote.model.provider}/${quote.model.id}` : AUTO}
          options={[
            { label: t('shot.auto'), value: AUTO },
            ...options.map((q) => ({
              label: `${q.model.name} · ${q.seconds}s · ${usd(q.cost)}`,
              value: `${q.model.provider}/${q.model.id}`,
            })),
          ]}
          onChange={(v) => {
            const pick = options.find((q) => `${q.model.provider}/${q.model.id}` === v);
            actions.pinRoute(
              shot.id,
              pick && { model: pick.model.id, provider: pick.model.provider },
            );
          }}
        />
        {options.length === 0 && <Text type={'warning'}>{t('shot.noModel')}</Text>}
      </Field>

      <Button
        block
        disabled={!state.frameUrl || !quote || drawing}
        loading={generating}
        onClick={() => void actions.makeClips([shot.id])}
      >
        {generating
          ? t('action.generating')
          : t('shot.generate', { cost: usd(quote?.cost ?? 0) })}
      </Button>
      <Text fontSize={12} type={'secondary'}>
        {t('shot.retryHint')}
      </Text>
      {error && (
        <Text role={'alert'} type={'danger'}>
          {errorText(error)}
        </Text>
      )}
      <Takes id={shot.id} />
    </Flexbox>
  );
});

ShotPanel.displayName = 'StorytellerShotPanel';

export default ShotPanel;
