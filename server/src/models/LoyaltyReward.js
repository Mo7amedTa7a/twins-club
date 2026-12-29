import mongoose from 'mongoose';

export const REWARD_STATUSES = Object.freeze(['PENDING_CLAIM', 'CLAIMED', 'REVOKED']);

const loyaltyRewardSchema = new mongoose.Schema(
  {
    rewardCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
      uppercase: true,
      trim: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    pointsSpent: {
      type: Number,
      required: true,
      min: 1,
    },
    status: {
      type: String,
      enum: REWARD_STATUSES,
      default: 'PENDING_CLAIM',
      index: true,
    },
    achievedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    claimedAt: {
      type: Date,
    },
    claimedBooking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
    },
    claimedBookingCode: {
      type: String,
      trim: true,
      uppercase: true,
    },
    claimedBookingModule: {
      type: String,
      enum: ['PITCH', 'PLAYSTATION'],
      default: 'PITCH',
    },
    claimedByAdmin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 200,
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

loyaltyRewardSchema.index({ user: 1, status: 1 });

export const LoyaltyReward = mongoose.model('LoyaltyReward', loyaltyRewardSchema);
