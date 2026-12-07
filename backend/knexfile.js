import { env } from './src/config/env.js';

// Supabase requires TLS; its pooler certificate chain is not in Node's default store,
// hence rejectUnauthorized: false only when DATABASE_SSL=true.
const connection = env.DATABASE_SSL
  ? { connectionString: env.DATABASE_URL, ssl: { rejectUnauthorized: false } }
  : { connectionString: env.DATABASE_URL };

const base = {
  client: 'pg',
  connection,
  pool: { min: 0, max: 5 },
  migrations: { directory: './migrations' },
  seeds: { directory: './seeds' },
};

export default {
  development: base,
  test: base,
  production: { ...base, pool: { min: 0, max: 10 } },
};
