import mongoose from 'mongoose';

export const PLATFORM_FEE_TYPES = Object.freeze(['FIXED', 'PERCENTAGE']);
export const PLATFORM_FEE_MODES = Object.freeze([
  'ADDED_TO_CUSTOMER',
  'DEDUCTED_FROM_CLUB',
]);

export const DEFAULT_PLATFORM_SETTINGS = Object.freeze({
  key: 'GLOBAL',
  platformFeeType: 'FIXED',
  platformFeeValue: 5, // Default 5 EGP website fee per booking
  platformFeeMode: 'ADDED_TO_CUSTOMER',
  pointsPerBooking: 50, // Registered users earn 50 points per confirmed booking
  freeBookingThreshold: 5000, // Reaching 5000 points unlocks a free booking reward
  loyaltyEnabled: true,
  playstationEnabled: false, // Controlled by Super Admin — hidden from public until enabled
  psRecurringEnabled: true, // Controlled by Admin/Super Admin — toggles weekly fixed-slot booking for PS
  cashWalletNumber: '01067325586',
  currency: 'EGP',
});

const telegramRecipientSchema = new mongoose.Schema(
  {
    chatId: {
      type: String,
      required: true,
      trim: true,
      match: [/^-?\d{5,20}$/, 'Chat ID must be a valid Telegram numeric ID'],
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: [2, 'Recipient name must be at least 2 characters'],
      maxlength: [60, 'Recipient name must be at most 60 characters'],
    },
    roleLabel: {
      type: String,
      trim: true,
      maxlength: [40, 'Role label cannot exceed 40 characters'],
      default: 'صاحب الملعب / إدارة',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    addedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const platformSettingsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: 'GLOBAL',
    },
    platformFeeType: {
      type: String,
      enum: PLATFORM_FEE_TYPES,
      default: DEFAULT_PLATFORM_SETTINGS.platformFeeType,
    },
    platformFeeValue: {
      type: Number,
      default: DEFAULT_PLATFORM_SETTINGS.platformFeeValue,
      min: [0, 'Platform fee value cannot be negative'],
    },
    platformFeeMode: {
      type: String,
      enum: PLATFORM_FEE_MODES,
      default: DEFAULT_PLATFORM_SETTINGS.platformFeeMode,
    },
    pointsPerBooking: {
      type: Number,
      default: DEFAULT_PLATFORM_SETTINGS.pointsPerBooking,
      min: [0, 'pointsPerBooking cannot be negative'],
      max: [10000, 'pointsPerBooking cannot exceed 10000'],
      validate: {
        validator: Number.isInteger,
        message: 'pointsPerBooking must be an integer',
      },
    },
    freeBookingThreshold: {
      type: Number,
      default: DEFAULT_PLATFORM_SETTINGS.freeBookingThreshold,
      min: [50, 'freeBookingThreshold must be at least 50'],
      max: [1000000, 'freeBookingThreshold cannot exceed 1000000'],
      validate: {
        validator: Number.isInteger,
        message: 'freeBookingThreshold must be an integer',
      },
    },
    loyaltyEnabled: {
      type: Boolean,
      default: DEFAULT_PLATFORM_SETTINGS.loyaltyEnabled,
    },
    playstationEnabled: {
      type: Boolean,
      default: DEFAULT_PLATFORM_SETTINGS.playstationEnabled,
    },
    psRecurringEnabled: {
      type: Boolean,
      default: DEFAULT_PLATFORM_SETTINGS.psRecurringEnabled,
    },
    cashWalletNumber: {
      type: String,
      trim: true,
      default: DEFAULT_PLATFORM_SETTINGS.cashWalletNumber,
      maxlength: [30, 'cashWalletNumber cannot exceed 30 characters'],
    },
    currency: {
      type: String,
      trim: true,
      uppercase: true,
      default: 'EGP',
    },
    telegramRecipients: {
      type: [telegramRecipientSchema],
      default: [],
    },
    updatedBy: {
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

platformSettingsSchema.pre('validate', function validateSettings() {
  if (this.platformFeeType === 'PERCENTAGE' && this.platformFeeValue > 50) {
    this.invalidate('platformFeeValue', 'Percentage platform fee cannot exceed 50%');
  }
});

export const PlatformSettings = mongoose.model('PlatformSettings', platformSettingsSchema);

export async function getPlatformSettings() {
  let doc = await PlatformSettings.findOne({ key: 'GLOBAL' });
  if (!doc) {
    try {
      doc = await PlatformSettings.create({ ...DEFAULT_PLATFORM_SETTINGS });
    } catch (err) {
      if (err.code === 11000) {
        doc = await PlatformSettings.findOne({ key: 'GLOBAL' });
      } else {
        throw err;
      }
    }
  }
  return doc;
}
