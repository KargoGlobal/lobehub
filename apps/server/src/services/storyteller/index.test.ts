// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { StorytellerService } from './index';

const getKeyFromFullUrl = vi.hoisted(() => vi.fn());
vi.mock('@/server/services/file', () => ({
  FileService: vi.fn(() => ({ getKeyFromFullUrl })),
  getFileProxyUrl: (id: string) => `/f/${id}`,
}));
vi.mock('@/server/services/aiGeneration', () => ({ AiGenerationService: vi.fn(() => ({})) }));
vi.mock('@/server/modules/ModelRuntime', () => ({ initModelRuntimeFromDB: vi.fn() }));
vi.mock('./spot', () => ({ SpotService: vi.fn() }));

describe('StorytellerService.resolveFileKey', () => {
  const service = new StorytellerService({} as any, 'user');

  beforeEach(() => {
    getKeyFromFullUrl.mockReset().mockResolvedValue('files/a.png');
  });

  it('resolves the app’s own file links', async () => {
    expect(await service.resolveFileKey('/f/abc')).toBe('files/a.png');
    expect(await service.resolveFileKey('https://app.example.com/f/abc')).toBe('files/a.png');
  });

  it.each(['https://evil.example.com/a.png', 'http://169.254.169.254/latest', 'files/other.png'])(
    'refuses %s without looking it up',
    async (url) => {
      await expect(service.resolveFileKey(url)).rejects.toThrow('not stored in this app');
      expect(getKeyFromFullUrl).not.toHaveBeenCalled();
    },
  );

  it('refuses a file link that no longer exists', async () => {
    getKeyFromFullUrl.mockResolvedValue(null);
    await expect(service.resolveFileKey('/f/gone')).rejects.toThrow('not stored in this app');
  });
});
