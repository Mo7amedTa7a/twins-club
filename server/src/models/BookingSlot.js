import mongoose from 'mongoose';

/**
 * Atomic per-hour slot lock collection.
 * The unique compound index on { pitch, slotStart } enforces conflict-free reservations
 * at the database engine level on BOTH standalone MongoDB and Replica Sets / Atlas.
 */
const bookingSlotSchema = new mongoose.Schema(
  {
    pitch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Pitch',
      required: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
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

bookingSlotSchema.index({ pitch: 1, slotStart: 1 }, { unique: true });
bookingSlotSchema.index({ status: 1, expiresAt: 1 });

export const BookingSlot = mongoose.model('BookingSlot', bookingSlotSchema);
