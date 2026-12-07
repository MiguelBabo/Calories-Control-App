import { GeminiError } from './geminiError.js';
import { buildInput, RESPONSE_SCHEMA, SYSTEM_INSTRUCTION } from './prompt.js';

// Interactions API: the default API in Google's docs (generateContent is considered legacy).
// https://ai.google.dev/gemini-api/docs/structured-output
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const API_REVISION = '2026-05-20';

// Waits we assume when the API does not say how long to wait (flagged as `estimated`).
const DEFAULT_RATE_LIMIT_WAIT_SECONDS = 60;
const DEFAULT_UNAVAILABLE_WAIT_SECONDS = 30;

// Daily quota (RPD) resets at midnight Pacific time, per the official rate-limits page.
// Note: on the two days a year the clock changes, this can be off by one hour.
export function secondsUntilPacificMidnight(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hourCycle: 'h23',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(now);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  return 86400 - (get('hour') * 3600 + get('minute') * 60 + get('second'));
}

// google.rpc.RetryInfo.retryDelay arrives as "34s" / "34.5s" (protobuf Duration JSON).
function parseDurationSeconds(value) {
  if (typeof value === 'number') return Math.ceil(value);
  if (typeof value === 'string') {
    const match = value.match(/^(\d+(?:\.\d+)?)s$/);
    if (match) return Math.ceil(Number(match[1]));
  }
  if (value && typeof value === 'object' && value.seconds !== undefined) {
    return Math.ceil(Number(value.seconds) + Number(value.nanos ?? 0) / 1e9);
  }
  return null;
}

function parseRetryAfterHeader(headers, now) {
  const value = headers?.get?.('retry-after');
  if (!value) return null;
  if (/^\d+$/.test(value)) return Number(value);
  const date = Date.parse(value);
  return Number.isNaN(date) ? null : Math.max(0, Math.ceil((date - now.getTime()) / 1000));
}

function classifyRateLimit(body, headers, now) {
  const details = Array.isArray(body?.error?.details) ? body.error.details : [];
  const typed = (suffix) => details.find((d) => String(d?.['@type'] ?? '').endsWith(suffix));

  const violations = typed('QuotaFailure')?.violations ?? [];
  const isDaily =
    violations.some((v) =>
      /perday|per_day|daily/i.test(`${v?.quotaId ?? ''} ${v?.quotaMetric ?? ''}`),
    ) || /per day|daily/i.test(String(body?.error?.message ?? ''));

  if (isDaily) {
    return new GeminiError('QUOTA_EXHAUSTED', 'Gemini daily quota exhausted', {
      httpStatus: 429,
      retryAfterSeconds: secondsUntilPacificMidnight(now),
    });
  }

  const fromApi =
    parseDurationSeconds(typed('RetryInfo')?.retryDelay) ?? parseRetryAfterHeader(headers, now);
  return new GeminiError('RATE_LIMITED', 'Gemini per-minute rate limit reached', {
    httpStatus: 429,
    retryAfterSeconds: fromApi ?? DEFAULT_RATE_LIMIT_WAIT_SECONDS,
    estimated: fromApi === null,
  });
}

function extractModelText(json) {
  return (Array.isArray(json?.steps) ? json.steps : [])
    .filter((step) => step?.type === 'model_output')
    .flatMap((step) => (Array.isArray(step.content) ? step.content : []))
    .filter((block) => block?.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('');
}

export function createGeminiClient({
  apiKey,
  model,
  thinkingLevel = 'low',
  timeoutMs = 20000,
  maxRetries = 1,
  fetchImpl = fetch,
  now = () => new Date(),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  if (!apiKey) throw new Error('createGeminiClient requires an apiKey');

  async function callOnce(foodName, context) {
    // `store: false`: do not keep the interaction on Google's side (the API stores by default).
    // No temperature/top_p/top_k: Gemini 3.6+ ignores them and will reject them in the future.
    const body = {
      model,
      system_instruction: SYSTEM_INSTRUCTION,
      input: buildInput(foodName, context),
      store: false,
      response_format: { type: 'text', mime_type: 'application/json', schema: RESPONSE_SCHEMA },
      generation_config: { thinking_level: thinkingLevel, max_output_tokens: 2048 },
    };

    let res;
    try {
      res = await fetchImpl(ENDPOINT, {
        method: 'POST',
        headers: {
          'x-goog-api-key': apiKey, // header, never the URL: URLs end up in logs
          'Content-Type': 'application/json',
          'Api-Revision': API_REVISION,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      throw new GeminiError(
        'UNAVAILABLE',
        timedOut ? 'Gemini request timed out' : 'Could not reach Gemini',
        { retryAfterSeconds: DEFAULT_UNAVAILABLE_WAIT_SECONDS, estimated: true },
      );
    }

    const raw = await res.text();
    let json = null;
    try {
      json = JSON.parse(raw);
    } catch {
      /* not JSON: handled below */
    }

    if (!res.ok) {
      // Never let the key reach a log, even if the upstream message happened to echo it.
      const reason = String(json?.error?.message ?? '')
        .split(apiKey)
        .join('[redacted]')
        .slice(0, 200);
      if (res.status === 429) throw classifyRateLimit(json, res.headers, now());
      if (res.status === 408 || res.status >= 500) {
        const fromHeader = parseRetryAfterHeader(res.headers, now());
        throw new GeminiError('UNAVAILABLE', `Gemini responded ${res.status}`, {
          httpStatus: res.status,
          retryAfterSeconds: fromHeader ?? DEFAULT_UNAVAILABLE_WAIT_SECONDS,
          estimated: fromHeader === null,
        });
      }
      // 400/401/403/404...: invalid request, key, project or model. Retrying will not help.
      throw new GeminiError(
        'BAD_CONFIG',
        `Gemini rejected the request (${res.status}): ${reason}`,
        {
          httpStatus: res.status,
        },
      );
    }

    if (!json) throw new GeminiError('INVALID_RESPONSE', 'Gemini answer is not JSON');
    if (json.status && json.status !== 'completed') {
      throw new GeminiError(
        'INVALID_RESPONSE',
        `Gemini did not complete the answer (${json.status})`,
      );
    }

    const text = extractModelText(json);
    if (!text) throw new GeminiError('INVALID_RESPONSE', 'Gemini answer has no text');

    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new GeminiError('INVALID_RESPONSE', 'Gemini answer text is not valid JSON');
    }
    return { data, model, totalTokens: json.usage?.total_tokens ?? null };
  }

  return {
    model,
    // Retries only what is transient: 5xx/timeouts and per-minute limits that clear in <= 5 s.
    async lookupFood(foodName, context = {}) {
      let attempt = 0;
      for (;;) {
        try {
          return await callOnce(foodName, context);
        } catch (err) {
          const retryable =
            err instanceof GeminiError &&
            (err.kind === 'UNAVAILABLE' ||
              (err.kind === 'RATE_LIMITED' && !err.estimated && err.retryAfterSeconds <= 5));
          if (!retryable || attempt >= maxRetries) throw err;
          attempt += 1;
          const base =
            err.kind === 'RATE_LIMITED' ? err.retryAfterSeconds * 1000 : 500 * 2 ** (attempt - 1);
          await sleep(base + Math.random() * 250); // jitter, as Google recommends
        }
      }
    },
  };
}
