import mongoose from 'mongoose';

export const POINTS_TX_TYPES = Object.freeze([
  'BOOKING_EARNED',
  'BOOKING_CLAWBACK',
  'REWARD_UNLOCKED',
  'ADMIN_ADJUSTMENT',
]);

const pointsTransactionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: POINTS_TX_TYPES,
      required: true,
    },
    // Positive for earned/bonus, negative for clawback/threshold spend
    pointsDelta: {
      type: Number,
      required: true,
    },
    balanceAfter: {
      type: Number,
      required: true,
      min: 0,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      index: true,
    },
    reward: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LoyaltyReward',
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 250,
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

export const PointsTransaction = mongoose.model('PointsTransaction', pointsTransactionSchema);
