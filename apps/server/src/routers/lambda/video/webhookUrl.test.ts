import { describe, expect, it } from 'vitest';

import { buildVideoWebhookUrl, redactWebhookUrl } from './webhookUrl';

describe('buildVideoWebhookUrl', () => {
  const base = { baseUrl: 'https://app.example.com', provider: 'fal', webhookToken: 'tok123' };

  it('omits the bypass param when no secret is set', () => {
    const url = new URL(buildVideoWebhookUrl(base));
    expect(url.origin + url.pathname).toBe('https://app.example.com/api/webhooks/video/fal');
    expect(url.searchParams.get('token')).toBe('tok123');
    expect(url.searchParams.has('x-vercel-protection-bypass')).toBe(false);
  });

  it('omits the bypass param for an empty secret', () => {
    expect(buildVideoWebhookUrl({ ...base, bypassSecret: '' })).not.toContain('bypass');
  });

  it('appends the bypass secret when set', () => {
    const url = new URL(buildVideoWebhookUrl({ ...base, bypassSecret: 's3cret' }));
    expect(url.searchParams.get('x-vercel-protection-bypass')).toBe('s3cret');
    expect(url.searchParams.get('token')).toBe('tok123');
  });

  it('url-encodes the secret and tolerates a trailing slash on the base', () => {
    const built = buildVideoWebhookUrl({
      ...base,
      baseUrl: 'https://app.example.com/',
      bypassSecret: 'a+b&c',
    });
    expect(new URL(built).searchParams.get('x-vercel-protection-bypass')).toBe('a+b&c');
    expect(built).toContain('/api/webhooks/video/fal?');
  });

  it('survives the fal provider adding its endpoint param', () => {
    const url = new URL(buildVideoWebhookUrl({ ...base, bypassSecret: 's3cret' }));
    url.searchParams.set('endpoint', 'fal-ai/veo3');
    expect(url.searchParams.get('x-vercel-protection-bypass')).toBe('s3cret');
  });
});

describe('redactWebhookUrl', () => {
  it('drops the query string so token and bypass secret never reach logs', () => {
    const redacted = redactWebhookUrl(
      buildVideoWebhookUrl({
        baseUrl: 'https://app.example.com',
        bypassSecret: 's3cret',
        provider: 'fal',
        webhookToken: 'tok123',
      }),
    );
    expect(redacted).toBe('https://app.example.com/api/webhooks/video/fal?[redacted]');
    expect(redacted).not.toContain('s3cret');
    expect(redacted).not.toContain('tok123');
  });

  it('does not throw on garbage', () => {
    expect(redactWebhookUrl('not a url')).toBe('[invalid url]');
  });
});
