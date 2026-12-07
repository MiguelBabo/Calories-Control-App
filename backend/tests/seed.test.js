import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildFoodRows, seedFoods } from '../seeds/lib/buildFoodRows.js';
import { normalizeText } from '../src/utils/normalize.js';
import { db, resetDatabase } from './helpers/testApp.js';

const { foods, aliases } = buildFoodRows();
const byName = (name) => foods.find((f) => f.name_normalized === normalizeText(name));

afterAll(async () => {
  await resetDatabase();
  await db.destroy();
});

describe('seed data integrity', () => {
  it('contains exactly 200 foods with unique normalized names', () => {
    expect(foods).toHaveLength(200);
    expect(new Set(foods.map((f) => f.name_normalized)).size).toBe(200);
  });

  it('has no alias used by two different foods or equal to a food name', () => {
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

  it('keeps the provenance honest: TACO is high confidence, approved estimates are medium', () => {
    for (const f of foods) {
      expect(f.needs_review).toBe(false);
      expect(f.confidence).toBe(f.source === 'taco' ? 'high' : 'medium');
      if (f.source === 'taco') {
        expect(f.source_ref).toContain('TACO 4ª ed.');
        expect(f.source_ref).toMatch(/nº [0-9]+/);
      }
      // Estimates must never look like official data.
      if (f.source === 'estimate') expect(f.source_ref).toMatch(/fora da TACO.*aprovada/);
    }
    expect(foods.filter((f) => f.source === 'estimate').length).toBe(23);
  });

  it('applies the values approved in the 2026-12-07 review', () => {
    expect(byName('Macarrão cozido').kcal_per_100).toBe(111);
    expect(byName('Salsicha cozida (tipo hot dog)').kcal_per_100).toBe(280);
    expect(byName('Hot-dog completo (pão, salsicha e molho)').kcal_per_100).toBe(270);
    expect(byName('Esfiha de carne').kcal_per_100).toBe(230);
  });

  it('keeps energy values in plausible ranges per group', () => {
    for (const f of foods) {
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

  it('uses the official TACO values for staples', () => {
    expect(byName('Arroz branco cozido').kcal_per_100).toBe(128);
    expect(byName('Arroz integral cozido').kcal_per_100).toBe(124);
    expect(byName('Feijão carioca cozido').kcal_per_100).toBe(76);
    expect(byName('Pão francês').kcal_per_100).toBe(300);
    expect(byName('Azeite de oliva extra virgem').kcal_per_100).toBe(884);
  });

  it('covers the required families of foods', () => {
    const groupCount = (g) => foods.filter((f) => f.food_group === g).length;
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
    expect(foods.some((f) => f.name_normalized.includes('hot dog'))).toBe(true);
  });

  it('marks composite dishes as composite', () => {
    expect(byName('Pizza de mussarela').food_type).toBe('composite');
    expect(byName('Feijoada').food_type).toBe('composite');
    expect(byName('Arroz branco cozido').food_type).toBe('simple');
  });
});

describe('seedFoods (database)', () => {
  beforeEach(resetDatabase);

  it('inserts everything and is idempotent', async () => {
    const first = await seedFoods(db);
    expect(first.foodsInserted).toBe(200);
    expect(first.aliasesInserted).toBe(aliases.length);

    const second = await seedFoods(db);
    expect(second.foodsInserted).toBe(0);
    expect(second.aliasesInserted).toBe(0);

    const [{ count }] = await db('foods').count('* as count');
    expect(Number(count)).toBe(200);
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
