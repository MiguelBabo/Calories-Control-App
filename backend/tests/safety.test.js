import { describe, expect, it } from 'vitest';
import { assertLocalDatabase } from './helpers/assertLocalDatabase.js';

describe('assertLocalDatabase', () => {
  it('accepts the local docker database', () => {
    expect(() =>
      assertLocalDatabase('postgresql://u:p@localhost:5433/calories_test'),
    ).not.toThrow();
    expect(() => assertLocalDatabase('postgresql://u:p@127.0.0.1:5433/db')).not.toThrow();
  });

  it('refuses a remote database such as Supabase', () => {
    expect(() =>
      assertLocalDatabase('postgresql://u:p@aws-0-sa-east-1.pooler.supabase.com:6543/postgres'),
    ).toThrow(/not local/);
  });

  it('refuses an invalid URL', () => {
    expect(() => assertLocalDatabase('not a url')).toThrow(/not a valid URL/);
  });
});
