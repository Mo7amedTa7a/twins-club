import { config } from '../config/env.js';
import { Booking } from '../models/Booking.js';
import {
  handlePSTelegramCallback,
  handlePSTelegramFilterUpdate,
} from '../modules/playstation/index.js';
import {
  adminUpdateBookingStatus,
  releaseExpiredLocks,
} from '../services/booking.service.js';
import {
  buildAdminFilterInlineKeyboard,
  buildAdminReplyKeyboard,
  buildPitchesReplyKeyboard,
  callTelegramBotMethod,
  escapeHtml,
  isAuthorizedTelegramChatId,
  sendTelegramToAdmins,
} from '../services/telegram.service.js';
import { getClubTodayDateString } from '../utils/timeSlots.js';

const TELEGRAM_TEXT_LIMIT = 3800;

let pollingActive = false;
let pollingStopRequested = false;
let nextUpdateOffset = 0;

export async function isAuthorizedTelegramAdmin(chatId) {
  return isAuthorizedTelegramChatId(chatId);
}

function appendLinesWithinTelegramLimit(headerLines, entryBlocks, footerLines = []) {
  const header = headerLines.join('\n');
  const footer = footerLines.length > 0 ? `\n\n${footerLines.join('\n')}` : '';
  const result = [header];
  let currentLength = header.length + footer.length;
  let included = 0;

  for (const block of entryBlocks) {
    const addition = `\n\n${block}`;
    if (currentLength + addition.length > TELEGRAM_TEXT_LIMIT) {
      break;
    }
    result.push(block);
    currentLength += addition.length;
    included += 1;
  }

  if (included < entryBlocks.length) {
    result.push(
      `\n⚠️ تم عرض ${included} من أصل ${entryBlocks.length} حجز (افتح لوحة الإدارة لعرض الباقي).`
    );
  }

  if (footerLines.length > 0) {
    result.push(footerLines.join('\n'));
  }

  return result.join('\n\n');
}

export function formatTelegramReviewListHtml(bookings) {
  const list = Array.isArray(bookings) ? bookings : [];
  if (list.length === 0) {
    return [
      '<b>⏳ المواعيد المحتاجة مراجعة</b>',
      '',
      '✅ لا توجد أي حجوزات بانتظار المراجعة حالياً.',
    ].join('\n');
  }

  const headerLines = [
    `<b>⏳ المواعيد المحتاجة مراجعة (${list.length})</b>`,
    '<i>الحجوزات التالية محجوزة وتنتظر تأكيد التحويل أو المراجعة:</i>',
  ];

  const blocks = list.map((b, idx) => {
    const statusLabel =
      b.status === 'PENDING_ADMIN_REVIEW' ? '📥 إيصال مرفق - بانتظار التأكيد' : '⏳ معلق للدفع';
    const pitchName = escapeHtml(b.pitch?.name || 'الملعب');
    const code = escapeHtml(b.bookingCode);
    const seriesTag = b.seriesCode ? ` • سلسلة <code>${escapeHtml(b.seriesCode)}</code>` : '';
    const dateStr = escapeHtml(b.date);
    const timeRange = `${escapeHtml(b.startTimeLabel)} - ${escapeHtml(b.endTimeLabel)}`;
    const customer = escapeHtml(b.customerName || '—');
    const phone = escapeHtml(b.customerPhone || '—');
    const currency = escapeHtml(b.currency || 'EGP');
    const deposit = Number(b.depositRequired || 0);
    const lines = [
      `<b>${idx + 1}. <code>${code}</code>${seriesTag}</b>`,
      `• الحالة: ${statusLabel}`,
      `• الملعب: ${pitchName}`,
      `• الميعاد: ${dateStr} | ${timeRange} (${Number(b.durationHours || 1)} س)`,
      `• العميل: ${customer} — <code>${phone}</code>`,
      `• المطلوب تأكيده: <b>${deposit} ${currency}</b>`,
    ];

    if (b.paymentProof?.senderPhone) {
      lines.push(`• محوّل من: <code>${escapeHtml(b.paymentProof.senderPhone)}</code>`);
    }
    if (b.paymentProof?.transferReference) {
      lines.push(`• مرجع: <code>${escapeHtml(b.paymentProof.transferReference)}</code>`);
    }
    if (b.paymentProof?.imageUrl && /^https?:\/\//i.test(String(b.paymentProof.imageUrl))) {
      lines.push(`• <a href="${escapeHtml(b.paymentProof.imageUrl)}">عرض صورة الإيصال</a>`);
    }

    return lines.join('\n');
  });

  return appendLinesWithinTelegramLimit(headerLines, blocks);
}

export function formatTelegramConfirmedListHtml(bookings, todayStr) {
  const list = Array.isArray(bookings) ? bookings : [];
  if (list.length === 0) {
    return [
      '<b>✅ الحجوزات المؤكدة القادمة</b>',
      '',
      `لا توجد حجوزات مؤكدة بدءاً من ${escapeHtml(todayStr || 'اليوم')}.`,
    ].join('\n');
  }

  const headerLines = [
    `<b>✅ الحجوزات المؤكدة القادمة (${list.length})</b>`,
    `<i>بداية من تاريخ ${escapeHtml(todayStr || '')}:</i>`,
  ];

  const blocks = list.map((b, idx) => {
    const pitchName = escapeHtml(b.pitch?.name || 'الملعب');
    const code = escapeHtml(b.bookingCode);
    const seriesTag = b.seriesCode ? ` • سلسلة <code>${escapeHtml(b.seriesCode)}</code>` : '';
    const dateStr = escapeHtml(b.date);
    const timeRange = `${escapeHtml(b.startTimeLabel)} - ${escapeHtml(b.endTimeLabel)}`;
    const customer = escapeHtml(b.customerName || '—');
    const phone = escapeHtml(b.customerPhone || '—');
    const currency = escapeHtml(b.currency || 'EGP');
    const remaining = Number(b.remainingOnSite || 0);
    const paid = Number(b.amountPaid || 0);

    return [
      `<b>${idx + 1}. <code>${code}</code>${seriesTag}</b>`,
      `• الملعب: ${pitchName}`,
      `• الميعاد: ${dateStr} | ${timeRange} (${Number(b.durationHours || 1)} س)`,
      `• العميل: ${customer} — <code>${phone}</code>`,
      `• مدفوع: ${paid} ${currency} | متبقي بالملعب: <b>${remaining} ${currency}</b>`,
    ].join('\n');
  });

  return appendLinesWithinTelegramLimit(headerLines, blocks);
}

export function formatTelegramTodayListHtml(bookings, todayStr) {
  const list = Array.isArray(bookings) ? bookings : [];
  const confirmedCount = list.filter((b) => b.status === 'CONFIRMED').length;
  const reviewCount = list.filter((b) => b.status !== 'CONFIRMED').length;

  if (list.length === 0) {
    return [
      `<b>📅 جدول اليوم (${escapeHtml(todayStr)})</b>`,
      '',
      'لا توجد حجوزات مؤكدة أو منتظرة للمراجعة اليوم.',
    ].join('\n');
  }

  const headerLines = [
    `<b>📅 جدول اليوم (${escapeHtml(todayStr)})</b>`,
    `• مؤكدة: <b>${confirmedCount}</b> | تحتاج مراجعة: <b>${reviewCount}</b>`,
  ];

  const blocks = list.map((b, idx) => {
    const badge = b.status === 'CONFIRMED' ? '✅ مؤكد' : '⏳ مراجعة';
    const pitchName = escapeHtml(b.pitch?.name || 'الملعب');
    const code = escapeHtml(b.bookingCode);
    const timeRange = `${escapeHtml(b.startTimeLabel)} - ${escapeHtml(b.endTimeLabel)}`;
    const customer = escapeHtml(b.customerName || '—');
    const phone = escapeHtml(b.customerPhone || '—');

    return `${idx + 1}. <b>${badge}</b> | ${pitchName}\n• <code>${code}</code> | ${timeRange}\n• ${customer} (<code>${phone}</code>)`;
  });

  return appendLinesWithinTelegramLimit(headerLines, blocks);
}

export function resolveTelegramFilterAction(textOrData) {
  const raw = String(textOrData || '').trim();
  const normalized = raw.toLowerCase();

  if (
    raw === 'filter:review' ||
    normalized === '/review' ||
    normalized.startsWith('/review@') ||
    raw.includes('مراجعة')
  ) {
    return 'review';
  }

  if (
    raw === 'filter:confirmed' ||
    normalized === '/confirmed' ||
    normalized.startsWith('/confirmed@') ||
    raw.includes('مؤكدة')
  ) {
    return 'confirmed';
  }

  if (
    raw === 'filter:today' ||
    normalized === '/today' ||
    normalized.startsWith('/today@') ||
    raw.includes('جدول اليوم') ||
    raw.includes('جدول الملاعب')
  ) {
    return 'today';
  }

  if (
    raw === 'menu:pitches' ||
    normalized === '/pitches' ||
    normalized.startsWith('/pitches@') ||
    (raw.includes('ملاعب') &&
      (raw.includes('قسم') || raw.includes('التبديل') || raw.includes('الانتقال')))
  ) {
    return 'pitches_menu';
  }

  if (
    normalized === '/start' ||
    normalized.startsWith('/start@') ||
    normalized === '/menu' ||
    normalized.startsWith('/menu@') ||
    raw === 'القائمة' ||
    raw.includes('القائمة الرئيسية')
  ) {
    return 'menu';
  }

  return null;
}

async function queryAndRenderFilterView(action) {
  const todayStr = getClubTodayDateString(config.booking.timezone);

  if (action === 'review') {
    await releaseExpiredLocks();
    const bookings = await Booking.find({
      status: { $in: ['PENDING_ADMIN_REVIEW', 'PENDING_PAYMENT'] },
    })
      .populate('pitch', 'name type')
      .sort({ startTime: 1 })
      .limit(20)
      .lean();

    const actionRows = bookings.slice(0, 5).map((b) => {
      const idStr = String(b._id);
      const shortCode = String(b.bookingCode || '').slice(-11);
      return [
        { text: `✅ تأكيد ${shortCode}`, callback_data: `bk_ok:${idStr}` },
        { text: `❌ رفض ${shortCode}`, callback_data: `bk_no:${idStr}` },
      ];
    });

    return {
      html: formatTelegramReviewListHtml(bookings),
      count: bookings.length,
      replyMarkup: {
        inline_keyboard: [
          ...actionRows,
          ...buildAdminFilterInlineKeyboard().inline_keyboard,
        ],
      },
    };
  }

  if (action === 'confirmed') {
    const bookings = await Booking.find({
      status: 'CONFIRMED',
      date: { $gte: todayStr },
    })
      .populate('pitch', 'name type')
      .sort({ date: 1, startTime: 1 })
      .limit(25)
      .lean();

    return {
      html: formatTelegramConfirmedListHtml(bookings, todayStr),
      count: bookings.length,
    };
  }

  if (action === 'today') {
    await releaseExpiredLocks();
    const bookings = await Booking.find({
      date: todayStr,
      status: { $in: ['CONFIRMED', 'PENDING_ADMIN_REVIEW', 'PENDING_PAYMENT'] },
    })
      .populate('pitch', 'name type')
      .sort({ startTime: 1 })
      .limit(30)
      .lean();

    return {
      html: formatTelegramTodayListHtml(bookings, todayStr),
      count: bookings.length,
    };
  }

  return null;
}

function parseBookingActionCallback(rawData) {
  const match = /^(bk_ok|bk_ok_s|bk_no|bk_no_s):([a-f0-9]{24})$/i.exec(
    String(rawData || '').trim()
  );
  if (!match) return null;
  const cmd = match[1].toLowerCase();
  return {
    bookingId: match[2],
    isConfirm: cmd.startsWith('bk_ok'),
    isSeries: cmd.endsWith('_s'),
  };
}

function getCallbackActorLabel(callback) {
  const first = callback?.from?.first_name || '';
  const last = callback?.from?.last_name || '';
  const full = `${first} ${last}`.trim();
  if (full) return full;
  if (callback?.from?.username) return `@${callback.from.username}`;
  return `ID:${callback?.from?.id || 'Admin'}`;
}

async function clearBookingActionMarkup(callback) {
  const messageId = callback?.message?.message_id;
  const chatId = callback?.message?.chat?.id;
  if (!messageId || !chatId) return;

  await callTelegramBotMethod('editMessageReplyMarkup', {
    chat_id: chatId,
    message_id: messageId,
    reply_markup: buildAdminFilterInlineKeyboard(),
  }).catch(() => {});
}

async function handleBookingDecisionCallback({ callback, chatId, parsedAction }) {
  const { bookingId, isConfirm, isSeries } = parsedAction;
  const actorLabel = getCallbackActorLabel(callback);

  const existing = await Booking.findById(bookingId).populate('pitch', 'name');
  if (!existing) {
    await callTelegramBotMethod('answerCallbackQuery', {
      callback_query_id: callback.id,
      text: 'لم يتم العثور على هذا الحجز.',
      show_alert: true,
    }).catch(() => {});
    return { handled: true, authorized: true, action: 'booking_not_found', chatId: String(chatId) };
  }

  if (existing.status === 'CONFIRMED') {
    await callTelegramBotMethod('answerCallbackQuery', {
      callback_query_id: callback.id,
      text: `✅ الحجز ${existing.bookingCode} مؤكد بالفعل.`,
      show_alert: true,
    }).catch(() => {});
    await clearBookingActionMarkup(callback);
    return {
      handled: true,
      authorized: true,
      action: 'already_confirmed',
      bookingCode: existing.bookingCode,
      chatId: String(chatId),
    };
  }

  if (['REJECTED', 'CANCELLED', 'EXPIRED', 'NO_SHOW', 'COMPLETED'].includes(existing.status)) {
    await callTelegramBotMethod('answerCallbackQuery', {
      callback_query_id: callback.id,
      text: `هذا الحجز بحالة (${existing.status}) ولا يمكن تعديله.`,
      show_alert: true,
    }).catch(() => {});
    await clearBookingActionMarkup(callback);
    return {
      handled: true,
      authorized: true,
      action: 'already_terminal',
      bookingCode: existing.bookingCode,
      chatId: String(chatId),
    };
  }

  try {
    const targetStatus = isConfirm ? 'CONFIRMED' : 'REJECTED';
    const result = await adminUpdateBookingStatus({
      bookingId,
      status: targetStatus,
      ...(isConfirm
        ? { depositPaid: existing.depositRequired }
        : { cancelReason: `تم رفض التحويل عبر بوت التليجرام بواسطة ${actorLabel}` }),
      paymentMethod: existing.paymentMethod || 'WALLET',
      scope: isSeries && existing.seriesCode ? 'UPCOMING_SERIES' : 'SINGLE',
      notes: `تم ${isConfirm ? 'تأكيد الحجز' : 'رفض التحويل'} عبر بوت التليجرام (${actorLabel})`,
    });

    await callTelegramBotMethod('answerCallbackQuery', {
      callback_query_id: callback.id,
      text: isConfirm
        ? `✅ تم تأكيد الحجز ${existing.bookingCode} بنجاح`
        : `❌ تم رفض التحويل وتحرير الميعاد`,
      show_alert: false,
    }).catch(() => {});

    await clearBookingActionMarkup(callback);

    if (!isConfirm) {
      const pitchName = escapeHtml(existing.pitch?.name || 'الملعب');
      const rejectNotice = [
        '<b>❌ Twins Club - تم رفض التحويل وتحرير الميعاد</b>',
        '',
        `<b>كود الحجز:</b> <code>${escapeHtml(existing.bookingCode)}</code>`,
        `<b>الملعب:</b> ${pitchName}`,
        `<b>الميعاد:</b> ${escapeHtml(existing.date)} | ${escapeHtml(existing.startTimeLabel)} - ${escapeHtml(existing.endTimeLabel)}`,
        `<b>بواسطة:</b> ${escapeHtml(actorLabel)}`,
      ].join('\n');

      await sendTelegramToAdmins(rejectNotice, {
        replyMarkup: buildAdminFilterInlineKeyboard(),
      }).catch(() => {});
    }

    return {
      handled: true,
      authorized: true,
      action: isConfirm ? 'confirm_booking' : 'reject_booking',
      bookingCode: existing.bookingCode,
      updatedCount: result.updatedCount || 1,
      chatId: String(chatId),
    };
  } catch (err) {
    await callTelegramBotMethod('answerCallbackQuery', {
      callback_query_id: callback.id,
      text: String(err?.message || 'تعذر تنفيذ الإجراء').slice(0, 180),
      show_alert: true,
    }).catch(() => {});

    return {
      handled: true,
      authorized: true,
      action: 'booking_action_error',
      error: err?.message,
      chatId: String(chatId),
    };
  }
}

/**
 * Processes a single Telegram update (command message or inline callback button).
 * Strictly enforces admin chat authorization before querying or returning bookings.
 */
export async function handleTelegramUpdate(update) {
  if (!update || typeof update !== 'object') {
    return { handled: false, reason: 'empty_update' };
  }

  const callback = update.callback_query || null;
  const message = update.message || null;

  const chatId = callback
    ? callback.message?.chat?.id ?? callback.from?.id
    : message?.chat?.id ?? message?.from?.id;

  if (chatId === undefined || chatId === null) {
    return { handled: false, reason: 'missing_chat_id' };
  }

  const authorized = await isAuthorizedTelegramAdmin(chatId);
  if (!authorized) {
    if (callback?.id) {
      await callTelegramBotMethod('answerCallbackQuery', {
        callback_query_id: callback.id,
        text: 'غير مصرح لك بعرض حجوزات النادي.',
        show_alert: true,
      }).catch(() => {});
    } else if (message?.text) {
      const safeChatId = escapeHtml(String(chatId));
      await callTelegramBotMethod('sendMessage', {
        chat_id: chatId,
        parse_mode: 'HTML',
        text: [
          '⛔ عذراً، حسابك غير مفعّل بعد على بوت إدارة <b>Twins Club</b>.',
          '',
          '📌 إذا كنت صاحب الملعب أو ضمن فريق الإدارة، انسخ معرّف التليجرام الخاص بك وأرسله للمسؤول لإضافتك من لوحة السوبر أدمن:',
          `<code>${safeChatId}</code>`,
        ].join('\n'),
      }).catch(() => {});
    }
    return { handled: false, authorized: false, action: 'unauthorized', chatId: String(chatId) };
  }

  if (callback) {
    try {
      const psHandled = await handlePSTelegramCallback({
        callback,
        chatId,
        actorLabel: getCallbackActorLabel(callback),
      });
      if (psHandled) {
        return psHandled;
      }
    } catch (err) {
      console.error('[PlayStation] Telegram callback error:', err?.message);
    }

    const bookingDecision = parseBookingActionCallback(callback.data);
    if (bookingDecision) {
      return handleBookingDecisionCallback({
        callback,
        chatId,
        parsedAction: bookingDecision,
      });
    }
  }

  if (callback?.id) {
    await callTelegramBotMethod('answerCallbackQuery', {
      callback_query_id: callback.id,
    }).catch(() => {});
  }

  const input = callback ? callback.data : message?.text;

  // Isolated PlayStation bot filters & commands (checked before Pitch keyword fallback)
  try {
    const psFilterResult = await handlePSTelegramFilterUpdate({ input, chatId });
    if (psFilterResult) {
      return psFilterResult;
    }
  } catch (err) {
    console.error('[PlayStation] Telegram filter error:', err?.message);
  }

  const action = resolveTelegramFilterAction(input);

  if (!action) {
    return { handled: false, authorized: true, action: null, chatId: String(chatId) };
  }

  if (action === 'menu') {
    const html = [
      '<b>🏟️🎮 القائمة الرئيسية — بوت Twins Club</b>',
      '',
      'اختر القسم المطلوب من الأزرار بالأسفل لعرض أزراره بشكل منفصل:',
      '• <b>🏟️ قسم الملاعب</b> (/pitches)',
      '• <b>🎮 قسم البلايستيشن</b> (/ps)',
    ].join('\n');

    await callTelegramBotMethod('sendMessage', {
      chat_id: chatId,
      text: html,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: buildAdminReplyKeyboard(),
    });

    return { handled: true, authorized: true, action: 'menu', chatId: String(chatId) };
  }

  if (action === 'pitches_menu') {
    const html = [
      '<b>🏟️ قسم الملاعب — Twins Club</b>',
      '',
      'اختر من أزرار الملاعب بالأسفل:',
      '• /review — ⏳ مواعيد الملاعب المحتاجة مراجعة',
      '• /confirmed — ✅ حجوزات الملاعب المؤكدة القادمة',
      '• /today — 📅 جدول الملاعب اليوم',
    ].join('\n');

    await callTelegramBotMethod('sendMessage', {
      chat_id: chatId,
      text: html,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: buildPitchesReplyKeyboard(),
    });

    return { handled: true, authorized: true, action: 'pitches_menu', chatId: String(chatId) };
  }

  const rendered = await queryAndRenderFilterView(action);
  if (!rendered) {
    return { handled: false, authorized: true, action, chatId: String(chatId) };
  }

  await callTelegramBotMethod('sendMessage', {
    chat_id: chatId,
    text: rendered.html,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: rendered.replyMarkup || buildAdminFilterInlineKeyboard(),
  });

  return {
    handled: true,
    authorized: true,
    action,
    count: rendered.count,
    chatId: String(chatId),
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function registerBotCommands() {
  try {
    await callTelegramBotMethod('setMyCommands', {
      commands: [
        { command: 'menu', description: '🏠 القائمة الرئيسية (اختيار الملاعب أو البلايستيشن)' },
        { command: 'pitches', description: '🏟️ فتح أزرار قسم الملاعب' },
        { command: 'ps', description: '🎮 فتح أزرار قسم البلايستيشن' },
        { command: 'review', description: '🏟️ مواعيد الملاعب المحتاجة مراجعة' },
        { command: 'confirmed', description: '🏟️ حجوزات الملاعب المؤكدة القادمة' },
        { command: 'today', description: '🏟️ جدول حجوزات الملاعب اليوم' },
        { command: 'ps_review', description: '🎮 حجوزات البلايستيشن المحتاجة مراجعة' },
        { command: 'ps_confirmed', description: '🎮 حجوزات البلايستيشن المؤكدة القادمة' },
        { command: 'ps_today', description: '🎮 جدول حجوزات البلايستيشن اليوم' },
      ],
    });
  } catch (err) {
    console.error('Telegram setMyCommands warning:', err?.message || err);
  }
}

async function runTelegramPollingLoop() {
  try {
    const info = await callTelegramBotMethod('getWebhookInfo', {}, 8000);
    if (info?.result?.url) {
      console.log(
        `Telegram polling skipped: active webhook is configured (${info.result.url}).`
      );
      pollingActive = false;
      return;
    }
  } catch {
    // Non-fatal; proceed to polling if getWebhookInfo fails transiently
  }

  while (!pollingStopRequested) {
    try {
      const response = await callTelegramBotMethod(
        'getUpdates',
        {
          offset: nextUpdateOffset,
          timeout: 15,
          allowed_updates: ['message', 'callback_query'],
        },
        35000
      );

      if (pollingStopRequested) break;

      const updates = Array.isArray(response?.result) ? response.result : [];
      for (const update of updates) {
        if (typeof update?.update_id === 'number') {
          nextUpdateOffset = Math.max(nextUpdateOffset, update.update_id + 1);
        }
        await handleTelegramUpdate(update).catch((err) => {
          console.error('Telegram update handler error:', err?.message || err);
        });
      }
    } catch (err) {
      if (pollingStopRequested) break;
      const msg = String(err?.message || 'Polling failed');
      const lower = msg.toLowerCase();
      if (lower.includes('while webhook is active')) {
        console.log('Telegram polling stopped: an active webhook is handling bot updates.');
        break;
      }
      const isTransientTimeout = lower.includes('timed out');
      if (!isTransientTimeout) {
        console.error('Telegram polling error:', msg);
      }
      await sleep(lower.includes('conflict') ? 10000 : isTransientTimeout ? 1000 : 4000);
    }
  }

  pollingActive = false;
}

export function startTelegramBotPolling() {
  if (config.isTest || pollingActive) return;

  pollingStopRequested = false;
  pollingActive = true;

  registerBotCommands().catch(() => {});
  runTelegramPollingLoop().catch((err) => {
    pollingActive = false;
    console.error('Telegram polling loop crashed:', err?.message || err);
  });
}

export function stopTelegramBotPolling() {
  pollingStopRequested = true;
}
