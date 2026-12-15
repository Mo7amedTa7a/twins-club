import { Router } from 'express';
import {
  cancelMyPendingBooking,
  cancelMySeriesBooking,
  claimBookingToProfile,
  collectAdminRemainingBalance,
  createAdminManualBooking,
  createDraftLock,
  expireDraftLock,
  getAdminBookingById,
  getAdminMemberByCode,
  getAdminSchedule,
  getDraftLock,
  getMyBookings,
  listAdminBookings,
  lockBooking,
  lookupBooking,
  rescheduleAdminBooking,
  submitCashProof,
  updateAdminBookingStatus,
} from '../controllers/booking.controller.js';
import { authenticate, optionalAuthenticate } from '../middlewares/authenticate.js';
import {
  authorizeAnyPermission,
  authorizePermission,
} from '../middlewares/authorize.js';
import { bookingLockLimiter, bookingLookupLimiter } from '../middlewares/rateLimiters.js';
import { validate } from '../middlewares/validate.js';
import {
  adminCollectRemainingValidator,
  adminListBookingsQueryValidator,
  adminManualBookingValidator,
  adminRescheduleValidator,
  adminScheduleQueryValidator,
  adminUpdateStatusValidator,
  bookingCodeParamValidator,
  bookingIdParamValidator,
  claimBookingValidator,
  draftCodeParamValidator,
  draftLockValidator,
  lockBookingValidator,
  lookupBookingValidator,
  memberCodeParamValidator,
  seriesCodeParamValidator,
  submitCashProofValidator,
} from '../validators/booking.validators.js';

const router = Router();

// Customer & guest booking endpoints
router.post(
  '/draft-lock',
  bookingLockLimiter,
  optionalAuthenticate,
  validate(draftLockValidator),
  createDraftLock
);
router.get(
  '/draft/:code',
  optionalAuthenticate,
  validate(draftCodeParamValidator, { checkBodyExact: false }),
  getDraftLock
);
router.post(
  '/draft/:code/expire',
  optionalAuthenticate,
  validate(draftCodeParamValidator, { checkBodyExact: false }),
  expireDraftLock
);
router.post(
  '/draft/:code/submit-proof',
  optionalAuthenticate,
  validate(submitCashProofValidator),
  submitCashProof
);
router.post(
  '/lock',
  bookingLockLimiter,
  optionalAuthenticate,
  validate(lockBookingValidator),
  lockBooking
);
router.post('/lookup', bookingLookupLimiter, validate(lookupBookingValidator), lookupBooking);
router.get('/my', authenticate, getMyBookings);
router.post('/claim', authenticate, validate(claimBookingValidator), claimBookingToProfile);
router.post(
  '/series/:seriesCode/cancel',
  authenticate,
  validate(seriesCodeParamValidator, { checkBodyExact: false }),
  cancelMySeriesBooking
);
router.post(
  '/:bookingCode/cancel',
  authenticate,
  validate(bookingCodeParamValidator, { checkBodyExact: false }),
  cancelMyPendingBooking
);

// Admin, Super Admin & Authorized Staff operational schedule & booking management endpoints
router.get(
  '/admin/schedule',
  authenticate,
  authorizePermission('VIEW_SCHEDULE'),
  validate(adminScheduleQueryValidator, { checkBodyExact: false }),
  getAdminSchedule
);
router.get(
  '/admin',
  authenticate,
  authorizePermission('VIEW_BOOKINGS'),
  validate(adminListBookingsQueryValidator, { checkBodyExact: false }),
  listAdminBookings
);
router.post(
  '/admin/manual',
  authenticate,
  authorizePermission('CREATE_MANUAL_BOOKING'),
  validate(adminManualBookingValidator),
  createAdminManualBooking
);
router.get(
  '/admin/member/:memberCode',
  authenticate,
  authorizeAnyPermission('VIEW_SCHEDULE', 'VIEW_BOOKINGS', 'CREATE_MANUAL_BOOKING'),
  validate(memberCodeParamValidator, { checkBodyExact: false }),
  getAdminMemberByCode
);
router.get(
  '/admin/:id',
  authenticate,
  authorizeAnyPermission('VIEW_BOOKINGS', 'VIEW_SCHEDULE'),
  validate(bookingIdParamValidator, { checkBodyExact: false }),
  getAdminBookingById
);
router.patch(
  '/admin/:id/status',
  authenticate,
  authorizeAnyPermission('REVIEW_CASH_PAYMENTS', 'CANCEL_RESCHEDULE_BOOKINGS'),
  validate(adminUpdateStatusValidator),
  updateAdminBookingStatus
);
router.patch(
  '/admin/:id/reschedule',
  authenticate,
  authorizePermission('CANCEL_RESCHEDULE_BOOKINGS'),
  validate(adminRescheduleValidator),
  rescheduleAdminBooking
);
router.post(
  '/admin/:id/collect-remaining',
  authenticate,
  authorizePermission('REVIEW_CASH_PAYMENTS'),
  validate(adminCollectRemainingValidator),
  collectAdminRemainingBalance
);

export default router;
