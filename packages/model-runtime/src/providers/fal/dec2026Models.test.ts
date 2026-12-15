// @vitest-environment node
import { fal } from '@fal-ai/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LobeFalAI } from './index';

vi.mock('@fal-ai/client', () => ({
  fal: {
    config: vi.fn(),
    queue: { result: vi.fn(), status: vi.fn(), submit: vi.fn() },
    subscribe: vi.fn(),
  },
}));

const mockFal = vi.mocked(fal);
let instance: LobeFalAI;

beforeEach(() => {
  vi.clearAllMocks();
  instance = new LobeFalAI({ apiKey: 'test-api-key' });
  (mockFal.subscribe as any).mockResolvedValue({
    data: { images: [{ height: 1024, url: 'https://example.com/out.png', width: 1024 }] },
  });
  (mockFal.queue.submit as any).mockResolvedValue({ request_id: 'req-1' });
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const subscribed = () => (mockFal.subscribe as any).mock.calls[0] as [string, { input: any }];
const submitted = () => (mockFal.queue.submit as any).mock.calls[0] as [string, { input: any }];

describe('December 2026 image models', () => {
  it.each([
    ['blackforestlabs/flux-3', 'blackforestlabs/flux-3/text-to-image'],
    ['bytedance/seedream/v5.5', 'bytedance/seedream/v5.5/text-to-image'],
    ['alibaba/qwen-image-3', 'alibaba/qwen-image-3/text-to-image'],
  ])('routes %s to text-to-image without a fal-ai/ prefix', async (model, endpoint) => {
    await instance.createImage({ model, params: { prompt: 'a bottle' } as any });
    expect(subscribed()[0]).toBe(endpoint);
  });

  it.each([
    ['blackforestlabs/flux-3', 'blackforestlabs/flux-3/edit-image'],
    ['bytedance/seedream/v5.5', 'bytedance/seedream/v5.5/edit'],
    ['alibaba/qwen-image-3', 'alibaba/qwen-image-3/edit'],
  ])('routes %s with references to its edit endpoint', async (model, endpoint) => {
    await instance.createImage({
      model,
      params: { imageUrls: ['https://example.com/a.png'], prompt: 'recolor' } as any,
    });
    const [called, { input }] = subscribed();
    expect(called).toBe(endpoint);
    expect(input.image_urls).toEqual(['https://example.com/a.png']);
  });

  it('maps FLUX 3 aspect ratio and resolution', async () => {
    await instance.createImage({
      model: 'blackforestlabs/flux-3',
      params: { aspectRatio: '4:5', prompt: 'p', resolution: '2k' } as any,
    });
    expect(subscribed()[1].input).toMatchObject({ aspect_ratio: '4:5', resolution: '2k' });
  });

  it('maps Seedream 5.5 size presets to image_size', async () => {
    await instance.createImage({
      model: 'bytedance/seedream/v5.5',
      params: { prompt: 'p', size: 'auto_2K' } as any,
    });
    expect(subscribed()[1].input).toMatchObject({ image_size: 'auto_2K' });
  });
});

describe('December 2026 video models', () => {
  it('Kling 4.0 text-to-video sends integer duration and aspect ratio', async () => {
    await instance.createVideo({
      model: 'kling/v4',
      params: { aspectRatio: '9:16', duration: 12, prompt: 'p', resolution: '1080p' } as any,
    });
    const [endpoint, { input }] = submitted();
    expect(endpoint).toBe('kling/v4/text-to-video');
    expect(input).toEqual({ aspect_ratio: '9:16', duration: 12, prompt: 'p', resolution: '1080p' });
  });

  it('Kling 4.0 image-to-video uses start/end frame fields and drops aspect ratio', async () => {
    await instance.createVideo({
      model: 'kling/v4',
      params: {
        aspectRatio: '16:9',
        duration: 40,
        endImageUrl: 'https://e/end.png',
        imageUrl: 'https://e/start.png',
        prompt: 'p',
      } as any,
    });
    const [endpoint, { input }] = submitted();
    expect(endpoint).toBe('kling/v4/image-to-video');
    expect(input).toEqual({
      duration: 30,
      end_image_url: 'https://e/end.png',
      prompt: 'p',
      start_image_url: 'https://e/start.png',
    });
  });

  it('Seedance 2.5 sends duration as a bare string and maps generateAudio', async () => {
    await instance.createVideo({
      model: 'bytedance/seedance-2.5/us',
      params: {
        aspectRatio: '16:9',
        duration: 10,
        generateAudio: false,
        imageUrl: 'https://e/start.png',
        prompt: 'p',
        resolution: '720p',
      } as any,
    });
    const [endpoint, { input }] = submitted();
    expect(endpoint).toBe('bytedance/seedance-2.5/us/image-to-video');
    expect(input).toEqual({
      aspect_ratio: '16:9',
      duration: '10',
      generate_audio: false,
      image_url: 'https://e/start.png',
      prompt: 'p',
      resolution: '720p',
    });
  });

  it('HappyWan text-to-video maps generateAudio to audio and clamps duration to 45', async () => {
    await instance.createVideo({
      model: 'alibaba/happy-wan/us/prime',
      params: { duration: 60, generateAudio: true, prompt: 'p', resolution: '1080p' } as any,
    });
    const [endpoint, { input }] = submitted();
    expect(endpoint).toBe('alibaba/happy-wan/us/prime/text-to-video');
    expect(input).toEqual({ audio: true, duration: 45, prompt: 'p', resolution: '1080p' });
  });

  it('HappyWan reference-to-video sends deduped reference_image_urls', async () => {
    await instance.createVideo({
      model: 'alibaba/happy-wan/us/prime/reference-to-video',
      params: {
        duration: 8,
        imageUrls: ['https://e/a.png', 'https://e/b.png', 'https://e/a.png'],
        prompt: 'p',
      } as any,
    });
    const [endpoint, { input }] = submitted();
    expect(endpoint).toBe('alibaba/happy-wan/us/prime/reference-to-video');
    expect(input).toEqual({
      duration: 8,
      prompt: 'p',
      reference_image_urls: ['https://e/a.png', 'https://e/b.png'],
    });
  });

  it('FLUX 3.1 Video omits duration and only sends resolution for text-to-video', async () => {
    await instance.createVideo({
      model: 'blackforestlabs/flux-3.1',
      params: { aspectRatio: '16:9', duration: 8, prompt: 'p', resolution: '2160p' } as any,
    });
    expect(submitted()).toEqual([
      'blackforestlabs/flux-3.1/text-to-video',
      { input: { aspect_ratio: '16:9', prompt: 'p', resolution: '2160p' } },
    ]);

    vi.clearAllMocks();
    (mockFal.queue.submit as any).mockResolvedValue({ request_id: 'req-2' });
    await instance.createVideo({
      model: 'blackforestlabs/flux-3.1',
      params: { imageUrl: 'https://e/s.png', prompt: 'p', resolution: '2160p' } as any,
    });
    expect(submitted()).toEqual([
      'blackforestlabs/flux-3.1/image-to-video',
      { input: { image_url: 'https://e/s.png', prompt: 'p' } },
    ]);
  });

  it('Veo 3.1 Lite uses the Veo builder and forwards generate_audio', async () => {
    await instance.createVideo({
      model: 'fal-ai/veo3.1/lite',
      params: { duration: 6, generateAudio: false, prompt: 'p', resolution: '720p' } as any,
    });
    expect(submitted()).toEqual([
      'fal-ai/veo3.1/lite',
      { input: { duration: '6s', generate_audio: false, prompt: 'p', resolution: '720p' } },
    ]);
  });

  it('MiniMax H3 Max Turbo uses the H3 builder', async () => {
    await instance.createVideo({
      model: 'minimax/h3-max-turbo',
      params: { duration: 8, prompt: 'p', resolution: '1080P' } as any,
    });
    const [endpoint, { input }] = submitted();
    expect(endpoint).toBe('minimax/h3-max-turbo/text-to-video');
    expect(input).toMatchObject({ duration: 8, prompt_expansion_mode: 'balanced' });
  });
});

describe('Eleven v4 voiceover', () => {
  it('calls elevenlabs/tts/eleven-v4, drops speed and turns break tags into ellipses', async () => {
    (mockFal.subscribe as any).mockResolvedValue({
      data: { audio: { url: 'https://fal.media/vo.mp3' } },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ arrayBuffer: async () => new ArrayBuffer(1), ok: true }),
    );

    await instance.textToSpeech({
      input: 'Sale starts now.<break time="1s" /> Everything goes.',
      model: 'elevenlabs/tts/eleven-v4',
      params: { speed: 1.1, stability: 0.4 },
      voice: 'Rachel',
    });
    expect(subscribed()).toEqual([
      'elevenlabs/tts/eleven-v4',
      { input: { stability: 0.4, text: 'Sale starts now.... Everything goes.', voice: 'Rachel' } },
    ]);
  });
});
