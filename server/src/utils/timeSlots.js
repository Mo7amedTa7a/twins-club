import { AppError } from './AppError.js';

export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const START_TIME_REGEX = /^([01]\d|2[0-3]):00$/;

const dtfCache = new Map();

function getFormatter(timeZone) {
  let formatter = dtfCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    dtfCache.set(timeZone, formatter);
  }
  return formatter;
}

function getZonedParts(date, timeZone) {
  const parts = getFormatter(timeZone).formatToParts(date);
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number.parseInt(part.value, 10);
    }
  }
  // Guard against rare environments formatting midnight as 24
  if (map.hour === 24) map.hour = 0;
  return map;
}

export function parseDateString(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_REGEX.test(dateStr)) {
    throw new AppError('Date must be in YYYY-MM-DD format', 400);
  }
  const [year, month, day] = dateStr.split('-').map((n) => Number.parseInt(n, 10));
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new AppError('Invalid calendar date', 400);
  }
  return { year, month, day };
}

export function formatHourLabel(operatingHour) {
  const clockHour = ((operatingHour % 24) + 24) % 24;
  return `${String(clockHour).padStart(2, '0')}:00`;
}

export function zonedWallTimeToUtc(year, month, day, operatingHour, timeZone) {
  const extraDays = Math.floor(operatingHour / 24);
  const clockHour = ((operatingHour % 24) + 24) % 24;

  const baseDate = new Date(Date.UTC(year, month - 1, day + extraDays));
  const targetYear = baseDate.getUTCFullYear();
  const targetMonth = baseDate.getUTCMonth() + 1;
  const targetDay = baseDate.getUTCDate();

  const wallAsUtc = Date.UTC(targetYear, targetMonth - 1, targetDay, clockHour, 0, 0, 0);

  // Two-pass convergence to resolve exact UTC instant cleanly across DST boundaries
  let utcMs = wallAsUtc;
  for (let i = 0; i < 2; i += 1) {
    const zoned = getZonedParts(new Date(utcMs), timeZone);
    const zonedAsUtc = Date.UTC(
      zoned.year,
      zoned.month - 1,
      zoned.day,
      zoned.hour,
      zoned.minute,
      zoned.second,
      0
    );
    const offsetMs = zonedAsUtc - utcMs;
    utcMs = wallAsUtc - offsetMs;
  }

  return new Date(utcMs);
}

export function getClubTodayDateString(timeZone, now = new Date()) {
  const parts = getZonedParts(now, timeZone);
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(
    parts.day
  ).padStart(2, '0')}`;
}

export function diffCalendarDays(fromDateStr, toDateStr) {
  const a = parseDateString(fromDateStr);
  const b = parseDateString(toDateStr);
  const msA = Date.UTC(a.year, a.month - 1, a.day);
  const msB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((msB - msA) / (24 * 60 * 60 * 1000));
}

export function addCalendarDays(dateStr, offsetDays) {
  const { year, month, day } = parseDateString(dateStr);
  const dt = new Date(Date.UTC(year, month - 1, day + offsetDays));
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(
    dt.getUTCMonth() + 1
  ).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function generateOperatingDaySlots(pitch, dateStr, timeZone) {
  const { year, month, day } = parseDateString(dateStr);
  const slots = [];

  for (let hour = pitch.openHour; hour < pitch.closeHour; hour += 1) {
    const startTime = zonedWallTimeToUtc(year, month, day, hour, timeZone);
    const endTime = zonedWallTimeToUtc(year, month, day, hour + 1, timeZone);
    slots.push({
      startHour: hour,
      startTimeLabel: formatHourLabel(hour),
      endTimeLabel: formatHourLabel(hour + 1),
      startTime,
      endTime,
      isNextDay: hour >= 24,
    });
  }

  return slots;
}

export function resolveSlotWindow(pitch, dateStr, startTimeStr, durationHours, timeZone) {
  const { year, month, day } = parseDateString(dateStr);

  if (typeof startTimeStr !== 'string' || !START_TIME_REGEX.test(startTimeStr)) {
    throw new AppError('startTime must be on the hour in HH:00 format (e.g. 16:00)', 400);
  }

  const clockHour = Number.parseInt(startTimeStr.slice(0, 2), 10);
  let startHour;

  if (clockHour >= pitch.openHour && clockHour < Math.min(pitch.closeHour, 24)) {
    startHour = clockHour;
  } else if (pitch.closeHour > 24 && clockHour < pitch.closeHour - 24) {
    startHour = clockHour + 24;
  } else {
    throw new AppError('Selected start time is outside pitch operating hours', 400);
  }

  if (!Number.isInteger(durationHours) || durationHours < 1) {
    throw new AppError('durationHours must be a positive integer', 400);
  }

  if (durationHours > pitch.maxBookingHours) {
    throw new AppError(
      `durationHours cannot exceed ${pitch.maxBookingHours} consecutive hours for this pitch`,
      400
    );
  }

  const endHour = startHour + durationHours;
  if (endHour > pitch.closeHour) {
    throw new AppError('Selected duration extends past pitch closing time', 400);
  }

  const slots = [];
  for (let h = startHour; h < endHour; h += 1) {
    const slotStart = zonedWallTimeToUtc(year, month, day, h, timeZone);
    const slotEnd = zonedWallTimeToUtc(year, month, day, h + 1, timeZone);
    slots.push({
      startHour: h,
      startTimeLabel: formatHourLabel(h),
      endTimeLabel: formatHourLabel(h + 1),
      startTime: slotStart,
      endTime: slotEnd,
      isNextDay: h >= 24,
    });
  }

  return {
    date: dateStr,
    startHour,
    durationHours,
    startTime: slots[0].startTime,
    endTime: slots[slots.length - 1].endTime,
    startTimeLabel: formatHourLabel(startHour),
    endTimeLabel: formatHourLabel(endHour),
    isNextDay: startHour >= 24,
    slots,
  };
}
