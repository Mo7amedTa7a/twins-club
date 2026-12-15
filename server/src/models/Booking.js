import mongoose from 'mongoose';

export const BOOKING_STATUSES = Object.freeze([
  'DRAFT_LOCKED',
  'PENDING_ADMIN_REVIEW',
  'PENDING_PAYMENT',
  'CONFIRMED',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
  'EXPIRED',
  'REJECTED',
]);

export const BOOKING_SOURCES = Object.freeze([
  'ONLINE',
  'ADMIN_WALK_IN',
  'PHONE',
]);

const paymentProofSchema = new mongoose.Schema(
  {
    imageUrl: { type: String, trim: true, maxlength: 1000 },
    cloudinaryPublicId: { type: String, trim: true, maxlength: 255 },
    imageDataUrl: { type: String }, // Legacy / fallback only when Cloudinary env vars are unset
    mimeType: { type: String, trim: true, maxlength: 40 },
    fileName: { type: String, trim: true, maxlength: 120 },
    senderPhone: { type: String, trim: true, maxlength: 20 },
    transferReference: { type: String, trim: true, maxlength: 80 },
    cashNumberUsed: { type: String, trim: true, maxlength: 30 },
    submittedAt: { type: Date },
    purgedAt: { type: Date },
  },
  { _id: false }
);

const slotBreakdownItemSchema = new mongoose.Schema(
  {
    startHour: { type: Number, required: true },
    startTimeLabel: { type: String, required: true },
    endTimeLabel: { type: String, required: true },
    isNextDay: { type: Boolean, default: false },
    isPeak: { type: Boolean, default: false },
    price: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const bookingSchema = new mongoose.Schema(
  {
    bookingCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
      uppercase: true,
    },
    pitch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Pitch',
      required: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    customerName: {
      type: String,
      required: [
        function requireCustomerName() {
          return this.status !== 'DRAFT_LOCKED' && this.status !== 'EXPIRED';
        },
        'Customer name is required',
      ],
      trim: true,
      minlength: [2, 'Customer name must be at least 2 characters'],
      maxlength: [60, 'Customer name must be at most 60 characters'],
    },
    customerPhone: {
      type: String,
      required: [
        function requireCustomerPhone() {
          return this.status !== 'DRAFT_LOCKED' && this.status !== 'EXPIRED';
        },
        'Customer phone is required',
      ],
      trim: true,
      index: true,
    },
    date: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'],
      index: true,
    },
    startHour: {
      type: Number,
      required: true,
      min: 0,
      max: 29,
    },
    durationHours: {
      type: Number,
      required: true,
      min: 1,
      max: 6,
    },
    startTime: {
      type: Date,
      required: true,
      index: true,
    },
    endTime: {
      type: Date,
      required: true,
      index: true,
    },
    startTimeLabel: {
      type: String,
      required: true,
    },
    endTimeLabel: {
      type: String,
      required: true,
    },
    isNextDay: {
      type: Boolean,
      default: false,
    },
    currency: {
      type: String,
      default: 'EGP',
    },
    slotBreakdown: {
      type: [slotBreakdownItemSchema],
      default: [],
    },
    pitchSubtotal: {
      type: Number,
      default: 0,
      min: 0,
    },
    platformFee: {
      type: Number,
      default: 0,
      min: 0,
    },
    platformFeeType: {
      type: String,
      enum: ['FIXED', 'PERCENTAGE'],
      default: 'FIXED',
    },
    platformFeeValue: {
      type: Number,
      default: 0,
      min: 0,
    },
    platformFeeMode: {
      type: String,
      enum: ['ADDED_TO_CUSTOMER', 'DEDUCTED_FROM_CLUB'],
      default: 'ADDED_TO_CUSTOMER',
    },
    clubNetAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    depositRequired: {
      type: Number,
      required: true,
      min: 0,
    },
    depositPaid: {
      type: Number,
      default: 0,
      min: 0,
    },
    remainingPaid: {
      type: Number,
      default: 0,
      min: 0,
    },
    remainingOnSite: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: BOOKING_STATUSES,
      required: true,
      default: 'PENDING_PAYMENT',
      index: true,
    },
    source: {
      type: String,
      enum: BOOKING_SOURCES,
      required: true,
      default: 'ONLINE',
    },
    paymentIntentId: {
      type: String,
      trim: true,
      sparse: true,
      index: true,
    },
    paymentMethod: {
      type: String,
      trim: true,
    },
    lockExpiresAt: {
      type: Date,
    },
    draftTokenHash: {
      type: String,
      select: false,
    },
    paymentProof: {
      type: paymentProofSchema,
    },
    // Hashed requester IP for anti-slot-hoarding limits without exposing raw IP addresses
    clientIpHash: {
      type: String,
      select: false,
    },
    // Prepared for Phase 3 Telegram upcoming-booking reminder cron
    reminderSent: {
      type: Boolean,
      default: false,
    },
    // Loyalty points & free-booking reward tracking (idempotent award/clawback)
    loyaltyPointsAwarded: {
      type: Boolean,
      default: false,
    },
    loyaltyPointsAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isFreeRewardBooking: {
      type: Boolean,
      default: false,
    },
    redeemedReward: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LoyaltyReward',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    confirmedAt: {
      type: Date,
    },
    cancelledAt: {
      type: Date,
    },
    cancelReason: {
      type: String,
      trim: true,
      maxlength: 200,
    },
    // Weekly recurring series metadata (null/false for single one-off bookings)
    seriesId: {
      type: mongoose.Schema.Types.ObjectId,
      index: true,
    },
    seriesCode: {
      type: String,
      trim: true,
      uppercase: true,
      sparse: true,
      index: true,
    },
    seriesWeekIndex: {
      type: Number,
      min: 1,
      max: 4,
    },
    seriesTotalWeeks: {
      type: Number,
      min: 1,
      max: 4,
    },
    isRecurring: {
      type: Boolean,
      default: false,
      index: true,
    },
    isFullPrepayment: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.clientIpHash;
        delete ret.draftTokenHash;
        return ret;
      },
    },
  }
);

bookingSchema.index({ pitch: 1, startTime: 1, endTime: 1 });
bookingSchema.index({ date: 1, pitch: 1, status: 1 });
bookingSchema.index({ status: 1, lockExpiresAt: 1 });
bookingSchema.index({ status: 1, startTime: 1, reminderSent: 1 });
bookingSchema.index({ customerPhone: 1, status: 1 });
bookingSchema.index({ clientIpHash: 1, status: 1 });
bookingSchema.index({ seriesCode: 1, startTime: 1 });
bookingSchema.index({ 'paymentProof.submittedAt': 1, 'paymentProof.purgedAt': 1 });

export const Booking = mongoose.model('Booking', bookingSchema);
