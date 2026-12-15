import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

// Configure isolated test environment BEFORE dynamically importing app/config
process.env.NODE_ENV = 'test';
process.env.PORT = process.env.PORT || '5000';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/twins_club_test_phase3';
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
process.env.REMINDER_LEAD_MINUTES = '30';

const { app } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { User } = await import('../src/models/User.js');
const { Pitch } = await import('../src/models/Pitch.js');
const { Booking } = await import('../src/models/Booking.js');
const { BookingSlot } = await import('../src/models/BookingSlot.js');
const { Transaction } = await import('../src/models/Transaction.js');
const { Expense } = await import('../src/models/Expense.js');
const { signWebhookPayload } = await import('../src/services/payment.service.js');
const { setTelegramTransport } = await import('../src/services/telegram.service.js');
const { processUpcomingBookingReminders } = await import('../src/jobs/reminder.job.js');
const { getClubTodayDateString } = await import('../src/utils/timeSlots.js');

function addDaysToDateStr(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

describe('Phase 3 - HMAC Payments Webhook, Append-Only Financial Ledger & Telegram Alerts', () => {
  const todayDate = getClubTodayDateString('Africa/Cairo');
  const futureDate = addDaysToDateStr(todayDate, 2);

  const sentTelegramMessages = [];
  let adminToken;
  let customerToken;
  let pitch1;
  let onlineBooking;

  before(async () => {
    await connectDB();
    await mongoose.connection.db.dropDatabase();
    await Promise.all([
      User.init(),
      Pitch.init(),
      Booking.init(),
      BookingSlot.init(),
      Transaction.init(),
      Expense.init(),
    ]);

    setTelegramTransport(async ({ chatId, html, parseMode }) => {
      sentTelegramMessages.push({ chatId, html, parseMode });
      return { ok: true, chatId };
    });

    const c1 = await request(app).post('/api/auth/register').send({
      name: 'Player <b>XSS</b>',
      phone: '+201077777777',
      password: 'Password123',
    });
    assert.equal(c1.status, 201);
    customerToken = c1.body.data.accessToken;

    const adm = await request(app).post('/api/auth/register').send({
      name: 'Twins Admin',
      phone: '+201088888888',
      password: 'Password123',
    });
    assert.equal(adm.status, 201);
    await User.updateOne({ phone: '+201088888888' }, { $set: { role: 'admin', isVerified: true } });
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

  it('1. Initiates deposit payment with server-derived amount and rejects tampered fields', async () => {
    sentTelegramMessages.length = 0;

    // Lock 2 night hours (19:00-21:00 -> pitchSubtotal 600 + 5 EGP platformFee = 605 total, deposit 305, remaining 300)
    const lockRes = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '19:00',
        durationHours: 2,
        paymentMethod: 'INSTAPAY',
        notes: '<script>alert("xss")</script>',
      });
    assert.equal(lockRes.status, 201);
    onlineBooking = lockRes.body.data.booking;
    assert.equal(onlineBooking.pitchSubtotal, 600);
    assert.equal(onlineBooking.platformFee, 5);
    assert.equal(onlineBooking.totalAmount, 605);
    assert.equal(onlineBooking.depositRequired, 305);

    // Pending confirmation Telegram alert delivered to BOTH admins with escaped HTML & booking details
    assert.equal(sentTelegramMessages.length, 2);
    assert.ok(sentTelegramMessages[0].html.includes(onlineBooking.bookingCode));
    assert.ok(sentTelegramMessages[0].html.includes('INSTAPAY'));
    assert.ok(sentTelegramMessages[0].html.includes('305'));
    assert.doesNotMatch(sentTelegramMessages[0].html, /<script>/);

    // Reject client-supplied amount
    const tampered = await request(app).post('/api/payments/initiate').send({
      bookingCode: onlineBooking.bookingCode,
      customerPhone: '+201077777777',
      amount: 1,
    });
    assert.equal(tampered.status, 400);

    // Wrong phone -> 404
    const wrongPhone = await request(app).post('/api/payments/initiate').send({
      bookingCode: onlineBooking.bookingCode,
      customerPhone: '+201000000000',
    });
    assert.equal(wrongPhone.status, 404);

    // Valid initiation returns server-derived 305 EGP deposit (300 pitch deposit + 5 EGP platform fee)
    const initRes = await request(app).post('/api/payments/initiate').send({
      bookingCode: onlineBooking.bookingCode,
      customerPhone: '+201077777777',
      paymentMethod: 'INSTAPAY',
    });
    assert.equal(initRes.status, 200);
    assert.equal(initRes.body.data.payment.amount, 305);
    assert.equal(initRes.body.data.payment.currency, 'EGP');
    assert.ok(initRes.body.data.payment.paymentIntentId.startsWith('PI-'));
  });

  it('2. Verifies HMAC webhook signatures, rejects forged/expired/underpaid webhooks, confirms booking, and sends HTML-escaped Telegram alert to all admins', async () => {
    const validPayload = {
      eventId: 'evt_pay_000001',
      eventType: 'payment.succeeded',
      bookingCode: onlineBooking.bookingCode,
      amount: 305,
      currency: 'EGP',
      paymentMethod: 'INSTAPAY',
      providerReference: 'GW-REF-9001',
    };
    const rawValid = JSON.stringify(validPayload);
    const nowSec = Math.floor(Date.now() / 1000);

    // Missing headers -> 401
    const noSig = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .send(rawValid);
    assert.equal(noSig.status, 401);

    // Forged signature -> 401
    const badSig = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-timestamp', String(nowSec))
      .set('x-webhook-signature', `sha256=${'a'.repeat(64)}`)
      .send(rawValid);
    assert.equal(badSig.status, 401);

    // Expired timestamp (> 5 min old) -> 401
    const oldSec = nowSec - 600;
    const expiredRes = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-timestamp', String(oldSec))
      .set('x-webhook-signature', signWebhookPayload(rawValid, oldSec))
      .send(rawValid);
    assert.equal(expiredRes.status, 401);

    // Valid signature but underpaid amount (50 < 300 depositRequired) -> 400
    const underpaidRaw = JSON.stringify({ ...validPayload, eventId: 'evt_underpaid_1', amount: 50 });
    const underpaidRes = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-timestamp', String(nowSec))
      .set('x-webhook-signature', signWebhookPayload(underpaidRaw, nowSec))
      .send(underpaidRaw);
    assert.equal(underpaidRes.status, 400);

    // Valid signed webhook succeeds
    sentTelegramMessages.length = 0;
    const sig = signWebhookPayload(rawValid, nowSec);
    const okRes = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-timestamp', String(nowSec))
      .set('x-webhook-signature', sig)
      .send(rawValid);
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.idempotent, false);
    assert.equal(okRes.body.data.booking.status, 'CONFIRMED');
    assert.equal(okRes.body.data.booking.depositPaid, 305);
    assert.equal(okRes.body.data.booking.remainingOnSite, 300);
    assert.equal(okRes.body.data.transaction.type, 'DEPOSIT_ONLINE');
    assert.equal(okRes.body.data.transaction.providerEventId, 'evt_pay_000001');

    // Event 1 Telegram alert delivered to BOTH admin chat IDs with HTML escaping
    assert.equal(sentTelegramMessages.length, 2);
    assert.deepEqual(
      sentTelegramMessages.map((m) => m.chatId),
      ['111111', '222222']
    );
    assert.equal(sentTelegramMessages[0].parseMode, 'HTML');
    assert.match(sentTelegramMessages[0].html, /&lt;b&gt;XSS&lt;\/b&gt;/);
    assert.match(sentTelegramMessages[0].html, /&lt;script&gt;alert\(&quot;xss&quot;\)&lt;\/script&gt;/);
    assert.doesNotMatch(sentTelegramMessages[0].html, /<script>/);
    assert.ok(sentTelegramMessages[0].html.includes(onlineBooking.bookingCode));

    // Idempotent retry with identical eventId -> 200, no duplicate tx, no duplicate Telegram alert
    const retryRes = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-timestamp', String(nowSec))
      .set('x-webhook-signature', sig)
      .send(rawValid);
    assert.equal(retryRes.status, 200);
    assert.equal(retryRes.body.idempotent, true);
    assert.equal(sentTelegramMessages.length, 2);

    const txCount = await Transaction.countDocuments({ providerEventId: 'evt_pay_000001' });
    assert.equal(txCount, 1);

    // Different eventId against already-confirmed booking -> 409
    const secondEventRaw = JSON.stringify({ ...validPayload, eventId: 'evt_pay_000002' });
    const dupBookingRes = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-webhook-timestamp', String(nowSec))
      .set('x-webhook-signature', signWebhookPayload(secondEventRaw, nowSec))
      .send(secondEventRaw);
    assert.equal(dupBookingRes.status, 409);
  });

  it('3. Enforces append-only immutability on Transaction and strict admin RBAC on /api/finance/*', async () => {
    const tx = await Transaction.findOne({ providerEventId: 'evt_pay_000001' });
    assert.ok(tx);

    await assert.rejects(
      () => Transaction.updateOne({ _id: tx._id }, { $set: { amount: 1 } }),
      /append-only/i
    );
    await assert.rejects(
      () => Transaction.deleteOne({ _id: tx._id }),
      /append-only/i
    );

    const deniedSummary = await request(app)
      .get('/api/finance/summary')
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(deniedSummary.status, 403);

    const deniedKpi = await request(app)
      .get('/api/finance/kpi')
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(deniedKpi.status, 403);
  });

  it('4. Tracks full ledger (online deposit, remaining collected, manual deposit, refunds, expenses & voided expenses) accurately in summary & KPI', async () => {
    // Admin collects remaining 300 EGP on onlineBooking
    const collectRes = await request(app)
      .post(`/api/bookings/admin/${onlineBooking.id}/collect-remaining`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ paymentMethod: 'CASH' });
    assert.equal(collectRes.status, 200);
    assert.equal(collectRes.body.data.transaction.type, 'REMAINING_COLLECTED');
    assert.equal(collectRes.body.data.transaction.amount, 300);

    // Admin creates manual walk-in booking with 100 EGP deposit -> records DEPOSIT_MANUAL + sends Telegram Event 1
    sentTelegramMessages.length = 0;
    const manualRes = await request(app)
      .post('/api/bookings/admin/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '22:00',
        durationHours: 1,
        customerName: 'Walk-in Star',
        customerPhone: '+201066666666',
        source: 'ADMIN_WALK_IN',
        depositPaid: 100,
        paymentMethod: 'CASH',
      });
    assert.equal(manualRes.status, 201);
    assert.equal(sentTelegramMessages.length, 2);

    // Record 150 EGP maintenance expense + 100 EGP utilities expense, then void the 100 EGP expense
    const exp1 = await request(app)
      .post('/api/finance/expenses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Goal Net Repair',
        category: 'MAINTENANCE',
        amount: 150,
        pitchId: pitch1.id,
        expenseDate: todayDate,
      });
    assert.equal(exp1.status, 201);

    const exp2 = await request(app)
      .post('/api/finance/expenses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Mistaken Duplicate Bill',
        category: 'UTILITIES',
        amount: 100,
        expenseDate: todayDate,
      });
    assert.equal(exp2.status, 201);

    const voidRes = await request(app)
      .patch(`/api/finance/expenses/${exp2.body.data.expense.id}/void`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Entered twice by mistake' });
    assert.equal(voidRes.status, 200);
    assert.equal(voidRes.body.data.expense.isVoided, true);

    // Record 50 EGP partial refund on onlineBooking, and reject excessive refund
    const badRefund = await request(app)
      .post('/api/finance/transactions/refund')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        bookingId: onlineBooking.id,
        amount: 900,
        notes: 'Over-refund attempt',
      });
    assert.equal(badRefund.status, 400);

    const refundRes = await request(app)
      .post('/api/finance/transactions/refund')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        bookingId: onlineBooking.id,
        amount: 50,
        paymentMethod: 'CASH',
        notes: 'Lighting delay courtesy discount',
      });
    assert.equal(refundRes.status, 201);

    // Verify Financial Summary:
    // Deposits = 305 (online) + 100 (manual) = 405
    // Remaining Collected = 300
    // Refunds = 50
    // Total Revenue = 405 + 300 - 50 = 655
    // Total Expenses = 150 (100 voided excluded)
    // Net Profit = 655 - 150 = 505
    const summaryRes = await request(app)
      .get(`/api/finance/summary?from=${todayDate}&to=${todayDate}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(summaryRes.status, 200);
    const { totals, dailyBreakdown } = summaryRes.body.data;
    assert.equal(totals.depositsReceived, 405);
    assert.equal(totals.remainingCollected, 300);
    assert.equal(totals.refundsTotal, 50);
    assert.equal(totals.totalRevenue, 655);
    assert.equal(totals.totalExpenses, 150);
    assert.equal(totals.netProfit, 505);
    assert.equal(dailyBreakdown.length, 1);
    assert.equal(dailyBreakdown[0].netProfit, 505);

    // Verify KPI strip
    const kpiRes = await request(app)
      .get('/api/finance/kpi')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(kpiRes.status, 200);
    assert.equal(kpiRes.body.data.kpi.todayCollected, 655);
    assert.equal(kpiRes.body.data.kpi.monthlyNetProfit, 505);

    // Verify paginated ledger listing
    const ledgerRes = await request(app)
      .get('/api/finance/transactions')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(ledgerRes.status, 200);
    assert.equal(ledgerRes.body.data.pagination.total, 4);
    // Cancel Walk-in booking with automatic refundCollected: true -> logs 100 EGP REFUND tx & frees slot
    const refundCancelRes = await request(app)
      .patch(`/api/bookings/admin/${manualRes.body.data.booking.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: 'CANCELLED',
        cancelReason: 'Weather auto refund test',
        paymentMethod: 'CASH',
        refundCollected: true,
      });
    assert.equal(refundCancelRes.status, 200);
    assert.equal(refundCancelRes.body.data.booking.status, 'CANCELLED');

    const autoRefundTx = await Transaction.findOne({
      booking: manualRes.body.data.booking.id,
      type: 'REFUND',
    });
    assert.ok(autoRefundTx);
    assert.equal(autoRefundTx.amount, 100);
    assert.equal(autoRefundTx.direction, 'OUT');
  });

  it('5. Event 2 cron job sends upcoming booking reminder once (never twice) within 30-minute window', async () => {
    const now = new Date();
    const soonStart = new Date(now.getTime() + 20 * 60 * 1000);
    const soonEnd = new Date(soonStart.getTime() + 60 * 60 * 1000);
    const farStart = new Date(now.getTime() + 90 * 60 * 1000);
    const farEnd = new Date(farStart.getTime() + 60 * 60 * 1000);

    const soonBooking = await Booking.create({
      bookingCode: 'TC-20261211-SOON01',
      pitch: pitch1.id,
      customerName: 'Captain <Soon>',
      customerPhone: '+201055551111',
      date: todayDate,
      startHour: 18,
      durationHours: 1,
      startTime: soonStart,
      endTime: soonEnd,
      startTimeLabel: '18:00',
      endTimeLabel: '19:00',
      currency: 'EGP',
      totalAmount: 300,
      depositRequired: 150,
      depositPaid: 150,
      remainingPaid: 0,
      remainingOnSite: 150,
      status: 'CONFIRMED',
      source: 'ONLINE',
      reminderSent: false,
    });

    const farBooking = await Booking.create({
      bookingCode: 'TC-20261211-FAR002',
      pitch: pitch1.id,
      customerName: 'Captain Far',
      customerPhone: '+201055552222',
      date: todayDate,
      startHour: 20,
      durationHours: 1,
      startTime: farStart,
      endTime: farEnd,
      startTimeLabel: '20:00',
      endTimeLabel: '21:00',
      currency: 'EGP',
      totalAmount: 300,
      depositRequired: 150,
      depositPaid: 150,
      remainingPaid: 0,
      remainingOnSite: 150,
      status: 'CONFIRMED',
      source: 'ONLINE',
      reminderSent: false,
    });

    sentTelegramMessages.length = 0;

    // First cron tick: should notify ONLY soonBooking (to both admin chats)
    const run1 = await processUpcomingBookingReminders(now);
    assert.equal(run1.checked, 1);
    assert.equal(run1.notified, 1);
    assert.equal(sentTelegramMessages.length, 2);
    assert.match(sentTelegramMessages[0].html, /Captain &lt;Soon&gt;/);
    assert.match(sentTelegramMessages[0].html, /150 EGP/);

    const updatedSoon = await Booking.findById(soonBooking._id);
    const updatedFar = await Booking.findById(farBooking._id);
    assert.equal(updatedSoon.reminderSent, true);
    assert.equal(updatedFar.reminderSent, false);

    // Second cron tick: must NOT send duplicate reminders
    const run2 = await processUpcomingBookingReminders(now);
    assert.equal(run2.checked, 0);
    assert.equal(run2.notified, 0);
    assert.equal(sentTelegramMessages.length, 2);
  });
});
