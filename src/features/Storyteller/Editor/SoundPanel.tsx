'use client';

import { Flexbox } from '@lobehub/ui';
import { Button, Select, Text, TextArea } from '@lobehub/ui/base-ui';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import { boardSeconds, countWords, wordBudget } from '@/libs/storyteller';
import { getSpeechEngine } from '@/routes/(main)/(create)/video/features/AdVoice/voice';

import Field from '../Field';
import { useStoryStore } from '../store';
import { VOICE_MODEL } from '../store/actions';
import { voiceKey } from '../store/plan';
import { useErrorText } from '../useErrorText';
import { useSpotLayout } from './useSpot';

const SoundPanel = memo(() => {
  const { t } = useTranslation('storyteller');
  const actions = useStoryStore((s) => s.actions);
  const project = useStoryStore((s) => s.project)!;
  const music = useStoryStore((s) => s.config?.music ?? []);
  const jobs = useStoryStore((s) => s.jobs);
  const errors = useStoryStore((s) => s.errors);
  const errorText = useErrorText();
  const { timeline, voice } = useSpotLayout();

  const { audio } = project;
  const board = project.board!;
  const target = boardSeconds(board);
  const budget = wordBudget(target);
  const words = countWords(board.voiceover);
  const fits = words <= budget.max;

  return (
    <Flexbox gap={20} padding={16}>
      <Field
        label={t('script.label')}
        hint={
          <Text fontSize={12} type={fits ? 'secondary' : 'warning'}>
            {t('script.hint', { count: words, max: budget.max, min: budget.min })}
          </Text>
        }
      >
        <TextArea
          aria-label={t('script.label')}
          rows={7}
          value={board.voiceover}
          onChange={(e) => actions.editBoard({ voiceover: e.target.value })}
        />
      </Field>
      <Field label={t('voice.label')}>
        <Select
          options={getSpeechEngine(VOICE_MODEL as any).voices}
          value={audio.voice}
          onChange={(v) => actions.editAudio({ voice: String(v) })}
        />
      </Field>
      <Button
        block
        disabled={!board.voiceover.trim()}
        loading={Boolean(jobs.voice)}
        onClick={() => void actions.makeVoice()}
      >
        {t(jobs.voice ? 'voice.making' : 'voice.make')}
      </Button>
      {audio.voiceUrl && audio.voiceFor !== voiceKey(project) && (
        <Text type={'warning'}>{t('voice.stale')}</Text>
      )}
      {voice.extraEndCardSeconds > 0 && (
        <Text type={'warning'}>
          {t('script.long', { seconds: timeline.totalSeconds, target })}
        </Text>
      )}
      {errors.voice && (
        <Text role={'alert'} type={'danger'}>
          {t('error.voice', { error: errorText(errors.voice) })}
        </Text>
      )}

      <Field hint={board.musicReason} label={t('music.style')}>
        <Select
          options={music.map((m) => ({ label: m.name, value: m.id }))}
          value={board.musicId}
          onChange={(v) => actions.editBoard({ musicId: String(v), musicReason: '' })}
        />
      </Field>
      <Button block loading={Boolean(jobs.music)} onClick={() => void actions.makeMusic()}>
        {t(jobs.music ? 'music.making' : 'music.make')}
      </Button>
      {errors.music && (
        <Text role={'alert'} type={'danger'}>
          {t('error.music', { error: errorText(errors.music) })}
        </Text>
      )}
    </Flexbox>
  );
});

SoundPanel.displayName = 'StorytellerSoundPanel';

export default SoundPanel;
