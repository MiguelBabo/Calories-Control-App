import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildFoodRows, seedFoods } from '../seeds/lib/buildFoodRows.js';
import { normalizeText } from '../src/utils/normalize.js';
import { db, resetDatabase } from './helpers/testApp.js';

const taco = JSON.parse(
  fs.readFileSync(fileURLToPath(new URL('../seeds/data/taco-4ed.json', import.meta.url)), 'utf8'),
);
const tacoWithEnergy = taco.foods.filter((f) => f.kcal !== null);

const { foods, aliases, report } = buildFoodRows();
const common = foods.filter((f) => f.is_common);
const byName = (name) => foods.find((f) => f.name_normalized === normalizeText(name));
const tacoIdOf = (food) => Number(food.source_ref.match(/nº (\d+):/)?.[1]);

// TACO rows whose published energy disagrees with their own macronutrients (reported to the user).
const EXPECTED_ENERGY_MISMATCH = [114, 128, 220, 294, 474, 513, 514, 539, 540];
// TACO rows with no numeric energy ("*" or "NA"): cannot be inserted.
const EXPECTED_WITHOUT_ENERGY = [450, 457, 458, 516, 517, 591];

afterAll(async () => {
  await resetDatabase();
  await db.destroy();
});

describe('full TACO table', () => {
  it('has all 597 TACO rows in the extract, 591 with a numeric energy value', () => {
    expect(taco.foods).toHaveLength(597);
    expect(new Set(taco.foods.map((f) => f.id)).size).toBe(597);
    expect(tacoWithEnergy).toHaveLength(591);
  });

  it('loads EVERY TACO food that has an energy value, exactly once', () => {
    const loadedIds = foods.filter((f) => f.source === 'taco').map(tacoIdOf);
    expect(loadedIds).toHaveLength(591);
    expect([...loadedIds].sort((a, b) => a - b)).toEqual(
      tacoWithEnergy.map((f) => f.id).sort((a, b) => a - b),
    );
  });

  it('does not load the 6 rows without energy, and reports them', () => {
    expect(report.missingEnergy.map((f) => f.id).sort((a, b) => a - b)).toEqual(
      EXPECTED_WITHOUT_ENERGY,
    );
    const loaded = new Set(foods.filter((f) => f.source === 'taco').map(tacoIdOf));
    for (const id of EXPECTED_WITHOUT_ENERGY) expect(loaded.has(id)).toBe(false);
  });

  it('contains 614 foods: 591 TACO + 23 approved estimates, with unique names', () => {
    expect(foods).toHaveLength(614);
    expect(new Set(foods.map((f) => f.name_normalized)).size).toBe(614);
    expect(foods.filter((f) => f.source === 'estimate')).toHaveLength(23);
  });

  it('flags the rows whose energy disagrees with their macronutrients for review', () => {
    expect(report.energyMismatch.map((f) => f.id).sort((a, b) => a - b)).toEqual(
      EXPECTED_ENERGY_MISMATCH,
    );
    for (const f of foods.filter((x) => x.source === 'taco')) {
      const flagged = EXPECTED_ENERGY_MISMATCH.includes(tacoIdOf(f));
      expect(f.needs_review, f.name).toBe(flagged);
      expect(f.confidence, f.name).toBe(flagged ? 'medium' : 'high');
      if (flagged) expect(f.source_ref).toContain('ATENÇÃO');
    }
  });

  it('keeps provenance honest: estimates are approved/medium and never look official', () => {
    for (const f of foods.filter((x) => x.source === 'estimate')) {
      expect(f.needs_review).toBe(false);
      expect(f.confidence).toBe('medium');
      expect(f.source_ref).toMatch(/fora da TACO.*aprovada/);
    }
    for (const f of foods.filter((x) => x.source === 'taco')) {
      expect(f.source_ref).toContain('TACO 4ª ed.');
    }
  });

  it('fixes source typos and records them', () => {
    expect(report.renamed.map((f) => f.id).sort((a, b) => a - b)).toEqual([274, 472, 474, 540]);
    expect(byName('Feijoada').source_ref).toContain('nº 540');
    expect(foods.some((f) => f.name_normalized === 'l')).toBe(false);
  });

  it('classifies the remaining foods without inventing household servings', () => {
    const rest = foods.filter((f) => !f.is_common);
    expect(rest).toHaveLength(414);
    for (const f of rest) {
      expect(f.serving_label).toBeNull();
      expect(f.serving_size).toBeNull();
      expect(f.source).toBe('taco');
    }
    expect(byName('Jurubeba, crua').food_group).toBe('verduras_legumes');
    expect(byName('Acerola, crua').food_group).toBe('frutas');
    expect(byName('Acerola, polpa, congelada').food_group).toBe('frutas');
    expect(byName('Carne, bovina, costela, crua').food_group).toBe('carne_bovina');
    expect(byName('Porco, rabo, salgado, cru').food_group).toBe('carne_suina');
    expect(byName('Frango, asa, com pele, crua').food_group).toBe('aves');
    expect(byName('Batata, baroa, cozida').food_group).toBe('tuberculos_raizes');
    expect(byName('Leite, de cabra').base_unit).toBe('ml');
    expect(byName('Leite, condensado').base_unit).toBe('g');
    expect(byName('Laranja, baía, suco').base_unit).toBe('ml');
  });

  it('uses the official values for staples', () => {
    expect(byName('Arroz branco cozido').kcal_per_100).toBe(128);
    expect(byName('Arroz integral cozido').kcal_per_100).toBe(124);
    expect(byName('Feijão carioca cozido').kcal_per_100).toBe(76);
    expect(byName('Pão francês').kcal_per_100).toBe(300);
    expect(byName('Azeite de oliva extra virgem').kcal_per_100).toBe(884);
    expect(byName('Feijoada').kcal_per_100).toBe(117);
  });
});

describe('curated common foods', () => {
  it('are exactly 200, marked is_common', () => {
    expect(common).toHaveLength(200);
  });

  it('have no alias used by two different foods or equal to a food name', () => {
    const names = new Set(foods.map((f) => f.name_normalized));
    const seen = new Set();
    for (const a of aliases) {
      expect(seen.has(a.alias_normalized), `duplicated alias ${a.alias_normalized}`).toBe(false);
      seen.add(a.alias_normalized);
      expect(names.has(a.alias_normalized), `alias equals a name: ${a.alias_normalized}`).toBe(
        false,
      );
    }
  });

  it('apply the values approved in the 2026-12-07 review', () => {
    expect(byName('Macarrão cozido').kcal_per_100).toBe(158);
    expect(byName('Salsicha cozida (tipo hot dog)').kcal_per_100).toBe(280);
    expect(byName('Hot-dog completo (pão, salsicha e molho)').kcal_per_100).toBe(270);
    expect(byName('Esfiha de carne').kcal_per_100).toBe(230);
  });

  it('keep energy values in plausible ranges per group', () => {
    for (const f of common) {
      if (f.food_group === 'gorduras_oleos') expect(f.kcal_per_100, f.name).toBeGreaterThan(500);
      if (f.food_group === 'frutas') expect(f.kcal_per_100, f.name).toBeLessThan(120);
      if (
        f.food_group === 'verduras_legumes' &&
        f.name_normalized !== 'molho de tomate industrializado'
      ) {
        expect(f.kcal_per_100, f.name).toBeLessThan(120);
      }
      if (f.food_group === 'bebidas') expect(f.kcal_per_100, f.name).toBeLessThan(100);
    }
  });

  it('cover the required families of foods', () => {
    const groupCount = (g) => common.filter((f) => f.food_group === g).length;
    expect(groupCount('carne_bovina')).toBeGreaterThanOrEqual(15);
    expect(groupCount('aves')).toBeGreaterThanOrEqual(5);
    expect(groupCount('carne_suina')).toBeGreaterThanOrEqual(3);
    expect(groupCount('peixes_frutos_do_mar')).toBeGreaterThanOrEqual(5);
    expect(groupCount('embutidos')).toBeGreaterThanOrEqual(5);
    expect(groupCount('verduras_legumes')).toBeGreaterThanOrEqual(10);
    expect(groupCount('bebidas')).toBeGreaterThanOrEqual(8);
    for (const name of ['Pizza de mussarela', 'Pão francês', 'Café coado (sem açúcar)']) {
      expect(byName(name), name).toBeDefined();
    }
    expect(common.some((f) => f.name_normalized.includes('hot dog'))).toBe(true);
  });

  it('mark composite dishes as composite', () => {
    expect(byName('Pizza de mussarela').food_type).toBe('composite');
    expect(byName('Feijoada').food_type).toBe('composite');
    expect(byName('Arroz branco cozido').food_type).toBe('simple');
  });
});

describe('seedFoods (database)', () => {
  beforeEach(resetDatabase);

  it('inserts everything and is idempotent', async () => {
    const first = await seedFoods(db);
    expect(first.foodsInserted).toBe(614);
    expect(first.aliasesInserted).toBe(aliases.length);

    const second = await seedFoods(db);
    expect(second.foodsInserted).toBe(0);
    expect(second.aliasesInserted).toBe(0);

    const [{ count }] = await db('foods').count('* as count');
    expect(Number(count)).toBe(614);
    const [{ count: commonCount }] = await db('foods')
      .where({ is_common: true })
      .count('* as count');
    expect(Number(commonCount)).toBe(200);
  });

  it('stores flagged rows with needs_review = true', async () => {
    await seedFoods(db);
    const rows = await db('foods').where({ needs_review: true }).select('source_ref');
    expect(rows).toHaveLength(EXPECTED_ENERGY_MISMATCH.length);
  });

  it('syncs metadata of existing rows on re-run, without touching their values', async () => {
    await seedFoods(db);
    // Simulate a database seeded BEFORE is_common and the review flags existed.
    await db('foods').update({ is_common: false });
    await db('foods')
      .where({ name_normalized: 'feijoada' })
      .update({ needs_review: false, confidence: 'high', source_ref: 'old', kcal_per_100: 120 });

    const result = await seedFoods(db);
    expect(result.foodsInserted).toBe(0);
    expect(result.metadataUpdated).toBe(200 + 1);

    const [{ count }] = await db('foods').where({ is_common: true }).count('* as count');
    expect(Number(count)).toBe(200);
    const feijoada = await db('foods').where({ name_normalized: 'feijoada' }).first();
    expect(feijoada).toMatchObject({ needs_review: true, confidence: 'medium' });
    expect(feijoada.source_ref).toContain('ATENÇÃO');
    // values are never rewritten
    expect(Number(feijoada.kcal_per_100)).toBe(120);

    const again = await seedFoods(db);
    expect(again.metadataUpdated).toBe(0);
  });

  it('does not re-flag a row that an admin already reviewed', async () => {
    await seedFoods(db);
    await db('foods')
      .where({ name_normalized: 'feijoada' })
      .update({ needs_review: false, confidence: 'high', reviewed_at: db.fn.now() });

    const result = await seedFoods(db);
    expect(result.metadataUpdated).toBe(0);
    const feijoada = await db('foods').where({ name_normalized: 'feijoada' }).first();
    expect(feijoada).toMatchObject({ needs_review: false, confidence: 'high' });
  });

  it('never overwrites an admin correction when re-run', async () => {
    await seedFoods(db);
    await db('foods')
      .where({ name_normalized: 'arroz branco cozido' })
      .update({ kcal_per_100: 131, source: 'admin' });

    await seedFoods(db);

    const row = await db('foods').where({ name_normalized: 'arroz branco cozido' }).first();
    expect(Number(row.kcal_per_100)).toBe(131);
    expect(row.source).toBe('admin');
  });
});
