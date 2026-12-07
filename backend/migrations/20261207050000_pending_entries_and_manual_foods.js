// Phase 6: the Gemini fallback.
//  - meal_entries can now WAIT for a food that the AI could not resolve yet (status "pending"),
//    wait for a quantity (status "needs_quantity") or have given up (status "failed");
//  - foods remember who typed them in by hand (created_by).
//
// States of an entry and what each one must have (enforced below):
//   ready           food snapshot + quantity + kcal_total          (counts in the day total)
//   needs_quantity  food snapshot, but no quantity yet             (waits for the user)
//   pending         pending_text, no food yet                      (the worker retries it)
//   failed          pending_text, no food: the worker gave up      (the user decides)
export async function up(knex) {
  await knex.schema.alterTable('foods', (table) => {
    table.uuid('created_by').references('id').inTable('users').onDelete('SET NULL');
  });

  await knex.schema.alterTable('meal_entries', (table) => {
    table.string('status', 15).notNullable().defaultTo('ready');
    // The prepared text of ONE food as the user typed it, quantity included ("200g de quinoa").
    table.string('pending_text', 300);
    table.timestamp('next_attempt_at', { useTz: true });
    table.integer('attempts').notNullable().defaultTo(0);
    table.string('wait_kind', 20); // rate_limited | quota_exhausted | unavailable | queued
    table.boolean('wait_estimated').notNullable().defaultTo(false);
    table.string('last_error', 60);
  });

  for (const column of ['food_name', 'base_unit', 'kcal_per_100', 'quantity', 'kcal_total']) {
    await knex.raw(`alter table meal_entries alter column ${column} drop not null`);
  }

  await knex.raw(`
    alter table meal_entries
      add constraint meal_entries_status_check
        check (status in ('ready', 'pending', 'needs_quantity', 'failed')),
      add constraint meal_entries_state_check check (
        (status = 'ready'
          and food_name is not null and base_unit is not null and kcal_per_100 is not null
          and quantity is not null and kcal_total is not null)
        or (status = 'needs_quantity'
          and food_name is not null and base_unit is not null and kcal_per_100 is not null
          and quantity is null and kcal_total is null)
        or (status in ('pending', 'failed')
          and pending_text is not null and quantity is null and kcal_total is null)
      )
  `);

  // The worker looks up the entries that are due.
  await knex.raw(
    "create index meal_entries_due_idx on meal_entries (next_attempt_at) where status = 'pending'",
  );
}

export async function down(knex) {
  // Entries that are not "ready" have no food/quantity, so they cannot exist in the old shape.
  await knex.raw("delete from meal_entries where status <> 'ready'");
  await knex.raw('drop index if exists meal_entries_due_idx');
  await knex.raw(`
    alter table meal_entries
      drop constraint if exists meal_entries_state_check,
      drop constraint if exists meal_entries_status_check
  `);
  for (const column of ['food_name', 'base_unit', 'kcal_per_100', 'quantity', 'kcal_total']) {
    await knex.raw(`alter table meal_entries alter column ${column} set not null`);
  }
  await knex.schema.alterTable('meal_entries', (table) => {
    table.dropColumn('last_error');
    table.dropColumn('wait_estimated');
    table.dropColumn('wait_kind');
    table.dropColumn('attempts');
    table.dropColumn('next_attempt_at');
    table.dropColumn('pending_text');
    table.dropColumn('status');
  });
  await knex.schema.alterTable('foods', (table) => {
    table.dropColumn('created_by');
  });
}
