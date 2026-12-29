import {
  AppError,
  generateOperatingDaySlots,
  getPlatformSettings,
  hostConfig,
} from '../adapter.js';
import { PS_CONFIG } from '../config.js';
import { PSBooking } from '../models/PSBooking.js';
import { PSBookingSlot } from '../models/PSBookingSlot.js';
import { PSConsole } from '../models/PSConsole.js';
import { releaseExpiredPSLocks } from './psBooking.service.js';

function buildSlugFromNumber(num, type = 'PS5') {
  const prefix = type === 'VIP_ROOM' ? 'vip' : type.toLowerCase();
  return `${prefix}-${num}`;
}

export async function listActiveConsoles() {
  return PSConsole.find({ isActive: true }).sort({ sortOrder: 1, consoleNumber: 1 });
}

export async function listAllConsolesAdmin() {
  return PSConsole.find({}).sort({ sortOrder: 1, consoleNumber: 1 });
}

export async function getConsoleById(consoleId, { includeInactive = false } = {}) {
  const filter = includeInactive
    ? { _id: consoleId }
    : { _id: consoleId, isActive: true };
  const doc = await PSConsole.findOne(filter);
  if (!doc) {
    throw new AppError('لم يتم العثور على جهاز البلايستيشن المطلوب', 404);
  }
  return doc;
}

export async function createConsole(data) {
  const consoleNumber = Number(data.consoleNumber);
  const type = data.type || 'PS5';
  const slug =
    (data.slug && String(data.slug).trim().toLowerCase()) ||
    buildSlugFromNumber(consoleNumber, type);
  const name =
    (data.name && String(data.name).trim()) ||
    (type === 'VIP_ROOM' ? `غرفة VIP ${consoleNumber}` : `جهاز ${consoleNumber} (${type})`);

  try {
    return await PSConsole.create({
      ...data,
      consoleNumber,
      name,
      slug,
      type,
      sortOrder: data.sortOrder ?? consoleNumber,
    });
  } catch (err) {
    if (err.code === 11000) {
      throw new AppError('يوجد جهاز بنفس الرقم أو الاسم أو المعرّف بالفعل', 409);
    }
    throw err;
  }
}

/**
 * Allows Admin to quickly set or expand total PlayStation consoles in one action
 * (e.g. create consoles #1..#N with default pricing/hours without touching existing ones).
 */
export async function bulkProvisionConsoles({
  targetCount,
  type = 'PS5',
  singlePricePerHour = PS_CONFIG.defaultSinglePrice,
  multiPricePerHour = PS_CONFIG.defaultMultiPrice,
  openHour = PS_CONFIG.defaultOpenHour,
  closeHour = PS_CONFIG.defaultCloseHour,
  depositType = PS_CONFIG.defaultDepositType,
  depositValue = PS_CONFIG.defaultDepositValue,
  maxBookingHours = PS_CONFIG.defaultMaxBookingHours,
  specs = 'شاشة 4K • 4 دراعات أصلية',
}) {
  const count = Number.parseInt(targetCount, 10);
  if (Number.isNaN(count) || count < 1 || count > 50) {
    throw new AppError('عدد الأجهزة يجب أن يكون بين 1 و 50', 400);
  }

  const existing = await PSConsole.find({}).sort({ consoleNumber: 1 }).lean();
  const existingNumbers = new Set(existing.map((c) => c.consoleNumber));
  const created = [];

  for (let num = 1; num <= count; num += 1) {
    if (existingNumbers.has(num)) continue;
    const baseName = type === 'VIP_ROOM' ? `غرفة VIP ${num}` : `جهاز ${num}`;
    const baseSlug = `ps-${num}`;
    const doc = await PSConsole.create({
      consoleNumber: num,
      name: baseName,
      slug: baseSlug,
      type,
      specs,
      openHour,
      closeHour,
      singlePricePerHour,
      multiPricePerHour,
      depositType,
      depositValue,
      maxBookingHours,
      isActive: true,
      sortOrder: num,
    });
    created.push(doc);
  }

  // Reactivate existing consoles within 1..count if needed? No — preserve admin's per-console active toggles
  const consoles = await listAllConsolesAdmin();
  return {
    createdCount: created.length,
    totalCount: consoles.length,
    consoles,
  };
}

export async function updateConsole(consoleId, updates) {
  const doc = await PSConsole.findById(consoleId);
  if (!doc) {
    throw new AppError('لم يتم العثور على الجهاز', 404);
  }

  const allowedFields = [
    'consoleNumber',
    'name',
    'slug',
    'type',
    'specs',
    'description',
    'openHour',
    'closeHour',
    'singlePricePerHour',
    'multiPricePerHour',
    'depositType',
    'depositValue',
    'currency',
    'maxBookingHours',
    'isActive',
    'sortOrder',
  ];

  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      doc[field] = updates[field];
    }
  }

  try {
    await doc.save();
    return doc;
  } catch (err) {
    if (err.code === 11000) {
      throw new AppError('يوجد جهاز آخر بنفس الرقم أو الاسم بالفعل', 409);
    }
    throw err;
  }
}

export async function deleteConsole(consoleId) {
  const doc = await PSConsole.findById(consoleId);
  if (!doc) {
    throw new AppError('لم يتم العثور على الجهاز', 404);
  }

  const bookingCount = await PSBooking.countDocuments({ console: doc._id });
  if (bookingCount > 0) {
    throw new AppError(
      'لا يمكن حذف جهاز مرتبط بحجوزات سابقة للحفاظ على السجل المالي. يمكنك تعطيله مؤقتاً (إيقاف التفعيل).',
      409
    );
  }

  await PSBookingSlot.deleteMany({ console: doc._id });
  await doc.deleteOne();
  return { deletedId: doc._id.toString() };
}

export async function getConsoleAvailability(consoleId, dateStr, playMode = 'SINGLE') {
  const psConsole = await getConsoleById(consoleId);
  await releaseExpiredPSLocks(psConsole._id);

  const timeZone = hostConfig.booking.timezone;
  const generated = generateOperatingDaySlots(psConsole, dateStr, timeZone);

  if (generated.length === 0) {
    return {
      console: psConsole,
      date: dateStr,
      timezone: timeZone,
      playMode: playMode === 'MULTI' ? 'MULTI' : 'SINGLE',
      slots: [],
    };
  }

  const windowStart = generated[0].startTime;
  const windowEnd = generated[generated.length - 1].endTime;

  const activeSlots = await PSBookingSlot.find({
    console: psConsole._id,
    slotStart: { $gte: windowStart, $lt: windowEnd },
  }).lean();

  const slotMap = new Map();
  for (const s of activeSlots) {
    slotMap.set(s.slotStart.getTime(), s);
  }

  const nowMs = Date.now();
  const normalizedMode = playMode === 'MULTI' ? 'MULTI' : 'SINGLE';
  const selectedPrice =
    normalizedMode === 'MULTI' ? psConsole.multiPricePerHour : psConsole.singlePricePerHour;

  const slots = generated.map((slot) => {
    const startMs = slot.startTime.getTime();
    const locked = slotMap.get(startMs);

    let status = 'AVAILABLE';
    if (locked) {
      if (locked.status === 'CONFIRMED') {
        status = 'BOOKED';
      } else if (locked.status === 'PENDING_ADMIN_REVIEW') {
        status = 'PENDING_ADMIN_REVIEW';
      } else if (!locked.expiresAt || locked.expiresAt.getTime() > nowMs) {
        status = 'LOCKED';
      }
    } else if (startMs <= nowMs) {
      status = 'PAST';
    }

    return {
      startHour: slot.startHour,
      startTime: slot.startTimeLabel,
      endTime: slot.endTimeLabel,
      startAt: slot.startTime.toISOString(),
      endAt: slot.endTime.toISOString(),
      isNextDay: slot.isNextDay,
      playMode: normalizedMode,
      singlePrice: psConsole.singlePricePerHour,
      multiPrice: psConsole.multiPricePerHour,
      price: selectedPrice,
      currency: psConsole.currency,
      status,
    };
  });

  const settings = await getPlatformSettings();

  return {
    console: psConsole,
    date: dateStr,
    timezone: timeZone,
    playMode: normalizedMode,
    recurringEnabled: settings.psRecurringEnabled !== false,
    slots,
  };
}
