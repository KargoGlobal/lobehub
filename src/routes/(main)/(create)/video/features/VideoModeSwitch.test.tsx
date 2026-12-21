import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import VideoModeSwitch from './VideoModeSwitch';

const navigate = vi.hoisted(() => vi.fn());
vi.mock('@/features/Workspace/useWorkspaceAwareNavigate', () => ({
  useWorkspaceAwareNavigate: () => navigate,
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

describe('VideoModeSwitch', () => {
  beforeEach(() => navigate.mockReset());

  it.each([
    ['clip', 'mode.storyteller', '/video/storyteller'],
    ['storyteller', 'mode.clip', '/video'],
  ] as const)('goes from %s to the other mode', (mode, label, path) => {
    render(<VideoModeSwitch mode={mode} />);
    fireEvent.click(screen.getByText(label));
    expect(navigate).toHaveBeenCalledWith(path);
  });
});
