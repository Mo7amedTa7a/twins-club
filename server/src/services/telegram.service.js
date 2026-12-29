import crypto from 'node:crypto';
import https from 'node:https';
import mongoose from 'mongoose';
import { config } from '../config/env.js';
import { PlatformSettings } from '../models/PlatformSettings.js';

let customTransport = null;
let customBotMethodTransport = null;
let cachedDbRecipientIds = null;
let cachedDbRecipientsAt = 0;
const RECIPIENTS_CACHE_TTL_MS = 15000;

export function invalidateTelegramRecipientsCache() {
  cachedDbRecipientIds = null;
  cachedDbRecipientsAt = 0;
}

export async function getActiveTelegramRecipientChatIds() {
  const envIds = Array.isArray(config.telegram.adminChatIds)
    ? config.telegram.adminChatIds.map((id) => String(id))
    : [];

  if (mongoose.connection.readyState !== 1) {
    return envIds;
  }

  const now = Date.now();
  if (!cachedDbRecipientIds || now - cachedDbRecipientsAt > RECIPIENTS_CACHE_TTL_MS) {
    try {
      const doc = await PlatformSettings.findOne({ key: 'GLOBAL' })
        .select('telegramRecipients')
        .lean();
      cachedDbRecipientIds = Array.isArray(doc?.telegramRecipients)
        ? doc.telegramRecipients
            .filter((r) => r && r.isActive !== false && /^-?\d{5,20}$/.test(String(r.chatId)))
            .map((r) => String(r.chatId))
        : [];
      cachedDbRecipientsAt = now;
    } catch {
      return envIds;
    }
  }

  return [...new Set([...envIds, ...cachedDbRecipientIds])];
}

export async function isAuthorizedTelegramChatId(chatId) {
  if (chatId === undefined || chatId === null) return false;
  const normalized = String(chatId);
  if (config.telegram.adminChatIds.includes(normalized)) {
    return true;
  }
  const activeIds = await getActiveTelegramRecipientChatIds();
  return activeIds.includes(normalized);
}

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

export function setTelegramBotMethodTransport(transportFn) {
  customBotMethodTransport = typeof transportFn === 'function' ? transportFn : null;
}

export function buildAdminFilterInlineKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '🏟️⏳ مراجعة الملاعب', callback_data: 'filter:review' },
        { text: '🏟️✅ مؤكدة الملاعب', callback_data: 'filter:confirmed' },
      ],
      [{ text: '🏟️📅 جدول الملاعب اليوم', callback_data: 'filter:today' }],
      [{ text: '🎮 الانتقال لقسم البلايستيشن', callback_data: 'menu:ps' }],
    ],
  };
}

export function buildCashReviewInlineKeyboard({ targetId, isSeries = false } = {}) {
  const filterRows = buildAdminFilterInlineKeyboard().inline_keyboard;
  const idStr = targetId ? String(targetId).trim() : '';
  if (!idStr) {
    return { inline_keyboard: filterRows };
  }

  const okPrefix = isSeries ? 'bk_ok_s:' : 'bk_ok:';
  const noPrefix = isSeries ? 'bk_no_s:' : 'bk_no:';

  return {
    inline_keyboard: [
      [
        {
          text: isSeries ? '✅ تأكيد كل السلسلة' : '✅ تأكيد الحجز',
          callback_data: `${okPrefix}${idStr}`,
        },
        {
          text: isSeries ? '❌ رفض السلسلة' : '❌ رفض التحويل',
          callback_data: `${noPrefix}${idStr}`,
        },
      ],
      ...filterRows,
    ],
  };
}

export function buildAdminReplyKeyboard() {
  return {
    keyboard: [
      [{ text: '🏟️ قسم الملاعب' }],
      [{ text: '🎮 قسم البلايستيشن' }],
    ],
    resize_keyboard: true,
    is_persistent: true,
  };
}

export function buildPitchesReplyKeyboard() {
  return {
    keyboard: [
      [{ text: '🏟️⏳ مراجعة الملاعب' }, { text: '🏟️✅ مؤكدة الملاعب' }],
      [{ text: '🏟️📅 جدول الملاعب اليوم' }],
      [{ text: '🎮 التبديل للبلايستيشن' }, { text: '🏠 القائمة الرئيسية' }],
    ],
    resize_keyboard: true,
    is_persistent: true,
  };
}

export async function callTelegramBotMethod(method, payload = {}, timeoutMs = 15000) {
  if (customBotMethodTransport) {
    return customBotMethodTransport({ method, payload });
  }
  if (config.isTest) {
    return { ok: true, skipped: true, result: [] };
  }

  const bodyBuffer = Buffer.from(JSON.stringify(payload), 'utf8');
  return postTelegramHttps(method, {
    headers: { 'Content-Type': 'application/json' },
    bodyBuffer,
    timeoutMs,
  });
}

function postTelegramHttps(method, { headers, bodyBuffer, timeoutMs = 12000 }) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'api.telegram.org',
        port: 443,
        path: `/bot${config.telegram.botToken}/${method}`,
        method: 'POST',
        family: 4, // Force IPv4 to avoid Windows IPv6 ETIMEDOUT stalls
        headers: {
          ...headers,
          'Content-Length': bodyBuffer.length,
        },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const rawText = Buffer.concat(chunks).toString('utf8');
          if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
            let desc = `Telegram API responded with HTTP ${res.statusCode || 'ERR'}`;
            try {
              const errJson = JSON.parse(rawText);
              if (errJson?.description) desc = `${desc}: ${errJson.description}`;
            } catch {
              // Ignore non-JSON body
            }
            reject(new Error(desc));
            return;
          }

          try {
            const data = JSON.parse(rawText);
            if (!data?.ok) {
              reject(new Error(data?.description || 'Telegram API rejected message'));
              return;
            }
            resolve(data);
          } catch {
            reject(new Error('Invalid JSON response from Telegram API'));
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error(`Telegram API request timed out after ${timeoutMs}ms`));
    });
    req.on('error', (err) => {
      reject(new Error(err?.message || 'Telegram network request failed'));
    });

    req.write(bodyBuffer);
    req.end();
  });
}

function parseReceiptDataUrl(imageDataUrl) {
  if (typeof imageDataUrl !== 'string') return null;
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(imageDataUrl);
  if (!match) return null;
  const mimeType = match[1];
  const ext = mimeType.split('/')[1] || 'jpg';
  return {
    mimeType,
    ext,
    buffer: Buffer.from(match[2], 'base64'),
  };
}

function buildTelegramPhotoMultipart({
  chatId,
  caption,
  parseMode,
  mimeType,
  ext,
  imageBuffer,
  replyMarkup,
}) {
  const boundary = `----TwinsClubBoundary${crypto.randomBytes(12).toString('hex')}`;
  const parts = [];

  const addTextField = (name, val) => {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${val}\r\n`,
        'utf8'
      )
    );
  };

  addTextField('chat_id', String(chatId));
  addTextField('parse_mode', parseMode || 'HTML');
  addTextField('caption', caption);
  if (replyMarkup) {
    addTextField('reply_markup', JSON.stringify(replyMarkup));
  }

  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="photo"; filename="receipt.${ext}"\r\nContent-Type: ${mimeType}\r\n\r\n`,
      'utf8'
    )
  );
  parts.push(imageBuffer);
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'));

  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    bodyBuffer: Buffer.concat(parts),
  };
}

async function sendTextMessage(chatId, html, replyMarkup = null) {
  const payload = {
    chat_id: chatId,
    text: html,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  };

  const bodyBuffer = Buffer.from(JSON.stringify(payload), 'utf8');

  const data = await postTelegramHttps('sendMessage', {
    headers: { 'Content-Type': 'application/json' },
    bodyBuffer,
  });

  return { ok: true, chatId, messageId: data.result?.message_id };
}

async function defaultHttpTransport({ chatId, html, imageDataUrl, replyMarkup }) {
  // Never make live outbound calls to Telegram during automated tests
  if (config.isTest) {
    return { ok: true, skipped: true, chatId };
  }

  const parsedPhoto = parseReceiptDataUrl(imageDataUrl);
  const plainCaptionLen = html.replace(/<[^>]+>/g, '').length;

  if (parsedPhoto && plainCaptionLen <= 980) {
    try {
      const { contentType, bodyBuffer } = buildTelegramPhotoMultipart({
        chatId,
        caption: html,
        parseMode: 'HTML',
        mimeType: parsedPhoto.mimeType,
        ext: parsedPhoto.ext,
        imageBuffer: parsedPhoto.buffer,
        replyMarkup,
      });

      const data = await postTelegramHttps('sendPhoto', {
        headers: { 'Content-Type': contentType },
        bodyBuffer,
        timeoutMs: 15000,
      });

      return { ok: true, chatId, messageId: data.result?.message_id, withPhoto: true };
    } catch (photoErr) {
      console.error(
        `Telegram photo delivery fallback for chat ${chatId}: ${photoErr.message}`
      );
      return sendTextMessage(chatId, html, replyMarkup);
    }
  }

  const textRes = await sendTextMessage(chatId, html, replyMarkup);

  if (parsedPhoto) {
    // Caption exceeded Telegram 1024-char limit -> send photo cleanly as follow-up
    const { contentType, bodyBuffer } = buildTelegramPhotoMultipart({
      chatId,
      caption: '📸 صورة إيصال التحويل الكاش للحجز أعلاه',
      parseMode: 'HTML',
      mimeType: parsedPhoto.mimeType,
      ext: parsedPhoto.ext,
      imageBuffer: parsedPhoto.buffer,
      replyMarkup,
    });
    await postTelegramHttps('sendPhoto', {
      headers: { 'Content-Type': contentType },
      bodyBuffer,
      timeoutMs: 15000,
    }).catch(() => {});
  }

  return textRes;
}

export async function sendTelegramToAdmins(html, options = {}) {
  const transport = customTransport || defaultHttpTransport;
  const chatIds = await getActiveTelegramRecipientChatIds();

  const settled = await Promise.allSettled(
    chatIds.map((chatId) =>
      transport({
        chatId,
        html,
        parseMode: 'HTML',
        ...(options.imageDataUrl ? { imageDataUrl: options.imageDataUrl } : {}),
        ...(options.replyMarkup ? { replyMarkup: options.replyMarkup } : {}),
      })
    )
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

export function formatBookingPendingHtml(booking) {
  const pitchName = escapeHtml(booking.pitch?.name || 'Pitch');
  const bookingCode = escapeHtml(booking.bookingCode);
  const customerName = escapeHtml(booking.customerName);
  const customerPhone = escapeHtml(booking.customerPhone);
  const dateStr = escapeHtml(booking.date);
  const startLabel = escapeHtml(booking.startTimeLabel);
  const endLabel = escapeHtml(booking.endTimeLabel);
  const durationHours = Number(booking.durationHours);
  const currency = escapeHtml(booking.currency || 'EGP');
  const paymentMethod = booking.paymentMethod ? escapeHtml(booking.paymentMethod) : 'لم تُحدد بعد';
  const nextDayTag = booking.isNextDay ? ' (بعد منتصف الليل / Next Day)' : '';
  const lockExpiryLabel = booking.lockExpiresAt
    ? new Intl.DateTimeFormat('en-GB', {
      timeZone: config.booking.timezone,
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(booking.lockExpiresAt))
    : null;

  const lines = [
    '<b>⏳ Twins Club - حجز معلّق بانتظار التأكيد</b>',
    '',
    `<b>كود الحجز:</b> <code>${bookingCode}</code>`,
  ];

  if (booking.isRecurring && booking.seriesCode) {
    lines.push(
      `<b>سلسلة متكررة:</b> <code>${escapeHtml(booking.seriesCode)}</code> (أسبوع ${Number(
        booking.seriesWeekIndex || 1
      )} / ${Number(booking.seriesTotalWeeks || 1)})`
    );
  }

  lines.push(
    `<b>الملعب:</b> ${pitchName}`,
    `<b>التاريخ:</b> ${dateStr}${nextDayTag}`,
    `<b>الميعاد:</b> ${startLabel} - ${endLabel} (${durationHours} ساعة)`,
    '',
    `<b>العميل:</b> ${customerName}`,
    `<b>الهاتف:</b> <code>${customerPhone}</code>`,
    `<b>طريقة الدفع المختارة:</b> ${paymentMethod}`,
    '',
    `<b>الإجمالي الكلي:</b> ${booking.totalAmount} ${currency}`,
    `<b>المطلوب تأكيده الآن:</b> <b>${booking.depositRequired} ${currency}</b>`,
    `<b>المتبقي في النادي:</b> ${booking.remainingOnSite} ${currency}`,
    '<b>الحالة:</b> معلّق بانتظار المراجعة وتأكيد الدفع'
  );

  if (lockExpiryLabel) {
    lines.push(`<b>ينتهي القفل المؤقت:</b> ${escapeHtml(lockExpiryLabel)}`);
  }

  if (booking.notes) {
    lines.push(`<b>ملاحظات:</b> ${escapeHtml(booking.notes)}`);
  }

  return lines.join('\n');
}

export function formatSeriesPendingHtml(bookings) {
  if (!Array.isArray(bookings) || bookings.length === 0) return '';
  const first = bookings[0];
  const pitchName = escapeHtml(first.pitch?.name || 'Pitch');
  const seriesCode = escapeHtml(first.seriesCode || '');
  const customerName = escapeHtml(first.customerName);
  const customerPhone = escapeHtml(first.customerPhone);
  const currency = escapeHtml(first.currency || 'EGP');
  const paymentMethod = first.paymentMethod ? escapeHtml(first.paymentMethod) : 'لم تُحدد بعد';
  const totalRequired = bookings.reduce((s, b) => s + Number(b.depositRequired || 0), 0);
  const lockExpiryLabel = first.lockExpiresAt
    ? new Intl.DateTimeFormat('en-GB', {
      timeZone: config.booking.timezone,
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(first.lockExpiresAt))
    : null;

  const lines = [
    '<b>⏳ Twins Club - حجز أسبوعي متكرر معلّق بانتظار التأكيد</b>',
    '',
    `<b>كود السلسلة:</b> <code>${seriesCode}</code> (${bookings.length} أسابيع)`,
    `<b>الملعب:</b> ${pitchName}`,
    `<b>الميعاد:</b> ${escapeHtml(first.startTimeLabel)} - ${escapeHtml(first.endTimeLabel)} (${Number(
      first.durationHours
    )} ساعة)`,
    '',
    `<b>العميل:</b> ${customerName}`,
    `<b>الهاتف:</b> <code>${customerPhone}</code>`,
    `<b>طريقة الدفع المختارة:</b> ${paymentMethod}`,
    '',
    `<b>المطلوب تأكيده (دفع كامل مقدماً):</b> <b>${totalRequired} ${currency}</b>`,
    '<b>التواريخ المحجوزة مؤقتاً:</b>',
    ...bookings.map(
      (b, idx) =>
        `  ${idx + 1}. ${escapeHtml(b.date)} - <code>${escapeHtml(b.bookingCode)}</code>`
    ),
    '',
    '<b>الحالة:</b> معلّق بانتظار تأكيد الإدارة',
  ];

  if (lockExpiryLabel) {
    lines.push(`<b>ينتهي القفل المؤقت:</b> ${escapeHtml(lockExpiryLabel)}`);
  }

  if (first.notes) {
    lines.push(`<b>ملاحظات:</b> ${escapeHtml(first.notes)}`);
  }

  return lines.join('\n');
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
      `<b>Recurring Series:</b> <code>${escapeHtml(booking.seriesCode)}</code> (Week ${Number(booking.seriesWeekIndex || 1)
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
        `  ${idx + 1}. ${escapeHtml(b.date)} - <code>${escapeHtml(b.bookingCode)}</code>`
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
        )}) - <code>${escapeHtml(b.bookingCode)}</code>`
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

export async function sendBookingPendingAlert(booking) {
  const html = formatBookingPendingHtml(booking);
  return sendTelegramToAdmins(html);
}

export async function sendSeriesPendingAlert(bookings) {
  const html = formatSeriesPendingHtml(bookings);
  if (!html) return { total: 0, sentCount: 0, succeeded: [], failed: [] };
  return sendTelegramToAdmins(html);
}

/**
 * Event 1: Immediate alert when a booking becomes CONFIRMED.
 */
export async function sendBookingConfirmedAlert(booking) {
  const html = formatBookingConfirmedHtml(booking);
  return sendTelegramToAdmins(html, { replyMarkup: buildAdminFilterInlineKeyboard() });
}

export async function sendSeriesConfirmedAlert(bookings) {
  const html = formatSeriesConfirmedHtml(bookings);
  if (!html) return { total: 0, sentCount: 0, succeeded: [], failed: [] };
  return sendTelegramToAdmins(html, { replyMarkup: buildAdminFilterInlineKeyboard() });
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
  return sendTelegramToAdmins(html, { replyMarkup: buildAdminFilterInlineKeyboard() });
}

export function formatCashProofReviewHtml(booking) {
  const pitchName = escapeHtml(booking.pitch?.name || 'Pitch');
  const bookingCode = escapeHtml(booking.bookingCode);
  const customerName = escapeHtml(booking.customerName);
  const customerPhone = escapeHtml(booking.customerPhone);
  const dateStr = escapeHtml(booking.date);
  const startLabel = escapeHtml(booking.startTimeLabel);
  const endLabel = escapeHtml(booking.endTimeLabel);
  const durationHours = Number(booking.durationHours);
  const currency = escapeHtml(booking.currency || 'EGP');
  const cashNumber = escapeHtml(booking.paymentProof?.cashNumberUsed || '—');
  const senderPhone = booking.paymentProof?.senderPhone
    ? escapeHtml(booking.paymentProof.senderPhone)
    : null;
  const transferRef = booking.paymentProof?.transferReference
    ? escapeHtml(booking.paymentProof.transferReference)
    : null;
  const nextDayTag = booking.isNextDay ? ' (بعد منتصف الليل / Next Day)' : '';

  const lines = [
    '<b>🔔 Twins Club - طلب تأكيد تحويل كاش (إيصال مرفق)</b>',
    '',
    `<b>كود الحجز:</b> <code>${bookingCode}</code>`,
    `<b>الملعب:</b> ${pitchName}`,
    `<b>التاريخ:</b> ${dateStr}${nextDayTag}`,
    `<b>الميعاد:</b> ${startLabel} - ${endLabel} (${durationHours} ساعة)`,
    '',
    `<b>العميل:</b> ${customerName}`,
    `<b>الهاتف:</b> <code>${customerPhone}</code>`,
    `<b>رقم الكاش المحوّل إليه:</b> <code>${cashNumber}</code>`,
  ];

  if (senderPhone) lines.push(`<b>الرقم المحوّل منه:</b> <code>${senderPhone}</code>`);
  if (transferRef) lines.push(`<b>مرجع التحويل:</b> <code>${transferRef}</code>`);

  lines.push(
    '',
    `<b>الإجمالي الكلي:</b> ${booking.totalAmount} ${currency}`,
    `<b>العربون المطلوب تأكيد وصوله:</b> <b>${booking.depositRequired} ${currency}</b>`,
    `<b>المتبقي عند الحضور:</b> ${booking.remainingOnSite} ${currency}`,
    '',
    '<b>⚠️ يرجى مراجعة التحويل على رقم الكاش وفحص صورة الإيصال في لوحة الإدارة ثم تأكيد الحجز أو رفضه.</b>'
  );

  if (booking.notes) {
    lines.push(`<b>ملاحظات:</b> ${escapeHtml(booking.notes)}`);
  }

  return lines.join('\n');
}

export function formatSeriesCashProofReviewHtml(bookings) {
  if (!Array.isArray(bookings) || bookings.length === 0) return '';
  const first = bookings[0];
  const pitchName = escapeHtml(first.pitch?.name || 'Pitch');
  const seriesCode = escapeHtml(first.seriesCode || '');
  const customerName = escapeHtml(first.customerName);
  const customerPhone = escapeHtml(first.customerPhone);
  const currency = escapeHtml(first.currency || 'EGP');
  const totalRequired = bookings.reduce((s, b) => s + Number(b.depositRequired || 0), 0);
  const cashNumber = escapeHtml(first.paymentProof?.cashNumberUsed || '—');
  const senderPhone = first.paymentProof?.senderPhone
    ? escapeHtml(first.paymentProof.senderPhone)
    : null;
  const transferRef = first.paymentProof?.transferReference
    ? escapeHtml(first.paymentProof.transferReference)
    : null;

  const lines = [
    '<b>🔔 Twins Club - طلب تأكيد تحويل كاش لحجز متكرر (إيصال مرفق)</b>',
    '',
    `<b>كود السلسلة:</b> <code>${seriesCode}</code> (${bookings.length} أسابيع)`,
    `<b>الملعب:</b> ${pitchName}`,
    `<b>الميعاد:</b> ${escapeHtml(first.startTimeLabel)} - ${escapeHtml(first.endTimeLabel)} (${Number(
      first.durationHours
    )} ساعة)`,
    '',
    `<b>العميل:</b> ${customerName}`,
    `<b>الهاتف:</b> <code>${customerPhone}</code>`,
    `<b>رقم الكاش المحوّل إليه:</b> <code>${cashNumber}</code>`,
  ];

  if (senderPhone) lines.push(`<b>الرقم المحوّل منه:</b> <code>${senderPhone}</code>`);
  if (transferRef) lines.push(`<b>مرجع التحويل:</b> <code>${transferRef}</code>`);

  lines.push(
    '',
    `<b>المبلغ المطلوب تأكيد وصوله (دفع كامل):</b> <b>${totalRequired} ${currency}</b>`,
    '<b>التواريخ المحجوزة:</b>',
    ...bookings.map(
      (b, idx) => `  ${idx + 1}. ${escapeHtml(b.date)} - <code>${escapeHtml(b.bookingCode)}</code>`
    ),
    '',
    '<b>⚠️ يرجى مراجعة التحويل على رقم الكاش وفحص صورة الإيصال في لوحة الإدارة ثم تأكيد الحجز أو رفضه.</b>'
  );

  if (first.notes) {
    lines.push(`<b>ملاحظات:</b> ${escapeHtml(first.notes)}`);
  }

  return lines.join('\n');
}

export async function sendCashProofReviewAlert(booking, options = {}) {
  const html = formatCashProofReviewHtml(booking);
  return sendTelegramToAdmins(html, {
    imageDataUrl: options.imageDataUrl || booking.paymentProof?.imageDataUrl,
    replyMarkup: buildCashReviewInlineKeyboard({
      targetId: booking?._id || booking?.id,
      isSeries: false,
    }),
  });
}

export async function sendSeriesCashProofReviewAlert(bookings, options = {}) {
  const html = formatSeriesCashProofReviewHtml(bookings);
  if (!html) return { total: 0, sentCount: 0, succeeded: [], failed: [] };
  const first = bookings[0];
  return sendTelegramToAdmins(html, {
    imageDataUrl: options.imageDataUrl || first?.paymentProof?.imageDataUrl,
    replyMarkup: buildCashReviewInlineKeyboard({
      targetId: first?._id || first?.id,
      isSeries: true,
    }),
  });
}

export async function sendTelegramTestAlertToChat({ chatId, name }) {
  const html = [
    '<b>✅ تم تفعيل ربط بوت Twins Club بنجاح</b>',
    '',
    `مرحباً <b>${escapeHtml(name || 'الإدارة')}</b>،`,
    'تمت إضافتك في قائمة مستلمي إشعارات النادي بنجاح. ستصلك هنا تنبيهات الحجوزات الجديدة وإيصالات التحويل وتذكيرات المواعيد، ويمكنك استخدام أزرار الفلترة بالأسفل في أي وقت.',
  ].join('\n');

  const transport = customTransport || defaultHttpTransport;
  return transport({
    chatId: String(chatId),
    html,
    parseMode: 'HTML',
    replyMarkup: buildAdminFilterInlineKeyboard(),
  });
}
