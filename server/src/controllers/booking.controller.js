import { matchedData } from 'express-validator';
import { config } from '../config/env.js';
import { Booking } from '../models/Booking.js';
import { Pitch } from '../models/Pitch.js';
import {
  adminCollectRemainingBalance,
  adminUpdateBookingStatus,
  cancelCustomerPendingBooking,
  cancelCustomerSeriesBookings,
  createBookingWithSlotLock,
  releaseExpiredLocks,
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

export const lookupBooking = catchAsync(async (req, res, next) => {
  const { bookingCode, customerPhone } = matchedData(req, { locations: ['body'] });
  await releaseExpiredLocks();

  const normalizedCode = bookingCode.toUpperCase();
  if (normalizedCode.startsWith('SER-')) {
    const seriesBookings = await Booking.find({
      seriesCode: normalizedCode,
      customerPhone,
    })
      .populate('pitch', 'name slug type surface currency')
      .sort({ seriesWeekIndex: 1, startTime: 1 });

    if (seriesBookings.length === 0) {
      return next(new AppError('Booking series not found', 404));
    }

    return res.status(200).json({
      status: 'success',
      data: {
        booking: seriesBookings[0],
        seriesBookings,
      },
    });
  }

  const booking = await Booking.findOne({
    bookingCode: normalizedCode,
    customerPhone,
  }).populate('pitch', 'name slug type surface currency');

  if (!booking) {
    return next(new AppError('Booking not found', 404));
  }

  let seriesBookings;
  if (booking.seriesCode) {
    seriesBookings = await Booking.find({
      seriesCode: booking.seriesCode,
      customerPhone,
    })
      .populate('pitch', 'name slug type surface currency')
      .sort({ seriesWeekIndex: 1, startTime: 1 });
  }

  res.status(200).json({
    status: 'success',
    data: {
      booking,
      ...(seriesBookings ? { seriesBookings } : {}),
    },
  });
});

export const getMyBookings = catchAsync(async (req, res) => {
  await releaseExpiredLocks();

  const bookings = await Booking.find({ user: req.user.id })
    .populate('pitch', 'name slug type surface currency')
    .sort({ startTime: -1 })
    .limit(50);

  res.status(200).json({
    status: 'success',
    data: { bookings },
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
    status: { $in: ['PENDING_PAYMENT', 'CONFIRMED', 'COMPLETED'] },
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
        status = matched.status === 'PENDING_PAYMENT' ? 'PENDING_PAYMENT' : 'BOOKED';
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

  if (q.search) {
    const safeRegex = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [
      { bookingCode: safeRegex },
      { customerName: safeRegex },
      { customerPhone: safeRegex },
    ];
  }

  const page = q.page || 1;
  const limit = q.limit || 25;
  const skip = (page - 1) * limit;

  const [bookings, total] = await Promise.all([
    Booking.find(filter)
      .populate('pitch', 'name slug type surface currency')
      .sort({ startTime: -1 })
      .skip(skip)
      .limit(limit),
    Booking.countDocuments(filter),
  ]);

  res.status(200).json({
    status: 'success',
    data: {
      bookings,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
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

export const createAdminManualBooking = catchAsync(async (req, res) => {
  const data = matchedData(req, { locations: ['body'], includeOptionals: false });

  const result = await createBookingWithSlotLock({
    pitchId: data.pitchId,
    date: data.date,
    startTime: data.startTime,
    durationHours: data.durationHours,
    repeatWeeks: data.repeatWeeks,
    skipConflicts: data.skipConflicts,
    fullPrepayment: data.fullPrepayment,
    customerName: data.customerName,
    customerPhone: data.customerPhone,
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

  const result = await adminUpdateBookingStatus({
    bookingId: id,
    status: bodyData.status,
    depositPaid: bodyData.depositPaid,
    remainingPaid: bodyData.remainingPaid,
    paymentMethod: bodyData.paymentMethod || 'CASH',
    cancelReason: bodyData.cancelReason,
    notes: bodyData.notes,
    scope: bodyData.scope || 'SINGLE',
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
