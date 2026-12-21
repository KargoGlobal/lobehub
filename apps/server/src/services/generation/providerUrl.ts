import type { FileService } from '@/server/services/file';

const isPrivateHost = (hostname: string) =>
  hostname === 'localhost' ||
  !hostname.includes('.') ||
  /^(?:127|10)\.|^192\.168\.|^172\.(?:1[6-9]|2\d|3[01])\./.test(hostname);

const MIME: Record<string, string> = {
  gif: 'image/gif',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  mp3: 'audio/mpeg',
  mp4: 'video/mp4',
  png: 'image/png',
  webp: 'image/webp',
};

/**
 * A URL an outside provider can fetch for a stored file. With a local storage
 * endpoint (development) no such URL exists, so the bytes go inline instead.
 */
export const getProviderUrlForKey = async (
  fileService: FileService,
  key: string,
): Promise<string> => {
  const url = await fileService.getFullFileUrl(key);
  if (!url || !isPrivateHost(new URL(url).hostname)) return url;

  const bytes = await fileService.getFileByteArray(key);
  const mime = MIME[key.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';
  return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`;
};
