import { body } from 'express-validator';
import { PAYMENT_METHODS } from '../models/Transaction.js';

const PHONE_REGEX = /^\+?[0-9]{8,15}$/;
const BOOKING_CODE_REGEX = /^TC-\d{8}-[A-Z0-9]{6}$/;
const SERIES_CODE_REGEX = /^SER-\d{8}-[A-Z0-9]{6}$/;
const ANY_REF_CODE_REGEX = /^(TC|SER)-\d{8}-[A-Z0-9]{6}$/;
const ONLINE_PAYMENT_METHODS = ['ONLINE_GATEWAY', 'CARD', 'WALLET', 'INSTAPAY'];

const sanitizePhone = (value) => {
  if (typeof value !== 'string') return value;
  return value.trim().replace(/[\s-]+/g, '');
};

export const initiatePaymentValidator = [
  body('bookingCode')
    .optional()
    .isString()
    .trim()
    .toUpperCase()
    .matches(ANY_REF_CODE_REGEX)
    .withMessage('Invalid bookingCode format'),

  body('seriesCode')
    .optional()
    .isString()
    .trim()
    .toUpperCase()
    .matches(SERIES_CODE_REGEX)
    .withMessage('Invalid seriesCode format'),

  body('customerPhone')
    .isString()
    .customSanitizer(sanitizePhone)
    .matches(PHONE_REGEX)
    .withMessage('customerPhone must be 8 to 15 digits (optional leading +)'),

  body('paymentMethod')
    .optional()
    .isIn(ONLINE_PAYMENT_METHODS)
    .withMessage(`paymentMethod must be one of: ${ONLINE_PAYMENT_METHODS.join(', ')}`),
];

export const paymentWebhookValidator = [
  body('eventId')
    .isString()
    .trim()
    .isLength({ min: 6, max: 120 })
    .withMessage('eventId is required (6-120 chars)'),

  body('eventType')
    .isString()
    .trim()
    .isIn(['payment.succeeded', 'payment.failed', 'payment.pending'])
    .withMessage('Unsupported eventType'),

  body('bookingCode')
    .optional()
    .isString()
    .trim()
    .toUpperCase()
    .matches(ANY_REF_CODE_REGEX)
    .withMessage('Invalid bookingCode format'),

  body('seriesCode')
    .optional()
    .isString()
    .trim()
    .toUpperCase()
    .matches(SERIES_CODE_REGEX)
    .withMessage('Invalid seriesCode format'),

  body('amount')
    .isFloat({ min: 0.01, max: 500000 })
    .withMessage('amount must be a positive number')
    .toFloat(),

  body('currency')
    .isString()
    .trim()
    .toUpperCase()
    .matches(/^[A-Z]{3,5}$/)
    .withMessage('currency must be a 3-5 letter code'),

  body('paymentMethod')
    .optional()
    .isIn(PAYMENT_METHODS)
    .withMessage(`paymentMethod must be one of: ${PAYMENT_METHODS.join(', ')}`),

  body('providerReference')
    .optional({ values: 'falsy' })
    .isString()
    .trim()
    .isLength({ max: 120 }),
];
