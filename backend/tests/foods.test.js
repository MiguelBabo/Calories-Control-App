import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedFoods } from '../seeds/lib/buildFoodRows.js';
import { buildTestApp, db, insertUser, loginAs, resetDatabase } from './helpers/testApp.js';

const app = buildTestApp();
let token;

beforeAll(async () => {
  await resetDatabase();
  await seedFoods(db);
  token = await loginAs(app, await insertUser());
});

afterAll(async () => {
  await resetDatabase();
  await db.destroy();
});

const search = (q, extra = '') =>
  request(app)
    .get(`/foods/search?q=${encodeURIComponent(q)}${extra}`)
    .set('Authorization', `Bearer ${token}`);

const topName = async (q) => (await search(q)).body.foods[0]?.name;

describe('GET /foods/search', () => {
  it('requires authentication', async () => {
    const res = await request(app).get('/foods/search?q=arroz');
    expect(res.status).toBe(401);
  });

  it('puts the most common food first for a generic word', async () => {
    expect(await topName('arroz')).toBe('Arroz branco cozido');
    expect(await topName('feijão')).toBe('Feijão carioca cozido');
    expect(await topName('pão')).toBe('Pão francês');
    expect(await topName('ovo')).toBe('Ovo de galinha cozido');
    expect(await topName('leite')).toBe('Leite integral');
  });

  it('returns the variations too, not just the top hit', async () => {
    const res = await search('arroz');
    const names = res.body.foods.map((f) => f.name);
    expect(names).toEqual(expect.arrayContaining(['Arroz branco cozido', 'Arroz integral cozido']));
  });

  it('ignores accents, case and punctuation', async () => {
    const a = await search('FEIJÃO!!');
    const b = await search('feijao');
    expect(a.body.foods.map((f) => f.id)).toEqual(b.body.foods.map((f) => f.id));
  });

  it('understands English and alternative names through aliases', async () => {
    expect(await topName('rice')).toBe('Arroz branco cozido');
    expect(await topName('hot dog')).toBe('Hot-dog completo (pão, salsicha e molho)');
    expect(await topName('cachorro quente')).toBe('Hot-dog completo (pão, salsicha e molho)');
    expect(await topName('aipim')).toBe('Mandioca cozida');
    expect(await topName('strogonoff')).toBe('Estrogonofe de carne');
  });

  it('matches multi-word queries in any order', async () => {
    expect(await topName('frango grelhado')).toBe('Peito de frango grelhado (sem pele)');
    const names = (await search('cozido arroz')).body.foods.map((f) => f.name);
    expect(names).toContain('Arroz branco cozido');
  });

  it('tolerates typos', async () => {
    expect(await topName('fejao')).toBe('Feijão carioca cozido');
    expect(await topName('pizzza')).toMatch(/^Pizza/);
  });

  it('finds beef cuts by their common name', async () => {
    expect(await topName('picanha')).toMatch(/^Picanha grelhada/);
    expect(await topName('fraldinha')).toBe('Fraldinha cozida (com gordura)');
  });

  it('finds the rest of the TACO table too (not only the curated foods)', async () => {
    expect(await topName('jurubeba')).toBe('Jurubeba, crua');
    expect(await topName('acerola')).toBe('Acerola, crua');
    expect(await topName('tucupi')).toBe('Tucupi, com pimenta-de-cheiro');
    const res = await search('maminha');
    expect(res.body.foods[0].name).toBe('Maminha grelhada');
  });

  it('ranks the common curated foods above rare TACO items of the same relevance', async () => {
    const names = (await search('arroz', '&limit=25')).body.foods;
    const firstRare = names.findIndex((f) => !f.is_common);
    const lastCommon = names.map((f) => f.is_common).lastIndexOf(true);
    expect(names[0].is_common).toBe(true);
    if (firstRare !== -1) expect(lastCommon).toBeLessThan(firstRare);
  });

  it('ignores connecting words like "de" and "da"', async () => {
    expect(await topName('peito de frango grelhado')).toBe('Peito de frango grelhado (sem pele)');
    const names = (await search('suco de laranja')).body.foods.map((f) => f.name);
    expect(names).toContain('Suco de laranja pêra');
  });

  it('exposes is_common and flags rows that need review', async () => {
    const jurubeba = (await search('jurubeba')).body.foods[0];
    expect(jurubeba).toMatchObject({ is_common: false, needs_review: true, confidence: 'medium' });
    expect(jurubeba.serving_label).toBeNull();
    expect(jurubeba.serving_size).toBeNull();
  });

  it('returns an empty list when nothing matches (phase 3 will ask Gemini here)', async () => {
    const res = await search('xyzabcqwe');
    expect(res.status).toBe(200);
    expect(res.body.foods).toEqual([]);
  });

  it('returns numbers and source info, never internal columns', async () => {
    const res = await search('arroz branco');
    const food = res.body.foods[0];
    expect(food).toMatchObject({
      name: 'Arroz branco cozido',
      kcal_per_100: 128,
      base_unit: 'g',
      serving_label: 'escumadeira',
      serving_size: 100,
      source: 'taco',
      needs_review: false,
      food_type: 'simple',
    });
    expect(food.source_ref).toContain('TACO');
    expect(food).not.toHaveProperty('name_normalized');
    expect(food).not.toHaveProperty('reviewed_by');
  });

  it('exposes the source of estimated values so the UI can label them', async () => {
    const food = (await search('pizza')).body.foods[0];
    expect(food).toMatchObject({
      source: 'estimate',
      confidence: 'medium',
      needs_review: false,
      food_type: 'composite',
    });
    expect(food.source_ref).toContain('fora da TACO');
  });

  it('respects the limit', async () => {
    const res = await search('carne', '&limit=3');
    expect(res.body.foods.length).toBeLessThanOrEqual(3);
  });

  it('validates the query string', async () => {
    expect((await search('a')).status).toBe(400);
    expect((await search('arroz', '&limit=100')).status).toBe(400);
    expect(
      (await request(app).get('/foods/search').set('Authorization', `Bearer ${token}`)).status,
    ).toBe(400);
  });

  it('rejects punctuation-only queries and treats % and _ as plain separators', async () => {
    const punctuation = await search('%%');
    expect(punctuation.status).toBe(400);
    expect(punctuation.body.error.code).toBe('INVALID_QUERY');

    // Not SQL wildcards: they are stripped by normalization, so results equal the spaced query.
    const underscored = await search('feijao_carioca');
    const spaced = await search('feijao carioca');
    expect(underscored.body.foods.map((f) => f.id)).toEqual(spaced.body.foods.map((f) => f.id));
    expect(underscored.body.foods[0].name).toBe('Feijão carioca cozido');
  });

  it('is safe against SQL injection attempts', async () => {
    const res = await search("'; drop table foods; --");
    expect(res.status).toBe(200);
    const [{ count }] = await db('foods').count('* as count');
    expect(Number(count)).toBe(614);
  });
});

describe('GET /foods/:id', () => {
  it('returns the food with its aliases', async () => {
    const found = (await search('feijão')).body.foods[0];
    const res = await request(app)
      .get(`/foods/${found.id}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.food.name).toBe('Feijão carioca cozido');
    expect(res.body.food.aliases).toEqual(expect.arrayContaining(['beans', 'feijao']));
  });

  it('returns 404 for an unknown id and 400 for an invalid one', async () => {
    const unknown = await request(app)
      .get('/foods/00000000-0000-4000-8000-000000000000')
      .set('Authorization', `Bearer ${token}`);
    const invalid = await request(app)
      .get('/foods/not-a-uuid')
      .set('Authorization', `Bearer ${token}`);

    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('FOOD_NOT_FOUND');
    expect(invalid.status).toBe(400);
  });
});
