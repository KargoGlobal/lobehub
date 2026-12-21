import { gunzipSync } from 'node:zlib';

import { DEFAULT_DIRECTION_PACK } from '@/libs/storyteller/defaultPack';
import type { DirectionPack } from '@/libs/storyteller/types';
import type { FileService } from '@/server/services/file';

import { directionPackSchema } from './schema';

const CACHE_MS = 5 * 60 * 1000;
let cached: { at: number; pack: DirectionPack } | undefined;

const decode = (raw: string) =>
  raw.trim().startsWith('{') ? raw : gunzipSync(Buffer.from(raw.trim(), 'base64')).toString('utf8');

/**
 * House direction for this deployment, from the first of:
 * - `STORYTELLER_PACK`: the JSON itself, or the JSON gzipped and base64-encoded
 * - `STORYTELLER_PACK_KEY`: a key in this app's own storage bucket
 * - the generic pack that ships with the app
 *
 * It is only ever read on the server: clients get names and descriptions. A
 * pack that can't be read must not take the feature down, so it falls back.
 */
export const loadDirectionPack = async (fileService: FileService): Promise<DirectionPack> => {
  const inline = process.env.STORYTELLER_PACK;
  const key = process.env.STORYTELLER_PACK_KEY;
  if (!inline && !key) return DEFAULT_DIRECTION_PACK;
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.pack;

  try {
    const raw = inline || (await fileService.getFileContent(key!));
    const pack = directionPackSchema.parse(JSON.parse(decode(raw))) as DirectionPack;
    cached = { at: Date.now(), pack };
    return pack;
  } catch (error) {
    console.error('[storyteller] direction pack could not be loaded, using the default:', error);
    return DEFAULT_DIRECTION_PACK;
  }
};

export const resetDirectionPackCache = () => {
  cached = undefined;
};
