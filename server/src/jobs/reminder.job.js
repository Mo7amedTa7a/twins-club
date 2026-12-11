import cron from 'node-cron';
import { config } from '../config/env.js';
import { Booking } from '../models/Booking.js';
import { sendUpcomingBookingReminder } from '../services/telegram.service.js';

let reminderTask = null;

/**
 * Finds CONFIRMED bookings starting within the configured reminder window
 * that have not yet had reminderSent: true, claims each atomically, and sends
 * Telegram alerts to all admin chats.
 */
export async function processUpcomingBookingReminders(now = new Date()) {
  const leadMs = config.telegram.reminderLeadMinutes * 60 * 1000;
  const windowEnd = new Date(now.getTime() + leadMs);

  const candidates = await Booking.find({
    status: 'CONFIRMED',
    reminderSent: false,
    startTime: { $gte: now, $lte: windowEnd },
  })
    .select('_id')
    .sort({ startTime: 1 })
    .lean();

  let notifiedCount = 0;

  for (const candidate of candidates) {
    // Atomic claim prevents duplicate alerts even if two cron ticks overlap
    const claimed = await Booking.findOneAndUpdate(
      { _id: candidate._id, status: 'CONFIRMED', reminderSent: false },
      { $set: { reminderSent: true } },
      { returnDocument: 'after' }
    ).populate('pitch', 'name slug type');

    if (!claimed) continue;

    const delivery = await sendUpcomingBookingReminder(claimed);

    if (delivery.sentCount === 0 && delivery.total > 0) {
      // Revert only if ALL admin chat deliveries failed so the next tick can retry
      await Booking.updateOne({ _id: claimed._id }, { $set: { reminderSent: false } });
    } else {
      notifiedCount += 1;
    }
  }

  return {
    checked: candidates.length,
    notified: notifiedCount,
  };
}

export function startReminderJob() {
  if (config.isTest || reminderTask) return;

  reminderTask = cron.schedule(
    config.telegram.reminderCronExpression,
    () => {
      processUpcomingBookingReminders().catch((err) => {
        console.error('Upcoming booking reminder job error:', err.message);
      });
    },
    { timezone: config.booking.timezone }
  );
}

export function stopReminderJob() {
  if (reminderTask) {
    reminderTask.stop();
    if (typeof reminderTask.destroy === 'function') {
      reminderTask.destroy();
    }
    reminderTask = null;
  }
}
