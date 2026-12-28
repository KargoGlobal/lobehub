const BYPASS_PARAM = 'x-vercel-protection-bypass';
const TOKEN_PARAM = 'token';

interface BuildVideoWebhookUrlOptions {
  /** Public base URL the provider calls back (WEBHOOK_PROXY_URL or APP_URL). */
  baseUrl: string;
  /** Vercel "Protection Bypass for Automation" secret (VERCEL_AUTOMATION_BYPASS_SECRET). */
  bypassSecret?: string;
  provider: string;
  /** Per-task secret verified by the webhook handler. */
  webhookToken: string;
}

/**
 * Builds the callback URL handed to the video provider. When a Vercel
 * automation bypass secret is configured it is appended as a query parameter
 * (Vercel's documented way to let third-party webhooks past Deployment
 * Protection), otherwise Vercel's login gate answers the provider with 401.
 */
export const buildVideoWebhookUrl = ({
  baseUrl,
  bypassSecret,
  provider,
  webhookToken,
}: BuildVideoWebhookUrlOptions): string => {
  const url = new URL(`/api/webhooks/video/${provider}`, baseUrl);
  url.searchParams.set(TOKEN_PARAM, webhookToken);
  if (bypassSecret) url.searchParams.set(BYPASS_PARAM, bypassSecret);
  return url.toString();
};

/** Safe-to-log form of a webhook URL: drops the query string (token + bypass secret). */
export const redactWebhookUrl = (webhookUrl: string): string => {
  try {
    const url = new URL(webhookUrl);
    return `${url.origin}${url.pathname}?[redacted]`;
  } catch {
    return '[invalid url]';
  }
};
