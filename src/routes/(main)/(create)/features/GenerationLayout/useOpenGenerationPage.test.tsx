import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useOpenGenerationPage } from './useOpenGenerationPage';

const navigate = vi.hoisted(() => vi.fn());
vi.mock('@/features/Workspace/useWorkspaceAwareNavigate', () => ({
  useWorkspaceAwareNavigate: () => navigate,
}));

const openFrom = (path: string) =>
  renderHook(() => useOpenGenerationPage('video'), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
    ),
  }).result.current;

describe('useOpenGenerationPage', () => {
  beforeEach(() => navigate.mockReset());

  it.each(['/video/storyteller', '/team/video/storyteller'])('leaves %s', (path) => {
    expect(openFrom(path)('t1')).toBe(true);
    expect(navigate).toHaveBeenLastCalledWith('/video?topic=t1');
    openFrom(path)();
    expect(navigate).toHaveBeenLastCalledWith('/video');
  });

  it.each(['/video', '/team/video'])('stays on %s', (path) => {
    expect(openFrom(path)('t1')).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });
});
