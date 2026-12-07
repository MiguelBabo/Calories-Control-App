import { normalizeText } from '../utils/normalize.js';
import { significantTokens } from '../utils/tokens.js';

// Columns exposed to API clients (no reviewer internals).
const FOOD_COLUMNS = [
  'id',
  'name',
  'food_type',
  'food_group',
  'kcal_per_100',
  'base_unit',
  'serving_label',
  'serving_size',
  'source',
  'source_ref',
  'confidence',
  'needs_review',
  'is_common',
];

const escapeLike = (text) => text.replace(/[\\%_]/g, '\\$&');

// Postgres returns numeric columns as strings; the API exposes real numbers.
function toFood(row) {
  return {
    ...row,
    kcal_per_100: Number(row.kcal_per_100),
    serving_size: row.serving_size === null ? null : Number(row.serving_size),
  };
}

export function createFoodRepository(db) {
  return {
    async findById(id) {
      const food = await db('foods').select(FOOD_COLUMNS).where({ id }).first();
      if (!food) return null;
      const aliases = await db('food_aliases')
        .select('alias')
        .where({ food_id: id })
        .orderBy('alias');
      return { ...toFood(food), aliases: aliases.map((a) => a.alias) };
    },

    async findByNormalizedName(normalized) {
      const food = await db('foods')
        .select(FOOD_COLUMNS)
        .where({ name_normalized: normalized })
        .first();
      return food ? toFood(food) : null;
    },

    // Ranked search over names AND aliases (all already normalized: no accents/punctuation):
    //   4 exact name/alias   3 a name/alias starts with the query
    //   2 every word starts some word of the name/aliases   1 fuzzy match (pg_trgm, tolerates typos)
    // Inside a tier, the hand-curated common foods come first, then by similarity.
    async searchRanked(normalizedQuery, limit) {
      const tokens = significantTokens(normalizedQuery);

      const bindings = {
        q: normalizedQuery,
        segPrefix: `% | ${escapeLike(normalizedQuery)}%`,
        limit,
      };
      tokens.forEach((token, i) => {
        // Leading space: the token must START a word ("oz" must not match inside "arroz").
        bindings[`t${i}`] = `% ${escapeLike(token)}%`;
      });
      const allTokensMatch = tokens.map((_, i) => `d.search_text like :t${i}`).join(' and ');

      const { rows } = await db.raw(
        `
        with docs as (
          select f.id,
                 f.name_normalized as name_n,
                 coalesce(array_agg(a.alias_normalized) filter (where a.alias_normalized is not null), '{}') as alias_arr,
                 ' | ' || f.name_normalized || coalesce(' | ' || string_agg(a.alias_normalized, ' | '), '') as search_text
          from foods f
          left join food_aliases a on a.food_id = f.id
          group by f.id
        ), scored as (
          select d.id,
                 case
                   when d.name_n = :q or :q = any(d.alias_arr) then 4
                   when d.search_text like :segPrefix then 3
                   when ${allTokensMatch} then 2
                   when similarity(d.name_n, :q) >= 0.3
                     or exists (select 1 from unnest(d.alias_arr) al where similarity(al, :q) >= 0.3) then 1
                   else 0
                 end as tier,
                 greatest(
                   similarity(d.name_n, :q),
                   coalesce((select max(similarity(al, :q)) from unnest(d.alias_arr) al), 0)
                 ) as sim
          from docs d
        )
        select ${FOOD_COLUMNS.map((c) => `f.${c}`).join(', ')}, s.tier, s.sim
        from scored s
        join foods f on f.id = s.id
        where s.tier > 0
        order by s.tier desc, f.is_common desc, s.sim desc, length(f.name) asc, f.name asc
        limit :limit
        `,
        bindings,
      );

      return rows.map(({ tier, sim, ...food }) => ({ tier, sim: Number(sim), food: toFood(food) }));
    },

    async search(normalizedQuery, limit) {
      return (await this.searchRanked(normalizedQuery, limit)).map((r) => r.food);
    },

    // Stores a food produced by the AI. Safe under concurrency: if another request stored the
    // same name first, that row is kept and only the missing aliases are added.
    // Aliases that equal the NAME of another food are dropped to keep search unambiguous.
    async createFromAi({ food, sourceRef, aliases }) {
      return db.transaction(async (trx) => {
        const [inserted] = await trx('foods')
          .insert({
            name: food.name,
            name_normalized: food.name_normalized,
            food_type: food.food_type,
            food_group: food.food_group,
            kcal_per_100: food.kcal_per_100,
            base_unit: food.base_unit,
            serving_label: food.serving_label,
            serving_size: food.serving_size,
            source: 'ai',
            source_ref: sourceRef,
            confidence: food.confidence,
            needs_review: true,
            is_common: false,
          })
          .onConflict('name_normalized')
          .ignore()
          .returning('id');

        const created = Boolean(inserted);
        const id =
          inserted?.id ??
          (await trx('foods').select('id').where({ name_normalized: food.name_normalized }).first())
            .id;

        const candidates = new Map();
        for (const alias of aliases) {
          const normalized = normalizeText(alias);
          if (normalized.length >= 2 && normalized !== food.name_normalized) {
            candidates.set(normalized, alias);
          }
        }
        if (candidates.size > 0) {
          const taken = new Set(
            (
              await trx('foods')
                .select('name_normalized')
                .whereIn('name_normalized', [...candidates.keys()])
            ).map((r) => r.name_normalized),
          );
          const rows = [...candidates.entries()]
            .filter(([normalized]) => !taken.has(normalized))
            .map(([normalized, alias]) => ({ food_id: id, alias, alias_normalized: normalized }));
          if (rows.length > 0) {
            await trx('food_aliases').insert(rows).onConflict('alias_normalized').ignore();
          }
        }

        return { id, created };
      });
    },
  };
}
