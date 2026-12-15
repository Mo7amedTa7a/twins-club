const ARABIC_DAYS = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

export function roundMoney(val) {
  return Math.round((Number(val || 0) + Number.EPSILON) * 100) / 100;
}

export function formatMoney(amount, currency = 'EGP') {
  const num = Number(amount || 0);
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
  }).format(num);
  const unit = currency === 'EGP' ? 'ج.م' : currency;
  return `${formatted} ${unit}`;
}

export function formatHourAr(timeLabel) {
  if (!timeLabel || typeof timeLabel !== 'string') return '';
  const hour = Number.parseInt(timeLabel.slice(0, 2), 10);
  if (Number.isNaN(hour)) return timeLabel;
  const period = hour >= 12 ? 'م' : 'ص';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${String(h12).padStart(2, '0')}:00 ${period}`;
}

export function formatSlotRangeAr(startLabel, endLabel) {
  return `${formatHourAr(startLabel)} - ${formatHourAr(endLabel)}`;
}

export function getTodayDateStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr, offsetDays) {
  const [y, m, d] = dateStr.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(y, m - 1, d + offsetDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function buildDateStrip(days = 14) {
  const todayStr = getTodayDateStr();
  const list = [];

  for (let i = 0; i < days; i += 1) {
    const dateStr = addDays(todayStr, i);
    const [y, m, d] = dateStr.split('-').map((n) => Number.parseInt(n, 10));
    const dt = new Date(y, m - 1, d);
    list.push({
      dateStr,
      dayName: ARABIC_DAYS[dt.getDay()],
      dayNumber: d,
      monthName: ARABIC_MONTHS[dt.getMonth()],
      relativeLabel: i === 0 ? 'اليوم' : i === 1 ? 'غداً' : null,
    });
  }

  return list;
}

export function formatDateAr(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '';
  const [y, m, d] = dateStr.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(y, m - 1, d);
  return `${ARABIC_DAYS[dt.getDay()]}، ${d} ${ARABIC_MONTHS[dt.getMonth()]} ${y}`;
}

/**
 * Computes client-side preview totals from server-returned slot prices, pitch rules,
 * and public platform fee settings. Final authoritative amounts are computed by the backend.
 */
export function calculateSelectionPricing(
  pitch,
  selectedSlots,
  platformSettings = null,
  { isFreeReward = false, fullPrepayment = false } = {}
) {
  if (!pitch || !Array.isArray(selectedSlots) || selectedSlots.length === 0) {
    return null;
  }

  const ordered = [...selectedSlots].sort((a, b) => a.startHour - b.startHour);

  if (isFreeReward) {
    return {
      currency: pitch.currency || 'EGP',
      durationHours: ordered.length,
      startTime: ordered[0].startTimeLabel,
      startTimeLabel: ordered[0].startTimeLabel,
      endTimeLabel: ordered[ordered.length - 1].endTimeLabel,
      isNextDay: Boolean(ordered[0].isNextDay),
      hasAfterMidnight: ordered.some((s) => s.isNextDay),
      pitchSubtotal: 0,
      platformFee: 0,
      platformFeeMode: platformSettings?.platformFeeMode || 'ADDED_TO_CUSTOMER',
      totalAmount: 0,
      depositRequired: 0,
      remainingOnSite: 0,
      isFreeReward: true,
    };
  }

  const pitchSubtotal = roundMoney(ordered.reduce((sum, s) => sum + Number(s.price || 0), 0));

  const feeType = platformSettings?.platformFeeType || 'FIXED';
  const feeValue = Number(platformSettings?.platformFeeValue ?? 5);
  const feeMode = platformSettings?.platformFeeMode || 'ADDED_TO_CUSTOMER';

  const platformFee =
    feeType === 'PERCENTAGE'
      ? roundMoney((pitchSubtotal * feeValue) / 100)
      : roundMoney(feeValue);

  let pitchDeposit;
  if (fullPrepayment) {
    pitchDeposit = pitchSubtotal;
  } else if (pitch.depositType === 'FIXED') {
    pitchDeposit = roundMoney(Math.min(pitch.depositValue, pitchSubtotal));
  } else {
    pitchDeposit = roundMoney((pitchSubtotal * pitch.depositValue) / 100);
  }

  let totalAmount;
  let depositRequired;
  let remainingOnSite;

  if (feeMode === 'DEDUCTED_FROM_CLUB') {
    totalAmount = pitchSubtotal;
    depositRequired = fullPrepayment ? totalAmount : pitchDeposit;
    remainingOnSite = roundMoney(Math.max(0, totalAmount - depositRequired));
  } else {
    totalAmount = roundMoney(pitchSubtotal + platformFee);
    depositRequired = fullPrepayment
      ? totalAmount
      : roundMoney(Math.min(totalAmount, pitchDeposit + platformFee));
    remainingOnSite = roundMoney(Math.max(0, totalAmount - depositRequired));
  }

  return {
    currency: pitch.currency || 'EGP',
    durationHours: ordered.length,
    startTime: ordered[0].startTimeLabel,
    startTimeLabel: ordered[0].startTimeLabel,
    endTimeLabel: ordered[ordered.length - 1].endTimeLabel,
    isNextDay: Boolean(ordered[0].isNextDay),
    hasAfterMidnight: ordered.some((s) => s.isNextDay),
    pitchSubtotal,
    platformFee,
    platformFeeMode: feeMode,
    totalAmount,
    depositRequired,
    remainingOnSite,
    isFreeReward: false,
  };
}

export const BOOKING_STATUS_AR = {
  DRAFT_LOCKED: 'قيد الدفع (10 دقائق)',
  PENDING_ADMIN_REVIEW: 'قيد مراجعة الإيصال',
  PENDING_PAYMENT: 'بانتظار العربون',
  CONFIRMED: 'مؤكد',
  COMPLETED: 'مكتمل',
  CANCELLED: 'ملغي',
  NO_SHOW: 'لم يحضر',
  EXPIRED: 'منتهي الصلاحية',
  REJECTED: 'مرفوض',
};

export const BOOKING_SOURCE_AR = {
  ONLINE: 'حجز أونلاين',
  ADMIN_WALK_IN: 'حضور مباشر',
  PHONE: 'حجز هاتفي',
};

export const PAYMENT_METHOD_AR = {
  ONLINE_GATEWAY: 'بوابة الدفع الإلكتروني',
  INSTAPAY: 'إنستا باي (InstaPay)',
  WALLET: 'محفظة إلكترونية',
  CARD: 'بطاقة بنكية',
  CASH: 'كاش في النادي',
  BANK_TRANSFER: 'تحويل بنكي',
  OTHER: 'أخرى',
};

export const EXPENSE_CATEGORY_AR = {
  MAINTENANCE: 'صيانة الملعب',
  UTILITIES: 'كهرباء ومياه',
  STAFF: 'رواتب وموظفين',
  EQUIPMENT: 'كرات ومعدات',
  MARKETING: 'تسويق وإعلانات',
  RENT: 'إيجار',
  OTHER: 'مصروفات أخرى',
};

export const TRANSACTION_TYPE_AR = {
  DEPOSIT_ONLINE: 'عربون أونلاين',
  DEPOSIT_MANUAL: 'عربون مباشر',
  REMAINING_COLLECTED: 'تحصيل المتبقي',
  REFUND: 'مرتجع',
  ADJUSTMENT: 'تسوية',
};

export function translateBookingStatus(status) {
  return BOOKING_STATUS_AR[status] || status;
}

export function translateBookingSource(source) {
  return BOOKING_SOURCE_AR[source] || source;
}

export function translatePaymentMethod(method) {
  return PAYMENT_METHOD_AR[method] || method;
}

export function translateExpenseCategory(cat) {
  return EXPENSE_CATEGORY_AR[cat] || cat;
}

export function translateTransactionType(type) {
  return TRANSACTION_TYPE_AR[type] || type;
}
