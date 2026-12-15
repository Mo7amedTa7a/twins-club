import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.PORT = process.env.PORT || '5000';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/twins_club_test_phase7';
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
process.env.LOCK_TTL_MINUTES = '10';
process.env.MAX_ACTIVE_LOCKS_PER_USER = '2';

const { app } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { Booking } = await import('../src/models/Booking.js');
const { BookingSlot } = await import('../src/models/BookingSlot.js');
const { Pitch } = await import('../src/models/Pitch.js');
const { PlatformSettings } = await import('../src/models/PlatformSettings.js');
const { Transaction } = await import('../src/models/Transaction.js');
const { User } = await import('../src/models/User.js');
const { setCloudinaryTransport } = await import('../src/services/cloudinary.service.js');
const { setTelegramTransport } = await import('../src/services/telegram.service.js');
const { getClubTodayDateString } = await import('../src/utils/timeSlots.js');

// Minimal valid 1x1 PNG binary (>32 bytes)
const VALID_PNG_BASE64 =
  'data:image/png;base64,' +
  Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
    'hex'
  ).toString('base64');

function addDaysToDateStr(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

describe('Phase 7 - 10-Minute Cash Draft Lock, Proof Upload, Telegram Review & Expiry', () => {
  const todayDate = getClubTodayDateString('Africa/Cairo');
  const futureDate = addDaysToDateStr(todayDate, 3);

  let adminToken;
  let customerToken;
  let otherCustomerToken;
  let pitch;
  const sentTelegramMessages = [];

  before(async () => {
    await connectDB();
    await mongoose.connection.db.dropDatabase();
    await Promise.all([
      User.init(),
      Pitch.init(),
      Booking.init(),
      BookingSlot.init(),
      PlatformSettings.init(),
      Transaction.init(),
    ]);

    setCloudinaryTransport(async ({ bookingCode, folder }) => ({
      imageUrl: `https://res.cloudinary.com/twins-club/image/upload/v1/${folder}/${bookingCode}.png`,
      publicId: `${folder}/${bookingCode}`,
    }));

    setTelegramTransport(async ({ chatId, html, imageDataUrl }) => {
      sentTelegramMessages.push({ chatId, html, imageDataUrl });
      return { ok: true };
    });

    const adm = await request(app).post('/api/auth/register').send({
      name: 'Cash Admin',
      phone: '+201099000001',
      password: 'Password123',
    });
    assert.equal(adm.status, 201);
    await User.updateOne({ phone: '+201099000001' }, { $set: { role: 'admin', isVerified: true } });
    adminToken = adm.body.data.accessToken;

    const c1 = await request(app).post('/api/auth/register').send({
      name: 'Player Cash',
      phone: '+201011000002',
      password: 'Password123',
    });
    assert.equal(c1.status, 201);
    customerToken = c1.body.data.accessToken;

    const c2 = await request(app).post('/api/auth/register').send({
      name: 'Other Player',
      phone: '+201022000003',
      password: 'Password123',
    });
    assert.equal(c2.status, 201);
    otherCustomerToken = c2.body.data.accessToken;

    const pRes = await request(app)
      .post('/api/pitches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Cash Test Pitch',
        type: '5v5',
        openHour: 8,
        closeHour: 24,
        nightStartHour: 18,
        dayPricePerHour: 300,
        nightPricePerHour: 400,
        depositType: 'PERCENTAGE',
        depositValue: 50,
      });
    assert.equal(pRes.status, 201);
    pitch = pRes.body.data.pitch;
  });

  after(async () => {
    setCloudinaryTransport(null);
    setTelegramTransport(null);
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });

  it('1. Atomically creates a 10-minute DRAFT_LOCKED hold blocking other players and rejects invalid proof files', async () => {
    sentTelegramMessages.length = 0;

    // Guest or user clicks booking button -> enters 10-min cash lock
    const draftRes = await request(app)
      .post('/api/bookings/draft-lock')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pitchId: pitch.id,
        date: futureDate,
        startTime: '18:00',
        durationHours: 1,
      });

    assert.equal(draftRes.status, 201);
    const { booking, draftToken, lockExpiresAt, cashWalletNumber } = draftRes.body.data;
    assert.equal(booking.status, 'DRAFT_LOCKED');
    assert.ok(draftToken);
    assert.ok(lockExpiresAt);
    assert.equal(cashWalletNumber, '01067325586');
    assert.equal(booking.depositRequired, 205); // 50% of 400 + 5 EGP fee

    // No Telegram spam before proof is actually submitted
    assert.equal(sentTelegramMessages.length, 0);

    // Public availability shows slot as DRAFT_LOCKED (cannot be picked)
    const availRes = await request(app).get(
      `/api/pitches/${pitch.id}/availability?date=${futureDate}`
    );
    assert.equal(availRes.status, 200);
    const slot18 = availRes.body.data.slots.find((s) => s.startHour === 18);
    assert.equal(slot18.status, 'DRAFT_LOCKED');

    // Overlapping user gets 409 conflict during the 10-minute hold
    const conflictRes = await request(app)
      .post('/api/bookings/draft-lock')
      .set('Authorization', `Bearer ${otherCustomerToken}`)
      .send({
        pitchId: pitch.id,
        date: futureDate,
        startTime: '18:00',
        durationHours: 1,
      });
    assert.equal(conflictRes.status, 409);

    // Other user cannot inspect this draft lock (403)
    const forbiddenGet = await request(app)
      .get(`/api/bookings/draft/${booking.bookingCode}`)
      .set('Authorization', `Bearer ${otherCustomerToken}`);
    assert.equal(forbiddenGet.status, 403);

    // Spoofed/non-PNG receipt image is rejected with 400 (magic-byte check)
    const spoofedProof = await request(app)
      .post(`/api/bookings/draft/${booking.bookingCode}/submit-proof`)
      .set('Authorization', `Bearer ${customerToken}`)
      .set('x-draft-token', draftToken)
      .send({
        customerName: 'Player Cash',
        customerPhone: '+201011000002',
        senderPhone: '+201055551111',
        receiptImage: `data:image/png;base64,${Buffer.from('not-a-real-png-at-all-svg-xss-attempt').toString('base64')}`,
      });
    assert.equal(spoofedProof.status, 400);

    // Missing senderPhone must also be rejected with 400
    const missingSenderProof = await request(app)
      .post(`/api/bookings/draft/${booking.bookingCode}/submit-proof`)
      .set('Authorization', `Bearer ${customerToken}`)
      .set('x-draft-token', draftToken)
      .send({
        customerName: 'Player Cash',
        customerPhone: '+201011000002',
        receiptImage: VALID_PNG_BASE64,
      });
    assert.equal(missingSenderProof.status, 400);

    // Submit valid receipt proof -> transitions to PENDING_ADMIN_REVIEW & fires Telegram alert
    const submitRes = await request(app)
      .post(`/api/bookings/draft/${booking.bookingCode}/submit-proof`)
      .set('Authorization', `Bearer ${customerToken}`)
      .set('x-draft-token', draftToken)
      .send({
        customerName: 'Player <Cash>',
        customerPhone: '+201011000002',
        senderPhone: '+201055551111',
        transferReference: 'TX-9988',
        fileName: 'vodafone-receipt.png',
        receiptImage: VALID_PNG_BASE64,
      });

    assert.equal(submitRes.status, 200);
    const updated = submitRes.body.data.booking;
    assert.equal(updated.status, 'PENDING_ADMIN_REVIEW');
    assert.equal(updated.paymentProof.cashNumberUsed, '01067325586');
    assert.equal(updated.paymentProof.senderPhone, '+201055551111');
    assert.equal(updated.paymentProof.transferReference, 'TX-9988');
    assert.equal(
      updated.paymentProof.imageUrl,
      `https://res.cloudinary.com/twins-club/image/upload/v1/twins-club/receipts/${booking.bookingCode}.png`
    );
    assert.equal(
      updated.paymentProof.cloudinaryPublicId,
      `twins-club/receipts/${booking.bookingCode}`
    );
    assert.equal(updated.paymentProof.imageDataUrl, undefined);

    // Immediate Telegram alert sent with escaped HTML + receipt photo asking admin to check transfer
    assert.equal(sentTelegramMessages.length, 1);
    assert.ok(sentTelegramMessages[0].html.includes(booking.bookingCode));
    assert.ok(sentTelegramMessages[0].html.includes('Player &lt;Cash&gt;'));
    assert.ok(sentTelegramMessages[0].html.includes('01067325586'));
    assert.ok(sentTelegramMessages[0].imageDataUrl.startsWith('data:image/png;base64,'));

    // Public lookup hides paymentProof and phone PII
    const publicLookup = await request(app)
      .post('/api/bookings/lookup')
      .send({ bookingCode: booking.bookingCode });
    assert.equal(publicLookup.status, 200);
    assert.equal(publicLookup.body.data.booking.paymentProof, undefined);
    assert.equal(publicLookup.body.data.booking.customerPhone, undefined);

    // Admin list shows booking with Cloudinary imageUrl & approves -> CONFIRMED + points + ledger
    const adminList = await request(app)
      .get('/api/bookings/admin?status=PENDING_ADMIN_REVIEW')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminList.status, 200);
    assert.equal(adminList.body.data.reviewCount, 1);
    const targetAdminRow = adminList.body.data.bookings.find(
      (b) => b.bookingCode === booking.bookingCode
    );
    assert.ok(targetAdminRow?.paymentProof?.imageUrl?.startsWith('https://res.cloudinary.com/'));

    const confirmRes = await request(app)
      .patch(`/api/bookings/admin/${booking.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: 'CONFIRMED',
        depositPaid: updated.depositRequired,
        paymentMethod: 'WALLET',
      });
    assert.equal(confirmRes.status, 200);
    assert.equal(confirmRes.body.data.booking.status, 'CONFIRMED');
    assert.equal(confirmRes.body.data.booking.loyaltyPointsAwarded, true);
  });

  it('2. Admin rejecting a PENDING_ADMIN_REVIEW booking sets REJECTED and immediately frees the slot', async () => {
    const draftRes = await request(app)
      .post('/api/bookings/draft-lock')
      .send({
        pitchId: pitch.id,
        date: futureDate,
        startTime: '19:00',
        durationHours: 1,
      });
    assert.equal(draftRes.status, 201);
    const { booking, draftToken } = draftRes.body.data;

    const proofRes = await request(app)
      .post(`/api/bookings/draft/${booking.bookingCode}/submit-proof`)
      .set('x-draft-token', draftToken)
      .send({
        customerName: 'Guest Reject Test',
        customerPhone: '+201077778888',
        senderPhone: '+201077779999',
        receiptImage: VALID_PNG_BASE64,
      });
    assert.equal(proofRes.status, 200);

    const rejectRes = await request(app)
      .patch(`/api/bookings/admin/${booking.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: 'REJECTED',
        cancelReason: 'Transfer amount never arrived',
      });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.body.data.booking.status, 'REJECTED');

    const availAfter = await request(app).get(
      `/api/pitches/${pitch.id}/availability?date=${futureDate}`
    );
    assert.equal(availAfter.status, 200);
    assert.equal(availAfter.body.data.slots.find((s) => s.startHour === 19).status, 'AVAILABLE');
  });

  it('3. Automatically expires overdue DRAFT_LOCKED holds with 410 on late proof upload and frees slots', async () => {
    const draftRes = await request(app)
      .post('/api/bookings/draft-lock')
      .send({
        pitchId: pitch.id,
        date: futureDate,
        startTime: '20:00',
        durationHours: 1,
      });
    assert.equal(draftRes.status, 201);
    const { booking, draftToken } = draftRes.body.data;

    // Backdate lockExpiresAt past 10 minutes
    const expiredAt = new Date(Date.now() - 60 * 1000);
    await Booking.updateOne({ _id: booking.id }, { $set: { lockExpiresAt: expiredAt } });
    await BookingSlot.updateMany({ booking: booking.id }, { $set: { expiresAt: expiredAt } });

    // Submitting proof after 10 minutes must reject with 410 Gone
    const lateSubmit = await request(app)
      .post(`/api/bookings/draft/${booking.bookingCode}/submit-proof`)
      .set('x-draft-token', draftToken)
      .send({
        customerName: 'Late Player',
        customerPhone: '+201066669999',
        senderPhone: '+201066668888',
        receiptImage: VALID_PNG_BASE64,
      });
    assert.equal(lateSubmit.status, 410);

    const refreshedBooking = await Booking.findById(booking.id);
    assert.equal(refreshedBooking.status, 'EXPIRED');

    // Slot 20:00 is immediately available again
    const availAfter = await request(app).get(
      `/api/pitches/${pitch.id}/availability?date=${futureDate}`
    );
    assert.equal(availAfter.body.data.slots.find((s) => s.startHour === 20).status, 'AVAILABLE');

    // Explicit expire endpoint also releases active draft immediately
    const draft2 = await request(app)
      .post('/api/bookings/draft-lock')
      .send({
        pitchId: pitch.id,
        date: futureDate,
        startTime: '21:00',
        durationHours: 1,
      });
    assert.equal(draft2.status, 201);
    const expRes = await request(app)
      .post(`/api/bookings/draft/${draft2.body.data.booking.bookingCode}/expire`)
      .set('x-draft-token', draft2.body.data.draftToken)
      .send({});
    assert.equal(expRes.status, 200);
    assert.equal(expRes.body.data.expired, true);

    const avail21 = await request(app).get(
      `/api/pitches/${pitch.id}/availability?date=${futureDate}`
    );
    assert.equal(avail21.body.data.slots.find((s) => s.startHour === 21).status, 'AVAILABLE');
  });
});
