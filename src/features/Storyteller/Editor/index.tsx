'use client';

import { Flexbox } from '@lobehub/ui';
import { Button, Segmented } from '@lobehub/ui/base-ui';
import { memo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { actionableIssues } from '@/libs/storyteller';

import { useStoryStore } from '../store';
import { styles } from '../style';
import Filmstrip from './Filmstrip';
import Preview from './Preview';
import ProduceBar from './ProduceBar';
import ReviewPanel from './ReviewPanel';
import ShotPanel from './ShotPanel';
import SoundPanel from './SoundPanel';
import TitlesPanel from './TitlesPanel';

const PANELS = {
  review: ReviewPanel,
  shot: ShotPanel,
  sound: SoundPanel,
  titles: TitlesPanel,
};
type PanelId = keyof typeof PANELS;

const Editor = memo(() => {
  const { t } = useTranslation('storyteller');
  const actions = useStoryStore((s) => s.actions);
  const busy = useStoryStore((s) => Object.keys(s.jobs).length > 0);
  const issues = useStoryStore((s) => actionableIssues(s.project?.verdict).length);
  const [panel, setPanel] = useState<PanelId>('shot');
  const Panel = PANELS[panel];

  return (
    <div className={styles.editor}>
      <div className={styles.work}>
        <Preview />
        <Filmstrip />
        <ProduceBar />
      </div>
      <div className={styles.panel}>
        <Flexbox gap={8} padding={16} style={{ paddingBlockEnd: 0 }}>
          <Segmented
            block
            value={panel}
            options={[
              { label: t('tab.shot'), value: 'shot' },
              { label: t('tab.sound'), value: 'sound' },
              { label: t('tab.titles'), value: 'titles' },
              { label: issues ? `${t('tab.review')} (${issues})` : t('tab.review'), value: 'review' },
            ]}
            onChange={(v) => setPanel(v as PanelId)}
          />
        </Flexbox>
        <Panel />
        <Flexbox padding={16} style={{ paddingBlockStart: 0 }}>
          <Button block disabled={busy} type={'text'} onClick={actions.backToOptions}>
            {t('action.boards')}
          </Button>
        </Flexbox>
      </div>
    </div>
  );
});

Editor.displayName = 'StorytellerEditor';

export default Editor;
