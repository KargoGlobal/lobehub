'use client';

import { Flexbox, Icon } from '@lobehub/ui';
import { Segmented } from '@lobehub/ui/base-ui';
import { Clapperboard, Film } from 'lucide-react';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import { useWorkspaceAwareNavigate } from '@/features/Workspace/useWorkspaceAwareNavigate';

export type VideoMode = 'clip' | 'storyteller';

const PATHS: Record<VideoMode, string> = { clip: '/video', storyteller: '/video/storyteller' };
const ICONS = { clip: Film, storyteller: Clapperboard };

/** Sits in the same place on both video pages, so each one shows the way to the other. */
const VideoModeSwitch = memo<{ mode: VideoMode }>(({ mode }) => {
  const { t } = useTranslation('video');
  const navigate = useWorkspaceAwareNavigate();

  return (
    <Segmented
      aria-label={t('mode.label')}
      value={mode}
      options={(['clip', 'storyteller'] as const).map((value) => ({
        label: (
          <Flexbox horizontal align={'center'} gap={6} style={{ whiteSpace: 'nowrap' }}>
            <Icon icon={ICONS[value]} size={14} />
            {t(`mode.${value}`)}
          </Flexbox>
        ),
        value,
      }))}
      onChange={(value) => {
        if (value !== mode) void navigate(PATHS[value as VideoMode]);
      }}
    />
  );
});

VideoModeSwitch.displayName = 'VideoModeSwitch';

export default VideoModeSwitch;
