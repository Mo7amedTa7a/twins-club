import mongoose from 'mongoose';

const pitchSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Pitch name is required'],
      trim: true,
      unique: true,
      minlength: [2, 'Pitch name must be at least 2 characters'],
      maxlength: [80, 'Pitch name must be at most 80 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Pitch slug is required'],
      trim: true,
      lowercase: true,
      unique: true,
      index: true,
      match: [/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens'],
    },
    type: {
      type: String,
      enum: ['5v5', '7v7', '9v9', '11v11'],
      default: '5v5',
    },
    surface: {
      type: String,
      trim: true,
      maxlength: 60,
      default: 'Artificial Turf',
    },
    description: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    openHour: {
      type: Number,
      required: true,
      default: 8,
      min: 0,
      max: 23,
      validate: {
        validator: Number.isInteger,
        message: 'openHour must be an integer',
      },
    },
    // Supports after-midnight closing times on the operating-day timeline (e.g. 26 = 02:00 AM next day)
    closeHour: {
      type: Number,
      required: true,
      default: 26,
      min: 1,
      max: 30,
      validate: {
        validator: Number.isInteger,
        message: 'closeHour must be an integer',
      },
    },
    nightStartHour: {
      type: Number,
      required: true,
      default: 18,
      min: 0,
      max: 23,
      validate: {
        validator: Number.isInteger,
        message: 'nightStartHour must be an integer',
      },
    },
    dayPricePerHour: {
      type: Number,
      required: [true, 'Day price per hour is required'],
      min: [0, 'Day price cannot be negative'],
    },
    nightPricePerHour: {
      type: Number,
      required: [true, 'Night price per hour is required'],
      min: [0, 'Night price cannot be negative'],
    },
    depositType: {
      type: String,
      enum: ['PERCENTAGE', 'FIXED'],
      default: 'PERCENTAGE',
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
      default: 'EGP',
      minlength: 3,
      maxlength: 5,
    },
    maxBookingHours: {
      type: Number,
      default: 4,
      min: 1,
      max: 6,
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

pitchSchema.pre('validate', function validatePitchRules() {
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

export const Pitch = mongoose.model('Pitch', pitchSchema);
