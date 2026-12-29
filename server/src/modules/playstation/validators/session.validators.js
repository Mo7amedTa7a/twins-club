import { body, param, query } from 'express-validator';
import { DATE_REGEX } from '../adapter.js';
import { PS_CONFIG } from '../config.js';
import { PS_SESSION_TYPES } from '../models/PSSession.js';
import { PS_PAYMENT_METHODS } from '../models/PSTransaction.js';

export const psSessionIdParamValidator = [
  param('id').isMongoId().withMessage('معرّف الجلسة غير صالح'),
];

export const psSessionBoardQueryValidator = [
  query('date').optional().isString().matches(DATE_REGEX),
];

export const startPSSessionValidator = [
  body('consoleId').isMongoId().withMessage('يرجى اختيار الجهاز'),
  body('playMode').optional().isIn(PS_CONFIG.playModes),
  body('sessionType').optional().isIn(PS_SESSION_TYPES),
  body('plannedDurationMinutes').optional({ values: 'falsy' }).isInt({ min: 15, max: 720 }).toInt(),
  body('startedAt').optional({ values: 'falsy' }).isISO8601(),
  body('customerName').optional({ values: 'falsy' }).isString().trim().isLength({ max: 60 }),
  body('customerPhone').optional({ values: 'falsy' }).isString().trim().isLength({ max: 20 }),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 300 }),
];

export const switchPSSessionModeValidator = [
  ...psSessionIdParamValidator,
  body('playMode').isIn(PS_CONFIG.playModes).withMessage('وضع اللعب غير صالح'),
];

export const extendPSSessionValidator = [
  ...psSessionIdParamValidator,
  body('addMinutes').optional().isInt({ min: 15, max: 360 }).toInt(),
  body('convertToOpen').optional().isBoolean().toBoolean(),
];

export const transferPSSessionValidator = [
  ...psSessionIdParamValidator,
  body('targetConsoleId').isMongoId().withMessage('يرجى اختيار الجهاز الجديد'),
];

export const addPSSessionExtraValidator = [
  ...psSessionIdParamValidator,
  body('name').isString().trim().isLength({ min: 1, max: 80 }).withMessage('اسم الطلب مطلوب'),
  body('qty').optional().isInt({ min: 1, max: 100 }).toInt(),
  body('unitPrice').isFloat({ min: 0, max: 100000 }).toFloat(),
];

export const removePSSessionExtraValidator = [
  ...psSessionIdParamValidator,
  param('extraId').isMongoId().withMessage('معرّف الطلب غير صالح'),
];

export const checkoutPSSessionValidator = [
  ...psSessionIdParamValidator,
  body('endedAt').optional({ values: 'falsy' }).isISO8601(),
  body('roundingStep').optional().isIn([0, 1, 5, 10]).toInt(),
  body('discountAmount').optional().isFloat({ min: 0, max: 100000 }).toFloat(),
  body('finalAmountOverride').optional({ values: 'falsy' }).isFloat({ min: 0, max: 1000000 }).toFloat(),
  body('paymentMethod').optional().isIn(PS_PAYMENT_METHODS),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 300 }),
];

export const cancelPSSessionValidator = [
  ...psSessionIdParamValidator,
  body('reason').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
];

export const quickCalculatePSSessionValidator = [
  body('consoleId').isMongoId().withMessage('يرجى اختيار الجهاز'),
  body('playMode').optional().isIn(PS_CONFIG.playModes),
  body('startedAt').isISO8601().withMessage('وقت الدخول مطلوب'),
  body('endedAt').isISO8601().withMessage('وقت الخروج مطلوب'),
  body('roundingStep').optional().isIn([0, 1, 5, 10]).toInt(),
  body('extrasAmount').optional().isFloat({ min: 0, max: 100000 }).toFloat(),
  body('discountAmount').optional().isFloat({ min: 0, max: 100000 }).toFloat(),
  body('finalAmountOverride').optional({ values: 'falsy' }).isFloat({ min: 0, max: 1000000 }).toFloat(),
  body('paymentMethod').optional().isIn(PS_PAYMENT_METHODS),
  body('customerName').optional({ values: 'falsy' }).isString().trim().isLength({ max: 60 }),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 300 }),
];
