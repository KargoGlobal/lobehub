'use client';

import { ActionIcon, Button, Input, Text } from '@lobehub/ui/base-ui';
import { ArrowLeft } from 'lucide-react';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import NavHeader from '@/features/NavHeader';

import { useStoryStore } from './store';
import { styles } from './style';

const Header = memo<{ onBack: () => void }>(({ onBack }) => {
  const { t } = useTranslation('storyteller');
  const actions = useStoryStore((s) => s.actions);
  const title = useStoryStore((s) => s.project?.title);
  const started = useStoryStore((s) => Boolean(s.project?.options.length || s.project?.board));
  const saveState = useStoryStore((s) => s.saveState);

  return (
    <NavHeader
      left={
        <>
          <ActionIcon icon={ArrowLeft} size={'small'} title={t('action.back')} onClick={onBack} />
          {started ? (
            <Input
              aria-label={t('header.title')}
              placeholder={t('header.untitled')}
              style={{ flex: '0 1 280px', fontWeight: 500, minWidth: 0 }}
              value={title}
              variant={'borderless'}
              onChange={(e) => actions.editProject({ title: e.target.value })}
            />
          ) : (
            <Text ellipsis weight={500}>
              {t('header.title')}
            </Text>
          )}
        </>
      }
      right={
        started && (
          <span aria-live={'polite'} style={{ whiteSpace: 'nowrap' }}>
            {saveState === 'error' ? (
              <Button danger size={'small'} type={'text'} onClick={() => void actions.flush()}>
                {t('header.saveError')}
              </Button>
            ) : (
              <span className={styles.label}>
                {t(saveState === 'saved' ? 'header.saved' : 'header.saving')}
              </span>
            )}
          </span>
        )
      }
    />
  );
});

Header.displayName = 'StorytellerHeader';

export default Header;
