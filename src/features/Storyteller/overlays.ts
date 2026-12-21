import type { StoryAspectRatio } from '@/libs/storyteller/types';

/**
 * On-screen text is drawn here once and used twice: as an image over the live
 * preview and, byte for byte, in the export. What you see is what gets cut, and
 * the server needs no fonts.
 */
export interface TextOverlay {
  /** Transparent PNG as a data URL. */
  src: string;
  /** Fractions of the canvas. */
  width: number;
  x: number;
  y: number;
}

export type TextRole = 'caption' | 'message' | 'tagline';

export const CANVAS: Record<StoryAspectRatio, { height: number; width: number }> = {
  '16:9': { height: 1080, width: 1920 },
  '1:1': { height: 1080, width: 1080 },
  '9:16': { height: 1920, width: 1080 },
};

/** Where the text block hangs: captions by their bottom edge, the rest by the top. */
const ANCHOR: Record<TextRole, number> = { caption: 0.92, message: 0.06, tagline: 0.72 };
const SIZE: Record<TextRole, number> = { caption: 52, message: 44, tagline: 72 };

/** The logo is fitted into this box on the end card. */
export const LOGO_BOX = { height: 0.1, width: 0.3, x: 0.35, y: 0.84 };

export const isDark = (hex: string) => {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b < 150;
};

export const wrapText = (
  text: string,
  maxWidth: number,
  measure: (line: string) => number,
): string[] => {
  const lines: string[] = [];
  let line = '';
  for (const word of text.trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next) > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
};

const cache = new Map<string, TextOverlay | undefined>();

export const renderText = (
  text: string,
  role: TextRole,
  aspectRatio: StoryAspectRatio,
  background = '#000000',
): TextOverlay | undefined => {
  if (!text.trim()) return;
  const key = [role, aspectRatio, background, text].join('|');
  if (cache.has(key)) return cache.get(key);

  const { height, width } = CANVAS[aspectRatio];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const size = SIZE[role];
  const font = `${role === 'tagline' ? 700 : 600} ${size}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  ctx.font = font;
  // Title-safe: 80% of the width.
  const lines = wrapText(text, width * 0.8, (line) => ctx.measureText(line).width);
  const lineHeight = Math.round(size * 1.25);
  const pad = Math.round(size * 0.4);
  canvas.width = width;
  canvas.height = lines.length * lineHeight + pad * 2;

  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const onPicture = role !== 'tagline';
  ctx.fillStyle = onPicture || isDark(background) ? '#ffffff' : '#141414';
  for (const [i, line] of lines.entries()) {
    const y = pad + lineHeight * (i + 0.5);
    if (onPicture) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = size * 0.14;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
      ctx.strokeText(line, width / 2, y);
    }
    ctx.fillText(line, width / 2, y);
  }

  const share = canvas.height / height;
  const overlay = {
    src: canvas.toDataURL('image/png'),
    width: 1,
    x: 0,
    y: role === 'caption' ? ANCHOR.caption - share : ANCHOR[role],
  };
  if (cache.size > 300) cache.clear();
  cache.set(key, overlay);
  return overlay;
};

export const toBase64 = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(',') + 1);
