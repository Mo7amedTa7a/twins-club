import crypto from 'node:crypto';
import { Router } from 'express';
import { config } from '../config/env.js';
import { cleanupExpiredCloudinaryReceipts } from '../jobs/cloudinaryCleanup.job.js';
import { processUpcomingBookingReminders } from '../jobs/reminder.job.js';
import { runPlayStationCronTasks } from '../modules/playstation/index.js';
import { releaseExpiredLocks } from '../services/booking.service.js';
import { AppError } from '../utils/AppError.js';
import { catchAsync } from '../utils/catchAsync.js';

const router = Router();

export function safeTokenMatches(provided, expected) {
  if (!provided || !expected || typeof provided !== 'string' || typeof expected !== 'string') {
    return false;
  }
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export function extractCronToken(req) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (typeof req.headers['x-cron-secret'] === 'string') {
    return req.headers['x-cron-secret'].trim();
  }
  if (typeof req.query?.secret === 'string') {
    return req.query.secret.trim();
  }
  return '';
}

const runCronJobs = catchAsync(async (req, res, next) => {
  if (!config.cronSecret) {
    return next(new AppError('CRON_SECRET is not configured on the server', 503));
  }

  const provided = extractCronToken(req);
  if (!safeTokenMatches(provided, config.cronSecret)) {
    return next(new AppError('Unauthorized cron request', 401));
  }

  const now = new Date();
  const [expiredLocks, reminders, cloudinaryCleanup, playstation] = await Promise.all([
    releaseExpiredLocks(),
    processUpcomingBookingReminders(now),
    cleanupExpiredCloudinaryReceipts(now),
    runPlayStationCronTasks(now).catch((err) => ({
      error: err?.message || 'PlayStation cron failed',
    })),
  ]);

  res.status(200).json({
    status: 'success',
    ranAt: now.toISOString(),
    data: {
      expiredLocks,
      reminders,
      cloudinaryCleanup,
      playstation,
    },
  });
});

router.get('/run', runCronJobs);
router.post('/run', runCronJobs);

export default router;
