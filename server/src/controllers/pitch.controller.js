import { matchedData } from 'express-validator';
import { config } from '../config/env.js';
import { Booking } from '../models/Booking.js';
import { BookingSlot } from '../models/BookingSlot.js';
import { Pitch } from '../models/Pitch.js';
import {
  previewRecurringAvailability,
  releaseExpiredLocks,
} from '../services/booking.service.js';
import { AppError } from '../utils/AppError.js';
import { catchAsync } from '../utils/catchAsync.js';
import { getSlotPricing } from '../utils/pricing.js';
import {
  diffCalendarDays,
  generateOperatingDaySlots,
  getClubTodayDateString,
  parseDateString,
} from '../utils/timeSlots.js';

function slugify(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function assertPitchInvariants(candidate) {
  if (candidate.closeHour <= candidate.openHour) {
    throw new AppError('closeHour must be greater than openHour', 400);
  }
  if (candidate.closeHour > candidate.openHour + 24) {
    throw new AppError('Operating window cannot exceed 24 hours', 400);
  }
  if (candidate.depositType === 'PERCENTAGE' && candidate.depositValue > 100) {
    throw new AppError('Percentage depositValue cannot exceed 100', 400);
  }
}

export const listPublicPitches = catchAsync(async (_req, res) => {
  const pitches = await Pitch.find({ isActive: true }).sort({ sortOrder: 1, name: 1 });

  res.status(200).json({
    status: 'success',
    data: { pitches },
  });
});

export const getPublicPitch = catchAsync(async (req, res, next) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const pitch = await Pitch.findOne({ _id: id, isActive: true });

  if (!pitch) {
    return next(new AppError('Pitch not found', 404));
  }

  res.status(200).json({
    status: 'success',
    data: { pitch },
  });
});

export const getPitchAvailability = catchAsync(async (req, res, next) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const queryData = matchedData(req, { locations: ['query'] });

  const pitch = await Pitch.findOne({ _id: id, isActive: true });
  if (!pitch) {
    return next(new AppError('Pitch not found', 404));
  }

  const timeZone = config.booking.timezone;
  const todayStr = getClubTodayDateString(timeZone);
  const dateStr = queryData.date || todayStr;
  parseDateString(dateStr);

  const dayDiff = diffCalendarDays(todayStr, dateStr);
  if (dayDiff > config.booking.maxBookingAdvanceDays) {
    return next(
      new AppError(
        `Availability can only be checked up to ${config.booking.maxBookingAdvanceDays} days in advance`,
        400
      )
    );
  }

  // Clean up any expired PENDING_PAYMENT locks for this pitch before reading availability
  await releaseExpiredLocks(pitch._id);

  const rawSlots = generateOperatingDaySlots(pitch, dateStr, timeZone);
  const windowStart = rawSlots[0].startTime;
  const windowEnd = rawSlots[rawSlots.length - 1].endTime;

  // Query only slot occupancy metadata - never expose customer PII on public availability
  const activeSlotLocks = await BookingSlot.find({
    pitch: pitch._id,
    slotStart: { $gte: windowStart, $lt: windowEnd },
  })
    .select('slotStart status expiresAt')
    .lean();

  const lockByStartMs = new Map();
  for (const lock of activeSlotLocks) {
    lockByStartMs.set(lock.slotStart.getTime(), lock);
  }

  const nowMs = Date.now();
  const slots = rawSlots.map((slot) => {
    const { isPeak, price } = getSlotPricing(pitch, slot.startHour);
    const lock = lockByStartMs.get(slot.startTime.getTime());

    let status = 'AVAILABLE';
    let lockExpiresAt;

    if (lock) {
      if (lock.status === 'CONFIRMED') {
        status = 'BOOKED';
      } else if (lock.status === 'PENDING_ADMIN_REVIEW') {
        status = 'PENDING_ADMIN_REVIEW';
      } else if (lock.status === 'DRAFT_LOCKED') {
        status = 'DRAFT_LOCKED';
        lockExpiresAt = lock.expiresAt;
      } else if (lock.status === 'PENDING_PAYMENT') {
        status = 'PENDING_PAYMENT';
        lockExpiresAt = lock.expiresAt;
      }
    } else if (slot.startTime.getTime() <= nowMs) {
      status = 'PAST';
    }

    const item = {
      startHour: slot.startHour,
      startTimeLabel: slot.startTimeLabel,
      endTimeLabel: slot.endTimeLabel,
      startTime: slot.startTime.toISOString(),
      endTime: slot.endTime.toISOString(),
      isNextDay: slot.isNextDay,
      isPeak,
      price,
      status,
    };

    if (lockExpiresAt) {
      item.lockExpiresAt = lockExpiresAt;
    }

    return item;
  });

  res.status(200).json({
    status: 'success',
    data: {
      pitch,
      date: dateStr,
      timezone: timeZone,
      slots,
    },
  });
});

export const getPitchRecurringPreview = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const { date, startTime, durationHours, weeks } = matchedData(req, {
    locations: ['query'],
  });

  const preview = await previewRecurringAvailability({
    pitchId: id,
    date,
    startTime,
    durationHours,
    weeks: weeks || 4,
  });

  res.status(200).json({
    status: 'success',
    data: { preview },
  });
});

export const listAdminPitches = catchAsync(async (_req, res) => {
  const pitches = await Pitch.find().sort({ sortOrder: 1, name: 1 });

  res.status(200).json({
    status: 'success',
    data: { pitches },
  });
});

export const createPitch = catchAsync(async (req, res) => {
  const data = matchedData(req, { locations: ['body'], includeOptionals: false });
  const slug = data.slug || slugify(data.name);

  if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
    throw new AppError('Could not derive a valid slug from name; provide slug explicitly', 400);
  }

  const payload = {
    name: data.name,
    slug,
    type: data.type ?? '5v5',
    surface: data.surface ?? 'Artificial Turf',
    description: data.description,
    openHour: data.openHour ?? 8,
    closeHour: data.closeHour ?? 26,
    nightStartHour: data.nightStartHour ?? 18,
    dayPricePerHour: data.dayPricePerHour,
    nightPricePerHour: data.nightPricePerHour,
    depositType: data.depositType ?? 'PERCENTAGE',
    depositValue: data.depositValue,
    currency: data.currency ?? 'EGP',
    maxBookingHours: data.maxBookingHours ?? 4,
    isActive: data.isActive ?? true,
    sortOrder: data.sortOrder ?? 0,
  };

  assertPitchInvariants(payload);

  const pitch = await Pitch.create(payload);

  res.status(201).json({
    status: 'success',
    data: { pitch },
  });
});

export const updatePitch = catchAsync(async (req, res, next) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const updates = matchedData(req, { locations: ['body'], includeOptionals: false });

  if (Object.keys(updates).length === 0) {
    return next(new AppError('At least one field must be provided to update', 400));
  }

  const pitch = await Pitch.findById(id);
  if (!pitch) {
    return next(new AppError('Pitch not found', 404));
  }

  const allowedFields = [
    'name',
    'slug',
    'type',
    'surface',
    'description',
    'openHour',
    'closeHour',
    'nightStartHour',
    'dayPricePerHour',
    'nightPricePerHour',
    'depositType',
    'depositValue',
    'currency',
    'maxBookingHours',
    'isActive',
    'sortOrder',
  ];

  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      pitch[field] = updates[field];
    }
  }

  assertPitchInvariants(pitch);
  await pitch.save();

  res.status(200).json({
    status: 'success',
    data: { pitch },
  });
});

export const deletePitch = catchAsync(async (req, res, next) => {
  const { id } = matchedData(req, { locations: ['params'] });

  const pitch = await Pitch.findById(id);
  if (!pitch) {
    return next(new AppError('Pitch not found', 404));
  }

  const hasBookings = await Booking.exists({ pitch: pitch._id });
  if (hasBookings) {
    // Preserve historical bookings & financial references by soft-disabling
    pitch.isActive = false;
    await pitch.save();
    return res.status(200).json({
      status: 'success',
      message: 'Pitch has existing bookings and has been deactivated instead of deleted',
      data: { pitch, softDeleted: true },
    });
  }

  await pitch.deleteOne();
  res.status(200).json({
    status: 'success',
    message: 'Pitch deleted',
    data: { deleted: true, id: pitch.id },
  });
});
