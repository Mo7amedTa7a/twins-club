import { body } from 'express-validator';

const PHONE_REGEX = /^\+?[0-9]{8,15}$/;
const PASSWORD_LETTER_REGEX = /[A-Za-z]/;
const PASSWORD_DIGIT_REGEX = /[0-9]/;

const sanitizePhone = (value) => {
  if (typeof value !== 'string') return value;
  return value.trim().replace(/[\s-]+/g, '');
};

export const registerValidator = [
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
];

export const loginValidator = [
  body('phone')
    .isString()
    .withMessage('Phone must be a string')
    .customSanitizer(sanitizePhone)
    .matches(PHONE_REGEX)
    .withMessage('Phone must be 8 to 15 digits (optional leading +)'),

  body('password')
    .isString()
    .withMessage('Password must be a string')
    .isLength({ min: 1, max: 72 })
    .withMessage('Password is required'),
];

export const updateMeValidator = [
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
];
