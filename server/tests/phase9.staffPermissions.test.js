import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.PORT = process.env.PORT || '5000';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/twins_club_test_phase9';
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
const { BookingSlot } = await import('../src/models/BookingSlot.js');
const { Pitch } = await import('../src/models/Pitch.js');
const { PlatformSettings } = await import('../src/models/PlatformSettings.js');
const { Transaction } = await import('../src/models/Transaction.js');
const { User } = await import('../src/models/User.js');
const { setTelegramTransport } = await import('../src/services/telegram.service.js');
const { addCalendarDays, getClubTodayDateString } = await import('../src/utils/timeSlots.js');

describe('Phase 9 - Club Staff Accounts with Granular Permissions & RBAC Enforcement', () => {
  const todayDate = getClubTodayDateString('Africa/Cairo');
  const futureDate = addCalendarDays(todayDate, 2);

  let adminToken;
  let adminUserId;
  let customerToken;
  let pitch;
  let staffId;
  let staffToken;
  let staffRefreshCookies;
  let manualBookingId;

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

    setTelegramTransport(async ({ chatId }) => ({ ok: true, chatId }));

    const adm = await request(app).post('/api/auth/register').send({
      name: 'Club Owner Admin',
      phone: '+201088000001',
      password: 'Password123',
    });
    assert.equal(adm.status, 201);
    adminUserId = adm.body.data.user.id;
    await User.updateOne({ _id: adminUserId }, { $set: { role: 'admin', isVerified: true } });
    adminToken = adm.body.data.accessToken;

    const cust = await request(app).post('/api/auth/register').send({
      name: 'Regular Player',
      phone: '+201088000002',
      password: 'Password123',
    });
    assert.equal(cust.status, 201);
    customerToken = cust.body.data.accessToken;

    const pRes = await request(app)
      .post('/api/pitches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Staff Test Pitch 1',
        slug: 'staff-test-pitch-1',
        type: '5v5',
        dayPricePerHour: 250,
        nightPricePerHour: 300,
        nightStartHour: 18,
        openHour: 8,
        closeHour: 26,
        depositType: 'PERCENTAGE',
        depositValue: 50,
      });
    assert.equal(pRes.status, 201);
    pitch = pRes.body.data.pitch;
  });

  after(async () => {
    setTelegramTransport(null);
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });

  it('1. Allows Club Admin to create a staff account with specific permissions while blocking customer access', async () => {
    const custDenied = await request(app)
      .get('/api/staff')
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(custDenied.status, 403);

    const badPerm = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Bad Perm Staff',
        phone: '+201088000099',
        password: 'StaffPass123',
        staffPermissions: ['SUPER_SECRET_HACK'],
      });
    assert.equal(badPerm.status, 400);

    const createRes = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Ahmed Cashier',
        phone: '+201088000010',
        password: 'StaffPass123',
        staffPermissions: [
          'VIEW_SCHEDULE',
          'VIEW_BOOKINGS',
          'CREATE_MANUAL_BOOKING',
          'REVIEW_CASH_PAYMENTS',
        ],
      });
    assert.equal(createRes.status, 201);
    staffId = createRes.body.data.staff.id;
    assert.equal(createRes.body.data.staff.role, 'staff');
    assert.equal(createRes.body.data.staff.isActive, true);
    assert.deepEqual(createRes.body.data.staff.staffPermissions, [
      'VIEW_SCHEDULE',
      'VIEW_BOOKINGS',
      'CREATE_MANUAL_BOOKING',
      'REVIEW_CASH_PAYMENTS',
    ]);

    const loginRes = await request(app).post('/api/auth/login').send({
      phone: '+201088000010',
      password: 'StaffPass123',
    });
    assert.equal(loginRes.status, 200);
    staffToken = loginRes.body.data.accessToken;
    staffRefreshCookies = loginRes.headers['set-cookie'];
    assert.equal(loginRes.body.data.user.role, 'staff');
  });

  it('2. Enforces granted permissions and rejects unauthorized operational, finance, pitch, and staff-admin endpoints with 403', async () => {
    // Allowed: schedule, bookings list, admin pitch dropdown, manual booking
    const schedRes = await request(app)
      .get(`/api/bookings/admin/schedule?date=${futureDate}`)
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(schedRes.status, 200);

    const bookingsRes = await request(app)
      .get('/api/bookings/admin')
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(bookingsRes.status, 200);

    const pitchesRes = await request(app)
      .get('/api/pitches/admin/all')
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(pitchesRes.status, 200);

    const walkInRes = await request(app)
      .post('/api/bookings/admin/manual')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        pitchId: pitch.id,
        date: futureDate,
        startTime: '19:00',
        durationHours: 1,
        customerName: 'WalkIn Client',
        customerPhone: '+201077770001',
        depositPaid: 155,
      });
    assert.equal(walkInRes.status, 201);
    manualBookingId = walkInRes.body.data.booking.id;

    // Allowed: collect remaining (REVIEW_CASH_PAYMENTS)
    const collectRes = await request(app)
      .post(`/api/bookings/admin/${manualBookingId}/collect-remaining`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ paymentMethod: 'CASH' });
    assert.equal(collectRes.status, 200);

    // Blocked (403): cancel or reschedule without CANCEL_RESCHEDULE_BOOKINGS
    const cancelDenied = await request(app)
      .patch(`/api/bookings/admin/${manualBookingId}/status`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ status: 'CANCELLED', cancelReason: 'Unauthorized attempt' });
    assert.equal(cancelDenied.status, 403);

    const reschedDenied = await request(app)
      .patch(`/api/bookings/admin/${manualBookingId}/reschedule`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ date: futureDate, startTime: '20:00', durationHours: 1 });
    assert.equal(reschedDenied.status, 403);

    // Blocked (403): finance, pitch edits, staff management, super admin
    const financeDenied = await request(app)
      .get('/api/finance/kpi')
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(financeDenied.status, 403);

    const pitchEditDenied = await request(app)
      .patch(`/api/pitches/${pitch.id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ dayPricePerHour: 100 });
    assert.equal(pitchEditDenied.status, 403);

    const staffMgmtDenied = await request(app)
      .get('/api/staff')
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(staffMgmtDenied.status, 403);

    const superAdminDenied = await request(app)
      .get('/api/super-admin/analytics')
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(superAdminDenied.status, 403);
  });

  it('3. Dynamically updates permissions, protects non-staff targets, and blocks disabled staff sessions immediately', async () => {
    // Admin cannot tamper with another admin via /api/staff
    const protectAdminRes = await request(app)
      .patch(`/api/staff/${adminUserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ staffPermissions: ['VIEW_SCHEDULE'] });
    assert.equal(protectAdminRes.status, 403);

    // Switch staff to finance viewer only
    const switchPermRes = await request(app)
      .patch(`/api/staff/${staffId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ staffPermissions: ['VIEW_FINANCE'] });
    assert.equal(switchPermRes.status, 200);

    // Same existing token immediately reflects DB permissions
    const finAllowed = await request(app)
      .get('/api/finance/kpi')
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(finAllowed.status, 200);

    const schedNowDenied = await request(app)
      .get(`/api/bookings/admin/schedule?date=${futureDate}`)
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(schedNowDenied.status, 403);

    // Disable staff account -> existing token, refresh, and login all fail immediately
    const disableRes = await request(app)
      .patch(`/api/staff/${staffId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    assert.equal(disableRes.status, 200);
    assert.equal(disableRes.body.data.staff.isActive, false);

    const disabledApiRes = await request(app)
      .get('/api/finance/kpi')
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(disabledApiRes.status, 401);

    const disabledRefreshRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', staffRefreshCookies);
    assert.equal(disabledRefreshRes.status, 401);

    const disabledLoginRes = await request(app).post('/api/auth/login').send({
      phone: '+201088000010',
      password: 'StaffPass123',
    });
    assert.equal(disabledLoginRes.status, 403);

    // Staff with recorded booking cannot be hard-deleted (409 preserves audit trail)
    const deleteLinkedDenied = await request(app)
      .delete(`/api/staff/${staffId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(deleteLinkedDenied.status, 409);
  });
});
