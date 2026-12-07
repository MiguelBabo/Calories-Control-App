// Organises foods as BASE FOOD + PREPARATION: "Frango, peito, sem pele" with the rows
// cru / cozido / grelhado ... Typing just "frango" picks the default preparation, and a missing
// preparation (e.g. "frito") can be generated for an existing base instead of inventing dishes.
export async function up(knex) {
  await knex.schema.alterTable('foods', (table) => {
    table.string('base_name', 150);
    table.string('preparation', 30);
    table.boolean('is_default').notNullable().defaultTo(false);
    table.index('base_name');
  });

  await knex.raw(`
    alter table foods add constraint foods_preparation_check
      check (preparation is null or preparation in
        ('cru', 'cozido', 'grelhado', 'assado', 'frito', 'refogado', 'à milanesa'))
  `);
  // At most one default preparation per base, enforced by the database.
  await knex.raw(
    'create unique index foods_one_default_per_base on foods (base_name) where is_default',
  );
  // A base cannot have the same preparation twice.
  await knex.raw(
    'create unique index foods_base_preparation_unique on foods (base_name, preparation) where preparation is not null',
  );
}

export async function down(knex) {
  await knex.raw('drop index if exists foods_base_preparation_unique');
  await knex.raw('drop index if exists foods_one_default_per_base');
  await knex.raw('alter table foods drop constraint if exists foods_preparation_check');
  await knex.schema.alterTable('foods', (table) => {
    table.dropIndex('base_name');
    table.dropColumn('is_default');
    table.dropColumn('preparation');
    table.dropColumn('base_name');
  });
}
