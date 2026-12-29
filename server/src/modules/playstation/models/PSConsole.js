import mongoose from 'mongoose';
import { PS_CONFIG } from '../config.js';

const psConsoleSchema = new mongoose.Schema(
  {
    consoleNumber: {
      type: Number,
      required: [true, 'Console number is required'],
      unique: true,
      min: [1, 'Console number must be at least 1'],
      max: [999, 'Console number cannot exceed 999'],
      validate: {
        validator: Number.isInteger,
        message: 'consoleNumber must be an integer',
      },
    },
    name: {
      type: String,
      required: [true, 'Console name is required'],
      trim: true,
      unique: true,
      minlength: [2, 'Console name must be at least 2 characters'],
      maxlength: [80, 'Console name must be at most 80 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Console slug is required'],
      trim: true,
      lowercase: true,
      unique: true,
      index: true,
      match: [/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens'],
    },
    type: {
      type: String,
      enum: PS_CONFIG.consoleTypes,
      default: 'PS5',
    },
    specs: {
      type: String,
      trim: true,
      maxlength: 120,
      default: 'شاشة 4K • 4 دراعات أصلية',
    },
    description: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    openHour: {
      type: Number,
      required: true,
      default: PS_CONFIG.defaultOpenHour,
      min: 0,
      max: 23,
      validate: {
        validator: Number.isInteger,
        message: 'openHour must be an integer',
      },
    },
    // Supports after-midnight operating timeline (e.g. 28 = 04:00 AM next day)
    closeHour: {
      type: Number,
      required: true,
      default: PS_CONFIG.defaultCloseHour,
      min: 1,
      max: 30,
      validate: {
        validator: Number.isInteger,
        message: 'closeHour must be an integer',
      },
    },
    singlePricePerHour: {
      type: Number,
      required: [true, 'Single mode hourly price is required'],
      min: [0, 'Single price cannot be negative'],
    },
    multiPricePerHour: {
      type: Number,
      required: [true, 'Multi mode hourly price is required'],
      min: [0, 'Multi price cannot be negative'],
    },
    depositType: {
      type: String,
      enum: ['PERCENTAGE', 'FIXED'],
      default: PS_CONFIG.defaultDepositType,
    },
    depositValue: {
      type: Number,
      required: [true, 'Deposit value is required'],
      min: [0, 'Deposit value cannot be negative'],
    },
    currency: {
      type: String,
      trim: true,
      uppercase: true,
      default: PS_CONFIG.defaultCurrency,
      minlength: 3,
      maxlength: 5,
    },
    maxBookingHours: {
      type: Number,
      default: PS_CONFIG.defaultMaxBookingHours,
      min: 1,
      max: 12,
      validate: {
        validator: Number.isInteger,
        message: 'maxBookingHours must be an integer',
      },
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    sortOrder: {
      type: Number,
      default: 0,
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

psConsoleSchema.pre('validate', function validateConsoleRules() {
  if (this.closeHour <= this.openHour) {
    this.invalidate('closeHour', 'closeHour must be greater than openHour');
  }
  if (this.closeHour > this.openHour + 24) {
    this.invalidate('closeHour', 'Operating window cannot exceed 24 hours');
  }
  if (this.depositType === 'PERCENTAGE' && this.depositValue > 100) {
    this.invalidate('depositValue', 'Percentage depositValue cannot exceed 100');
  }
});

export const PSConsole = mongoose.model('PSConsole', psConsoleSchema);
