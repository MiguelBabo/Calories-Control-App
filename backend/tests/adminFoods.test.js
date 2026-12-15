import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { seedFoods } from '../seeds/lib/buildFoodRows.js';
import { buildTestApp, db, insertUser, loginAs, resetDatabase } from './helpers/testApp.js';

const app = buildTestApp();
let admin;
let adminToken;
let userToken;

beforeEach(async () => {
  await resetDatabase();
  await seedFoods(db);
  admin = await insertUser({ email: 'admin@example.com', role: 'admin' });
  adminToken = await loginAs(app, admin);
  userToken = await loginAs(app, await insertUser({ email: 'ana@example.com' }));
});

afterAll(async () => {
  await resetDatabase();
  await db.destroy();
});

const as = (token) => ({
  get: (p) => request(app).get(p).set('Authorization', `Bearer ${token}`),
  post: (p, b) => request(app).post(p).set('Authorization', `Bearer ${token}`).send(b),
  patch: (p, b) => request(app).patch(p).set('Authorization', `Bearer ${token}`).send(b),
  del: (p) => request(app).delete(p).set('Authorization', `Bearer ${token}`),
});
const adm = () => as(adminToken);

// a food waiting for review, as the AI/manual flow leaves it
async function insertPending(overrides = {}) {
  const name = overrides.name ?? 'Quinoa cozida';
  const [row] = await db('foods')
    .insert({
      name,
      name_normalized: name.toLowerCase(),
      kcal_per_100: 120,
      base_unit: 'g',
      source: 'ai',
      confidence: 'medium',
      needs_review: true,
      base_name: name,
      is_default: true,
      ...overrides,
    })
    .returning('*');
  return row;
}

const one = (id) => db('foods').where({ id }).first();

describe('access', () => {
  it('requires login and the admin role on every route', async () => {
    const food = await insertPending();
    const routes = [
      ['get', '/admin/foods'],
      ['get', `/admin/foods/${food.id}`],
      ['patch', `/admin/foods/${food.id}`, { is_common: true }],
      ['delete', `/admin/foods/${food.id}`],
      ['post', `/admin/foods/${food.id}/approve`, {}],
      ['post', `/admin/foods/${food.id}/make-default`, {}],
      ['post', `/admin/foods/${food.id}/aliases`, { alias: 'quinoa' }],
    ];
    for (const [method, path, body] of routes) {
      const call = () => request(app)[method](path);
      const anon = await call().send(body);
      expect(anon.status, `${method} ${path} anon`).toBe(401);
      const user = await call().set('Authorization', `Bearer ${userToken}`).send(body);
      expect(user.status, `${method} ${path} user`).toBe(403);
    }
    expect((await one(food.id)).needs_review).toBe(true); // nothing changed
  });
});

describe('GET /admin/foods', () => {
  it('lists the review queue by default, oldest first, with totals', async () => {
    await insertPending({ name: 'Quinoa cozida', created_at: new Date('2026-01-01') });
    await insertPending({ name: 'Chia', created_at: new Date('2025-01-01') });
    const res = await adm().get('/admin/foods?source=ai');

    expect(res.status).toBe(200);
    expect(res.body.foods.map((f) => f.name)).toEqual(['Chia', 'Quinoa cozida']);
    expect(res.body.total).toBe(2);

    // the default view is the whole queue (the seed's estimates are in it too)
    const queue = await adm().get('/admin/foods');
    expect(queue.body.foods.every((f) => f.needs_review)).toBe(true);
    expect(queue.body.total).toBe(queue.body.pending_total);
    expect(res.body.pending_total).toBe(
      Number((await db('foods').where({ needs_review: true }).count('* as n'))[0].n),
    );
  });

  it('filters by review state, source, search and paginates', async () => {
    await insertPending({ name: 'Quinoa cozida' });
    const reviewed = await as(adminToken).get('/admin/foods?review=reviewed&limit=5');
    expect(reviewed.body.foods.every((f) => f.needs_review === false)).toBe(true);
    expect(reviewed.body.foods).toHaveLength(5);
    expect(reviewed.body.total).toBeGreaterThan(5);

    const page2 = await adm().get('/admin/foods?review=reviewed&limit=5&offset=5');
    expect(page2.body.foods.map((f) => f.id)).not.toEqual(reviewed.body.foods.map((f) => f.id));

    const ai = await adm().get('/admin/foods?review=all&source=ai');
    expect(ai.body.foods.map((f) => f.name)).toEqual(['Quinoa cozida']);

    const search = await adm().get('/admin/foods?review=all&q=quinoa');
    expect(search.body.foods.map((f) => f.name)).toEqual(['Quinoa cozida']);
  });

  it('finds a food by one of its aliases', async () => {
    const food = await insertPending();
    await db('food_aliases').insert({
      food_id: food.id,
      alias: 'Kinwa',
      alias_normalized: 'kinwa',
    });
    const res = await adm().get('/admin/foods?q=kinwa');
    expect(res.body.foods.map((f) => f.id)).toEqual([food.id]);
  });

  it('treats % and _ in the search as plain text', async () => {
    await insertPending();
    const res = await adm().get('/admin/foods?review=all&q=%25%25');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_QUERY');
  });

  it('rejects an invalid filter', async () => {
    expect((await adm().get('/admin/foods?review=maybe')).status).toBe(400);
    expect((await adm().get('/admin/foods?limit=1000')).status).toBe(400);
  });
});

describe('GET /admin/foods/:id', () => {
  it('returns the food with reviewer fields and aliases with ids', async () => {
    const food = await insertPending();
    await db('food_aliases').insert({
      food_id: food.id,
      alias: 'Kinwa',
      alias_normalized: 'kinwa',
    });
    const res = await adm().get(`/admin/foods/${food.id}`);
    expect(res.status).toBe(200);
    expect(res.body.food).toMatchObject({ name: 'Quinoa cozida', reviewed_by: null });
    expect(res.body.food.aliases).toEqual([{ id: expect.any(String), alias: 'Kinwa' }]);
  });

  it('answers 404 for an unknown id and 400 for a malformed one', async () => {
    expect((await adm().get('/admin/foods/5b0c7d3e-1c1c-4c1c-8c1c-1c1c1c1c1c1c')).status).toBe(404);
    expect((await adm().get('/admin/foods/abc')).status).toBe(400);
  });
});

describe('POST /admin/foods/:id/approve', () => {
  it('closes the review without touching any value', async () => {
    const food = await insertPending();
    const res = await adm().post(`/admin/foods/${food.id}/approve`, {});
    expect(res.status).toBe(200);
    expect(res.body.food).toMatchObject({
      needs_review: false,
      reviewed_by: admin.id,
      source: 'ai',
      kcal_per_100: 120,
      confidence: 'medium',
    });
    expect(res.body.food.reviewed_at).toBeTruthy();
  });
});

describe('PATCH /admin/foods/:id', () => {
  it('correcting the calories needs a source and records it as an admin value', async () => {
    const food = await insertPending();
    const missing = await adm().patch(`/admin/foods/${food.id}`, { kcal_per_100: 125 });
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('SOURCE_REQUIRED');
    expect(Number((await one(food.id)).kcal_per_100)).toBe(120);

    const res = await adm().patch(`/admin/foods/${food.id}`, {
      kcal_per_100: 125.04,
      source_ref: 'Rótulo do fabricante',
      confidence: 'high',
    });
    expect(res.status).toBe(200);
    expect(res.body.food).toMatchObject({
      kcal_per_100: 125,
      source: 'admin',
      confidence: 'high',
      needs_review: false,
      reviewed_by: admin.id,
    });
    expect(res.body.food.source_ref).toContain('Rótulo do fabricante');
    expect(res.body.food.source_ref).toContain('120 kcal');
  });

  it('does not rewrite the history of meals already logged', async () => {
    const food = await insertPending();
    await db('meal_entries').insert({
      user_id: admin.id,
      food_id: food.id,
      food_name: food.name,
      base_unit: 'g',
      kcal_per_100: 120,
      quantity: 100,
      kcal_total: 120,
      meal_type: 'almoco',
      consumed_on: '2026-12-01',
      raw_text: 'quinoa',
    });
    await adm().patch(`/admin/foods/${food.id}`, {
      name: 'Quinoa em grãos',
      kcal_per_100: 200,
      source_ref: 'TACO',
    });
    const entry = await db('meal_entries').first();
    expect(entry).toMatchObject({ food_name: 'Quinoa cozida', quantity: '100.0' });
    expect(Number(entry.kcal_per_100)).toBe(120);
    expect(Number(entry.kcal_total)).toBe(120);
  });

  it('rejects calories out of range and empty bodies', async () => {
    const food = await insertPending();
    const path = `/admin/foods/${food.id}`;
    expect((await adm().patch(path, { kcal_per_100: 901, source_ref: 'x1x' })).status).toBe(400);
    expect((await adm().patch(path, { kcal_per_100: -1, source_ref: 'x1x' })).status).toBe(400);
    expect((await adm().patch(path, {})).status).toBe(400);
    expect((await adm().patch(path, { serving_label: 'colher' })).status).toBe(400);
    expect((await adm().patch(path, { serving_label: 'colher', serving_size: null })).status).toBe(
      400,
    );
  });

  it('sets and clears the household serving', async () => {
    const food = await insertPending();
    const path = `/admin/foods/${food.id}`;
    const set = await adm().patch(path, { serving_label: 'colher de sopa', serving_size: 20 });
    expect(set.body.food).toMatchObject({ serving_label: 'colher de sopa', serving_size: 20 });
    const clear = await adm().patch(path, { serving_label: null, serving_size: null });
    expect(clear.body.food).toMatchObject({ serving_label: null, serving_size: null });
  });

  it('renames a standalone food together with its base, and the new name is searchable', async () => {
    const food = await insertPending();
    const res = await adm().patch(`/admin/foods/${food.id}`, { name: 'quinoa em grãos' });
    expect(res.status).toBe(200);
    expect(res.body.food).toMatchObject({ name: 'Quinoa em grãos', base_name: 'Quinoa em grãos' });
    expect((await one(food.id)).name_normalized).toBe('quinoa em graos');

    const search = await as(userToken).get('/foods/search?q=quinoa%20em%20graos');
    expect(search.body.foods.map((f) => f.id)).toContain(food.id);
  });

  it('refuses a name that already belongs to another food (409)', async () => {
    const food = await insertPending();
    const res = await adm().patch(`/admin/foods/${food.id}`, { name: 'Arroz, integral, cozido' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('FOOD_EXISTS');
    expect((await one(food.id)).name).toBe('Quinoa cozida');
  });

  it('never lets a combination in through a rename (rule 12)', async () => {
    const food = await insertPending();
    const res = await adm().patch(`/admin/foods/${food.id}`, { name: 'Arroz com frango' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('LOOKS_LIKE_A_MEAL');
    expect((await one(food.id)).name).toBe('Quinoa cozida');
  });

  it('rejects a name that is not a food name', async () => {
    const food = await insertPending();
    const res = await adm().patch(`/admin/foods/${food.id}`, { name: 'http://spam.example' });
    expect(res.status).toBe(400);
  });

  it('refuses a preparation the base already has (409) and keeps the row', async () => {
    const [base] = await db('foods')
      .where({ base_name: 'Frango, peito, sem pele' })
      .whereNotNull('preparation')
      .limit(2);
    const other = await db('foods')
      .where({ base_name: base.base_name })
      .whereNot({ preparation: base.preparation })
      .whereNotNull('preparation')
      .first();
    const res = await adm().patch(`/admin/foods/${other.id}`, { preparation: base.preparation });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PREPARATION_EXISTS');
    expect((await one(other.id)).preparation).toBe(other.preparation);
  });

  it('returns 404 for an unknown food', async () => {
    const res = await adm().patch('/admin/foods/5b0c7d3e-1c1c-4c1c-8c1c-1c1c1c1c1c1c', {
      is_common: true,
    });
    expect(res.status).toBe(404);
  });
});

describe('POST /admin/foods/:id/make-default', () => {
  it('moves the default of the base and keeps exactly one', async () => {
    const rows = await db('foods').where({ base_name: 'Frango, peito, sem pele' }).orderBy('name');
    const target = rows.find((r) => !r.is_default);
    const res = await adm().post(`/admin/foods/${target.id}/make-default`, {});
    expect(res.status).toBe(200);
    expect(res.body.food.is_default).toBe(true);
    const defaults = await db('foods').where({ base_name: target.base_name, is_default: true });
    expect(defaults.map((d) => d.id)).toEqual([target.id]);
  });
});

describe('DELETE /admin/foods/:id', () => {
  it('deletes the food, keeps logged meals (snapshot) and drops its aliases', async () => {
    const food = await insertPending();
    await db('food_aliases').insert({
      food_id: food.id,
      alias: 'Kinwa',
      alias_normalized: 'kinwa',
    });
    await db('meal_entries').insert({
      user_id: admin.id,
      food_id: food.id,
      food_name: food.name,
      base_unit: 'g',
      kcal_per_100: 120,
      quantity: 100,
      kcal_total: 120,
      meal_type: 'almoco',
      consumed_on: '2026-12-01',
      raw_text: 'quinoa',
    });
    const res = await adm().del(`/admin/foods/${food.id}`);
    expect(res.status).toBe(204);
    expect(await one(food.id)).toBeUndefined();
    expect(await db('food_aliases').where({ food_id: food.id })).toHaveLength(0);
    const entry = await db('meal_entries').first();
    expect(entry.food_id).toBeNull();
    expect(entry.food_name).toBe('Quinoa cozida');
    expect((await adm().del(`/admin/foods/${food.id}`)).status).toBe(404);
  });

  it('deleting a default promotes another preparation of the same base', async () => {
    const def = await db('foods')
      .where({ base_name: 'Frango, peito, sem pele', is_default: true })
      .first();
    const res = await adm().del(`/admin/foods/${def.id}`);
    expect(res.status).toBe(204);
    const defaults = await db('foods').where({ base_name: def.base_name, is_default: true });
    expect(defaults).toHaveLength(1);
  });
});

describe('aliases', () => {
  it('adds an alias that the search then finds, and removes it', async () => {
    const food = await insertPending();
    const add = await adm().post(`/admin/foods/${food.id}/aliases`, { alias: 'Kinwa' });
    expect(add.status).toBe(201);
    expect(add.body.alias).toMatchObject({ alias: 'Kinwa' });

    const found = await as(userToken).get('/foods/search?q=kinwa');
    expect(found.body.foods.map((f) => f.id)).toContain(food.id);

    const del = await adm().del(`/admin/foods/${food.id}/aliases/${add.body.alias.id}`);
    expect(del.status).toBe(204);
    const gone = await as(userToken).get('/foods/search?q=kinwa');
    expect(gone.body.foods.map((f) => f.id)).not.toContain(food.id);
    expect((await adm().del(`/admin/foods/${food.id}/aliases/${add.body.alias.id}`)).status).toBe(
      404,
    );
  });

  it('refuses an alias that is another food or alias (409) and a combination (422)', async () => {
    const food = await insertPending();
    const path = `/admin/foods/${food.id}/aliases`;
    const taken = await adm().post(path, { alias: 'Arroz, integral, cozido' });
    expect(taken.status).toBe(409);
    await adm().post(path, { alias: 'Kinwa' });
    expect((await adm().post(path, { alias: 'kinwa' })).status).toBe(409);
    const meal = await adm().post(path, { alias: 'arroz com frango' });
    expect(meal.status).toBe(422);
    expect((await adm().post(path, { alias: 'x' })).status).toBe(400);
  });

  it("cannot remove an alias through another food's route", async () => {
    const a = await insertPending({ name: 'Quinoa cozida' });
    const b = await insertPending({ name: 'Chia' });
    const add = await adm().post(`/admin/foods/${a.id}/aliases`, { alias: 'Kinwa' });
    const res = await adm().del(`/admin/foods/${b.id}/aliases/${add.body.alias.id}`);
    expect(res.status).toBe(404);
    expect(await db('food_aliases').where({ food_id: a.id })).toHaveLength(1);
  });
});
