import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { normalizeText } from '../../src/utils/normalize.js';
import { ESTIMATE_NOTE, FOODS } from '../data/foods.js';

const tacoPath = fileURLToPath(new URL('../data/taco-4ed.json', import.meta.url));

export const FOOD_GROUPS = [
  'cereais_massas',
  'paes_biscoitos',
  'leguminosas',
  'oleaginosas_sementes',
  'verduras_legumes',
  'tuberculos_raizes',
  'frutas',
  'gorduras_oleos',
  'acucares_doces',
  'bebidas',
  'laticinios',
  'ovos',
  'carne_bovina',
  'carne_suina',
  'aves',
  'embutidos',
  'peixes_frutos_do_mar',
  'pratos_preparados',
  'molhos_condimentos',
  'lanches_fast_food',
];

const rowSchema = z.object({
  name: z.string().min(2).max(150),
  name_normalized: z.string().min(2),
  food_type: z.enum(['simple', 'composite']),
  food_group: z.enum(FOOD_GROUPS),
  kcal_per_100: z.number().min(0).max(950),
  base_unit: z.enum(['g', 'ml']),
  serving_label: z.string().min(1).max(60),
  serving_size: z.number().positive(),
  source: z.enum(['taco', 'estimate']),
  source_ref: z.string().max(255),
  confidence: z.enum(['high', 'medium', 'low']),
  needs_review: z.boolean(),
});

// Turns the curated list + official TACO extract into rows ready to insert.
// Throws on any inconsistency (unknown TACO id, duplicated names/aliases, bad ranges),
// so a broken seed never reaches the database.
export function buildFoodRows() {
  const taco = JSON.parse(fs.readFileSync(tacoPath, 'utf8'));
  const tacoById = new Map(taco.foods.map((f) => [f.id, f]));

  const foods = [];
  const aliases = [];
  const owner = new Map(); // normalized text -> normalized food name (names and aliases share one space)

  const claim = (text, foodKey, what) => {
    const prev = owner.get(text);
    if (prev && prev !== foodKey) {
      throw new Error(`Seed conflict: ${what} "${text}" is used by "${prev}" and "${foodKey}"`);
    }
    owner.set(text, foodKey);
  };

  for (const item of FOODS) {
    let kcal;
    let sourceRef;
    if (item.origin === 'taco') {
      const ref = tacoById.get(item.tacoId);
      if (!ref)
        throw new Error(`Seed error: TACO id ${item.tacoId} (${item.name}) has no numeric energy`);
      kcal = ref.kcal;
      sourceRef = `TACO 4ª ed. (NEPA/UNICAMP, 2011), nº ${ref.id}: ${ref.name}`;
    } else {
      kcal = item.kcal;
      sourceRef = ESTIMATE_NOTE;
    }

    const row = rowSchema.parse({
      name: item.name,
      name_normalized: normalizeText(item.name),
      food_type: item.type,
      food_group: item.group,
      kcal_per_100: kcal,
      base_unit: item.unit,
      serving_label: item.label,
      serving_size: item.size,
      source: item.origin,
      source_ref: sourceRef,
      confidence: item.origin === 'taco' ? 'high' : 'medium',
      // Estimates were reviewed and approved (see ESTIMATE_NOTE); admins can still flag them later.
      needs_review: false,
    });

    claim(row.name_normalized, row.name_normalized, 'food name');
    foods.push(row);

    const seen = new Set();
    for (const alias of item.aliases) {
      const aliasNormalized = normalizeText(alias);
      if (
        !aliasNormalized ||
        aliasNormalized === row.name_normalized ||
        seen.has(aliasNormalized)
      ) {
        continue;
      }
      seen.add(aliasNormalized);
      claim(aliasNormalized, row.name_normalized, 'alias');
      aliases.push({
        food_name_normalized: row.name_normalized,
        alias,
        alias_normalized: aliasNormalized,
      });
    }
  }

  return { foods, aliases };
}

// Idempotent: existing rows (matched by normalized name/alias) are left untouched, so
// re-running never overwrites corrections made by an admin.
export async function seedFoods(knex) {
  const { foods, aliases } = buildFoodRows();

  return knex.transaction(async (trx) => {
    const insertedFoods = await trx('foods')
      .insert(foods)
      .onConflict('name_normalized')
      .ignore()
      .returning('id');

    const idRows = await trx('foods').select('id', 'name_normalized');
    const idByName = new Map(idRows.map((r) => [r.name_normalized, r.id]));

    const aliasRows = aliases.map((a) => ({
      food_id: idByName.get(a.food_name_normalized),
      alias: a.alias,
      alias_normalized: a.alias_normalized,
    }));
    const insertedAliases = aliasRows.length
      ? await trx('food_aliases')
          .insert(aliasRows)
          .onConflict('alias_normalized')
          .ignore()
          .returning('id')
      : [];

    return {
      foodsInserted: insertedFoods.length,
      foodsTotal: foods.length,
      aliasesInserted: insertedAliases.length,
      aliasesTotal: aliases.length,
    };
  });
}
