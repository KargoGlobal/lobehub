// @vitest-environment node
import { gzipSync } from 'node:zlib';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_DIRECTION_PACK } from '@/libs/storyteller/defaultPack';

import { loadDirectionPack, resetDirectionPackCache } from './pack';
import { resolveStoryRole } from './roles';

const files = (content?: string) => ({ getFileContent: vi.fn(async () => content) }) as any;
const custom = { ...DEFAULT_DIRECTION_PACK, id: 'house', name: 'House' };

beforeEach(resetDirectionPackCache);
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('loadDirectionPack', () => {
  it('uses the shipped pack, which satisfies its own schema, when nothing is configured', async () => {
    expect((await loadDirectionPack(files())).id).toBe('generic');
    vi.stubEnv('STORYTELLER_PACK', JSON.stringify(DEFAULT_DIRECTION_PACK));
    const error = vi.spyOn(console, 'error');
    await loadDirectionPack(files());
    expect(error).not.toHaveBeenCalled();
  });

  it('reads a gzipped pack from the environment', async () => {
    vi.stubEnv('STORYTELLER_PACK', gzipSync(JSON.stringify(custom)).toString('base64'));
    expect((await loadDirectionPack(files())).id).toBe('house');
  });

  it('reads a pack from storage once and caches it', async () => {
    vi.stubEnv('STORYTELLER_PACK', '');
    vi.stubEnv('STORYTELLER_PACK_KEY', 'private/pack.json');
    const service = files(JSON.stringify(custom));
    await loadDirectionPack(service);
    expect((await loadDirectionPack(service)).id).toBe('house');
    expect(service.getFileContent).toHaveBeenCalledTimes(1);
  });

  it('falls back when the pack is broken', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('STORYTELLER_PACK', '{"id":"x"}');
    expect((await loadDirectionPack(files())).id).toBe('generic');
  });
});

describe('resolveStoryRole', () => {
  it('lets one role be swapped and leaves the rest', () => {
    vi.stubEnv('STORYTELLER_MODELS', '{"judge":"openai:gpt-x"}');
    expect(resolveStoryRole('judge')).toEqual({ model: 'gpt-x', provider: 'openai' });
    expect(resolveStoryRole('director').provider).toBe('fal');
  });
});
