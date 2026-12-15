import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

// Configure isolated test environment BEFORE dynamically importing app/config
process.env.NODE_ENV = 'test';
process.env.PORT = process.env.PORT || '5000';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/twins_club_test_phase6';
process.env.CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';
process.env.JWT_SECRET =
  process.env.JWT_SECRET ||
  'test-access-secret-minimum-32-characters-long-1111111111111111';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ||
  'test-refresh-secret-minimum-32-characters-long-2222222222222222';
process.env.TELEGRAM_BOT_TOKEN = '123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
process.env.TELEGRAM_ADMIN_CHAT_ID = '111111,222222';
process.env.PAYMENT_WEBHOOK_SECRET =
  'test-payment-webhook-secret-minimum-32-chars-3333333333333333';
process.env.CLUB_TIMEZONE = 'Africa/Cairo';
process.env.MAX_ACTIVE_LOCKS_PER_USER = '2';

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
const { setTelegramTransport } = await import('../src/services/telegram.service.js');
const { addCalendarDays, getClubTodayDateString } = await import('../src/utils/timeSlots.js');

describe('Phase 6 - Weekly Recurring Bookings, Full Prepayment & Hourly Loyalty Points', () => {
  const todayDate = getClubTodayDateString('Africa/Cairo');
  const startDate = addCalendarDays(todayDate, 2);
  const week2Date = addCalendarDays(startDate, 7);
  const week3Date = addCalendarDays(startDate, 14);
  const week4Date = addCalendarDays(startDate, 21);

  const sentTelegramMessages = [];
  let adminToken;
  let customerToken;
  let otherCustomerToken;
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

    setTelegramTransport(async ({ chatId, html, parseMode }) => {
      sentTelegramMessages.push({ chatId, html, parseMode });
      return { ok: true, chatId };
    });

    const c1 = await request(app).post('/api/auth/register').send({
      name: 'Weekly Captain',
      phone: '+201044001100',
      password: 'Password123',
    });
    assert.equal(c1.status, 201);
    customerToken = c1.body.data.accessToken;

    const c2 = await request(app).post('/api/auth/register').send({
      name: 'Other Player',
      phone: '+201055002200',
      password: 'Password123',
    });
    assert.equal(c2.status, 201);
    otherCustomerToken = c2.body.data.accessToken;

    const adm = await request(app).post('/api/auth/register').send({
      name: 'Club Admin',
      phone: '+201066003300',
      password: 'Password123',
    });
    assert.equal(adm.status, 201);
    await User.updateOne({ phone: '+201066003300' }, { $set: { role: 'admin', isVerified: true } });
    adminToken = adm.body.data.accessToken;

    const p1Res = await request(app)
      .post('/api/pitches')
      .set('Authorization', `Bearer ${adminToken}`)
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
    assert.equal(p1Res.status, 201);
    pitch1 = p1Res.body.data.pitch;
  });

  after(async () => {
    setTelegramTransport(null);
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });

  it('1. Single-week booking keeps next weeks completely open (AVAILABLE) for other players', async () => {
    // Customer books 19:00-21:00 (2h) for THIS WEEK ONLY (no repeatWeeks / repeatWeeks=1)
    const singleLock = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pitchId: pitch1.id,
        date: startDate,
        startTime: '19:00',
        durationHours: 2,
        repeatWeeks: 1,
      });
    assert.equal(singleLock.status, 201);
    const singleBooking = singleLock.body.data.booking;
    assert.equal(singleBooking.isRecurring, false);
    assert.equal(singleBooking.seriesCode, undefined);
    // 2h night = 600 + 5 fee = 605 total; 50% deposit = 305, remaining = 300
    assert.equal(singleBooking.depositRequired, 305);
    assert.equal(singleBooking.remainingOnSite, 300);

    // Next week (+7 days) at 19:00 & 20:00 MUST stay open for another player!
    const nextWeekAvail = await request(app).get(
      `/api/pitches/${pitch1.id}/availability?date=${week2Date}`
    );
    assert.equal(nextWeekAvail.status, 200);
    assert.equal(nextWeekAvail.body.data.slots.find((s) => s.startHour === 19).status, 'AVAILABLE');
    assert.equal(nextWeekAvail.body.data.slots.find((s) => s.startHour === 20).status, 'AVAILABLE');

    // Another player books Week 2 at 19:00 (1h) manually to set up conflict for next test
    const w2Manual = await request(app)
      .post('/api/bookings/admin/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        pitchId: pitch1.id,
        date: week2Date,
        startTime: '19:00',
        durationHours: 1,
        customerName: 'Blocking Team',
        customerPhone: '+201077771111',
      });
    assert.equal(w2Manual.status, 201);

    // Clean up week 1 pending lock so 19:00-21:00 on startDate is free again for recurring test
    await request(app)
      .post(`/api/bookings/${singleBooking.bookingCode}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`);
  });

  it('2. Recurring preview flags conflicted Week 2 and locks available Weeks 1, 3, 4 with full prepayment & hourly points', async () => {
    // Preview 4 weeks at 19:00 for 2 hours: Week 2 (19:00) is BOOKED, Weeks 1, 3, 4 are AVAILABLE
    const previewRes = await request(app).get(
      `/api/pitches/${pitch1.id}/recurring-preview?date=${startDate}&startTime=19:00&durationHours=2&weeks=4`
    );
    assert.equal(previewRes.status, 200);
    const { preview } = previewRes.body.data;
    assert.equal(preview.occurrences.length, 4);
    assert.equal(preview.occurrences[0].available, true);
    assert.equal(preview.occurrences[1].available, false);
    assert.equal(preview.occurrences[1].status, 'BOOKED');
    assert.equal(preview.occurrences[2].available, true);
    assert.equal(preview.occurrences[3].available, true);
    assert.equal(preview.summary.availableWeeksCount, 3);
    assert.equal(preview.summary.conflictWeeksCount, 1);
    assert.equal(preview.summary.canBookRecurring, true);
    // Per week = 2*300 + 5 = 605 => 3 weeks * 605 = 1815, full prepayment: depositRequired=1815, remainingOnSite=0
    assert.equal(preview.summary.totalAmount, 1815);
    assert.equal(preview.summary.depositRequired, 1815);
    assert.equal(preview.summary.remainingOnSite, 0);
    // Loyalty points = 3 weeks * 2 hours * 50 pts/hr = 300 pts
    assert.equal(preview.summary.estimatedPoints, 300);

    // Lock recurring series (repeatWeeks=4, skipConflicts=true) -> locks 3 bookings (startDate, week3Date, week4Date)
    sentTelegramMessages.length = 0;
    const lockRes = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pitchId: pitch1.id,
        date: startDate,
        startTime: '19:00',
        durationHours: 2,
        repeatWeeks: 4,
        skipConflicts: true,
        paymentMethod: 'WALLET',
      });
    assert.equal(lockRes.status, 201);
    const { bookings, series } = lockRes.body.data;
    assert.ok(series);
    assert.match(series.seriesCode, /^SER-\d{8}-[A-Z0-9]{6}$/);

    // Pending series Telegram alert delivered to admins with series code and full prepaid total
    assert.equal(sentTelegramMessages.length, 2);
    assert.ok(sentTelegramMessages[0].html.includes(series.seriesCode));
    assert.ok(sentTelegramMessages[0].html.includes('WALLET'));
    assert.ok(sentTelegramMessages[0].html.includes('1815'));

    // Admin list bookings returns pendingCount & supports seriesCode search with date_asc sort
    const adminListRes = await request(app)
      .get(`/api/bookings/admin?search=${series.seriesCode}&sort=date_asc`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminListRes.status, 200);
    assert.equal(adminListRes.body.data.bookings.length, 3);
    assert.ok(adminListRes.body.data.pendingCount >= 3);
    assert.equal(bookings.length, 3);
    assert.deepEqual(
      bookings.map((b) => b.date),
      [startDate, week3Date, week4Date]
    );
    assert.equal(series.skippedWeeks.length, 1);
    assert.equal(series.skippedWeeks[0].date, week2Date);
    assert.equal(series.totalAmount, 1815);
    assert.equal(series.depositRequired, 1815);
    assert.equal(series.remainingOnSite, 0);
    assert.ok(bookings.every((b) => b.isRecurring && b.isFullPrepayment && b.remainingOnSite === 0));

    // Anti-hoarding counts the entire series as 1 checkout group, so user can still lock 1 more single slot
    const extraLock = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pitchId: pitch1.id,
        date: startDate,
        startTime: '14:00',
        durationHours: 1,
      });
    assert.equal(extraLock.status, 201);
    await request(app)
      .post(`/api/bookings/${extraLock.body.data.booking.bookingCode}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`);

    // Lookup by seriesCode returns full series
    const lookupRes = await request(app).post('/api/bookings/lookup').send({
      bookingCode: series.seriesCode,
      customerPhone: '+201044001100',
    });
    assert.equal(lookupRes.status, 200);
    assert.equal(lookupRes.body.data.seriesBookings.length, 3);

    // Initiate full prepayment for the series
    const initRes = await request(app).post('/api/payments/initiate').send({
      seriesCode: series.seriesCode,
      customerPhone: '+201044001100',
      paymentMethod: 'INSTAPAY',
    });
    assert.equal(initRes.status, 200);
    assert.equal(initRes.body.data.payment.amount, 1815);
    assert.equal(initRes.body.data.payment.bookingsCount, 3);

    // Underpaid webhook (half deposit instead of full series prepayment) MUST fail with 400
    const nowSec = Math.floor(Date.now() / 1000);
    const badRaw = JSON.stringify({
      eventId: 'evt_series_underpaid',
      eventType: 'payment.succeeded',
      seriesCode: series.seriesCode,
      amount: 900,
      currency: 'EGP',
    });
    const badWh = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-timestamp', String(nowSec))
      .set('x-webhook-signature', signWebhookPayload(badRaw, nowSec))
      .send(badRaw);
    assert.equal(badWh.status, 400);

    // Valid full-prepayment signed webhook confirms all 3 weeks atomically
    sentTelegramMessages.length = 0;
    const okRaw = JSON.stringify({
      eventId: 'evt_series_full_01',
      eventType: 'payment.succeeded',
      seriesCode: series.seriesCode,
      amount: 1815,
      currency: 'EGP',
      paymentMethod: 'INSTAPAY',
      providerReference: 'GW-SER-01',
    });
    const okSig = signWebhookPayload(okRaw, nowSec);
    const okWh = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-timestamp', String(nowSec))
      .set('x-webhook-signature', okSig)
      .send(okRaw);
    assert.equal(okWh.status, 200);
    assert.equal(okWh.body.idempotent, false);
    assert.equal(okWh.body.data.bookings.length, 3);
    assert.ok(okWh.body.data.bookings.every((b) => b.status === 'CONFIRMED' && b.depositPaid === 605 && b.remainingOnSite === 0));

    // Consolidated series Telegram alert sent once per admin chat ID (2 admins = 2 messages)
    assert.equal(sentTelegramMessages.length, 2);
    assert.ok(sentTelegramMessages[0].html.includes(series.seriesCode));

    // Idempotent retry returns 200 with zero duplicate transactions or points
    const retryWh = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-timestamp', String(nowSec))
      .set('x-webhook-signature', okSig)
      .send(okRaw);
    assert.equal(retryWh.status, 200);
    assert.equal(retryWh.body.idempotent, true);

    const txCount = await Transaction.countDocuments({
      booking: { $in: bookings.map((b) => b.id) },
    });
    assert.equal(txCount, 3);

    // Registered user earned 3 weeks * 2h * 50 = 300 loyalty points!
    const loyaltyRes = await request(app)
      .get('/api/settings/loyalty/me')
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(loyaltyRes.status, 200);
    assert.equal(loyaltyRes.body.data.loyalty.pointsBalance, 300);

    // 3. Cancel ONLY Week 3 -> releases Week 3 slot, keeps Week 1 & 4 confirmed, claws back 100 pts (300 -> 200)
    sentTelegramMessages.length = 0;
    const cancelOneRes = await request(app)
      .post(`/api/bookings/${bookings[1].bookingCode}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(cancelOneRes.status, 200);
    assert.equal(cancelOneRes.body.data.booking.status, 'CANCELLED');
    assert.equal(sentTelegramMessages.length, 2); // Admins notified of cancelled paid recurring week

    const w3Avail = await request(app).get(
      `/api/pitches/${pitch1.id}/availability?date=${week3Date}`
    );
    assert.equal(w3Avail.body.data.slots.find((s) => s.startHour === 19).status, 'AVAILABLE');
    assert.equal(w3Avail.body.data.slots.find((s) => s.startHour === 20).status, 'AVAILABLE');

    const loyaltyAfterOneCancel = await request(app)
      .get('/api/settings/loyalty/me')
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(loyaltyAfterOneCancel.body.data.loyalty.pointsBalance, 200);

    // Cross-user cancellation of series fails cleanly with 404
    const crossSeriesCancel = await request(app)
      .post(`/api/bookings/series/${series.seriesCode}/cancel`)
      .set('Authorization', `Bearer ${otherCustomerToken}`);
    assert.equal(crossSeriesCancel.status, 404);

    // 4. Cancel all remaining upcoming weeks in series -> releases Week 1 & Week 4 and claws back remaining 200 pts
    const cancelAllRes = await request(app)
      .post(`/api/bookings/series/${series.seriesCode}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(cancelAllRes.status, 200);
    assert.equal(cancelAllRes.body.data.cancelledCount, 2);

    const w4Avail = await request(app).get(
      `/api/pitches/${pitch1.id}/availability?date=${week4Date}`
    );
    assert.equal(w4Avail.body.data.slots.find((s) => s.startHour === 19).status, 'AVAILABLE');

    const loyaltyFinal = await request(app)
      .get('/api/settings/loyalty/me')
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(loyaltyFinal.body.data.loyalty.pointsBalance, 0);
  });

  it('3. Admin can create manual recurring series and cancel a single week or upcoming series via scope', async () => {
    // Note: week2Date still has Blocking Team at 19:00, so manual 3-week at 21:00 (2h) has all 3 weeks clear
    const manualSeriesRes = await request(app)
      .post('/api/bookings/admin/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        pitchId: pitch1.id,
        date: startDate,
        startTime: '21:00',
        durationHours: 2,
        repeatWeeks: 3,
        skipConflicts: true,
        fullPrepayment: true,
        customerName: 'Fixed League Team',
        customerPhone: '+201088889999',
        source: 'PHONE',
        paymentMethod: 'CASH',
      });
    assert.equal(manualSeriesRes.status, 201);
    const { bookings, series } = manualSeriesRes.body.data;
    assert.equal(bookings.length, 3);
    assert.equal(series.depositPaid, 1815);
    assert.equal(series.remainingOnSite, 0);

    // Admin cancels entire upcoming series starting from booking #1
    const adminCancelSeries = await request(app)
      .patch(`/api/bookings/admin/${bookings[0].id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: 'CANCELLED',
        cancelReason: 'League rescheduled',
        scope: 'UPCOMING_SERIES',
      });
    assert.equal(adminCancelSeries.status, 200);
    assert.equal(adminCancelSeries.body.data.updatedCount, 3);

    const availWeek3 = await request(app).get(
      `/api/pitches/${pitch1.id}/availability?date=${week3Date}`
    );
    assert.equal(availWeek3.body.data.slots.find((s) => s.startHour === 21).status, 'AVAILABLE');
  });
});
