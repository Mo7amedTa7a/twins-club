import { body, param, query } from 'express-validator';
import { BOOKING_SOURCES, BOOKING_STATUSES } from '../models/Booking.js';
import { PAYMENT_METHODS } from '../models/Transaction.js';
import { DATE_REGEX, START_TIME_REGEX } from '../utils/timeSlots.js';

const PHONE_REGEX = /^\+?[0-9]{8,15}$/;
const BOOKING_CODE_REGEX = /^TC-\d{8}-[A-Z0-9]{6}$/;
const SERIES_CODE_REGEX = /^SER-\d{8}-[A-Z0-9]{6}$/;
const LOOKUP_CODE_REGEX = /^(TC|SER)-\d{8}-[A-Z0-9]{6}$/;
const REWARD_CODE_REGEX = /^FREE-[A-Z0-9]{6}$/;

const sanitizePhone = (value) => {
  if (typeof value !== 'string') return value;
  return value.trim().replace(/[\s-]+/g, '');
};

export const lockBookingValidator = [
  body('pitchId').isMongoId().withMessage('Invalid pitchId'),

  body('date')
    .isString()
    .matches(DATE_REGEX)
    .withMessage('date must be in YYYY-MM-DD format'),

  body('startTime')
    .isString()
    .matches(START_TIME_REGEX)
    .withMessage('startTime must be on the hour in HH:00 format (e.g. 16:00)'),

  body('durationHours')
    .isInt({ min: 1, max: 6 })
    .withMessage('durationHours must be an integer between 1 and 6')
    .toInt(),

  body('repeatWeeks')
    .optional()
    .isInt({ min: 1, max: 4 })
    .withMessage('repeatWeeks must be an integer between 1 and 4')
    .toInt(),

  body('skipConflicts').optional().isBoolean().toBoolean(),
  body('fullPrepayment').optional().isBoolean().toBoolean(),

  body('repeatWeeks')
    .optional()
    .isInt({ min: 1, max: 4 })
    .withMessage('repeatWeeks must be an integer between 1 and 4')
    .toInt(),

  body('skipConflicts')
    .optional()
    .isBoolean()
    .withMessage('skipConflicts must be a boolean')
    .toBoolean(),

  body('customerName')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 2, max: 60 })
    .withMessage('customerName must be between 2 and 60 characters'),

  body('customerPhone')
    .optional()
    .isString()
    .customSanitizer(sanitizePhone)
    .matches(PHONE_REGEX)
    .withMessage('customerPhone must be 8 to 15 digits (optional leading +)'),

  body('notes')
    .optional({ values: 'falsy' })
    .isString()
    .trim()
    .isLength({ max: 300 })
    .withMessage('notes must be at most 300 characters'),

  body('rewardCode')
    .optional({ values: 'falsy' })
    .isString()
    .trim()
    .toUpperCase()
    .matches(REWARD_CODE_REGEX)
    .withMessage('Invalid rewardCode format (expected FREE-XXXXXX)'),
];

export const lookupBookingValidator = [
  body('bookingCode')
    .isString()
    .trim()
    .toUpperCase()
    .matches(LOOKUP_CODE_REGEX)
    .withMessage('Invalid bookingCode format'),

  body('customerPhone')
    .isString()
    .customSanitizer(sanitizePhone)
    .matches(PHONE_REGEX)
    .withMessage('customerPhone must be 8 to 15 digits (optional leading +)'),
];

export const bookingCodeParamValidator = [
  param('bookingCode')
    .isString()
    .trim()
    .toUpperCase()
    .matches(BOOKING_CODE_REGEX)
    .withMessage('Invalid bookingCode format'),
];

export const seriesCodeParamValidator = [
  param('seriesCode')
    .isString()
    .trim()
    .toUpperCase()
    .matches(SERIES_CODE_REGEX)
    .withMessage('Invalid seriesCode format'),
];

export const bookingIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid booking ID'),
];

export const adminScheduleQueryValidator = [
  query('date')
    .optional()
    .isString()
    .matches(DATE_REGEX)
    .withMessage('date must be in YYYY-MM-DD format'),
];

export const adminListBookingsQueryValidator = [
  query('date').optional().isString().matches(DATE_REGEX),
  query('from').optional().isString().matches(DATE_REGEX),
  query('to').optional().isString().matches(DATE_REGEX),
  query('pitchId').optional().isMongoId(),
  query('status').optional().isIn(BOOKING_STATUSES),
  query('source').optional().isIn(BOOKING_SOURCES),
  query('search').optional().isString().trim().isLength({ max: 60 }),
  query('page').optional().isInt({ min: 1, max: 1000 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
];

export const adminManualBookingValidator = [
  body('pitchId').isMongoId().withMessage('Invalid pitchId'),

  body('date')
    .isString()
    .matches(DATE_REGEX)
    .withMessage('date must be in YYYY-MM-DD format'),

  body('startTime')
    .isString()
    .matches(START_TIME_REGEX)
    .withMessage('startTime must be on the hour in HH:00 format'),

  body('durationHours')
    .isInt({ min: 1, max: 6 })
    .withMessage('durationHours must be an integer between 1 and 6')
    .toInt(),

  body('repeatWeeks')
    .optional()
    .isInt({ min: 1, max: 4 })
    .withMessage('repeatWeeks must be an integer between 1 and 4')
    .toInt(),

  body('skipConflicts').optional().isBoolean().toBoolean(),
  body('fullPrepayment').optional().isBoolean().toBoolean(),

  body('customerName')
    .isString()
    .trim()
    .isLength({ min: 2, max: 60 })
    .withMessage('customerName must be between 2 and 60 characters'),

  body('customerPhone')
    .isString()
    .customSanitizer(sanitizePhone)
    .matches(PHONE_REGEX)
    .withMessage('customerPhone must be 8 to 15 digits (optional leading +)'),

  body('source')
    .optional()
    .isIn(['ADMIN_WALK_IN', 'PHONE'])
    .withMessage('source must be ADMIN_WALK_IN or PHONE'),

  body('depositPaid')
    .optional()
    .isFloat({ min: 0, max: 100000 })
    .withMessage('depositPaid must be a non-negative number')
    .toFloat(),

  body('paymentMethod').optional().isIn(PAYMENT_METHODS),

  body('notes')
    .optional({ values: 'falsy' })
    .isString()
    .trim()
    .isLength({ max: 300 }),
];

export const adminUpdateStatusValidator = [
  param('id').isMongoId().withMessage('Invalid booking ID'),

  body('status')
    .isIn(['CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'])
    .withMessage('status must be CONFIRMED, COMPLETED, CANCELLED, or NO_SHOW'),

  body('depositPaid').optional().isFloat({ min: 0, max: 100000 }).toFloat(),
  body('remainingPaid').optional().isFloat({ min: 0, max: 100000 }).toFloat(),
  body('paymentMethod').optional().isIn(PAYMENT_METHODS),
  body('cancelReason').optional().isString().trim().isLength({ max: 200 }),
  body('notes').optional().isString().trim().isLength({ max: 300 }),
  body('scope')
    .optional()
    .isIn(['SINGLE', 'UPCOMING_SERIES'])
    .withMessage('scope must be SINGLE or UPCOMING_SERIES'),
];

export const adminCollectRemainingValidator = [
  param('id').isMongoId().withMessage('Invalid booking ID'),
  body('markCompleted').optional().isBoolean().toBoolean(),
  body('paymentMethod').optional().isIn(PAYMENT_METHODS),
];
