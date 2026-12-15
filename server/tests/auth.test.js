import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';

// Configure test environment BEFORE dynamically importing app/config
process.env.NODE_ENV = 'test';
process.env.PORT = process.env.PORT || '5000';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/twins_club_test';
process.env.CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';
process.env.JWT_SECRET =
  process.env.JWT_SECRET ||
  'test-access-secret-minimum-32-characters-long-1111111111111111';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ||
  'test-refresh-secret-minimum-32-characters-long-2222222222222222';
process.env.TELEGRAM_BOT_TOKEN = '123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
process.env.TELEGRAM_ADMIN_CHAT_ID = '123456789';
process.env.PAYMENT_WEBHOOK_SECRET =
  process.env.PAYMENT_WEBHOOK_SECRET ||
  'test-payment-webhook-secret-minimum-32-chars-3333333333333333';

const { app } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { User } = await import('../src/models/User.js');
const { authenticate } = await import('../src/middlewares/authenticate.js');
const { authorize } = await import('../src/middlewares/authorize.js');
const { errorHandler } = await import('../src/middlewares/errorHandler.js');

function extractCookiePair(setCookieHeader, cookieName) {
  assert.ok(Array.isArray(setCookieHeader), 'Expected set-cookie header array');
  const raw = setCookieHeader.find((c) => c.startsWith(`${cookieName}=`));
  assert.ok(raw, `Expected ${cookieName} cookie in set-cookie`);
  return { raw, pair: raw.split(';')[0] };
}

describe('Phase 1 - Foundation & Auth API', () => {
  before(async () => {
    await connectDB();
    await mongoose.connection.db.dropDatabase();
    await User.init();
  });

  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });

  const testUser = {
    name: 'Ahmed Hassan',
    phone: '+201012345678',
    email: 'ahmed@example.com',
    password: 'Password123',
  };

  let accessToken;
  let refreshCookiePair;

  it('1. GET /api/health returns 200 and connected db state', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.db, 'connected');
    assert.equal(typeof res.body.uptime, 'number');
    assert.ok(res.body.timestamp);
  });

  it('2. POST /api/auth/register creates customer, hashes password with bcrypt >=12, and sets HttpOnly SameSite=Strict cookie', async () => {
    const res = await request(app).post('/api/auth/register').send(testUser);
    assert.equal(res.status, 201);
    assert.equal(res.body.status, 'success');
    assert.ok(res.body.data.accessToken);
    assert.equal(res.body.data.user.role, 'customer');
    assert.equal(res.body.data.user.phone, testUser.phone);
    assert.equal(res.body.data.user.passwordHash, undefined);
    assert.equal(res.body.data.user.refreshToken, undefined);

    const { raw, pair } = extractCookiePair(res.headers['set-cookie'], 'refreshToken');
    assert.match(raw, /HttpOnly/i);
    assert.match(raw, /SameSite=Strict/i);
    assert.match(raw, /Path=\/api\/auth/i);

    const dbUser = await User.findOne({ phone: testUser.phone }).select('+passwordHash +refreshToken');
    assert.ok(dbUser);
    assert.match(dbUser.passwordHash, /^\$2[aby]\$12\$/);
    assert.ok(dbUser.refreshToken);
    assert.notEqual(dbUser.refreshToken, pair.split('=')[1]);

    accessToken = res.body.data.accessToken;
    refreshCookiePair = pair;
  });

  it('3. POST /api/auth/register rejects unknown fields like role=admin with 400', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Mallory',
      phone: '+201099999999',
      password: 'Password123',
      role: 'admin',
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.status, 'fail');
  });

  it('4. POST /api/auth/register rejects duplicate phone with 409', async () => {
    const res = await request(app).post('/api/auth/register').send(testUser);
    assert.equal(res.status, 409);
    assert.equal(res.body.status, 'fail');
  });

  it('5. POST /api/auth/login rejects wrong password (401) and NoSQL injection object (400)', async () => {
    const wrongPass = await request(app).post('/api/auth/login').send({
      phone: testUser.phone,
      password: 'WrongPassword1',
    });
    assert.equal(wrongPass.status, 401);

    const noSql = await request(app).post('/api/auth/login').send({
      phone: { $gt: '' },
      password: 'Password123',
    });
    assert.equal(noSql.status, 400);
  });

  it('6. POST /api/auth/login succeeds and GET /api/auth/me enforces Bearer auth', async () => {
    const unauth = await request(app).get('/api/auth/me');
    assert.equal(unauth.status, 401);

    const loginRes = await request(app).post('/api/auth/login').send({
      phone: testUser.phone,
      password: testUser.password,
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.data.accessToken);

    const { pair } = extractCookiePair(loginRes.headers['set-cookie'], 'refreshToken');
    accessToken = loginRes.body.data.accessToken;
    refreshCookiePair = pair;

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.data.user.phone, testUser.phone);
    assert.match(meRes.body.data.user.memberCode, /^TCU-[A-Z0-9]{6}$/);
    assert.equal(meRes.body.data.user.passwordHash, undefined);

    // PATCH /api/auth/me updates allowed profile fields and rejects tampered role/points
    const tamperMe = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Hacker', role: 'super_admin' });
    assert.equal(tamperMe.status, 400);

    const patchMe = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Ahmed Updated', email: 'ahmed.updated@example.com' });
    assert.equal(patchMe.status, 200);
    assert.equal(patchMe.body.data.user.name, 'Ahmed Updated');
    assert.equal(patchMe.body.data.user.email, 'ahmed.updated@example.com');
  });

  it('7. POST /api/auth/refresh rotates refresh token and revokes session on reuse', async () => {
    const oldCookiePair = refreshCookiePair;

    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [oldCookiePair]);
    assert.equal(refreshRes.status, 200);
    assert.ok(refreshRes.body.data.accessToken);

    const { pair: newCookiePair } = extractCookiePair(
      refreshRes.headers['set-cookie'],
      'refreshToken'
    );
    assert.notEqual(newCookiePair, oldCookiePair);

    // Replaying the OLD cookie must fail AND revoke the current session
    const replayRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [oldCookiePair]);
    assert.equal(replayRes.status, 401);

    // Even the NEW cookie must now fail because reuse revoked the session
    const revokedNewRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [newCookiePair]);
    assert.equal(revokedNewRes.status, 401);
  });

  it('8. POST /api/auth/logout clears cookie and invalidates refresh token', async () => {
    const loginRes = await request(app).post('/api/auth/login').send({
      phone: testUser.phone,
      password: testUser.password,
    });
    assert.equal(loginRes.status, 200);
    const { pair } = extractCookiePair(loginRes.headers['set-cookie'], 'refreshToken');
    accessToken = loginRes.body.data.accessToken;

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', [pair]);
    assert.equal(logoutRes.status, 204);

    const { raw: clearedRaw } = extractCookiePair(logoutRes.headers['set-cookie'], 'refreshToken');
    assert.match(clearedRaw, /refreshToken=;/);

    const refreshAfterLogout = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [pair]);
    assert.equal(refreshAfterLogout.status, 401);
  });

  it('9. authorize("admin") enforces DB role (403 for customer, 200 after promotion)', async () => {
    const miniApp = express();
    miniApp.get('/admin-only', authenticate, authorize('admin'), (req, res) => {
      res.status(200).json({ status: 'success', role: req.user.role });
    });
    miniApp.use(errorHandler);

    const denied = await request(miniApp)
      .get('/admin-only')
      .set('Authorization', `Bearer ${accessToken}`);
    assert.equal(denied.status, 403);

    await User.updateOne({ phone: testUser.phone }, { $set: { role: 'admin' } });

    const allowed = await request(miniApp)
      .get('/admin-only')
      .set('Authorization', `Bearer ${accessToken}`);
    assert.equal(allowed.status, 200);
    assert.equal(allowed.body.role, 'admin');
  });
});
