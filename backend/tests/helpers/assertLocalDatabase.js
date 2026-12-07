const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

// The suite truncates tables. A real DATABASE_URL (e.g. Supabase) in .env.test would wipe real
// data, so tests refuse to run against anything that is not the local docker database.
export function assertLocalDatabase(databaseUrl) {
  let host;
  try {
    host = new URL(databaseUrl).hostname;
  } catch {
    throw new Error('Refusing to run tests: DATABASE_URL is not a valid URL.');
  }

  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `Refusing to run tests: DATABASE_URL host "${host}" is not local. ` +
        'Tests truncate tables and must only run against the docker test database (.env.test).',
    );
  }
}
