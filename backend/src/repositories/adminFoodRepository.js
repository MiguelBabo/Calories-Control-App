const LIST_COLUMNS = [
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
  'base_name',
  'preparation',
  'is_default',
  'created_by',
  'reviewed_by',
  'reviewed_at',
  'created_at',
  'updated_at',
];

const escapeLike = (text) => text.replace(/[\\%_]/g, '\\$&');

function toFood(row) {
  return {
    ...row,
    kcal_per_100: Number(row.kcal_per_100),
    serving_size: row.serving_size === null ? null : Number(row.serving_size),
  };
}

export function createAdminFoodRepository(db) {
  return {
    // Review queue and catalog browser. `normalizedQuery` is already normalized.
    async list({ review, normalizedQuery, source, confidence, foodGroup, limit, offset }) {
      const filtered = () => {
        const qb = db('foods');
        if (review === 'pending') qb.where('needs_review', true);
        if (review === 'reviewed') qb.where('needs_review', false);
        if (source) qb.where('source', source);
        if (confidence) qb.where('confidence', confidence);
        if (foodGroup) qb.where('food_group', foodGroup);
        if (normalizedQuery) {
          const like = `%${escapeLike(normalizedQuery)}%`;
          qb.where((w) =>
            w
              .whereRaw('name_normalized like ?', [like])
              .orWhereExists(
                db('food_aliases')
                  .select(db.raw('1'))
                  .whereRaw('food_aliases.food_id = foods.id')
                  .whereRaw('alias_normalized like ?', [like]),
              ),
          );
        }
        return qb;
      };

      const [{ n }] = await filtered().count('* as n');
      const order =
        review === 'pending'
          ? [{ column: 'created_at', order: 'asc' }, { column: 'name' }]
          : [{ column: 'name' }];
      const rows = await filtered().select(LIST_COLUMNS).orderBy(order).limit(limit).offset(offset);
      const [{ n: pending }] = await db('foods').where('needs_review', true).count('* as n');

      return { total: Number(n), pending_total: Number(pending), foods: rows.map(toFood) };
    },

    async findById(id, conn = db) {
      const row = await conn('foods').select(LIST_COLUMNS).where({ id }).first();
      if (!row) return null;
      const aliases = await conn('food_aliases')
        .select('id', 'alias')
        .where({ food_id: id })
        .orderBy('alias');
      return { ...toFood(row), aliases };
    },

    transaction(fn) {
      return db.transaction(fn);
    },

    // Row lock inside a transaction, so two admins editing the same food do not interleave.
    lockById(trx, id) {
      return trx('foods').where({ id }).forUpdate().first();
    },

    countOthersInBase(trx, baseName, id) {
      return trx('foods')
        .where({ base_name: baseName })
        .whereNot({ id })
        .count('* as n')
        .then(([r]) => Number(r.n));
    },

    findNameOwner(trx, nameNormalized) {
      return trx('foods').select('id', 'name').where({ name_normalized: nameNormalized }).first();
    },

    update(trx, id, patch) {
      return trx('foods')
        .where({ id })
        .update({ ...patch, updated_at: trx.fn.now() });
    },

    // Makes this row the default preparation of its base (one default per base).
    async makeDefault(trx, id, baseName) {
      await trx('foods')
        .where({ base_name: baseName, is_default: true })
        .update({ is_default: false });
      await trx('foods').where({ id }).update({ is_default: true, updated_at: trx.fn.now() });
    },

    // After deleting a default, the first remaining preparation of the base takes over.
    async promoteDefault(trx, baseName) {
      const any = await trx('foods').where({ base_name: baseName }).first('id');
      if (!any) return;
      const hasDefault = await trx('foods')
        .where({ base_name: baseName, is_default: true })
        .first('id');
      if (hasDefault) return;
      const next = await trx('foods')
        .where({ base_name: baseName })
        .orderBy([{ column: 'preparation', nulls: 'first' }, { column: 'name' }])
        .first('id');
      await trx('foods').where({ id: next.id }).update({ is_default: true });
    },

    delete(trx, id) {
      return trx('foods').where({ id }).del();
    },

    findAliasOwner(nameOrAliasNormalized) {
      return Promise.all([
        db('foods').select('id', 'name').where({ name_normalized: nameOrAliasNormalized }).first(),
        db('food_aliases')
          .select('id', 'food_id')
          .where({ alias_normalized: nameOrAliasNormalized })
          .first(),
      ]).then(([food, alias]) => ({ food, alias }));
    },

    async addAlias(foodId, alias, aliasNormalized) {
      const [row] = await db('food_aliases')
        .insert({ food_id: foodId, alias, alias_normalized: aliasNormalized })
        .onConflict('alias_normalized')
        .ignore()
        .returning(['id', 'alias']);
      return row ?? null;
    },

    async removeAlias(foodId, aliasId) {
      return db('food_aliases').where({ id: aliasId, food_id: foodId }).del();
    },
  };
}
