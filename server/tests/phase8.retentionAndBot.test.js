import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.PORT = process.env.PORT || '5000';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/twins_club_test_phase8';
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

const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { Booking } = await import('../src/models/Booking.js');
const { Pitch } = await import('../src/models/Pitch.js');
const { setCloudinaryDestroyTransport } = await import('../src/services/cloudinary.service.js');
const { setTelegramBotMethodTransport } = await import('../src/services/telegram.service.js');
const { cleanupExpiredCloudinaryReceipts } = await import(
  '../src/jobs/cloudinaryCleanup.job.js'
);
const { handleTelegramUpdate } = await import('../src/jobs/telegramBot.job.js');
const { addCalendarDays, getClubTodayDateString } = await import('../src/utils/timeSlots.js');

describe('Phase 8 - Cloudinary 2-Month Receipt Cleanup & Telegram Bot Filtering', () => {
  const todayDate = getClubTodayDateString('Africa/Cairo');
  const futureDate = addCalendarDays(todayDate, 2);

  let pitch;
  const destroyedPublicIds = [];
  const telegramBotCalls = [];

  before(async () => {
    await connectDB();
    await mongoose.connection.db.dropDatabase();
    await Promise.all([Pitch.init(), Booking.init()]);

    setCloudinaryDestroyTransport(async ({ publicId }) => {
      destroyedPublicIds.push(publicId);
      return { deleted: true, result: 'ok' };
    });

    setTelegramBotMethodTransport(async ({ method, payload }) => {
      telegramBotCalls.push({ method, payload });
      return { ok: true, result: { message_id: telegramBotCalls.length } };
    });

    pitch = await Pitch.create({
      name: 'Twins Pitch 1',
      slug: 'twins-pitch-1-phase8',
      type: '5v5',
      dayPricePerHour: 250,
      nightPricePerHour: 300,
      nightStartHour: 18,
      openHour: 8,
      closeHour: 28,
      depositType: 'PERCENTAGE',
      depositValue: 50,
    });
  });

  after(async () => {
    setCloudinaryDestroyTransport(null);
    setTelegramBotMethodTransport(null);
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });

  it('1. Purges Cloudinary receipts older than 60 days while protecting recent and PENDING_ADMIN_REVIEW receipts', async () => {
    destroyedPublicIds.length = 0;

    const now = new Date();
    const sixtyOneDaysAgo = new Date(now.getTime() - 61 * 24 * 60 * 60 * 1000);
    const twentyDaysAgo = new Date(now.getTime() - 20 * 24 * 60 * 60 * 1000);
    const sixtyFiveDaysAgo = new Date(now.getTime() - 65 * 24 * 60 * 60 * 1000);

    const oldConfirmed = await Booking.create({
      bookingCode: 'TC-OLDCONF1',
      pitch: pitch._id,
      customerName: 'Old Confirmed Player',
      customerPhone: '+201010000001',
      date: todayDate,
      startHour: 14,
      durationHours: 1,
      startTime: new Date(now.getTime() - 61 * 24 * 60 * 60 * 1000),
      endTime: new Date(now.getTime() - 61 * 24 * 60 * 60 * 1000 + 3600000),
      startTimeLabel: '14:00',
      endTimeLabel: '15:00',
      totalAmount: 255,
      depositRequired: 130,
      remainingOnSite: 125,
      status: 'CONFIRMED',
      paymentProof: {
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/twins-club/receipts/TC-OLDCONF1.png',
        cloudinaryPublicId: 'twins-club/receipts/TC-OLDCONF1',
        senderPhone: '+201010000001',
        transferReference: 'REF-OLD-1',
        submittedAt: sixtyOneDaysAgo,
      },
    });

    const recentConfirmed = await Booking.create({
      bookingCode: 'TC-RECENT1',
      pitch: pitch._id,
      customerName: 'Recent Player',
      customerPhone: '+201010000002',
      date: todayDate,
      startHour: 15,
      durationHours: 1,
      startTime: new Date(now.getTime() - 20 * 24 * 60 * 60 * 1000),
      endTime: new Date(now.getTime() - 20 * 24 * 60 * 60 * 1000 + 3600000),
      startTimeLabel: '15:00',
      endTimeLabel: '16:00',
      totalAmount: 255,
      depositRequired: 130,
      remainingOnSite: 125,
      status: 'CONFIRMED',
      paymentProof: {
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/twins-club/receipts/TC-RECENT1.png',
        cloudinaryPublicId: 'twins-club/receipts/TC-RECENT1',
        senderPhone: '+201010000002',
        submittedAt: twentyDaysAgo,
      },
    });

    const oldPendingReview = await Booking.create({
      bookingCode: 'TC-OLDPEND1',
      pitch: pitch._id,
      customerName: 'Still Pending Player',
      customerPhone: '+201010000003',
      date: futureDate,
      startHour: 16,
      durationHours: 1,
      startTime: new Date(now.getTime() + 3600000),
      endTime: new Date(now.getTime() + 7200000),
      startTimeLabel: '16:00',
      endTimeLabel: '17:00',
      totalAmount: 255,
      depositRequired: 130,
      remainingOnSite: 125,
      status: 'PENDING_ADMIN_REVIEW',
      paymentProof: {
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/twins-club/receipts/TC-OLDPEND1.png',
        cloudinaryPublicId: 'twins-club/receipts/TC-OLDPEND1',
        senderPhone: '+201010000003',
        submittedAt: sixtyFiveDaysAgo,
      },
    });

    const result = await cleanupExpiredCloudinaryReceipts(now);
    assert.equal(result.skipped, false);
    assert.equal(result.checked, 1);
    assert.equal(result.purged, 1);
    assert.deepEqual(destroyedPublicIds, ['twins-club/receipts/TC-OLDCONF1']);

    const refreshedOld = await Booking.findById(oldConfirmed._id).lean();
    assert.equal(refreshedOld.paymentProof.imageUrl, undefined);
    assert.equal(refreshedOld.paymentProof.cloudinaryPublicId, undefined);
    assert.equal(refreshedOld.paymentProof.transferReference, 'REF-OLD-1');
    assert.ok(refreshedOld.paymentProof.purgedAt);

    const refreshedRecent = await Booking.findById(recentConfirmed._id).lean();
    assert.equal(refreshedRecent.paymentProof.cloudinaryPublicId, 'twins-club/receipts/TC-RECENT1');

    const refreshedPending = await Booking.findById(oldPendingReview._id).lean();
    assert.equal(refreshedPending.paymentProof.cloudinaryPublicId, 'twins-club/receipts/TC-OLDPEND1');
  });

  it('2. Blocks non-admin Telegram chats and renders review/confirmed/today filter views accurately for admin', async () => {
    await Booking.deleteMany({});
    telegramBotCalls.length = 0;

    const now = new Date();
    const todayStart = new Date(now.getTime() + 2 * 3600000);
    const futureStart = new Date(now.getTime() + 48 * 3600000);

    await Booking.create([
      {
        bookingCode: 'TC-REV901',
        pitch: pitch._id,
        customerName: 'Review <Admin> User',
        customerPhone: '+201055551111',
        date: todayDate,
        startHour: 18,
        durationHours: 1,
        startTime: todayStart,
        endTime: new Date(todayStart.getTime() + 3600000),
        startTimeLabel: '18:00',
        endTimeLabel: '19:00',
        totalAmount: 305,
        depositRequired: 155,
        remainingOnSite: 150,
        status: 'PENDING_ADMIN_REVIEW',
        paymentProof: {
          imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/twins-club/receipts/TC-REV901.png',
          senderPhone: '+201055551111',
          submittedAt: now,
        },
      },
      {
        bookingCode: 'TC-CONF902',
        pitch: pitch._id,
        customerName: 'Confirmed Captain',
        customerPhone: '+201066662222',
        date: futureDate,
        startHour: 20,
        durationHours: 2,
        startTime: futureStart,
        endTime: new Date(futureStart.getTime() + 7200000),
        startTimeLabel: '20:00',
        endTimeLabel: '22:00',
        totalAmount: 605,
        depositRequired: 305,
        amountPaid: 305,
        remainingOnSite: 300,
        status: 'CONFIRMED',
      },
      {
        bookingCode: 'TC-EXP903',
        pitch: pitch._id,
        customerName: 'Expired Guest',
        customerPhone: '+201077773333',
        date: todayDate,
        startHour: 22,
        durationHours: 1,
        startTime: todayStart,
        endTime: new Date(todayStart.getTime() + 3600000),
        startTimeLabel: '22:00',
        endTimeLabel: '23:00',
        totalAmount: 305,
        depositRequired: 155,
        remainingOnSite: 150,
        status: 'EXPIRED',
      },
    ]);

    // Unauthorized chat MUST be rejected
    const unauthRes = await handleTelegramUpdate({
      update_id: 1,
      message: {
        chat: { id: 999888777 },
        text: '/review',
      },
    });
    assert.equal(unauthRes.authorized, false);
    assert.equal(unauthRes.handled, false);
    const lastUnauthMsg = telegramBotCalls.at(-1);
    assert.equal(lastUnauthMsg.method, 'sendMessage');
    assert.equal(lastUnauthMsg.payload.chat_id, 999888777);
    assert.ok(!lastUnauthMsg.payload.text.includes('TC-REV901'));

    // Admin inline filter:review
    const reviewRes = await handleTelegramUpdate({
      update_id: 2,
      callback_query: {
        id: 'cb-review-1',
        data: 'filter:review',
        from: { id: 123456789 },
        message: { chat: { id: 123456789 } },
      },
    });
    assert.equal(reviewRes.authorized, true);
    assert.equal(reviewRes.action, 'review');
    assert.equal(reviewRes.count, 1);

    const reviewMsg = telegramBotCalls.find(
      (c) => c.method === 'sendMessage' && String(c.payload.chat_id) === '123456789'
    );
    assert.ok(reviewMsg);
    assert.ok(reviewMsg.payload.text.includes('TC-REV901'));
    assert.ok(reviewMsg.payload.text.includes('Review &lt;Admin&gt; User'));
    assert.ok(!reviewMsg.payload.text.includes('TC-CONF902'));
    assert.ok(!reviewMsg.payload.text.includes('TC-EXP903'));
    assert.ok(reviewMsg.payload.reply_markup?.inline_keyboard?.length >= 2);

    // Admin /confirmed command
    telegramBotCalls.length = 0;
    const confirmedRes = await handleTelegramUpdate({
      update_id: 3,
      message: {
        chat: { id: 123456789 },
        text: '/confirmed',
      },
    });
    assert.equal(confirmedRes.authorized, true);
    assert.equal(confirmedRes.action, 'confirmed');
    assert.equal(confirmedRes.count, 1);
    const confMsg = telegramBotCalls.at(-1);
    assert.ok(confMsg.payload.text.includes('TC-CONF902'));
    assert.ok(!confMsg.payload.text.includes('TC-REV901'));

    // Admin /menu command shows persistent reply keyboard
    telegramBotCalls.length = 0;
    const menuRes = await handleTelegramUpdate({
      update_id: 4,
      message: {
        chat: { id: 123456789 },
        text: '/menu',
      },
    });
    assert.equal(menuRes.action, 'menu');
    assert.ok(telegramBotCalls.at(-1).payload.reply_markup?.keyboard?.length >= 2);
  });
});
