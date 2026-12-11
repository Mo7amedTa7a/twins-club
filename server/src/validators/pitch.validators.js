import { body, param, query } from 'express-validator';
import { DATE_REGEX, START_TIME_REGEX } from '../utils/timeSlots.js';

const PITCH_TYPES = ['5v5', '7v7', '9v9', '11v11'];
const DEPOSIT_TYPES = ['PERCENTAGE', 'FIXED'];
const SLUG_REGEX = /^[a-z0-9-]+$/;

export const pitchIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid pitch ID'),
];

export const pitchAvailabilityValidator = [
  param('id').isMongoId().withMessage('Invalid pitch ID'),
  query('date')
    .optional()
    .isString()
    .matches(DATE_REGEX)
    .withMessage('date must be in YYYY-MM-DD format'),
];

export const pitchRecurringPreviewValidator = [
  param('id').isMongoId().withMessage('Invalid pitch ID'),
  query('date')
    .isString()
    .matches(DATE_REGEX)
    .withMessage('date must be in YYYY-MM-DD format'),
  query('startTime')
    .isString()
    .matches(START_TIME_REGEX)
    .withMessage('startTime must be on the hour in HH:00 format'),
  query('durationHours')
    .isInt({ min: 1, max: 6 })
    .withMessage('durationHours must be between 1 and 6')
    .toInt(),
  query('weeks')
    .optional()
    .isInt({ min: 1, max: 4 })
    .withMessage('weeks must be between 1 and 4')
    .toInt(),
];

export const createPitchValidator = [
  body('name')
    .isString()
    .withMessage('Pitch name must be a string')
    .trim()
    .isLength({ min: 2, max: 80 })
    .withMessage('Pitch name must be between 2 and 80 characters'),

  body('slug')
    .optional()
    .isString()
    .withMessage('Slug must be a string')
    .trim()
    .toLowerCase()
    .matches(SLUG_REGEX)
    .withMessage('Slug may only contain lowercase letters, numbers, and hyphens')
    .isLength({ min: 2, max: 80 }),

  body('type')
    .optional()
    .isIn(PITCH_TYPES)
    .withMessage(`Type must be one of: ${PITCH_TYPES.join(', ')}`),

  body('surface')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 2, max: 60 }),

  body('description')
    .optional()
    .isString()
    .trim()
    .isLength({ max: 300 }),

  body('openHour')
    .optional()
    .isInt({ min: 0, max: 23 })
    .withMessage('openHour must be an integer between 0 and 23')
    .toInt(),

  body('closeHour')
    .optional()
    .isInt({ min: 1, max: 30 })
    .withMessage('closeHour must be an integer between 1 and 30')
    .toInt(),

  body('nightStartHour')
    .optional()
    .isInt({ min: 0, max: 23 })
    .withMessage('nightStartHour must be an integer between 0 and 23')
    .toInt(),

  body('dayPricePerHour')
    .isFloat({ min: 0, max: 100000 })
    .withMessage('dayPricePerHour must be a non-negative number')
    .toFloat(),

  body('nightPricePerHour')
    .isFloat({ min: 0, max: 100000 })
    .withMessage('nightPricePerHour must be a non-negative number')
    .toFloat(),

  body('depositType')
    .optional()
    .isIn(DEPOSIT_TYPES)
    .withMessage(`depositType must be one of: ${DEPOSIT_TYPES.join(', ')}`),

  body('depositValue')
    .isFloat({ min: 0, max: 100000 })
    .withMessage('depositValue must be a non-negative number')
    .toFloat(),

  body('currency')
    .optional()
    .isString()
    .trim()
    .toUpperCase()
    .matches(/^[A-Z]{3,5}$/)
    .withMessage('currency must be a 3 to 5 letter code (e.g. EGP)'),

  body('maxBookingHours')
    .optional()
    .isInt({ min: 1, max: 6 })
    .withMessage('maxBookingHours must be an integer between 1 and 6')
    .toInt(),

  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean').toBoolean(),

  body('sortOrder')
    .optional()
    .isInt({ min: 0, max: 1000 })
    .withMessage('sortOrder must be an integer between 0 and 1000')
    .toInt(),
];

export const updatePitchValidator = [
  param('id').isMongoId().withMessage('Invalid pitch ID'),

  body('name')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 2, max: 80 }),

  body('slug')
    .optional()
    .isString()
    .trim()
    .toLowerCase()
    .matches(SLUG_REGEX)
    .isLength({ min: 2, max: 80 }),

  body('type').optional().isIn(PITCH_TYPES),
  body('surface').optional().isString().trim().isLength({ min: 2, max: 60 }),
  body('description').optional().isString().trim().isLength({ max: 300 }),
  body('openHour').optional().isInt({ min: 0, max: 23 }).toInt(),
  body('closeHour').optional().isInt({ min: 1, max: 30 }).toInt(),
  body('nightStartHour').optional().isInt({ min: 0, max: 23 }).toInt(),
  body('dayPricePerHour').optional().isFloat({ min: 0, max: 100000 }).toFloat(),
  body('nightPricePerHour').optional().isFloat({ min: 0, max: 100000 }).toFloat(),
  body('depositType').optional().isIn(DEPOSIT_TYPES),
  body('depositValue').optional().isFloat({ min: 0, max: 100000 }).toFloat(),
  body('currency')
    .optional()
    .isString()
    .trim()
    .toUpperCase()
    .matches(/^[A-Z]{3,5}$/),
  body('maxBookingHours').optional().isInt({ min: 1, max: 6 }).toInt(),
  body('isActive').optional().isBoolean().toBoolean(),
  body('sortOrder').optional().isInt({ min: 0, max: 1000 }).toInt(),
];
