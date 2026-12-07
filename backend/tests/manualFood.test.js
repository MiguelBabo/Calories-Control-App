import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { seedFoods } from '../seeds/lib/buildFoodRows.js';
import { aiAnswer, createFakeGemini } from './helpers/fakeGemini.js';
import { buildTestApp, db, insertUser, loginAs, resetDatabase } from './helpers/testApp.js';

let token;
let userId;

beforeEach(async () => {
  await resetDatabase();
  await seedFoods(db);
  const user = await insertUser({ email: 'ana@example.com' });
  userId = user.id;
  token = await loginAs(buildTestApp(), user);
});

afterAll(async () => {
  await resetDatabase();
  await db.destroy();
});

function setup(gemini = null) {
  const app = buildTestApp({ gemini });
  const manual = (body, auth = token) =>
    request(app).post('/foods/manual').set('Authorization', `Bearer ${auth}`).send(body);
  const post = (path, body) =>
    request(app).post(path).set('Authorization', `Bearer ${token}`).send(body);
  return { app, manual, post };
}

const count = async (where = {}) => Number((await db('foods').where(where).count('* as n'))[0].n);

const QUINOA = {
  name: 'Quinoa cozida',
  kcal_per_100: 120,
  base_unit: 'g',
  serving_label: 'colher de sopa',
  serving_size: 20,
  for_query: 'quinoa',
};

describe('POST /foods/manual', () => {
  it('creates a food typed in by hand, flagged for the admin to review', async () => {
    const { manual } = setup();
    const res = await manual(QUINOA);

    expect(res.status).toBe(201);
    expect(res.body.food).toMatchObject({
      name: 'Quinoa cozida',
      kcal_per_100: 120,
      base_unit: 'g',
      serving_label: 'colher de sopa',
      serving_size: 20,
      food_type: 'simple',
      source: 'manual',
      confidence: 'low',
      needs_review: true,
      is_common: false,
      base_name: 'Quinoa cozida',
      preparation: null,
      is_default: true,
    });
    expect(res.body.food.source_ref).toContain('manualmente');
    expect((await db('foods').where({ id: res.body.food.id }).first()).created_by).toBe(userId);
  });

  it('works with no AI configured at all (that is the point of the fallback)', async () => {
    const { manual } = setup(null);
    expect((await manual(QUINOA)).status).toBe(201);
  });

  it('stores what the person was searching for as an alias, so the next search finds it for free', async () => {
    const gemini = createFakeGemini(async () => aiAnswer());
    const { manual, post } = setup(gemini);
    await manual(QUINOA);

    const res = await post('/foods/lookup', { query: 'quinoa' });
    expect(res.body.source).toBe('db');
    expect(res.body.foods[0].name).toBe('Quinoa cozida');
    expect(gemini.calls).toEqual([]);
  });

  it('is immediately known to the meal parser', async () => {
    const gemini = createFakeGemini(async () => aiAnswer());
    const { manual, post } = setup(gemini);
    await manual(QUINOA);

    const res = await post('/meals/parse', { text: 'arroz, 200g de quinoa' });
    expect(res.body.items.map((i) => i.status)).toEqual(['matched', 'matched']);
    expect(res.body.items[1]).toMatchObject({ kcal: 240, certainty: 'exact' });
    expect(gemini.calls).toEqual([]);
  });

  it('can then be logged in the diary like any other food', async () => {
    const { manual, post } = setup();
    const { body } = await manual(QUINOA);

    const saved = await post('/entries', {
      meal_type: 'almoco',
      items: [{ food_id: body.food.id, quantity: 100 }],
    });
    expect(saved.status).toBe(201);
    expect(saved.body.entries[0]).toMatchObject({ food_name: 'Quinoa cozida', kcal_total: 120 });
  });

  it('works for a liquid and without a serving', async () => {
    const { manual } = setup();
    const res = await manual({ name: 'Kombucha', kcal_per_100: 15, base_unit: 'ml' });
    expect(res.status).toBe(201);
    expect(res.body.food).toMatchObject({
      base_unit: 'ml',
      serving_label: null,
      serving_size: null,
    });
  });

  it('defaults the unit to grams', async () => {
    const { manual } = setup();
    expect((await manual({ name: 'Amaranto', kcal_per_100: 371 })).body.food.base_unit).toBe('g');
  });

  describe('keeps the database clean (same guard as the AI path)', () => {
    it('refuses a combination of foods (they are never stored)', async () => {
      const { manual } = setup();
      const before = await count();

      const res = await manual({ name: 'Arroz com frango', kcal_per_100: 150 });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('LOOKS_LIKE_A_MEAL');
      expect(res.body.error.details.items).toEqual(['arroz', 'frango']);
      expect(await count()).toBe(before);
    });

    it('does not mistake a food whose name contains "com" for a combination when a part is unknown', async () => {
      const { manual } = setup();
      // "manteiga" is known but "sal extra" is not: it may be a single food, so it is accepted
      const res = await manual({ name: 'Manteiga com sal extra', kcal_per_100: 720 });
      expect(res.status).toBe(201);
    });

    it('never overwrites an existing food: 409 with the existing one', async () => {
      const { manual } = setup();
      const res = await manual({ name: 'arroz branco cozido', kcal_per_100: 300 });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('FOOD_EXISTS');
      expect(res.body.error.details.food).toMatchObject({
        name: 'Arroz branco cozido',
        kcal_per_100: 128,
      });
      expect(
        Number(
          (await db('foods').where({ name_normalized: 'arroz branco cozido' }).first())
            .kcal_per_100,
        ),
      ).toBe(128);
    });

    it('rejects links and markup in the name', async () => {
      const { manual } = setup();
      for (const name of ['http://evil.example', '<script>alert(1)</script>', '!!!???', '12345']) {
        const res = await manual({ name, kcal_per_100: 100 });
        expect(res.status, name).toBe(400);
      }
    });

    it('adds a PREPARATION to an existing base, with the base spelled the way it already is', async () => {
      const { manual } = setup();
      const res = await manual({
        name: 'Peito de frango empanado e frito',
        kcal_per_100: 270,
        base_name: 'frango, PEITO, sem pele',
        preparation: 'frito',
      });

      expect(res.status).toBe(201);
      expect(res.body.food).toMatchObject({
        base_name: 'Frango, peito, sem pele',
        preparation: 'frito',
        is_default: false, // the base already has one (grelhado)
      });

      const again = await manual({
        name: 'Frango frito de novo',
        kcal_per_100: 280,
        base_name: 'Frango, peito, sem pele',
        preparation: 'frito',
      });
      expect(again.status).toBe(409); // that base already has "frito"
      expect(again.body.error.code).toBe('FOOD_EXISTS');
    });
  });

  describe('validation', () => {
    it.each([
      ['a negative value', { name: 'Teste', kcal_per_100: -1 }],
      ['an absurd value', { name: 'Teste', kcal_per_100: 901 }],
      ['text instead of a number', { name: 'Teste', kcal_per_100: 'muito' }],
      ['no value', { name: 'Teste' }],
      ['a too short name', { name: 'a', kcal_per_100: 10 }],
      ['an unknown unit', { name: 'Teste', kcal_per_100: 10, base_unit: 'kg' }],
      ['an unknown group', { name: 'Teste', kcal_per_100: 10, food_group: 'hackers' }],
      ['an unknown preparation', { name: 'Teste', kcal_per_100: 10, preparation: 'defumado' }],
      [
        'a serving label without a size',
        { name: 'Teste', kcal_per_100: 10, serving_label: 'fatia' },
      ],
      ['a serving size without a label', { name: 'Teste', kcal_per_100: 10, serving_size: 30 }],
      [
        'a zero serving',
        { name: 'Teste', kcal_per_100: 10, serving_label: 'fatia', serving_size: 0 },
      ],
    ])('rejects %s', async (_label, body) => {
      const { manual } = setup();
      expect((await manual(body)).status).toBe(400);
    });

    it('requires authentication', async () => {
      const { app } = setup();
      expect((await request(app).post('/foods/manual').send(QUINOA)).status).toBe(401);
    });
  });
});
