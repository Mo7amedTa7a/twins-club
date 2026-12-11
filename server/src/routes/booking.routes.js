import { Router } from 'express';
import {
  cancelMyPendingBooking,
  cancelMySeriesBooking,
  collectAdminRemainingBalance,
  createAdminManualBooking,
  getAdminBookingById,
  getAdminSchedule,
  getMyBookings,
  listAdminBookings,
  lockBooking,
  lookupBooking,
  updateAdminBookingStatus,
} from '../controllers/booking.controller.js';
import { authenticate, optionalAuthenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { bookingLockLimiter, bookingLookupLimiter } from '../middlewares/rateLimiters.js';
import { validate } from '../middlewares/validate.js';
import {
  adminCollectRemainingValidator,
  adminListBookingsQueryValidator,
  adminManualBookingValidator,
  adminScheduleQueryValidator,
  adminUpdateStatusValidator,
  bookingCodeParamValidator,
  bookingIdParamValidator,
  lockBookingValidator,
  lookupBookingValidator,
  seriesCodeParamValidator,
} from '../validators/booking.validators.js';

const router = Router();

// Customer & guest booking endpoints
router.post(
  '/lock',
  bookingLockLimiter,
  optionalAuthenticate,
  validate(lockBookingValidator),
  lockBooking
);
router.post('/lookup', bookingLookupLimiter, validate(lookupBookingValidator), lookupBooking);
router.get('/my', authenticate, getMyBookings);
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

// Admin & Super Admin operational schedule & booking management endpoints
router.get(
  '/admin/schedule',
  authenticate,
  authorize('admin', 'super_admin'),
  validate(adminScheduleQueryValidator, { checkBodyExact: false }),
  getAdminSchedule
);
router.get(
  '/admin',
  authenticate,
  authorize('admin', 'super_admin'),
  validate(adminListBookingsQueryValidator, { checkBodyExact: false }),
  listAdminBookings
);
router.post(
  '/admin/manual',
  authenticate,
  authorize('admin', 'super_admin'),
  validate(adminManualBookingValidator),
  createAdminManualBooking
);
router.get(
  '/admin/:id',
  authenticate,
  authorize('admin', 'super_admin'),
  validate(bookingIdParamValidator, { checkBodyExact: false }),
  getAdminBookingById
);
router.patch(
  '/admin/:id/status',
  authenticate,
  authorize('admin', 'super_admin'),
  validate(adminUpdateStatusValidator),
  updateAdminBookingStatus
);
router.post(
  '/admin/:id/collect-remaining',
  authenticate,
  authorize('admin', 'super_admin'),
  validate(adminCollectRemainingValidator),
  collectAdminRemainingBalance
);

export default router;
