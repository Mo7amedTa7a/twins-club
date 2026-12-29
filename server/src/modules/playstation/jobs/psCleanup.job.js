import {
  deleteReceiptFromCloudinary,
  hostConfig,
  isCloudinaryDestroyConfigured,
} from '../adapter.js';
import { PSBooking } from '../models/PSBooking.js';

/**
 * Isolated Cloudinary receipt cleanup job for PlayStation bookings after retention window.
 */
export async function cleanupExpiredPSReceipts(now = new Date()) {
  if (!isCloudinaryDestroyConfigured()) {
    return { scanned: 0, deleted: 0, skipped: true };
  }

  const retentionHours = hostConfig.cloudinary?.receiptRetentionHours || 72;
  const cutoff = new Date(now.getTime() - retentionHours * 60 * 60 * 1000);

  const candidates = await PSBooking.find({
    'paymentProof.cloudinaryPublicId': { $exists: true, $ne: '' },
    'paymentProof.submittedAt': { $lte: cutoff },
    'paymentProof.purgedAt': { $exists: false },
    status: { $in: ['CONFIRMED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'NO_SHOW', 'EXPIRED'] },
  })
    .select('_id paymentProof.cloudinaryPublicId')
    .limit(25)
    .lean();

  let deleted = 0;
  for (const b of candidates) {
    const publicId = b.paymentProof?.cloudinaryPublicId;
    if (!publicId) continue;
    try {
      const res = await deleteReceiptFromCloudinary(publicId);
      if (res.deleted) {
        await PSBooking.updateOne(
          { _id: b._id },
          {
            $set: { 'paymentProof.purgedAt': now },
            $unset: { 'paymentProof.imageUrl': 1, 'paymentProof.cloudinaryPublicId': 1 },
          }
        );
        deleted += 1;
      }
    } catch {
      // Non-fatal: retry on next cron tick
    }
  }

  return { scanned: candidates.length, deleted };
}
