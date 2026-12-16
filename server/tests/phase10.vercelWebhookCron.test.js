import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.PORT = process.env.PORT || '5000';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/twins_club_test_phase10';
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
process.env.CRON_SECRET = 'test-cron-secret-value-at-least-16-chars';
process.env.TELEGRAM_WEBHOOK_SECRET = 'test_tg_webhook_secret_token_123';

const { app } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { Booking } = await import('../src/models/Booking.js');
const { BookingSlot } = await import('../src/models/BookingSlot.js');
const { Pitch } = await import('../src/models/Pitch.js');
const { setCloudinaryDestroyTransport } = await import('../src/services/cloudinary.service.js');
const {
  setTelegramBotMethodTransport,
  setTelegramTransport,
} = await import('../src/services/telegram.service.js');
const { getClubTodayDateString } = await import('../src/utils/timeSlots.js');

describe('Phase 10 - Vercel Serverless Telegram Webhook & Protected Cron Runner', () => {
  const todayDate = getClubTodayDateString('Africa/Cairo');
  const botCalls = [];
  const sentAdminAlerts = [];
  const destroyedPublicIds = [];
  let pitch;

  before(async () => {
    await connectDB();
    await mongoose.connection.db.dropDatabase();
    await Promise.all([Pitch.init(), Booking.init(), BookingSlot.init()]);

    setTelegramBotMethodTransport(async ({ method, payload }) => {
      botCalls.push({ method, payload });
      return { ok: true, result: { message_id: botCalls.length } };
    });

    setTelegramTransport(async ({ chatId, html }) => {
      sentAdminAlerts.push({ chatId, html });
      return { ok: true, chatId };
    });

    setCloudinaryDestroyTransport(async ({ publicId }) => {
      destroyedPublicIds.push(publicId);
      return { deleted: true, result: 'ok' };
    });

    pitch = await Pitch.create({
      name: 'Vercel Pitch 1',
      slug: 'vercel-pitch-1',
      type: '5v5',
      dayPricePerHour: 250,
      nightPricePerHour: 300,
      nightStartHour: 18,
      openHour: 8,
      closeHour: 26,
      depositType: 'PERCENTAGE',
      depositValue: 50,
    });
  });

  after(async () => {
    setTelegramBotMethodTransport(null);
    setTelegramTransport(null);
    setCloudinaryDestroyTransport(null);
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });

  it('1. Verifies X-Telegram-Bot-Api-Secret-Token and processes /review filter updates via webhook', async () => {
    botCalls.length = 0;

    const now = new Date();
    const startTime = new Date(now.getTime() + 3600000);
    await Booking.create({
      bookingCode: 'TC-WH-REV1',
      pitch: pitch._id,
      customerName: 'Webhook Player',
      customerPhone: '+201012345678',
      date: todayDate,
      startHour: 18,
      durationHours: 1,
      startTime,
      endTime: new Date(startTime.getTime() + 3600000),
      startTimeLabel: '18:00',
      endTimeLabel: '19:00',
      totalAmount: 305,
      depositRequired: 155,
      remainingOnSite: 150,
      status: 'PENDING_ADMIN_REVIEW',
    });

    const badSecretRes = await request(app)
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'wrong_secret')
      .send({ update_id: 1, message: { chat: { id: 123456789 }, text: '/review' } });
    assert.equal(badSecretRes.status, 401);

    const okRes = await request(app)
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', process.env.TELEGRAM_WEBHOOK_SECRET)
      .send({
        update_id: 2,
        callback_query: {
          id: 'cb-wh-1',
          data: 'filter:review',
          from: { id: 123456789 },
          message: { chat: { id: 123456789 } },
        },
      });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.ok, true);
    assert.equal(okRes.body.result.action, 'review');

    const sentMsg = botCalls.find((c) => c.method === 'sendMessage');
    assert.ok(sentMsg);
    assert.ok(sentMsg.payload.text.includes('TC-WH-REV1'));
  });

  it('2. Protects /api/cron/run with CRON_SECRET and executes expired lock release, reminders & Cloudinary purge', async () => {
    sentAdminAlerts.length = 0;
    destroyedPublicIds.length = 0;

    const unauthCron = await request(app).get('/api/cron/run');
    assert.equal(unauthCron.status, 401);

    const badCron = await request(app)
      .post('/api/cron/run')
      .set('Authorization', 'Bearer wrong-secret-token-12345');
    assert.equal(badCron.status, 401);

    const now = new Date();
    const expiredAt = new Date(now.getTime() - 60000);
    const futureSlotStart = new Date(now.getTime() + 15 * 60000);

    const expiredDraft = await Booking.create({
      bookingCode: 'TC-CRON-EXP',
      pitch: pitch._id,
      date: todayDate,
      startHour: 20,
      durationHours: 1,
      startTime: new Date(now.getTime() + 4 * 3600000),
      endTime: new Date(now.getTime() + 5 * 3600000),
      startTimeLabel: '20:00',
      endTimeLabel: '21:00',
      totalAmount: 305,
      depositRequired: 155,
      remainingOnSite: 150,
      status: 'DRAFT_LOCKED',
      lockExpiresAt: expiredAt,
    });
    await BookingSlot.create({
      pitch: pitch._id,
      booking: expiredDraft._id,
      slotStart: expiredDraft.startTime,
      slotEnd: expiredDraft.endTime,
      status: 'DRAFT_LOCKED',
      expiresAt: expiredAt,
    });

    await Booking.create({
      bookingCode: 'TC-CRON-REM',
      pitch: pitch._id,
      customerName: 'Reminder Soon Player',
      customerPhone: '+201055550000',
      date: todayDate,
      startHour: 21,
      durationHours: 1,
      startTime: futureSlotStart,
      endTime: new Date(futureSlotStart.getTime() + 3600000),
      startTimeLabel: '21:00',
      endTimeLabel: '22:00',
      totalAmount: 305,
      depositRequired: 155,
      remainingOnSite: 150,
      status: 'CONFIRMED',
      reminderSent: false,
      paymentProof: {
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/twins-club/receipts/OLD.png',
        cloudinaryPublicId: 'twins-club/receipts/OLD',
        submittedAt: new Date(now.getTime() - 61 * 24 * 60 * 60 * 1000),
      },
    });

    const cronRes = await request(app)
      .get(`/api/cron/run?secret=${encodeURIComponent(process.env.CRON_SECRET)}`);
    assert.equal(cronRes.status, 200);
    assert.equal(cronRes.body.data.expiredLocks.expiredBookings, 1);
    assert.equal(cronRes.body.data.reminders.notified, 1);
    assert.equal(cronRes.body.data.cloudinaryCleanup.purged, 1);
    assert.deepEqual(destroyedPublicIds, ['twins-club/receipts/OLD']);
  });

  it('3. Registers Telegram HTTPS webhook and slash commands via protected /api/telegram/setup-webhook', async () => {
    botCalls.length = 0;

    const denied = await request(app).get('/api/telegram/setup-webhook');
    assert.equal(denied.status, 401);

    const setupRes = await request(app)
      .post('/api/telegram/setup-webhook')
      .set('x-cron-secret', process.env.CRON_SECRET)
      .set('x-forwarded-host', 'twins-club-api.vercel.app');

    assert.equal(setupRes.status, 200);
    assert.equal(
      setupRes.body.data.webhookUrl,
      'https://twins-club-api.vercel.app/api/telegram/webhook'
    );
    assert.equal(setupRes.body.data.commandsRegistered, true);
    assert.ok(botCalls.some((c) => c.method === 'setWebhook'));
    assert.ok(botCalls.some((c) => c.method === 'setMyCommands'));
  });
});
