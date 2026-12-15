import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

// Configure isolated test environment BEFORE dynamically importing app/config
process.env.NODE_ENV = 'test';
process.env.PORT = process.env.PORT || '5000';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/twins_club_test_phase2';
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
const { User } = await import('../src/models/User.js');
const { Pitch } = await import('../src/models/Pitch.js');
const { Booking } = await import('../src/models/Booking.js');
const { BookingSlot } = await import('../src/models/BookingSlot.js');
const { getClubTodayDateString } = await import('../src/utils/timeSlots.js');

function addDaysToDateStr(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

describe('Phase 2 - Pitches, Pricing, Availability & Concurrency-Safe Booking Engine', () => {
  const todayDate = getClubTodayDateString('Africa/Cairo');
  const futureDate = addDaysToDateStr(todayDate, 2);
  const pastDate = addDaysToDateStr(todayDate, -2);

  let adminToken;
  let customerToken;
  let otherCustomerToken;
  let pitch1;
  let pitch2;

  before(async () => {
    await connectDB();
    await mongoose.connection.db.dropDatabase();
    await Promise.all([User.init(), Pitch.init(), Booking.init(), BookingSlot.init()]);

    // Create customer 1
    const c1 = await request(app).post('/api/auth/register').send({
      name: 'Customer One',
      phone: '+201011111111',
      password: 'Password123',
    });
    assert.equal(c1.status, 201);
    customerToken = c1.body.data.accessToken;

    // Create customer 2
    const c2 = await request(app).post('/api/auth/register').send({
      name: 'Customer Two',
      phone: '+201022222222',
      password: 'Password123',
    });
    assert.equal(c2.status, 201);
    otherCustomerToken = c2.body.data.accessToken;

    // Create admin user
    const adm = await request(app).post('/api/auth/register').send({
      name: 'Club Admin',
      phone: '+201099999999',
      password: 'Password123',
    });
    assert.equal(adm.status, 201);
    await User.updateOne({ phone: '+201099999999' }, { $set: { role: 'admin', isVerified: true } });
    adminToken = adm.body.data.accessToken;
  });

  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });

  it('1. Enforces admin RBAC on Pitch CRUD and creates Pitch 1 & Pitch 2 with strict validation', async () => {
    // Customer forbidden
    const forbidden = await request(app)
      .post('/api/pitches')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        name: 'Unauthorized Pitch',
        dayPricePerHour: 200,
        nightPricePerHour: 300,
        depositValue: 50,
      });
    assert.equal(forbidden.status, 403);

    // Reject unknown fields (anti-mass-assignment)
    const unknownField = await request(app)
      .post('/api/pitches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Pitch Bad',
        dayPricePerHour: 200,
        nightPricePerHour: 300,
        depositValue: 50,
        hackedField: true,
      });
    assert.equal(unknownField.status, 400);

    // Reject invalid operating hours (closeHour <= openHour)
    const badHours = await request(app)
      .post('/api/pitches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Pitch Bad Hours',
        openHour: 18,
        closeHour: 12,
        dayPricePerHour: 200,
        nightPricePerHour: 300,
        depositValue: 50,
      });
    assert.equal(badHours.status, 400);

    // Create Pitch 1 (open 08:00 to 02:00 next day, night starts 18:00)
    const p1Res = await request(app)
      .post('/api/pitches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Pitch 1',
        type: '5v5',
        openHour: 8,
        closeHour: 26,
        nightStartHour: 18,
        dayPricePerHour: 250,
        nightPricePerHour: 350,
        depositType: 'PERCENTAGE',
        depositValue: 50,
        sortOrder: 1,
      });
    assert.equal(p1Res.status, 201);
    pitch1 = p1Res.body.data.pitch;
    assert.equal(pitch1.slug, 'pitch-1');

    // Create Pitch 2 (fixed deposit)
    const p2Res = await request(app)
      .post('/api/pitches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Pitch 2',
        type: '7v7',
        openHour: 8,
        closeHour: 26,
        nightStartHour: 18,
        dayPricePerHour: 350,
        nightPricePerHour: 450,
        depositType: 'FIXED',
        depositValue: 200,
        sortOrder: 2,
      });
    assert.equal(p2Res.status, 201);
    pitch2 = p2Res.body.data.pitch;

    // Public list returns both pitches in sortOrder
    const listRes = await request(app).get('/api/pitches');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.pitches.length, 2);
    assert.equal(listRes.body.data.pitches[0].name, 'Pitch 1');
  });

  it('2. Public availability renders day, peak/night, and after-midnight slots accurately with zero PII', async () => {
    const res = await request(app).get(`/api/pitches/${pitch1.id}/availability?date=${futureDate}`);
    assert.equal(res.status, 200);
    const { slots } = res.body.data;
    assert.equal(slots.length, 18); // hours 8..25 inclusive

    const daySlot = slots.find((s) => s.startHour === 16);
    assert.equal(daySlot.isPeak, false);
    assert.equal(daySlot.price, 250);
    assert.equal(daySlot.isNextDay, false);
    assert.equal(daySlot.status, 'AVAILABLE');

    const peakSlot = slots.find((s) => s.startHour === 18);
    assert.equal(peakSlot.isPeak, true);
    assert.equal(peakSlot.price, 350);

    const afterMidnightSlot = slots.find((s) => s.startHour === 24);
    assert.equal(afterMidnightSlot.startTimeLabel, '00:00');
    assert.equal(afterMidnightSlot.endTimeLabel, '01:00');
    assert.equal(afterMidnightSlot.isNextDay, true);
    assert.equal(afterMidnightSlot.isPeak, true);
    assert.equal(afterMidnightSlot.price, 350);

    // Past date slots are marked PAST
    const pastRes = await request(app).get(`/api/pitches/${pitch1.id}/availability?date=${pastDate}`);
    assert.equal(pastRes.status, 200);
    assert.ok(pastRes.body.data.slots.every((s) => s.status === 'PAST'));
  });

  it('3. Server-side pricing authority rejects client price/status tampering and computes mixed day+night & after-midnight totals', async () => {
    // Reject tampered price/status fields
    const tampered = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '17:00',
        durationHours: 2,
        totalAmount: 1,
        status: 'CONFIRMED',
      });
    assert.equal(tampered.status, 400);

    // Reject past slot
    const pastAttempt = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pitchId: pitch1.id,
        date: pastDate,
        startTime: '17:00',
        durationHours: 1,
      });
    assert.equal(pastAttempt.status, 400);

    // Mixed day (17:00 = 250) + night (18:00 = 350) = 600 pitchSubtotal + 5 EGP platform fee = 605 total, deposit = 305, remaining = 300
    const lockRes = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '17:00',
        durationHours: 2,
      });
    assert.equal(lockRes.status, 201);
    const booking = lockRes.body.data.booking;
    assert.equal(booking.status, 'PENDING_PAYMENT');
    assert.equal(booking.pitchSubtotal, 600);
    assert.equal(booking.platformFee, 5);
    assert.equal(booking.totalAmount, 605);
    assert.equal(booking.depositRequired, 305);
    assert.equal(booking.remainingOnSite, 300);
    assert.equal(booking.slotBreakdown.length, 2);
    assert.equal(booking.clientIpHash, undefined);
    assert.ok(booking.lockExpiresAt);

    // Public availability must show 17:00 and 18:00 as PENDING_PAYMENT without exposing customer info
    const availRes = await request(app).get(
      `/api/pitches/${pitch1.id}/availability?date=${futureDate}`
    );
    const s17 = availRes.body.data.slots.find((s) => s.startHour === 17);
    const s18 = availRes.body.data.slots.find((s) => s.startHour === 18);
    assert.equal(s17.status, 'PENDING_PAYMENT');
    assert.equal(s18.status, 'PENDING_PAYMENT');
    assert.equal(s17.customerPhone, undefined);
    assert.equal(s17.customerName, undefined);

    // Partial overlap (16:00 for 2h overlaps 17:00) must fail with 409 and leave 16:00 AVAILABLE
    const overlapRes = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${otherCustomerToken}`)
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '16:00',
        durationHours: 2,
      });
    assert.equal(overlapRes.status, 409);

    const availAfterOverlap = await request(app).get(
      `/api/pitches/${pitch1.id}/availability?date=${futureDate}`
    );
    assert.equal(
      availAfterOverlap.body.data.slots.find((s) => s.startHour === 16).status,
      'AVAILABLE'
    );

    // Customer cancels own pending lock cleanly
    const cancelRes = await request(app)
      .post(`/api/bookings/${booking.bookingCode}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.data.booking.status, 'CANCELLED');

    // Cross-midnight consecutive booking (23:00 for 2 hours -> 23:00 to 01:00 next day)
    const midnightRes = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pitchId: pitch2.id,
        date: futureDate,
        startTime: '23:00',
        durationHours: 2,
      });
    assert.equal(midnightRes.status, 201);
    assert.equal(midnightRes.body.data.booking.startTimeLabel, '23:00');
    assert.equal(midnightRes.body.data.booking.endTimeLabel, '01:00');
    assert.equal(midnightRes.body.data.booking.pitchSubtotal, 900); // 450 * 2
    assert.equal(midnightRes.body.data.booking.platformFee, 5);
    assert.equal(midnightRes.body.data.booking.totalAmount, 905);
    assert.equal(midnightRes.body.data.booking.depositRequired, 205); // FIXED 200 + 5 fee
    assert.equal(midnightRes.body.data.booking.remainingOnSite, 700);

    // Clean up pending lock before concurrency test
    await request(app)
      .post(`/api/bookings/${midnightRes.body.data.booking.bookingCode}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`);
  });

  it('4. Prevents double-booking under 5 simultaneous concurrent lock requests (exactly 1 succeeds, 4 get 409)', async () => {
    const concurrentRequests = Array.from({ length: 5 }, (_, idx) =>
      request(app)
        .post('/api/bookings/lock')
        .send({
          pitchId: pitch1.id,
          date: futureDate,
          startTime: '20:00',
          durationHours: 1,
          customerName: `Racer ${idx + 1}`,
          customerPhone: `+20105555000${idx}`,
        })
    );

    const results = await Promise.all(concurrentRequests);
    const created = results.filter((r) => r.status === 201);
    const conflicts = results.filter((r) => r.status === 409);

    try {
      assert.equal(created.length, 1, `Expected 1 winner, got ${created.length}`);
      assert.equal(conflicts.length, 4, `Expected 4 conflicts, got ${conflicts.length}`);

      // Confirm only 1 BookingSlot exists for that pitch/hour
      const winnerId = created[0].body.data.booking.id;
      const slotCount = await BookingSlot.countDocuments({ booking: winnerId });
      assert.equal(slotCount, 1);
    } finally {
      for (const win of created) {
        await request(app)
          .patch(`/api/bookings/admin/${win.body.data.booking.id}/status`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ status: 'CANCELLED', cancelReason: 'Concurrency test cleanup' });
      }
    }
  });

  it('5. Enforces anti-slot-hoarding (max 2 active locks) and auto-releases expired locks', async () => {
    const lock1 = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '10:00',
        durationHours: 1,
      });
    assert.equal(lock1.status, 201);

    const lock2 = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '11:00',
        durationHours: 1,
      });
    assert.equal(lock2.status, 201);

    // 3rd simultaneous pending lock must be blocked with 429
    const lock3 = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '12:00',
        durationHours: 1,
      });
    assert.equal(lock3.status, 429);

    // Force lock1 to expire in DB, then verify another customer can immediately book 10:00
    const lock1Id = lock1.body.data.booking.id;
    const pastExpiry = new Date(Date.now() - 60 * 1000);
    await Promise.all([
      Booking.updateOne({ _id: lock1Id }, { $set: { lockExpiresAt: pastExpiry } }),
      BookingSlot.updateMany({ booking: lock1Id }, { $set: { expiresAt: pastExpiry } }),
    ]);

    const rebookRes = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${otherCustomerToken}`)
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '10:00',
        durationHours: 1,
      });
    assert.equal(rebookRes.status, 201);

    const expiredDoc = await Booking.findById(lock1Id);
    assert.equal(expiredDoc.status, 'EXPIRED');

    // Clean up active locks
    await request(app)
      .post(`/api/bookings/${lock2.body.data.booking.bookingCode}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`);
    await request(app)
      .post(`/api/bookings/${rebookRes.body.data.booking.bookingCode}/cancel`)
      .set('Authorization', `Bearer ${otherCustomerToken}`);
  });

  it('6. Enforces customer privacy on lookup and /my, and prevents cross-user cancellation', async () => {
    const res = await request(app)
      .post('/api/bookings/lock')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '14:00',
        durationHours: 1,
      });
    assert.equal(res.status, 201);
    const { bookingCode } = res.body.data.booking;

    // Lookup with wrong phone returns 404 when phone is supplied
    const wrongPhone = await request(app).post('/api/bookings/lookup').send({
      bookingCode,
      customerPhone: '+201022222222',
    });
    assert.equal(wrongPhone.status, 404);

    // Code-only lookup succeeds and omits sensitive PII fields (phone/name)
    const codeOnlyLookup = await request(app).post('/api/bookings/lookup').send({
      bookingCode,
    });
    assert.equal(codeOnlyLookup.status, 200);
    assert.equal(codeOnlyLookup.body.data.booking.bookingCode, bookingCode);
    assert.equal(codeOnlyLookup.body.data.booking.customerPhone, undefined);
    assert.equal(codeOnlyLookup.body.data.booking.customerName, undefined);

    // Another customer cannot cancel customer 1's booking
    const crossCancel = await request(app)
      .post(`/api/bookings/${bookingCode}/cancel`)
      .set('Authorization', `Bearer ${otherCustomerToken}`);
    assert.equal(crossCancel.status, 404);

    // /my returns only authenticated user's bookings
    const myRes = await request(app)
      .get('/api/bookings/my')
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(myRes.status, 200);
    assert.ok(myRes.body.data.bookings.some((b) => b.bookingCode === bookingCode));

    // Guest booking matching customer1's phone can be claimed into profile via POST /api/bookings/claim, while customer2 gets 404
    const guestSamePhone = await request(app).post('/api/bookings/lock').send({
      pitchId: pitch1.id,
      date: futureDate,
      startTime: '15:00',
      durationHours: 1,
      customerName: 'Guest Phone Match',
      customerPhone: '+201011111111',
    });
    assert.equal(guestSamePhone.status, 201);
    const guestCode = guestSamePhone.body.data.booking.bookingCode;

    const wrongClaim = await request(app)
      .post('/api/bookings/claim')
      .set('Authorization', `Bearer ${otherCustomerToken}`)
      .send({ bookingCode: guestCode });
    assert.equal(wrongClaim.status, 404);

    const validClaim = await request(app)
      .post('/api/bookings/claim')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ bookingCode: guestCode });
    assert.equal(validClaim.status, 200);
    assert.equal(validClaim.body.data.linkedCount, 1);

    // Clean up
    await request(app)
      .post(`/api/bookings/${bookingCode}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`);
    await request(app)
      .post(`/api/bookings/${guestCode}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`);
  });

  it('7. Admin schedule, manual walk-in booking, collect-remaining (idempotent), cancellation & pitch soft-delete', async () => {
    // Customer denied on admin routes
    const customerDenied = await request(app)
      .get(`/api/bookings/admin/schedule?date=${futureDate}`)
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(customerDenied.status, 403);

    // Admin creates manual walk-in booking (immediately CONFIRMED)
    const manualRes = await request(app)
      .post('/api/bookings/admin/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '21:00',
        durationHours: 2,
        customerName: 'Walk-in Captain',
        customerPhone: '+201033333333',
        source: 'ADMIN_WALK_IN',
        depositPaid: 200,
      });
    assert.equal(manualRes.status, 201);
    const walkIn = manualRes.body.data.booking;
    assert.equal(walkIn.status, 'CONFIRMED');
    assert.equal(walkIn.source, 'ADMIN_WALK_IN');
    assert.equal(walkIn.pitchSubtotal, 700); // 350 * 2
    assert.equal(walkIn.platformFee, 5);
    assert.equal(walkIn.totalAmount, 705);
    assert.equal(walkIn.depositPaid, 200);
    assert.equal(walkIn.remainingOnSite, 505);

    // Double-booking that confirmed slot fails with 409
    const doubleBook = await request(app)
      .post('/api/bookings/admin/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '22:00',
        durationHours: 1,
        customerName: 'Overlap Caller',
        customerPhone: '+201044444444',
        source: 'PHONE',
      });
    assert.equal(doubleBook.status, 409);

    // Admin schedule returns both pitches with walk-in booking linked on 21:00 & 22:00
    const schedRes = await request(app)
      .get(`/api/bookings/admin/schedule?date=${futureDate}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(schedRes.status, 200);
    const p1Sched = schedRes.body.data.schedule.find((s) => s.pitch.id === pitch1.id);
    assert.equal(p1Sched.slots.find((s) => s.startHour === 21).bookingId, walkIn.id);
    assert.equal(p1Sched.slots.find((s) => s.startHour === 22).bookingId, walkIn.id);

    // Admin collects remaining balance (505 EGP) -> remainingOnSite becomes 0
    const collectRes = await request(app)
      .post(`/api/bookings/admin/${walkIn.id}/collect-remaining`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    assert.equal(collectRes.status, 200);
    assert.equal(collectRes.body.data.collectedAmount, 505);
    assert.equal(collectRes.body.data.booking.remainingPaid, 505);
    assert.equal(collectRes.body.data.booking.remainingOnSite, 0);

    // Collecting remaining a second time returns 409 (idempotent guard)
    const collectAgain = await request(app)
      .post(`/api/bookings/admin/${walkIn.id}/collect-remaining`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    assert.equal(collectAgain.status, 409);

    // Admin cancels booking -> slots become AVAILABLE again
    const cancelRes = await request(app)
      .patch(`/api/bookings/admin/${walkIn.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CANCELLED', cancelReason: 'Rain' });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.data.booking.status, 'CANCELLED');

    const availAfterCancel = await request(app).get(
      `/api/pitches/${pitch1.id}/availability?date=${futureDate}`
    );
    assert.equal(
      availAfterCancel.body.data.slots.find((s) => s.startHour === 21).status,
      'AVAILABLE'
    );

    // Admin reschedules a booking from 16:00 (day 250+5=255) to 18:00 (night 350+5=355), freeing 16:00
    const forResched = await request(app)
      .post('/api/bookings/admin/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        pitchId: pitch1.id,
        date: futureDate,
        startTime: '16:00',
        durationHours: 1,
        customerName: 'Move Time Team',
        customerPhone: '+201055557777',
        depositPaid: 100,
      });
    assert.equal(forResched.status, 201);
    const movedId = forResched.body.data.booking.id;

    const reschedRes = await request(app)
      .patch(`/api/bookings/admin/${movedId}/reschedule`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ startTime: '18:00', durationHours: 1 });
    assert.equal(reschedRes.status, 200);
    assert.equal(reschedRes.body.data.booking.startTimeLabel, '18:00');
    assert.equal(reschedRes.body.data.booking.totalAmount, 355);
    assert.equal(reschedRes.body.data.booking.remainingOnSite, 255);

    const availAfterMove = await request(app).get(
      `/api/pitches/${pitch1.id}/availability?date=${futureDate}`
    );
    assert.equal(availAfterMove.body.data.slots.find((s) => s.startHour === 16).status, 'AVAILABLE');
    assert.equal(availAfterMove.body.data.slots.find((s) => s.startHour === 18).status, 'BOOKED');

    // Clean up moved booking
    await request(app)
      .patch(`/api/bookings/admin/${movedId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CANCELLED', cancelReason: 'Reschedule test cleanup' });

    // Deleting a pitch with booking history soft-disables it instead of hard-deleting
    const softDeleteRes = await request(app)
      .delete(`/api/pitches/${pitch1.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(softDeleteRes.status, 200);
    assert.equal(softDeleteRes.body.data.softDeleted, true);
    assert.equal(softDeleteRes.body.data.pitch.isActive, false);
  });

  it('7. Activates TCU memberCode across admin lookup, quick manual booking, admin bookings filter, and 2-factor public lookup', async () => {
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(meRes.status, 200);
    const memberCode = meRes.body.data.user.memberCode;
    assert.match(memberCode, /^TCU-[A-Z0-9]{6}$/);

    // Customer cannot access admin member lookup endpoint
    const forbiddenLookup = await request(app)
      .get(`/api/bookings/admin/member/${memberCode}`)
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(forbiddenLookup.status, 403);

    // Admin fetches player profile & bookings via TCU-...
    const adminMemberRes = await request(app)
      .get(`/api/bookings/admin/member/${memberCode}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminMemberRes.status, 200);
    assert.equal(adminMemberRes.body.data.member.memberCode, memberCode);
    assert.equal(adminMemberRes.body.data.member.name, 'Customer One');

    // Admin creates quick manual booking using ONLY memberCode (no name/phone needed)
    const manualByCode = await request(app)
      .post('/api/bookings/admin/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        pitchId: pitch2.id,
        date: futureDate,
        startTime: '14:00',
        durationHours: 1,
        memberCode,
        depositPaid: 100,
      });
    assert.equal(manualByCode.status, 201);
    const createdBooking = manualByCode.body.data.booking;
    assert.equal(createdBooking.customerName, 'Customer One');
    assert.equal(createdBooking.customerPhone, '+201011111111');
    assert.equal(createdBooking.loyaltyPointsAwarded, true);
    assert.equal(createdBooking.loyaltyPointsAmount, 50);

    // Booking is automatically saved in player's /api/bookings/my
    const myRes = await request(app)
      .get('/api/bookings/my')
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(myRes.status, 200);
    assert.ok(myRes.body.data.bookings.some((b) => b.bookingCode === createdBooking.bookingCode));

    // Admin bookings list filters by TCU-... and includes member summary card data
    const adminListRes = await request(app)
      .get(`/api/bookings/admin?search=${encodeURIComponent(memberCode)}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminListRes.status, 200);
    assert.equal(adminListRes.body.data.member.memberCode, memberCode);
    assert.ok(
      adminListRes.body.data.bookings.some((b) => b.bookingCode === createdBooking.bookingCode)
    );

    // If wrong optional phone is supplied alongside TCU-..., still rejects with 404
    const wrongPhoneLookup = await request(app)
      .post('/api/bookings/lookup')
      .send({ bookingCode: memberCode, customerPhone: '+201022222222' });
    assert.equal(wrongPhoneLookup.status, 404);

    // Public code-only lookup with TCU-... returns member points + bookings WITHOUT leaking phone PII
    const codeOnlyMemberLookup = await request(app)
      .post('/api/bookings/lookup')
      .send({ bookingCode: memberCode });
    assert.equal(codeOnlyMemberLookup.status, 200);
    assert.equal(codeOnlyMemberLookup.body.data.member.memberCode, memberCode);
    assert.equal(codeOnlyMemberLookup.body.data.member.phone, undefined);
    assert.ok(codeOnlyMemberLookup.body.data.member.pointsBalance >= 50);
    assert.ok(
      codeOnlyMemberLookup.body.data.seriesBookings.some(
        (b) => b.bookingCode === createdBooking.bookingCode && b.customerPhone === undefined
      )
    );
  });
});
