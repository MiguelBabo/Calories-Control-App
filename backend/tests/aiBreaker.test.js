import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { seedFoods } from '../seeds/lib/buildFoodRows.js';
import { GeminiError } from '../src/services/gemini/geminiError.js';
import { aiAnswer, createFakeGemini } from './helpers/fakeGemini.js';
import { buildTestApp, db, insertUser, loginAs, resetDatabase } from './helpers/testApp.js';

let token;
let clock;
const advance = (seconds) => {
  clock = new Date(clock.getTime() + seconds * 1000);
};

beforeEach(async () => {
  clock = new Date('2026-12-07T15:00:00Z');
  await resetDatabase();
  await seedFoods(db);
  token = await loginAs(buildTestApp(), await insertUser({ email: 'ana@example.com' }));
});

afterAll(async () => {
  await resetDatabase();
  await db.destroy();
});

function setup(impl, options = {}) {
  const gemini = impl === null ? null : createFakeGemini(impl);
  const app = buildTestApp({ gemini, now: () => clock, ...options });
  const get = (path, auth = token) => request(app).get(path).set('Authorization', `Bearer ${auth}`);
  const lookup = (query) =>
    request(app).post('/foods/lookup').set('Authorization', `Bearer ${token}`).send({ query });
  return { app, gemini, get, lookup, status: () => get('/ai/status') };
}

const down =
  (kind, seconds, estimated = false) =>
  () => {
    throw new GeminiError(kind, 'x', { retryAfterSeconds: seconds, estimated });
  };

describe('the AI circuit breaker', () => {
  it('is available until Gemini says "wait"', async () => {
    const { status } = setup(async () => aiAnswer());
    expect((await status()).body).toEqual({ configured: true, available: true });
  });

  it('stops calling Gemini while it says "wait", and counts the time down', async () => {
    const { gemini, lookup, status } = setup(down('RATE_LIMITED', 34));

    const first = await lookup('bolo de cenoura');
    expect(first.status).toBe(503);
    expect(first.body.error.details).toMatchObject({
      kind: 'rate_limited',
      retry_after_seconds: 34,
    });
    expect(gemini.calls).toHaveLength(1);

    expect((await status()).body).toMatchObject({
      configured: true,
      available: false,
      kind: 'rate_limited',
      retry_after_seconds: 34,
      estimated: false,
    });

    advance(10);
    const second = await lookup('torta de limao');
    expect(second.status).toBe(503);
    expect(second.body.error.details.retry_after_seconds).toBe(24); // 34 - 10
    expect(gemini.calls).toHaveLength(1); // not called again: nothing spent

    expect((await status()).body.retry_after_seconds).toBe(24);
    expect((await status()).body.retry_at).toBe(new Date(clock.getTime() + 24_000).toISOString());
  });

  it('uses the AI again once the wait is over', async () => {
    const { gemini, lookup, status } = setup(async (_n, n) => {
      if (n === 1) throw new GeminiError('RATE_LIMITED', 'x', { retryAfterSeconds: 34 });
      return aiAnswer();
    });
    await lookup('bolo de cenoura');
    advance(35);

    expect((await status()).body).toEqual({ configured: true, available: true });
    const res = await lookup('bolo de cenoura');
    expect(res.status).toBe(200);
    expect(gemini.calls).toHaveLength(2);
  });

  it('a daily quota blocks until it comes back, flagged as not estimated', async () => {
    const { gemini, lookup, status } = setup(down('QUOTA_EXHAUSTED', 12 * 3600));
    await lookup('bolo de cenoura');

    expect((await status()).body).toMatchObject({
      available: false,
      kind: 'quota_exhausted',
      retry_after_seconds: 43200,
      estimated: false,
    });
    advance(3600);
    const res = await lookup('torta de limao');
    expect(res.body.error.details).toMatchObject({
      kind: 'quota_exhausted',
      retry_after_seconds: 39600,
    });
    expect(gemini.calls).toHaveLength(1);
  });

  it('keeps an outage wait flagged as an estimate', async () => {
    const { lookup, status } = setup(down('UNAVAILABLE', 30, true));
    await lookup('bolo de cenoura');
    expect((await status()).body).toMatchObject({ kind: 'unavailable', estimated: true });
  });

  it('does not count the answers it gave while blocked against the user limit', async () => {
    const { gemini, lookup } = setup(
      async (_n, n) => {
        if (n === 1) throw new GeminiError('RATE_LIMITED', 'x', { retryAfterSeconds: 20 });
        return aiAnswer();
      },
      { aiLookupsPerMinute: 2 },
    );
    await lookup('bolo de cenoura'); // 1st real call (fails)
    for (let i = 0; i < 5; i += 1) expect((await lookup('torta de limao')).status).toBe(503);
    advance(21);

    expect((await lookup('bolo de cenoura')).status).toBe(200); // the limit was not used up
    expect(gemini.calls).toHaveLength(2);
  });

  it('a successful call clears the block', async () => {
    const { lookup, status } = setup(async () => aiAnswer());
    expect((await lookup('bolo de cenoura')).status).toBe(200);
    expect((await status()).body.available).toBe(true);
  });

  it('does NOT block on a misconfiguration or an unusable answer (they are not "wait" cases)', async () => {
    const { gemini, lookup } = setup(async (_n, n) => {
      if (n === 1) throw new GeminiError('BAD_CONFIG', 'x', { httpStatus: 403 });
      if (n === 2) throw new GeminiError('INVALID_RESPONSE', 'x');
      return aiAnswer();
    });
    expect((await lookup('bolo de cenoura')).body.error.code).toBe('AI_MISCONFIGURED');
    expect((await lookup('bolo de cenoura')).body.error.code).toBe('AI_BAD_RESPONSE');
    expect((await lookup('bolo de cenoura')).status).toBe(200);
    expect(gemini.calls).toHaveLength(3);
  });

  it('still answers from the database while the AI is blocked', async () => {
    const { lookup } = setup(down('QUOTA_EXHAUSTED', 3600));
    await lookup('bolo de cenoura');
    const res = await lookup('arroz');
    expect(res.status).toBe(200);
    expect(res.body.source).toBe('db');
  });

  it('shows up in POST /meals/parse as a wait time for the item', async () => {
    const { app, lookup } = setup(down('RATE_LIMITED', 34));
    await lookup('bolo de cenoura');

    const res = await request(app)
      .post('/meals/parse')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'arroz e quinoa' });

    expect(res.body.items.map((i) => i.status)).toEqual(['matched', 'ai_unavailable']);
    expect(res.body.items[1].error.details).toMatchObject({
      kind: 'rate_limited',
      retry_after_seconds: 34,
    });
  });
});

describe('GET /ai/status', () => {
  it('says the AI is not configured when there is no key', async () => {
    const { status } = setup(null);
    expect((await status()).body).toEqual({ configured: false, available: false });
  });

  it('requires authentication', async () => {
    const { app } = setup(async () => aiAnswer());
    expect((await request(app).get('/ai/status')).status).toBe(401);
  });
});
