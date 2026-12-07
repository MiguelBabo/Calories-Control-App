// Failure of a Gemini call, classified so the app can react (wait, retry, ask the user...).
//
//  RATE_LIMITED     per-minute limit: try again in `retryAfterSeconds`
//  QUOTA_EXHAUSTED  daily quota: resets at midnight Pacific time (`retryAfterSeconds` until then)
//  UNAVAILABLE      5xx, timeout or network failure
//  BAD_CONFIG       401/403/404 or invalid request: key, project or model problem (not transient)
//  INVALID_RESPONSE the call worked but the answer is unusable (no text, not JSON...)
export class GeminiError extends Error {
  constructor(
    kind,
    message,
    { httpStatus = null, retryAfterSeconds = null, estimated = false } = {},
  ) {
    super(message);
    this.name = 'GeminiError';
    this.kind = kind;
    this.httpStatus = httpStatus;
    // `estimated` = we guessed the wait (the API did not tell us), so the UI can say "about".
    this.retryAfterSeconds = retryAfterSeconds;
    this.estimated = estimated;
  }
}
