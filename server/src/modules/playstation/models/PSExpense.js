import mongoose from 'mongoose';
import { PS_CONFIG } from '../config.js';

export const PS_EXPENSE_CATEGORIES = Object.freeze([
  'MAINTENANCE',
  'CONTROLLERS',
  'GAMES',
  'UTILITIES',
  'STAFF',
  'EQUIPMENT',
  'MARKETING',
  'RENT',
  'OTHER',
]);

export const PS_EXPENSE_PAYMENT_METHODS = Object.freeze([
  'CASH',
  'CARD',
  'WALLET',
  'INSTAPAY',
  'BANK_TRANSFER',
  'OTHER',
]);

const psExpenseSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Expense title is required'],
      trim: true,
      minlength: [2, 'Title must be at least 2 characters'],
      maxlength: [100, 'Title must be at most 100 characters'],
    },
    category: {
      type: String,
      enum: PS_EXPENSE_CATEGORIES,
      required: true,
      index: true,
    },
    amount: {
      type: Number,
      required: true,
      min: [0.01, 'Expense amount must be greater than 0'],
    },
    currency: {
      type: String,
      trim: true,
      uppercase: true,
      default: PS_CONFIG.defaultCurrency,
    },
    console: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PSConsole',
      index: true,
    },
    paymentMethod: {
      type: String,
      enum: PS_EXPENSE_PAYMENT_METHODS,
      default: 'CASH',
    },
    expenseDate: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'expenseDate must be YYYY-MM-DD'],
      index: true,
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    isVoided: {
      type: Boolean,
      default: false,
      index: true,
    },
    voidedAt: {
      type: Date,
    },
    voidReason: {
      type: String,
      trim: true,
      maxlength: 200,
    },
    voidedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

psExpenseSchema.index({ expenseDate: 1, isVoided: 1, console: 1 });

export const PSExpense = mongoose.model('PSExpense', psExpenseSchema);
