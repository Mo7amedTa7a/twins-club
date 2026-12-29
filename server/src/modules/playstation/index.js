import playstationRoutes from './routes/index.js';
import { cleanupExpiredPSReceipts } from './jobs/psCleanup.job.js';
import { processUpcomingPSReminders } from './jobs/psReminder.job.js';
import { getPSPlatformAnalyticsContribution } from './services/psAnalytics.service.js';
import {
  adminUpdatePSBookingStatus,
  releaseExpiredPSLocks,
  startPSExpiredLockSweep,
  stopPSExpiredLockSweep,
} from './services/psBooking.service.js';
import {
  tryHandlePSTelegramCallback,
  tryHandlePSTelegramFilterUpdate,
} from './services/psTelegram.service.js';

export {
  playstationRoutes,
  releaseExpiredPSLocks,
  startPSExpiredLockSweep,
  stopPSExpiredLockSweep,
  processUpcomingPSReminders,
  cleanupExpiredPSReceipts,
  getPSPlatformAnalyticsContribution,
};

export async function handlePSTelegramCallback({ callback, chatId, actorLabel }) {
  return tryHandlePSTelegramCallback({
    callback,
    chatId,
    actorLabel,
    adminUpdatePSBookingStatus,
  });
}

export async function handlePSTelegramFilterUpdate({ input, chatId }) {
  return tryHandlePSTelegramFilterUpdate({
    input,
    chatId,
    releaseExpiredPSLocks,
  });
}

export async function runPlayStationCronTasks(now = new Date()) {
  const [expiredLocks, reminders, cloudinaryCleanup] = await Promise.allSettled([
    releaseExpiredPSLocks(),
    processUpcomingPSReminders(now),
    cleanupExpiredPSReceipts(now),
  ]);

  return {
    expiredLocks:
      expiredLocks.status === 'fulfilled'
        ? expiredLocks.value
        : { error: expiredLocks.reason?.message || 'failed' },
    reminders:
      reminders.status === 'fulfilled'
        ? reminders.value
        : { error: reminders.reason?.message || 'failed' },
    cloudinaryCleanup:
      cloudinaryCleanup.status === 'fulfilled'
        ? cloudinaryCleanup.value
        : { error: cloudinaryCleanup.reason?.message || 'failed' },
  };
}
