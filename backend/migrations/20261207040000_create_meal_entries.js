// What a person ate. Each entry is a SNAPSHOT: it keeps the food's name, unit and energy as they
// were when it was logged, so the history does not change when an admin later corrects a food,
// and it survives that food being deleted (food_id becomes null, the name stays).
export async function up(knex) {
  await knex.schema.createTable('meal_entries', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    table.uuid('food_id').references('id').inTable('foods').onDelete('SET NULL');
    table.string('food_name', 150).notNullable();
    table.string('base_unit', 2).notNullable();
    table.decimal('kcal_per_100', 6, 1).notNullable();
    // Always in the food's base unit (g or ml).
    table.decimal('quantity', 8, 1).notNullable();
    table.decimal('kcal_total', 8, 1).notNullable();
    table.string('meal_type', 15).notNullable();
    table.date('consumed_on').notNullable();
    table.string('raw_text', 300);
    // Order inside one request (the rows of one insert share the same created_at).
    table.integer('position').notNullable().defaultTo(0);
    table.timestamps(true, true);

    table.index(['user_id', 'consumed_on']);
    table.index('food_id');
  });

  await knex.raw(`
    alter table meal_entries
      add constraint meal_entries_base_unit_check check (base_unit in ('g', 'ml')),
      add constraint meal_entries_meal_type_check
        check (meal_type in ('cafe_da_manha', 'almoco', 'lanche', 'jantar', 'ceia')),
      add constraint meal_entries_quantity_check check (quantity > 0 and quantity <= 10000),
      add constraint meal_entries_kcal_check check (kcal_per_100 >= 0 and kcal_total >= 0)
  `);
}

export async function down(knex) {
  await knex.schema.dropTable('meal_entries');
}
