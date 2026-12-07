import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildFoodRows, seedFoods } from '../seeds/lib/buildFoodRows.js';
import { PREPARATIONS } from '../src/utils/preparation.js';
import { db, resetDatabase } from './helpers/testApp.js';

const { foods } = buildFoodRows();
const byBase = new Map();
for (const f of foods) byBase.set(f.base_name, [...(byBase.get(f.base_name) ?? []), f]);
const base = (name) => byBase.get(name) ?? [];
const defaultOf = (name) => base(name).find((f) => f.is_default);

afterAll(async () => {
  await resetDatabase();
  await db.destroy();
});

describe('base food + preparation in the seed', () => {
  it('gives every food a base, and a preparation only from the known list', () => {
    for (const f of foods) {
      expect(f.base_name, f.name).toBeTruthy();
      if (f.preparation !== null) expect(PREPARATIONS, f.name).toContain(f.preparation);
    }
    expect(foods.filter((f) => f.preparation).length).toBeGreaterThan(300);
  });

  it('marks exactly ONE default preparation per base', () => {
    for (const [name, members] of byBase) {
      expect(members.filter((f) => f.is_default).length, name).toBe(1);
    }
  });

  it('never repeats a preparation inside a base', () => {
    for (const [name, members] of byBase) {
      const preps = members.map((f) => f.preparation).filter(Boolean);
      expect(new Set(preps).size, name).toBe(preps.length);
    }
  });

  it('derives bases from the official TACO names', () => {
    expect(
      base('Arroz, tipo 1')
        .map((f) => f.preparation)
        .sort(),
    ).toEqual(['cozido', 'cru']);
    expect(
      base('Frango, peito, sem pele')
        .map((f) => f.preparation)
        .sort(),
    ).toEqual(['cozido', 'cru', 'grelhado']);
    expect(
      base('Batata, inglesa')
        .map((f) => f.preparation)
        .sort(),
    ).toEqual(['cozido', 'cru', 'frito']);
  });

  it('picks the default the way people eat it: curated rows win, then the usual preparation', () => {
    expect(defaultOf('Arroz, tipo 1').name).toBe('Arroz branco cozido'); // not the raw rice
    expect(defaultOf('Frango, peito, sem pele').preparation).toBe('grelhado'); // meat: grilled first
    expect(defaultOf('Batata, inglesa').preparation).toBe('cozido');
    expect(defaultOf('Banana, prata').preparation).toBe('cru'); // fruit: raw
    expect(defaultOf('Carne, bovina, picanha, com gordura').preparation).toBe('grelhado');
    // a base with no curated row falls back to the preference order (not "cru")
    expect(defaultOf('Arroz, tipo 2').preparation).toBe('cozido');
  });

  it('keeps estimates with a preparation word in the name organised too', () => {
    expect(base('Macarrão')).toHaveLength(1);
    expect(base('Macarrão')[0]).toMatchObject({ preparation: 'cozido', is_default: true });
    expect(base('Bacon')[0]).toMatchObject({ preparation: 'frito' });
  });

  it('treats a food with no preparation in its name as its own default base', () => {
    expect(base('Azeite, de oliva, extra virgem')[0]).toMatchObject({
      preparation: null,
      is_default: true,
    });
  });
});

describe('base food + preparation in the database', () => {
  beforeEach(resetDatabase);

  it('stores them and enforces the rules with constraints', async () => {
    await seedFoods(db);
    const rows = await db('foods').select('base_name', 'preparation', 'is_default');
    expect(rows.every((r) => r.base_name)).toBe(true);

    const [{ count }] = await db('foods')
      .where({ is_default: true })
      .countDistinct('base_name as count');
    expect(Number(count)).toBe(byBase.size);

    const any = await db('foods').where({ base_name: 'Arroz, tipo 1', preparation: 'cru' }).first();
    // an unknown preparation is rejected
    await expect(
      db('foods').where({ id: any.id }).update({ preparation: 'defumado' }),
    ).rejects.toThrow();
    // a second default in the same base is rejected
    await expect(db('foods').where({ id: any.id }).update({ is_default: true })).rejects.toThrow();
    // the same preparation twice in a base is rejected
    await expect(
      db('foods').where({ id: any.id }).update({ preparation: 'cozido' }),
    ).rejects.toThrow();
  });

  it('backfills base/preparation/default on rows seeded BEFORE they existed (the real Supabase case)', async () => {
    await seedFoods(db);
    await db('foods').update({ base_name: null, preparation: null, is_default: false });

    const result = await seedFoods(db);

    expect(result.foodsInserted).toBe(0);
    expect(result.metadataUpdated).toBe(foods.length);
    const arroz = await db('foods').where({ name_normalized: 'arroz branco cozido' }).first();
    expect(arroz).toMatchObject({
      base_name: 'Arroz, tipo 1',
      preparation: 'cozido',
      is_default: true,
    });
    const [{ count }] = await db('foods').where({ is_default: true }).count('* as count');
    expect(Number(count)).toBe(byBase.size);

    expect((await seedFoods(db)).metadataUpdated).toBe(0); // and it is idempotent
  });

  it('does not touch rows that already have a base (AI rows, admin edits)', async () => {
    await seedFoods(db);
    await db('foods')
      .where({ name_normalized: 'arroz branco cozido' })
      .update({ base_name: 'Meu arroz', is_default: true, source: 'admin' });
    // keep the "one default per base" rule valid for the old base
    await db('foods').where({ name_normalized: 'arroz tipo 1 cru' }).update({ is_default: true });

    const result = await seedFoods(db);

    expect(result.metadataUpdated).toBe(0);
    const arroz = await db('foods').where({ name_normalized: 'arroz branco cozido' }).first();
    expect(arroz.base_name).toBe('Meu arroz');
  });
});
