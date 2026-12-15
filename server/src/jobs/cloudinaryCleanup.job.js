import cron from 'node-cron';
import { config } from '../config/env.js';
import { Booking } from '../models/Booking.js';
import {
  deleteReceiptFromCloudinary,
  isCloudinaryDestroyConfigured,
} from '../services/cloudinary.service.js';

let cleanupTask = null;
let initialSweepTimer = null;

/**
 * Deletes Cloudinary receipt images older than `retentionDays` (default 60 days = 2 months)
 * for non-pending bookings, preserving financial reference fields while clearing image storage.
 */
export async function cleanupExpiredCloudinaryReceipts(
  now = new Date(),
  { limit = 100, retentionDays = config.cloudinary.retentionDays } = {}
) {
  if (!isCloudinaryDestroyConfigured()) {
    return {
      checked: 0,
      purged: 0,
      failed: 0,
      skipped: true,
    };
  }

  const cutoff = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000);

  const candidates = await Booking.find({
    status: { $ne: 'PENDING_ADMIN_REVIEW' },
    'paymentProof.submittedAt': { $lte: cutoff },
    'paymentProof.purgedAt': { $exists: false },
    'paymentProof.cloudinaryPublicId': { $exists: true, $nin: [null, ''] },
  })
    .select('_id bookingCode paymentProof.cloudinaryPublicId')
    .sort({ 'paymentProof.submittedAt': 1 })
    .limit(limit)
    .lean();

  let purgedCount = 0;
  let failedCount = 0;

  for (const candidate of candidates) {
    const publicId = candidate?.paymentProof?.cloudinaryPublicId;
    if (!publicId) continue;

    try {
      const outcome = await deleteReceiptFromCloudinary(publicId);
      if (outcome?.deleted) {
        await Booking.updateOne(
          { _id: candidate._id, 'paymentProof.cloudinaryPublicId': publicId },
          {
            $unset: {
              'paymentProof.imageUrl': 1,
              'paymentProof.cloudinaryPublicId': 1,
              'paymentProof.imageDataUrl': 1,
            },
            $set: {
              'paymentProof.purgedAt': now,
            },
          }
        );
        purgedCount += 1;
      } else {
        failedCount += 1;
      }
    } catch (err) {
      failedCount += 1;
      console.error(
        `Cloudinary receipt cleanup failed for booking ${candidate.bookingCode || candidate._id}:`,
        err?.message || err
      );
    }
  }

  return {
    checked: candidates.length,
    purged: purgedCount,
    failed: failedCount,
    skipped: false,
    cutoff,
  };
}

export function startCloudinaryCleanupJob() {
  if (config.isTest || cleanupTask || !config.cloudinary.enabled) return;

  cleanupTask = cron.schedule(
    config.cloudinary.cleanupCronExpression,
    () => {
      cleanupExpiredCloudinaryReceipts().catch((err) => {
        console.error('Cloudinary cleanup cron error:', err?.message || err);
      });
    },
    { timezone: config.booking.timezone }
  );

  // Also run one delayed sweep after startup in case the server is asleep at 03:30 AM
  initialSweepTimer = setTimeout(() => {
    initialSweepTimer = null;
    cleanupExpiredCloudinaryReceipts().catch((err) => {
      console.error('Cloudinary initial cleanup error:', err?.message || err);
    });
  }, 15000);
  if (typeof initialSweepTimer.unref === 'function') {
    initialSweepTimer.unref();
  }
}

export function stopCloudinaryCleanupJob() {
  if (initialSweepTimer) {
    clearTimeout(initialSweepTimer);
    initialSweepTimer = null;
  }
  if (cleanupTask) {
    cleanupTask.stop();
    if (typeof cleanupTask.destroy === 'function') {
      cleanupTask.destroy();
    }
    cleanupTask = null;
  }
}
