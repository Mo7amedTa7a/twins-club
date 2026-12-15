import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

// Configure isolated test environment BEFORE dynamically importing app/config
process.env.NODE_ENV = 'test';
process.env.PORT = process.env.PORT || '5000';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/twins_club_test_phase5';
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
  'test-payment-webhook-secret-minimum-32-chars-3333333333333333';
process.env.CLUB_TIMEZONE = 'Africa/Cairo';

const { app } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { User } = await import('../src/models/User.js');
const { Pitch } = await import('../src/models/Pitch.js');
const { Booking } = await import('../src/models/Booking.js');
const { BookingSlot } = await import('../src/models/BookingSlot.js');
const { PlatformSettings } = await import('../src/models/PlatformSettings.js');
const { LoyaltyReward } = await import('../src/models/LoyaltyReward.js');
const { PointsTransaction } = await import('../src/models/PointsTransaction.js');
const { Transaction } = await import('../src/models/Transaction.js');
const { signWebhookPayload } = await import('../src/services/payment.service.js');
const { getClubTodayDateString } = await import('../src/utils/timeSlots.js');

function addDaysToDateStr(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

describe('Phase 5 - Super Admin Platform Fees, Loyalty Points, Free Rewards & Analytics', () => {
  const todayDate = getClubTodayDateString('Africa/Cairo');
  const futureDate = addDaysToDateStr(todayDate, 3);

  let superAdminToken;
  let superAdminId;
  let clubAdminToken;
  let customerToken;
  let customerId;
  let pitch1;

  before(async () => {
    await connectDB();
    await mongoose.connection.db.dropDatabase();
    await Promise.all([
      User.init(),
      Pitch.init(),
      Booking.init(),
      BookingSlot.init(),
      PlatformSettings.init(),
      LoyaltyReward.init(),
      PointsTransaction.init(),
      Transaction.init(),
    ]);

    const c = await request(app).post('/api/auth/register').send({
      name: 'Loyal Player',
      phone: '+201011001100',
      password: 'Password123',
    });
    assert.equal(c.status, 201);
    customerToken = c.body.data.accessToken;
    customerId = c.body.data.user.id;

    const adm = await request(app).post('/api/auth/register').send({
      name: 'Club Manager',
      phone: '+201022002200',
      password: 'Password123',
    });
    assert.equal(adm.status, 201);
    await User.updateOne({ phone: '+201022002200' }, { $set: { role: 'admin', isVerified: true } });
    clubAdminToken = adm.body.data.accessToken;

    const sa = await request(app).post('/api/auth/register').send({
      name: 'Platform Owner',
      phone: '+201033003300',
      password: 'Password123',
    });
    assert.equal(sa.status, 201);
    await User.updateOne(
      { phone: '+201033003300' },
      { $set: { role: 'super_admin', isVerified: true } }
    );
    superAdminToken = sa.body.data.accessToken;
    superAdminId = sa.body.data.user.id;

    const pRes = await request(app)
      .post('/api/pitches')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Pitch 1',
        type: '5v5',
        openHour: 8,
        closeHour: 26,
        nightStartHour: 18,
        dayPricePerHour: 200,
        nightPricePerHour: 300,
        depositType: 'PERCENTAGE',
        depositValue: 50,
      });
    assert.equal(pRes.status, 201);
    pitch1 = pRes.body.data.pitch;
  });

  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });

  it('1. Enforces strict super_admin RBAC (regular admin & customer get 403) and exposes safe public settings', async () => {
    const pub = await request(app).get('/api/settings/public');
    assert.equal(pub.status, 200);
    assert.equal(pub.body.data.settings.platformFeeType, 'FIXED');
    assert.equal(pub.body.data.settings.platformFeeValue, 5);
    assert.equal(pub.body.data.settings.pointsPerBooking, 50);
    assert.equal(pub.body.data.settings.freeBookingThreshold, 5000);

    const custDenied = await request(app)
      .get('/api/super-admin/analytics')
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(custDenied.status, 403);

    const adminDenied = await request(app)
      .get('/api/super-admin/analytics')
      .set('Authorization', `Bearer ${clubAdminToken}`);
    assert.equal(adminDenied.status, 403);

    const saOk = await request(app)
      .get('/api/super-admin/analytics')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(saOk.status, 200);
  });

  it('2. Awards 50 points ONLY to registered users on confirmation (idempotent), skips guests, and claws back on cancellation', async () => {
    // Registered customer books 1 night hour (300 pitch + 5 fee = 305 total, 155 deposit)
    const regLock = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '18:00',
        durationHours: 1,
      });
    assert.equal(regLock.status, 201);
    const regBooking = regLock.body.data.booking;
    assert.equal(regBooking.platformFee, 5);
    assert.equal(regBooking.totalAmount, 305);
    assert.equal(regBooking.depositRequired, 155);

    // Confirm via signed webhook -> awards 50 points
    const nowSec = Math.floor(Date.now() / 1000);
    const payload = JSON.stringify({
      eventId: 'evt_loyalty_1',
      eventType: 'payment.succeeded',
      bookingCode: regBooking.bookingCode,
      amount: 155,
      currency: 'EGP',
      paymentMethod: 'INSTAPAY',
    });
    const sig = signWebhookPayload(payload, nowSec);
    const wh1 = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-timestamp', String(nowSec))
      .set('x-webhook-signature', sig)
      .send(payload);
    assert.equal(wh1.status, 200);

    // Retry webhook -> points MUST NOT double
    await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-timestamp', String(nowSec))
      .set('x-webhook-signature', sig)
      .send(payload);

    let loyaltyRes = await request(app)
      .get('/api/settings/loyalty/me')
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(loyaltyRes.status, 200);
    assert.equal(loyaltyRes.body.data.loyalty.pointsBalance, 50);

    // Guest booking (no Authorization) confirmed via webhook -> earns 0 points
    const guestLock = await request(app)
      .post('/api/bookings/lock')
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '19:00',
        durationHours: 1,
        customerName: 'Guest Player',
        customerPhone: '+201099887766',
      });
    assert.equal(guestLock.status, 201);
    const guestPayload = JSON.stringify({
      eventId: 'evt_guest_1',
      eventType: 'payment.succeeded',
      bookingCode: guestLock.body.data.booking.bookingCode,
      amount: 155,
      currency: 'EGP',
    });
    const whGuest = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-timestamp', String(nowSec))
      .set('x-webhook-signature', signWebhookPayload(guestPayload, nowSec))
      .send(guestPayload);
    assert.equal(whGuest.status, 200);
    const guestBookingDoc = await Booking.findById(guestLock.body.data.booking.id);
    assert.equal(guestBookingDoc.loyaltyPointsAwarded, false);

    // Even if a guest books using an existing registered member's phone WITHOUT signing in, 0 points are awarded
    const unauthedSamePhoneLock = await request(app)
      .post('/api/bookings/lock')
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '23:00',
        durationHours: 1,
        customerName: 'Unauthed Member',
        customerPhone: '+201011001100',
      });
    assert.equal(unauthedSamePhoneLock.status, 201);
    const unauthedPayload = JSON.stringify({
      eventId: 'evt_unauthed_same_phone_1',
      eventType: 'payment.succeeded',
      bookingCode: unauthedSamePhoneLock.body.data.booking.bookingCode,
      amount: 155,
      currency: 'EGP',
    });
    const whUnauthed = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-timestamp', String(nowSec))
      .set('x-webhook-signature', signWebhookPayload(unauthedPayload, nowSec))
      .send(unauthedPayload);
    assert.equal(whUnauthed.status, 200);
    const unauthedDoc = await Booking.findById(unauthedSamePhoneLock.body.data.booking.id);
    assert.equal(unauthedDoc.loyaltyPointsAwarded, false);
    const loyaltyBeforeCancel = await request(app)
      .get('/api/settings/loyalty/me')
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(loyaltyBeforeCancel.body.data.loyalty.pointsBalance, 50);

    // Clean up unauthed test slot
    await request(app)
      .patch(`/api/bookings/admin/${unauthedDoc.id}/status`)
      .set('Authorization', `Bearer ${clubAdminToken}`)
      .send({ status: 'CANCELLED', cancelReason: 'Guest points test cleanup' });

    // Cancel registered booking -> claws back 50 points
    const cancelRes = await request(app)
      .patch(`/api/bookings/admin/${regBooking.id}/status`)
      .set('Authorization', `Bearer ${clubAdminToken}`)
      .send({ status: 'CANCELLED', cancelReason: 'Testing clawback' });
    assert.equal(cancelRes.status, 200);

    loyaltyRes = await request(app)
      .get('/api/settings/loyalty/me')
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(loyaltyRes.body.data.loyalty.pointsBalance, 0);
  });

  it('3. Super Admin configures PERCENTAGE commission & threshold, detects winner automatically, and customer redeems FREE booking', async () => {
    // Switch platform fee to 10% DEDUCTED_FROM_CLUB and threshold to 100 points
    const patchRes = await request(app)
      .patch('/api/super-admin/settings')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        platformFeeType: 'PERCENTAGE',
        platformFeeValue: 10,
        platformFeeMode: 'DEDUCTED_FROM_CLUB',
        pointsPerBooking: 50,
        freeBookingThreshold: 100,
      });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.data.settings.platformFeeType, 'PERCENTAGE');
    assert.equal(patchRes.body.data.settings.platformFeeValue, 10);

    // Book 1 night hour (300 EGP) -> 10% deducted from club: total=300, platformFee=30, clubNetAmount=270
    const b1Lock = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '20:00',
        durationHours: 1,
      });
    assert.equal(b1Lock.status, 201);
    assert.equal(b1Lock.body.data.booking.totalAmount, 300);
    assert.equal(b1Lock.body.data.booking.platformFee, 30);
    assert.equal(b1Lock.body.data.booking.clubNetAmount, 270);

    // Admin confirms booking 1 -> +50 pts
    await request(app)
      .patch(`/api/bookings/admin/${b1Lock.body.data.booking.id}/status`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'CONFIRMED' });

    // Book & confirm booking 2 -> +50 pts => hits 100 threshold => unlocks FREE reward voucher!
    const b2Lock = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '21:00',
        durationHours: 1,
      });
    assert.equal(b2Lock.status, 201);

    await request(app)
      .patch(`/api/bookings/admin/${b2Lock.body.data.booking.id}/status`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'CONFIRMED' });

    // Super Admin Loyalty Overview shows winner with PENDING_CLAIM reward
    const loyaltyOverview = await request(app)
      .get('/api/super-admin/loyalty')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(loyaltyOverview.status, 200);
    assert.equal(loyaltyOverview.body.data.winners.length, 1);
    const reward = loyaltyOverview.body.data.winners[0];
    assert.equal(reward.status, 'PENDING_CLAIM');
    assert.match(reward.rewardCode, /^FREE-[A-Z0-9]{6}$/);

    // Customer redeems FREE reward for 1 free hour (total 0 EGP, immediately CONFIRMED)
    const freeRes = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '22:00',
        durationHours: 1,
        rewardCode: reward.rewardCode,
      });
    assert.equal(freeRes.status, 201);
    assert.equal(freeRes.body.data.booking.status, 'CONFIRMED');
    assert.equal(freeRes.body.data.booking.totalAmount, 0);
    assert.equal(freeRes.body.data.booking.platformFee, 0);
    assert.equal(freeRes.body.data.booking.isFreeRewardBooking, true);

    // Reusing the same reward code fails with 404
    const reuseRes = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '23:00',
        durationHours: 1,
        rewardCode: reward.rewardCode,
      });
    assert.equal(reuseRes.status, 404);
  });

  it('4. Super Admin analytics accurately aggregates platform earnings & blocks self-role demotion', async () => {
    // Confirmed bookings in futureDate: guest (5 EGP) + b1 (30 EGP) + b2 (30 EGP) + free (0 EGP) = 65 EGP platform earnings
    const analyticsRes = await request(app)
      .get(`/api/super-admin/analytics?from=${futureDate}&to=${futureDate}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(analyticsRes.status, 200);
    const { totals, kpis } = analyticsRes.body.data;
    assert.equal(totals.bookingsCount, 4);
    assert.equal(totals.freeBookingsCount, 1);
    assert.equal(totals.platformEarnings, 65);
    assert.equal(kpis.claimedFreeWinners, 1);

    // Prevent self-demotion
    const selfDemote = await request(app)
      .patch(`/api/super-admin/users/${superAdminId}/role`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ role: 'customer' });
    assert.equal(selfDemote.status, 400);

    // Promote customer to staff cleanly
    const promote = await request(app)
      .patch(`/api/super-admin/users/${customerId}/role`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ role: 'staff' });
    assert.equal(promote.status, 200);
    assert.equal(promote.body.data.user.role, 'staff');
  });

  it('5. Super Admin searches users by TCU-... code and opens member booking profile', async () => {
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(meRes.status, 200);
    const memberCode = meRes.body.data.user.memberCode;
    assert.match(memberCode, /^TCU-[A-Z0-9]{6}$/);

    const usersRes = await request(app)
      .get(`/api/super-admin/users?search=${encodeURIComponent(memberCode)}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(usersRes.status, 200);
    assert.equal(usersRes.body.data.users.length, 1);
    assert.equal(usersRes.body.data.users[0].memberCode, memberCode);

    const memberDetail = await request(app)
      .get(`/api/bookings/admin/member/${memberCode}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(memberDetail.status, 200);
    assert.equal(memberDetail.body.data.member.memberCode, memberCode);
    assert.ok(memberDetail.body.data.bookings.length >= 1);
  });
});
