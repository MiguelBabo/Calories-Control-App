import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, db, env, insertUser, loginAs, resetDatabase } from './helpers/testApp.js';

const app = buildTestApp();

beforeEach(resetDatabase);
afterAll(async () => {
  await resetDatabase();
  await db.destroy();
});

describe('POST /auth/login', () => {
  it('returns a token and the public user on valid credentials', async () => {
    const user = await insertUser({ email: 'ana@example.com', name: 'Ana' });

    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'ana@example.com', password: user.password });

    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ id: user.id, name: 'Ana', email: 'ana@example.com' });
    expect(res.body.user).not.toHaveProperty('password_hash');
  });

  it('upgrades a weaker bcrypt hash to the configured cost on login', async () => {
    const user = await insertUser({ email: 'ana@example.com' }); // stored with test cost (4)
    const stronger = buildTestApp({
      auth: { jwtSecret: env.JWT_SECRET, jwtExpiresIn: '1h', bcryptRounds: 6 },
    });

    const res = await request(stronger)
      .post('/auth/login')
      .send({ email: 'ana@example.com', password: user.password });
    expect(res.status).toBe(200);

    const row = await db('users').where({ id: user.id }).first();
    expect(row.password_hash).toMatch(/^\$2[aby]\$06\$/);

    const again = await request(stronger)
      .post('/auth/login')
      .send({ email: 'ana@example.com', password: user.password });
    expect(again.status).toBe(200);
  });

  it('is case-insensitive and trims the e-mail', async () => {
    const user = await insertUser({ email: 'ana@example.com' });

    const res = await request(app)
      .post('/auth/login')
      .send({ email: '  ANA@Example.com ', password: user.password });

    expect(res.status).toBe(200);
  });

  it('rejects a wrong password and an unknown e-mail with the same response', async () => {
    await insertUser({ email: 'ana@example.com' });

    const wrongPassword = await request(app)
      .post('/auth/login')
      .send({ email: 'ana@example.com', password: 'wrong-password' });
    const unknownEmail = await request(app)
      .post('/auth/login')
      .send({ email: 'ghost@example.com', password: 'whatever123' });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
    expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('validates the body', async () => {
    const res = await request(app).post('/auth/login').send({ email: 'not-an-email' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('blocks brute force after the attempt limit', async () => {
    const limited = buildTestApp({ loginRateLimit: { windowMs: 60_000, limit: 3 } });
    const attempt = () =>
      request(limited).post('/auth/login').send({ email: 'ana@example.com', password: 'nope' });

    for (let i = 0; i < 3; i += 1) expect((await attempt()).status).toBe(401);

    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('TOO_MANY_ATTEMPTS');
  });
});

describe('POST /auth/register', () => {
  const body = { name: 'Bia', email: 'Bia@Example.com ', password: 'senha-segura-1' };

  it('creates a regular user and returns a working token', async () => {
    const res = await request(app).post('/auth/register').send(body);

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ name: 'Bia', email: 'bia@example.com', role: 'user' });
    expect(res.body.user.password_hash).toBeUndefined();

    const me = await request(app).get('/auth/me').set('Authorization', `Bearer ${res.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('bia@example.com');
    await request(app)
      .post('/auth/login')
      .send({ email: 'bia@example.com', password: body.password })
      .expect(200);
  });

  it('never lets the client choose the role', async () => {
    const res = await request(app)
      .post('/auth/register')
      .send({ ...body, role: 'admin' });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('user');
    const row = await db('users').where({ email: 'bia@example.com' }).first();
    expect(row.role).toBe('user');
  });

  it('rejects a repeated e-mail with 409', async () => {
    await request(app).post('/auth/register').send(body).expect(201);
    const res = await request(app).post('/auth/register').send(body);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('validates the body (weak password, bad e-mail, empty name)', async () => {
    for (const bad of [
      { ...body, password: '123' },
      { ...body, email: 'x' },
      { ...body, name: ' ' },
    ]) {
      const res = await request(app).post('/auth/register').send(bad);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('is rate limited per IP', async () => {
    const limited = buildTestApp({ loginRateLimit: { windowMs: 60_000, limit: 2 } });
    const attempt = (i) =>
      request(limited)
        .post('/auth/register')
        .send({ ...body, email: `u${i}@example.com` });

    expect((await attempt(1)).status).toBe(201);
    expect((await attempt(2)).status).toBe(201);
    expect((await attempt(3)).status).toBe(429);
  });
});

describe('GET /auth/me', () => {
  it('returns the logged user', async () => {
    const user = await insertUser({ role: 'admin' });
    const token = await loginAs(app, user);

    const res = await request(app).get('/auth/me').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: user.id, role: 'admin' });
    expect(res.body.user).not.toHaveProperty('password_hash');
  });

  it('requires a token', async () => {
    const res = await request(app).get('/auth/me');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects a malformed token', async () => {
    const res = await request(app).get('/auth/me').set('Authorization', 'Bearer garbage');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  it('rejects an expired token', async () => {
    const user = await insertUser();
    const token = jwt.sign({ role: user.role }, env.JWT_SECRET, {
      subject: user.id,
      expiresIn: -10,
    });

    const res = await request(app).get('/auth/me').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(401);
  });

  it('rejects a token signed with another secret', async () => {
    const user = await insertUser();
    const token = jwt.sign({ role: 'admin' }, 'another-secret-with-more-than-32-characters', {
      subject: user.id,
    });

    const res = await request(app).get('/auth/me').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(401);
  });

  it('rejects an unsigned token (alg none)', async () => {
    const user = await insertUser();
    const token = jwt.sign({ role: 'admin' }, '', { algorithm: 'none', subject: user.id });

    const res = await request(app).get('/auth/me').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(401);
  });

  it('stops working when the user is removed', async () => {
    const user = await insertUser();
    const token = await loginAs(app, user);
    await db('users').where({ id: user.id }).del();

    const res = await request(app).get('/auth/me').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(401);
  });

  it('uses the CURRENT role from the database, not the one inside the token', async () => {
    const user = await insertUser({ role: 'admin' });
    const token = await loginAs(app, user);
    await db('users').where({ id: user.id }).update({ role: 'user' });

    const res = await request(app).get('/users').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(403);
  });
});

describe('PATCH /auth/password', () => {
  it('changes the password when the current one is correct', async () => {
    const user = await insertUser({ email: 'ana@example.com' });
    const token = await loginAs(app, user);

    const res = await request(app)
      .patch('/auth/password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: user.password, newPassword: 'new-password-456' });

    expect(res.status).toBe(204);

    const oldLogin = await request(app)
      .post('/auth/login')
      .send({ email: 'ana@example.com', password: user.password });
    const newLogin = await request(app)
      .post('/auth/login')
      .send({ email: 'ana@example.com', password: 'new-password-456' });
    expect(oldLogin.status).toBe(401);
    expect(newLogin.status).toBe(200);
  });

  it('rejects a wrong current password', async () => {
    const user = await insertUser();
    const token = await loginAs(app, user);

    const res = await request(app)
      .patch('/auth/password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'not-my-password', newPassword: 'new-password-456' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('WRONG_PASSWORD');
  });

  it('rejects a weak new password', async () => {
    const user = await insertUser();
    const token = await loginAs(app, user);

    const res = await request(app)
      .patch('/auth/password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: user.password, newPassword: 'short' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
