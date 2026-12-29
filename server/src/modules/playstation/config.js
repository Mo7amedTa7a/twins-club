/**
 * PlayStation Booking Module — Central Configuration
 * Edit this file to white-label or extract the PlayStation system for any other lounge.
 */
export const PS_CONFIG = Object.freeze({
  brandName: process.env.PS_BRAND_NAME || 'Twins PlayStation Lounge',
  bookingCodePrefix: process.env.PS_BOOKING_PREFIX || 'PS',
  seriesCodePrefix: process.env.PS_SERIES_PREFIX || 'PSS',
  // Set PS_STANDALONE_MODE=true when deploying this module as a standalone PS booking app
  standaloneMode: process.env.PS_STANDALONE_MODE === 'true',
  consoleTypes: Object.freeze(['PS5', 'PS4', 'VIP_ROOM']),
  playModes: Object.freeze(['SINGLE', 'MULTI']),
  defaultCurrency: 'EGP',
  defaultOpenHour: 12,
  defaultCloseHour: 28, // 04:00 AM next day
  defaultSinglePrice: 60,
  defaultMultiPrice: 90,
  defaultDepositType: 'PERCENTAGE',
  defaultDepositValue: 50,
  defaultMaxBookingHours: 6,
  maxRecurringWeeks: 4,
  draftHoldMinutes: 10,
  maxReceiptBytes: 2 * 1024 * 1024,
  cloudinaryFolder: process.env.PS_CLOUDINARY_FOLDER || 'twins-club/ps-receipts',
});
