import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { seedFoods } from '../seeds/lib/buildFoodRows.js';
import { buildTestApp, db, insertUser, loginAs, resetDatabase } from './helpers/testApp.js';

// 23:30 on 2026-12-07 in São Paulo, which is already 2026-12-08 in UTC (where the server runs).
const NOW = new Date('2026-12-08T02:30:00Z');
const TODAY = '2026-12-07';

let token;
let otherToken;

beforeEach(async () => {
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

function setup(options = {}) {
  const app = buildTestApp({ now: () => NOW, ...options });
  const call = (method, path, body, auth = token) => {
    const req = request(app)[method](path).set('Authorization', `Bearer ${auth}`);
    return body === undefined ? req : req.send(body);
  };
  return {
    app,
    post: (body, auth) => call('post', '/entries', body, auth),
    day: (date, auth) => call('get', `/entries${date ? `?date=${date}` : ''}`, undefined, auth),
    patch: (id, body, auth) => call('patch', `/entries/${id}`, body, auth),
    remove: (id, auth) => call('delete', `/entries/${id}`, undefined, auth),
  };
}

const idOf = async (nameNormalized) =>
  (await db('foods').where({ name_normalized: nameNormalized }).first('id')).id;
const count = async (where = {}) =>
  Number((await db('meal_entries').where(where).count('* as n'))[0].n);

const ARROZ = 'arroz branco cozido'; // 128 kcal/100 g
const FRANGO = 'peito de frango grelhado sem pele'; // 159 kcal/100 g
const LEITE = 'leite integral'; // 61 kcal/100 ml
const ARROZ_CRU = 'arroz tipo 1 cru'; // 358 kcal/100 g

describe('POST /entries', () => {
  it('saves an item and computes the calories on the server', async () => {
    const { post } = setup();
    const res = await post({
      meal_type: 'almoco',
      items: [{ food_id: await idOf(ARROZ), quantity: 150 }],
    });

    expect(res.status).toBe(201);
    expect(res.body.entries).toHaveLength(1);
    expect(res.body.entries[0]).toMatchObject({
      food_name: 'Arroz branco cozido',
      base_unit: 'g',
      kcal_per_100: 128,
      quantity: 150,
      kcal_total: 192, // 150 g x 128 / 100
      meal_type: 'almoco',
      consumed_on: TODAY,
    });
    expect(res.body.entries[0].food).toEqual({ base_name: 'Arroz, tipo 1', preparation: 'cozido' });
    expect(res.body.day).toMatchObject({ date: TODAY, total_kcal: 192, entries_count: 1 });
  });

  it('IGNORES any calories the client sends', async () => {
    const { post } = setup();
    const res = await post({
      meal_type: 'almoco',
      items: [{ food_id: await idOf(ARROZ), quantity: 100, kcal_total: 1, kcal_per_100: 1 }],
      kcal_total: 1,
    });
    expect(res.status).toBe(201);
    expect(res.body.entries[0]).toMatchObject({ kcal_per_100: 128, kcal_total: 128 });
  });

  it('saves a whole meal at once and keeps the order the items were sent in', async () => {
    const { post } = setup();
    const res = await post({
      meal_type: 'almoco',
      raw_text: 'arroz com frango',
      items: [
        { food_id: await idOf(FRANGO), quantity: 120 },
        { food_id: await idOf(ARROZ), quantity: 100 },
        { food_id: await idOf(LEITE), quantity: 200 },
      ],
    });

    expect(res.body.entries.map((e) => e.food_name)).toEqual([
      'Peito de frango grelhado (sem pele)',
      'Arroz branco cozido',
      'Leite integral',
    ]);
    expect(res.body.entries.map((e) => e.kcal_total)).toEqual([190.8, 128, 122]);
    expect(res.body.entries.every((e) => e.raw_text === 'arroz com frango')).toBe(true);
    expect(res.body.day.total_kcal).toBe(440.8);
  });

  it('rounds the quantity to one decimal before computing', async () => {
    const { post } = setup();
    const res = await post({
      meal_type: 'lanche',
      items: [{ food_id: await idOf(ARROZ), quantity: 33.33 }],
    });
    expect(res.body.entries[0]).toMatchObject({ quantity: 33.3, kcal_total: 42.6 });
  });

  it('is all-or-nothing: one unknown food saves nothing', async () => {
    const { post } = setup();
    const ghost = '00000000-0000-4000-8000-000000000000';
    const res = await post({
      meal_type: 'almoco',
      items: [
        { food_id: await idOf(ARROZ), quantity: 100 },
        { food_id: ghost, quantity: 100 },
      ],
    });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('FOOD_NOT_FOUND');
    expect(res.body.error.details.food_ids).toEqual([ghost]);
    expect(await count()).toBe(0);
  });

  it('accepts the same food twice in one meal', async () => {
    const { post } = setup();
    const food_id = await idOf(ARROZ);
    const res = await post({
      meal_type: 'almoco',
      items: [
        { food_id, quantity: 100 },
        { food_id, quantity: 50 },
      ],
    });
    expect(res.body.day.total_kcal).toBe(192);
    expect(res.body.entries).toHaveLength(2);
  });

  describe('which day it goes to', () => {
    it('defaults to TODAY IN SÃO PAULO, not the server (UTC) date', async () => {
      const { post } = setup(); // 23:30 in São Paulo, already tomorrow in UTC
      const res = await post({
        meal_type: 'ceia',
        items: [{ food_id: await idOf(ARROZ), quantity: 100 }],
      });
      expect(res.body.entries[0].consumed_on).toBe('2026-12-07');
    });

    it('follows the configured time zone', async () => {
      const { post } = setup({ timezone: 'UTC' });
      const res = await post({
        meal_type: 'ceia',
        items: [{ food_id: await idOf(ARROZ), quantity: 100 }],
      });
      expect(res.body.entries[0].consumed_on).toBe('2026-12-08');
    });

    it('accepts an explicit past day and returns it as a plain YYYY-MM-DD string', async () => {
      const { post } = setup();
      const res = await post({
        meal_type: 'almoco',
        consumed_on: '2026-11-30',
        items: [{ food_id: await idOf(ARROZ), quantity: 100 }],
      });
      expect(res.status).toBe(201);
      expect(res.body.entries[0].consumed_on).toBe('2026-11-30');
      expect(res.body.day.date).toBe('2026-11-30');
    });

    it('allows tomorrow (one day of slack) but not further ahead', async () => {
      const { post } = setup();
      const food_id = await idOf(ARROZ);
      const items = [{ food_id, quantity: 100 }];
      expect((await post({ meal_type: 'almoco', consumed_on: '2026-12-08', items })).status).toBe(
        201,
      );

      const tooFar = await post({ meal_type: 'almoco', consumed_on: '2026-12-09', items });
      expect(tooFar.status).toBe(422);
      expect(tooFar.body.error.code).toBe('DATE_IN_THE_FUTURE');
    });

    it('rejects absurdly old dates and impossible ones', async () => {
      const { post } = setup();
      const items = [{ food_id: await idOf(ARROZ), quantity: 100 }];

      const old = await post({ meal_type: 'almoco', consumed_on: '2019-12-31', items });
      expect(old.status).toBe(422);
      expect(old.body.error.code).toBe('DATE_TOO_OLD');

      for (const consumed_on of ['2026-02-30', '2026-13-01', 'ontem', '07/12/2026', '']) {
        const res = await post({ meal_type: 'almoco', consumed_on, items });
        expect(res.status, consumed_on).toBe(400);
      }
    });
  });

  describe('validation', () => {
    it.each([
      ['an empty meal', { meal_type: 'almoco', items: [] }],
      ['no items field', { meal_type: 'almoco' }],
      ['an unknown meal type', { meal_type: 'brunch', items: [{ quantity: 100 }] }],
      ['no meal type', { items: [{ quantity: 100 }] }],
    ])('rejects %s', async (_label, body) => {
      const { post } = setup();
      expect((await post(body)).status).toBe(400);
    });

    it.each([0, -5, 0.04, 10001, '100', null, NaN])('rejects the quantity %j', async (quantity) => {
      const { post } = setup();
      const res = await post({
        meal_type: 'almoco',
        items: [{ food_id: await idOf(ARROZ), quantity }],
      });
      expect(res.status).toBe(400);
    });

    it('rejects a food_id that is not a UUID', async () => {
      const { post } = setup();
      const res = await post({ meal_type: 'almoco', items: [{ food_id: 'arroz', quantity: 100 }] });
      expect(res.status).toBe(400);
    });

    it('rejects more than 30 items at once', async () => {
      const { post } = setup();
      const food_id = await idOf(ARROZ);
      const items = Array.from({ length: 31 }, () => ({ food_id, quantity: 10 }));
      expect((await post({ meal_type: 'almoco', items })).status).toBe(400);
    });

    it('requires authentication', async () => {
      const { app } = setup();
      const res = await request(app).post('/entries').send({ meal_type: 'almoco', items: [] });
      expect(res.status).toBe(401);
    });
  });
});

describe('GET /entries (the day)', () => {
  async function logDay(post) {
    const arroz = await idOf(ARROZ);
    const frango = await idOf(FRANGO);
    const leite = await idOf(LEITE);
    await post({ meal_type: 'lanche', items: [{ food_id: leite, quantity: 200 }] });
    await post({
      meal_type: 'almoco',
      items: [
        { food_id: arroz, quantity: 100 },
        { food_id: frango, quantity: 120 },
      ],
    });
    await post({ meal_type: 'cafe_da_manha', items: [{ food_id: leite, quantity: 200 }] });
  }

  it('groups by meal in the order of the day, with a subtotal each and the day total', async () => {
    const { post, day } = setup();
    await logDay(post);

    const res = await day();

    expect(res.status).toBe(200);
    expect(res.body.date).toBe(TODAY);
    // logged out of order, listed in the order of the day
    expect(res.body.meals.map((m) => m.meal_type)).toEqual(['cafe_da_manha', 'almoco', 'lanche']);
    expect(res.body.meals.map((m) => m.kcal)).toEqual([122, 318.8, 122]);
    expect(res.body.total_kcal).toBe(562.8);
    expect(res.body.entries_count).toBe(4);
    expect(res.body.meals[1].entries.map((e) => e.food_name)).toEqual([
      'Arroz branco cozido',
      'Peito de frango grelhado (sem pele)',
    ]);
  });

  it('is empty for a day with nothing logged', async () => {
    const { day } = setup();
    const res = await day('2026-01-15');
    expect(res.body).toEqual({
      date: '2026-01-15',
      total_kcal: 0,
      entries_count: 0,
      pending_count: 0,
      complete: true,
      meals: [],
    });
  });

  it('does not mix days', async () => {
    const { post, day } = setup();
    const food_id = await idOf(ARROZ);
    await post({
      meal_type: 'almoco',
      consumed_on: '2026-12-06',
      items: [{ food_id, quantity: 100 }],
    });
    await post({ meal_type: 'almoco', items: [{ food_id, quantity: 200 }] });

    expect((await day('2026-12-06')).body.total_kcal).toBe(128);
    expect((await day()).body.total_kcal).toBe(256);
  });

  it("never shows another person's entries", async () => {
    const { post, day } = setup();
    await post({ meal_type: 'almoco', items: [{ food_id: await idOf(ARROZ), quantity: 100 }] });

    expect((await day(undefined, otherToken)).body).toMatchObject({
      total_kcal: 0,
      entries_count: 0,
    });
    expect((await day()).body.total_kcal).toBe(128);
  });

  it('rejects a malformed date and requires authentication', async () => {
    const { app, day } = setup();
    expect((await day('ontem')).status).toBe(400);
    expect((await day('2026-02-30')).status).toBe(400);
    expect((await request(app).get('/entries')).status).toBe(401);
  });
});

describe('PATCH /entries/:id', () => {
  async function logArroz(post, quantity = 100) {
    const res = await post({
      meal_type: 'almoco',
      items: [{ food_id: await idOf(ARROZ), quantity }],
    });
    return res.body.entries[0];
  }

  it('changes the quantity and recomputes the calories', async () => {
    const { post, patch } = setup();
    const entry = await logArroz(post);

    const res = await patch(entry.id, { quantity: 250 });

    expect(res.status).toBe(200);
    expect(res.body.entry).toMatchObject({ quantity: 250, kcal_total: 320 });
    expect(res.body.day.total_kcal).toBe(320);
  });

  it('keeps the energy the entry was logged with when the food is corrected later', async () => {
    const { post, patch, day } = setup();
    const entry = await logArroz(post);
    // an admin corrects the food afterwards
    await db('foods').where({ name_normalized: ARROZ }).update({ kcal_per_100: 200 });

    expect((await day()).body.entries_count).toBe(1);
    expect((await day()).body.total_kcal).toBe(128); // history unchanged

    const res = await patch(entry.id, { quantity: 200 });
    expect(res.body.entry).toMatchObject({ kcal_per_100: 128, kcal_total: 256 }); // still the snapshot
  });

  it('swaps the food (e.g. a different preparation) and takes a NEW snapshot', async () => {
    const { post, patch } = setup();
    const entry = await logArroz(post, 100);

    const res = await patch(entry.id, { food_id: await idOf(ARROZ_CRU) });

    expect(res.status).toBe(200);
    expect(res.body.entry).toMatchObject({
      food_name: 'Arroz, tipo 1, cru',
      kcal_per_100: 358,
      quantity: 100, // kept
      kcal_total: 358,
    });
    expect(res.body.entry.food.preparation).toBe('cru');
  });

  it('asks for the quantity when the new food uses another unit (g -> ml)', async () => {
    const { post, patch } = setup();
    const entry = await logArroz(post);
    const leite = await idOf(LEITE);

    const without = await patch(entry.id, { food_id: leite });
    expect(without.status).toBe(422);
    expect(without.body.error.code).toBe('QUANTITY_REQUIRED');

    const withQuantity = await patch(entry.id, { food_id: leite, quantity: 200 });
    expect(withQuantity.status).toBe(200);
    expect(withQuantity.body.entry).toMatchObject({
      base_unit: 'ml',
      quantity: 200,
      kcal_total: 122,
    });
  });

  it('moves the entry to another meal and another day, returning that day', async () => {
    const { post, patch } = setup();
    const entry = await logArroz(post);

    const res = await patch(entry.id, { meal_type: 'jantar', consumed_on: '2026-12-05' });

    expect(res.body.entry).toMatchObject({ meal_type: 'jantar', consumed_on: '2026-12-05' });
    expect(res.body.day).toMatchObject({ date: '2026-12-05', total_kcal: 128 });
  });

  it('applies the same date rules as creation', async () => {
    const { post, patch } = setup();
    const entry = await logArroz(post);
    expect((await patch(entry.id, { consumed_on: '2026-12-09' })).status).toBe(422);
    expect((await patch(entry.id, { consumed_on: '2019-01-01' })).status).toBe(422);
    expect((await patch(entry.id, { consumed_on: '2026-02-30' })).status).toBe(400);
  });

  it('validates the body and the id', async () => {
    const { post, patch } = setup();
    const entry = await logArroz(post);
    expect((await patch(entry.id, {})).status).toBe(400); // nothing to change
    expect((await patch(entry.id, { quantity: 0 })).status).toBe(400);
    expect((await patch(entry.id, { meal_type: 'brunch' })).status).toBe(400);
    expect((await patch('not-a-uuid', { quantity: 10 })).status).toBe(400);
    expect((await patch('00000000-0000-4000-8000-000000000000', { quantity: 10 })).status).toBe(
      404,
    );
  });

  it("cannot touch another person's entry (and does not reveal it exists)", async () => {
    const { post, patch, day } = setup();
    const entry = await logArroz(post);

    const res = await patch(entry.id, { quantity: 999 }, otherToken);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ENTRY_NOT_FOUND');
    expect((await day()).body.total_kcal).toBe(128); // untouched
  });
});

describe('DELETE /entries/:id', () => {
  it('removes the entry and returns the updated day', async () => {
    const { post, remove, day } = setup();
    const created = await post({
      meal_type: 'almoco',
      items: [
        { food_id: await idOf(ARROZ), quantity: 100 },
        { food_id: await idOf(FRANGO), quantity: 120 },
      ],
    });
    const [arroz] = created.body.entries;

    const res = await remove(arroz.id);

    expect(res.status).toBe(200);
    expect(res.body.day.total_kcal).toBe(190.8);
    expect((await day()).body.entries_count).toBe(1);
  });

  it("cannot delete another person's entry", async () => {
    const { post, remove } = setup();
    const created = await post({
      meal_type: 'almoco',
      items: [{ food_id: await idOf(ARROZ), quantity: 100 }],
    });
    const id = created.body.entries[0].id;

    expect((await remove(id, otherToken)).status).toBe(404);
    expect(await count({ id })).toBe(1);
  });

  it('answers 404 for an unknown or already deleted entry', async () => {
    const { post, remove } = setup();
    const created = await post({
      meal_type: 'almoco',
      items: [{ food_id: await idOf(ARROZ), quantity: 100 }],
    });
    const id = created.body.entries[0].id;
    expect((await remove(id)).status).toBe(200);
    expect((await remove(id)).status).toBe(404);
  });
});

describe('history is self-contained', () => {
  it('survives the food being deleted: the name and energy stay', async () => {
    const { post, day, patch } = setup();
    const created = await post({
      meal_type: 'almoco',
      items: [{ food_id: await idOf(ARROZ), quantity: 100 }],
    });
    await db('foods').where({ name_normalized: ARROZ }).del();

    const res = await day();

    expect(res.body.total_kcal).toBe(128);
    expect(res.body.meals[0].entries[0]).toMatchObject({
      food_id: null,
      food_name: 'Arroz branco cozido',
      kcal_per_100: 128,
      food: null,
    });
    // and it can still be edited
    const edited = await patch(created.body.entries[0].id, { quantity: 200 });
    expect(edited.body.entry.kcal_total).toBe(256);
  });

  it("deleting a user removes that user's entries only", async () => {
    const { post } = setup();
    const food_id = await idOf(ARROZ);
    await post({ meal_type: 'almoco', items: [{ food_id, quantity: 100 }] });
    await post({ meal_type: 'almoco', items: [{ food_id, quantity: 100 }] }, otherToken);
    expect(await count()).toBe(2);

    await db('users').where({ email: 'ana@example.com' }).del();

    expect(await count()).toBe(1);
  });
});

describe('from the meal parser to the diary', () => {
  it('saving what POST /meals/parse returned gives the same total', async () => {
    const { app, post, day } = setup({ gemini: null });

    const parsed = await request(app)
      .post('/meals/parse')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'arroz com frango' });
    expect(parsed.body.totals).toMatchObject({ kcal: 318.8, complete: true });

    const saved = await post({
      meal_type: 'almoco',
      raw_text: 'arroz com frango',
      items: parsed.body.items.map((i) => ({ food_id: i.food.id, quantity: i.quantity.value })),
    });

    expect(saved.status).toBe(201);
    expect(saved.body.day.total_kcal).toBe(parsed.body.totals.kcal);
    expect((await day()).body.meals[0].entries.map((e) => e.food_name)).toEqual([
      'Arroz branco cozido',
      'Peito de frango grelhado (sem pele)',
    ]);
  });

  it('an item that still needs a quantity cannot be saved without one', async () => {
    const { app, post } = setup({ gemini: null });
    const parsed = await request(app)
      .post('/meals/parse')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'jurubeba' });
    const item = parsed.body.items[0];
    expect(item.quantity.value).toBeNull();

    const without = await post({
      meal_type: 'almoco',
      items: [{ food_id: item.food.id, quantity: item.quantity.value }],
    });
    expect(without.status).toBe(400);

    const withGrams = await post({
      meal_type: 'almoco',
      items: [{ food_id: item.food.id, quantity: 100 }],
    });
    expect(withGrams.body.entries[0].kcal_total).toBe(126);
  });
});

describe('database constraints (a second line of defence)', () => {
  it('rejects an invalid meal type, quantity or unit', async () => {
    await setup().post({
      meal_type: 'almoco',
      items: [{ food_id: await idOf(ARROZ), quantity: 100 }],
    });
    const valid = await db('meal_entries').first();
    const { id, ...row } = valid;
    const insert = (over) => db('meal_entries').insert({ ...row, ...over });

    await expect(insert({ meal_type: 'brunch' })).rejects.toThrow();
    await expect(insert({ quantity: 0 })).rejects.toThrow();
    await expect(insert({ quantity: 10001 })).rejects.toThrow();
    await expect(insert({ base_unit: 'kg' })).rejects.toThrow();
    await expect(insert({ kcal_total: -1 })).rejects.toThrow();
    expect(id).toBeTruthy();
  });
});
