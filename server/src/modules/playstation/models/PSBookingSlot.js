import mongoose from 'mongoose';

/**
 * Atomic per-hour slot lock collection for PlayStation consoles.
 * Unique compound index { console, slotStart } enforces zero double-bookings at DB engine level.
 */
const psBookingSlotSchema = new mongoose.Schema(
  {
    console: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PSConsole',
      required: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PSBooking',
      required: true,
      index: true,
    },
    slotStart: {
      type: Date,
      required: true,
    },
    slotEnd: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: ['DRAFT_LOCKED', 'PENDING_ADMIN_REVIEW', 'PENDING_PAYMENT', 'CONFIRMED'],
      required: true,
    },
    expiresAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

psBookingSlotSchema.index({ console: 1, slotStart: 1 }, { unique: true });
psBookingSlotSchema.index({ status: 1, expiresAt: 1 });

export const PSBookingSlot = mongoose.model('PSBookingSlot', psBookingSlotSchema);
