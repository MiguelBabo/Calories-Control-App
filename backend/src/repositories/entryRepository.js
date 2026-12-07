// Every query that serves a USER is scoped by user_id: a person can only ever reach their own
// entries. The few methods without a user id (claimDue, updateById, insertRaw) belong to the
// background worker and are never reachable from a route.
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
  'e.status',
  'e.pending_text',
  'e.next_attempt_at',
  'e.attempts',
  'e.wait_kind',
  'e.wait_estimated',
  'e.last_error',
  'f.base_name as food_base_name',
  'f.preparation as food_preparation',
];

// numeric columns arrive as strings (and are null while an entry has no food/quantity yet).
const num = (value) => (value === null || value === undefined ? null : Number(value));

function toEntry({
  food_base_name: baseName,
  food_preparation: preparation,
  next_attempt_at: nextAttemptAt,
  attempts,
  wait_kind: waitKind,
  wait_estimated: waitEstimated,
  last_error: lastError,
  ...row
}) {
  const waiting = row.status === 'pending' || row.status === 'failed';
  return {
    ...row,
    kcal_per_100: num(row.kcal_per_100),
    quantity: num(row.quantity),
    kcal_total: num(row.kcal_total),
    // `food` lets the UI offer "change the preparation" when the food still exists (it is null
    // after the food was deleted, or while the entry has no food yet).
    food: row.food_id ? { base_name: baseName, preparation } : null,
    // Raw wait state; the service adds the live "seconds left".
    wait: waiting
      ? {
          state: row.status === 'pending' ? 'waiting' : 'failed',
          next_attempt_at: nextAttemptAt ? new Date(nextAttemptAt).toISOString() : null,
          attempts,
          kind: waitKind,
          estimated: waitEstimated,
          last_error: lastError,
        }
      : null,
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

    // Entries waiting for a food or stuck (a cap on how many one person can leave open).
    async countOpen(userId) {
      const [{ n }] = await db('meal_entries')
        .where({ user_id: userId })
        .whereIn('status', ['pending', 'failed'])
        .count('* as n');
      return Number(n);
    },

    // ── background worker (no user scope) ───────────────────────────────────────────────
    // Takes up to `limit` due entries and pushes their next attempt `leaseSeconds` ahead, in the
    // same statement. SKIP LOCKED + the lease mean two workers (or two overlapping ticks) never
    // pick the same entry.
    async claimDue({ limit, now, leaseSeconds }) {
      const lease = new Date(now.getTime() + leaseSeconds * 1000);
      const { rows } = await db.raw(
        `update meal_entries
            set next_attempt_at = ?
          where id in (
            select id from meal_entries
             where status = 'pending' and next_attempt_at <= ?
             order by next_attempt_at
             limit ?
             for update skip locked)
        returning id, user_id, pending_text, meal_type, consumed_on, raw_text, attempts, created_at`,
        [lease, now, limit],
      );
      return rows;
    },

    updateById: (id, fields) =>
      db('meal_entries')
        .where({ id })
        .update({ ...fields, updated_at: db.fn.now() }),

    insertRaw: (rows) => db('meal_entries').insert(rows),
  };
}
