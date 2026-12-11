import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';

export const TRANSACTION_TYPES = Object.freeze([
  'DEPOSIT_ONLINE',
  'DEPOSIT_MANUAL',
  'REMAINING_COLLECTED',
  'REFUND',
  'ADJUSTMENT',
]);

export const PAYMENT_METHODS = Object.freeze([
  'ONLINE_GATEWAY',
  'CARD',
  'WALLET',
  'INSTAPAY',
  'CASH',
  'OTHER',
]);

export const TRANSACTION_SOURCES = Object.freeze(['WEBHOOK', 'ADMIN', 'SYSTEM']);

const transactionSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: TRANSACTION_TYPES,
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
      default: 'EGP',
    },
    paymentMethod: {
      type: String,
      enum: PAYMENT_METHODS,
      required: true,
      index: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      index: true,
    },
    pitch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Pitch',
      index: true,
    },
    provider: {
      type: String,
      trim: true,
      maxlength: 60,
    },
    // Unique sparse idempotency key for payment gateway webhook events
    providerEventId: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
    },
    providerReference: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    source: {
      type: String,
      enum: TRANSACTION_SOURCES,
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

transactionSchema.index({ businessDate: 1, pitch: 1, type: 1 });
transactionSchema.index({ businessDate: 1, paymentMethod: 1 });

// Append-only ledger discipline: block updates and deletions of historical financial entries
transactionSchema.pre('save', function enforceImmutableSave() {
  if (!this.isNew) {
    throw new AppError('Financial transactions are append-only and cannot be modified', 403);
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
  transactionSchema.pre(hook, function blockLedgerMutation() {
    throw new AppError(
      'Financial transactions are append-only and cannot be modified or deleted',
      403
    );
  });
}

export const Transaction = mongoose.model('Transaction', transactionSchema);
