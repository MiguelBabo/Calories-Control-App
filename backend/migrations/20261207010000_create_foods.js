export async function up(knex) {
  // Fuzzy search (typos, partial words) is done inside Postgres with trigrams.
  await knex.raw('create extension if not exists pg_trgm');

  await knex.schema.createTable('foods', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('name', 150).notNullable();
    table.string('name_normalized', 150).notNullable().unique();
    table.string('food_type', 10).notNullable().defaultTo('simple');
    table.string('food_group', 40);
    // Energy per 100 g (solids) or per 100 ml (liquids), see base_unit.
    table.decimal('kcal_per_100', 6, 1).notNullable();
    table.string('base_unit', 2).notNullable().defaultTo('g');
    // Typical household measure, only a suggestion: the user types the real quantity.
    table.string('serving_label', 60);
    table.decimal('serving_size', 7, 1);
    table.string('source', 10).notNullable();
    table.string('source_ref', 255);
    table.string('confidence', 10);
    table.boolean('needs_review').notNullable().defaultTo(false);
    table.uuid('reviewed_by').references('id').inTable('users').onDelete('SET NULL');
    table.timestamp('reviewed_at', { useTz: true });
    table.timestamps(true, true);
  });

  await knex.raw(`
    alter table foods
      add constraint foods_food_type_check check (food_type in ('simple', 'composite')),
      add constraint foods_base_unit_check check (base_unit in ('g', 'ml')),
      add constraint foods_source_check check (source in ('taco', 'estimate', 'ai', 'manual', 'admin')),
      add constraint foods_confidence_check check (confidence is null or confidence in ('high', 'medium', 'low')),
      add constraint foods_kcal_check check (kcal_per_100 >= 0 and kcal_per_100 <= 950),
      add constraint foods_serving_check check (serving_size is null or serving_size > 0)
  `);

  await knex.raw(
    'create index foods_name_trgm_idx on foods using gin (name_normalized gin_trgm_ops)',
  );

  await knex.schema.createTable('food_aliases', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('food_id').notNullable().references('id').inTable('foods').onDelete('CASCADE');
    table.string('alias', 150).notNullable();
    table.string('alias_normalized', 150).notNullable().unique();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.index('food_id');
  });

  await knex.raw(
    'create index food_aliases_trgm_idx on food_aliases using gin (alias_normalized gin_trgm_ops)',
  );
}

export async function down(knex) {
  await knex.schema.dropTable('food_aliases');
  await knex.schema.dropTable('foods');
}
