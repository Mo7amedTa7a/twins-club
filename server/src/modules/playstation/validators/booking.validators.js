import { body, param, query } from 'express-validator';
import { DATE_REGEX, START_TIME_REGEX } from '../adapter.js';
import { PS_CONFIG } from '../config.js';
import { PS_BOOKING_SOURCES, PS_BOOKING_STATUSES } from '../models/PSBooking.js';
import { PS_PAYMENT_METHODS } from '../models/PSTransaction.js';

const PHONE_REGEX = /^\+?[0-9]{8,15}$/;
const PS_CODE_REGEX = new RegExp(
  `^(${PS_CONFIG.bookingCodePrefix}|${PS_CONFIG.seriesCodePrefix})-\\d{8}-[A-Z0-9]{6}$`,
  'i'
);

export const psBookingIdParamValidator = [
  param('id').isMongoId().withMessage('معرّف الحجز غير صالح'),
];

export const psBookingCodeParamValidator = [
  param('code').isString().trim().matches(PS_CODE_REGEX).withMessage('صيغة كود الحجز غير صالحة'),
];

export const createPSDraftValidator = [
  body('consoleId').isMongoId().withMessage('يرجى اختيار الجهاز'),
  body('date').isString().matches(DATE_REGEX).withMessage('التاريخ غير صالح'),
  body('startTime').isString().matches(START_TIME_REGEX).withMessage('ساعة البداية غير صالحة'),
  body('durationHours').isInt({ min: 1, max: 12 }).toInt(),
  body('playMode').optional().isIn(PS_CONFIG.playModes),
  body('repeatWeeks').optional().isInt({ min: 1, max: PS_CONFIG.maxRecurringWeeks }).toInt(),
  body('rewardCode').optional({ values: 'falsy' }).isString().trim().isLength({ min: 4, max: 30 }),
];

export const submitPSProofValidator = [
  ...psBookingCodeParamValidator,
  body('customerName')
    .isString()
    .trim()
    .isLength({ min: 2, max: 60 })
    .withMessage('الاسم يجب أن يكون بين حرفين و 60 حرفاً'),
  body('customerPhone')
    .isString()
    .trim()
    .matches(PHONE_REGEX)
    .withMessage('رقم الموبايل غير صحيح'),
  body('senderPhone')
    .isString()
    .trim()
    .matches(PHONE_REGEX)
    .withMessage('الرقم المحوّل منه مطلوب ويجب أن يكون صحيحاً'),
  body('transferReference').optional({ values: 'falsy' }).isString().trim().isLength({ max: 80 }),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 300 }),
  body('imageDataUrl').isString().notEmpty().withMessage('صورة إيصال التحويل مطلوبة'),
  body('fileName').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
];

export const cancelPSBookingValidator = [
  ...psBookingCodeParamValidator,
  body('customerPhone').optional({ values: 'falsy' }).isString().trim().matches(PHONE_REGEX),
  body('reason').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
];

export const adminPSScheduleQueryValidator = [
  query('date').optional().isString().matches(DATE_REGEX),
];

export const adminListPSBookingsValidator = [
  query('date').optional().isString().matches(DATE_REGEX),
  query('from').optional().isString().matches(DATE_REGEX),
  query('to').optional().isString().matches(DATE_REGEX),
  query('consoleId').optional().isMongoId(),
  query('status').optional().isIn([...PS_BOOKING_STATUSES, 'NEEDS_REVIEW']),
  query('search').optional().isString().trim().isLength({ max: 60 }),
  query('page').optional().isInt({ min: 1, max: 1000 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
];

export const adminManualPSBookingValidator = [
  body('consoleId').isMongoId(),
  body('date').isString().matches(DATE_REGEX),
  body('startTime').isString().matches(START_TIME_REGEX),
  body('durationHours').isInt({ min: 1, max: 12 }).toInt(),
  body('playMode').optional().isIn(PS_CONFIG.playModes),
  body('customerName').isString().trim().isLength({ min: 2, max: 60 }),
  body('customerPhone').isString().trim().matches(PHONE_REGEX),
  body('source').optional().isIn(PS_BOOKING_SOURCES),
  body('depositPaid').optional().isFloat({ min: 0, max: 100000 }).toFloat(),
  body('paymentMethod').optional().isIn(PS_PAYMENT_METHODS),
  body('repeatWeeks').optional().isInt({ min: 1, max: PS_CONFIG.maxRecurringWeeks }).toInt(),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 300 }),
];

export const adminUpdatePSStatusValidator = [
  ...psBookingIdParamValidator,
  body('status').isIn(['CONFIRMED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'NO_SHOW']),
  body('depositPaid').optional().isFloat({ min: 0, max: 100000 }).toFloat(),
  body('paymentMethod').optional().isIn(PS_PAYMENT_METHODS),
  body('cancelReason').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 300 }),
  body('scope').optional().isIn(['SINGLE', 'UPCOMING_SERIES']),
];

export const adminCollectPSRemainingValidator = [
  ...psBookingIdParamValidator,
  body('amount').optional().isFloat({ min: 0.01, max: 100000 }).toFloat(),
  body('paymentMethod').optional().isIn(PS_PAYMENT_METHODS),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 300 }),
];

export const adminReschedulePSValidator = [
  ...psBookingIdParamValidator,
  body('consoleId').optional().isMongoId(),
  body('date').optional().isString().matches(DATE_REGEX),
  body('startTime').optional().isString().matches(START_TIME_REGEX),
  body('durationHours').optional().isInt({ min: 1, max: 12 }).toInt(),
  body('playMode').optional().isIn(PS_CONFIG.playModes),
];
