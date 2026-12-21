import { describe, expect, it } from 'vitest';

import { buildFalObjectInput, parseFalObject } from './llm';

const schema = {
  name: 'x',
  schema: { properties: { a: { type: 'string' } }, type: 'object' as const },
};

describe('fal structured output', () => {
  it('sends text-only calls to the text endpoint with the schema in the system prompt', () => {
    const { endpoint, input } = buildFalObjectInput('vendor/model', {
      messages: [
        { content: 'Be brief.', role: 'system' },
        { content: 'Hello', role: 'user' },
      ],
      schema,
    });
    expect(endpoint).toBe('openrouter/router');
    expect(input).toMatchObject({ model: 'vendor/model', prompt: 'Hello' });
    expect(input.system_prompt).toContain('Be brief.');
    expect(input.system_prompt).toContain('"a"');
    expect(input).not.toHaveProperty('image_urls');
  });

  it('sends OpenAI-style image parts to the vision endpoint in order', () => {
    const { endpoint, input } = buildFalObjectInput('vendor/model', {
      messages: [
        {
          content: [
            { text: 'Look', type: 'text' },
            { image_url: { url: 'https://a/1.png' }, type: 'image_url' },
            { image_url: { url: 'https://a/2.png' }, type: 'image_url' },
          ] as any,
          role: 'user',
        },
      ],
    });
    expect(endpoint).toBe('openrouter/router/vision');
    expect(input.image_urls).toEqual(['https://a/1.png', 'https://a/2.png']);
  });

  it('reads JSON through fences and chatter, and refuses anything else', () => {
    expect(parseFalObject('Sure:\n```json\n{"a":"b"}\n```')).toEqual({ a: 'b' });
    expect(() => parseFalObject('I cannot do that')).toThrow('did not return a JSON object');
  });
});
