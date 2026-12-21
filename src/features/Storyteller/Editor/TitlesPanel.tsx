'use client';

import { Flexbox } from '@lobehub/ui';
import { Button, Input, Switch, Text } from '@lobehub/ui/base-ui';
import type { ReactNode } from 'react';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import { countWords, TAGLINE_WORDS_MAX } from '@/libs/storyteller';

import Field from '../Field';
import { useStoryStore } from '../store';
import { useErrorText } from '../useErrorText';

const Toggle = ({
  checked,
  children,
  onChange,
}: {
  checked: boolean;
  children: ReactNode;
  onChange: (on: boolean) => void;
}) => (
  <Flexbox horizontal align={'center'} as={'label'} justify={'space-between'}>
    <span>{children}</span>
    <Switch checked={checked} onChange={onChange} />
  </Flexbox>
);

const TitlesPanel = memo(() => {
  const { t } = useTranslation('storyteller');
  const actions = useStoryStore((s) => s.actions);
  const { board, brief, finish } = useStoryStore((s) => s.project)!;
  const drawing = useStoryStore((s) => Boolean(s.jobs.endCard));
  const failure = useStoryStore((s) => s.errors.endCard);
  const errorText = useErrorText();

  return (
    <Flexbox gap={20} padding={16}>
      <Text weight={600}>{t('finish.title')}</Text>
      <Toggle checked={finish.captions} onChange={(captions) => actions.editFinish({ captions })}>
        {t('finish.captions')}
      </Toggle>
      <Field label={t('finish.message')}>
        <Input
          aria-label={t('finish.message')}
          maxLength={60}
          placeholder={t('finish.messagePlaceholder')}
          value={finish.message}
          onChange={(e) => actions.editFinish({ message: e.target.value })}
        />
      </Field>
      <Toggle
        checked={finish.ctvLoudness}
        onChange={(ctvLoudness) => actions.editFinish({ ctvLoudness })}
      >
        {t('finish.loudness')}
      </Toggle>

      <Text weight={600}>{t('endCard.title')}</Text>
      <Field
        label={t('endCard.tagline')}
        hint={t('endCard.taglineHint', {
          count: countWords(board!.tagline),
          max: TAGLINE_WORDS_MAX,
        })}
      >
        <Input
          aria-label={t('endCard.tagline')}
          maxLength={80}
          value={board!.tagline}
          onChange={(e) => actions.editBoard({ tagline: e.target.value })}
        />
      </Field>
      <Flexbox horizontal align={'center'} as={'label'} justify={'space-between'}>
        <span>{t('endCard.color')}</span>
        <input
          style={{ background: 'none', border: 0, height: 32, padding: 0, width: 48 }}
          type={'color'}
          value={finish.endCardColor}
          onChange={(e) => actions.editFinish({ endCardColor: e.target.value })}
        />
      </Flexbox>
      {brief.brand?.logoUrl && (
        <Toggle checked={finish.showLogo} onChange={(showLogo) => actions.editFinish({ showLogo })}>
          {t('endCard.logo')}
        </Toggle>
      )}
      {brief.photoUrl && (
        <Button block loading={drawing} onClick={() => void actions.drawEndCard()}>
          {t(drawing ? 'endCard.redrawing' : 'endCard.redraw')}
        </Button>
      )}
      {failure && (
        <Text role={'alert'} type={'danger'}>
          {t('error.endCard', { error: errorText(failure) })}
        </Text>
      )}
    </Flexbox>
  );
});

TitlesPanel.displayName = 'StorytellerTitlesPanel';

export default TitlesPanel;
