/**
 * PlayStation Module Core Adapter
 * Single bridge to host application infrastructure (auth, settings, cloudinary, telegram, loyalty).
 * To extract this module into a standalone PlayStation server, only update this file + config.js.
 */
export { supportsTransactions } from '../../config/db.js';
export { config as hostConfig } from '../../config/env.js';
export { authenticate, optionalAuthenticate } from '../../middlewares/authenticate.js';
export {
  authorize,
  authorizeAnyPermission,
  authorizePermission,
} from '../../middlewares/authorize.js';
export {
  bookingLockLimiter,
  bookingLookupLimiter,
} from '../../middlewares/rateLimiters.js';
export { validate } from '../../middlewares/validate.js';
export { LoyaltyReward } from '../../models/LoyaltyReward.js';
export { getPlatformSettings } from '../../models/PlatformSettings.js';
export { User } from '../../models/User.js';
export {
  deleteReceiptFromCloudinary,
  isCloudinaryDestroyConfigured,
  uploadReceiptToCloudinary,
} from '../../services/cloudinary.service.js';
export {
  awardModuleBookingLoyaltyPoints,
  clawbackModuleBookingLoyaltyPoints,
} from '../../services/loyalty.service.js';
export {
  buildAdminFilterInlineKeyboard,
  callTelegramBotMethod,
  escapeHtml,
  sendTelegramToAdmins,
} from '../../services/telegram.service.js';
export { AppError } from '../../utils/AppError.js';
export { catchAsync } from '../../utils/catchAsync.js';
export { calculatePlatformFee, roundMoney } from '../../utils/pricing.js';
export {
  DATE_REGEX,
  START_TIME_REGEX,
  addCalendarDays,
  diffCalendarDays,
  formatHourLabel,
  generateOperatingDaySlots,
  getClubTodayDateString,
  parseDateString,
  resolveSlotWindow,
} from '../../utils/timeSlots.js';
