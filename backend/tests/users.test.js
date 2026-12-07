import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, db, insertUser, loginAs, resetDatabase } from './helpers/testApp.js';

const app = buildTestApp();

beforeEach(resetDatabase);
afterAll(async () => {
  await resetDatabase();
  await db.destroy();
});

async function adminToken() {
  const admin = await insertUser({ email: 'admin@example.com', role: 'admin' });
  return loginAs(app, admin);
}

describe('POST /users (admin only)', () => {
  it('lets an admin create a user who can then log in', async () => {
    const token = await adminToken();

    const res = await request(app)
      .post('/users')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Bia', email: 'Bia@Example.com', password: 'password123' });

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ name: 'Bia', email: 'bia@example.com', role: 'user' });
    expect(res.body.user).not.toHaveProperty('password_hash');

    const login = await request(app)
      .post('/auth/login')
      .send({ email: 'bia@example.com', password: 'password123' });
    expect(login.status).toBe(200);
  });

  it('stores only a bcrypt hash, never the password', async () => {
    const token = await adminToken();

    await request(app)
      .post('/users')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Bia', email: 'bia@example.com', password: 'password123' });

    const row = await db('users').where({ email: 'bia@example.com' }).first();
    expect(row.password_hash).not.toContain('password123');
    expect(row.password_hash).toMatch(/^\$2[aby]\$/);
  });

  it('can create another admin', async () => {
    const token = await adminToken();

    const res = await request(app)
      .post('/users')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Co-admin', email: 'co@example.com', password: 'password123', role: 'admin' });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('admin');
  });

  it('rejects a duplicate e-mail with 409', async () => {
    const token = await adminToken();
    const body = { name: 'Bia', email: 'bia@example.com', password: 'password123' };

    await request(app).post('/users').set('Authorization', `Bearer ${token}`).send(body);
    const res = await request(app)
      .post('/users')
      .set('Authorization', `Bearer ${token}`)
      .send(body);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('validates the body (weak password, invalid role)', async () => {
    const token = await adminToken();

    const weak = await request(app)
      .post('/users')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Bia', email: 'bia@example.com', password: '123' });
    const badRole = await request(app)
      .post('/users')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Bia', email: 'bia@example.com', password: 'password123', role: 'root' });

    expect(weak.status).toBe(400);
    expect(badRole.status).toBe(400);
  });

  it('forbids a regular user', async () => {
    const user = await insertUser({ email: 'plain@example.com' });
    const token = await loginAs(app, user);

    const res = await request(app)
      .post('/users')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Bia', email: 'bia@example.com', password: 'password123' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('requires authentication (registration is closed)', async () => {
    const res = await request(app)
      .post('/users')
      .send({ name: 'Bia', email: 'bia@example.com', password: 'password123' });

    expect(res.status).toBe(401);
  });
});

describe('GET /users (admin only)', () => {
  it('lists users without password hashes', async () => {
    const token = await adminToken();
    await insertUser({ email: 'second@example.com' });

    const res = await request(app).get('/users').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.users).toHaveLength(2);
    for (const user of res.body.users) expect(user).not.toHaveProperty('password_hash');
  });

  it('forbids a regular user', async () => {
    const user = await insertUser();
    const token = await loginAs(app, user);

    const res = await request(app).get('/users').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(403);
  });
});
