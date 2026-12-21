// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { StorytellerService } from './index';

const getKeyFromFullUrl = vi.hoisted(() => vi.fn());
const generateObject = vi.hoisted(() => vi.fn());
const initModelRuntimeFromDB = vi.hoisted(() => vi.fn());
vi.mock('@/server/services/file', () => ({
  FileService: vi.fn(() => ({ getKeyFromFullUrl })),
  getFileProxyUrl: (id: string) => `/f/${id}`,
}));
vi.mock('@/server/services/aiGeneration', () => ({ AiGenerationService: vi.fn(() => ({ generateObject })) }));
vi.mock('@/server/modules/ModelRuntime', () => ({ initModelRuntimeFromDB }));
vi.mock('@/server/services/generation/providerUrl', () => ({
  getProviderUrlForKey: vi.fn(async () => 'https://files.example.com/a.png'),
}));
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

describe('StorytellerService.describe', () => {
  const service = new StorytellerService({} as any, 'user');
  const brief = { aspectRatio: '16:9', lengthSec: 15, photoUrl: '/f/abc', text: 'A mug' } as const;
  const product = { category: 'mug', look: 'blue', name: 'Mug', visibleText: '' };

  beforeEach(() => {
    getKeyFromFullUrl.mockReset().mockResolvedValue('files/a.png');
  });

  it('describes a product photo', async () => {
    generateObject.mockResolvedValue({ ...product, showsFace: false });
    expect(await service.describe(brief)).toEqual(product);
  });

  it('turns down a photo of a person', async () => {
    generateObject.mockResolvedValue({ ...product, showsFace: true });
    await expect(service.describe(brief)).rejects.toThrow('STORY_PHOTO_SHOWS_FACE');
  });
});

describe('StorytellerService errors', () => {
  const service = new StorytellerService({} as any, 'user');
  const brief = { aspectRatio: '16:9', lengthSec: 15, text: 'A mug' } as const;

  it.each([
    ['a refused key', { error: { error: {} }, errorType: 'InvalidProviderAPIKey' }, 'InvalidProviderAPIKey'],
    ['a provider message', { error: { message: 'Too long' }, errorType: 'ProviderBizError' }, 'Too long'],
  ])('passes on %s', async (_, failure, message) => {
    generateObject.mockRejectedValue(failure);
    await expect(service.describe(brief)).rejects.toThrow(message);
  });

  it('does not show the person a schema dump', async () => {
    generateObject.mockResolvedValue({ nonsense: true });
    await expect(service.describe(brief)).rejects.toThrow(/^STORY_BAD_ANSWER$/);
  });
});

describe('StorytellerService.missingProviders', () => {
  const service = new StorytellerService({} as any, 'user');

  it('names a provider without a key', async () => {
    initModelRuntimeFromDB.mockRejectedValue({ errorType: 'InvalidProviderAPIKey' });
    expect(await service.missingProviders()).toEqual(['fal']);
  });

  it('is empty when every provider has one', async () => {
    initModelRuntimeFromDB.mockResolvedValue({});
    expect(await service.missingProviders()).toEqual([]);
  });

  it('does not hide other failures', async () => {
    initModelRuntimeFromDB.mockRejectedValue(new Error('database down'));
    await expect(service.missingProviders()).rejects.toThrow('database down');
  });
});
