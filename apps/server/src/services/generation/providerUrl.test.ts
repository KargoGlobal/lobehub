// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import type { FileService } from '@/server/services/file';

import { getProviderUrlForKey } from './providerUrl';

const files = (url: string) =>
  ({
    getFileByteArray: vi.fn(async () => new Uint8Array([1, 2, 3])),
    getFullFileUrl: vi.fn(async () => url),
  }) as unknown as FileService;

describe('getProviderUrlForKey', () => {
  it('hands out the storage link when a provider can reach it', async () => {
    const service = files('https://bucket.example.com/a.png?sig=1');
    expect(await getProviderUrlForKey(service, 'a.png')).toBe(
      'https://bucket.example.com/a.png?sig=1',
    );
    expect(service.getFileByteArray).not.toHaveBeenCalled();
  });

  it.each(['http://localhost:9000/a', 'http://minio:9000/a', 'http://192.168.1.4/a'])(
    'sends the bytes inline for %s',
    async (url) => {
      expect(await getProviderUrlForKey(files(url), 'x/a.png')).toBe('data:image/png;base64,AQID');
    },
  );
});
