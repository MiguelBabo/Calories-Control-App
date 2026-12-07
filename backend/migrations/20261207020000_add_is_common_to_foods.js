// Marks the foods people eat every day (the hand-curated seed). Search ranks them above the rest
// of the TACO table (raw ingredients, regional items), which is now fully loaded.
export async function up(knex) {
  await knex.schema.alterTable('foods', (table) => {
    table.boolean('is_common').notNullable().defaultTo(false);
  });
}

export async function down(knex) {
  await knex.schema.alterTable('foods', (table) => {
    table.dropColumn('is_common');
  });
}
