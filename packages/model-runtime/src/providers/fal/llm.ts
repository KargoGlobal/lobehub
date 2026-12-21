import type { GenerateObjectPayload } from '../../types/structureOutput';

// fal resells hosted LLMs behind one endpoint pair: the model is a field
// (`anthropic/claude-...`, `google/gemini-...`), not part of the endpoint path.
// Verified against the live fal OpenAPI schemas 2026-12-21.
const FAL_LLM_TEXT_ENDPOINT = 'openrouter/router';
const FAL_LLM_VISION_ENDPOINT = 'openrouter/router/vision';

interface ContentPart {
  image_url?: { url?: string };
  text?: string;
  type: string;
}

/**
 * The endpoints take one prompt, one system prompt and a flat image list, and
 * have no structured-output field, so the schema travels in the system prompt.
 */
export const buildFalObjectInput = (
  model: string,
  { messages, schema }: Pick<GenerateObjectPayload, 'messages' | 'schema'>,
): { endpoint: string; input: Record<string, unknown> } => {
  const system: string[] = [];
  const prompt: string[] = [];
  const imageUrls: string[] = [];

  for (const message of messages) {
    // Typed as text, but callers pass OpenAI-style parts for image input.
    const content = message.content as ContentPart[] | string;
    const parts = typeof content === 'string' ? [{ text: content, type: 'text' }] : content;
    const target = message.role === 'system' ? system : prompt;
    for (const part of parts as ContentPart[]) {
      if (part.type === 'text' && part.text) target.push(part.text);
      else if (part.type === 'image_url' && part.image_url?.url) imageUrls.push(part.image_url.url);
    }
  }

  if (schema) {
    system.push(
      `Answer with one JSON object and nothing else: no prose, no code fence. It must match this JSON Schema:\n${JSON.stringify(schema.schema)}`,
    );
  }

  return {
    endpoint: imageUrls.length > 0 ? FAL_LLM_VISION_ENDPOINT : FAL_LLM_TEXT_ENDPOINT,
    input: {
      max_tokens: 16_000,
      model,
      prompt: prompt.join('\n\n'),
      // Off by default, and several current models refuse a request without it.
      reasoning: true,
      ...(system.length > 0 && { system_prompt: system.join('\n\n') }),
      ...(imageUrls.length > 0 && { image_urls: imageUrls }),
    },
  };
};

/** Models still wrap JSON in a fence or a sentence now and then. */
export const parseFalObject = (output: string): Record<string, unknown> => {
  const start = output.indexOf('{');
  const end = output.lastIndexOf('}');
  if (start === -1 || end < start) throw new Error('The model did not return a JSON object');
  return JSON.parse(output.slice(start, end + 1));
};
