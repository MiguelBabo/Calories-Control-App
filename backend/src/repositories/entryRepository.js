// Every query is scoped by user_id: a person can only ever reach their own entries.
const COLUMNS = [
  'e.id',
  'e.food_id',
  'e.food_name',
  'e.base_unit',
  'e.kcal_per_100',
  'e.quantity',
  'e.kcal_total',
  'e.meal_type',
  'e.consumed_on',
  'e.raw_text',
  'e.created_at',
  'f.base_name as food_base_name',
  'f.preparation as food_preparation',
];

// numeric columns arrive as strings; `food` lets the UI offer "change the preparation" when the
// food still exists (it is null after the food was deleted: the snapshot fields still work).
function toEntry({ food_base_name: baseName, food_preparation: preparation, ...row }) {
  return {
    ...row,
    kcal_per_100: Number(row.kcal_per_100),
    quantity: Number(row.quantity),
    kcal_total: Number(row.kcal_total),
    food: row.food_id ? { base_name: baseName, preparation } : null,
  };
}

export function createEntryRepository(db) {
  const base = (userId) =>
    db('meal_entries as e')
      .leftJoin('foods as f', 'f.id', 'e.food_id')
      .select(COLUMNS)
      .where('e.user_id', userId);

  return {
    // One atomic insert; returns the new entries in the order they were sent.
    async createMany(userId, rows) {
      const inserted = await db('meal_entries')
        .insert(rows.map((row, position) => ({ ...row, user_id: userId, position })))
        .returning('id');
      const ids = inserted.map((r) => r.id);
      const found = await base(userId).whereIn('e.id', ids);
      const byId = new Map(found.map((r) => [r.id, r]));
      return ids.map((id) => toEntry(byId.get(id)));
    },

    async listByDay(userId, date) {
      const rows = await base(userId)
        .where('e.consumed_on', date)
        .orderBy([
          { column: 'e.created_at', order: 'asc' },
          { column: 'e.position', order: 'asc' },
          { column: 'e.id', order: 'asc' },
        ]);
      return rows.map(toEntry);
    },

    async findOwned(userId, id) {
      const row = await base(userId).where('e.id', id).first();
      return row ? toEntry(row) : null;
    },

    async update(userId, id, fields) {
      await db('meal_entries')
        .where({ id, user_id: userId })
        .update({ ...fields, updated_at: db.fn.now() });
      return this.findOwned(userId, id);
    },

    async remove(userId, id) {
      return db('meal_entries').where({ id, user_id: userId }).del();
    },
  };
}
