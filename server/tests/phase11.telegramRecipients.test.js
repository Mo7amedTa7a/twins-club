import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.PORT = process.env.PORT || '5000';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/twins_club_test_phase11';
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
process.env.CLUB_TIMEZONE = 'Africa/Cairo';

const { app } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { Booking } = await import('../src/models/Booking.js');
const { Pitch } = await import('../src/models/Pitch.js');
const { PlatformSettings } = await import('../src/models/PlatformSettings.js');
const { User } = await import('../src/models/User.js');
const { handleTelegramUpdate } = await import('../src/jobs/telegramBot.job.js');
const {
  invalidateTelegramRecipientsCache,
  sendTelegramToAdmins,
  setTelegramBotMethodTransport,
  setTelegramTransport,
} = await import('../src/services/telegram.service.js');

describe('Phase 11 - Dynamic Telegram Bot Recipients Managed by Super Admin', () => {
  let superAdminToken;
  let clubAdminToken;
  const adminAlerts = [];
  const botReplies = [];

  before(async () => {
    await connectDB();
    await mongoose.connection.db.dropDatabase();
    await Promise.all([User.init(), Pitch.init(), Booking.init(), PlatformSettings.init()]);
    invalidateTelegramRecipientsCache();

    setTelegramTransport(async ({ chatId, html }) => {
      adminAlerts.push({ chatId, html });
      return { ok: true, chatId };
    });

    setTelegramBotMethodTransport(async ({ method, payload }) => {
      botReplies.push({ method, payload });
      return { ok: true, result: { message_id: botReplies.length } };
    });

    const sa = await request(app).post('/api/auth/register').send({
      name: 'Platform Owner',
      phone: '+201153300001',
      password: 'Password123',
    });
    assert.equal(sa.status, 201);
    await User.updateOne(
      { _id: sa.body.data.user.id },
      { $set: { role: 'super_admin', isVerified: true } }
    );
    superAdminToken = sa.body.data.accessToken;

    const adm = await request(app).post('/api/auth/register').send({
      name: 'Club Admin',
      phone: '+201067320002',
      password: 'Password123',
    });
    assert.equal(adm.status, 201);
    await User.updateOne(
      { _id: adm.body.data.user.id },
      { $set: { role: 'admin', isVerified: true } }
    );
    clubAdminToken = adm.body.data.accessToken;
  });

  after(async () => {
    setTelegramTransport(null);
    setTelegramBotMethodTransport(null);
    invalidateTelegramRecipientsCache();
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });

  it('1. Enforces strict super_admin RBAC and hides recipients from public settings', async () => {
    const adminDenied = await request(app)
      .post('/api/super-admin/telegram-recipients')
      .set('Authorization', `Bearer ${clubAdminToken}`)
      .send({ chatId: '987654321', name: 'Pitch Owner' });
    assert.equal(adminDenied.status, 403);

    const publicRes = await request(app).get('/api/settings/public');
    assert.equal(publicRes.status, 200);
    assert.equal(publicRes.body.data.settings.telegramRecipients, undefined);
    assert.equal(publicRes.body.data.envAdminChatIds, undefined);
  });

  it('2. Allows Super Admin to add/toggle/delete a pitch owner on the bot and shares notifications + filter access immediately', async () => {
    adminAlerts.length = 0;
    botReplies.length = 0;

    // Unknown user /start receives their Chat ID so they can send it to Super Admin
    const unknownRes = await handleTelegramUpdate({
      update_id: 100,
      message: { chat: { id: 555555555 }, text: '/start' },
    });
    assert.equal(unknownRes.authorized, false);
    const onboardingHint = botReplies.at(-1);
    assert.ok(onboardingHint.payload.text.includes('<code>555555555</code>'));

    // Super Admin adds Pitch Owner
    const addRes = await request(app)
      .post('/api/super-admin/telegram-recipients')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        chatId: '987654321',
        name: 'Hajj Ahmed',
        roleLabel: 'صاحب الملعب',
        sendWelcome: true,
      });
    assert.equal(addRes.status, 201);
    assert.equal(addRes.body.data.settings.telegramRecipients.length, 1);
    assert.equal(addRes.body.data.settings.telegramRecipients[0].chatId, '987654321');
    assert.ok(adminAlerts.some((a) => a.chatId === '987654321' && a.html.includes('Hajj Ahmed')));

    // Broadcast goes to BOTH primary env admin (123456789) and added Pitch Owner (987654321)
    adminAlerts.length = 0;
    const broadcast = await sendTelegramToAdmins('<b>Test Broadcast</b>');
    assert.equal(broadcast.sentCount, 2);
    assert.deepEqual(broadcast.succeeded.sort(), ['123456789', '987654321']);

    // Added Pitch Owner can now filter bookings on the bot
    botReplies.length = 0;
    const ownerFilterRes = await handleTelegramUpdate({
      update_id: 101,
      message: { chat: { id: 987654321 }, text: '/review' },
    });
    assert.equal(ownerFilterRes.authorized, true);
    assert.equal(ownerFilterRes.action, 'review');

    // Super Admin disables Pitch Owner -> immediately stops notifications & revokes bot access
    const pauseRes = await request(app)
      .patch('/api/super-admin/telegram-recipients/987654321')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ isActive: false });
    assert.equal(pauseRes.status, 200);
    assert.equal(pauseRes.body.data.settings.telegramRecipients[0].isActive, false);

    adminAlerts.length = 0;
    const afterPauseBroadcast = await sendTelegramToAdmins('<b>Only Primary Admin</b>');
    assert.equal(afterPauseBroadcast.sentCount, 1);
    assert.deepEqual(afterPauseBroadcast.succeeded, ['123456789']);

    const revokedCmd = await handleTelegramUpdate({
      update_id: 102,
      message: { chat: { id: 987654321 }, text: '/review' },
    });
    assert.equal(revokedCmd.authorized, false);

    // Super Admin deletes recipient cleanly
    const delRes = await request(app)
      .delete('/api/super-admin/telegram-recipients/987654321')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.data.settings.telegramRecipients.length, 0);
  });
});
