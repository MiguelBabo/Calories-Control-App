import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { seedFoods } from '../seeds/lib/buildFoodRows.js';
import { createFoodRepository } from '../src/repositories/foodRepository.js';
import { createAiFoodService } from '../src/services/aiFoodService.js';
import { createFoodDictionary } from '../src/services/foodDictionary.js';
import { aiAnswer, aiCombination, aiPrimary, createFakeGemini } from './helpers/fakeGemini.js';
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

function setup(impl) {
  const gemini = createFakeGemini(impl);
  const app = buildTestApp({ gemini });
  const lookup = (query, extra = {}) =>
    request(app)
      .post('/foods/lookup')
      .set('Authorization', `Bearer ${token}`)
      .send({ query, ...extra });
  return { app, gemini, lookup };
}

// The AI service on its own (what the meal parser uses), without going through the HTTP route.
function aiService(impl) {
  const gemini = createFakeGemini(impl);
  const foodRepository = createFoodRepository(db);
  const service = createAiFoodService({
    gemini,
    foodRepository,
    foodDictionary: createFoodDictionary({ foodRepository }),
  });
  return { gemini, service };
}

const count = async (table, where = {}) =>
  Number((await db(table).where(where).count('* as n'))[0].n);

describe('combinations are never stored (only isolated foods and inseparable preparations)', () => {
  it('refuses a phrase that is several known foods WITHOUT calling the AI', async () => {
    const { gemini, lookup } = setup(async () => aiAnswer());
    const before = await count('foods');

    const res = await lookup('arroz com frango');

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('LOOKS_LIKE_A_MEAL');
    expect(res.body.error.details.items).toEqual(['arroz', 'frango']);
    expect(res.body.error.details.use).toBe('POST /meals/parse');
    expect(gemini.calls).toEqual([]);
    expect(await count('foods')).toBe(before);
  });

  it.each(['arroz, frango', 'arroz. frango', 'arroz e frango', 'arroz + frango', 'arroz/frango'])(
    'the same refusal for "%s"',
    async (text) => {
      const { gemini, lookup } = setup(async () => aiAnswer());
      const res = await lookup(text);
      expect(res.body.error.code).toBe('LOOKS_LIKE_A_MEAL');
      expect(gemini.calls).toEqual([]);
    },
  );

  it('still looks up a known food whose name contains "com"', async () => {
    const { lookup } = setup(async () => aiAnswer());
    const res = await lookup('manteiga com sal');
    expect(res.status).toBe(200);
    expect(res.body.source).toBe('db');
  });

  it('a phrase where NOTHING is known goes to the AI as a whole; if it says "combination": 422', async () => {
    const { gemini, lookup } = setup(async () =>
      aiCombination(['Pão', 'Queijo coalho', 'Goiabada']),
    );
    const before = await count('foods');

    const res = await lookup('romeu e julieta');

    expect(gemini.calls).toEqual(['romeu e julieta']); // asked about the WHOLE phrase
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('LOOKS_LIKE_A_MEAL');
    expect(res.body.error.details.items).toEqual(['Pão', 'Queijo coalho', 'Goiabada']);
    expect(await count('foods')).toBe(before);
  });

  it('...and if it says "inseparable", that dish IS stored (it is one prepared food)', async () => {
    const { lookup } = setup(async () =>
      aiAnswer({ canonical_name: 'Romeu e Julieta', base_name: 'Romeu e Julieta' }),
    );
    const res = await lookup('romeu e julieta');
    expect(res.status).toBe(200);
    expect(res.body.foods[0]).toMatchObject({ name: 'Romeu e Julieta', food_type: 'composite' });
  });

  it('BACKSTOP: the model calls it a food but its name is just known foods typed together', async () => {
    const { lookup } = setup(async () =>
      aiPrimary({
        name: 'Arroz com frango',
        base: 'Arroz com frango',
        group: 'pratos_preparados',
      }),
    );
    const before = await count('foods');

    const res = await lookup('prato tipico de domingo');

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('LOOKS_LIKE_A_MEAL');
    expect(await count('foods')).toBe(before);
  });

  it('does not flag an inseparable dish whose name has parentheses listing its parts', async () => {
    const { lookup } = setup(async () =>
      aiAnswer({
        canonical_name: 'Prato feito (arroz, feijão e bife)',
        base_name: 'Prato feito',
      }),
    );
    const res = await lookup('prato feito completo');
    expect(res.status).toBe(200);
    expect(res.body.foods[0].food_type).toBe('composite');
  });

  it('rejects a combination answer with too few or too many components', async () => {
    const tooMany = Array.from({ length: 7 }, (_, i) => `item ${i}`);
    for (const components of [['só um'], [], tooMany]) {
      const { lookup } = setup(async () => aiCombination(components));
      const res = await lookup('qualquer coisa estranha');
      expect(res.status).toBe(502);
      expect(res.body.error.code).toBe('AI_BAD_RESPONSE');
    }
  });
});

describe('base food + preparation on AI rows', () => {
  it('stores an inseparable preparation as composite, with its own base', async () => {
    const { lookup } = setup(async () => aiAnswer({ kind: 'inseparable' }));
    const res = await lookup('bolo de cenoura');
    expect(res.body.foods[0]).toMatchObject({
      food_type: 'composite',
      base_name: 'Bolo de cenoura',
      preparation: null,
      is_default: true, // the only row of a brand-new base becomes its default
      source: 'ai',
    });
  });

  it('stores a primary food as simple, with its normalized preparation', async () => {
    const { lookup } = setup(async () =>
      aiPrimary({
        name: 'Quinoa cozida',
        base: 'Quinoa',
        preparation: 'cozida', // gendered form -> canonical "cozido"
        kcal: 120,
        group: 'cereais_massas',
      }),
    );
    const res = await lookup('quinoa');
    expect(res.body.source).toBe('ai'); // quinoa is not in TACO
    expect(res.body.foods[0]).toMatchObject({
      name: 'Quinoa cozida',
      food_type: 'simple',
      base_name: 'Quinoa',
      preparation: 'cozido',
      is_default: true,
    });
  });

  it('ignores a preparation word that is not in the known list', async () => {
    const { lookup } = setup(async () =>
      aiPrimary({
        name: 'Amaranto',
        base: 'Amaranto',
        preparation: 'defumado',
        group: 'cereais_massas',
        kcal: 371,
      }),
    );
    const res = await lookup('amaranto');
    expect(res.body.source).toBe('ai');
    expect(res.body.foods[0].preparation).toBeNull();
  });

  it('reuses the spelling of an existing base instead of creating a near-duplicate', async () => {
    const { service } = aiService(async () =>
      aiPrimary({
        name: 'Peito de frango empanado e frito',
        base: 'frango, PEITO, sem pele',
        preparation: 'frito',
        kcal: 250,
      }),
    );

    const { food } = await service.resolve('peitinho empanado crocante', userId);

    expect(food.base_name).toBe('Frango, peito, sem pele'); // the TACO spelling, not the model's
    expect(food.preparation).toBe('frito');
    expect(food.is_default).toBe(false); // the base already has a default (grelhado)
    expect(await count('foods', { base_name: 'Frango, peito, sem pele' })).toBe(4); // cru cozido grelhado + frito
  });

  it('does not create a second row for a base + preparation that already exists', async () => {
    const { service } = aiService(async () =>
      aiPrimary({
        name: 'Frango cozido de panela',
        base: 'Frango, peito, sem pele',
        preparation: 'cozido',
      }),
    );
    const before = await count('foods');

    const { food } = await service.resolve('frango de panela caseiro', userId);

    expect(await count('foods')).toBe(before);
    expect(food).toMatchObject({
      base_name: 'Frango, peito, sem pele',
      preparation: 'cozido',
      source: 'taco',
    });
  });

  it('tells the model which existing bases look similar, so it can reuse them', async () => {
    const { gemini, service } = aiService(async () =>
      aiPrimary({ name: 'Frango xadrez', base: 'Frango xadrez', group: 'pratos_preparados' }),
    );
    await service.resolve('frango xyz', userId);

    expect(gemini.contexts[0].nearbyBases.length).toBeGreaterThan(0);
    expect(gemini.contexts[0].nearbyBases.join(' ')).toMatch(/frango/i);
  });

  it('generating a MISSING preparation of an existing base forces that base and preparation', async () => {
    const { gemini, service } = aiService(async () =>
      aiPrimary({
        name: 'Peito de frango frito',
        base: 'outro nome qualquer',
        preparation: 'cozido',
        kcal: 250,
      }),
    );

    const result = await service.resolve('frango', userId, {
      preparation: 'frito',
      baseName: 'Frango, peito, sem pele',
    });

    expect(gemini.contexts[0]).toMatchObject({
      preparation: 'frito',
      baseName: 'Frango, peito, sem pele',
    });
    expect(result.food).toMatchObject({
      base_name: 'Frango, peito, sem pele', // forced, whatever the model said
      preparation: 'frito', // forced
      source: 'ai',
      needs_review: true,
      is_default: false,
    });
  });
});
