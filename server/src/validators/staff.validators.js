import { body, param } from 'express-validator';
import { STAFF_PERMISSION_SET } from '../constants/permissions.js';

const PHONE_REGEX = /^\+?[0-9]{8,15}$/;
const PASSWORD_LETTER_REGEX = /[A-Za-z]/;
const PASSWORD_DIGIT_REGEX = /[0-9]/;

const sanitizePhone = (value) => {
  if (typeof value !== 'string') return value;
  return value.trim().replace(/[\s-]+/g, '');
};

const validatePermissionArray = (arr, { allowEmpty = false } = {}) => {
  if (!Array.isArray(arr)) {
    throw new Error('staffPermissions must be an array');
  }
  if (!allowEmpty && arr.length === 0) {
    throw new Error('At least one permission must be selected');
  }
  for (const item of arr) {
    if (typeof item !== 'string' || !STAFF_PERMISSION_SET.has(item)) {
      throw new Error(`Invalid staff permission: ${String(item)}`);
    }
  }
  return true;
};

export const staffIdParamValidator = [
  param('id').isMongoId().withMessage('Invalid staff user ID'),
];

export const createStaffValidator = [
  body('name')
    .isString()
    .withMessage('Name must be a string')
    .trim()
    .isLength({ min: 2, max: 60 })
    .withMessage('Name must be between 2 and 60 characters'),

  body('phone')
    .isString()
    .withMessage('Phone must be a string')
    .customSanitizer(sanitizePhone)
    .matches(PHONE_REGEX)
    .withMessage('Phone must be 8 to 15 digits (optional leading +)'),

  body('email')
    .optional({ values: 'falsy' })
    .isString()
    .withMessage('Email must be a string')
    .trim()
    .isEmail()
    .withMessage('Email must be valid')
    .normalizeEmail({ gmail_remove_dots: false }),

  body('password')
    .isString()
    .withMessage('Password must be a string')
    .isLength({ min: 8, max: 72 })
    .withMessage('Password must be between 8 and 72 characters')
    .custom((val) => PASSWORD_LETTER_REGEX.test(val) && PASSWORD_DIGIT_REGEX.test(val))
    .withMessage('Password must contain at least one letter and one digit'),

  body('staffPermissions').custom((arr) => validatePermissionArray(arr, { allowEmpty: false })),
];

export const updateStaffValidator = [
  ...staffIdParamValidator,

  body('name')
    .optional()
    .isString()
    .withMessage('Name must be a string')
    .trim()
    .isLength({ min: 2, max: 60 })
    .withMessage('Name must be between 2 and 60 characters'),

  body('email')
    .optional({ values: 'falsy' })
    .isString()
    .withMessage('Email must be a string')
    .trim()
    .isEmail()
    .withMessage('Email must be valid')
    .normalizeEmail({ gmail_remove_dots: false }),

  body('password')
    .optional({ values: 'falsy' })
    .isString()
    .withMessage('Password must be a string')
    .isLength({ min: 8, max: 72 })
    .withMessage('Password must be between 8 and 72 characters')
    .custom((val) => PASSWORD_LETTER_REGEX.test(val) && PASSWORD_DIGIT_REGEX.test(val))
    .withMessage('Password must contain at least one letter and one digit'),

  body('staffPermissions')
    .optional()
    .custom((arr) => validatePermissionArray(arr, { allowEmpty: false })),

  body('isActive')
    .optional()
    .isBoolean()
    .withMessage('isActive must be a boolean')
    .toBoolean(),
];
