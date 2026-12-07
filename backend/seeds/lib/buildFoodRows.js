import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { FOOD_GROUPS } from '../../src/domain/foodGroups.js';
import { normalizeText } from '../../src/utils/normalize.js';
import { deriveBaseAndPreparation, PREPARATIONS } from '../../src/utils/preparation.js';
import { ESTIMATE_NOTE, FOODS } from '../data/foods.js';
import { assignDefaults, deriveFromPlainName } from './bases.js';
import { classifyTaco, energyCheck } from './tacoMapping.js';

const tacoPath = fileURLToPath(new URL('../data/taco-4ed.json', import.meta.url));

const rowSchema = z.object({
  name: z.string().min(2).max(150),
  name_normalized: z.string().min(2),
  food_type: z.enum(['simple', 'composite']),
  food_group: z.enum(FOOD_GROUPS),
  kcal_per_100: z.number().min(0).max(950),
  base_unit: z.enum(['g', 'ml']),
  serving_label: z.string().min(1).max(60).nullable(),
  serving_size: z.number().positive().nullable(),
  source: z.enum(['taco', 'estimate']),
  source_ref: z.string().max(255),
  confidence: z.enum(['high', 'medium', 'low']),
  needs_review: z.boolean(),
  is_common: z.boolean(),
  base_name: z.string().min(1).max(150),
  preparation: z.enum(PREPARATIONS).nullable(),
  is_default: z.boolean(),
});

const tacoRef = (t) => `TACO 4ª ed. (NEPA/UNICAMP, 2011), nº ${t.id}: ${t.name}`;

// Turns the curated list + the FULL official TACO extract into rows ready to insert.
//  - curated foods (is_common = true): friendly name, household serving, aliases;
//  - every other TACO food with a numeric energy value: official name, no typical serving.
// Throws on any inconsistency (unknown TACO id, duplicated names/aliases, bad ranges), so a
// broken seed never reaches the database.
// `report` lists what could not be aligned, for human review (docs/TACO_ANOMALIES.md).
export function buildFoodRows() {
  const taco = JSON.parse(fs.readFileSync(tacoPath, 'utf8'));
  const tacoById = new Map(taco.foods.map((f) => [f.id, f]));

  const foods = [];
  const aliases = [];
  const owner = new Map(); // normalized text -> normalized food name (names and aliases share one space)
  const report = {
    missingEnergy: [], // TACO rows without a numeric energy value: NOT inserted
    energyMismatch: [], // inserted, flagged needs_review
    renamed: taco.foods.filter((f) => f.originalName),
    autoClassified: [],
  };

  const claim = (text, foodKey, what) => {
    const prev = owner.get(text);
    if (prev && prev !== foodKey) {
      throw new Error(`Seed conflict: ${what} "${text}" is used by "${prev}" and "${foodKey}"`);
    }
    owner.set(text, foodKey);
  };

  // Applies the energy consistency check to a TACO-sourced row.
  const checked = (t, kcal) => {
    const check = energyCheck({ ...t, kcal });
    if (check.flagged) report.energyMismatch.push({ ...t, atwater: check.atwater });
    return check;
  };
  const suffixFor = (check, kcal) =>
    check.flagged
      ? ` | ATENÇÃO: energia (${kcal}) diverge dos macronutrientes (cerca de ${check.atwater} kcal)`
      : '';

  const curatedTacoIds = new Set();

  for (const item of FOODS) {
    let kcal;
    let sourceRef;
    let derived;
    let check = { flagged: false };
    if (item.origin === 'taco') {
      const ref = tacoById.get(item.tacoId);
      if (!ref || ref.kcal === null) {
        throw new Error(`Seed error: TACO id ${item.tacoId} (${item.name}) has no numeric energy`);
      }
      curatedTacoIds.add(ref.id);
      kcal = ref.kcal;
      check = checked(ref, kcal);
      derived = deriveBaseAndPreparation(ref.name);
      sourceRef = `${tacoRef(ref)}${suffixFor(check, kcal)}`;
    } else {
      kcal = item.kcal;
      derived = deriveFromPlainName(item.name);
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
      // TACO is high confidence unless its own numbers disagree; reviewed estimates are medium.
      confidence: item.origin === 'taco' && !check.flagged ? 'high' : 'medium',
      // Estimates were reviewed and approved (see ESTIMATE_NOTE); flagged TACO rows are not.
      needs_review: Boolean(check.flagged),
      is_common: true,
      base_name: derived.base,
      preparation: derived.preparation,
      is_default: false, // decided per base by assignDefaults()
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

  // Everything else in TACO.
  for (const t of taco.foods) {
    if (curatedTacoIds.has(t.id)) continue;

    if (t.kcal === null) {
      report.missingEnergy.push(t);
      continue;
    }

    const { group, type, unit } = classifyTaco(t);
    const check = checked(t, t.kcal);
    const row = rowSchema.parse({
      name: t.name,
      name_normalized: normalizeText(t.name),
      food_type: type,
      food_group: group,
      kcal_per_100: t.kcal,
      base_unit: unit,
      serving_label: null,
      serving_size: null,
      source: 'taco',
      source_ref: `${tacoRef(t)}${suffixFor(check, t.kcal)}`,
      confidence: check.flagged ? 'medium' : 'high',
      needs_review: check.flagged,
      is_common: false,
      ...(({ base, preparation }) => ({ base_name: base, preparation }))(
        deriveBaseAndPreparation(t.name),
      ),
      is_default: false,
    });

    claim(row.name_normalized, row.name_normalized, 'food name');
    foods.push(row);
    report.autoClassified.push({ id: t.id, name: t.name, group, type, unit });
  }

  assignDefaults(foods);
  return { foods, aliases, report };
}

// Idempotent: existing rows (matched by normalized name/alias) are left untouched, so
// re-running never overwrites corrections made by an admin.
export async function seedFoods(knex) {
  const { foods, aliases } = buildFoodRows();

  return knex.transaction(async (trx) => {
    const insertedFoods = [];
    for (let i = 0; i < foods.length; i += 200) {
      const rows = await trx('foods')
        .insert(foods.slice(i, i + 200))
        .onConflict('name_normalized')
        .ignore()
        .returning('id');
      insertedFoods.push(...rows);
    }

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

    // Rows that already exist keep their values (never overwritten), but their METADATA is brought
    // in line with the seed: the is_common catalog flag, and the review flags of rows that no admin
    // has touched (source still taco/estimate and never reviewed). Admin edits and approvals win.
    const existing = new Map(
      (
        await trx('foods').select(
          'name_normalized',
          'is_common',
          'needs_review',
          'confidence',
          'source_ref',
          'source',
          'reviewed_at',
          'base_name',
        )
      ).map((r) => [r.name_normalized, r]),
    );
    let metadataUpdated = 0;
    const commonToFlag = [];
    const needsBase = [];
    for (const f of foods) {
      const row = existing.get(f.name_normalized);
      if (!row) continue;
      if (f.is_common && !row.is_common) commonToFlag.push(f.name_normalized);
      if (row.base_name === null && ['taco', 'estimate'].includes(row.source)) needsBase.push(f);

      const untouchedByAdmin =
        ['taco', 'estimate'].includes(row.source) && row.reviewed_at === null;
      const reviewMetaDiffers =
        row.needs_review !== f.needs_review ||
        row.confidence !== f.confidence ||
        row.source_ref !== f.source_ref;
      if (untouchedByAdmin && reviewMetaDiffers) {
        await trx('foods').where({ name_normalized: f.name_normalized }).update({
          needs_review: f.needs_review,
          confidence: f.confidence,
          source_ref: f.source_ref,
          updated_at: trx.fn.now(),
        });
        metadataUpdated += 1;
      }
    }
    if (commonToFlag.length > 0) {
      await trx('foods').whereIn('name_normalized', commonToFlag).update({ is_common: true });
      metadataUpdated += commonToFlag.length;
    }

    // Rows seeded before base/preparation existed get them now (never touching rows that already
    // have a base, e.g. created by the AI or edited by an admin). One statement per 300 rows.
    for (let i = 0; i < needsBase.length; i += 300) {
      const chunk = needsBase.slice(i, i + 300);
      await trx.raw(
        `update foods as f
            set base_name = v.base_name, preparation = v.preparation, is_default = v.is_default,
                updated_at = now()
           from (values ${chunk.map(() => '(?::text, ?::text, ?::text, ?::boolean)').join(', ')})
                as v(name_normalized, base_name, preparation, is_default)
          where f.name_normalized = v.name_normalized and f.base_name is null`,
        chunk.flatMap((f) => [f.name_normalized, f.base_name, f.preparation, f.is_default]),
      );
    }
    metadataUpdated += needsBase.length;

    return {
      foodsInserted: insertedFoods.length,
      metadataUpdated,
      foodsTotal: foods.length,
      aliasesInserted: insertedAliases.length,
      aliasesTotal: aliases.length,
    };
  });
}
