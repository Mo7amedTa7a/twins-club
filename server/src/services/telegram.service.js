import { config } from '../config/env.js';

let customTransport = null;

/**
 * Escapes HTML special characters for Telegram parse_mode: "HTML" safety.
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function setTelegramTransport(transportFn) {
  customTransport = typeof transportFn === 'function' ? transportFn : null;
}

async function defaultHttpTransport({ chatId, html }) {
  // Never make live outbound calls to Telegram during automated tests
  if (config.isTest) {
    return { ok: true, skipped: true, chatId };
  }

  const endpoint = `https://api.telegram.org/bot${config.telegram.botToken}/sendMessage`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: html,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    // Do NOT include endpoint/token in error message
    throw new Error(`Telegram API responded with HTTP ${response.status}`);
  }

  const data = await response.json();
  if (!data?.ok) {
    throw new Error(data?.description || 'Telegram API rejected message');
  }

  return { ok: true, chatId, messageId: data.result?.message_id };
}

export async function sendTelegramToAdmins(html) {
  const transport = customTransport || defaultHttpTransport;
  const chatIds = config.telegram.adminChatIds;

  const settled = await Promise.allSettled(
    chatIds.map((chatId) => transport({ chatId, html, parseMode: 'HTML' }))
  );

  const succeeded = [];
  const failed = [];

  settled.forEach((result, idx) => {
    const chatId = chatIds[idx];
    if (result.status === 'fulfilled') {
      succeeded.push(chatId);
    } else {
      failed.push({ chatId, reason: result.reason?.message || 'Unknown delivery error' });
      if (!config.isTest) {
        console.error(
          `Telegram alert failed for chat ${chatId}: ${result.reason?.message || 'Unknown error'}`
        );
      }
    }
  });

  return {
    total: chatIds.length,
    sentCount: succeeded.length,
    succeeded,
    failed,
  };
}

export function formatBookingConfirmedHtml(booking) {
  const pitchName = escapeHtml(booking.pitch?.name || 'Pitch');
  const bookingCode = escapeHtml(booking.bookingCode);
  const customerName = escapeHtml(booking.customerName);
  const customerPhone = escapeHtml(booking.customerPhone);
  const dateStr = escapeHtml(booking.date);
  const startLabel = escapeHtml(booking.startTimeLabel);
  const endLabel = escapeHtml(booking.endTimeLabel);
  const durationHours = Number(booking.durationHours);
  const currency = escapeHtml(booking.currency || 'EGP');
  const source = escapeHtml(booking.source || 'ONLINE');
  const nextDayTag = booking.isNextDay ? ' (بعد منتصف الليل / Next Day)' : '';

  const lines = [
    '<b>Twins Club - New Confirmed Booking</b>',
    '',
    `<b>Booking Code:</b> <code>${bookingCode}</code>`,
  ];

  if (booking.isRecurring && booking.seriesCode) {
    lines.push(
      `<b>Recurring Series:</b> <code>${escapeHtml(booking.seriesCode)}</code> (Week ${
        Number(booking.seriesWeekIndex || 1)
      } / ${Number(booking.seriesTotalWeeks || 1)})`
    );
  }

  lines.push(
    `<b>Pitch:</b> ${pitchName}`,
    `<b>Date:</b> ${dateStr}${nextDayTag}`,
    `<b>Time Slot:</b> ${startLabel} - ${endLabel} (${durationHours}h)`,
    '',
    `<b>Customer:</b> ${customerName}`,
    `<b>Phone:</b> <code>${customerPhone}</code>`,
    '',
    `<b>Total Price:</b> ${booking.totalAmount} ${currency}`,
    `<b>Deposit Paid:</b> ${booking.depositPaid} ${currency}`,
    `<b>Remaining On-Site:</b> <b>${booking.remainingOnSite} ${currency}</b>`,
    `<b>Source:</b> ${source}`
  );

  if (booking.notes) {
    lines.push(`<b>Notes:</b> ${escapeHtml(booking.notes)}`);
  }

  return lines.join('\n');
}

export function formatSeriesConfirmedHtml(bookings) {
  if (!Array.isArray(bookings) || bookings.length === 0) return '';
  const first = bookings[0];
  const pitchName = escapeHtml(first.pitch?.name || 'Pitch');
  const seriesCode = escapeHtml(first.seriesCode || '');
  const customerName = escapeHtml(first.customerName);
  const customerPhone = escapeHtml(first.customerPhone);
  const currency = escapeHtml(first.currency || 'EGP');
  const totalAmount = bookings.reduce((s, b) => s + Number(b.totalAmount || 0), 0);
  const totalPaid = bookings.reduce((s, b) => s + Number(b.depositPaid || 0), 0);
  const totalRemaining = bookings.reduce((s, b) => s + Number(b.remainingOnSite || 0), 0);

  const lines = [
    '<b>Twins Club - New Recurring Weekly Series</b>',
    '',
    `<b>Series Code:</b> <code>${seriesCode}</code> (${bookings.length} weeks)`,
    `<b>Pitch:</b> ${pitchName}`,
    `<b>Time Slot:</b> ${escapeHtml(first.startTimeLabel)} - ${escapeHtml(first.endTimeLabel)} (${Number(
      first.durationHours
    )}h)`,
    '',
    `<b>Customer:</b> ${customerName}`,
    `<b>Phone:</b> <code>${customerPhone}</code>`,
    '',
    `<b>Total Paid Upfront:</b> ${totalPaid} / ${totalAmount} ${currency}`,
    `<b>Remaining On-Site:</b> <b>${totalRemaining} ${currency}</b>`,
    '<b>Scheduled Dates:</b>',
    ...bookings.map(
      (b, idx) =>
        `  ${idx + 1}. ${escapeHtml(b.date)} — <code>${escapeHtml(b.bookingCode)}</code>`
    ),
  ];

  if (first.notes) {
    lines.push('', `<b>Notes:</b> ${escapeHtml(first.notes)}`);
  }

  return lines.join('\n');
}

export function formatConfirmedCancellationHtml(bookings) {
  if (!Array.isArray(bookings) || bookings.length === 0) return '';
  const first = bookings[0];
  const pitchName = escapeHtml(first.pitch?.name || 'Pitch');
  const customerName = escapeHtml(first.customerName);
  const customerPhone = escapeHtml(first.customerPhone);
  const currency = escapeHtml(first.currency || 'EGP');
  const totalPaidToSettle = bookings.reduce(
    (s, b) => s + Number(b.depositPaid || 0) + Number(b.remainingPaid || 0),
    0
  );

  const lines = [
    '<b>Twins Club - Customer Cancelled Recurring Booking(s)</b>',
    '',
    `<b>Pitch:</b> ${pitchName}`,
    `<b>Customer:</b> ${customerName}`,
    `<b>Phone:</b> <code>${customerPhone}</code>`,
    `<b>Total Previously Paid (Check Refund):</b> <b>${totalPaidToSettle} ${currency}</b>`,
    '<b>Cancelled Date(s):</b>',
    ...bookings.map(
      (b) =>
        `  • ${escapeHtml(b.date)} (${escapeHtml(b.startTimeLabel)}-${escapeHtml(
          b.endTimeLabel
        )}) — <code>${escapeHtml(b.bookingCode)}</code>`
    ),
  ];

  return lines.join('\n');
}

export function formatUpcomingReminderHtml(booking) {
  const pitchName = escapeHtml(booking.pitch?.name || 'Pitch');
  const bookingCode = escapeHtml(booking.bookingCode);
  const customerName = escapeHtml(booking.customerName);
  const customerPhone = escapeHtml(booking.customerPhone);
  const dateStr = escapeHtml(booking.date);
  const startLabel = escapeHtml(booking.startTimeLabel);
  const endLabel = escapeHtml(booking.endTimeLabel);
  const currency = escapeHtml(booking.currency || 'EGP');

  const lines = [
    '<b>Twins Club - Upcoming Booking Reminder</b>',
    '',
    `<b>Pitch:</b> ${pitchName}`,
    `<b>Booking Code:</b> <code>${bookingCode}</code>`,
    `<b>Starts At:</b> ${dateStr} | ${startLabel} - ${endLabel}`,
    `<b>Customer:</b> ${customerName}`,
    `<b>Phone:</b> <code>${customerPhone}</code>`,
    `<b>Remaining to Collect:</b> <b>${booking.remainingOnSite} ${currency}</b>`,
  ];

  return lines.join('\n');
}

/**
 * Event 1: Immediate alert when a booking becomes CONFIRMED.
 */
export async function sendBookingConfirmedAlert(booking) {
  const html = formatBookingConfirmedHtml(booking);
  return sendTelegramToAdmins(html);
}

export async function sendSeriesConfirmedAlert(bookings) {
  const html = formatSeriesConfirmedHtml(bookings);
  if (!html) return { total: 0, sentCount: 0, succeeded: [], failed: [] };
  return sendTelegramToAdmins(html);
}

export async function sendConfirmedCancellationAlert(bookings) {
  const html = formatConfirmedCancellationHtml(bookings);
  if (!html) return { total: 0, sentCount: 0, succeeded: [], failed: [] };
  return sendTelegramToAdmins(html);
}

/**
 * Event 2: Upcoming booking reminder alert.
 */
export async function sendUpcomingBookingReminder(booking) {
  const html = formatUpcomingReminderHtml(booking);
  return sendTelegramToAdmins(html);
}
