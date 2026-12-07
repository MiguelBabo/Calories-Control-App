export async function up(knex) {
  await knex.schema.createTable('users', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('name', 100).notNullable();
    table.string('email', 255).notNullable().unique();
    table.string('password_hash', 100).notNullable();
    table.string('role', 10).notNullable().defaultTo('user');
    table.timestamps(true, true);
  });

  await knex.raw(
    `alter table users add constraint users_role_check check (role in ('user', 'admin'))`,
  );
}

export async function down(knex) {
  await knex.schema.dropTable('users');
}
