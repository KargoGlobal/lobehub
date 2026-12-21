// @vitest-environment node
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { buildSpotGraph, SpotService } from './spot';

const run = promisify(execFile);
const ffmpeg = require('ffmpeg-static') as string;

const state = vi.hoisted(() => ({ dir: '', uploaded: undefined as Buffer | undefined }));

vi.mock('@/server/services/file', () => ({
  getFileProxyUrl: (id: string) => `/f/${id}`,
  FileService: class {
    getFullFileUrl = async (key: string) => `http://files.test/${key}`;
    uploadFromBuffer = async (buffer: Buffer) => {
      state.uploaded = buffer;
      return { fileId: 'file', key: 'key', url: 'http://files.test/expires' };
    };
  },
}));

const probe = async (file: string) => {
  const { stderr } = await run(ffmpeg, ['-i', file, '-f', 'null', '-']);
  const [, m, s] = stderr.match(/Duration: \d+:(\d+):([\d.]+)/)!;
  return { seconds: Number(m) * 60 + Number(s), text: stderr };
};

describe('buildSpotGraph', () => {
  it('joins by transition and never retimes a clip', () => {
    const graph = buildSpotGraph({
      clips: [
        { clipSeconds: 3.5, start: 0, transition: 'cut' },
        { clipSeconds: 3, start: 3, transition: 'crossfade' },
        { clipSeconds: 3.5, start: 6, transition: 'cut' },
      ],
      endCard: { color: '#112233', hasImage: false, seconds: 3, start: 9 },
      height: 1080,
      overlays: [{ end: 2, start: 1, width: 1, x: 0, y: 0.8 }],
      width: 1920,
    });
    expect(graph).toContain('[c0][c1]xfade=transition=fade:duration=0.5:offset=3.000');
    expect(graph).toContain('[j0][c2]concat=n=2');
    expect(graph).toContain('[j1][c3]xfade=transition=fade:duration=0.5:offset=9.000');
    expect(graph).toContain('color=c=0x112233');
    expect(graph).toContain("y=864:enable='between(t,1.000,2.000)'");
    expect(graph).not.toContain('setpts=PTS*');
  });
});

describe('SpotService.assembleSpot (real ffmpeg)', () => {
  beforeAll(async () => {
    state.dir = await fs.mkdtemp(path.join(os.tmpdir(), 'spot-test-'));
    const make = (args: string[], name: string) =>
      run(ffmpeg, ['-y', '-f', 'lavfi', '-i', ...args, path.join(state.dir, name)]);
    await Promise.all([
      make(['testsrc=s=320x180:r=24:d=2', '-pix_fmt', 'yuv420p'], 'a.mp4'),
      // A different size and rate, and shorter than its slot.
      make(['testsrc2=s=256x144:r=25:d=1', '-pix_fmt', 'yuv420p'], 'b.mp4'),
      make(['color=c=red:s=160x90', '-frames:v', '1'], 'still.png'),
      make(['color=c=white@0.5:s=200x20,format=rgba', '-frames:v', '1'], 'text.png'),
      make(['sine=f=300:d=4'], 'voice.mp3'),
      make(['sine=f=120:d=9'], 'music.mp3'),
    ]);
    vi.stubGlobal('fetch', async (url: string) => {
      const file = path.join(state.dir, new URL(url).pathname.slice(1));
      return new Response(await fs.readFile(file));
    });
  }, 60_000);

  afterAll(async () => {
    vi.unstubAllGlobals();
    await fs.rm(state.dir, { force: true, recursive: true });
  });

  it('cuts mismatched clips, blends, overlays, voice and music to the exact length', async () => {
    const png = (await fs.readFile(path.join(state.dir, 'text.png'))).toString('base64');
    const result = await new SpotService({} as any, 'user').assembleSpot({
      aspectRatio: '1:1',
      clips: [
        { clipKey: 'a.mp4', clipSeconds: 2, start: 0, transition: 'cut' },
        { clipKey: 'b.mp4', clipSeconds: 2, start: 1.5, transition: 'dip-to-black' },
        { clipSeconds: 2, start: 3.5, stillKey: 'still.png', transition: 'cut' },
      ],
      ctvLoudness: true,
      endCard: { color: '#224466', imageKey: 'still.png', seconds: 1.5, start: 5 },
      musicKey: 'music.mp3',
      overlays: [
        { end: 2, png, start: 0.5, width: 1, x: 0, y: 0.8 },
        { end: 6.5, height: 0.1, key: 'text.png', start: 5, width: 0.2, x: 0.4, y: 0.8 },
      ],
      voice: { key: 'voice.mp3', tempo: 1.2 },
    });
    expect(result).toMatchObject({ durationSeconds: 6.5, url: '/f/file' });
    const out = path.join(state.dir, 'out.mp4');
    await fs.writeFile(out, state.uploaded!);
    const { seconds, text } = await probe(out);
    expect(seconds).toBeCloseTo(6.5, 1);
    expect(text).toMatch(/h264.*1080x1080/);
    expect(text).toMatch(/aac.*48000 Hz, stereo/);
  }, 60_000);

  it('samples stills from the used part of a clip', async () => {
    const frames = await new SpotService({} as any, 'user').sampleClip('a.mp4', 1.5);
    expect(frames).toHaveLength(4);
    for (const f of frames) expect(f).toMatch(/^data:image\/jpeg;base64,\/9j/);
  }, 30_000);
});
