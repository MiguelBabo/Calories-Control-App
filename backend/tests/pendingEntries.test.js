import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { seedFoods } from '../seeds/lib/buildFoodRows.js';
import { GeminiError } from '../src/services/gemini/geminiError.js';
import { aiAnswer, aiCombination, aiPrimary, createFakeGemini } from './helpers/fakeGemini.js';
import { buildTestApp, db, insertUser, loginAs, resetDatabase } from './helpers/testApp.js';

let token;
let otherToken;
let clock;
const advance = (seconds) => {
  clock = new Date(clock.getTime() + seconds * 1000);
};

beforeEach(async () => {
  clock = new Date(); // consistent with the database's own now() (created_at)
  await resetDatabase();
  await seedFoods(db);
  const app = buildTestApp();
  token = await loginAs(app, await insertUser({ email: 'ana@example.com' }));
  otherToken = await loginAs(app, await insertUser({ email: 'bia@example.com' }));
});

afterAll(async () => {
  await resetDatabase();
  await db.destroy();
});

const quinoa = () =>
  aiPrimary({
    name: 'Quinoa cozida',
    base: 'Quinoa',
    preparation: 'cozido',
    group: 'cereais_massas',
    kcal: 120,
  });

// A generic grain: "<name> cozido", 100 kcal/100 g, 1 portion = 100 g
const grain = (name) =>
  aiPrimary({
    name: `${name} cozido`,
    base: name,
    preparation: 'cozido',
    group: 'cereais_massas',
    kcal: 100,
  });

const rateLimited = (seconds = 34) =>
  new GeminiError('RATE_LIMITED', 'x', { retryAfterSeconds: seconds });

function setup(impl = async (name) => grain(name), options = {}) {
  const gemini = impl === null ? null : createFakeGemini(impl);
  const app = buildTestApp({ gemini, now: () => clock, ...options });
  const call = (method, path, body, auth = token) => {
    const req = request(app)[method](path).set('Authorization', `Bearer ${auth}`);
    return body === undefined ? req : req.send(body);
  };
  return {
    app,
    gemini,
    post: (body, auth) => call('post', '/entries', body, auth),
    day: (auth) => call('get', '/entries', undefined, auth),
    patch: (id, body, auth) => call('patch', `/entries/${id}`, body, auth),
    retry: (id, auth) => call('post', `/entries/${id}/retry`, undefined, auth),
    remove: (id, auth) => call('delete', `/entries/${id}`, undefined, auth),
    parse: (text) => call('post', '/meals/parse', { text }),
    manual: (body) => call('post', '/foods/manual', body),
    tick: () => app.locals.pendingEntryService.runOnce(),
  };
}

const idOf = async (nameNormalized) =>
  (await db('foods').where({ name_normalized: nameNormalized }).first('id')).id;
const row = (id) => db('meal_entries').where({ id }).first();
const countEntries = async () => Number((await db('meal_entries').count('* as n'))[0].n);

const ARROZ = 'arroz branco cozido'; // 128 kcal/100 g

// Logs a meal in which one item waits for the AI.
async function logWithPending(env, pendingText = '200g de quinoa', extra = {}) {
  return env.post({
    meal_type: 'almoco',
    items: [{ food_id: await idOf(ARROZ), quantity: 100 }, { pending_text: pendingText }],
    ...extra,
  });
}

describe('saving an item to WAIT for the AI', () => {
  it('shows the entry as waiting, with a wait estimate, and keeps it OUT of the total', async () => {
    // the AI fails on the first call, so the parse shows the item as unavailable
    const env = setup(async (_n, n) => {
      if (n === 1) throw rateLimited(34);
      return quinoa();
    });
    const parsed = await env.parse('arroz, 200g de quinoa');
    expect(parsed.body.items.map((i) => i.status)).toEqual(['matched', 'ai_unavailable']);
    const waiting = parsed.body.items[1];

    const res = await env.post({
      meal_type: 'almoco',
      raw_text: 'arroz, 200g de quinoa',
      items: [
        { food_id: parsed.body.items[0].food.id, quantity: 100 },
        { pending_text: waiting.text },
      ],
    });

    expect(res.status).toBe(201);
    const [ready, pending] = res.body.entries;
    expect(ready).toMatchObject({ status: 'ready', kcal_total: 128 });
    expect(pending).toMatchObject({
      status: 'pending',
      food_id: null,
      food_name: null,
      quantity: null,
      kcal_total: null,
      pending_text: '200g de quinoa',
    });
    expect(pending.wait).toMatchObject({
      state: 'waiting',
      kind: 'rate_limited',
      estimated: false,
      retry_after_seconds: 34,
      attempts: 0,
    });
    expect(res.body.day).toMatchObject({
      total_kcal: 128, // the waiting item adds nothing
      entries_count: 2,
      pending_count: 1,
      complete: false,
    });
    expect(res.body.day.meals[0].kcal).toBe(128);
  });

  it('keeps the countdown live: asking again later shows less time left', async () => {
    const env = setup(async (_n, n) => {
      if (n === 1) throw rateLimited(34);
      return quinoa();
    });
    await env.parse('quinoa'); // trips the breaker
    await logWithPending(env);

    advance(10);
    const day = (await env.day()).body;
    expect(day.meals[0].entries[1].wait).toMatchObject({
      kind: 'rate_limited',
      retry_after_seconds: 24,
    });
  });

  it('when the AI is available the entry is simply queued for a first attempt in seconds', async () => {
    const env = setup();
    const res = await logWithPending(env);
    expect(res.body.entries[1].wait).toMatchObject({
      kind: 'queued',
      estimated: false,
      retry_after_seconds: 15,
    });
  });

  it('predicts the wait until the daily quota comes back', async () => {
    const env = setup(async (_n, n) => {
      if (n === 1) throw new GeminiError('QUOTA_EXHAUSTED', 'x', { retryAfterSeconds: 12 * 3600 });
      return quinoa();
    });
    await env.parse('quinoa');
    const res = await logWithPending(env);
    expect(res.body.entries[1].wait).toMatchObject({
      kind: 'quota_exhausted',
      retry_after_seconds: 43200,
    });
  });

  it('refuses to wait when no AI is configured, and saves nothing (not even the ready items)', async () => {
    const env = setup(null);
    const res = await logWithPending(env);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('AI_NOT_CONFIGURED');
    expect(await countEntries()).toBe(0);
  });

  describe('validation', () => {
    it('accepts one food per waiting item only', async () => {
      const env = setup();
      const res = await env.post({
        meal_type: 'almoco',
        items: [{ pending_text: 'quinoa com amaranto' }],
      });
      // nothing is known in "quinoa com amaranto", so the phrase stays whole: that is one item
      expect(res.status).toBe(201);

      const two = await env.post({
        meal_type: 'almoco',
        items: [{ pending_text: 'arroz com quinoa' }],
      });
      expect(two.status).toBe(400);
      expect(two.body.error.code).toBe('INVALID_PENDING_TEXT');
    });

    it.each(['http://evil.example', '<script>alert(1)</script>', '12345', '!!!'])(
      'rejects %j as a waiting item',
      async (pending_text) => {
        const env = setup();
        const res = await env.post({ meal_type: 'almoco', items: [{ pending_text }] });
        expect(res.status).toBe(400);
      },
    );

    it('rejects an item that has neither a food nor a text to wait for', async () => {
      const env = setup();
      expect((await env.post({ meal_type: 'almoco', items: [{ quantity: 100 }] })).status).toBe(
        400,
      );
      expect((await env.post({ meal_type: 'almoco', items: [{ pending_text: 'a' }] })).status).toBe(
        400,
      );
    });

    it('caps how many entries one person can leave waiting', async () => {
      const env = setup();
      const twenty = Array.from({ length: 20 }, (_, i) => ({ pending_text: `grao raro ${i}` }));
      expect((await env.post({ meal_type: 'almoco', items: twenty })).status).toBe(201);

      const one = await env.post({
        meal_type: 'almoco',
        items: [{ pending_text: 'mais um grao' }],
      });
      expect(one.status).toBe(422);
      expect(one.body.error.code).toBe('TOO_MANY_PENDING');

      // another person has their own allowance
      const other = await env.post(
        { meal_type: 'almoco', items: [{ pending_text: 'mais um grao' }] },
        otherToken,
      );
      expect(other.status).toBe(201);
    });
  });
});

describe('the worker', () => {
  it('does nothing and calls nothing while the AI is known to be down', async () => {
    const env = setup(async (_n, n) => {
      if (n === 1) throw rateLimited(34);
      return quinoa();
    });
    await env.parse('quinoa'); // the call that trips the breaker
    await logWithPending(env);
    advance(20); // the entry is due, but the AI is still blocked for 14 s

    const result = await env.tick();

    expect(result).toMatchObject({ skipped: 'ai_unavailable' });
    expect(env.gemini.calls).toHaveLength(1);
  });

  it('resolves the entry once the AI is back, honouring the quantity the person typed', async () => {
    const env = setup(async (_n, n) => {
      if (n === 1) throw rateLimited(34);
      return quinoa();
    });
    await env.parse('quinoa');
    const created = await logWithPending(env, '200g de quinoa');
    const id = created.body.entries[1].id;

    advance(35);
    const result = await env.tick();

    expect(result).toEqual({ claimed: 1, resolved: 1, retry: 0, failed: 0 });
    const day = (await env.day()).body;
    const entry = day.meals[0].entries[1];
    expect(entry).toMatchObject({
      id,
      status: 'ready',
      food_name: 'Quinoa cozida',
      kcal_per_100: 120,
      quantity: 200, // "200g" as typed
      kcal_total: 240,
      wait: null,
    });
    expect(day).toMatchObject({ total_kcal: 368, pending_count: 0, complete: true }); // 128 + 240

    const stored = await row(id);
    expect(stored).toMatchObject({
      pending_text: null,
      next_attempt_at: null,
      attempts: 0,
      last_error: null,
    });
  });

  it('does not touch an entry before it is due', async () => {
    const env = setup(async () => quinoa());
    await logWithPending(env); // queued for +15 s
    expect(await env.tick()).toMatchObject({ claimed: 0 });
    expect(env.gemini.calls).toHaveLength(0);

    advance(16);
    expect(await env.tick()).toMatchObject({ claimed: 1, resolved: 1 });
  });

  it('never lets two passes pick the same entry (lease)', async () => {
    const env = setup(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      return quinoa();
    });
    await logWithPending(env);
    advance(16);

    const [a, b] = await Promise.all([env.tick(), env.tick()]);

    expect(a.claimed + b.claimed).toBe(1);
    expect(env.gemini.calls).toHaveLength(1);
  });

  it('respects the per-pass limit so the shared free quota is not burned', async () => {
    const env = setup(async (name) => grain(name), { pendingOptions: { maxPerTick: 2 } });
    const foods = ['quinoa', 'amaranto', 'sorgo', 'painco', 'teff'];
    await env.post({ meal_type: 'almoco', items: foods.map((pending_text) => ({ pending_text })) });
    advance(16);

    expect(await env.tick()).toMatchObject({ claimed: 2, resolved: 2 });
    expect(await env.tick()).toMatchObject({ claimed: 2, resolved: 2 });
    expect(await env.tick()).toMatchObject({ claimed: 1, resolved: 1 });
    expect(env.gemini.calls).toHaveLength(5);
  });

  it('resolves several entries asking for the same food with ONE AI call', async () => {
    const env = setup(async () => quinoa());
    await env.post({ meal_type: 'almoco', items: [{ pending_text: '100g de quinoa' }] });
    await env.post(
      { meal_type: 'jantar', items: [{ pending_text: '300g de quinoa' }] },
      otherToken,
    );
    advance(16);

    expect(await env.tick()).toMatchObject({ claimed: 2, resolved: 2 });
    expect(env.gemini.calls).toHaveLength(1);

    expect((await env.day()).body.total_kcal).toBe(120);
    expect((await env.day(otherToken)).body.total_kcal).toBe(360); // each keeps their own quantity
  });

  it('asks the AI ONCE even when its answer stores nothing (so the next entry cannot find it in the database)', async () => {
    // "not a food" and "combination" answers are never stored, so only the grouping by food
    // (not the database) keeps the shared free quota from being spent once per entry
    const env = setup(async () => aiAnswer({ is_food: false }));
    await env.post({ meal_type: 'almoco', items: [{ pending_text: 'cadeira' }] });
    await env.post({ meal_type: 'jantar', items: [{ pending_text: '2 cadeiras' }] }, otherToken);
    await env.post({ meal_type: 'lanche', items: [{ pending_text: 'cadeira' }] });
    advance(16);

    const result = await env.tick();

    expect(result).toMatchObject({ claimed: 3, failed: 3 });
    expect(env.gemini.calls).toHaveLength(1);
  });

  it("keeps a person's entries on their own day and meal when it resolves", async () => {
    const env = setup(async () => quinoa());
    await env.post({
      meal_type: 'jantar',
      consumed_on: '2026-11-30',
      items: [{ pending_text: '100g de quinoa' }],
    });
    advance(16);
    await env.tick();

    const stored = await db('meal_entries').first();
    expect(stored).toMatchObject({
      meal_type: 'jantar',
      consumed_on: '2026-11-30',
      status: 'ready',
    });
  });

  it('splits a combination the AI recognises into separate foods and stores no dish', async () => {
    const env = setup(async (name) => {
      if (name.includes('romeu')) return aiCombination(['Pão', 'Queijo coalho']);
      return aiPrimary({
        name: 'Queijo coalho',
        base: 'Queijo coalho',
        group: 'laticinios',
        kcal: 300,
      });
    });
    await env.post({ meal_type: 'lanche', items: [{ pending_text: 'romeu e julieta' }] });
    advance(16);

    const result = await env.tick();

    expect(result).toMatchObject({ claimed: 1, resolved: 1 });
    const day = (await env.day()).body;
    expect(day.meals[0].entries.map((e) => e.food_name).sort()).toEqual([
      'Pão francês',
      'Queijo coalho',
    ]);
    expect(day.entries_count).toBe(2);
    expect(day.complete).toBe(true);
    expect(await db('foods').where({ name_normalized: 'romeu e julieta' }).first()).toBeUndefined();
    const stored = await db('meal_entries').select('user_id', 'meal_type');
    expect(new Set(stored.map((e) => `${e.user_id}/${e.meal_type}`)).size).toBe(1);
  });

  it('asks for the quantity when the food cannot express it, instead of guessing', async () => {
    const env = setup(async () => quinoa());
    const created = await env.post({ meal_type: 'almoco', items: [{ pending_text: 'jurubeba' }] });
    advance(16);
    await env.tick(); // "jurubeba" is in TACO (no serving) and typed with no quantity

    const day = (await env.day()).body;
    const entry = day.meals[0].entries[0];
    expect(entry).toMatchObject({
      status: 'needs_quantity',
      food_name: 'Jurubeba, crua',
      quantity: null,
      kcal_total: null,
    });
    expect(day).toMatchObject({ total_kcal: 0, pending_count: 1, complete: false });

    const fixed = await env.patch(created.body.entries[0].id, { quantity: 100 });
    expect(fixed.body.entry).toMatchObject({ status: 'ready', quantity: 100, kcal_total: 126 });
    expect(fixed.body.day).toMatchObject({ total_kcal: 126, complete: true });
  });

  describe('when it cannot be resolved without the person', () => {
    it('marks "not a food" as failed', async () => {
      const env = setup(async () => aiAnswer({ is_food: false }));
      await env.post({ meal_type: 'almoco', items: [{ pending_text: 'cadeira' }] });
      advance(16);

      expect(await env.tick()).toMatchObject({ claimed: 1, failed: 1 });
      const entry = (await env.day()).body.meals[0].entries[0];
      expect(entry).toMatchObject({
        status: 'failed',
        wait: { state: 'failed', last_error: 'NOT_A_FOOD' },
      });
      expect(entry.wait.retry_after_seconds).toBeNull();
    });

    it('marks a probable typo as "needs confirmation" without spending an AI call', async () => {
      const env = setup(async () => quinoa());
      await env.post({ meal_type: 'almoco', items: [{ pending_text: 'fejao' }] });
      advance(16);

      await env.tick();

      expect((await env.day()).body.meals[0].entries[0].wait.last_error).toBe('NEEDS_CONFIRMATION');
      expect(env.gemini.calls).toEqual([]);
    });
  });

  describe('transient trouble', () => {
    it('backs off, and finally gives up after the maximum number of attempts', async () => {
      const env = setup(async () => ({ data: { is_food: 'maybe' }, model: 'fake' }), {
        pendingOptions: { maxAttempts: 3 },
      });
      const created = await env.post({ meal_type: 'almoco', items: [{ pending_text: 'quinoa' }] });
      const id = created.body.entries[0].id;

      advance(16);
      expect(await env.tick()).toMatchObject({ retry: 1 });
      let stored = await row(id);
      expect(stored).toMatchObject({
        status: 'pending',
        attempts: 1,
        last_error: 'AI_BAD_RESPONSE',
      });
      expect(new Date(stored.next_attempt_at).getTime() - clock.getTime()).toBe(60_000); // 30 s x 2^1

      advance(61);
      expect(await env.tick()).toMatchObject({ retry: 1 });
      stored = await row(id);
      expect(stored.attempts).toBe(2);
      expect(new Date(stored.next_attempt_at).getTime() - clock.getTime()).toBe(120_000); // 30 s x 2^2

      advance(121);
      expect(await env.tick()).toMatchObject({ failed: 1 });
      expect(await row(id)).toMatchObject({ status: 'failed', attempts: 3, last_error: 'GAVE_UP' });
    });

    it('waits for the time Gemini gave when it asks to wait again', async () => {
      const env = setup(async (_n, n) => {
        if (n === 1) throw rateLimited(34);
        return quinoa();
      });
      const created = await env.post({
        meal_type: 'almoco',
        items: [{ pending_text: '100g de quinoa' }],
      });
      const id = created.body.entries[0].id;
      advance(16);

      expect(await env.tick()).toMatchObject({ retry: 1 });
      expect(await row(id)).toMatchObject({
        status: 'pending',
        wait_kind: 'rate_limited',
        wait_estimated: false,
      });
      const wait = (await env.day()).body.meals[0].entries[0].wait;
      expect(wait).toMatchObject({ kind: 'rate_limited', retry_after_seconds: 34 });

      expect(await env.tick()).toMatchObject({ skipped: 'ai_unavailable' }); // still blocked
      expect(env.gemini.calls).toHaveLength(1);

      advance(35);
      expect(await env.tick()).toMatchObject({ resolved: 1 });
      expect((await env.day()).body.complete).toBe(true);
    });

    it('gives up on an entry that has been waiting too long', async () => {
      const env = setup(async () => {
        throw new GeminiError('UNAVAILABLE', 'x', { retryAfterSeconds: 30, estimated: true });
      });
      const created = await env.post({ meal_type: 'almoco', items: [{ pending_text: 'quinoa' }] });
      const id = created.body.entries[0].id;
      await db('meal_entries')
        .where({ id })
        .update({ created_at: new Date(clock.getTime() - 49 * 3_600_000) });
      advance(16);

      await env.tick();

      expect(await row(id)).toMatchObject({ status: 'failed', last_error: 'GAVE_UP' });
    });
  });
});

describe('resolving by hand', () => {
  it('picks a food (e.g. one typed in manually) for a waiting entry, reusing the typed quantity', async () => {
    const env = setup(async () => quinoa());
    const created = await logWithPending(env, '200g de quinoa');
    const entryId = created.body.entries[1].id;
    const manual = await env.manual({
      name: 'Quinoa caseira',
      kcal_per_100: 130,
      for_query: 'quinoa',
    });

    const res = await env.patch(entryId, { food_id: manual.body.food.id });

    expect(res.status).toBe(200);
    expect(res.body.entry).toMatchObject({
      status: 'ready',
      food_name: 'Quinoa caseira',
      quantity: 200, // "200g" as typed
      kcal_total: 260,
      wait: null,
    });
    expect(res.body.day).toMatchObject({ total_kcal: 388, complete: true });
    expect(await row(entryId)).toMatchObject({ pending_text: null, attempts: 0 });
    expect(await env.tick()).toMatchObject({ claimed: 0 }); // nothing left to retry
  });

  it('asks for the quantity when the chosen food cannot express the typed one', async () => {
    const env = setup(async () => quinoa());
    const created = await env.post({
      meal_type: 'almoco',
      items: [{ pending_text: '2 fatias de quinoa' }],
    });
    const manual = await env.manual({ name: 'Quinoa caseira', kcal_per_100: 130 }); // no serving

    const res = await env.patch(created.body.entries[0].id, { food_id: manual.body.food.id });

    expect(res.body.entry).toMatchObject({ status: 'needs_quantity', kcal_total: null });
    const done = await env.patch(created.body.entries[0].id, { quantity: 150 });
    expect(done.body.entry).toMatchObject({ status: 'ready', kcal_total: 195 });
  });

  it('refuses a quantity alone while the entry still has no food', async () => {
    const env = setup(async () => quinoa());
    const created = await logWithPending(env);
    const res = await env.patch(created.body.entries[1].id, { quantity: 100 });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('ENTRY_NOT_RESOLVED');
  });

  it('lets a waiting entry change meal or day while it waits', async () => {
    const env = setup(async () => quinoa());
    const created = await logWithPending(env);
    const res = await env.patch(created.body.entries[1].id, { meal_type: 'jantar' });
    expect(res.status).toBe(200);
    expect(res.body.entry).toMatchObject({ status: 'pending', meal_type: 'jantar' });
  });

  it('can retry now (also after the worker gave up), but only an entry that is waiting', async () => {
    const env = setup(async () => aiAnswer({ is_food: false }));
    const created = await logWithPending(env, 'cadeira');
    const id = created.body.entries[1].id;
    advance(16);
    await env.tick();
    expect((await row(id)).status).toBe('failed');

    const res = await env.retry(id);
    expect(res.status).toBe(200);
    expect(res.body.entry).toMatchObject({
      status: 'pending',
      wait: { kind: 'queued', attempts: 0 },
    });

    const ready = created.body.entries[0].id;
    const notWaiting = await env.retry(ready);
    expect(notWaiting.status).toBe(422);
    expect(notWaiting.body.error.code).toBe('NOT_WAITING');
  });

  it('can delete an entry that is waiting', async () => {
    const env = setup(async () => quinoa());
    const created = await logWithPending(env);
    const res = await env.remove(created.body.entries[1].id);
    expect(res.status).toBe(200);
    expect(res.body.day).toMatchObject({ entries_count: 1, complete: true });
  });
});

describe('privacy', () => {
  it("never lets someone touch another person's waiting entry", async () => {
    const env = setup(async () => quinoa());
    const created = await logWithPending(env);
    const id = created.body.entries[1].id;
    const manual = await env.manual({ name: 'Quinoa caseira', kcal_per_100: 130 });

    expect((await env.patch(id, { food_id: manual.body.food.id }, otherToken)).status).toBe(404);
    expect((await env.retry(id, otherToken)).status).toBe(404);
    expect((await env.remove(id, otherToken)).status).toBe(404);
    expect((await row(id)).status).toBe('pending');
    expect((await env.day(otherToken)).body.entries_count).toBe(0);
  });
});

describe('what the database guarantees about an entry state', () => {
  it('rejects states that do not make sense', async () => {
    const env = setup(async () => quinoa());
    await logWithPending(env);
    const { id: _id, ...base } = await db('meal_entries').where({ status: 'ready' }).first();
    const insert = (over) => db('meal_entries').insert({ ...base, ...over });

    await expect(insert({ status: 'bogus' })).rejects.toThrow();
    // ready needs the food and the quantity
    await expect(insert({ food_name: null })).rejects.toThrow();
    await expect(insert({ quantity: null, kcal_total: null })).rejects.toThrow();
    // pending needs the text and cannot already have calories
    await expect(
      insert({
        status: 'pending',
        food_name: null,
        pending_text: null,
        quantity: null,
        kcal_total: null,
      }),
    ).rejects.toThrow();
    await expect(insert({ status: 'pending', pending_text: 'quinoa' })).rejects.toThrow();
    // needs_quantity needs the food but no quantity
    await expect(insert({ status: 'needs_quantity' })).rejects.toThrow();
  });
});
