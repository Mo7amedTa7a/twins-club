import { body, param, query } from 'express-validator';
import { EXPENSE_CATEGORIES, EXPENSE_PAYMENT_METHODS } from '../models/Expense.js';
import { PAYMENT_METHODS, TRANSACTION_TYPES } from '../models/Transaction.js';
import { DATE_REGEX } from '../utils/timeSlots.js';

export const financeSummaryQueryValidator = [
  query('from').optional().isString().matches(DATE_REGEX),
  query('to').optional().isString().matches(DATE_REGEX),
  query('pitchId').optional().isMongoId(),
  query('paymentMethod').optional().isIn(PAYMENT_METHODS),
];

export const listTransactionsQueryValidator = [
  query('from').optional().isString().matches(DATE_REGEX),
  query('to').optional().isString().matches(DATE_REGEX),
  query('pitchId').optional().isMongoId(),
  query('bookingId').optional().isMongoId(),
  query('type').optional().isIn(TRANSACTION_TYPES),
  query('paymentMethod').optional().isIn(PAYMENT_METHODS),
  query('page').optional().isInt({ min: 1, max: 1000 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
];

export const createRefundValidator = [
  body('bookingId').isMongoId().withMessage('Valid bookingId is required'),
  body('amount')
    .isFloat({ min: 0.01, max: 100000 })
    .withMessage('amount must be greater than 0')
    .toFloat(),
  body('paymentMethod').optional().isIn(PAYMENT_METHODS),
  body('notes')
    .isString()
    .trim()
    .isLength({ min: 3, max: 300 })
    .withMessage('Refund reason/notes is required (3-300 chars)'),
];

export const createExpenseValidator = [
  body('title')
    .isString()
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('title must be between 2 and 100 characters'),
  body('category')
    .isIn(EXPENSE_CATEGORIES)
    .withMessage(`category must be one of: ${EXPENSE_CATEGORIES.join(', ')}`),
  body('amount')
    .isFloat({ min: 0.01, max: 1000000 })
    .withMessage('amount must be greater than 0')
    .toFloat(),
  body('pitchId').optional({ values: 'falsy' }).isMongoId().withMessage('Invalid pitchId'),
  body('paymentMethod').optional().isIn(EXPENSE_PAYMENT_METHODS),
  body('expenseDate').optional().isString().matches(DATE_REGEX),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 300 }),
];

export const listExpensesQueryValidator = [
  query('from').optional().isString().matches(DATE_REGEX),
  query('to').optional().isString().matches(DATE_REGEX),
  query('pitchId').optional().isMongoId(),
  query('category').optional().isIn(EXPENSE_CATEGORIES),
  query('includeVoided').optional().isBoolean().toBoolean(),
  query('page').optional().isInt({ min: 1, max: 1000 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
];

export const voidExpenseValidator = [
  param('id').isMongoId().withMessage('Invalid expense ID'),
  body('reason')
    .isString()
    .trim()
    .isLength({ min: 3, max: 200 })
    .withMessage('Void reason must be between 3 and 200 characters'),
];
