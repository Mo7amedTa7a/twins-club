import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  AppError,
  LoyaltyReward,
  User,
  addCalendarDays,
  awardModuleBookingLoyaltyPoints,
  clawbackModuleBookingLoyaltyPoints,
  diffCalendarDays,
  generateOperatingDaySlots,
  getClubTodayDateString,
  getPlatformSettings,
  hostConfig,
  resolveSlotWindow,
  roundMoney,
  supportsTransactions,
  uploadReceiptToCloudinary,
} from '../adapter.js';
import { PS_CONFIG } from '../config.js';
import { PSBooking } from '../models/PSBooking.js';
import { PSBookingSlot } from '../models/PSBookingSlot.js';
import { PSConsole } from '../models/PSConsole.js';
import { PSTransaction } from '../models/PSTransaction.js';
import { calculatePSBookingPricing } from './psPricing.js';
import {
  sendPSBookingConfirmedAlert,
  sendPSCancellationAlert,
  sendPSCashProofReviewAlert,
  sendPSSeriesCashProofReviewAlert,
} from './psTelegram.service.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TERMINAL_STATUSES = new Set(['CANCELLED', 'NO_SHOW', 'EXPIRED', 'COMPLETED', 'REJECTED']);
const PENDING_HOLD_STATUSES = ['DRAFT_LOCKED', 'PENDING_PAYMENT'];

let psSweepTimer = null;

function hashDraftToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function tokensMatch(rawToken, storedHash) {
  if (!rawToken || !storedHash) return false;
  const candidate = Buffer.from(hashDraftToken(rawToken), 'hex');
  const stored = Buffer.from(storedHash, 'hex');
  return candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);
}

export function hashPSClientIp(ip) {
  if (!ip || typeof ip !== 'string') return undefined;
  return crypto.createHash('sha256').update(ip.trim()).digest('hex');
}

function generatePSCode(dateStr, prefix = PS_CONFIG.bookingCodePrefix) {
  const compactDate = dateStr.replace(/-/g, '');
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `${prefix}-${compactDate}-${suffix}`;
}

function parseAndValidateReceiptImage(imageDataUrl) {
  if (typeof imageDataUrl !== 'string') {
    throw new AppError('صورة الإيصال يجب أن تكون بصيغة صالحة', 400);
  }
  const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(
    imageDataUrl.trim()
  );
  if (!match) {
    throw new AppError('صورة الإيصال يجب أن تكون بصيغة JPEG أو PNG أو WebP', 400);
  }

  const declaredExt = match[1] === 'jpg' ? 'jpeg' : match[1];
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length < 32 || buf.length > PS_CONFIG.maxReceiptBytes) {
    throw new AppError('حجم صورة الإيصال يجب أن لا يتجاوز 2 ميجابايت', 400);
  }

  let detectedMime = null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    detectedMime = 'image/jpeg';
  } else if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    detectedMime = 'image/png';
  } else if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    detectedMime = 'image/webp';
  }

  if (!detectedMime || !detectedMime.endsWith(declaredExt)) {
    throw new AppError('ملف الصورة تالف أو غير صالح', 400);
  }

  return {
    mimeType: detectedMime,
    imageDataUrl: `data:${detectedMime};base64,${buf.toString('base64')}`,
  };
}

async function runAtomic(work) {
  if (supportsTransactions()) {
    const session = await mongoose.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        result = await work(session);
      });
      return result;
    } finally {
      await session.endSession();
    }
  }
  return work(null);
}

export async function releaseExpiredPSLocks(consoleId = null) {
  const now = new Date();
  const slotFilter = {
    status: { $in: PENDING_HOLD_STATUSES },
    expiresAt: { $lte: now },
  };
  const bookingFilter = {
    status: { $in: PENDING_HOLD_STATUSES },
    lockExpiresAt: { $lte: now },
  };

  if (consoleId) {
    slotFilter.console = consoleId;
    bookingFilter.console = consoleId;
  }

  const [deletedSlots, updatedBookings] = await Promise.all([
    PSBookingSlot.deleteMany(slotFilter),
    PSBooking.updateMany(bookingFilter, {
      $set: { status: 'EXPIRED' },
      $unset: { lockExpiresAt: 1, draftTokenHash: 1 },
    }),
  ]);

  return {
    releasedSlots: deletedSlots.deletedCount || 0,
    expiredBookings: updatedBookings.modifiedCount || 0,
  };
}

export function startPSExpiredLockSweep(intervalMs = 60 * 1000) {
  if (hostConfig.isTest || psSweepTimer) return;
  psSweepTimer = setInterval(() => {
    releaseExpiredPSLocks().catch((err) => {
      console.error('[PlayStation] Expired lock sweep error:', err.message);
    });
  }, intervalMs);
  if (typeof psSweepTimer.unref === 'function') {
    psSweepTimer.unref();
  }
}

export function stopPSExpiredLockSweep() {
  if (psSweepTimer) {
    clearInterval(psSweepTimer);
    psSweepTimer = null;
  }
}

async function inspectPSCandidateOccurrences({
  psConsole,
  startDate,
  startTime,
  durationHours,
  playMode,
  repeatWeeks,
  mode = 'LOCK',
  platformSettings,
  isFreeReward = false,
  now = new Date(),
}) {
  const timeZone = hostConfig.booking.timezone;
  const todayStr = getClubTodayDateString(timeZone, now);
  const maxStartAdvance = hostConfig.booking.maxBookingAdvanceDays;
  const maxRecurringAdvance = Math.max(maxStartAdvance, 45);
  const fullPrepayment = repeatWeeks >= 2 && mode === 'LOCK';

  const occurrences = [];
  for (let w = 0; w < repeatWeeks; w += 1) {
    const occDate = w === 0 ? startDate : addCalendarDays(startDate, w * 7);
    const window = resolveSlotWindow(psConsole, occDate, startTime, durationHours, timeZone);
    const dayDiff = diffCalendarDays(todayStr, occDate);

    let conflictStatus = null;
    if (mode === 'LOCK') {
      if (window.startTime.getTime() <= now.getTime()) {
        conflictStatus = 'PAST';
      } else if (w === 0 && dayDiff > maxStartAdvance) {
        throw new AppError(
          `يمكن الحجز مقدماً حتى ${maxStartAdvance} يوماً فقط`,
          400
        );
      } else if (dayDiff > maxRecurringAdvance) {
        conflictStatus = 'OUT_OF_WINDOW';
      }
    } else if (window.endTime.getTime() <= now.getTime()) {
      conflictStatus = 'PAST';
    }

    if (!conflictStatus) {
      const slotConflicts = await PSBookingSlot.find({
        console: psConsole._id,
        slotStart: { $gte: window.startTime, $lt: window.endTime },
      })
        .select('status expiresAt')
        .lean();

      const activeConflict = slotConflicts.find(
        (s) =>
          s.status === 'CONFIRMED' ||
          s.status === 'PENDING_ADMIN_REVIEW' ||
          ((s.status === 'PENDING_PAYMENT' || s.status === 'DRAFT_LOCKED') &&
            (!s.expiresAt || s.expiresAt.getTime() > now.getTime()))
      );

      if (activeConflict) {
        conflictStatus =
          activeConflict.status === 'CONFIRMED' ? 'BOOKED' : activeConflict.status;
      }
    }

    const pricing = calculatePSBookingPricing(
      psConsole,
      window.slots,
      playMode,
      platformSettings,
      { isFreeReward, fullPrepayment }
    );

    occurrences.push({
      weekIndex: w + 1,
      date: occDate,
      window,
      pricing,
      available: !conflictStatus,
      conflictStatus,
    });
  }

  return { occurrences, fullPrepayment };
}

export async function previewPSRecurringSeries({
  consoleId,
  date,
  startTime,
  durationHours,
  playMode = 'SINGLE',
  weeks = 2,
}) {
  const settings = await getPlatformSettings();
  if (settings.psRecurringEnabled === false) {
    throw new AppError('نظام التثبيت الأسبوعي متوقف حالياً من إدارة النادي', 403);
  }

  const psConsole = await PSConsole.findOne({ _id: consoleId, isActive: true });
  if (!psConsole) {
    throw new AppError('لم يتم العثور على الجهاز المطلوب', 404);
  }

  await releaseExpiredPSLocks(psConsole._id);
  const { occurrences } = await inspectPSCandidateOccurrences({
    psConsole,
    startDate: date,
    startTime,
    durationHours,
    playMode,
    repeatWeeks: weeks,
    mode: 'LOCK',
    platformSettings: settings,
  });

  const allAvailable = occurrences.every((o) => o.available);
  const totalAmount = roundMoney(occurrences.reduce((s, o) => s + o.pricing.totalAmount, 0));
  const depositRequired = roundMoney(occurrences.reduce((s, o) => s + o.pricing.depositRequired, 0));

  return {
    consoleId: psConsole.id,
    consoleName: psConsole.name,
    playMode: playMode === 'MULTI' ? 'MULTI' : 'SINGLE',
    weeks,
    allAvailable,
    currency: psConsole.currency,
    totalAmount,
    depositRequired,
    occurrences: occurrences.map((o) => ({
      weekIndex: o.weekIndex,
      date: o.date,
      startTimeLabel: o.window.startTimeLabel,
      endTimeLabel: o.window.endTimeLabel,
      available: o.available,
      conflictStatus: o.conflictStatus,
      totalAmount: o.pricing.totalAmount,
    })),
  };
}

export async function createPSDraftBooking({
  consoleId,
  date,
  startTime,
  durationHours,
  playMode = 'SINGLE',
  repeatWeeks = 1,
  rewardCode,
  userId,
  clientIp,
}) {
  const psConsole = await PSConsole.findOne({ _id: consoleId, isActive: true });
  if (!psConsole) {
    throw new AppError('الجهاز المطلوب غير متاح حالياً', 404);
  }

  const settings = await getPlatformSettings();
  const weeks = Math.max(1, Number.parseInt(repeatWeeks, 10) || 1);
  if (weeks > 1 && settings.psRecurringEnabled === false) {
    throw new AppError('نظام التثبيت الأسبوعي متوقف حالياً من إدارة النادي', 403);
  }
  if (weeks > PS_CONFIG.maxRecurringWeeks) {
    throw new AppError(`أقصى عدد أسابيع للتثبيت هو ${PS_CONFIG.maxRecurringWeeks} أسابيع`, 400);
  }

  const isFreeReward = Boolean(rewardCode);
  if (isFreeReward && (weeks > 1 || durationHours !== 1)) {
    throw new AppError('قسيمة الحجز المجاني تُستخدم لساعة واحدة وحجز غير متكرر فقط', 400);
  }

  let rewardDoc = null;
  if (isFreeReward) {
    if (!userId) {
      throw new AppError('يجب تسجيل الدخول لاستخدام قسيمة الحجز المجاني', 401);
    }
    rewardDoc = await LoyaltyReward.findOne({
      rewardCode: String(rewardCode).trim().toUpperCase(),
      user: userId,
      status: 'PENDING_CLAIM',
    });
    if (!rewardDoc) {
      throw new AppError('قسيمة الحجز المجاني غير صالحة أو تم استخدامها مسبقاً', 400);
    }
  }

  await releaseExpiredPSLocks(psConsole._id);

  // Anti-hoarding cap per IP / user
  const ipHash = hashPSClientIp(clientIp);
  const now = new Date();
  const activeDraftCount = await PSBooking.countDocuments({
    status: 'DRAFT_LOCKED',
    lockExpiresAt: { $gt: now },
    ...(userId ? { user: userId } : ipHash ? { clientIpHash: ipHash } : { _id: null }),
  });
  if (activeDraftCount >= 4) {
    throw new AppError(
      'لديك حجوزات معلقة بانتظار رفع الإيصال بالفعل. أكمل الدفع أو ألغِ الحجز السابق أولاً.',
      429
    );
  }

  const { occurrences, fullPrepayment } = await inspectPSCandidateOccurrences({
    psConsole,
    startDate: date,
    startTime,
    durationHours,
    playMode,
    repeatWeeks: weeks,
    mode: 'LOCK',
    platformSettings: settings,
    isFreeReward,
    now,
  });

  const firstConflict = occurrences.find((o) => !o.available);
  if (firstConflict) {
    throw new AppError(
      firstConflict.conflictStatus === 'PAST'
        ? 'هذا الميعاد قد انتهى بالفعل، يرجى اختيار ساعة قادمة'
        : `الساعة المختارة غير متاحة يوم ${firstConflict.date} — تم حجزها للتو`,
      409
    );
  }

  const draftToken = crypto.randomBytes(24).toString('hex');
  const draftTokenHash = hashDraftToken(draftToken);
  const lockExpiresAt = new Date(now.getTime() + PS_CONFIG.draftHoldMinutes * 60 * 1000);
  const seriesId = weeks > 1 ? new mongoose.Types.ObjectId() : undefined;
  const seriesCode = weeks > 1 ? generatePSCode(date, PS_CONFIG.seriesCodePrefix) : undefined;

  let userDoc = null;
  if (userId) {
    userDoc = await User.findById(userId).select('name phone').lean();
  }

  // Free reward instant confirmation (0 EGP deposit)
  if (isFreeReward && rewardDoc) {
    const occ = occurrences[0];
    const created = await runAtomic(async (session) => {
      const bookingCode = generatePSCode(occ.date);
      const [booking] = await PSBooking.create(
        [
          {
            bookingCode,
            console: psConsole._id,
            playMode: occ.pricing.playMode,
            user: userId,
            customerName: userDoc?.name || 'عضو النادي',
            customerPhone: userDoc?.phone || '',
            date: occ.date,
            startHour: occ.window.startHour,
            durationHours: occ.window.durationHours,
            startTime: occ.window.startTime,
            endTime: occ.window.endTime,
            startTimeLabel: occ.window.startTimeLabel,
            endTimeLabel: occ.window.endTimeLabel,
            isNextDay: occ.window.isNextDay,
            currency: occ.pricing.currency,
            slotBreakdown: occ.pricing.slotBreakdown,
            consoleSubtotal: 0,
            platformFee: 0,
            clubNetAmount: 0,
            totalAmount: 0,
            depositRequired: 0,
            depositPaid: 0,
            remainingOnSite: 0,
            status: 'CONFIRMED',
            source: 'ONLINE',
            paymentMethod: 'OTHER',
            isFreeRewardBooking: true,
            redeemedReward: rewardDoc._id,
            confirmedAt: now,
          },
        ],
        session ? { session } : {}
      );

      await PSBookingSlot.insertMany(
        occ.window.slots.map((s) => ({
          console: psConsole._id,
          booking: booking._id,
          slotStart: s.startTime,
          slotEnd: s.endTime,
          status: 'CONFIRMED',
        })),
        session ? { session } : {}
      );

      rewardDoc.status = 'CLAIMED';
      rewardDoc.claimedAt = now;
      rewardDoc.claimedBookingCode = booking.bookingCode;
      rewardDoc.claimedBookingModule = 'PLAYSTATION';
      await rewardDoc.save(session ? { session } : {});

      return booking;
    });

    const populated = await PSBooking.findById(created._id).populate(
      'console',
      'name consoleNumber type specs currency'
    );
    sendPSBookingConfirmedAlert(populated).catch(() => {});

    return {
      isFreeReward: true,
      booking: populated,
      bookings: [populated],
      cashWalletNumber: settings.cashWalletNumber || '01067325586',
      serverNow: now.toISOString(),
    };
  }

  let createdBookings;
  try {
    createdBookings = await runAtomic(async (session) => {
      const bookingDocs = [];
      const slotDocs = [];

      for (const occ of occurrences) {
        const bookingCode = generatePSCode(occ.date);
        const [booking] = await PSBooking.create(
          [
            {
              bookingCode,
              console: psConsole._id,
              playMode: occ.pricing.playMode,
              user: userId || undefined,
              customerName: userDoc?.name || undefined,
              customerPhone: userDoc?.phone || undefined,
              date: occ.date,
              startHour: occ.window.startHour,
              durationHours: occ.window.durationHours,
              startTime: occ.window.startTime,
              endTime: occ.window.endTime,
              startTimeLabel: occ.window.startTimeLabel,
              endTimeLabel: occ.window.endTimeLabel,
              isNextDay: occ.window.isNextDay,
              currency: occ.pricing.currency,
              slotBreakdown: occ.pricing.slotBreakdown,
              consoleSubtotal: occ.pricing.consoleSubtotal,
              platformFee: occ.pricing.platformFee,
              platformFeeType: occ.pricing.platformFeeType,
              platformFeeValue: occ.pricing.platformFeeValue,
              platformFeeMode: occ.pricing.platformFeeMode,
              clubNetAmount: occ.pricing.clubNetAmount,
              totalAmount: occ.pricing.totalAmount,
              depositRequired: occ.pricing.depositRequired,
              depositPaid: 0,
              remainingOnSite: occ.pricing.remainingOnSite,
              status: 'DRAFT_LOCKED',
              source: 'ONLINE',
              lockExpiresAt,
              draftTokenHash,
              clientIpHash: ipHash,
              seriesId,
              seriesCode,
              seriesWeekIndex: weeks > 1 ? occ.weekIndex : undefined,
              seriesTotalWeeks: weeks > 1 ? weeks : undefined,
              isRecurring: weeks > 1,
              isFullPrepayment: fullPrepayment,
            },
          ],
          session ? { session } : {}
        );

        bookingDocs.push(booking);
        for (const s of occ.window.slots) {
          slotDocs.push({
            console: psConsole._id,
            booking: booking._id,
            slotStart: s.startTime,
            slotEnd: s.endTime,
            status: 'DRAFT_LOCKED',
            expiresAt: lockExpiresAt,
          });
        }
      }

      await PSBookingSlot.insertMany(slotDocs, session ? { session } : {});
      return bookingDocs;
    });
  } catch (err) {
    if (err.code === 11000) {
      throw new AppError('تم حجز هذه الساعة للتو بواسطة عميل آخر، اختر ساعة أو جهازاً آخر', 409);
    }
    throw err;
  }

  const ids = createdBookings.map((b) => b._id);
  const populatedList = await PSBooking.find({ _id: { $in: ids } })
    .populate('console', 'name consoleNumber type specs currency')
    .sort({ startTime: 1 });

  const primary = populatedList[0];
  const series =
    weeks > 1
      ? {
          seriesCode,
          weeksCount: populatedList.length,
          totalAmount: roundMoney(populatedList.reduce((s, b) => s + b.totalAmount, 0)),
          depositRequired: roundMoney(populatedList.reduce((s, b) => s + b.depositRequired, 0)),
          remainingOnSite: roundMoney(populatedList.reduce((s, b) => s + b.remainingOnSite, 0)),
          lockExpiresAt: lockExpiresAt.toISOString(),
        }
      : null;

  return {
    draftToken,
    lockExpiresAt: lockExpiresAt.toISOString(),
    serverNow: now.toISOString(),
    cashWalletNumber: settings.cashWalletNumber || '01067325586',
    booking: primary,
    bookings: populatedList,
    series,
  };
}

async function resolveDraftBookingsByCode(code, { includeHash = false } = {}) {
  const normalized = String(code || '').trim().toUpperCase();
  const isSeriesPrefix = normalized.startsWith(`${PS_CONFIG.seriesCodePrefix}-`);
  const query = isSeriesPrefix ? { seriesCode: normalized } : { bookingCode: normalized };

  let cursor = PSBooking.find(query)
    .populate('console', 'name consoleNumber type specs currency')
    .sort({ startTime: 1 });

  if (includeHash) {
    cursor = cursor.select('+draftTokenHash');
  }
  const list = await cursor;
  if (list.length === 0) return [];

  if (!isSeriesPrefix && list[0].seriesCode) {
    let seriesCursor = PSBooking.find({ seriesCode: list[0].seriesCode })
      .populate('console', 'name consoleNumber type specs currency')
      .sort({ startTime: 1 });
    if (includeHash) seriesCursor = seriesCursor.select('+draftTokenHash');
    return seriesCursor;
  }
  return list;
}

export async function getPSDraftBooking({ code, draftToken, userId }) {
  await releaseExpiredPSLocks();
  const bookings = await resolveDraftBookingsByCode(code, { includeHash: true });
  if (bookings.length === 0) {
    throw new AppError('لم يتم العثور على هذا الحجز', 404);
  }

  const primary = bookings[0];
  const isOwner = Boolean(userId && primary.user && primary.user.toString() === String(userId));
  const hasValidToken = tokensMatch(draftToken, primary.draftTokenHash);

  if (primary.status === 'DRAFT_LOCKED' && !isOwner && !hasValidToken) {
    throw new AppError('رمز الجلسة غير صالح للوصول لهذا الحجز المعلق', 403);
  }

  if (primary.status === 'EXPIRED') {
    return { expired: true, booking: null, bookings: [] };
  }

  const settings = await getPlatformSettings();
  const cleanBookings = bookings.map((b) => b.toJSON());
  const series =
    cleanBookings.length > 1
      ? {
          seriesCode: cleanBookings[0].seriesCode,
          weeksCount: cleanBookings.length,
          totalAmount: roundMoney(cleanBookings.reduce((s, b) => s + b.totalAmount, 0)),
          depositRequired: roundMoney(cleanBookings.reduce((s, b) => s + b.depositRequired, 0)),
          remainingOnSite: roundMoney(cleanBookings.reduce((s, b) => s + b.remainingOnSite, 0)),
          lockExpiresAt: cleanBookings[0].lockExpiresAt,
        }
      : null;

  return {
    expired: false,
    serverNow: new Date().toISOString(),
    cashWalletNumber: settings.cashWalletNumber || '01067325586',
    booking: cleanBookings[0],
    bookings: cleanBookings,
    series,
  };
}

export async function releasePSDraftBooking({ code, draftToken, userId }) {
  const bookings = await resolveDraftBookingsByCode(code, { includeHash: true });
  if (bookings.length === 0) {
    return { released: false };
  }
  const primary = bookings[0];
  const isOwner = Boolean(userId && primary.user && primary.user.toString() === String(userId));
  if (!isOwner && !tokensMatch(draftToken, primary.draftTokenHash)) {
    throw new AppError('غير مصرح بإلغاء هذا القفل المؤقت', 403);
  }
  if (primary.status !== 'DRAFT_LOCKED') {
    return { released: false, status: primary.status };
  }

  const ids = bookings.map((b) => b._id);
  await Promise.all([
    PSBookingSlot.deleteMany({ booking: { $in: ids } }),
    PSBooking.updateMany(
      { _id: { $in: ids }, status: 'DRAFT_LOCKED' },
      { $set: { status: 'EXPIRED' }, $unset: { lockExpiresAt: 1, draftTokenHash: 1 } }
    ),
  ]);
  return { released: true, count: ids.length };
}

export async function submitPSCashPaymentProof({
  code,
  draftToken,
  userId,
  customerName,
  customerPhone,
  senderPhone,
  transferReference,
  notes,
  imageDataUrl,
  fileName,
}) {
  await releaseExpiredPSLocks();
  const bookings = await resolveDraftBookingsByCode(code, { includeHash: true });
  if (bookings.length === 0) {
    throw new AppError('لم يتم العثور على الحجز', 404);
  }

  const primary = bookings[0];
  const isOwner = Boolean(userId && primary.user && primary.user.toString() === String(userId));
  if (!isOwner && !tokensMatch(draftToken, primary.draftTokenHash)) {
    throw new AppError('انتهت جلسة الحجز أو الرمز غير صالح', 403);
  }

  if (primary.status !== 'DRAFT_LOCKED') {
    if (primary.status === 'EXPIRED') {
      throw new AppError('انتهت مهلة الـ 10 دقائق وتم تحرير الميعاد تلقائياً، يرجى الحجز مرة أخرى', 410);
    }
    throw new AppError('تم رفع إيصال هذا الحجز بالفعل أو تغيرت حالته', 409);
  }

  const parsedImg = parseAndValidateReceiptImage(imageDataUrl);
  const settings = await getPlatformSettings();
  const cashNumberUsed = settings.cashWalletNumber || '01067325586';

  let uploaded = null;
  try {
    uploaded = await uploadReceiptToCloudinary({
      imageDataUrl: parsedImg.imageDataUrl,
      bookingCode: primary.seriesCode || primary.bookingCode,
    });
  } catch (err) {
    console.warn('[PlayStation] Cloudinary upload fallback:', err?.message);
  }

  const now = new Date();
  const proofPayload = {
    imageUrl: uploaded?.imageUrl || undefined,
    cloudinaryPublicId: uploaded?.publicId || undefined,
    imageDataUrl: uploaded?.imageUrl ? undefined : parsedImg.imageDataUrl,
    mimeType: parsedImg.mimeType,
    fileName: fileName ? String(fileName).slice(0, 120) : undefined,
    senderPhone: senderPhone ? String(senderPhone).trim() : undefined,
    transferReference: transferReference ? String(transferReference).trim() : undefined,
    cashNumberUsed,
    submittedAt: now,
  };

  const ids = bookings.map((b) => b._id);
  await runAtomic(async (session) => {
    await PSBooking.updateMany(
      { _id: { $in: ids }, status: 'DRAFT_LOCKED' },
      {
        $set: {
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          notes: notes ? notes.trim() : undefined,
          status: 'PENDING_ADMIN_REVIEW',
          paymentMethod: 'WALLET',
          paymentProof: proofPayload,
        },
        $unset: { lockExpiresAt: 1, draftTokenHash: 1 },
      },
      session ? { session } : {}
    );

    await PSBookingSlot.updateMany(
      { booking: { $in: ids } },
      { $set: { status: 'PENDING_ADMIN_REVIEW' }, $unset: { expiresAt: 1 } },
      session ? { session } : {}
    );
  });

  const updatedList = await PSBooking.find({ _id: { $in: ids } })
    .populate('console', 'name consoleNumber type specs currency')
    .sort({ startTime: 1 });

  if (updatedList.length > 1) {
    sendPSSeriesCashProofReviewAlert(updatedList, {
      imageDataUrl: parsedImg.imageDataUrl,
    }).catch(() => {});
  } else if (updatedList[0]) {
    sendPSCashProofReviewAlert(updatedList[0], {
      imageDataUrl: parsedImg.imageDataUrl,
    }).catch(() => {});
  }

  const series =
    updatedList.length > 1
      ? {
          seriesCode: updatedList[0].seriesCode,
          weeksCount: updatedList.length,
          totalAmount: roundMoney(updatedList.reduce((s, b) => s + b.totalAmount, 0)),
          depositRequired: roundMoney(updatedList.reduce((s, b) => s + b.depositRequired, 0)),
          remainingOnSite: roundMoney(updatedList.reduce((s, b) => s + b.remainingOnSite, 0)),
        }
      : null;

  return {
    booking: updatedList[0],
    bookings: updatedList,
    series,
    cashWalletNumber: cashNumberUsed,
  };
}

export async function lookupPSBookingByCode(code) {
  await releaseExpiredPSLocks();
  const normalized = String(code || '').trim().toUpperCase();
  const isSeries = normalized.startsWith(`${PS_CONFIG.seriesCodePrefix}-`);

  if (isSeries) {
    const bookings = await PSBooking.find({ seriesCode: normalized })
      .populate('console', 'name consoleNumber type specs currency')
      .sort({ startTime: 1 });
    if (bookings.length === 0) {
      throw new AppError('لم يتم العثور على سلسلة حجوزات بهذا الكود', 404);
    }
    return { booking: bookings[0], bookings };
  }

  const booking = await PSBooking.findOne({ bookingCode: normalized }).populate(
    'console',
    'name consoleNumber type specs currency'
  );
  if (!booking) {
    throw new AppError('لم يتم العثور على حجز بلايستيشن بهذا الكود', 404);
  }
  return { booking, bookings: [booking] };
}

export async function getMyPSBookings(userId) {
  await releaseExpiredPSLocks();
  return PSBooking.find({
    user: userId,
    status: { $ne: 'EXPIRED' },
  })
    .populate('console', 'name consoleNumber type specs currency')
    .sort({ createdAt: -1 })
    .limit(50);
}

export async function cancelPSBookingByCode({ code, customerPhone, userId, reason }) {
  const normalized = String(code || '').trim().toUpperCase();
  const isSeries = normalized.startsWith(`${PS_CONFIG.seriesCodePrefix}-`);
  const query = isSeries ? { seriesCode: normalized } : { bookingCode: normalized };
  const bookings = await PSBooking.find(query).populate('console', 'name consoleNumber');

  if (bookings.length === 0) {
    throw new AppError('لم يتم العثور على الحجز المطلوب', 404);
  }

  const first = bookings[0];
  const isOwner = Boolean(userId && first.user && first.user.toString() === String(userId));
  const phoneMatches =
    customerPhone && String(first.customerPhone || '').trim() === String(customerPhone).trim();

  if (!isOwner && !phoneMatches) {
    throw new AppError('رقم الهاتف غير مطابق لبيانات الحجز', 403);
  }

  const now = new Date();
  const cancellable = bookings.filter(
    (b) => !TERMINAL_STATUSES.has(b.status) && new Date(b.startTime).getTime() > now.getTime()
  );

  if (cancellable.length === 0) {
    throw new AppError('لا توجد مواعيد قادمة قابلة للإلغاء في هذا الحجز', 409);
  }

  const ids = cancellable.map((b) => b._id);
  const hadConfirmed = cancellable.some((b) => b.status === 'CONFIRMED');

  await Promise.all([
    PSBookingSlot.deleteMany({ booking: { $in: ids } }),
    PSBooking.updateMany(
      { _id: { $in: ids } },
      {
        $set: {
          status: 'CANCELLED',
          cancelledAt: now,
          cancelReason: reason || 'إلغاء بواسطة العميل',
        },
        $unset: { lockExpiresAt: 1, draftTokenHash: 1 },
      }
    ),
  ]);

  for (const b of cancellable) {
    if (b.loyaltyPointsAwarded) {
      await clawbackModuleBookingLoyaltyPoints(PSBooking, b, userId, 'PlayStation booking').catch(
        () => {}
      );
    }
  }

  if (hadConfirmed) {
    sendPSCancellationAlert(cancellable).catch(() => {});
  }

  return { cancelledCount: cancellable.length };
}

export async function getAdminPSSchedule(dateStr) {
  await releaseExpiredPSLocks();
  const timeZone = hostConfig.booking.timezone;
  const consoles = await PSConsole.find({}).sort({ sortOrder: 1, consoleNumber: 1 });

  const schedule = await Promise.all(
    consoles.map(async (psConsole) => {
      const generated = generateOperatingDaySlots(psConsole, dateStr, timeZone);
      if (generated.length === 0) {
        return { console: psConsole, slots: [] };
      }

      const windowStart = generated[0].startTime;
      const windowEnd = generated[generated.length - 1].endTime;

      const activeSlots = await PSBookingSlot.find({
        console: psConsole._id,
        slotStart: { $gte: windowStart, $lt: windowEnd },
      })
        .populate({
          path: 'booking',
          populate: { path: 'console', select: 'name consoleNumber type' },
        })
        .lean();

      const slotMap = new Map();
      for (const s of activeSlots) {
        slotMap.set(s.slotStart.getTime(), s);
      }

      const nowMs = Date.now();
      const slots = generated.map((slot) => {
        const startMs = slot.startTime.getTime();
        const lock = slotMap.get(startMs);
        let status = 'AVAILABLE';
        let booking = null;

        if (lock && lock.booking) {
          if (lock.status === 'CONFIRMED') {
            status = 'BOOKED';
          } else if (lock.status === 'PENDING_ADMIN_REVIEW') {
            status = 'PENDING_ADMIN_REVIEW';
          } else if (!lock.expiresAt || lock.expiresAt.getTime() > nowMs) {
            status = 'LOCKED';
          }
          booking = {
            ...lock.booking,
            id: lock.booking._id.toString(),
          };
        } else if (startMs <= nowMs) {
          status = 'PAST';
        }

        return {
          startHour: slot.startHour,
          startTime: slot.startTimeLabel,
          endTime: slot.endTimeLabel,
          isNextDay: slot.isNextDay,
          singlePrice: psConsole.singlePricePerHour,
          multiPrice: psConsole.multiPricePerHour,
          status,
          booking,
        };
      });

      return {
        console: psConsole,
        slots,
      };
    })
  );

  return { date: dateStr, schedule };
}

export async function listAdminPSBookings({
  date,
  from,
  to,
  consoleId,
  status,
  search,
  page = 1,
  limit = 50,
}) {
  await releaseExpiredPSLocks();

  const filter = {};
  if (date) {
    filter.date = date;
  } else if (from || to) {
    filter.date = {};
    if (from) filter.date.$gte = from;
    if (to) filter.date.$lte = to;
  }
  if (consoleId) filter.console = consoleId;
  if (status) {
    if (status === 'NEEDS_REVIEW') {
      filter.status = { $in: ['PENDING_ADMIN_REVIEW', 'PENDING_PAYMENT'] };
    } else {
      filter.status = status;
    }
  } else {
    filter.status = { $ne: 'EXPIRED' };
  }

  if (search && String(search).trim()) {
    const escaped = String(search)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(escaped, 'i');
    filter.$or = [
      { bookingCode: rx },
      { seriesCode: rx },
      { customerName: rx },
      { customerPhone: rx },
    ];
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);

  const [bookings, total, pendingCount] = await Promise.all([
    PSBooking.find(filter)
      .populate('console', 'name consoleNumber type specs currency')
      .sort({ date: -1, startHour: -1, createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit),
    PSBooking.countDocuments(filter),
    PSBooking.countDocuments({ status: 'PENDING_ADMIN_REVIEW' }),
  ]);

  return {
    bookings,
    pendingCount,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      pages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

export async function createAdminManualPSBooking({
  consoleId,
  date,
  startTime,
  durationHours,
  playMode = 'SINGLE',
  customerName,
  customerPhone,
  source = 'ADMIN_WALK_IN',
  depositPaid = 0,
  paymentMethod = 'CASH',
  repeatWeeks = 1,
  notes,
  actorId,
}) {
  const psConsole = await PSConsole.findById(consoleId);
  if (!psConsole) {
    throw new AppError('الجهاز غير موجود', 404);
  }

  await releaseExpiredPSLocks(psConsole._id);
  const settings = await getPlatformSettings();
  const weeks = Math.max(1, Math.min(PS_CONFIG.maxRecurringWeeks, Number(repeatWeeks) || 1));

  if (weeks > 1 && settings.psRecurringEnabled === false) {
    throw new AppError('نظام التثبيت الأسبوعي متوقف حالياً، فعّله أولاً لإنشاء حجز متكرر', 403);
  }

  const now = new Date();
  const { occurrences } = await inspectPSCandidateOccurrences({
    psConsole,
    startDate: date,
    startTime,
    durationHours,
    playMode,
    repeatWeeks: weeks,
    mode: 'ADMIN',
    platformSettings: settings,
    now,
  });

  const conflict = occurrences.find((o) => !o.available);
  if (conflict) {
    throw new AppError(`الجهاز محجوز بالفعل في ميعاد ${conflict.date}`, 409);
  }

  const linkedUser = await User.findOne({ phone: customerPhone.trim() }).select('_id').lean();
  const seriesId = weeks > 1 ? new mongoose.Types.ObjectId() : undefined;
  const seriesCode = weeks > 1 ? generatePSCode(date, PS_CONFIG.seriesCodePrefix) : undefined;
  const todayDate = getClubTodayDateString(hostConfig.booking.timezone);

  const created = await runAtomic(async (session) => {
    const docs = [];
    const slotDocs = [];

    for (const occ of occurrences) {
      const perDeposit =
        weeks === 1
          ? roundMoney(Math.min(Math.max(0, Number(depositPaid) || 0), occ.pricing.totalAmount))
          : roundMoney(
              Math.min(
                Math.max(0, Number(depositPaid) / weeks || occ.pricing.depositRequired),
                occ.pricing.totalAmount
              )
            );
      const remaining = roundMoney(Math.max(0, occ.pricing.totalAmount - perDeposit));
      const bookingCode = generatePSCode(occ.date);

      const [doc] = await PSBooking.create(
        [
          {
            bookingCode,
            console: psConsole._id,
            playMode: occ.pricing.playMode,
            user: linkedUser?._id || undefined,
            createdBy: actorId,
            customerName: customerName.trim(),
            customerPhone: customerPhone.trim(),
            date: occ.date,
            startHour: occ.window.startHour,
            durationHours: occ.window.durationHours,
            startTime: occ.window.startTime,
            endTime: occ.window.endTime,
            startTimeLabel: occ.window.startTimeLabel,
            endTimeLabel: occ.window.endTimeLabel,
            isNextDay: occ.window.isNextDay,
            currency: occ.pricing.currency,
            slotBreakdown: occ.pricing.slotBreakdown,
            consoleSubtotal: occ.pricing.consoleSubtotal,
            platformFee: occ.pricing.platformFee,
            platformFeeType: occ.pricing.platformFeeType,
            platformFeeValue: occ.pricing.platformFeeValue,
            platformFeeMode: occ.pricing.platformFeeMode,
            clubNetAmount: occ.pricing.clubNetAmount,
            totalAmount: occ.pricing.totalAmount,
            depositRequired: occ.pricing.depositRequired,
            depositPaid: perDeposit,
            remainingOnSite: remaining,
            status: 'CONFIRMED',
            source,
            paymentMethod,
            notes: notes ? notes.trim() : undefined,
            confirmedAt: now,
            seriesId,
            seriesCode,
            seriesWeekIndex: weeks > 1 ? occ.weekIndex : undefined,
            seriesTotalWeeks: weeks > 1 ? weeks : undefined,
            isRecurring: weeks > 1,
          },
        ],
        session ? { session } : {}
      );

      docs.push(doc);

      for (const s of occ.window.slots) {
        slotDocs.push({
          console: psConsole._id,
          booking: doc._id,
          slotStart: s.startTime,
          slotEnd: s.endTime,
          status: 'CONFIRMED',
        });
      }

      if (perDeposit > 0) {
        await PSTransaction.create(
          [
            {
              type: 'DEPOSIT_MANUAL',
              direction: 'IN',
              amount: perDeposit,
              currency: doc.currency,
              paymentMethod,
              booking: doc._id,
              console: psConsole._id,
              source: 'ADMIN',
              actor: actorId,
              businessDate: todayDate,
              notes: `عربون حجز يدوي بلايستيشن ${doc.bookingCode}`,
            },
          ],
          session ? { session } : {}
        );
      }
    }

    await PSBookingSlot.insertMany(slotDocs, session ? { session } : {});
    return docs;
  });

  const ids = created.map((b) => b._id);
  const populated = await PSBooking.find({ _id: { $in: ids } })
    .populate('console', 'name consoleNumber type specs currency')
    .sort({ startTime: 1 });

  for (const b of populated) {
    if (b.user) {
      await awardModuleBookingLoyaltyPoints(PSBooking, b, 'PlayStation booking').catch(() => {});
    }
  }

  if (populated[0]) {
    sendPSBookingConfirmedAlert(populated[0]).catch(() => {});
  }

  return { booking: populated[0], bookings: populated };
}

export async function adminUpdatePSBookingStatus({
  bookingId,
  status,
  depositPaid,
  paymentMethod = 'WALLET',
  cancelReason,
  notes,
  scope = 'SINGLE',
  actorId,
}) {
  const target = await PSBooking.findById(bookingId).populate('console', 'name consoleNumber type');
  if (!target) {
    throw new AppError('لم يتم العثور على حجز البلايستيشن', 404);
  }

  let bookingsToUpdate = [target];
  if (scope === 'UPCOMING_SERIES' && target.seriesCode) {
    bookingsToUpdate = await PSBooking.find({
      seriesCode: target.seriesCode,
      startTime: { $gte: target.startTime },
      status: { $nin: ['CANCELLED', 'REJECTED', 'EXPIRED', 'COMPLETED', 'NO_SHOW'] },
    })
      .populate('console', 'name consoleNumber type')
      .sort({ startTime: 1 });
    if (bookingsToUpdate.length === 0) {
      bookingsToUpdate = [target];
    }
  }

  const now = new Date();
  const todayDate = getClubTodayDateString(hostConfig.booking.timezone);

  for (const b of bookingsToUpdate) {
    if (status === 'CONFIRMED') {
      const paidNow =
        depositPaid !== undefined
          ? roundMoney(Math.min(Math.max(0, Number(depositPaid)), b.totalAmount))
          : b.depositPaid > 0
            ? b.depositPaid
            : b.depositRequired;
      const additionalDeposit = roundMoney(Math.max(0, paidNow - (b.depositPaid || 0)));

      b.status = 'CONFIRMED';
      b.depositPaid = paidNow;
      b.remainingOnSite = roundMoney(Math.max(0, b.totalAmount - paidNow - (b.remainingPaid || 0)));
      b.confirmedAt = b.confirmedAt || now;
      b.paymentMethod = paymentMethod || b.paymentMethod || 'WALLET';
      if (notes) b.notes = notes;
      b.lockExpiresAt = undefined;
      await b.save();

      await PSBookingSlot.updateMany(
        { booking: b._id },
        { $set: { status: 'CONFIRMED' }, $unset: { expiresAt: 1 } }
      );

      if (additionalDeposit > 0) {
        await PSTransaction.create({
          type: 'DEPOSIT_MANUAL',
          direction: 'IN',
          amount: additionalDeposit,
          currency: b.currency || PS_CONFIG.defaultCurrency,
          paymentMethod: paymentMethod || 'WALLET',
          booking: b._id,
          console: b.console?._id || b.console,
          source: 'ADMIN',
          actor: actorId,
          businessDate: todayDate,
          notes: `تأكيد عربون حجز بلايستيشن ${b.bookingCode}`,
        });
      }

      await awardModuleBookingLoyaltyPoints(PSBooking, b, 'PlayStation booking').catch(() => {});
    } else if (status === 'COMPLETED') {
      b.status = 'COMPLETED';
      if (notes) b.notes = notes;
      await b.save();
    } else if (['CANCELLED', 'REJECTED', 'NO_SHOW'].includes(status)) {
      const wasConfirmed = b.status === 'CONFIRMED';
      b.status = status;
      b.cancelledAt = now;
      b.cancelReason = cancelReason || notes || undefined;
      b.lockExpiresAt = undefined;
      await b.save();

      await PSBookingSlot.deleteMany({ booking: b._id });

      if (wasConfirmed && b.loyaltyPointsAwarded) {
        await clawbackModuleBookingLoyaltyPoints(
          PSBooking,
          b,
          actorId,
          'PlayStation booking'
        ).catch(() => {});
      }
    } else {
      throw new AppError(`حالة غير مدعومة: ${status}`, 400);
    }
  }

  const updated = await PSBooking.findById(target._id).populate(
    'console',
    'name consoleNumber type specs currency'
  );

  if (status === 'CONFIRMED' && updated) {
    sendPSBookingConfirmedAlert(updated).catch(() => {});
  }

  return {
    booking: updated,
    updatedCount: bookingsToUpdate.length,
  };
}

export async function adminCollectPSRemaining({
  bookingId,
  amount,
  paymentMethod = 'CASH',
  notes,
  actorId,
}) {
  const booking = await PSBooking.findById(bookingId).populate('console', 'name consoleNumber type');
  if (!booking) {
    throw new AppError('لم يتم العثور على الحجز', 404);
  }
  if (!['CONFIRMED', 'COMPLETED'].includes(booking.status)) {
    throw new AppError('يمكن تحصيل المتبقي للحجوزات المؤكدة فقط', 409);
  }

  const due = roundMoney(booking.remainingOnSite || 0);
  const collectAmount = amount !== undefined ? roundMoney(Number(amount)) : due;
  if (collectAmount <= 0 || collectAmount > due) {
    throw new AppError(`المبلغ المستحق للتحصيل هو ${due} ${booking.currency} فقط`, 400);
  }

  const todayDate = getClubTodayDateString(hostConfig.booking.timezone);

  await PSTransaction.create({
    type: 'REMAINING_COLLECTED',
    direction: 'IN',
    amount: collectAmount,
    currency: booking.currency || PS_CONFIG.defaultCurrency,
    paymentMethod,
    booking: booking._id,
    console: booking.console?._id || booking.console,
    source: 'ADMIN',
    actor: actorId,
    businessDate: todayDate,
    notes: notes || `تحصيل متبقي حجز بلايستيشن ${booking.bookingCode}`,
  });

  booking.remainingPaid = roundMoney((booking.remainingPaid || 0) + collectAmount);
  booking.remainingOnSite = roundMoney(Math.max(0, due - collectAmount));
  await booking.save();

  return booking;
}

export async function adminReschedulePSBooking({
  bookingId,
  consoleId,
  date,
  startTime,
  durationHours,
  playMode,
}) {
  const booking = await PSBooking.findById(bookingId);
  if (!booking) {
    throw new AppError('لم يتم العثور على الحجز', 404);
  }
  if (TERMINAL_STATUSES.has(booking.status)) {
    throw new AppError('لا يمكن تعديل ميعاد حجز منتهي أو ملغي', 409);
  }

  const targetConsoleId = consoleId || booking.console;
  const psConsole = await PSConsole.findById(targetConsoleId);
  if (!psConsole) {
    throw new AppError('الجهاز المستهدف غير موجود', 404);
  }

  await releaseExpiredPSLocks(psConsole._id);

  const nextDate = date || booking.date;
  const nextStartTime = startTime || booking.startTimeLabel;
  const nextDuration = Number(durationHours || booking.durationHours);
  const nextPlayMode = playMode || booking.playMode || 'SINGLE';
  const window = resolveSlotWindow(
    psConsole,
    nextDate,
    nextStartTime,
    nextDuration,
    hostConfig.booking.timezone
  );

  // Check conflicts excluding this booking's own slots
  const conflicting = await PSBookingSlot.findOne({
    console: psConsole._id,
    booking: { $ne: booking._id },
    slotStart: { $gte: window.startTime, $lt: window.endTime },
  });
  if (conflicting) {
    throw new AppError('الميعاد أو الجهاز الجديد محجوز بالفعل', 409);
  }

  const settings = await getPlatformSettings();
  const pricing = calculatePSBookingPricing(
    psConsole,
    window.slots,
    nextPlayMode,
    settings,
    { isFreeReward: booking.isFreeRewardBooking, fullPrepayment: booking.isFullPrepayment }
  );

  await runAtomic(async (session) => {
    await PSBookingSlot.deleteMany({ booking: booking._id }, session ? { session } : {});
    await PSBookingSlot.insertMany(
      window.slots.map((s) => ({
        console: psConsole._id,
        booking: booking._id,
        slotStart: s.startTime,
        slotEnd: s.endTime,
        status: booking.status === 'CONFIRMED' ? 'CONFIRMED' : 'PENDING_ADMIN_REVIEW',
      })),
      session ? { session } : {}
    );

    booking.console = psConsole._id;
    booking.playMode = pricing.playMode;
    booking.date = window.date;
    booking.startHour = window.startHour;
    booking.durationHours = window.durationHours;
    booking.startTime = window.startTime;
    booking.endTime = window.endTime;
    booking.startTimeLabel = window.startTimeLabel;
    booking.endTimeLabel = window.endTimeLabel;
    booking.isNextDay = window.isNextDay;
    booking.slotBreakdown = pricing.slotBreakdown;
    booking.consoleSubtotal = pricing.consoleSubtotal;
    booking.platformFee = pricing.platformFee;
    booking.clubNetAmount = pricing.clubNetAmount;
    booking.totalAmount = pricing.totalAmount;
    booking.depositRequired = pricing.depositRequired;
    booking.remainingOnSite = roundMoney(
      Math.max(0, pricing.totalAmount - (booking.depositPaid || 0) - (booking.remainingPaid || 0))
    );
    booking.reminderSent = false;
    await booking.save(session ? { session } : {});
  });

  return PSBooking.findById(booking._id).populate(
    'console',
    'name consoleNumber type specs currency'
  );
}
