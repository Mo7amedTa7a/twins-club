import {
  buildAdminFilterInlineKeyboard,
  callTelegramBotMethod,
  escapeHtml,
  getClubTodayDateString,
  hostConfig,
  sendTelegramToAdmins,
} from '../adapter.js';
import { PS_CONFIG } from '../config.js';
import { PSBooking } from '../models/PSBooking.js';

const TELEGRAM_TEXT_LIMIT = 3800;

function playModeLabelAr(playMode) {
  return playMode === 'MULTI' ? 'مالتي (جماعي / 4 دراعات)' : 'سنجل (فردي / 2 دراع)';
}

function playModeShortAr(playMode) {
  return playMode === 'MULTI' ? 'مالتي' : 'سنجل';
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
      `\n⚠️ تم عرض ${included} من أصل ${entryBlocks.length} حجز (افتح لوحة إدارة البلايستيشن لعرض الباقي).`
    );
  }

  if (footerLines.length > 0) {
    result.push(footerLines.join('\n'));
  }

  return result.join('\n\n');
}

export function buildPSFilterInlineKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '🎮⏳ مراجعة البلايستيشن', callback_data: 'ps_filter:review' },
        { text: '🎮✅ مؤكدة البلايستيشن', callback_data: 'ps_filter:confirmed' },
      ],
      [{ text: '🎮📅 جدول البلايستيشن اليوم', callback_data: 'ps_filter:today' }],
      [{ text: '🏟️ الانتقال لقسم الملاعب', callback_data: 'menu:pitches' }],
    ],
  };
}

export function buildPSReplyKeyboard() {
  return {
    keyboard: [
      [{ text: '🎮⏳ مراجعة البلايستيشن' }, { text: '🎮✅ مؤكدة البلايستيشن' }],
      [{ text: '🎮📅 جدول البلايستيشن اليوم' }],
      [{ text: '🏟️ التبديل للملاعب' }, { text: '🏠 القائمة الرئيسية' }],
    ],
    resize_keyboard: true,
    is_persistent: true,
  };
}

export function buildPSCashReviewInlineKeyboard({ targetId, isSeries = false } = {}) {
  const filterRows = buildPSFilterInlineKeyboard().inline_keyboard;
  const idStr = targetId ? String(targetId).trim() : '';
  if (!idStr) {
    return { inline_keyboard: filterRows };
  }

  const okPrefix = isSeries ? 'ps_ok_s:' : 'ps_ok:';
  const noPrefix = isSeries ? 'ps_no_s:' : 'ps_no:';

  return {
    inline_keyboard: [
      [
        {
          text: isSeries ? '✅ تأكيد كل سلسلة البلايستيشن' : '✅ تأكيد حجز البلايستيشن',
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

export function formatPSTelegramReviewListHtml(bookings) {
  const list = Array.isArray(bookings) ? bookings : [];
  if (list.length === 0) {
    return [
      '<b>🎮⏳ حجوزات البلايستيشن المحتاجة مراجعة</b>',
      '',
      '✅ لا توجد أي حجوزات بلايستيشن بانتظار المراجعة حالياً.',
    ].join('\n');
  }

  const headerLines = [
    `<b>🎮⏳ حجوزات البلايستيشن المحتاجة مراجعة (${list.length})</b>`,
    '<i>الحجوزات التالية محجوزة وتنتظر تأكيد التحويل أو المراجعة:</i>',
  ];

  const blocks = list.map((b, idx) => {
    const statusLabel =
      b.status === 'PENDING_ADMIN_REVIEW' ? '📥 إيصال مرفق - بانتظار التأكيد' : '⏳ معلق للدفع';
    const consoleName = escapeHtml(b.console?.name || 'جهاز بلايستيشن');
    const code = escapeHtml(b.bookingCode);
    const seriesTag = b.seriesCode ? ` • سلسلة <code>${escapeHtml(b.seriesCode)}</code>` : '';
    const dateStr = escapeHtml(b.date);
    const timeRange = `${escapeHtml(b.startTimeLabel)} - ${escapeHtml(b.endTimeLabel)}`;
    const customer = escapeHtml(b.customerName || '—');
    const phone = escapeHtml(b.customerPhone || '—');
    const currency = escapeHtml(b.currency || PS_CONFIG.defaultCurrency);
    const deposit = Number(b.depositRequired || 0);

    const lines = [
      `<b>${idx + 1}. <code>${code}</code>${seriesTag}</b>`,
      `• الحالة: ${statusLabel}`,
      `• الجهاز: ${consoleName} (${playModeShortAr(b.playMode)})`,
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

export function formatPSTelegramConfirmedListHtml(bookings, todayStr) {
  const list = Array.isArray(bookings) ? bookings : [];
  if (list.length === 0) {
    return [
      '<b>🎮✅ حجوزات البلايستيشن المؤكدة القادمة</b>',
      '',
      `لا توجد حجوزات بلايستيشن مؤكدة بدءاً من ${escapeHtml(todayStr || 'اليوم')}.`,
    ].join('\n');
  }

  const headerLines = [
    `<b>🎮✅ حجوزات البلايستيشن المؤكدة القادمة (${list.length})</b>`,
    `<i>بداية من تاريخ ${escapeHtml(todayStr || '')}:</i>`,
  ];

  const blocks = list.map((b, idx) => {
    const consoleName = escapeHtml(b.console?.name || 'جهاز بلايستيشن');
    const code = escapeHtml(b.bookingCode);
    const seriesTag = b.seriesCode ? ` • سلسلة <code>${escapeHtml(b.seriesCode)}</code>` : '';
    const dateStr = escapeHtml(b.date);
    const timeRange = `${escapeHtml(b.startTimeLabel)} - ${escapeHtml(b.endTimeLabel)}`;
    const customer = escapeHtml(b.customerName || '—');
    const phone = escapeHtml(b.customerPhone || '—');
    const currency = escapeHtml(b.currency || PS_CONFIG.defaultCurrency);
    const remaining = Number(b.remainingOnSite || 0);
    const paid = Number(b.depositPaid || 0) + Number(b.remainingPaid || 0);

    return [
      `<b>${idx + 1}. <code>${code}</code>${seriesTag}</b>`,
      `• الجهاز: ${consoleName} (${playModeShortAr(b.playMode)})`,
      `• الميعاد: ${dateStr} | ${timeRange} (${Number(b.durationHours || 1)} س)`,
      `• العميل: ${customer} — <code>${phone}</code>`,
      `• مدفوع: ${paid} ${currency} | متبقي بالصالة: <b>${remaining} ${currency}</b>`,
    ].join('\n');
  });

  return appendLinesWithinTelegramLimit(headerLines, blocks);
}

export function formatPSTelegramTodayListHtml(bookings, todayStr) {
  const list = Array.isArray(bookings) ? bookings : [];
  const confirmedCount = list.filter((b) => b.status === 'CONFIRMED').length;
  const reviewCount = list.filter((b) => b.status !== 'CONFIRMED').length;

  if (list.length === 0) {
    return [
      `<b>🎮📅 جدول البلايستيشن اليوم (${escapeHtml(todayStr)})</b>`,
      '',
      'لا توجد حجوزات بلايستيشن مؤكدة أو منتظرة للمراجعة اليوم.',
    ].join('\n');
  }

  const headerLines = [
    `<b>🎮📅 جدول البلايستيشن اليوم (${escapeHtml(todayStr)})</b>`,
    `• مؤكدة: <b>${confirmedCount}</b> | تحتاج مراجعة: <b>${reviewCount}</b>`,
  ];

  const blocks = list.map((b, idx) => {
    const badge = b.status === 'CONFIRMED' ? '✅ مؤكد' : '⏳ مراجعة';
    const consoleName = escapeHtml(b.console?.name || 'جهاز بلايستيشن');
    const code = escapeHtml(b.bookingCode);
    const timeRange = `${escapeHtml(b.startTimeLabel)} - ${escapeHtml(b.endTimeLabel)}`;
    const customer = escapeHtml(b.customerName || '—');
    const phone = escapeHtml(b.customerPhone || '—');

    return `${idx + 1}. <b>${badge}</b> | ${consoleName} (${playModeShortAr(b.playMode)})\n• <code>${code}</code> | ${timeRange}\n• ${customer} (<code>${phone}</code>)`;
  });

  return appendLinesWithinTelegramLimit(headerLines, blocks);
}

export function resolvePSTelegramFilterAction(textOrData) {
  const raw = String(textOrData || '').trim();
  const normalized = raw.toLowerCase();
  const mentionsPS =
    raw.includes('بلايستيشن') || raw.includes('بلاستيشن') || raw.includes('🎮');

  if (
    raw === 'menu:ps' ||
    normalized === '/ps' ||
    normalized.startsWith('/ps@') ||
    (mentionsPS && (raw.includes('قسم') || raw.includes('التبديل') || raw.includes('الانتقال')))
  ) {
    return 'ps_menu';
  }

  if (
    raw === 'ps_filter:review' ||
    normalized === '/ps_review' ||
    normalized.startsWith('/ps_review@') ||
    (mentionsPS && raw.includes('مراجعة'))
  ) {
    return 'ps_review';
  }

  if (
    raw === 'ps_filter:confirmed' ||
    normalized === '/ps_confirmed' ||
    normalized.startsWith('/ps_confirmed@') ||
    (mentionsPS && raw.includes('مؤكدة'))
  ) {
    return 'ps_confirmed';
  }

  if (
    raw === 'ps_filter:today' ||
    normalized === '/ps_today' ||
    normalized.startsWith('/ps_today@') ||
    (mentionsPS && (raw.includes('اليوم') || raw.includes('جدول')))
  ) {
    return 'ps_today';
  }

  return null;
}

export async function tryHandlePSTelegramFilterUpdate({
  input,
  chatId,
  releaseExpiredPSLocks,
}) {
  const action = resolvePSTelegramFilterAction(input);
  if (!action) return null;

  if (action === 'ps_menu') {
    const html = [
      `<b>🎮 قسم البلايستيشن — ${escapeHtml(PS_CONFIG.brandName)}</b>`,
      '',
      'اختر من أزرار البلايستيشن بالأسفل:',
      '• /ps_review — ⏳ حجوزات البلايستيشن المحتاجة مراجعة',
      '• /ps_confirmed — ✅ حجوزات البلايستيشن المؤكدة القادمة',
      '• /ps_today — 📅 جدول البلايستيشن اليوم',
    ].join('\n');

    await callTelegramBotMethod('sendMessage', {
      chat_id: chatId,
      text: html,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: buildPSReplyKeyboard(),
    });

    return {
      handled: true,
      authorized: true,
      action: 'ps_menu',
      chatId: String(chatId),
    };
  }

  const todayStr = getClubTodayDateString(hostConfig.booking.timezone);
  let html = '';
  let count = 0;
  let replyMarkup = buildPSFilterInlineKeyboard();

  if (action === 'ps_review') {
    if (typeof releaseExpiredPSLocks === 'function') {
      await releaseExpiredPSLocks();
    }
    const bookings = await PSBooking.find({
      status: { $in: ['PENDING_ADMIN_REVIEW', 'PENDING_PAYMENT'] },
    })
      .populate('console', 'name consoleNumber type')
      .sort({ startTime: 1 })
      .limit(20)
      .lean();

    const actionRows = bookings.slice(0, 5).map((b) => {
      const idStr = String(b._id);
      const shortCode = String(b.bookingCode || '').slice(-11);
      return [
        { text: `✅ تأكيد ${shortCode}`, callback_data: `ps_ok:${idStr}` },
        { text: `❌ رفض ${shortCode}`, callback_data: `ps_no:${idStr}` },
      ];
    });

    html = formatPSTelegramReviewListHtml(bookings);
    count = bookings.length;
    replyMarkup = {
      inline_keyboard: [
        ...actionRows,
        ...buildPSFilterInlineKeyboard().inline_keyboard,
      ],
    };
  } else if (action === 'ps_confirmed') {
    const bookings = await PSBooking.find({
      status: 'CONFIRMED',
      date: { $gte: todayStr },
    })
      .populate('console', 'name consoleNumber type')
      .sort({ date: 1, startTime: 1 })
      .limit(25)
      .lean();

    html = formatPSTelegramConfirmedListHtml(bookings, todayStr);
    count = bookings.length;
  } else if (action === 'ps_today') {
    if (typeof releaseExpiredPSLocks === 'function') {
      await releaseExpiredPSLocks();
    }
    const bookings = await PSBooking.find({
      date: todayStr,
      status: { $in: ['CONFIRMED', 'PENDING_ADMIN_REVIEW', 'PENDING_PAYMENT'] },
    })
      .populate('console', 'name consoleNumber type')
      .sort({ startTime: 1 })
      .limit(30)
      .lean();

    html = formatPSTelegramTodayListHtml(bookings, todayStr);
    count = bookings.length;
  }

  await callTelegramBotMethod('sendMessage', {
    chat_id: chatId,
    text: html,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: replyMarkup,
  });

  return {
    handled: true,
    authorized: true,
    action,
    count,
    chatId: String(chatId),
  };
}

export function formatPSBookingConfirmedHtml(booking) {
  const consoleName = escapeHtml(booking.console?.name || 'جهاز بلايستيشن');
  const code = escapeHtml(booking.bookingCode);
  const currency = escapeHtml(booking.currency || PS_CONFIG.defaultCurrency);
  const lines = [
    `<b>🎮 ${escapeHtml(PS_CONFIG.brandName)} - تم تأكيد حجز بلايستيشن</b>`,
    '',
    `<b>كود الحجز:</b> <code>${code}</code>`,
    `<b>الجهاز:</b> ${consoleName}`,
    `<b>نظام اللعب:</b> ${playModeLabelAr(booking.playMode)}`,
    `<b>التاريخ:</b> ${escapeHtml(booking.date)}`,
    `<b>الميعاد:</b> ${escapeHtml(booking.startTimeLabel)} - ${escapeHtml(booking.endTimeLabel)} (${Number(booking.durationHours)} ساعة)`,
    '',
    `<b>العميل:</b> ${escapeHtml(booking.customerName)}`,
    `<b>الهاتف:</b> <code>${escapeHtml(booking.customerPhone)}</code>`,
    '',
    `<b>الإجمالي:</b> ${Number(booking.totalAmount)} ${currency}`,
    `<b>العربون المدفوع:</b> ${Number(booking.depositPaid)} ${currency}`,
    `<b>المتبقي عند الوصول:</b> <b>${Number(booking.remainingOnSite)} ${currency}</b>`,
    `<b>المصدر:</b> ${escapeHtml(booking.source)}`,
  ];
  if (booking.notes) {
    lines.push(`<b>ملاحظات:</b> ${escapeHtml(booking.notes)}`);
  }
  return lines.join('\n');
}

export function formatPSCashProofReviewHtml(booking) {
  const consoleName = escapeHtml(booking.console?.name || 'جهاز بلايستيشن');
  const code = escapeHtml(booking.bookingCode);
  const currency = escapeHtml(booking.currency || PS_CONFIG.defaultCurrency);
  const lines = [
    `<b>🎮🔔 ${escapeHtml(PS_CONFIG.brandName)} - طلب تأكيد تحويل بلايستيشن (إيصال مرفق)</b>`,
    '',
    `<b>كود الحجز:</b> <code>${code}</code>`,
    `<b>الجهاز:</b> ${consoleName}`,
    `<b>نظام اللعب:</b> ${playModeLabelAr(booking.playMode)}`,
    `<b>التاريخ:</b> ${escapeHtml(booking.date)}`,
    `<b>الميعاد:</b> ${escapeHtml(booking.startTimeLabel)} - ${escapeHtml(booking.endTimeLabel)} (${Number(booking.durationHours)} ساعة)`,
    '',
    `<b>العميل:</b> ${escapeHtml(booking.customerName)}`,
    `<b>الهاتف:</b> <code>${escapeHtml(booking.customerPhone)}</code>`,
    `<b>رقم الكاش المحوّل إليه:</b> <code>${escapeHtml(booking.paymentProof?.cashNumberUsed || '—')}</code>`,
  ];

  if (booking.paymentProof?.senderPhone) {
    lines.push(`<b>الرقم المحوّل منه:</b> <code>${escapeHtml(booking.paymentProof.senderPhone)}</code>`);
  }
  if (booking.paymentProof?.transferReference) {
    lines.push(`<b>مرجع التحويل:</b> <code>${escapeHtml(booking.paymentProof.transferReference)}</code>`);
  }

  lines.push(
    '',
    `<b>الإجمالي:</b> ${Number(booking.totalAmount)} ${currency}`,
    `<b>المطلوب تأكيد وصوله:</b> <b>${Number(booking.depositRequired)} ${currency}</b>`,
    `<b>المتبقي في المكان:</b> ${Number(booking.remainingOnSite)} ${currency}`,
    '',
    '<b>⚠️ يرجى مراجعة التحويل وفحص صورة الإيصال ثم التأكيد أو الرفض.</b>'
  );

  if (booking.notes) {
    lines.push(`<b>ملاحظات:</b> ${escapeHtml(booking.notes)}`);
  }

  return lines.join('\n');
}

export function formatPSSeriesCashProofReviewHtml(bookings) {
  if (!Array.isArray(bookings) || bookings.length === 0) return '';
  const first = bookings[0];
  const consoleName = escapeHtml(first.console?.name || 'جهاز بلايستيشن');
  const currency = escapeHtml(first.currency || PS_CONFIG.defaultCurrency);
  const totalRequired = bookings.reduce((s, b) => s + Number(b.depositRequired || 0), 0);

  const lines = [
    `<b>🎮🔔 ${escapeHtml(PS_CONFIG.brandName)} - طلب تأكيد سلسلة تثبيت بلايستيشن (${bookings.length} أسابيع)</b>`,
    '',
    `<b>كود السلسلة:</b> <code>${escapeHtml(first.seriesCode || '')}</code>`,
    `<b>الجهاز:</b> ${consoleName}`,
    `<b>نظام اللعب:</b> ${playModeLabelAr(first.playMode)}`,
    `<b>الميعاد:</b> ${escapeHtml(first.startTimeLabel)} - ${escapeHtml(first.endTimeLabel)} (${Number(first.durationHours)} ساعة)`,
    '',
    `<b>العميل:</b> ${escapeHtml(first.customerName)}`,
    `<b>الهاتف:</b> <code>${escapeHtml(first.customerPhone)}</code>`,
    `<b>المطلوب تأكيد وصوله (دفع كامل):</b> <b>${totalRequired} ${currency}</b>`,
    '<b>التواريخ:</b>',
    ...bookings.map(
      (b, i) => `  ${i + 1}. ${escapeHtml(b.date)} — <code>${escapeHtml(b.bookingCode)}</code>`
    ),
  ];

  return lines.join('\n');
}

export function formatPSUpcomingReminderHtml(booking) {
  const consoleName = escapeHtml(booking.console?.name || 'جهاز بلايستيشن');
  const currency = escapeHtml(booking.currency || PS_CONFIG.defaultCurrency);
  return [
    `<b>⏰🎮 تذكير ميعاد بلايستيشن قادم</b>`,
    '',
    `<b>الجهاز:</b> ${consoleName}`,
    `<b>نظام اللعب:</b> ${playModeLabelAr(booking.playMode)}`,
    `<b>الكود:</b> <code>${escapeHtml(booking.bookingCode)}</code>`,
    `<b>الميعاد:</b> ${escapeHtml(booking.date)} | ${escapeHtml(booking.startTimeLabel)} - ${escapeHtml(booking.endTimeLabel)}`,
    `<b>العميل:</b> ${escapeHtml(booking.customerName)} — <code>${escapeHtml(booking.customerPhone)}</code>`,
    `<b>المتبقي للتحصيل عند الوصول:</b> <b>${Number(booking.remainingOnSite)} ${currency}</b>`,
  ].join('\n');
}

export async function sendPSBookingConfirmedAlert(booking) {
  return sendTelegramToAdmins(formatPSBookingConfirmedHtml(booking), {
    replyMarkup: buildPSFilterInlineKeyboard(),
  });
}

export async function sendPSCashProofReviewAlert(booking, options = {}) {
  return sendTelegramToAdmins(formatPSCashProofReviewHtml(booking), {
    imageDataUrl: options.imageDataUrl || booking.paymentProof?.imageDataUrl,
    replyMarkup: buildPSCashReviewInlineKeyboard({
      targetId: booking?._id || booking?.id,
      isSeries: false,
    }),
  });
}

export async function sendPSSeriesCashProofReviewAlert(bookings, options = {}) {
  const html = formatPSSeriesCashProofReviewHtml(bookings);
  if (!html) return { total: 0, sentCount: 0, succeeded: [], failed: [] };
  const first = bookings[0];
  return sendTelegramToAdmins(html, {
    imageDataUrl: options.imageDataUrl || first?.paymentProof?.imageDataUrl,
    replyMarkup: buildPSCashReviewInlineKeyboard({
      targetId: first?._id || first?.id,
      isSeries: true,
    }),
  });
}

export async function sendPSUpcomingReminderAlert(booking) {
  return sendTelegramToAdmins(formatPSUpcomingReminderHtml(booking), {
    replyMarkup: buildPSFilterInlineKeyboard(),
  });
}

export async function sendPSCancellationAlert(bookings) {
  const list = Array.isArray(bookings) ? bookings : [bookings];
  if (list.length === 0) return { total: 0, sentCount: 0 };
  const first = list[0];
  const html = [
    `<b>🎮❌ ${escapeHtml(PS_CONFIG.brandName)} - إلغاء حجز بلايستيشن مؤكد</b>`,
    '',
    `<b>الجهاز:</b> ${escapeHtml(first.console?.name || 'جهاز بلايستيشن')}`,
    `<b>الكود:</b> <code>${escapeHtml(first.seriesCode || first.bookingCode)}</code>`,
    `<b>العميل:</b> ${escapeHtml(first.customerName)} — <code>${escapeHtml(first.customerPhone)}</code>`,
    `<b>عدد المواعيد الملغاة:</b> ${list.length}`,
  ].join('\n');
  return sendTelegramToAdmins(html, { replyMarkup: buildPSFilterInlineKeyboard() });
}

export function parsePSBookingActionCallback(rawData) {
  if (typeof rawData !== 'string') return null;
  const trimmed = rawData.trim();
  const match = /^(ps_ok|ps_no|ps_ok_s|ps_no_s):([a-f0-9]{24})$/i.exec(trimmed);
  if (!match) return null;
  const [, prefix, bookingId] = match;
  return {
    bookingId,
    isConfirm: prefix === 'ps_ok' || prefix === 'ps_ok_s',
    isSeries: prefix === 'ps_ok_s' || prefix === 'ps_no_s',
  };
}

export async function tryHandlePSTelegramCallback({
  callback,
  chatId,
  actorLabel,
  adminUpdatePSBookingStatus,
}) {
  const parsed = parsePSBookingActionCallback(callback?.data);
  if (!parsed) return null;

  const { bookingId, isConfirm, isSeries } = parsed;
  const existing = await PSBooking.findById(bookingId).populate('console', 'name');

  const clearMarkup = async () => {
    const messageId = callback?.message?.message_id;
    const msgChatId = callback?.message?.chat?.id;
    if (!messageId || !msgChatId) return;
    await callTelegramBotMethod('editMessageReplyMarkup', {
      chat_id: msgChatId,
      message_id: messageId,
      reply_markup: buildPSFilterInlineKeyboard(),
    }).catch(() => {});
  };

  if (!existing) {
    await callTelegramBotMethod('answerCallbackQuery', {
      callback_query_id: callback.id,
      text: 'لم يتم العثور على حجز البلايستيشن.',
      show_alert: true,
    }).catch(() => {});
    return { handled: true, authorized: true, action: 'ps_booking_not_found', chatId: String(chatId) };
  }

  if (existing.status === 'CONFIRMED') {
    await callTelegramBotMethod('answerCallbackQuery', {
      callback_query_id: callback.id,
      text: `✅ الحجز ${existing.bookingCode} مؤكد بالفعل.`,
      show_alert: true,
    }).catch(() => {});
    await clearMarkup();
    return { handled: true, authorized: true, action: 'ps_already_confirmed', chatId: String(chatId) };
  }

  if (['REJECTED', 'CANCELLED', 'EXPIRED', 'NO_SHOW', 'COMPLETED'].includes(existing.status)) {
    await callTelegramBotMethod('answerCallbackQuery', {
      callback_query_id: callback.id,
      text: `هذا الحجز بحالة (${existing.status}) ولا يمكن تعديله.`,
      show_alert: true,
    }).catch(() => {});
    await clearMarkup();
    return { handled: true, authorized: true, action: 'ps_already_terminal', chatId: String(chatId) };
  }

  try {
    const targetStatus = isConfirm ? 'CONFIRMED' : 'REJECTED';
    const result = await adminUpdatePSBookingStatus({
      bookingId,
      status: targetStatus,
      ...(isConfirm
        ? { depositPaid: existing.depositRequired }
        : { cancelReason: `تم رفض التحويل عبر بوت التليجرام بواسطة ${actorLabel}` }),
      paymentMethod: existing.paymentMethod || 'WALLET',
      scope: isSeries && existing.seriesCode ? 'UPCOMING_SERIES' : 'SINGLE',
      notes: `تم ${isConfirm ? 'تأكيد حجز البلايستيشن' : 'رفض التحويل'} عبر التليجرام (${actorLabel})`,
    });

    await callTelegramBotMethod('answerCallbackQuery', {
      callback_query_id: callback.id,
      text: isConfirm
        ? `✅ تم تأكيد حجز البلايستيشن ${existing.bookingCode}`
        : '❌ تم رفض التحويل وتحرير الجهاز',
      show_alert: false,
    }).catch(() => {});

    await clearMarkup();

    if (!isConfirm) {
      await sendTelegramToAdmins(
        [
          `<b>🎮❌ ${escapeHtml(PS_CONFIG.brandName)} - تم رفض التحويل وتحرير الجهاز</b>`,
          '',
          `<b>الكود:</b> <code>${escapeHtml(existing.bookingCode)}</code>`,
          `<b>الجهاز:</b> ${escapeHtml(existing.console?.name || 'جهاز بلايستيشن')}`,
          `<b>الميعاد:</b> ${escapeHtml(existing.date)} | ${escapeHtml(existing.startTimeLabel)} - ${escapeHtml(existing.endTimeLabel)}`,
          `<b>بواسطة:</b> ${escapeHtml(actorLabel)}`,
        ].join('\n'),
        { replyMarkup: buildPSFilterInlineKeyboard() }
      ).catch(() => {});
    }

    return {
      handled: true,
      authorized: true,
      action: isConfirm ? 'ps_confirm_booking' : 'ps_reject_booking',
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
      action: 'ps_booking_action_error',
      error: err?.message,
      chatId: String(chatId),
    };
  }
}
