import mongoose from 'mongoose';
import { AppError } from '../adapter.js';
import { PS_CONFIG } from '../config.js';

export const PS_TRANSACTION_TYPES = Object.freeze([
  'DEPOSIT_ONLINE',
  'DEPOSIT_MANUAL',
  'REMAINING_COLLECTED',
  'SESSION_COLLECTED',
  'REFUND',
  'ADJUSTMENT',
]);

export const PS_PAYMENT_METHODS = Object.freeze([
  'ONLINE_GATEWAY',
  'CARD',
  'WALLET',
  'INSTAPAY',
  'CASH',
  'OTHER',
]);

export const PS_TRANSACTION_SOURCES = Object.freeze(['WEBHOOK', 'ADMIN', 'SYSTEM']);

const psTransactionSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: PS_TRANSACTION_TYPES,
      required: true,
      index: true,
    },
    direction: {
      type: String,
      enum: ['IN', 'OUT'],
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: [0.01, 'Transaction amount must be greater than 0'],
    },
    currency: {
      type: String,
      trim: true,
      uppercase: true,
      default: PS_CONFIG.defaultCurrency,
    },
    paymentMethod: {
      type: String,
      enum: PS_PAYMENT_METHODS,
      required: true,
      index: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PSBooking',
      index: true,
    },
    session: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PSSession',
      index: true,
    },
    console: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PSConsole',
      index: true,
    },
    source: {
      type: String,
      enum: PS_TRANSACTION_SOURCES,
      required: true,
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    businessDate: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'businessDate must be YYYY-MM-DD'],
      index: true,
    },
    recordedAt: {
      type: Date,
      default: Date.now,
      required: true,
      index: true,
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

psTransactionSchema.index({ businessDate: 1, console: 1, type: 1 });
psTransactionSchema.index({ businessDate: 1, paymentMethod: 1 });

psTransactionSchema.pre('save', function enforceImmutableSave() {
  if (!this.isNew) {
    throw new AppError('PlayStation financial transactions are append-only and cannot be modified', 403);
  }
});

const BLOCKED_MUTATION_HOOKS = [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
];

for (const hook of BLOCKED_MUTATION_HOOKS) {
  psTransactionSchema.pre(hook, function blockLedgerMutation() {
    throw new AppError(
      'PlayStation financial transactions are append-only and cannot be modified or deleted',
      403
    );
  });
}

export const PSTransaction = mongoose.model('PSTransaction', psTransactionSchema);
