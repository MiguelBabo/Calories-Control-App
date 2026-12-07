import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { seedFoods } from '../seeds/lib/buildFoodRows.js';
import { GeminiError } from '../src/services/gemini/geminiError.js';
import { aiAnswer, aiCombination, aiPrimary, createFakeGemini } from './helpers/fakeGemini.js';
import { buildTestApp, db, insertUser, loginAs, resetDatabase } from './helpers/testApp.js';

let token;

beforeEach(async () => {
  await resetDatabase();
  await seedFoods(db);
  token = await loginAs(buildTestApp(), await insertUser({ email: 'ana@example.com' }));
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

// Answers by food name; anything else is "not a food".
const smartAi = (name) => {
  const n = name.toLowerCase();
  if (n.includes('quinoa')) return quinoa();
  if (n.includes('romeu')) return aiCombination(['Pão', 'Queijo coalho', 'Goiabada']);
  if (n.includes('queijo coalho')) {
    return aiPrimary({
      name: 'Queijo coalho',
      base: 'Queijo coalho',
      group: 'laticinios',
      kcal: 300,
    });
  }
  if (n.includes('goiabada')) {
    return aiPrimary({ name: 'Goiabada', base: 'Goiabada', group: 'acucares_doces', kcal: 280 });
  }
  if (n.includes('cadeira')) return aiAnswer({ is_food: false });
  if (n.includes('frango') || n.includes('banana')) {
    return aiPrimary({
      name: `${name} frito`,
      base: 'qualquer coisa',
      preparation: 'frito',
      group: 'aves',
      kcal: 250,
    });
  }
  return aiAnswer({ is_food: false });
};

function setup(impl = async (name) => smartAi(name), options = {}) {
  const gemini = impl === null ? null : createFakeGemini(impl);
  const app = buildTestApp({ gemini, ...options });
  const parse = (text, auth = token) =>
    request(app).post('/meals/parse').set('Authorization', `Bearer ${auth}`).send({ text });
  return { app, gemini, parse };
}

const count = async (table, where = {}) =>
  Number((await db(table).where(where).count('* as n'))[0].n);
const names = (res) => res.body.items.map((i) => i.food?.name);

describe('the same meal typed in many ways', () => {
  it('splits "arroz com frango" into two isolated foods and sums their calories', async () => {
    const { gemini, parse } = setup();
    const foodsBefore = await count('foods');

    const res = await parse('arroz com frango');

    expect(res.status).toBe(200);
    expect(names(res)).toEqual(['Arroz branco cozido', 'Peito de frango grelhado (sem pele)']);
    expect(res.body.items.map((i) => i.status)).toEqual(['matched', 'matched']);
    // 1 escumadeira (100 g) x 128 kcal + 1 filé (120 g) x 159 kcal
    expect(res.body.items.map((i) => i.kcal)).toEqual([128, 190.8]);
    expect(res.body.totals).toEqual({
      kcal: 318.8,
      items_counted: 2,
      items_total: 2,
      complete: true,
    });
    expect(gemini.calls).toEqual([]); // nothing needed the AI
    expect(await count('foods')).toBe(foodsBefore); // and the "combination" was not stored
  });

  it.each([
    'arroz, frango',
    'arroz. frango',
    'arroz.frango',
    'arroz e frango',
    'arroz + frango',
    'arroz/frango',
    'arroz; frango',
    'arroz\nfrango',
    'Arroz,Frango',
    'ARROZ COM FRANGO',
    'arroz c/ frango',
  ])('"%s" gives exactly the same result', async (text) => {
    const { parse } = setup();
    const res = await parse(text);
    expect(names(res)).toEqual(['Arroz branco cozido', 'Peito de frango grelhado (sem pele)']);
    expect(res.body.totals.kcal).toBe(318.8);
  });

  it('handles longer lists and keeps names with "com" in one piece', async () => {
    const { parse } = setup();
    const res = await parse('arroz, feijão e bife com batata, manteiga com sal');
    expect(names(res)).toEqual([
      'Arroz branco cozido',
      'Feijão carioca cozido',
      'Contra-filé grelhado (sem gordura)',
      'Batata inglesa cozida',
      'Manteiga com sal',
    ]);
  });

  it('understands plurals and accents', async () => {
    const { parse } = setup();
    expect(names(await parse('feijões'))).toEqual(['Feijão carioca cozido']);
    expect(names(await parse('2 ovos'))).toEqual(['Ovo de galinha cozido']);
    expect(names(await parse('pães'))).toEqual(['Pão francês']);
  });
});

describe('quantities', () => {
  it('uses grams as typed', async () => {
    const { parse } = setup();
    const res = await parse('200g de arroz e 150g de frango');
    expect(res.body.items.map((i) => i.quantity.value)).toEqual([200, 150]);
    expect(res.body.items.map((i) => i.quantity.source)).toEqual(['metric', 'metric']);
    expect(res.body.items.map((i) => i.kcal)).toEqual([256, 238.5]);
    expect(res.body.totals.kcal).toBe(494.5);
  });

  it('understands decimals, kilos and fractions', async () => {
    const { parse } = setup();
    expect((await parse('0,5 kg de arroz')).body.items[0].quantity.value).toBe(500);
    expect((await parse('meia banana')).body.items[0].quantity.value).toBe(35);
    expect((await parse('1/2 banana')).body.items[0].quantity.value).toBe(35);
    expect((await parse('1 e meia banana')).body.items[0].quantity.value).toBe(105);
  });

  it('counts servings: "2 ovos e 1 banana"', async () => {
    const { parse } = setup();
    const res = await parse('2 ovos e 1 banana');
    expect(res.body.items.map((i) => i.quantity.value)).toEqual([100, 70]);
    expect(res.body.items.map((i) => i.kcal)).toEqual([146, 68.6]);
    expect(res.body.totals.kcal).toBe(214.6);
  });

  it('uses the food serving for a matching household unit', async () => {
    const { parse } = setup();
    const pizza = (await parse('2 fatias de pizza')).body.items[0];
    expect(pizza.quantity).toMatchObject({ value: 220, source: 'servings', approximate: false });
    expect(pizza.kcal).toBe(594);

    const leite = (await parse('um copo de leite')).body.items[0];
    expect(leite.quantity).toMatchObject({ value: 200, unit: 'ml' });
    expect(leite.kcal).toBe(122);
  });

  it('flags approximate conversions instead of hiding them', async () => {
    const { parse } = setup();
    const item = (await parse('3 colheres de sopa de arroz')).body.items[0];
    expect(item.quantity).toMatchObject({
      value: 45,
      source: 'generic_measure',
      approximate: true,
    });
    expect(item.warnings).toContain('quantity_approximate');
  });

  it('defaults to ONE typical serving and says so', async () => {
    const { parse } = setup();
    const item = (await parse('arroz')).body.items[0];
    expect(item.quantity).toMatchObject({ value: 100, source: 'default_serving', defaulted: true });
    expect(item.warnings).toContain('quantity_defaulted');
  });

  it('asks for the quantity when the food has no typical serving, instead of guessing', async () => {
    const { parse } = setup();
    const res = await parse('jurubeba');
    const item = res.body.items[0];
    expect(item.status).toBe('matched');
    expect(item.quantity).toMatchObject({ needs_quantity: true, value: null });
    expect(item.kcal).toBeNull();
    expect(item.warnings).toContain('needs_quantity');
    expect(res.body.totals).toMatchObject({ items_counted: 0, complete: false });

    const withGrams = (await parse('100g de jurubeba')).body.items[0];
    expect(withGrams.kcal).toBe(126);
  });

  it('keeps the quantity the user typed visible', async () => {
    const { parse } = setup();
    const item = (await parse('2 fatias de pizza')).body.items[0];
    expect(item.quantity.requested).toEqual({ amount: 2, unit: 'fatia' });
  });
});

describe('base food + preparation', () => {
  it('picks the default preparation of a bare food and lists the others', async () => {
    const { parse } = setup();
    const item = (await parse('arroz')).body.items[0];
    expect(item).toMatchObject({ status: 'matched', certainty: 'exact' });
    expect(item.food).toMatchObject({ preparation: 'cozido', is_default: true });
    expect(item.preparations.map((p) => p.preparation).sort()).toEqual(['cozido', 'cru']);
  });

  it('picks the requested preparation when the base has it', async () => {
    const { parse } = setup();
    const item = (await parse('arroz cru')).body.items[0];
    expect(item).toMatchObject({ status: 'matched', certainty: 'preparation' });
    expect(item.food.preparation).toBe('cru');
  });

  it('resolves a base food typed partially to its default preparation', async () => {
    const { parse } = setup();
    // "arroz tipo 2" is a TACO base with no curated alias: cozido and cru exist, cozido is the default
    const item = (await parse('arroz tipo 2')).body.items[0];
    expect(item).toMatchObject({ status: 'matched', certainty: 'default' });
    expect(item.food).toMatchObject({ name: 'Arroz, tipo 2, cozido', preparation: 'cozido' });
    expect(item.preparations.map((p) => p.preparation).sort()).toEqual(['cozido', 'cru']);
  });

  it('an exact alias wins over the base default', async () => {
    const { parse } = setup();
    const item = (await parse('arroz integral')).body.items[0];
    expect(item).toMatchObject({ status: 'matched', certainty: 'exact' });
    expect(item.food.name).toBe('Arroz integral cozido');
  });

  it('GENERATES a missing preparation for the existing base, not a new dish', async () => {
    const { gemini, parse } = setup();
    const before = await count('foods', { base_name: 'Frango, peito, sem pele' });

    const res = await parse('frango frito');

    const item = res.body.items[0];
    expect(item.status).toBe('created');
    expect(gemini.contexts[0]).toMatchObject({
      preparation: 'frito',
      baseName: 'Frango, peito, sem pele',
    });
    expect(item.food).toMatchObject({
      base_name: 'Frango, peito, sem pele',
      preparation: 'frito',
      source: 'ai',
      needs_review: true,
      is_default: false,
    });
    expect(item.warnings).toContain('unverified_ai_value');
    expect(await count('foods', { base_name: 'Frango, peito, sem pele' })).toBe(before + 1);

    // next time it is a normal database hit
    const again = await parse('frango frito');
    expect(again.body.items[0].status).toBe('matched');
    expect(gemini.calls).toHaveLength(1);
  });

  it('when the AI is down, a missing preparation shows a stand-in to confirm', async () => {
    const down = new GeminiError('UNAVAILABLE', 'x', { retryAfterSeconds: 30, estimated: true });
    const { parse } = setup(async () => {
      throw down;
    });
    const item = (await parse('frango frito')).body.items[0];

    expect(item.status).toBe('ai_unavailable');
    expect(item.food.preparation).toBe('grelhado'); // the base default, as a stand-in
    expect(item.needs_confirmation).toBe(true);
    expect(item.kcal).toBeNull(); // never silently counted as if it were fried
    expect(item.warnings).toContain('stand_in_preparation');
    expect(item.preparations.length).toBeGreaterThan(1);
  });
});

describe('foods the database does not have (AI, isolated foods only)', () => {
  it('creates an unknown primary food and uses it in the meal', async () => {
    const { gemini, parse } = setup();
    const res = await parse('arroz com quinoa');

    expect(res.body.items.map((i) => i.status)).toEqual(['matched', 'created']);
    expect(gemini.calls).toEqual(['quinoa']); // the AI saw ONLY the unknown piece
    expect(res.body.items[1].food).toMatchObject({
      name: 'Quinoa cozida',
      base_name: 'Quinoa',
      preparation: 'cozido',
      source: 'ai',
      needs_review: true,
    });
    expect(res.body.items[1].kcal).toBe(120);
  });

  it('expands a combination returned by the AI into its parts and stores NOT the dish', async () => {
    const { gemini, parse } = setup();
    const res = await parse('romeu e julieta com arroz');

    expect(gemini.calls[0]).toBe('romeu e julieta');
    expect(res.body.items.map((i) => i.status)).toEqual([
      'matched',
      'created',
      'created',
      'matched',
    ]);
    expect(res.body.items.map((i) => i.food?.name)).toEqual([
      'Pão francês',
      'Queijo coalho',
      // "goiabada" is "goiaba" + "da": a different food, NOT a typo of the fruit
      'Goiabada',
      'Arroz branco cozido',
    ]);
    expect(res.body.items.slice(0, 3).every((i) => i.warnings.includes('from_combination'))).toBe(
      true,
    );
    expect(await count('foods', { name_normalized: 'romeu e julieta' })).toBe(0);
  });

  it('tells the user when a combination swallowed a quantity they typed', async () => {
    const { parse } = setup();
    const res = await parse('2 romeu e julieta');
    expect(res.body.items.every((i) => i.warnings.includes('quantity_not_distributed'))).toBe(true);
  });

  it('marks something that is not a food, without failing the whole meal', async () => {
    const { parse } = setup();
    const res = await parse('arroz e cadeira');
    expect(res.status).toBe(200);
    expect(res.body.items.map((i) => i.status)).toEqual(['matched', 'not_food']);
    expect(res.body.totals).toMatchObject({ kcal: 128, complete: false });
  });

  it('keeps the rest of the meal when the AI is unavailable, with the wait time', async () => {
    const down = new GeminiError('RATE_LIMITED', 'x', { retryAfterSeconds: 34 });
    const { parse } = setup(async () => {
      throw down;
    });
    const res = await parse('arroz e quinoa');

    expect(res.status).toBe(200);
    expect(res.body.items[0]).toMatchObject({ status: 'matched', kcal: 128 });
    expect(res.body.items[1]).toMatchObject({ status: 'ai_unavailable', kcal: null });
    expect(res.body.items[1].error).toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(res.body.items[1].error.details).toMatchObject({
      kind: 'rate_limited',
      retry_after_seconds: 34,
    });
    expect(res.body.totals).toEqual({
      kcal: 128,
      items_counted: 1,
      items_total: 2,
      complete: false,
    });
  });

  it('works without any AI configured: unknown items are reported, the rest is computed', async () => {
    const { parse } = setup(null);
    const res = await parse('arroz e quinoa');
    expect(res.body.items.map((i) => i.status)).toEqual(['matched', 'unknown']);
    expect(res.body.items[1].warnings).toContain('ai_not_configured');
    expect(res.body.totals.kcal).toBe(128);
  });

  it("respects each user's AI limit inside one meal", async () => {
    const { parse } = setup(
      async (name) =>
        aiPrimary({
          name: `Prato ${name}`,
          base: `Prato ${name}`,
          group: 'pratos_preparados',
          kcal: 100,
        }),
      {
        aiLookupsPerMinute: 2,
      },
    );
    const res = await parse('quinoa, amaranto, chia');
    expect(res.body.items.map((i) => i.status)).toEqual(['created', 'created', 'ai_unavailable']);
    expect(res.body.items[2].error.code).toBe('AI_RATE_LIMITED');
  });
});

describe('uncertain input needs the user', () => {
  it('flags a probable typo with candidates, without calling the AI', async () => {
    const { gemini, parse } = setup();
    const res = await parse('fejao');
    const item = res.body.items[0];

    expect(item).toMatchObject({ status: 'typo', needs_confirmation: true });
    expect(item.food.name).toBe('Feijão carioca cozido');
    expect(gemini.calls).toEqual([]);
    expect(res.body.totals.complete).toBe(false);
  });

  it.each([
    ['goiabada', 'Goiabada'], // goiaba + "da"
    ['bananada', 'Bananada'],
    ['laranjada', 'Laranjada'],
  ])('"%s" is a different food, not a typo of the fruit: it goes to the AI', async (word, name) => {
    const { gemini, parse } = setup(async () =>
      aiPrimary({ name, base: name, group: 'acucares_doces', kcal: 300 }),
    );
    const item = (await parse(word)).body.items[0];
    expect(item.status).toBe('created');
    expect(item.food.name).toBe(name);
    expect(gemini.calls).toHaveLength(1);
  });

  it('still treats one extra letter as a typo ("bananna", "pizzza")', async () => {
    const { gemini, parse } = setup();
    expect((await parse('bananna')).body.items[0]).toMatchObject({ status: 'typo' });
    expect((await parse('pizzza')).body.items[0]).toMatchObject({ status: 'typo' });
    expect(gemini.calls).toEqual([]);
  });

  it('flags an ambiguous word ("carne") and offers the alternatives', async () => {
    const { parse } = setup();
    const item = (await parse('carne')).body.items[0];

    expect(item).toMatchObject({ status: 'ambiguous', needs_confirmation: true });
    expect(item.alternatives.length).toBeGreaterThan(0);
    expect(
      new Set([item.food.base_name, ...item.alternatives.map((a) => a.base_name)]).size,
    ).toBeGreaterThan(1);
  });
});

describe('limits and validation', () => {
  it('requires authentication', async () => {
    const { app } = setup();
    expect((await request(app).post('/meals/parse').send({ text: 'arroz' })).status).toBe(401);
  });

  it('rejects empty and oversized input', async () => {
    const { parse } = setup();
    expect((await parse('a')).status).toBe(400);
    expect((await parse('x'.repeat(301))).status).toBe(400);
    const onlySeparators = await parse('e, com');
    expect(onlySeparators.status).toBe(400);
    expect(onlySeparators.body.error.code).toBe('EMPTY_MEAL');
  });

  it('refuses too many items at once', async () => {
    const { parse } = setup();
    const res = await parse(Array.from({ length: 13 }, () => 'arroz').join(', '));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('TOO_MANY_ITEMS');
  });

  it('never sends links or markup to the AI', async () => {
    const { gemini, parse } = setup();
    const res = await parse('arroz, <script>alert(1)</script>');
    expect(res.status).toBe(200);
    expect(JSON.stringify(gemini.calls)).not.toMatch(/<|>/);
  });
});
