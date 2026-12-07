// Runs once before the whole suite: brings the docker test database to the latest schema.
import { assertLocalDatabase } from './helpers/assertLocalDatabase.js';

export default async function setup() {
  process.env.NODE_ENV = 'test';

  const { env } = await import('../src/config/env.js');
  assertLocalDatabase(env.DATABASE_URL);

  const { default: knex } = await import('knex');
  const { default: knexConfig } = await import('../knexfile.js');

  const db = knex(knexConfig.test);
  try {
    await db.migrate.latest();
  } catch (err) {
    throw new Error(
      `Could not prepare the test database. Is Docker up? Run "npm run db:up".\n${err.message}`,
      { cause: err },
    );
  } finally {
    await db.destroy();
  }
}
