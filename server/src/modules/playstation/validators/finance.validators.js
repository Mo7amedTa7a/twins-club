import { body, param, query } from 'express-validator';
import { DATE_REGEX } from '../adapter.js';
import { PS_EXPENSE_CATEGORIES, PS_EXPENSE_PAYMENT_METHODS } from '../models/PSExpense.js';
import { PS_PAYMENT_METHODS, PS_TRANSACTION_TYPES } from '../models/PSTransaction.js';

export const psFinanceSummaryQueryValidator = [
  query('from').optional().isString().matches(DATE_REGEX),
  query('to').optional().isString().matches(DATE_REGEX),
  query('consoleId').optional().isMongoId(),
  query('paymentMethod').optional().isIn(PS_PAYMENT_METHODS),
];

export const psTransactionsQueryValidator = [
  ...psFinanceSummaryQueryValidator,
  query('type').optional().isIn(PS_TRANSACTION_TYPES),
  query('page').optional().isInt({ min: 1, max: 1000 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
];

export const psRefundValidator = [
  body('bookingId').isMongoId(),
  body('amount').isFloat({ min: 0.01, max: 100000 }).toFloat(),
  body('paymentMethod').optional().isIn(PS_PAYMENT_METHODS),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 300 }),
];

export const psExpensesQueryValidator = [
  query('from').optional().isString().matches(DATE_REGEX),
  query('to').optional().isString().matches(DATE_REGEX),
  query('consoleId').optional().isMongoId(),
  query('category').optional().isIn(PS_EXPENSE_CATEGORIES),
  query('includeVoided').optional().isBoolean().toBoolean(),
  query('page').optional().isInt({ min: 1, max: 1000 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
];

export const createPSExpenseValidator = [
  body('title').isString().trim().isLength({ min: 2, max: 100 }),
  body('category').isIn(PS_EXPENSE_CATEGORIES),
  body('amount').isFloat({ min: 0.01, max: 1000000 }).toFloat(),
  body('consoleId').optional({ values: 'falsy' }).isMongoId(),
  body('paymentMethod').optional().isIn(PS_EXPENSE_PAYMENT_METHODS),
  body('expenseDate').optional().isString().matches(DATE_REGEX),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 300 }),
];

export const voidPSExpenseValidator = [
  param('id').isMongoId(),
  body('voidReason').optional({ values: 'falsy' }).isString().trim().isLength({ max: 200 }),
];
