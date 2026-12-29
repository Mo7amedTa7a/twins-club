import { Router } from 'express';
import {
  authenticate,
  authorizeAnyPermission,
  authorizePermission,
  bookingLockLimiter,
  bookingLookupLimiter,
  optionalAuthenticate,
  validate,
} from '../adapter.js';
import {
  getAdminConsoles,
  getAvailability,
  getPSSettings,
  getPublicConsoles,
  getRecurringPreview,
  patchConsole,
  patchPSSettings,
  postBulkProvisionConsoles,
  postCreateConsole,
  removeConsole,
} from '../controllers/console.controller.js';
import {
  getAdminBookings,
  getAdminSchedule,
  getLookupPSBooking,
  getMinePSBookings,
  getPSDraft,
  patchAdminReschedule,
  patchAdminStatus,
  postAdminCollectRemaining,
  postAdminManualBooking,
  postCancelPSBooking,
  postCreatePSDraft,
  postReleasePSDraft,
  postSubmitPSProof,
} from '../controllers/psBooking.controller.js';
import {
  getPSExpenses,
  getPSKpi,
  getPSSummary,
  getPSTransactions,
  patchVoidPSExpense,
  postPSExpense,
  postPSRefund,
} from '../controllers/psFinance.controller.js';
import {
  deletePSSessionExtra,
  getPSLiveBoard,
  patchExtendPSSession,
  patchSwitchPSSessionMode,
  patchTransferPSSession,
  postAddPSSessionExtra,
  postCancelPSSession,
  postCheckoutPSSession,
  postQuickCalculatePSSession,
  postStartPSSession,
} from '../controllers/psSession.controller.js';
import { requirePlayStationEnabled } from '../middlewares/featureGuard.js';
import {
  adminCollectPSRemainingValidator,
  adminListPSBookingsValidator,
  adminManualPSBookingValidator,
  adminPSScheduleQueryValidator,
  adminReschedulePSValidator,
  adminUpdatePSStatusValidator,
  cancelPSBookingValidator,
  createPSDraftValidator,
  psBookingCodeParamValidator,
  submitPSProofValidator,
} from '../validators/booking.validators.js';
import {
  bulkProvisionConsolesValidator,
  consoleAvailabilityValidator,
  consoleIdParamValidator,
  consoleRecurringPreviewValidator,
  createConsoleValidator,
  updateConsoleValidator,
  updatePSSettingsValidator,
} from '../validators/console.validators.js';
import {
  createPSExpenseValidator,
  psExpensesQueryValidator,
  psFinanceSummaryQueryValidator,
  psRefundValidator,
  psTransactionsQueryValidator,
  voidPSExpenseValidator,
} from '../validators/finance.validators.js';
import {
  addPSSessionExtraValidator,
  cancelPSSessionValidator,
  checkoutPSSessionValidator,
  extendPSSessionValidator,
  psSessionBoardQueryValidator,
  quickCalculatePSSessionValidator,
  removePSSessionExtraValidator,
  startPSSessionValidator,
  switchPSSessionModeValidator,
  transferPSSessionValidator,
} from '../validators/session.validators.js';

const router = Router();

// =========================================================================
// 1. PUBLIC / CUSTOMER ROUTES (Protected by Super Admin feature flag!)
// =========================================================================
router.get('/consoles', requirePlayStationEnabled, getPublicConsoles);
router.get(
  '/consoles/:id/availability',
  requirePlayStationEnabled,
  validate(consoleAvailabilityValidator, { checkBodyExact: false }),
  getAvailability
);
router.get(
  '/consoles/:id/recurring-preview',
  requirePlayStationEnabled,
  validate(consoleRecurringPreviewValidator, { checkBodyExact: false }),
  getRecurringPreview
);

router.post(
  '/bookings/draft',
  requirePlayStationEnabled,
  bookingLockLimiter,
  optionalAuthenticate,
  validate(createPSDraftValidator),
  postCreatePSDraft
);
router.get(
  '/bookings/draft/:code',
  requirePlayStationEnabled,
  optionalAuthenticate,
  validate(psBookingCodeParamValidator, { checkBodyExact: false }),
  getPSDraft
);
router.post(
  '/bookings/draft/:code/release',
  requirePlayStationEnabled,
  optionalAuthenticate,
  validate(psBookingCodeParamValidator, { checkBodyExact: false }),
  postReleasePSDraft
);
router.post(
  '/bookings/draft/:code/submit-proof',
  requirePlayStationEnabled,
  bookingLockLimiter,
  optionalAuthenticate,
  validate(submitPSProofValidator),
  postSubmitPSProof
);
router.get(
  '/bookings/my',
  authenticate,
  requirePlayStationEnabled,
  getMinePSBookings
);
router.get(
  '/bookings/lookup/:code',
  requirePlayStationEnabled,
  bookingLookupLimiter,
  validate(psBookingCodeParamValidator, { checkBodyExact: false }),
  getLookupPSBooking
);
router.post(
  '/bookings/:code/cancel',
  requirePlayStationEnabled,
  optionalAuthenticate,
  validate(cancelPSBookingValidator),
  postCancelPSBooking
);

// =========================================================================
// 2. ADMIN & STAFF ROUTES (Accessible before launch so Admin can set up consoles)
// =========================================================================
router.get(
  '/settings',
  authenticate,
  authorizeAnyPermission(
    'PS_VIEW_SCHEDULE',
    'PS_VIEW_BOOKINGS',
    'PS_CREATE_MANUAL_BOOKING',
    'PS_MANAGE_CONSOLES',
    'PS_VIEW_FINANCE'
  ),
  getPSSettings
);
router.patch(
  '/settings',
  authenticate,
  authorizePermission('PS_MANAGE_CONSOLES'),
  validate(updatePSSettingsValidator),
  patchPSSettings
);

router.get(
  '/consoles/admin/all',
  authenticate,
  authorizeAnyPermission(
    'PS_VIEW_SCHEDULE',
    'PS_VIEW_BOOKINGS',
    'PS_CREATE_MANUAL_BOOKING',
    'PS_VIEW_FINANCE',
    'PS_MANAGE_CONSOLES'
  ),
  getAdminConsoles
);
router.post(
  '/consoles',
  authenticate,
  authorizePermission('PS_MANAGE_CONSOLES'),
  validate(createConsoleValidator),
  postCreateConsole
);
router.post(
  '/consoles/bulk-provision',
  authenticate,
  authorizePermission('PS_MANAGE_CONSOLES'),
  validate(bulkProvisionConsolesValidator),
  postBulkProvisionConsoles
);
router.patch(
  '/consoles/:id',
  authenticate,
  authorizePermission('PS_MANAGE_CONSOLES'),
  validate(updateConsoleValidator),
  patchConsole
);
router.delete(
  '/consoles/:id',
  authenticate,
  authorizePermission('PS_MANAGE_CONSOLES'),
  validate(consoleIdParamValidator, { checkBodyExact: false }),
  removeConsole
);

router.get(
  '/bookings/admin/schedule',
  authenticate,
  authorizePermission('PS_VIEW_SCHEDULE'),
  validate(adminPSScheduleQueryValidator, { checkBodyExact: false }),
  getAdminSchedule
);
router.get(
  '/bookings/admin',
  authenticate,
  authorizePermission('PS_VIEW_BOOKINGS'),
  validate(adminListPSBookingsValidator, { checkBodyExact: false }),
  getAdminBookings
);
router.post(
  '/bookings/admin/manual',
  authenticate,
  authorizePermission('PS_CREATE_MANUAL_BOOKING'),
  validate(adminManualPSBookingValidator),
  postAdminManualBooking
);
router.patch(
  '/bookings/admin/:id/status',
  authenticate,
  authorizeAnyPermission('PS_REVIEW_CASH_PAYMENTS', 'PS_CANCEL_RESCHEDULE_BOOKINGS'),
  validate(adminUpdatePSStatusValidator),
  patchAdminStatus
);
router.post(
  '/bookings/admin/:id/collect-remaining',
  authenticate,
  authorizePermission('PS_REVIEW_CASH_PAYMENTS'),
  validate(adminCollectPSRemainingValidator),
  postAdminCollectRemaining
);
router.patch(
  '/bookings/admin/:id/reschedule',
  authenticate,
  authorizePermission('PS_CANCEL_RESCHEDULE_BOOKINGS'),
  validate(adminReschedulePSValidator),
  patchAdminReschedule
);

// =========================================================================
// 3. PLAYSTATION FINANCE LEDGER ROUTES
// =========================================================================
router.get(
  '/finance/kpi',
  authenticate,
  authorizePermission('PS_VIEW_FINANCE'),
  getPSKpi
);
router.get(
  '/finance/summary',
  authenticate,
  authorizePermission('PS_VIEW_FINANCE'),
  validate(psFinanceSummaryQueryValidator, { checkBodyExact: false }),
  getPSSummary
);
router.get(
  '/finance/transactions',
  authenticate,
  authorizePermission('PS_VIEW_FINANCE'),
  validate(psTransactionsQueryValidator, { checkBodyExact: false }),
  getPSTransactions
);
router.post(
  '/finance/refunds',
  authenticate,
  authorizePermission('PS_MANAGE_EXPENSES_REFUNDS'),
  validate(psRefundValidator),
  postPSRefund
);
router.get(
  '/finance/expenses',
  authenticate,
  authorizeAnyPermission('PS_VIEW_FINANCE', 'PS_MANAGE_EXPENSES_REFUNDS'),
  validate(psExpensesQueryValidator, { checkBodyExact: false }),
  getPSExpenses
);
router.post(
  '/finance/expenses',
  authenticate,
  authorizePermission('PS_MANAGE_EXPENSES_REFUNDS'),
  validate(createPSExpenseValidator),
  postPSExpense
);
router.patch(
  '/finance/expenses/:id/void',
  authenticate,
  authorizePermission('PS_MANAGE_EXPENSES_REFUNDS'),
  validate(voidPSExpenseValidator),
  patchVoidPSExpense
);

// =========================================================================
// 4. PLAYSTATION LIVE TIMER SESSIONS (POS / OPEN & TIMED PLAY)
// =========================================================================
router.get(
  '/sessions/live',
  authenticate,
  authorizeAnyPermission(
    'PS_VIEW_SCHEDULE',
    'PS_CREATE_MANUAL_BOOKING',
    'PS_REVIEW_CASH_PAYMENTS'
  ),
  validate(psSessionBoardQueryValidator, { checkBodyExact: false }),
  getPSLiveBoard
);
router.post(
  '/sessions/start',
  authenticate,
  authorizePermission('PS_CREATE_MANUAL_BOOKING'),
  validate(startPSSessionValidator),
  postStartPSSession
);
router.post(
  '/sessions/quick-record',
  authenticate,
  authorizePermission('PS_CREATE_MANUAL_BOOKING'),
  validate(quickCalculatePSSessionValidator),
  postQuickCalculatePSSession
);
router.patch(
  '/sessions/:id/mode',
  authenticate,
  authorizePermission('PS_CREATE_MANUAL_BOOKING'),
  validate(switchPSSessionModeValidator),
  patchSwitchPSSessionMode
);
router.patch(
  '/sessions/:id/extend',
  authenticate,
  authorizePermission('PS_CREATE_MANUAL_BOOKING'),
  validate(extendPSSessionValidator),
  patchExtendPSSession
);
router.patch(
  '/sessions/:id/transfer',
  authenticate,
  authorizePermission('PS_CREATE_MANUAL_BOOKING'),
  validate(transferPSSessionValidator),
  patchTransferPSSession
);
router.post(
  '/sessions/:id/extras',
  authenticate,
  authorizePermission('PS_CREATE_MANUAL_BOOKING'),
  validate(addPSSessionExtraValidator),
  postAddPSSessionExtra
);
router.delete(
  '/sessions/:id/extras/:extraId',
  authenticate,
  authorizePermission('PS_CREATE_MANUAL_BOOKING'),
  validate(removePSSessionExtraValidator, { checkBodyExact: false }),
  deletePSSessionExtra
);
router.post(
  '/sessions/:id/checkout',
  authenticate,
  authorizeAnyPermission('PS_CREATE_MANUAL_BOOKING', 'PS_REVIEW_CASH_PAYMENTS'),
  validate(checkoutPSSessionValidator),
  postCheckoutPSSession
);
router.post(
  '/sessions/:id/cancel',
  authenticate,
  authorizeAnyPermission('PS_CREATE_MANUAL_BOOKING', 'PS_CANCEL_RESCHEDULE_BOOKINGS'),
  validate(cancelPSSessionValidator),
  postCancelPSSession
);

export default router;
