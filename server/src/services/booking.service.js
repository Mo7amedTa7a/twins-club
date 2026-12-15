import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { supportsTransactions } from '../config/db.js';
import { config } from '../config/env.js';
import { Booking } from '../models/Booking.js';
import { BookingSlot } from '../models/BookingSlot.js';
import { LoyaltyReward } from '../models/LoyaltyReward.js';
import { Pitch } from '../models/Pitch.js';
import { getPlatformSettings } from '../models/PlatformSettings.js';
import { Transaction } from '../models/Transaction.js';
import { uploadReceiptToCloudinary } from './cloudinary.service.js';
import {
  awardBookingLoyaltyPoints,
  clawbackBookingLoyaltyPoints,
} from './loyalty.service.js';
import {
  sendBookingConfirmedAlert,
  sendBookingPendingAlert,
  sendCashProofReviewAlert,
  sendConfirmedCancellationAlert,
  sendSeriesCashProofReviewAlert,
  sendSeriesConfirmedAlert,
  sendSeriesPendingAlert,
} from './telegram.service.js';
import { AppError } from '../utils/AppError.js';
import { calculateBookingPricing, roundMoney } from '../utils/pricing.js';
import {
  addCalendarDays,
  diffCalendarDays,
  getClubTodayDateString,
  resolveSlotWindow,
} from '../utils/timeSlots.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TERMINAL_STATUSES = new Set(['CANCELLED', 'NO_SHOW', 'EXPIRED', 'COMPLETED', 'REJECTED']);
const PENDING_HOLD_STATUSES = ['DRAFT_LOCKED', 'PENDING_PAYMENT'];
const MAX_RECURRING_WEEKS = 4;
const MAX_RECEIPT_BYTES = 2 * 1024 * 1024;

let sweepTimer = null;

function hashDraftToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function tokensMatch(rawToken, storedHash) {
  if (!rawToken || !storedHash) return false;
  const candidate = Buffer.from(hashDraftToken(rawToken), 'hex');
  const stored = Buffer.from(storedHash, 'hex');
  return candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);
}

function parseAndValidateReceiptImage(imageDataUrl) {
  if (typeof imageDataUrl !== 'string') {
    throw new AppError('Receipt image must be a valid base64 data URL', 400);
  }
  const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(
    imageDataUrl.trim()
  );
  if (!match) {
    throw new AppError('Receipt image must be a JPEG, PNG, or WebP image', 400);
  }

  const declaredExt = match[1] === 'jpg' ? 'jpeg' : match[1];
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length < 32 || buf.length > MAX_RECEIPT_BYTES) {
    throw new AppError('Receipt image size must be between 32 bytes and 2 MB', 400);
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
    throw new AppError('Invalid or corrupted image file header', 400);
  }

  return {
    mimeType: detectedMime,
    imageDataUrl: `data:${detectedMime};base64,${buf.toString('base64')}`,
  };
}

export function hashClientIp(ip) {
  if (!ip || typeof ip !== 'string') return undefined;
  return crypto.createHash('sha256').update(ip.trim()).digest('hex');
}

function generateBookingCode(dateStr, prefix = 'TC') {
  const compactDate = dateStr.replace(/-/g, '');
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `${prefix}-${compactDate}-${suffix}`;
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

/**
 * Releases expired PENDING_PAYMENT slot locks and marks their bookings EXPIRED.
 * Safe to invoke lazily on every availability/lock call and periodically on a timer.
 */
export async function releaseExpiredLocks(pitchId = null) {
  const now = new Date();
  const slotFilter = {
    status: { $in: PENDING_HOLD_STATUSES },
    expiresAt: { $lte: now },
  };
  const bookingFilter = {
    status: { $in: PENDING_HOLD_STATUSES },
    lockExpiresAt: { $lte: now },
  };

  if (pitchId) {
    slotFilter.pitch = pitchId;
    bookingFilter.pitch = pitchId;
  }

  const [deletedSlots, updatedBookings] = await Promise.all([
    BookingSlot.deleteMany(slotFilter),
    Booking.updateMany(bookingFilter, {
      $set: { status: 'EXPIRED' },
      $unset: { lockExpiresAt: 1, draftTokenHash: 1 },
    }),
  ]);

  return {
    releasedSlots: deletedSlots.deletedCount || 0,
    expiredBookings: updatedBookings.modifiedCount || 0,
  };
}

export function startExpiredLockSweep(intervalMs = 60 * 1000) {
  if (config.isTest || sweepTimer) return;
  sweepTimer = setInterval(() => {
    releaseExpiredLocks().catch((err) => {
      console.error('Expired lock sweep error:', err.message);
    });
  }, intervalMs);
  if (typeof sweepTimer.unref === 'function') {
    sweepTimer.unref();
  }
}

export function stopExpiredLockSweep() {
  if (sweepTimer) {
    clearInterval(sweepTimer);
    sweepTimer = null;
  }
}

async function inspectCandidateOccurrences({
  pitch,
  startDate,
  startTime,
  durationHours,
  repeatWeeks,
  mode = 'LOCK',
  platformSettings,
  isFreeReward = false,
  now = new Date(),
}) {
  const timeZone = config.booking.timezone;
  const todayStr = getClubTodayDateString(timeZone, now);
  const maxStartAdvance = config.booking.maxBookingAdvanceDays;
  const maxRecurringAdvance = Math.max(maxStartAdvance, 45);
  const fullPrepayment = repeatWeeks >= 2 && mode === 'LOCK';

  const occurrences = [];
  for (let w = 0; w < repeatWeeks; w += 1) {
    const occDate = w === 0 ? startDate : addCalendarDays(startDate, w * 7);
    const window = resolveSlotWindow(pitch, occDate, startTime, durationHours, timeZone);
    const dayDiff = diffCalendarDays(todayStr, occDate);

    let conflictStatus = null;
    if (mode === 'LOCK') {
      if (window.startTime.getTime() <= now.getTime()) {
        conflictStatus = 'PAST';
      } else if (w === 0 && dayDiff > maxStartAdvance) {
        throw new AppError(
          `Bookings can only be made up to ${maxStartAdvance} days in advance`,
          400
        );
      } else if (dayDiff > maxRecurringAdvance) {
        conflictStatus = 'OUT_OF_WINDOW';
      }
    } else if (window.endTime.getTime() <= now.getTime()) {
      conflictStatus = 'PAST';
    }

    if (!conflictStatus) {
      const slotConflicts = await BookingSlot.find({
        pitch: pitch._id,
        slotStart: { $gte: window.startTime, $lt: window.endTime },
      })
        .select('status expiresAt')
        .lean();

      const activeSlotConflict = slotConflicts.find(
        (s) =>
          s.status === 'CONFIRMED' ||
          s.status === 'PENDING_ADMIN_REVIEW' ||
          ((s.status === 'PENDING_PAYMENT' || s.status === 'DRAFT_LOCKED') &&
            (!s.expiresAt || s.expiresAt.getTime() > now.getTime()))
      );

      if (activeSlotConflict) {
        conflictStatus =
          activeSlotConflict.status === 'CONFIRMED' ? 'BOOKED' : activeSlotConflict.status;
      } else {
        const overlappingBooking = await Booking.findOne({
          pitch: pitch._id,
          startTime: { $lt: window.endTime },
          endTime: { $gt: window.startTime },
          $or: [
            { status: { $in: ['CONFIRMED', 'PENDING_ADMIN_REVIEW'] } },
            { status: { $in: PENDING_HOLD_STATUSES }, lockExpiresAt: { $gt: now } },
          ],
        })
          .select('status')
          .lean();

        if (overlappingBooking) {
          conflictStatus =
            overlappingBooking.status === 'CONFIRMED' ? 'BOOKED' : overlappingBooking.status;
        }
      }
    }

    const pricing = calculateBookingPricing(pitch, window.slots, platformSettings, {
      isFreeReward,
      fullPrepayment,
    });

    occurrences.push({
      weekNumber: w + 1,
      date: occDate,
      window,
      available: !conflictStatus,
      status: conflictStatus || 'AVAILABLE',
      pricing,
    });
  }

  return occurrences;
}

/**
 * Public read-only availability preview for a recurring 2-to-4-week booking.
 */
export async function previewRecurringAvailability({
  pitchId,
  date,
  startTime,
  durationHours,
  weeks,
}) {
  const pitch = await Pitch.findOne({ _id: pitchId, isActive: true });
  if (!pitch) {
    throw new AppError('Pitch not found or currently inactive', 404);
  }

  const repeatWeeks = Number(weeks);
  if (!Number.isInteger(repeatWeeks) || repeatWeeks < 1 || repeatWeeks > MAX_RECURRING_WEEKS) {
    throw new AppError(`weeks must be an integer between 1 and ${MAX_RECURRING_WEEKS}`, 400);
  }

  await releaseExpiredLocks(pitch._id);
  const platformSettings = await getPlatformSettings();
  const now = new Date();

  const inspected = await inspectCandidateOccurrences({
    pitch,
    startDate: date,
    startTime,
    durationHours,
    repeatWeeks,
    mode: 'LOCK',
    platformSettings,
    now,
  });

  const availableOccurrences = inspected.filter((o) => o.available);
  const conflictOccurrences = inspected.filter((o) => !o.available);

  const pitchSubtotal = roundMoney(
    availableOccurrences.reduce((s, o) => s + o.pricing.pitchSubtotal, 0)
  );
  const platformFee = roundMoney(
    availableOccurrences.reduce((s, o) => s + o.pricing.platformFee, 0)
  );
  const totalAmount = roundMoney(
    availableOccurrences.reduce((s, o) => s + o.pricing.totalAmount, 0)
  );
  const depositRequired = roundMoney(
    availableOccurrences.reduce((s, o) => s + o.pricing.depositRequired, 0)
  );
  const remainingOnSite = roundMoney(
    availableOccurrences.reduce((s, o) => s + o.pricing.remainingOnSite, 0)
  );
  const pointsPerHour = platformSettings.loyaltyEnabled ? platformSettings.pointsPerBooking : 0;
  const estimatedPoints = availableOccurrences.length * durationHours * pointsPerHour;

  return {
    pitch,
    startTime,
    durationHours,
    requestedWeeks: repeatWeeks,
    occurrences: inspected.map((o) => ({
      weekNumber: o.weekNumber,
      date: o.date,
      startTimeLabel: o.window.startTimeLabel,
      endTimeLabel: o.window.endTimeLabel,
      isNextDay: o.window.isNextDay,
      available: o.available,
      status: o.status,
      pricing: o.pricing,
    })),
    summary: {
      availableWeeksCount: availableOccurrences.length,
      conflictWeeksCount: conflictOccurrences.length,
      canBookRecurring: repeatWeeks === 1 ? availableOccurrences.length === 1 : availableOccurrences.length >= 2,
      currency: pitch.currency || 'EGP',
      pitchSubtotal,
      platformFee,
      totalAmount,
      depositRequired,
      remainingOnSite,
      estimatedPoints,
    },
  };
}

/**
 * Counts active PENDING_PAYMENT checkouts (treating each recurring series as 1 checkout group).
 */
async function countActivePendingCheckouts({ customerPhone, userId, clientIpHash, now, sessionOpt }) {
  const identityOr = [];
  if (customerPhone) identityOr.push({ customerPhone });
  if (userId) identityOr.push({ user: userId });
  if (clientIpHash) identityOr.push({ clientIpHash });
  if (identityOr.length === 0) return 0;

  const activePending = await Booking.find(
    {
      status: { $in: PENDING_HOLD_STATUSES },
      lockExpiresAt: { $gt: now },
      $or: identityOr,
    },
    'bookingCode seriesCode',
    sessionOpt
  ).lean();

  const distinctCheckouts = new Set();
  for (const row of activePending) {
    distinctCheckouts.add(row.seriesCode || row.bookingCode);
  }
  return distinctCheckouts.size;
}

/**
 * Atomically locks hourly slots and creates either a single booking (repeatWeeks = 1)
 * or a full-prepayment weekly recurring series (repeatWeeks = 2..4, skipping already booked weeks).
 */
export async function createBookingWithSlotLock({
  pitchId,
  date,
  startTime,
  durationHours,
  customerName,
  customerPhone,
  notes,
  userId = undefined,
  createdById = undefined,
  clientIp = undefined,
  mode = 'LOCK',
  source = 'ONLINE',
  initialDepositPaid = undefined,
  paymentMethod = undefined,
  rewardCode = undefined,
  repeatWeeks = 1,
  skipConflicts = true,
  fullPrepayment: manualFullPrepayment = false,
}) {
  const pitch = await Pitch.findOne({ _id: pitchId, isActive: true });
  if (!pitch) {
    throw new AppError('Pitch not found or currently inactive', 404);
  }

  const weeksRequested = Number(repeatWeeks ?? 1);
  if (!Number.isInteger(weeksRequested) || weeksRequested < 1 || weeksRequested > MAX_RECURRING_WEEKS) {
    throw new AppError(`repeatWeeks must be an integer between 1 and ${MAX_RECURRING_WEEKS}`, 400);
  }

  const isRecurringRequest = weeksRequested >= 2;
  if (isRecurringRequest && rewardCode) {
    throw new AppError('Free booking reward only applies to a single 1-hour booking', 400);
  }

  const timeZone = config.booking.timezone;
  const now = new Date();
  const todayStr = getClubTodayDateString(timeZone, now);

  // Release stale locks before checking conflicts & anti-hoarding
  await releaseExpiredLocks(pitch._id);

  // Validate optional free-booking loyalty reward redemption (1h single booking only)
  let rewardToRedeem = null;
  if (rewardCode) {
    if (mode !== 'LOCK' || !userId) {
      throw new AppError('You must be signed in to redeem a free booking reward', 401);
    }
    if (durationHours !== 1) {
      throw new AppError('Free booking reward applies to a 1-hour booking slot', 400);
    }
    rewardToRedeem = await LoyaltyReward.findOne({
      rewardCode: rewardCode.toUpperCase(),
      user: userId,
      status: 'PENDING_CLAIM',
    });
    if (!rewardToRedeem) {
      throw new AppError('Reward code is invalid, already claimed, or does not belong to your account', 404);
    }
  }

  const platformSettings = await getPlatformSettings();
  const isFreeReward = Boolean(rewardToRedeem);
  const isManualConfirm = mode === 'ADMIN_MANUAL';
  const isDraftLock = mode === 'DRAFT_LOCK';

  // For single booking, validate time immediately via resolveSlotWindow (keeps exact 400 error codes)
  if (!isRecurringRequest) {
    const singleWindow = resolveSlotWindow(pitch, date, startTime, durationHours, timeZone);
    const dayDiff = diffCalendarDays(todayStr, date);

    if (mode === 'LOCK' || isDraftLock) {
      if (singleWindow.startTime.getTime() <= now.getTime()) {
        throw new AppError('Cannot book a time slot in the past', 400);
      }
      if (dayDiff > config.booking.maxBookingAdvanceDays) {
        throw new AppError(
          `Bookings can only be made up to ${config.booking.maxBookingAdvanceDays} days in advance`,
          400
        );
      }
    } else if (singleWindow.endTime.getTime() <= now.getTime()) {
      throw new AppError('Cannot create a booking for a time slot that has already ended', 400);
    }
  }

  const inspected = await inspectCandidateOccurrences({
    pitch,
    startDate: date,
    startTime,
    durationHours,
    repeatWeeks: weeksRequested,
    mode: isDraftLock ? 'LOCK' : mode,
    platformSettings,
    isFreeReward,
    now,
  });

  // Override pricing mode for manual full-prepayment recurring bookings
  if (isRecurringRequest && isManualConfirm && (manualFullPrepayment || initialDepositPaid === undefined)) {
    for (const occ of inspected) {
      occ.pricing = calculateBookingPricing(pitch, occ.window.slots, platformSettings, {
        isFreeReward: false,
        fullPrepayment: true,
      });
    }
  }

  const conflicting = inspected.filter((o) => !o.available);
  let targetOccurrences = inspected.filter((o) => o.available);

  if (!isRecurringRequest) {
    if (targetOccurrences.length === 0) {
      throw new AppError('One or more selected time slots are no longer available', 409);
    }
  } else {
    if (!skipConflicts && conflicting.length > 0) {
      throw new AppError('One or more selected weeks are no longer available', 409);
    }
    if (targetOccurrences.length === 0) {
      throw new AppError('No available weeks found for the selected recurring schedule', 409);
    }
    if (targetOccurrences.length < 2) {
      throw new AppError(
        'Fewer than 2 weeks are available for a recurring booking; please book a single week instead',
        409
      );
    }
  }

  const isSeriesResult = targetOccurrences.length >= 2;
  const isImmediatelyConfirmed = isManualConfirm || isFreeReward;
  const lockExpiresAt = isImmediatelyConfirmed
    ? undefined
    : new Date(now.getTime() + config.booking.lockTtlMs);
  const clientIpHash = !isImmediatelyConfirmed ? hashClientIp(clientIp) : undefined;
  const draftToken = isDraftLock ? crypto.randomBytes(24).toString('hex') : undefined;
  const draftTokenHash = draftToken ? hashDraftToken(draftToken) : undefined;

  // Compute per-occurrence deposit/remaining values before entering atomic transaction
  for (const occ of targetOccurrences) {
    if (isManualConfirm) {
      if (initialDepositPaid !== undefined) {
        const dep = roundMoney(initialDepositPaid);
        if (dep < 0 || dep > occ.pricing.totalAmount) {
          throw new AppError('depositPaid must be between 0 and the calculated totalAmount', 400);
        }
        occ.depositPaid = dep;
        occ.remainingOnSite = roundMoney(Math.max(0, occ.pricing.totalAmount - dep));
      } else if (isSeriesResult) {
        // Default full prepayment on admin recurring if no custom per-week deposit given
        occ.depositPaid = occ.pricing.totalAmount;
        occ.remainingOnSite = 0;
      } else {
        occ.depositPaid = 0;
        occ.remainingOnSite = occ.pricing.remainingOnSite;
      }
    } else {
      occ.depositPaid = 0;
      occ.remainingOnSite = occ.pricing.remainingOnSite;
    }
  }

  const seriesId = isSeriesResult ? new mongoose.Types.ObjectId() : undefined;
  const seriesCode = isSeriesResult ? generateBookingCode(date, 'SER') : undefined;

  const createdBookings = await runAtomic(async (session) => {
    const sessionOpt = session ? { session } : {};

    // Anti-slot-hoarding: cap active PENDING_PAYMENT checkouts per phone / user / IP
    if (!isImmediatelyConfirmed) {
      const activeCheckoutsCount = await countActivePendingCheckouts({
        customerPhone,
        userId,
        clientIpHash,
        now,
        sessionOpt,
      });

      if (activeCheckoutsCount >= config.booking.maxActiveLocksPerUser) {
        throw new AppError(
          `You already have ${config.booking.maxActiveLocksPerUser} active pending booking locks. Complete payment or cancel an existing lock first.`,
          429
        );
      }
    }

    const allocatedIds = [];
    const docsToSave = [];
    const txsToSave = [];

    for (let idx = 0; idx < targetOccurrences.length; idx += 1) {
      const occ = targetOccurrences[idx];
      const { window, pricing } = occ;

      const overlapping = await Booking.findOne(
        {
          pitch: pitch._id,
          startTime: { $lt: window.endTime },
          endTime: { $gt: window.startTime },
          $or: [
            { status: { $in: ['CONFIRMED', 'PENDING_ADMIN_REVIEW'] } },
            { status: { $in: PENDING_HOLD_STATUSES }, lockExpiresAt: { $gt: now } },
          ],
        },
        null,
        sessionOpt
      ).select('_id');

      if (overlapping) {
        if (!session && allocatedIds.length > 0) {
          await BookingSlot.deleteMany({ booking: { $in: allocatedIds } });
        }
        throw new AppError('One or more selected time slots are no longer available', 409);
      }

      const bookingId = new mongoose.Types.ObjectId();
      allocatedIds.push(bookingId);

      const slotDocs = window.slots.map((slot) => ({
        pitch: pitch._id,
        booking: bookingId,
        slotStart: slot.startTime,
        slotEnd: slot.endTime,
        status: isImmediatelyConfirmed
          ? 'CONFIRMED'
          : isDraftLock
            ? 'DRAFT_LOCKED'
            : 'PENDING_PAYMENT',
        ...(lockExpiresAt ? { expiresAt: lockExpiresAt } : {}),
      }));

      try {
        await BookingSlot.insertMany(slotDocs, { ordered: true, ...sessionOpt });
      } catch (err) {
        if (!session) {
          await BookingSlot.deleteMany({ booking: { $in: allocatedIds } });
        }
        if (err.code === 11000 || err.writeErrors?.some((we) => we.code === 11000)) {
          throw new AppError('One or more selected time slots are no longer available', 409);
        }
        throw err;
      }

  const resolvedPaymentMethod = isManualConfirm
    ? paymentMethod || 'CASH'
    : isFreeReward
      ? 'OTHER'
      : isDraftLock
        ? paymentMethod || 'WALLET'
        : paymentMethod || undefined;

  const bookingDoc = new Booking({
        _id: bookingId,
        bookingCode: generateBookingCode(window.date, 'TC'),
        pitch: pitch._id,
        user: userId || undefined,
        createdBy: createdById || undefined,
        customerName: customerName || undefined,
        customerPhone: customerPhone || undefined,
        date: window.date,
        startHour: window.startHour,
        durationHours: window.durationHours,
        startTime: window.startTime,
        endTime: window.endTime,
        startTimeLabel: window.startTimeLabel,
        endTimeLabel: window.endTimeLabel,
        isNextDay: window.isNextDay,
        currency: pricing.currency,
        slotBreakdown: pricing.slotBreakdown,
        pitchSubtotal: pricing.pitchSubtotal,
        platformFee: pricing.platformFee,
        platformFeeType: pricing.platformFeeType,
        platformFeeValue: pricing.platformFeeValue,
        platformFeeMode: pricing.platformFeeMode,
        clubNetAmount: pricing.clubNetAmount,
        totalAmount: pricing.totalAmount,
        depositRequired: pricing.depositRequired,
        depositPaid: occ.depositPaid,
        remainingPaid: 0,
        remainingOnSite: occ.remainingOnSite,
        status: isImmediatelyConfirmed
          ? 'CONFIRMED'
          : isDraftLock
            ? 'DRAFT_LOCKED'
            : 'PENDING_PAYMENT',
        source: isManualConfirm ? source : 'ONLINE',
        paymentMethod: resolvedPaymentMethod,
        lockExpiresAt,
        draftTokenHash,
        confirmedAt: isImmediatelyConfirmed ? now : undefined,
        isFreeRewardBooking: isFreeReward,
        redeemedReward: rewardToRedeem?._id || undefined,
        clientIpHash,
        notes: notes || undefined,
        ...(isSeriesResult
          ? {
              seriesId,
              seriesCode,
              seriesWeekIndex: idx + 1,
              seriesTotalWeeks: targetOccurrences.length,
              isRecurring: true,
              isFullPrepayment: true,
            }
          : {}),
      });
      docsToSave.push(bookingDoc);

      if (isManualConfirm && occ.depositPaid > 0) {
        txsToSave.push(
          new Transaction({
            type: 'DEPOSIT_MANUAL',
            direction: 'IN',
            amount: occ.depositPaid,
            currency: pricing.currency,
            paymentMethod: resolvedPaymentMethod,
            booking: bookingDoc._id,
            pitch: pitch._id,
            source: 'ADMIN',
            actor: createdById || undefined,
            businessDate: todayStr,
            recordedAt: now,
            notes: `Manual booking (${source}) ${isSeriesResult ? 'prepayment' : 'deposit'} for ${
              bookingDoc.bookingCode
            }`,
          })
        );
      }
    }

    // Atomically claim the loyalty reward voucher for single 1h free reward booking
    if (rewardToRedeem) {
      const primaryId = allocatedIds[0];
      const claimedReward = await LoyaltyReward.findOneAndUpdate(
        { _id: rewardToRedeem._id, user: userId, status: 'PENDING_CLAIM' },
        {
          $set: {
            status: 'CLAIMED',
            claimedAt: now,
            claimedBooking: primaryId,
          },
        },
        { returnDocument: 'after', ...sessionOpt }
      );
      if (!claimedReward) {
        if (!session) {
          await BookingSlot.deleteMany({ booking: { $in: allocatedIds } });
        }
        throw new AppError('Reward voucher has already been redeemed', 409);
      }
    }

    try {
      for (const doc of docsToSave) {
        await doc.save(sessionOpt);
      }
      for (const tx of txsToSave) {
        await tx.save(sessionOpt);
      }
    } catch (err) {
      if (!session) {
        await Promise.all([
          BookingSlot.deleteMany({ booking: { $in: allocatedIds } }),
          Booking.deleteMany({ _id: { $in: allocatedIds } }),
          rewardToRedeem
            ? LoyaltyReward.updateOne(
                { _id: rewardToRedeem._id },
                { $set: { status: 'PENDING_CLAIM' }, $unset: { claimedAt: 1, claimedBooking: 1 } }
              )
            : Promise.resolve(),
        ]);
      }
      throw err;
    }

    return docsToSave;
  });

  await Promise.all(
    createdBookings.map((b) => b.populate('pitch', 'name slug type surface currency'))
  );

  // Event 1: Immediate Telegram alert on pending lock (awaiting admin confirmation) OR confirmed booking
  // DRAFT_LOCK intentionally suppresses Telegram alert until customer submits cash proof
  if (isImmediatelyConfirmed) {
    await Promise.all(
      createdBookings.map(async (b) => {
        if (!b.user) return;
        const rewardRes = await awardBookingLoyaltyPoints(b).catch((err) => {
          if (!config.isTest) {
            console.error('Manual booking loyalty award error:', err.message);
          }
          return null;
        });
        if (rewardRes?.awarded) {
          b.loyaltyPointsAwarded = true;
          b.loyaltyPointsAmount = rewardRes.points;
        }
      })
    );

    if (createdBookings.length > 1) {
      await sendSeriesConfirmedAlert(createdBookings).catch((err) => {
        if (!config.isTest) {
          console.error('Telegram Event 1 series alert error:', err.message);
        }
      });
    } else {
      await sendBookingConfirmedAlert(createdBookings[0]).catch((err) => {
        if (!config.isTest) {
          console.error('Telegram Event 1 alert error:', err.message);
        }
      });
    }
  } else if (!isDraftLock) {
    if (createdBookings.length > 1) {
      await sendSeriesPendingAlert(createdBookings).catch((err) => {
        if (!config.isTest) {
          console.error('Telegram pending series alert error:', err.message);
        }
      });
    } else {
      await sendBookingPendingAlert(createdBookings[0]).catch((err) => {
        if (!config.isTest) {
          console.error('Telegram pending booking alert error:', err.message);
        }
      });
    }
  }

  const cashWalletNumber =
    platformSettings.cashWalletNumber || config.payment.cashWalletNumber || '01067325586';

  if (!isSeriesResult) {
    return {
      booking: createdBookings[0],
      bookings: createdBookings,
      series: null,
      ...(draftToken ? { draftToken, lockExpiresAt, cashWalletNumber } : {}),
    };
  }

  const totalAmount = roundMoney(createdBookings.reduce((s, b) => s + b.totalAmount, 0));
  const depositRequired = roundMoney(createdBookings.reduce((s, b) => s + b.depositRequired, 0));
  const depositPaidTotal = roundMoney(createdBookings.reduce((s, b) => s + b.depositPaid, 0));
  const remainingOnSite = roundMoney(createdBookings.reduce((s, b) => s + b.remainingOnSite, 0));

  return {
    booking: createdBookings[0],
    bookings: createdBookings,
    ...(draftToken ? { draftToken, lockExpiresAt, cashWalletNumber } : {}),
    series: {
      seriesId: seriesId.toString(),
      seriesCode,
      bookingsCount: createdBookings.length,
      requestedWeeks: weeksRequested,
      skippedWeeks: conflicting.map((c) => ({ date: c.date, status: c.status })),
      currency: pitch.currency || 'EGP',
      totalAmount,
      depositRequired,
      depositPaid: depositPaidTotal,
      remainingOnSite,
      lockExpiresAt,
    },
  };
}

function buildSeriesSummaryFromBookings(bookings) {
  if (!Array.isArray(bookings) || bookings.length <= 1) return null;
  const first = bookings[0];
  return {
    seriesId: first.seriesId?.toString() || '',
    seriesCode: first.seriesCode,
    bookingsCount: bookings.length,
    currency: first.currency || 'EGP',
    totalAmount: roundMoney(bookings.reduce((s, b) => s + Number(b.totalAmount || 0), 0)),
    depositRequired: roundMoney(bookings.reduce((s, b) => s + Number(b.depositRequired || 0), 0)),
    depositPaid: roundMoney(bookings.reduce((s, b) => s + Number(b.depositPaid || 0), 0)),
    remainingOnSite: roundMoney(bookings.reduce((s, b) => s + Number(b.remainingOnSite || 0), 0)),
    lockExpiresAt: first.lockExpiresAt || null,
  };
}

function verifyDraftAccess(bookings, { userId, draftToken }) {
  const ownsByUser =
    Boolean(userId) && bookings.some((b) => b.user && b.user.toString() === userId.toString());
  const ownsByToken =
    Boolean(draftToken) && bookings.some((b) => tokensMatch(draftToken, b.draftTokenHash));
  return ownsByUser || ownsByToken;
}

export async function getCashDraftDetails({ code, draftToken, userId }) {
  await releaseExpiredLocks();

  const normalizedCode = code.toUpperCase();
  const filter = normalizedCode.startsWith('SER-')
    ? { seriesCode: normalizedCode }
    : { bookingCode: normalizedCode };

  const bookings = await Booking.find(filter)
    .select('+draftTokenHash')
    .populate('pitch', 'name slug type surface currency')
    .sort({ seriesWeekIndex: 1, startTime: 1 });

  if (bookings.length === 0) {
    throw new AppError('Booking draft not found', 404);
  }

  const now = new Date();
  if (bookings.every((b) => b.status === 'EXPIRED')) {
    return {
      expired: true,
      status: 'EXPIRED',
      serverNow: now.toISOString(),
      cashWalletNumber: config.payment.cashWalletNumber,
      booking: null,
      bookings: [],
      series: null,
    };
  }

  if (!verifyDraftAccess(bookings, { userId, draftToken })) {
    throw new AppError('Not authorized to access this booking checkout session', 403);
  }

  const settings = await getPlatformSettings();
  const cashWalletNumber =
    settings.cashWalletNumber || config.payment.cashWalletNumber || '01067325586';

  return {
    expired: false,
    status: bookings[0].status,
    serverNow: now.toISOString(),
    cashWalletNumber,
    booking: bookings[0],
    bookings,
    series: buildSeriesSummaryFromBookings(bookings),
  };
}

export async function expireCashDraftLock({ code, draftToken, userId }) {
  await releaseExpiredLocks();

  const normalizedCode = code.toUpperCase();
  const filter = normalizedCode.startsWith('SER-')
    ? { seriesCode: normalizedCode }
    : { bookingCode: normalizedCode };

  const bookings = await Booking.find(filter).select('+draftTokenHash');
  if (bookings.length === 0) {
    throw new AppError('Booking draft not found', 404);
  }

  const now = new Date();
  const activeDrafts = bookings.filter((b) => b.status === 'DRAFT_LOCKED');
  if (activeDrafts.length === 0) {
    return {
      expired: bookings[0].status === 'EXPIRED',
      status: bookings[0].status,
      releasedCount: 0,
    };
  }

  const hasExpiredByTime = activeDrafts.every(
    (b) => !b.lockExpiresAt || b.lockExpiresAt.getTime() <= now.getTime()
  );

  if (!hasExpiredByTime && !verifyDraftAccess(activeDrafts, { userId, draftToken })) {
    throw new AppError('Not authorized to cancel this booking hold', 403);
  }

  const ids = activeDrafts.map((b) => b._id);
  await Promise.all([
    BookingSlot.deleteMany({ booking: { $in: ids }, status: 'DRAFT_LOCKED' }),
    Booking.updateMany(
      { _id: { $in: ids }, status: 'DRAFT_LOCKED' },
      { $set: { status: 'EXPIRED' }, $unset: { lockExpiresAt: 1, draftTokenHash: 1 } }
    ),
  ]);

  return {
    expired: true,
    status: 'EXPIRED',
    releasedCount: ids.length,
  };
}

export async function submitCashPaymentProof({
  code,
  draftToken,
  userId,
  customerName,
  customerPhone,
  senderPhone,
  transferReference,
  fileName,
  notes,
  receiptImage,
}) {
  const { mimeType, imageDataUrl } = parseAndValidateReceiptImage(receiptImage);

  await releaseExpiredLocks();

  const normalizedCode = code.toUpperCase();
  const filter = normalizedCode.startsWith('SER-')
    ? { seriesCode: normalizedCode }
    : { bookingCode: normalizedCode };

  const bookings = await Booking.find(filter)
    .select('+draftTokenHash')
    .sort({ seriesWeekIndex: 1, startTime: 1 });

  if (bookings.length === 0) {
    throw new AppError('Booking draft not found', 404);
  }

  const now = new Date();
  if (bookings.some((b) => b.status === 'EXPIRED')) {
    throw new AppError('The 10-minute payment window has expired and the slot was released', 410);
  }

  if (bookings.some((b) => b.status === 'PENDING_ADMIN_REVIEW')) {
    throw new AppError('Payment proof has already been submitted for admin review', 409);
  }

  if (bookings.some((b) => b.status !== 'DRAFT_LOCKED')) {
    throw new AppError(`Cannot submit payment proof while status is ${bookings[0].status}`, 409);
  }

  if (!verifyDraftAccess(bookings, { userId, draftToken })) {
    throw new AppError('Not authorized to submit proof for this booking', 403);
  }

  const isExpiredNow = bookings.some(
    (b) => !b.lockExpiresAt || b.lockExpiresAt.getTime() <= now.getTime()
  );
  if (isExpiredNow) {
    const ids = bookings.map((b) => b._id);
    await Promise.all([
      BookingSlot.deleteMany({ booking: { $in: ids }, status: 'DRAFT_LOCKED' }),
      Booking.updateMany(
        { _id: { $in: ids }, status: 'DRAFT_LOCKED' },
        { $set: { status: 'EXPIRED' }, $unset: { lockExpiresAt: 1, draftTokenHash: 1 } }
      ),
    ]);
    throw new AppError('The 10-minute payment window has expired and the slot was released', 410);
  }

  const settings = await getPlatformSettings();
  const cashWalletNumber =
    settings.cashWalletNumber || config.payment.cashWalletNumber || '01067325586';

  const cloudinaryResult = await uploadReceiptToCloudinary({
    imageDataUrl,
    bookingCode: normalizedCode,
  });

  if (!cloudinaryResult && !config.isTest) {
    console.warn(
      'Cloudinary credentials not configured; storing receipt fallback inside MongoDB until CLOUDINARY_* env vars are set'
    );
  }

  const proofPayload = {
    ...(cloudinaryResult?.imageUrl
      ? {
          imageUrl: cloudinaryResult.imageUrl,
          cloudinaryPublicId: cloudinaryResult.publicId,
        }
      : {
          imageDataUrl,
        }),
    mimeType,
    ...(fileName ? { fileName: fileName.slice(0, 120) } : {}),
    ...(senderPhone ? { senderPhone } : {}),
    ...(transferReference ? { transferReference } : {}),
    cashNumberUsed: cashWalletNumber,
    submittedAt: now,
  };

  const ids = bookings.map((b) => b._id);
  const updatedBookings = await runAtomic(async (session) => {
    const sessionOpt = session ? { session } : {};
    const savedList = [];

    for (const b of bookings) {
      const updated = await Booking.findOneAndUpdate(
        {
          _id: b._id,
          status: 'DRAFT_LOCKED',
          lockExpiresAt: { $gt: now },
        },
        {
          $set: {
            customerName,
            customerPhone,
            status: 'PENDING_ADMIN_REVIEW',
            paymentMethod: 'WALLET',
            paymentProof: proofPayload,
            ...(notes !== undefined ? { notes } : {}),
          },
          $unset: { lockExpiresAt: 1, draftTokenHash: 1 },
        },
        { returnDocument: 'after', runValidators: true, ...sessionOpt }
      );

      if (!updated) {
        throw new AppError(
          'The 10-minute payment window has expired and the slot was released',
          410
        );
      }
      savedList.push(updated);
    }

    await BookingSlot.updateMany(
      { booking: { $in: ids } },
      { $set: { status: 'PENDING_ADMIN_REVIEW' }, $unset: { expiresAt: 1 } },
      sessionOpt
    );

    return savedList;
  });

  await Promise.all(
    updatedBookings.map((b) => b.populate('pitch', 'name slug type surface currency'))
  );

  // Immediate Telegram notification asking admin to verify whether the cash transfer arrived
  if (updatedBookings.length > 1) {
    await sendSeriesCashProofReviewAlert(updatedBookings, { imageDataUrl }).catch((err) => {
      if (!config.isTest) console.error('Telegram series cash review alert error:', err.message);
    });
  } else {
    await sendCashProofReviewAlert(updatedBookings[0], { imageDataUrl }).catch((err) => {
      if (!config.isTest) console.error('Telegram cash review alert error:', err.message);
    });
  }

  return {
    cashWalletNumber,
    booking: updatedBookings[0],
    bookings: updatedBookings,
    series: buildSeriesSummaryFromBookings(updatedBookings),
  };
}

export async function cancelCustomerPendingBooking({ bookingCode, userId }) {
  await releaseExpiredLocks();

  const booking = await Booking.findOne({
    bookingCode: bookingCode.toUpperCase(),
    user: userId,
  });

  if (!booking) {
    throw new AppError('Booking not found', 404);
  }

  const now = new Date();
  const canCancelConfirmedRecurring =
    booking.status === 'CONFIRMED' &&
    booking.isRecurring &&
    booking.startTime.getTime() > now.getTime();

  if (booking.status !== 'PENDING_PAYMENT' && !canCancelConfirmedRecurring) {
    throw new AppError('Only pending unpaid bookings can be self-cancelled', 400);
  }

  const wasConfirmed = booking.status === 'CONFIRMED';

  await runAtomic(async (session) => {
    const sessionOpt = session ? { session } : {};
    booking.status = 'CANCELLED';
    booking.lockExpiresAt = undefined;
    booking.cancelledAt = now;
    booking.cancelReason = wasConfirmed
      ? 'Cancelled by customer (upcoming recurring week)'
      : 'Cancelled by customer before payment';
    await booking.save(sessionOpt);
    await BookingSlot.deleteMany({ booking: booking._id }, sessionOpt);
  });

  await booking.populate('pitch', 'name slug type surface currency');

  if (wasConfirmed) {
    await clawbackBookingLoyaltyPoints(booking, userId).catch((err) => {
      if (!config.isTest) console.error('Loyalty clawback error:', err.message);
    });
    await sendConfirmedCancellationAlert([booking]).catch((err) => {
      if (!config.isTest) console.error('Telegram cancel alert error:', err.message);
    });
  }

  return booking;
}

export async function cancelCustomerSeriesBookings({ seriesCode, userId }) {
  await releaseExpiredLocks();

  const normalizedSeriesCode = seriesCode.toUpperCase();
  const allSeries = await Booking.find({
    seriesCode: normalizedSeriesCode,
    user: userId,
  }).sort({ startTime: 1 });

  if (allSeries.length === 0) {
    throw new AppError('Recurring series not found', 404);
  }

  const now = new Date();
  const targets = allSeries.filter(
    (b) =>
      (b.status === 'PENDING_PAYMENT' || b.status === 'CONFIRMED') &&
      b.startTime.getTime() > now.getTime()
  );

  if (targets.length === 0) {
    throw new AppError('No upcoming active bookings remain in this recurring series', 400);
  }

  const confirmedTargets = targets.filter((b) => b.status === 'CONFIRMED');
  const targetIds = targets.map((b) => b._id);

  await runAtomic(async (session) => {
    const sessionOpt = session ? { session } : {};
    for (const b of targets) {
      b.status = 'CANCELLED';
      b.lockExpiresAt = undefined;
      b.cancelledAt = now;
      b.cancelReason = 'All upcoming recurring weeks cancelled by customer';
      await b.save(sessionOpt);
    }
    await BookingSlot.deleteMany({ booking: { $in: targetIds } }, sessionOpt);
  });

  await Promise.all(
    targets.map((b) => b.populate('pitch', 'name slug type surface currency'))
  );

  for (const b of confirmedTargets) {
    await clawbackBookingLoyaltyPoints(b, userId).catch((err) => {
      if (!config.isTest) console.error('Loyalty clawback error:', err.message);
    });
  }

  if (confirmedTargets.length > 0) {
    await sendConfirmedCancellationAlert(confirmedTargets).catch((err) => {
      if (!config.isTest) console.error('Telegram series cancel alert error:', err.message);
    });
  }

  return {
    seriesCode: normalizedSeriesCode,
    cancelledCount: targets.length,
    confirmedCancelledCount: confirmedTargets.length,
    bookings: targets,
  };
}

async function applySingleAdminStatusUpdate({
  booking,
  status,
  depositPaid,
  remainingPaid,
  paymentMethod,
  cancelReason,
  notes,
  actorId,
  now,
  businessDate,
  refundCollected = false,
}) {
  const wasPending = ['PENDING_PAYMENT', 'PENDING_ADMIN_REVIEW', 'DRAFT_LOCKED'].includes(
    booking.status
  );

  if (status === 'CONFIRMED') {
    if (!booking.customerName || !booking.customerPhone) {
      throw new AppError(
        'Customer name and phone are required before confirming a draft lock',
        400
      );
    }
    if (booking.status === 'PENDING_PAYMENT' || booking.status === 'DRAFT_LOCKED') {
      if (booking.lockExpiresAt && booking.lockExpiresAt.getTime() <= now.getTime()) {
        await releaseExpiredLocks(booking.pitch);
        throw new AppError('Booking lock has already expired', 409);
      }
    }

    const prevDepositPaid = booking.depositPaid;
    const prevRemainingPaid = booking.remainingPaid;

    const nextDepositPaid =
      depositPaid !== undefined
        ? roundMoney(depositPaid)
        : booking.depositPaid > 0
          ? booking.depositPaid
          : booking.depositRequired;
    const nextRemainingPaid =
      remainingPaid !== undefined ? roundMoney(remainingPaid) : booking.remainingPaid;

    if (nextDepositPaid < prevDepositPaid || nextRemainingPaid < prevRemainingPaid) {
      throw new AppError(
        'Cannot decrease already-recorded paid amounts; record a REFUND transaction instead',
        400
      );
    }
    if (roundMoney(nextDepositPaid + nextRemainingPaid) > booking.totalAmount) {
      throw new AppError('Total paid amounts cannot exceed booking totalAmount', 400);
    }

    const depositDelta = roundMoney(nextDepositPaid - prevDepositPaid);
    const remainingDelta = roundMoney(nextRemainingPaid - prevRemainingPaid);

    await runAtomic(async (session) => {
      const sessionOpt = session ? { session } : {};
      booking.status = 'CONFIRMED';
      booking.depositPaid = nextDepositPaid;
      booking.remainingPaid = nextRemainingPaid;
      booking.remainingOnSite = roundMoney(
        Math.max(0, booking.totalAmount - nextDepositPaid - nextRemainingPaid)
      );
      booking.lockExpiresAt = undefined;
      booking.draftTokenHash = undefined;
      booking.confirmedAt = booking.confirmedAt || now;
      if (notes !== undefined) booking.notes = notes;
      await booking.save(sessionOpt);

      await BookingSlot.updateMany(
        { booking: booking._id },
        { $set: { status: 'CONFIRMED' }, $unset: { expiresAt: 1 } },
        sessionOpt
      );

      if (depositDelta > 0) {
        const tx = new Transaction({
          type: 'DEPOSIT_MANUAL',
          direction: 'IN',
          amount: depositDelta,
          currency: booking.currency || 'EGP',
          paymentMethod,
          booking: booking._id,
          pitch: booking.pitch,
          source: 'ADMIN',
          actor: actorId,
          businessDate,
          recordedAt: now,
          notes: `Admin confirmed deposit for ${booking.bookingCode}`,
        });
        await tx.save(sessionOpt);
      }

      if (remainingDelta > 0) {
        const tx = new Transaction({
          type: 'REMAINING_COLLECTED',
          direction: 'IN',
          amount: remainingDelta,
          currency: booking.currency || 'EGP',
          paymentMethod,
          booking: booking._id,
          pitch: booking.pitch,
          source: 'ADMIN',
          actor: actorId,
          businessDate,
          recordedAt: now,
          notes: `Admin collected remaining balance for ${booking.bookingCode}`,
        });
        await tx.save(sessionOpt);
      }
    });
  } else if (status === 'CANCELLED' || status === 'NO_SHOW' || status === 'REJECTED') {
    let refundableAmount = 0;
    if ((status === 'CANCELLED' || status === 'REJECTED') && refundCollected) {
      const paidTotal = roundMoney((booking.depositPaid || 0) + (booking.remainingPaid || 0));
      if (paidTotal > 0) {
        const existingRefundsAgg = await Transaction.aggregate([
          { $match: { booking: booking._id, type: 'REFUND', direction: 'OUT' } },
          { $group: { _id: null, total: { $sum: '$amount' } } },
        ]);
        const alreadyRefunded = roundMoney(existingRefundsAgg[0]?.total || 0);
        refundableAmount = roundMoney(Math.max(0, paidTotal - alreadyRefunded));
      }
    }

    await runAtomic(async (session) => {
      const sessionOpt = session ? { session } : {};
      booking.status = status;
      booking.lockExpiresAt = undefined;
      booking.draftTokenHash = undefined;
      booking.cancelledAt = now;
      if (cancelReason !== undefined) booking.cancelReason = cancelReason;
      if (notes !== undefined) booking.notes = notes;
      await booking.save(sessionOpt);

      await BookingSlot.deleteMany({ booking: booking._id }, sessionOpt);

      if (refundableAmount > 0) {
        const refundTx = new Transaction({
          type: 'REFUND',
          direction: 'OUT',
          amount: refundableAmount,
          currency: booking.currency || 'EGP',
          paymentMethod,
          booking: booking._id,
          pitch: booking.pitch,
          source: 'ADMIN',
          actor: actorId,
          businessDate,
          recordedAt: now,
          notes:
            cancelReason?.trim()
              ? `Refund on cancellation (${booking.bookingCode}): ${cancelReason.trim()}`
              : `Auto-refund on admin cancellation for ${booking.bookingCode}`,
        });
        await refundTx.save(sessionOpt);
      }
    });
  } else if (status === 'COMPLETED') {
    if (booking.status !== 'CONFIRMED') {
      throw new AppError('Only CONFIRMED bookings can be marked COMPLETED', 400);
    }

    const prevRemainingPaid = booking.remainingPaid;
    const nextRemainingPaid =
      remainingPaid !== undefined ? roundMoney(remainingPaid) : booking.remainingPaid;

    if (nextRemainingPaid < prevRemainingPaid) {
      throw new AppError(
        'Cannot decrease already-recorded paid amounts; record a REFUND transaction instead',
        400
      );
    }
    if (roundMoney(booking.depositPaid + nextRemainingPaid) > booking.totalAmount) {
      throw new AppError('Total paid amounts cannot exceed booking totalAmount', 400);
    }

    const remainingDelta = roundMoney(nextRemainingPaid - prevRemainingPaid);

    await runAtomic(async (session) => {
      const sessionOpt = session ? { session } : {};
      booking.status = 'COMPLETED';
      booking.remainingPaid = nextRemainingPaid;
      booking.remainingOnSite = roundMoney(
        Math.max(0, booking.totalAmount - booking.depositPaid - nextRemainingPaid)
      );
      if (notes !== undefined) booking.notes = notes;
      await booking.save(sessionOpt);

      if (remainingDelta > 0) {
        const tx = new Transaction({
          type: 'REMAINING_COLLECTED',
          direction: 'IN',
          amount: remainingDelta,
          currency: booking.currency || 'EGP',
          paymentMethod,
          booking: booking._id,
          pitch: booking.pitch,
          source: 'ADMIN',
          actor: actorId,
          businessDate,
          recordedAt: now,
          notes: `Remaining collected on completion for ${booking.bookingCode}`,
        });
        await tx.save(sessionOpt);
      }
    });
  } else {
    throw new AppError(`Unsupported status transition to ${status}`, 400);
  }

  await booking.populate('pitch', 'name slug type surface currency');

  if (wasPending && booking.status === 'CONFIRMED') {
    const rewardRes = await awardBookingLoyaltyPoints(booking).catch((err) => {
      if (!config.isTest) {
        console.error('Loyalty award error:', err.message);
      }
      return null;
    });
    if (rewardRes?.awarded) {
      booking.loyaltyPointsAwarded = true;
      booking.loyaltyPointsAmount = rewardRes.points;
    }
  }

  if (booking.status === 'CANCELLED' || booking.status === 'NO_SHOW' || booking.status === 'REJECTED') {
    await clawbackBookingLoyaltyPoints(booking, actorId).catch((err) => {
      if (!config.isTest) {
        console.error('Loyalty clawback error:', err.message);
      }
    });
  }

  return { booking, wasPending };
}

export async function adminUpdateBookingStatus({
  bookingId,
  status,
  depositPaid,
  remainingPaid,
  paymentMethod = 'CASH',
  cancelReason,
  notes,
  actorId = undefined,
  scope = 'SINGLE',
  refundCollected = false,
}) {
  await releaseExpiredLocks();

  const booking = await Booking.findById(bookingId);
  if (!booking) {
    throw new AppError('Booking not found', 404);
  }

  if (TERMINAL_STATUSES.has(booking.status)) {
    throw new AppError(`Cannot modify a booking with status ${booking.status}`, 409);
  }

  const now = new Date();
  const businessDate = getClubTodayDateString(config.booking.timezone, now);

  if (
    scope === 'UPCOMING_SERIES' &&
    booking.seriesCode &&
    (status === 'CANCELLED' || status === 'NO_SHOW' || status === 'CONFIRMED' || status === 'REJECTED')
  ) {
    const allowedFromStatuses =
      status === 'CONFIRMED' || status === 'REJECTED'
        ? ['PENDING_PAYMENT', 'PENDING_ADMIN_REVIEW', 'DRAFT_LOCKED']
        : ['PENDING_PAYMENT', 'PENDING_ADMIN_REVIEW', 'DRAFT_LOCKED', 'CONFIRMED'];

    const seriesBookings = await Booking.find({
      seriesCode: booking.seriesCode,
      startTime: { $gte: booking.startTime },
      status: { $in: allowedFromStatuses },
    }).sort({ startTime: 1 });

    if (seriesBookings.length === 0 && booking.status === 'CONFIRMED' && status === 'CONFIRMED') {
      throw new AppError('No pending bookings remain in this series', 409);
    }

    const updated = [];
    const newlyConfirmed = [];
    for (const target of seriesBookings) {
      const res = await applySingleAdminStatusUpdate({
        booking: target,
        status,
        depositPaid: target.id === booking.id ? depositPaid : undefined,
        remainingPaid: target.id === booking.id ? remainingPaid : undefined,
        paymentMethod,
        cancelReason,
        notes,
        actorId,
        now,
        businessDate,
        refundCollected,
      });
      updated.push(res.booking);
      if (res.wasPending && res.booking.status === 'CONFIRMED') {
        newlyConfirmed.push(res.booking);
      }
    }

    if (newlyConfirmed.length > 1) {
      await sendSeriesConfirmedAlert(newlyConfirmed).catch((err) => {
        if (!config.isTest) console.error('Telegram Event 1 series alert error:', err.message);
      });
    } else if (newlyConfirmed.length === 1) {
      await sendBookingConfirmedAlert(newlyConfirmed[0]).catch((err) => {
        if (!config.isTest) console.error('Telegram Event 1 alert error:', err.message);
      });
    }

    const primaryUpdated = updated.find((u) => u.id === booking.id) || booking;
    return {
      booking: primaryUpdated,
      updatedBookings: updated,
      updatedCount: updated.length,
    };
  }

  const res = await applySingleAdminStatusUpdate({
    booking,
    status,
    depositPaid,
    remainingPaid,
    paymentMethod,
    cancelReason,
    notes,
    actorId,
    now,
    businessDate,
    refundCollected,
  });

  if (res.wasPending && res.booking.status === 'CONFIRMED') {
    await sendBookingConfirmedAlert(res.booking).catch((err) => {
      if (!config.isTest) {
        console.error('Telegram Event 1 alert error:', err.message);
      }
    });
  }

  return {
    booking: res.booking,
    updatedBookings: [res.booking],
    updatedCount: 1,
  };
}

export async function adminCollectRemainingBalance({
  bookingId,
  markCompleted = false,
  paymentMethod = 'CASH',
  actorId = undefined,
}) {
  const booking = await Booking.findById(bookingId);
  if (!booking) {
    throw new AppError('Booking not found', 404);
  }

  if (booking.status !== 'CONFIRMED' && booking.status !== 'COMPLETED') {
    throw new AppError('Remaining balance can only be collected for confirmed bookings', 400);
  }

  if (booking.remainingOnSite <= 0) {
    throw new AppError('Remaining balance has already been collected', 409);
  }

  const now = new Date();
  const businessDate = getClubTodayDateString(config.booking.timezone, now);
  const collectedAmount = booking.remainingOnSite;

  const transaction = await runAtomic(async (session) => {
    const sessionOpt = session ? { session } : {};

    booking.remainingPaid = roundMoney(booking.remainingPaid + collectedAmount);
    booking.remainingOnSite = 0;

    if (markCompleted && booking.status === 'CONFIRMED') {
      booking.status = 'COMPLETED';
    }

    await booking.save(sessionOpt);

    const tx = new Transaction({
      type: 'REMAINING_COLLECTED',
      direction: 'IN',
      amount: collectedAmount,
      currency: booking.currency || 'EGP',
      paymentMethod,
      booking: booking._id,
      pitch: booking.pitch,
      source: 'ADMIN',
      actor: actorId,
      businessDate,
      recordedAt: now,
      notes: `On-site remaining balance collected for ${booking.bookingCode}`,
    });
    await tx.save(sessionOpt);
    return tx;
  });

  await booking.populate('pitch', 'name slug type surface currency');

  return { booking, collectedAmount, transaction };
}

export async function adminRescheduleBooking({
  bookingId,
  pitchId,
  date,
  startTime,
  durationHours,
  notes,
}) {
  await releaseExpiredLocks();

  const booking = await Booking.findById(bookingId);
  if (!booking) {
    throw new AppError('Booking not found', 404);
  }

  if (
    booking.status !== 'PENDING_PAYMENT' &&
    booking.status !== 'PENDING_ADMIN_REVIEW' &&
    booking.status !== 'CONFIRMED'
  ) {
    throw new AppError(`Cannot reschedule a booking with status ${booking.status}`, 409);
  }

  const targetPitchId = pitchId || booking.pitch.toString();
  const pitch = await Pitch.findOne({ _id: targetPitchId, isActive: true });
  if (!pitch) {
    throw new AppError('Target pitch not found or inactive', 404);
  }

  const targetDate = date || booking.date;
  const targetStartTime = startTime || booking.startTimeLabel;
  const targetDuration = durationHours || booking.durationHours;
  const timeZone = config.booking.timezone;
  const now = new Date();

  const window = resolveSlotWindow(pitch, targetDate, targetStartTime, targetDuration, timeZone);
  if (window.endTime.getTime() <= now.getTime()) {
    throw new AppError('Cannot reschedule a booking to a time slot that has already ended', 400);
  }

  const conflictingSlot = await BookingSlot.findOne({
    pitch: pitch._id,
    slotStart: { $gte: window.startTime, $lt: window.endTime },
    booking: { $ne: booking._id },
    $or: [
      { status: { $in: ['CONFIRMED', 'PENDING_ADMIN_REVIEW'] } },
      { status: { $in: PENDING_HOLD_STATUSES }, expiresAt: { $gt: now } },
    ],
  }).select('_id');

  if (conflictingSlot) {
    throw new AppError('One or more target time slots are already booked', 409);
  }

  const conflictingBooking = await Booking.findOne({
    _id: { $ne: booking._id },
    pitch: pitch._id,
    startTime: { $lt: window.endTime },
    endTime: { $gt: window.startTime },
    $or: [
      { status: { $in: ['CONFIRMED', 'PENDING_ADMIN_REVIEW'] } },
      { status: { $in: PENDING_HOLD_STATUSES }, lockExpiresAt: { $gt: now } },
    ],
  }).select('_id');

  if (conflictingBooking) {
    throw new AppError('One or more target time slots are already booked', 409);
  }

  const platformSettings = await getPlatformSettings();
  const pricing = calculateBookingPricing(pitch, window.slots, platformSettings, {
    isFreeReward: Boolean(booking.isFreeRewardBooking),
    fullPrepayment: Boolean(booking.isFullPrepayment),
  });

  const existingSlots = await BookingSlot.find({ booking: booking._id }).lean();

  await runAtomic(async (session) => {
    const sessionOpt = session ? { session } : {};
    await BookingSlot.deleteMany({ booking: booking._id }, sessionOpt);

    const newSlotDocs = window.slots.map((slot) => ({
      pitch: pitch._id,
      booking: booking._id,
      slotStart: slot.startTime,
      slotEnd: slot.endTime,
      status:
        booking.status === 'CONFIRMED'
          ? 'CONFIRMED'
          : booking.status === 'PENDING_ADMIN_REVIEW'
            ? 'PENDING_ADMIN_REVIEW'
            : 'PENDING_PAYMENT',
      ...(booking.status === 'PENDING_PAYMENT' && booking.lockExpiresAt
        ? { expiresAt: booking.lockExpiresAt }
        : {}),
    }));

    try {
      await BookingSlot.insertMany(newSlotDocs, { ordered: true, ...sessionOpt });
    } catch (err) {
      if (!session && existingSlots.length > 0) {
        await BookingSlot.insertMany(
          existingSlots.map(({ _id: _unused, createdAt: _c, updatedAt: _u, ...rest }) => rest),
          { ordered: false }
        ).catch(() => {});
      }
      if (err.code === 11000 || err.writeErrors?.some((we) => we.code === 11000)) {
        throw new AppError('One or more target time slots are already booked', 409);
      }
      throw err;
    }

    const totalAlreadyPaid = roundMoney((booking.depositPaid || 0) + (booking.remainingPaid || 0));
    booking.pitch = pitch._id;
    booking.date = window.date;
    booking.startHour = window.startHour;
    booking.durationHours = window.durationHours;
    booking.startTime = window.startTime;
    booking.endTime = window.endTime;
    booking.startTimeLabel = window.startTimeLabel;
    booking.endTimeLabel = window.endTimeLabel;
    booking.isNextDay = window.isNextDay;
    booking.currency = pricing.currency;
    booking.slotBreakdown = pricing.slotBreakdown;
    booking.pitchSubtotal = pricing.pitchSubtotal;
    booking.platformFee = pricing.platformFee;
    booking.platformFeeType = pricing.platformFeeType;
    booking.platformFeeValue = pricing.platformFeeValue;
    booking.platformFeeMode = pricing.platformFeeMode;
    booking.clubNetAmount = pricing.clubNetAmount;
    booking.totalAmount = pricing.totalAmount;
    booking.depositRequired = pricing.depositRequired;
    booking.remainingOnSite = roundMoney(Math.max(0, pricing.totalAmount - totalAlreadyPaid));
    booking.reminderSent = false;
    if (notes !== undefined) booking.notes = notes;
    await booking.save(sessionOpt);
  });

  await booking.populate('pitch', 'name slug type surface currency');
  return booking;
}
