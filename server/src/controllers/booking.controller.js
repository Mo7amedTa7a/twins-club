import { matchedData } from 'express-validator';
import { config } from '../config/env.js';
import { Booking } from '../models/Booking.js';
import { LoyaltyReward } from '../models/LoyaltyReward.js';
import { Pitch } from '../models/Pitch.js';
import { getPlatformSettings } from '../models/PlatformSettings.js';
import { User } from '../models/User.js';
import {
  adminCollectRemainingBalance,
  adminRescheduleBooking,
  adminUpdateBookingStatus,
  cancelCustomerPendingBooking,
  cancelCustomerSeriesBookings,
  createBookingWithSlotLock,
  expireCashDraftLock,
  getCashDraftDetails,
  releaseExpiredLocks,
  submitCashPaymentProof,
} from '../services/booking.service.js';
import { AppError } from '../utils/AppError.js';
import { catchAsync } from '../utils/catchAsync.js';
import { getSlotPricing } from '../utils/pricing.js';
import {
  generateOperatingDaySlots,
  getClubTodayDateString,
  parseDateString,
} from '../utils/timeSlots.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatMemberSummary(memberDoc, threshold, rewards = undefined) {
  const obj = typeof memberDoc.toJSON === 'function' ? memberDoc.toJSON() : { ...memberDoc };
  const safeThreshold = Number(threshold || 5000);
  const balance = Number(obj.pointsBalance || 0);
  return {
    ...obj,
    id: obj.id || memberDoc._id?.toString(),
    freeBookingThreshold: safeThreshold,
    progressPercent: Math.min(100, Math.round((balance / safeThreshold) * 100)),
    ...(rewards !== undefined ? { rewards } : {}),
  };
}

function sanitizePublicBooking(bookingDoc) {
  if (!bookingDoc) return null;
  const obj = typeof bookingDoc.toJSON === 'function' ? bookingDoc.toJSON() : { ...bookingDoc };
  delete obj.customerPhone;
  delete obj.customerName;
  delete obj.notes;
  delete obj.createdBy;
  delete obj.paymentProof;
  delete obj.draftTokenHash;
  return obj;
}

export const createDraftLock = catchAsync(async (req, res) => {
  const data = matchedData(req, { locations: ['body'], includeOptionals: false });

  const result = await createBookingWithSlotLock({
    pitchId: data.pitchId,
    date: data.date,
    startTime: data.startTime,
    durationHours: data.durationHours,
    repeatWeeks: data.repeatWeeks,
    skipConflicts: data.skipConflicts,
    paymentMethod: 'WALLET',
    customerName: data.customerName || req.user?.name,
    customerPhone: data.customerPhone || req.user?.phone,
    notes: data.notes,
    userId: req.user?.id,
    clientIp: req.ip,
    mode: 'DRAFT_LOCK',
    source: 'ONLINE',
  });

  res.status(201).json({
    status: 'success',
    data: {
      booking: result.booking,
      bookings: result.bookings,
      series: result.series,
      draftToken: result.draftToken,
      lockExpiresAt: result.lockExpiresAt,
      cashWalletNumber: result.cashWalletNumber,
    },
  });
});

export const getDraftLock = catchAsync(async (req, res) => {
  const { code } = matchedData(req, { locations: ['params'] });
  const draftToken = req.get('x-draft-token') || undefined;

  const data = await getCashDraftDetails({
    code,
    draftToken,
    userId: req.user?.id,
  });

  res.status(200).json({
    status: 'success',
    data,
  });
});

export const expireDraftLock = catchAsync(async (req, res) => {
  const { code } = matchedData(req, { locations: ['params'] });
  const draftToken = req.get('x-draft-token') || undefined;

  const data = await expireCashDraftLock({
    code,
    draftToken,
    userId: req.user?.id,
  });

  res.status(200).json({
    status: 'success',
    data,
  });
});

export const submitCashProof = catchAsync(async (req, res) => {
  const { code } = matchedData(req, { locations: ['params'] });
  const data = matchedData(req, { locations: ['body'], includeOptionals: false });
  const draftToken = data.draftToken || req.get('x-draft-token') || undefined;

  const result = await submitCashPaymentProof({
    code,
    draftToken,
    userId: req.user?.id,
    customerName: data.customerName,
    customerPhone: data.customerPhone,
    senderPhone: data.senderPhone,
    transferReference: data.transferReference,
    fileName: data.fileName,
    notes: data.notes,
    receiptImage: data.receiptImage,
  });

  res.status(200).json({
    status: 'success',
    data: result,
  });
});

export const lockBooking = catchAsync(async (req, res, next) => {
  const data = matchedData(req, { locations: ['body'], includeOptionals: false });

  const customerName = data.customerName || req.user?.name;
  const customerPhone = data.customerPhone || req.user?.phone;

  if (!customerName || !customerPhone) {
    return next(
      new AppError('customerName and customerPhone are required for guest bookings', 400)
    );
  }

  const result = await createBookingWithSlotLock({
    pitchId: data.pitchId,
    date: data.date,
    startTime: data.startTime,
    durationHours: data.durationHours,
    repeatWeeks: data.repeatWeeks,
    skipConflicts: data.skipConflicts,
    paymentMethod: data.paymentMethod,
    customerName,
    customerPhone,
    notes: data.notes,
    userId: req.user?.id,
    clientIp: req.ip,
    mode: 'LOCK',
    source: 'ONLINE',
    rewardCode: data.rewardCode,
  });

  res.status(201).json({
    status: 'success',
    data: result.series
      ? { booking: result.booking, bookings: result.bookings, series: result.series }
      : { booking: result.booking },
  });
});

function buildPhoneCandidates(rawPhone) {
  const clean = String(rawPhone || '').trim();
  if (!clean) return [];
  const set = new Set([clean]);

  // Support Egyptian local (01xxxxxxxxx) and international (+201xxxxxxxxx / 201xxxxxxxxx) interchangeably
  if (/^\+201[0-9]{9}$/.test(clean)) {
    set.add(`0${clean.slice(3)}`);
    set.add(clean.slice(1));
  } else if (/^201[0-9]{9}$/.test(clean)) {
    set.add(`+${clean}`);
    set.add(`0${clean.slice(2)}`);
  } else if (/^01[0-9]{9}$/.test(clean)) {
    set.add(`+2${clean}`);
    set.add(`2${clean}`);
  }

  return Array.from(set);
}

export const lookupBooking = catchAsync(async (req, res, next) => {
  const { bookingCode, customerPhone } = matchedData(req, {
    locations: ['body'],
    includeOptionals: false,
  });
  await releaseExpiredLocks();

  const normalizedCode = typeof bookingCode === 'string' ? bookingCode.trim().toUpperCase() : '';
  const phoneCandidates = buildPhoneCandidates(customerPhone);

  // Phone-only lookup (when user forgets their booking/member code)
  if (!normalizedCode) {
    if (phoneCandidates.length === 0) {
      return next(new AppError('bookingCode or customerPhone is required', 400));
    }

    const member = await User.findOne({ phone: { $in: phoneCandidates } }).select(
      'name phone memberCode pointsBalance lifetimePointsEarned freeBookingsEarned'
    );

    const bookingOrFilters = [{ customerPhone: { $in: phoneCandidates } }];
    if (member) {
      bookingOrFilters.unshift({ user: member._id });
    }

    const [bookings, rewards, settings] = await Promise.all([
      Booking.find({ $or: bookingOrFilters })
        .populate('pitch', 'name slug type surface currency')
        .sort({ startTime: -1 })
        .limit(30),
      member
        ? LoyaltyReward.find({ user: member._id })
            .select('rewardCode status achievedAt claimedAt')
            .sort({ status: -1, achievedAt: -1 })
            .limit(20)
        : Promise.resolve([]),
      member ? getPlatformSettings() : Promise.resolve(null),
    ]);

    if (!member && bookings.length === 0) {
      return next(new AppError('No member profile or bookings found for this phone number', 404));
    }

    const safeBookings = bookings.map(sanitizePublicBooking);
    const safeMember = member
      ? formatMemberSummary(
          {
            id: member.id,
            name: member.name,
            memberCode: member.memberCode,
            pointsBalance: member.pointsBalance,
            lifetimePointsEarned: member.lifetimePointsEarned,
            freeBookingsEarned: member.freeBookingsEarned,
          },
          settings?.freeBookingThreshold,
          rewards
        )
      : null;

    return res.status(200).json({
      status: 'success',
      data: {
        ...(safeMember ? { member: safeMember } : {}),
        booking: safeBookings[0] || null,
        seriesBookings: safeBookings,
      },
    });
  }

  if (normalizedCode.startsWith('TCU-')) {
    const memberFilter = { memberCode: normalizedCode };
    if (customerPhone) memberFilter.phone = customerPhone;

    const member = await User.findOne(memberFilter).select(
      'name phone memberCode pointsBalance lifetimePointsEarned freeBookingsEarned'
    );

    if (!member) {
      return next(new AppError('Member code not found', 404));
    }

    const [memberBookings, rewards, settings] = await Promise.all([
      Booking.find({
        $or: [{ user: member._id }, { customerPhone: member.phone }],
      })
        .populate('pitch', 'name slug type surface currency')
        .sort({ startTime: -1 })
        .limit(30),
      LoyaltyReward.find({ user: member._id })
        .select('rewardCode status achievedAt claimedAt')
        .sort({ status: -1, achievedAt: -1 })
        .limit(20),
      getPlatformSettings(),
    ]);

    const safeBookings = memberBookings.map(sanitizePublicBooking);
    const safeMember = formatMemberSummary(
      {
        id: member.id,
        name: member.name,
        memberCode: member.memberCode,
        pointsBalance: member.pointsBalance,
        lifetimePointsEarned: member.lifetimePointsEarned,
        freeBookingsEarned: member.freeBookingsEarned,
      },
      settings?.freeBookingThreshold,
      rewards
    );

    return res.status(200).json({
      status: 'success',
      data: {
        member: safeMember,
        booking: safeBookings[0] || null,
        seriesBookings: safeBookings,
      },
    });
  }

  if (normalizedCode.startsWith('SER-')) {
    const seriesFilter = { seriesCode: normalizedCode };
    if (customerPhone) seriesFilter.customerPhone = customerPhone;

    const seriesBookings = await Booking.find(seriesFilter)
      .populate('pitch', 'name slug type surface currency')
      .sort({ seriesWeekIndex: 1, startTime: 1 });

    if (seriesBookings.length === 0) {
      return next(new AppError('Booking series not found', 404));
    }

    const safeSeriesBookings = seriesBookings.map(sanitizePublicBooking);
    return res.status(200).json({
      status: 'success',
      data: {
        booking: safeSeriesBookings[0],
        seriesBookings: safeSeriesBookings,
      },
    });
  }

  const bookingFilter = { bookingCode: normalizedCode };
  if (customerPhone) bookingFilter.customerPhone = customerPhone;

  const booking = await Booking.findOne(bookingFilter).populate(
    'pitch',
    'name slug type surface currency'
  );

  if (!booking) {
    return next(new AppError('Booking not found', 404));
  }

  let seriesBookings;
  if (booking.seriesCode) {
    const seriesQuery = { seriesCode: booking.seriesCode };
    if (customerPhone) seriesQuery.customerPhone = customerPhone;

    seriesBookings = await Booking.find(seriesQuery)
      .populate('pitch', 'name slug type surface currency')
      .sort({ seriesWeekIndex: 1, startTime: 1 });
  }

  const safeBooking = sanitizePublicBooking(booking);
  const safeSeries = seriesBookings ? seriesBookings.map(sanitizePublicBooking) : undefined;

  res.status(200).json({
    status: 'success',
    data: {
      booking: safeBooking,
      ...(safeSeries ? { seriesBookings: safeSeries } : {}),
    },
  });
});

export const getMyBookings = catchAsync(async (req, res) => {
  await releaseExpiredLocks();

  const bookings = await Booking.find({ user: req.user.id })
    .populate('pitch', 'name slug type surface currency')
    .sort({ startTime: -1 })
    .limit(100);

  res.status(200).json({
    status: 'success',
    data: { bookings },
  });
});

export const claimBookingToProfile = catchAsync(async (req, res, next) => {
  const { bookingCode } = matchedData(req, { locations: ['body'] });
  const normalizedCode = bookingCode.toUpperCase();
  const userPhone = req.user.phone;

  const filter = normalizedCode.startsWith('SER-')
    ? { seriesCode: normalizedCode, customerPhone: userPhone }
    : { bookingCode: normalizedCode, customerPhone: userPhone };

  const matching = await Booking.find(filter)
    .populate('pitch', 'name slug type surface currency')
    .sort({ startTime: 1 });

  if (matching.length === 0) {
    return next(
      new AppError('No booking matching this code and your account phone was found', 404)
    );
  }

  const ownedByOther = matching.some((b) => b.user && b.user.toString() !== req.user.id);
  if (ownedByOther) {
    return next(new AppError('This booking is already linked to another account', 409));
  }

  const unlinkedIds = matching.filter((b) => !b.user).map((b) => b._id);
  if (unlinkedIds.length > 0) {
    await Booking.updateMany({ _id: { $in: unlinkedIds } }, { $set: { user: req.user.id } });
  }

  res.status(200).json({
    status: 'success',
    data: {
      linkedCount: unlinkedIds.length,
      bookings: matching,
    },
  });
});

export const cancelMyPendingBooking = catchAsync(async (req, res) => {
  const { bookingCode } = matchedData(req, { locations: ['params'] });

  const booking = await cancelCustomerPendingBooking({
    bookingCode,
    userId: req.user.id,
  });

  res.status(200).json({
    status: 'success',
    data: { booking },
  });
});

export const cancelMySeriesBooking = catchAsync(async (req, res) => {
  const { seriesCode } = matchedData(req, { locations: ['params'] });

  const result = await cancelCustomerSeriesBookings({
    seriesCode,
    userId: req.user.id,
  });

  res.status(200).json({
    status: 'success',
    data: result,
  });
});

export const getAdminSchedule = catchAsync(async (req, res) => {
  const queryData = matchedData(req, { locations: ['query'] });
  const timeZone = config.booking.timezone;
  const dateStr = queryData.date || getClubTodayDateString(timeZone);
  parseDateString(dateStr);

  await releaseExpiredLocks();

  const pitches = await Pitch.find({ isActive: true }).sort({ sortOrder: 1, name: 1 });
  const bookings = await Booking.find({
    date: dateStr,
    status: {
      $in: ['DRAFT_LOCKED', 'PENDING_ADMIN_REVIEW', 'PENDING_PAYMENT', 'CONFIRMED', 'COMPLETED'],
    },
  })
    .populate('pitch', 'name slug type')
    .sort({ startTime: 1 });

  const bookingsByPitchId = new Map();
  for (const booking of bookings) {
    const pid = booking.pitch?._id?.toString() || booking.pitch?.toString();
    if (!bookingsByPitchId.has(pid)) {
      bookingsByPitchId.set(pid, []);
    }
    bookingsByPitchId.get(pid).push(booking);
  }

  const nowMs = Date.now();
  const schedule = pitches.map((pitch) => {
    const pitchBookings = bookingsByPitchId.get(pitch.id) || [];
    const rawSlots = generateOperatingDaySlots(pitch, dateStr, timeZone);

    const slots = rawSlots.map((slot) => {
      const { isPeak, price } = getSlotPricing(pitch, slot.startHour);
      const matched = pitchBookings.find(
        (b) => b.startTime.getTime() <= slot.startTime.getTime() && b.endTime.getTime() > slot.startTime.getTime()
      );

      let status = 'AVAILABLE';
      if (matched) {
        status =
          matched.status === 'CONFIRMED' || matched.status === 'COMPLETED'
            ? 'BOOKED'
            : matched.status;
      } else if (slot.startTime.getTime() <= nowMs) {
        status = 'PAST';
      }

      return {
        startHour: slot.startHour,
        startTimeLabel: slot.startTimeLabel,
        endTimeLabel: slot.endTimeLabel,
        startTime: slot.startTime.toISOString(),
        endTime: slot.endTime.toISOString(),
        isNextDay: slot.isNextDay,
        isPeak,
        price,
        status,
        bookingId: matched ? matched.id : null,
      };
    });

    return {
      pitch,
      slots,
      bookings: pitchBookings,
    };
  });

  res.status(200).json({
    status: 'success',
    data: {
      date: dateStr,
      timezone: timeZone,
      schedule,
    },
  });
});

export const listAdminBookings = catchAsync(async (req, res) => {
  const q = matchedData(req, { locations: ['query'] });
  await releaseExpiredLocks();

  const filter = {};
  if (q.date) {
    parseDateString(q.date);
    filter.date = q.date;
  } else if (q.from || q.to) {
    filter.date = {};
    if (q.from) {
      parseDateString(q.from);
      filter.date.$gte = q.from;
    }
    if (q.to) {
      parseDateString(q.to);
      filter.date.$lte = q.to;
    }
  }

  if (q.pitchId) filter.pitch = q.pitchId;
  if (q.status) filter.status = q.status;
  if (q.source) filter.source = q.source;

  let matchedMember = null;
  if (q.search) {
    const trimmedSearch = q.search.trim();
    if (/^TCU-[A-Z0-9]{6}$/i.test(trimmedSearch)) {
      const normalizedCode = trimmedSearch.toUpperCase();
      const memberDoc = await User.findOne({ memberCode: normalizedCode }).select(
        'name phone email role memberCode pointsBalance lifetimePointsEarned freeBookingsEarned createdAt'
      );
      if (memberDoc) {
        const [rewards, settings] = await Promise.all([
          LoyaltyReward.find({ user: memberDoc._id })
            .select('rewardCode status achievedAt claimedAt')
            .sort({ status: -1, achievedAt: -1 })
            .limit(20),
          getPlatformSettings(),
        ]);
        matchedMember = formatMemberSummary(
          memberDoc,
          settings?.freeBookingThreshold,
          rewards
        );
        filter.$or = [{ user: memberDoc._id }, { customerPhone: memberDoc.phone }];
      } else {
        filter._id = null;
      }
    } else {
      const safeRegex = new RegExp(escapeRegex(trimmedSearch), 'i');
      filter.$or = [
        { bookingCode: safeRegex },
        { seriesCode: safeRegex },
        { customerName: safeRegex },
        { customerPhone: safeRegex },
      ];
    }
  }

  let sortObj = { startTime: -1 };
  if (q.sort === 'date_asc') {
    sortObj = { date: 1, startTime: 1 };
  } else if (q.sort === 'date_desc') {
    sortObj = { date: -1, startTime: 1 };
  } else if (q.sort === 'latest') {
    sortObj = { createdAt: -1 };
  }

  const page = q.page || 1;
  const limit = q.limit || 25;
  const skip = (page - 1) * limit;

  const [bookings, total, pendingCount, reviewCount] = await Promise.all([
    Booking.find(filter)
      .populate('pitch', 'name slug type surface currency')
      .sort(sortObj)
      .skip(skip)
      .limit(limit),
    Booking.countDocuments(filter),
    Booking.countDocuments({ status: { $in: ['PENDING_ADMIN_REVIEW', 'PENDING_PAYMENT'] } }),
    Booking.countDocuments({ status: 'PENDING_ADMIN_REVIEW' }),
  ]);

  res.status(200).json({
    status: 'success',
    data: {
      bookings,
      pendingCount,
      reviewCount,
      ...(matchedMember ? { member: matchedMember } : {}),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    },
  });
});

export const getAdminMemberByCode = catchAsync(async (req, res, next) => {
  const { memberCode } = matchedData(req, { locations: ['params'] });
  await releaseExpiredLocks();

  const member = await User.findOne({ memberCode: memberCode.toUpperCase() }).select(
    'name phone email role memberCode isVerified pointsBalance lifetimePointsEarned freeBookingsEarned createdAt'
  );
  if (!member) {
    return next(new AppError('Member with this code was not found', 404));
  }

  const [bookings, rewards, settings] = await Promise.all([
    Booking.find({
      $or: [{ user: member._id }, { customerPhone: member.phone }],
    })
      .populate('pitch', 'name slug type surface currency')
      .sort({ startTime: -1 })
      .limit(100),
    LoyaltyReward.find({ user: member._id })
      .select('rewardCode status achievedAt claimedAt')
      .sort({ status: -1, achievedAt: -1 })
      .limit(30),
    getPlatformSettings(),
  ]);

  res.status(200).json({
    status: 'success',
    data: {
      member: formatMemberSummary(member, settings?.freeBookingThreshold, rewards),
      bookings,
      rewards,
    },
  });
});

export const getAdminBookingById = catchAsync(async (req, res, next) => {
  const { id } = matchedData(req, { locations: ['params'] });
  await releaseExpiredLocks();

  const booking = await Booking.findById(id).populate('pitch', 'name slug type surface currency');
  if (!booking) {
    return next(new AppError('Booking not found', 404));
  }

  res.status(200).json({
    status: 'success',
    data: { booking },
  });
});

export const createAdminManualBooking = catchAsync(async (req, res, next) => {
  const data = matchedData(req, { locations: ['body'], includeOptionals: false });

  let resolvedCustomerName = data.customerName;
  let resolvedCustomerPhone = data.customerPhone;
  let resolvedUserId;

  if (data.memberCode) {
    const member = await User.findOne({ memberCode: data.memberCode.toUpperCase() }).select(
      'name phone memberCode'
    );
    if (!member) {
      return next(new AppError('Member with this code was not found', 404));
    }
    resolvedCustomerName = member.name;
    resolvedCustomerPhone = member.phone;
    resolvedUserId = member._id;
  }

  if (!resolvedCustomerName || !resolvedCustomerPhone) {
    return next(
      new AppError('customerName and customerPhone or a valid memberCode are required', 400)
    );
  }

  const result = await createBookingWithSlotLock({
    pitchId: data.pitchId,
    date: data.date,
    startTime: data.startTime,
    durationHours: data.durationHours,
    repeatWeeks: data.repeatWeeks,
    skipConflicts: data.skipConflicts,
    fullPrepayment: data.fullPrepayment,
    customerName: resolvedCustomerName,
    customerPhone: resolvedCustomerPhone,
    userId: resolvedUserId,
    notes: data.notes,
    createdById: req.user.id,
    mode: 'ADMIN_MANUAL',
    source: data.source || 'ADMIN_WALK_IN',
    initialDepositPaid: data.depositPaid,
    paymentMethod: data.paymentMethod || 'CASH',
  });

  res.status(201).json({
    status: 'success',
    data: result.series
      ? { booking: result.booking, bookings: result.bookings, series: result.series }
      : { booking: result.booking },
  });
});

export const updateAdminBookingStatus = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const bodyData = matchedData(req, { locations: ['body'], includeOptionals: false });

  if (req.user.role === 'staff') {
    const perms = Array.isArray(req.user.staffPermissions) ? req.user.staffPermissions : [];
    const targetStatus = bodyData.status;
    if (
      ['CONFIRMED', 'REJECTED', 'COMPLETED'].includes(targetStatus) &&
      !perms.includes('REVIEW_CASH_PAYMENTS')
    ) {
      throw new AppError('Forbidden: REVIEW_CASH_PAYMENTS permission is required', 403);
    }
    if (
      ['CANCELLED', 'NO_SHOW'].includes(targetStatus) &&
      !perms.includes('CANCEL_RESCHEDULE_BOOKINGS')
    ) {
      throw new AppError('Forbidden: CANCEL_RESCHEDULE_BOOKINGS permission is required', 403);
    }
  }

  const result = await adminUpdateBookingStatus({
    bookingId: id,
    status: bodyData.status,
    depositPaid: bodyData.depositPaid,
    remainingPaid: bodyData.remainingPaid,
    paymentMethod: bodyData.paymentMethod || 'CASH',
    cancelReason: bodyData.cancelReason,
    notes: bodyData.notes,
    scope: bodyData.scope || 'SINGLE',
    refundCollected: Boolean(bodyData.refundCollected),
    actorId: req.user.id,
  });

  res.status(200).json({
    status: 'success',
    data:
      result.updatedCount > 1
        ? {
            booking: result.booking,
            updatedBookings: result.updatedBookings,
            updatedCount: result.updatedCount,
          }
        : { booking: result.booking },
  });
});

export const rescheduleAdminBooking = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const bodyData = matchedData(req, { locations: ['body'], includeOptionals: false });

  const booking = await adminRescheduleBooking({
    bookingId: id,
    pitchId: bodyData.pitchId,
    date: bodyData.date,
    startTime: bodyData.startTime,
    durationHours: bodyData.durationHours,
    notes: bodyData.notes,
    actorId: req.user.id,
  });

  res.status(200).json({
    status: 'success',
    data: { booking },
  });
});

export const collectAdminRemainingBalance = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const bodyData = matchedData(req, { locations: ['body'], includeOptionals: false });

  const { booking, collectedAmount, transaction } = await adminCollectRemainingBalance({
    bookingId: id,
    markCompleted: Boolean(bodyData.markCompleted),
    paymentMethod: bodyData.paymentMethod || 'CASH',
    actorId: req.user.id,
  });

  res.status(200).json({
    status: 'success',
    data: { booking, collectedAmount, transaction },
  });
});
