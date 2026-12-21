import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { nanoid } from 'nanoid';

import { TRANSITION_SECONDS, VOICE_LEAD_IN } from '@/libs/storyteller/board';
import type { StoryAspectRatio, StoryTransition } from '@/libs/storyteller/types';
import { getFileProxyUrl } from '@/server/services/file';
import {
  AUDIO_FORMAT_WHITELIST,
  type FinalCutAssembleResult,
  FinalCutService,
  getFfmpegPath,
} from '@/server/services/generation/finalCut';
import { getYYYYmmddHHMMss } from '@/utils/time';

const execFileAsync = promisify(execFile);
const FPS = 30;

/** Delivery size: 1080 on the short side, whatever the clips came back as. */
export const SPOT_CANVAS: Record<StoryAspectRatio, { height: number; width: number }> = {
  '16:9': { height: 1080, width: 1920 },
  '1:1': { height: 1080, width: 1080 },
  '9:16': { height: 1920, width: 1080 },
};

export interface SpotClip {
  clipSeconds: number;
  start: number;
  transition: StoryTransition;
}

export interface SpotOverlay {
  end: number;
  height?: number;
  start: number;
  width: number;
  x: number;
  y: number;
}

export interface SpotGraphInput {
  clips: SpotClip[];
  endCard: { color: string; hasImage: boolean; seconds: number; start: number };
  height: number;
  overlays: SpotOverlay[];
  width: number;
}

const sec = (n: number) => n.toFixed(3);

/**
 * One filter graph for the whole picture: every clip is fitted to the canvas,
 * trimmed to its slot (a clip that came back short holds its last frame; speed
 * is never changed), joined with cuts or blends, then the overlays go on top.
 * Inputs in order: clips, end card image if any, overlays. Ends in `[vout]`.
 */
export const buildSpotGraph = (input: SpotGraphInput): string => {
  const { clips, endCard, height, overlays, width } = input;
  const uniform = `fps=${FPS},settb=AVTB,format=yuv420p`;
  const fill = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1`;
  const graph: string[] = [];

  for (const [i, clip] of clips.entries()) {
    graph.push(
      `[${i}:v]${fill},fps=${FPS},tpad=stop_mode=clone:stop_duration=${sec(clip.clipSeconds)},trim=duration=${sec(clip.clipSeconds)},setpts=PTS-STARTPTS,${uniform}[c${i}]`,
    );
  }
  const card = clips.length;
  if (endCard.hasImage) {
    graph.push(
      `[${card}:v]${fill},fps=${FPS},tpad=stop_mode=clone:stop_duration=${sec(endCard.seconds)},trim=duration=${sec(endCard.seconds)},setpts=PTS-STARTPTS,${uniform}[c${card}]`,
    );
  } else {
    graph.push(
      `color=c=0x${endCard.color.replace('#', '')}:s=${width}x${height}:d=${sec(endCard.seconds)}:r=${FPS},setsar=1,${uniform}[c${card}]`,
    );
  }

  const joins = [
    ...clips.slice(1).map((c) => ({ start: c.start, transition: c.transition })),
    { start: endCard.start, transition: 'crossfade' as const },
  ];
  let last = 'c0';
  for (const [i, join] of joins.entries()) {
    const next = `c${i + 1}`;
    const out = `j${i}`;
    graph.push(
      join.transition === 'cut'
        ? `[${last}][${next}]concat=n=2:v=1:a=0,${uniform}[${out}]`
        : `[${last}][${next}]xfade=transition=${join.transition === 'crossfade' ? 'fade' : 'fadeblack'}:duration=${TRANSITION_SECONDS}:offset=${sec(join.start)},${uniform}[${out}]`,
    );
    last = out;
  }

  const firstOverlay = card + (endCard.hasImage ? 1 : 0);
  for (const [i, o] of overlays.entries()) {
    const w = Math.max(2, Math.round(o.width * width));
    // A box to fit into (logos), or full natural height at that width (text).
    const scale = o.height
      ? `scale=${w}:${Math.max(2, Math.round(o.height * height))}:force_original_aspect_ratio=decrease`
      : `scale=${w}:-1`;
    const x = o.height
      ? `${Math.round(o.x * width)}+(${w}-w)/2`
      : String(Math.round(o.x * width));
    graph.push(
      `[${firstOverlay + i}:v]${scale},format=rgba[o${i}]`,
      `[${last}][o${i}]overlay=x=${x}:y=${Math.round(o.y * height)}:enable='between(t,${sec(o.start)},${sec(o.end)})'[t${i}]`,
    );
    last = `t${i}`;
  }
  graph.push(`[${last}]format=yuv420p[vout]`);
  return graph.join(';');
};

export interface SpotJob {
  aspectRatio: StoryAspectRatio;
  clips: (SpotClip & { clipKey?: string; stillKey?: string })[];
  ctvLoudness: boolean;
  endCard: { color: string; imageKey?: string; seconds: number; start: number };
  musicKey?: string;
  overlays: (SpotOverlay & { key?: string; png?: string })[];
  voice?: { key: string; tempo: number };
}

/** Cuts a finished spot. Like its parent, it only ever takes storage keys, never URLs. */
export class SpotService extends FinalCutService {
  async assembleSpot(job: SpotJob): Promise<FinalCutAssembleResult> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lobe-spot-'));
    const outside: string[] = [];
    const fetchKey = async (key: string, ext: string) => {
      const file = await this.downloadToTemp(await this.fileService.getFullFileUrl(key), ext);
      outside.push(file);
      return file;
    };

    try {
      const canvas = SPOT_CANVAS[job.aspectRatio];
      const [clipPaths, cardPath, overlayPaths, voicePath, musicPath] = await Promise.all([
        Promise.all(
          job.clips.map((c) =>
            c.clipKey ? fetchKey(c.clipKey, '.mp4') : fetchKey(c.stillKey!, '.png'),
          ),
        ),
        job.endCard.imageKey ? fetchKey(job.endCard.imageKey, '.png') : undefined,
        Promise.all(
          job.overlays.map(async (o, i) => {
            if (o.key) return fetchKey(o.key, '.png');
            const file = path.join(dir, `overlay-${i}.png`);
            await fs.writeFile(file, Buffer.from(o.png!, 'base64'));
            return file;
          }),
        ),
        job.voice ? fetchKey(job.voice.key, '.mp3') : undefined,
        job.musicKey ? fetchKey(job.musicKey, '.mp3') : undefined,
      ]);

      const picture = path.join(dir, 'picture.mp4');
      const seconds = job.endCard.start + job.endCard.seconds;
      const inputs = [...clipPaths, ...(cardPath ? [cardPath] : []), ...overlayPaths];
      await execFileAsync(
        getFfmpegPath(),
        [
          '-y',
          ...inputs.flatMap((p) => ['-i', p]),
          '-filter_complex',
          buildSpotGraph({
            clips: job.clips,
            endCard: { ...job.endCard, hasImage: Boolean(cardPath) },
            overlays: job.overlays,
            ...canvas,
          }),
          '-map',
          '[vout]',
          '-t',
          sec(seconds),
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '18',
          '-movflags',
          '+faststart',
          picture,
        ],
        { maxBuffer: 16 * 1024 * 1024 },
      );

      let audioPath: string | undefined;
      if (voicePath) {
        audioPath = path.join(dir, 'voice.wav');
        const tempo = job.voice!.tempo > 1.001 ? `atempo=${job.voice!.tempo.toFixed(4)},` : '';
        await this.runMux([
          '-y',
          '-format_whitelist',
          AUDIO_FORMAT_WHITELIST,
          '-i',
          voicePath,
          '-af',
          `${tempo}adelay=${Math.round(VOICE_LEAD_IN * 1000)}:all=1`,
          audioPath,
        ]);
      }
      const finalPath = await this.attachAudio(picture, seconds, {
        audioPath,
        ctvLoudness: job.ctvLoudness,
        musicPath,
      });
      if (finalPath !== picture) outside.push(finalPath);

      const { fileId } = await this.fileService.uploadFromBuffer(
        await fs.readFile(finalPath),
        'video/mp4',
        `generations/video-exports/spot_${nanoid()}_${getYYYYmmddHHMMss(new Date())}.mp4`,
      );
      return { durationSeconds: seconds, fileId, url: getFileProxyUrl(fileId) };
    } finally {
      await Promise.all([
        fs.rm(dir, { force: true, recursive: true }),
        ...outside.map((p) => fs.rm(p, { force: true })),
      ]);
    }
  }

  /** Evenly spaced stills from the part of a clip that ends up in the cut. */
  async sampleClip(clipKey: string, usedSeconds: number, count = 4): Promise<string[]> {
    const file = await this.downloadToTemp(await this.fileService.getFullFileUrl(clipKey), '.mp4');
    try {
      const { duration } = await this.probeVideo(file);
      const span = Math.max(0.2, Math.min(duration || usedSeconds, usedSeconds) - 0.15);
      return await Promise.all(
        Array.from({ length: count }, async (_, i) => {
          const at = 0.05 + ((span - 0.05) * i) / Math.max(1, count - 1);
          const { stdout } = await execFileAsync(
            getFfmpegPath(),
            [
              '-ss',
              sec(at),
              '-i',
              file,
              '-frames:v',
              '1',
              '-vf',
              "scale='min(768,iw)':-2",
              '-f',
              'image2pipe',
              '-c:v',
              'mjpeg',
              '-q:v',
              '4',
              '-',
            ],
            { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 },
          );
          return `data:image/jpeg;base64,${stdout.toString('base64')}`;
        }),
      );
    } finally {
      await fs.rm(file, { force: true });
    }
  }
}
