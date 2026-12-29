import { hostConfig } from '../adapter.js';
import { PSBooking } from '../models/PSBooking.js';
import { sendPSUpcomingReminderAlert } from '../services/psTelegram.service.js';

/**
 * Isolated reminder job for upcoming PlayStation bookings (~30 min before start).
 */
export async function processUpcomingPSReminders(now = new Date()) {
  const leadMs = (hostConfig.booking.reminderLeadMinutes || 30) * 60 * 1000;
  const windowEnd = new Date(now.getTime() + leadMs);

  const upcoming = await PSBooking.find({
    status: 'CONFIRMED',
    reminderSent: false,
    startTime: { $gt: now, $lte: windowEnd },
  })
    .populate('console', 'name consoleNumber type')
    .limit(30);

  let sentCount = 0;
  for (const booking of upcoming) {
    const claimed = await PSBooking.findOneAndUpdate(
      { _id: booking._id, reminderSent: false },
      { $set: { reminderSent: true } },
      { returnDocument: 'after' }
    );
    if (!claimed) continue;

    try {
      await sendPSUpcomingReminderAlert(booking);
      sentCount += 1;
    } catch {
      await PSBooking.updateOne({ _id: booking._id }, { $set: { reminderSent: false } });
    }
  }

  return { scanned: upcoming.length, sent: sentCount };
}
