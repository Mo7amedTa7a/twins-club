import { body, param, query } from 'express-validator';
import { DATE_REGEX, START_TIME_REGEX } from '../adapter.js';
import { PS_CONFIG } from '../config.js';

export const consoleIdParamValidator = [
  param('id').isMongoId().withMessage('معرّف الجهاز غير صالح'),
];

export const consoleAvailabilityValidator = [
  ...consoleIdParamValidator,
  query('date').optional().isString().matches(DATE_REGEX).withMessage('صيغة التاريخ غير صالحة'),
  query('playMode')
    .optional()
    .isIn(PS_CONFIG.playModes)
    .withMessage('وضع اللعب يجب أن يكون SINGLE أو MULTI'),
];

export const consoleRecurringPreviewValidator = [
  ...consoleIdParamValidator,
  query('date').isString().matches(DATE_REGEX).withMessage('التاريخ مطلوب بصيغة YYYY-MM-DD'),
  query('startTime')
    .isString()
    .matches(START_TIME_REGEX)
    .withMessage('وقت البداية يجب أن يكون بصيغة HH:00'),
  query('durationHours').isInt({ min: 1, max: 12 }).toInt(),
  query('playMode').optional().isIn(PS_CONFIG.playModes),
  query('weeks').isInt({ min: 2, max: PS_CONFIG.maxRecurringWeeks }).toInt(),
];

export const createConsoleValidator = [
  body('consoleNumber').isInt({ min: 1, max: 999 }).withMessage('رقم الجهاز مطلوب (1 إلى 999)').toInt(),
  body('name').optional().isString().trim().isLength({ min: 2, max: 80 }),
  body('slug')
    .optional()
    .isString()
    .trim()
    .toLowerCase()
    .matches(/^[a-z0-9-]+$/),
  body('type').optional().isIn(PS_CONFIG.consoleTypes),
  body('specs').optional().isString().trim().isLength({ max: 120 }),
  body('description').optional().isString().trim().isLength({ max: 300 }),
  body('openHour').optional().isInt({ min: 0, max: 23 }).toInt(),
  body('closeHour').optional().isInt({ min: 1, max: 30 }).toInt(),
  body('singlePricePerHour').isFloat({ min: 0, max: 100000 }).toFloat(),
  body('multiPricePerHour').isFloat({ min: 0, max: 100000 }).toFloat(),
  body('depositType').optional().isIn(['PERCENTAGE', 'FIXED']),
  body('depositValue').optional().isFloat({ min: 0, max: 100000 }).toFloat(),
  body('maxBookingHours').optional().isInt({ min: 1, max: 12 }).toInt(),
  body('isActive').optional().isBoolean().toBoolean(),
  body('sortOrder').optional().isInt({ min: 0, max: 999 }).toInt(),
];

export const bulkProvisionConsolesValidator = [
  body('targetCount').isInt({ min: 1, max: 50 }).withMessage('عدد الأجهزة يجب أن يكون من 1 إلى 50').toInt(),
  body('type').optional().isIn(PS_CONFIG.consoleTypes),
  body('singlePricePerHour').optional().isFloat({ min: 0, max: 100000 }).toFloat(),
  body('multiPricePerHour').optional().isFloat({ min: 0, max: 100000 }).toFloat(),
  body('openHour').optional().isInt({ min: 0, max: 23 }).toInt(),
  body('closeHour').optional().isInt({ min: 1, max: 30 }).toInt(),
  body('depositType').optional().isIn(['PERCENTAGE', 'FIXED']),
  body('depositValue').optional().isFloat({ min: 0, max: 100000 }).toFloat(),
  body('maxBookingHours').optional().isInt({ min: 1, max: 12 }).toInt(),
  body('specs').optional().isString().trim().isLength({ max: 120 }),
];

export const updateConsoleValidator = [
  ...consoleIdParamValidator,
  body('consoleNumber').optional().isInt({ min: 1, max: 999 }).toInt(),
  body('name').optional().isString().trim().isLength({ min: 2, max: 80 }),
  body('slug')
    .optional()
    .isString()
    .trim()
    .toLowerCase()
    .matches(/^[a-z0-9-]+$/),
  body('type').optional().isIn(PS_CONFIG.consoleTypes),
  body('specs').optional().isString().trim().isLength({ max: 120 }),
  body('description').optional().isString().trim().isLength({ max: 300 }),
  body('openHour').optional().isInt({ min: 0, max: 23 }).toInt(),
  body('closeHour').optional().isInt({ min: 1, max: 30 }).toInt(),
  body('singlePricePerHour').optional().isFloat({ min: 0, max: 100000 }).toFloat(),
  body('multiPricePerHour').optional().isFloat({ min: 0, max: 100000 }).toFloat(),
  body('depositType').optional().isIn(['PERCENTAGE', 'FIXED']),
  body('depositValue').optional().isFloat({ min: 0, max: 100000 }).toFloat(),
  body('maxBookingHours').optional().isInt({ min: 1, max: 12 }).toInt(),
  body('isActive').optional().isBoolean().toBoolean(),
  body('sortOrder').optional().isInt({ min: 0, max: 999 }).toInt(),
];

export const updatePSSettingsValidator = [
  body('psRecurringEnabled')
    .isBoolean()
    .withMessage('قيمة تفعيل نظام التثبيت يجب أن تكون true أو false')
    .toBoolean(),
];
