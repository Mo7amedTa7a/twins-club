import mongoose from 'mongoose';
import { PS_CONFIG } from '../config.js';
import { PS_PAYMENT_METHODS } from './PSTransaction.js';

export const PS_SESSION_STATUSES = Object.freeze(['ACTIVE', 'COMPLETED', 'CANCELLED']);
export const PS_SESSION_TYPES = Object.freeze(['OPEN', 'TIMED']);

const segmentSchema = new mongoose.Schema(
  {
    playMode: {
      type: String,
      enum: PS_CONFIG.playModes,
      required: true,
      default: 'SINGLE',
    },
    hourlyRate: {
      type: Number,
      required: true,
      min: 0,
    },
    startedAt: {
      type: Date,
      required: true,
    },
    endedAt: {
      type: Date,
    },
    durationMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },
    amount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { _id: false }
);

const extraItemSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    qty: {
      type: Number,
      required: true,
      min: 1,
      max: 100,
      default: 1,
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    totalPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    addedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const psSessionSchema = new mongoose.Schema(
  {
    sessionCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
      uppercase: true,
    },
    console: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PSConsole',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: PS_SESSION_STATUSES,
      required: true,
      default: 'ACTIVE',
      index: true,
    },
    sessionType: {
      type: String,
      enum: PS_SESSION_TYPES,
      required: true,
      default: 'OPEN',
    },
    // For TIMED sessions: target duration in minutes (e.g. 60, 90, 120)
    plannedDurationMinutes: {
      type: Number,
      min: 15,
      max: 720,
    },
    plannedEndsAt: {
      type: Date,
    },
    currentPlayMode: {
      type: String,
      enum: PS_CONFIG.playModes,
      required: true,
      default: 'SINGLE',
    },
    currentHourlyRate: {
      type: Number,
      required: true,
      min: 0,
    },
    customerName: {
      type: String,
      trim: true,
      maxlength: 60,
      default: 'عميل مباشر',
    },
    customerPhone: {
      type: String,
      trim: true,
      maxlength: 20,
    },
    businessDate: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'businessDate must be YYYY-MM-DD'],
      index: true,
    },
    startedAt: {
      type: Date,
      required: true,
      index: true,
    },
    endedAt: {
      type: Date,
    },
    totalDurationMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },
    segments: {
      type: [segmentSchema],
      default: [],
    },
    extras: {
      type: [extraItemSchema],
      default: [],
    },
    playAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    extrasAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    discountAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    currency: {
      type: String,
      default: PS_CONFIG.defaultCurrency,
    },
    paymentMethod: {
      type: String,
      enum: PS_PAYMENT_METHODS,
      default: 'CASH',
    },
    startedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    closedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 300,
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

// Enforces at most ONE active live session per console at the database level!
psSessionSchema.index(
  { console: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: 'ACTIVE' } }
);
psSessionSchema.index({ businessDate: 1, status: 1, endedAt: -1 });

export const PSSession = mongoose.model('PSSession', psSessionSchema);
