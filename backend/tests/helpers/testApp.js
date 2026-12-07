import bcrypt from 'bcrypt';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db.js';
import { env } from '../../src/config/env.js';
import { assertLocalDatabase } from './assertLocalDatabase.js';

export { db, env };

export function buildTestApp(overrides = {}) {
  return createApp({
    db,
    corsOrigin: env.CORS_ORIGIN,
    auth: {
      jwtSecret: env.JWT_SECRET,
      jwtExpiresIn: env.JWT_EXPIRES_IN,
      bcryptRounds: env.BCRYPT_ROUNDS,
    },
    // High limit so ordinary tests never trip it; the rate-limit test overrides it.
    loginRateLimit: { windowMs: 60_000, limit: 1000 },
    ...overrides,
  });
}

export async function resetDatabase() {
  assertLocalDatabase(env.DATABASE_URL);
  await db.raw('truncate table meal_entries, food_aliases, foods, users restart identity cascade');
}

export async function insertUser({
  name = 'Test User',
  email = 'user@example.com',
  password = 'password123',
  role = 'user',
} = {}) {
  const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
  const [user] = await db('users')
    .insert({ name, email, password_hash: passwordHash, role })
    .returning('*');
  return { ...user, password };
}

export async function loginAs(app, { email, password }) {
  const res = await request(app).post('/auth/login').send({ email, password });
  return res.body.token;
}
