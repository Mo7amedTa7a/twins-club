import { body, param, query } from 'express-validator';
import { PLATFORM_FEE_MODES, PLATFORM_FEE_TYPES } from '../models/PlatformSettings.js';
import { DATE_REGEX } from '../utils/timeSlots.js';

export const analyticsQueryValidator = [
  query('from').optional().isString().matches(DATE_REGEX),
  query('to').optional().isString().matches(DATE_REGEX),
];

export const updatePlatformSettingsValidator = [
  body('platformFeeType')
    .optional()
    .isIn(PLATFORM_FEE_TYPES)
    .withMessage(`platformFeeType must be one of: ${PLATFORM_FEE_TYPES.join(', ')}`),

  body('platformFeeValue')
    .optional()
    .isFloat({ min: 0, max: 10000 })
    .withMessage('platformFeeValue must be a non-negative number')
    .toFloat(),

  body('platformFeeMode')
    .optional()
    .isIn(PLATFORM_FEE_MODES)
    .withMessage(`platformFeeMode must be one of: ${PLATFORM_FEE_MODES.join(', ')}`),

  body('pointsPerBooking')
    .optional()
    .isInt({ min: 0, max: 10000 })
    .withMessage('pointsPerBooking must be an integer between 0 and 10000')
    .toInt(),

  body('freeBookingThreshold')
    .optional()
    .isInt({ min: 50, max: 1000000 })
    .withMessage('freeBookingThreshold must be an integer between 50 and 1000000')
    .toInt(),

  body('loyaltyEnabled')
    .optional()
    .isBoolean()
    .withMessage('loyaltyEnabled must be a boolean')
    .toBoolean(),

  body('playstationEnabled')
    .optional()
    .isBoolean()
    .withMessage('playstationEnabled must be a boolean')
    .toBoolean(),

  body('psRecurringEnabled')
    .optional()
    .isBoolean()
    .withMessage('psRecurringEnabled must be a boolean')
    .toBoolean(),

  body('cashWalletNumber')
    .optional()
    .isString()
    .trim()
    .matches(/^\+?[0-9]{8,15}$/)
    .withMessage('cashWalletNumber must be a valid phone/wallet number (8-15 digits)'),
];

export const claimRewardValidator = [
  param('id').isMongoId().withMessage('Invalid reward ID'),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
];

export const adjustPointsValidator = [
  param('id').isMongoId().withMessage('Invalid user ID'),
  body('pointsDelta')
    .isInt({ min: -100000, max: 100000 })
    .custom((v) => Number(v) !== 0)
    .withMessage('pointsDelta must be a non-zero integer')
    .toInt(),
  body('notes')
    .isString()
    .trim()
    .isLength({ min: 3, max: 250 })
    .withMessage('Adjustment reason/notes is required (3-250 chars)'),
];

export const listUsersQueryValidator = [
  query('search').optional().isString().trim().isLength({ max: 60 }),
  query('role').optional().isIn(['customer', 'staff', 'admin', 'super_admin']),
  query('page').optional().isInt({ min: 1, max: 1000 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
];

export const updateUserRoleValidator = [
  param('id').isMongoId().withMessage('Invalid user ID'),
  body('role')
    .isIn(['customer', 'staff', 'admin', 'super_admin'])
    .withMessage('Invalid role'),
];

export const telegramRecipientChatParamValidator = [
  param('chatId')
    .isString()
    .trim()
    .matches(/^-?\d{5,20}$/)
    .withMessage('Invalid Telegram Chat ID'),
];

export const addTelegramRecipientValidator = [
  body('chatId')
    .isString()
    .withMessage('Chat ID must be a string')
    .trim()
    .matches(/^-?\d{5,20}$/)
    .withMessage('Chat ID must be a valid Telegram numeric ID (5 to 20 digits)'),

  body('name')
    .isString()
    .withMessage('Name must be a string')
    .trim()
    .isLength({ min: 2, max: 60 })
    .withMessage('Name must be between 2 and 60 characters'),

  body('roleLabel')
    .optional({ values: 'falsy' })
    .isString()
    .trim()
    .isLength({ max: 40 })
    .withMessage('Role label cannot exceed 40 characters'),

  body('sendWelcome')
    .optional()
    .isBoolean()
    .toBoolean(),
];

export const updateTelegramRecipientValidator = [
  ...telegramRecipientChatParamValidator,

  body('name')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 2, max: 60 })
    .withMessage('Name must be between 2 and 60 characters'),

  body('roleLabel')
    .optional({ values: 'falsy' })
    .isString()
    .trim()
    .isLength({ max: 40 })
    .withMessage('Role label cannot exceed 40 characters'),

  body('isActive')
    .optional()
    .isBoolean()
    .toBoolean(),
];
