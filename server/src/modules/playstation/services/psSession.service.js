import crypto from 'node:crypto';
import {
  AppError,
  getClubTodayDateString,
  hostConfig,
  parseDateString,
  roundMoney,
} from '../adapter.js';
import { PS_CONFIG } from '../config.js';
import { PSConsole } from '../models/PSConsole.js';
import { PSSession } from '../models/PSSession.js';
import { PSTransaction } from '../models/PSTransaction.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateSessionCode(dateStr) {
  const compactDate = dateStr.replace(/-/g, '');
  const bytes = crypto.randomBytes(4);
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `PSSN-${compactDate}-${suffix}`;
}

export function roundToStep(value, step = 1) {
  const safeVal = Math.max(0, Number(value || 0));
  if (!step || step <= 0) return roundMoney(safeVal);
  if (step === 1) return Math.round(safeVal);
  return Math.round(safeVal / step) * step;
}

/**
 * Pure calculator for any live or historical PlayStation session (supports Single <-> Multi segment switches).
 */
export function computeSessionBreakdown(sessionDoc, asOfDate = new Date()) {
  const nowMs = asOfDate.getTime();
  const segments = Array.isArray(sessionDoc.segments) ? sessionDoc.segments : [];
  let totalMinutes = 0;
  let rawPlayAmount = 0;

  const evaluatedSegments = segments.map((seg) => {
    const startMs = new Date(seg.startedAt).getTime();
    const endMs = seg.endedAt ? new Date(seg.endedAt).getTime() : Math.max(startMs, nowMs);
    const diffMs = Math.max(0, endMs - startMs);
    const minutes = Math.max(0, diffMs / 60000);
    const amount = roundMoney((minutes / 60) * Number(seg.hourlyRate || 0));
    totalMinutes += minutes;
    rawPlayAmount += amount;

    return {
      playMode: seg.playMode,
      hourlyRate: Number(seg.hourlyRate || 0),
      startedAt: new Date(startMs),
      endedAt: seg.endedAt ? new Date(endMs) : null,
      durationMinutes: Math.round(minutes),
      amount,
    };
  });

  const extras = Array.isArray(sessionDoc.extras) ? sessionDoc.extras : [];
  const extrasAmount = roundMoney(
    extras.reduce((sum, item) => sum + Number(item.totalPrice || 0), 0)
  );
  const playAmount = roundMoney(rawPlayAmount);

  return {
    totalDurationMinutes: Math.max(1, Math.round(totalMinutes)),
    exactMinutes: totalMinutes,
    playAmount,
    extrasAmount,
    rawTotal: roundMoney(playAmount + extrasAmount),
    segments: evaluatedSegments,
  };
}

export async function getLiveConsoleBoard({ date } = {}) {
  const todayDate = date || getClubTodayDateString(hostConfig.booking.timezone);
  parseDateString(todayDate);

  const [consoles, activeSessions, completedToday] = await Promise.all([
    PSConsole.find({}).sort({ sortOrder: 1, consoleNumber: 1 }),
    PSSession.find({ status: 'ACTIVE' })
      .populate('console', 'name consoleNumber type singlePricePerHour multiPricePerHour currency')
      .sort({ startedAt: 1 }),
    PSSession.find({ businessDate: todayDate, status: 'COMPLETED' })
      .populate('console', 'name consoleNumber type')
      .sort({ endedAt: -1 })
      .limit(50),
  ]);

  const activeByConsole = new Map();
  for (const s of activeSessions) {
    const cid = s.console?._id?.toString() || s.console?.toString();
    if (cid) activeByConsole.set(cid, s);
  }

  const now = new Date();
  const board = consoles.map((c) => {
    const active = activeByConsole.get(c.id) || null;
    const liveCalc = active ? computeSessionBreakdown(active, now) : null;
    return {
      console: c,
      activeSession: active
        ? {
            ...active.toJSON(),
            live: liveCalc,
          }
        : null,
    };
  });

  const todaySessionsRevenue = roundMoney(
    completedToday.reduce((sum, s) => sum + Number(s.totalAmount || 0), 0)
  );

  return {
    serverNow: now.toISOString(),
    date: todayDate,
    activeCount: activeSessions.length,
    todayCompletedCount: completedToday.length,
    todaySessionsRevenue,
    board,
    completedSessions: completedToday,
  };
}

export async function startPSSession({
  consoleId,
  playMode = 'SINGLE',
  sessionType = 'OPEN',
  plannedDurationMinutes,
  startedAt,
  customerName,
  customerPhone,
  notes,
  actorId,
}) {
  const psConsole = await PSConsole.findById(consoleId);
  if (!psConsole) {
    throw new AppError('الجهاز غير موجود', 404);
  }

  const existing = await PSSession.findOne({ console: psConsole._id, status: 'ACTIVE' });
  if (existing) {
    throw new AppError(`الجهاز "${psConsole.name}" يعمل بالفعل في جلسة حالية`, 409);
  }

  const mode = playMode === 'MULTI' ? 'MULTI' : 'SINGLE';
  const hourlyRate = roundMoney(
    mode === 'MULTI' ? psConsole.multiPricePerHour : psConsole.singlePricePerHour
  );

  const now = new Date();
  const startDateObj = startedAt ? new Date(startedAt) : now;
  if (Number.isNaN(startDateObj.getTime())) {
    throw new AppError('وقت بداية الجلسة غير صالح', 400);
  }
  if (startDateObj.getTime() > now.getTime() + 5 * 60 * 1000) {
    throw new AppError('لا يمكن تحديد وقت بداية في المستقبل', 400);
  }

  const type = sessionType === 'TIMED' ? 'TIMED' : 'OPEN';
  let plannedMinutes;
  let plannedEndsAt;
  if (type === 'TIMED') {
    plannedMinutes = Number.parseInt(plannedDurationMinutes, 10) || 60;
    if (plannedMinutes < 15 || plannedMinutes > 720) {
      throw new AppError('المدة المحددة يجب أن تكون بين 15 دقيقة و 12 ساعة', 400);
    }
    plannedEndsAt = new Date(startDateObj.getTime() + plannedMinutes * 60 * 1000);
  }

  const businessDate = getClubTodayDateString(hostConfig.booking.timezone, startDateObj);
  const sessionCode = generateSessionCode(businessDate);

  try {
    const created = await PSSession.create({
      sessionCode,
      console: psConsole._id,
      status: 'ACTIVE',
      sessionType: type,
      plannedDurationMinutes: plannedMinutes,
      plannedEndsAt,
      currentPlayMode: mode,
      currentHourlyRate: hourlyRate,
      customerName: customerName?.trim() || 'عميل مباشر',
      customerPhone: customerPhone?.trim() || undefined,
      businessDate,
      startedAt: startDateObj,
      segments: [
        {
          playMode: mode,
          hourlyRate,
          startedAt: startDateObj,
        },
      ],
      currency: psConsole.currency || PS_CONFIG.defaultCurrency,
      startedBy: actorId,
      notes: notes?.trim() || undefined,
    });

    return PSSession.findById(created._id).populate(
      'console',
      'name consoleNumber type singlePricePerHour multiPricePerHour currency'
    );
  } catch (err) {
    if (err.code === 11000) {
      throw new AppError('الجهاز يعمل بالفعل في جلسة نشطة', 409);
    }
    throw err;
  }
}

export async function switchPSSessionMode({ sessionId, playMode }) {
  const session = await PSSession.findById(sessionId).populate('console');
  if (!session) throw new AppError('الجلسة غير موجودة', 404);
  if (session.status !== 'ACTIVE') throw new AppError('الجلسة غير نشطة', 409);

  const nextMode = playMode === 'MULTI' ? 'MULTI' : 'SINGLE';
  if (session.currentPlayMode === nextMode) {
    return session;
  }

  const psConsole = session.console;
  const nextRate = roundMoney(
    nextMode === 'MULTI' ? psConsole.multiPricePerHour : psConsole.singlePricePerHour
  );

  const now = new Date();
  const lastSeg = session.segments[session.segments.length - 1];
  if (lastSeg && !lastSeg.endedAt) {
    const startMs = new Date(lastSeg.startedAt).getTime();
    const minutes = Math.max(0, (now.getTime() - startMs) / 60000);
    lastSeg.endedAt = now;
    lastSeg.durationMinutes = Math.round(minutes);
    lastSeg.amount = roundMoney((minutes / 60) * Number(lastSeg.hourlyRate || 0));
  }

  session.segments.push({
    playMode: nextMode,
    hourlyRate: nextRate,
    startedAt: now,
  });
  session.currentPlayMode = nextMode;
  session.currentHourlyRate = nextRate;
  await session.save();

  return session;
}

export async function extendOrConvertPSSession({ sessionId, addMinutes, convertToOpen }) {
  const session = await PSSession.findById(sessionId).populate(
    'console',
    'name consoleNumber type singlePricePerHour multiPricePerHour currency'
  );
  if (!session) throw new AppError('الجلسة غير موجودة', 404);
  if (session.status !== 'ACTIVE') throw new AppError('الجلسة غير نشطة', 409);

  if (convertToOpen) {
    session.sessionType = 'OPEN';
    session.plannedDurationMinutes = undefined;
    session.plannedEndsAt = undefined;
  } else if (addMinutes) {
    const extra = Number.parseInt(addMinutes, 10);
    if (Number.isNaN(extra) || extra < 15 || extra > 360) {
      throw new AppError('المدة المضافة يجب أن تكون بين 15 و 360 دقيقة', 400);
    }
    const baseEnd = session.plannedEndsAt
      ? Math.max(Date.now(), new Date(session.plannedEndsAt).getTime())
      : Date.now();
    session.sessionType = 'TIMED';
    session.plannedDurationMinutes = (session.plannedDurationMinutes || 0) + extra;
    session.plannedEndsAt = new Date(baseEnd + extra * 60 * 1000);
  }

  await session.save();
  return session;
}

export async function transferPSSessionConsole({ sessionId, targetConsoleId }) {
  const session = await PSSession.findById(sessionId).populate('console');
  if (!session) throw new AppError('الجلسة غير موجودة', 404);
  if (session.status !== 'ACTIVE') throw new AppError('الجلسة غير نشطة', 409);

  if (String(session.console._id) === String(targetConsoleId)) {
    return session;
  }

  const targetConsole = await PSConsole.findById(targetConsoleId);
  if (!targetConsole) throw new AppError('الجهاز المستهدف غير موجود', 404);

  const busy = await PSSession.exists({ console: targetConsole._id, status: 'ACTIVE' });
  if (busy) throw new AppError(`الجهاز "${targetConsole.name}" مشغول حالياً في جلسة أخرى`, 409);

  const now = new Date();
  const nextRate = roundMoney(
    session.currentPlayMode === 'MULTI'
      ? targetConsole.multiPricePerHour
      : targetConsole.singlePricePerHour
  );

  // Close current segment if hourly rate changes across consoles
  if (nextRate !== session.currentHourlyRate) {
    const lastSeg = session.segments[session.segments.length - 1];
    if (lastSeg && !lastSeg.endedAt) {
      const minutes = Math.max(0, (now.getTime() - new Date(lastSeg.startedAt).getTime()) / 60000);
      lastSeg.endedAt = now;
      lastSeg.durationMinutes = Math.round(minutes);
      lastSeg.amount = roundMoney((minutes / 60) * Number(lastSeg.hourlyRate || 0));
    }
    session.segments.push({
      playMode: session.currentPlayMode,
      hourlyRate: nextRate,
      startedAt: now,
    });
    session.currentHourlyRate = nextRate;
  }

  session.console = targetConsole._id;
  await session.save();

  return PSSession.findById(session._id).populate(
    'console',
    'name consoleNumber type singlePricePerHour multiPricePerHour currency'
  );
}

export async function addPSSessionExtra({ sessionId, name, qty = 1, unitPrice }) {
  const session = await PSSession.findById(sessionId);
  if (!session) throw new AppError('الجلسة غير موجودة', 404);
  if (session.status !== 'ACTIVE') throw new AppError('الجلسة غير نشطة', 409);

  const cleanQty = Math.max(1, Number.parseInt(qty, 10) || 1);
  const cleanUnit = roundMoney(Math.max(0, Number(unitPrice || 0)));
  const totalPrice = roundMoney(cleanQty * cleanUnit);

  session.extras.push({
    name: name.trim(),
    qty: cleanQty,
    unitPrice: cleanUnit,
    totalPrice,
  });
  session.extrasAmount = roundMoney(
    session.extras.reduce((sum, item) => sum + Number(item.totalPrice || 0), 0)
  );
  await session.save();

  return PSSession.findById(session._id).populate(
    'console',
    'name consoleNumber type singlePricePerHour multiPricePerHour currency'
  );
}

export async function removePSSessionExtra({ sessionId, extraId }) {
  const session = await PSSession.findById(sessionId);
  if (!session) throw new AppError('الجلسة غير موجودة', 404);
  if (session.status !== 'ACTIVE') throw new AppError('الجلسة غير نشطة', 409);

  session.extras = session.extras.filter((item) => String(item._id) !== String(extraId));
  session.extrasAmount = roundMoney(
    session.extras.reduce((sum, item) => sum + Number(item.totalPrice || 0), 0)
  );
  await session.save();

  return PSSession.findById(session._id).populate(
    'console',
    'name consoleNumber type singlePricePerHour multiPricePerHour currency'
  );
}

export async function checkoutPSSession({
  sessionId,
  endedAt,
  roundingStep = 1,
  discountAmount = 0,
  finalAmountOverride,
  paymentMethod = 'CASH',
  notes,
  actorId,
}) {
  const session = await PSSession.findById(sessionId).populate(
    'console',
    'name consoleNumber type currency'
  );
  if (!session) throw new AppError('الجلسة غير موجودة', 404);
  if (session.status !== 'ACTIVE') throw new AppError('تم إغلاق هذه الجلسة بالفعل', 409);

  const endDateObj = endedAt ? new Date(endedAt) : new Date();
  if (Number.isNaN(endDateObj.getTime())) {
    throw new AppError('وقت الإنهاء غير صالح', 400);
  }
  if (endDateObj.getTime() < new Date(session.startedAt).getTime()) {
    throw new AppError('وقت الخروج لا يمكن أن يكون قبل وقت الدخول', 400);
  }

  // Finalize open segment cleanly
  const lastSeg = session.segments[session.segments.length - 1];
  if (lastSeg && !lastSeg.endedAt) {
    const startMs = new Date(lastSeg.startedAt).getTime();
    const minutes = Math.max(0, (endDateObj.getTime() - startMs) / 60000);
    lastSeg.endedAt = endDateObj;
    lastSeg.durationMinutes = Math.round(minutes);
    lastSeg.amount = roundMoney((minutes / 60) * Number(lastSeg.hourlyRate || 0));
  }

  const calc = computeSessionBreakdown(session, endDateObj);
  const roundedPlay = roundToStep(calc.playAmount, Number(roundingStep) || 0);
  const discount = roundMoney(Math.max(0, Number(discountAmount || 0)));
  const computedTotal = roundMoney(Math.max(0, roundedPlay + calc.extrasAmount - discount));
  const totalAmount =
    finalAmountOverride !== undefined && finalAmountOverride !== null && finalAmountOverride !== ''
      ? roundMoney(Math.max(0, Number(finalAmountOverride)))
      : computedTotal;

  session.status = 'COMPLETED';
  session.endedAt = endDateObj;
  session.totalDurationMinutes = calc.totalDurationMinutes;
  session.playAmount = roundedPlay;
  session.extrasAmount = calc.extrasAmount;
  session.discountAmount = discount;
  session.totalAmount = totalAmount;
  session.paymentMethod = paymentMethod || 'CASH';
  session.closedBy = actorId;
  if (notes) session.notes = notes.trim();
  await session.save();

  const todayDate = getClubTodayDateString(hostConfig.booking.timezone, endDateObj);
  let transaction = null;
  if (totalAmount > 0) {
    transaction = await PSTransaction.create({
      type: 'SESSION_COLLECTED',
      direction: 'IN',
      amount: totalAmount,
      currency: session.currency || PS_CONFIG.defaultCurrency,
      paymentMethod: paymentMethod || 'CASH',
      session: session._id,
      console: session.console?._id || session.console,
      source: 'ADMIN',
      actor: actorId,
      businessDate: todayDate,
      notes: `حساب وقت مباشر (${session.totalDurationMinutes} دقيقة) — ${session.console?.name || ''} (${session.sessionCode})`,
    });
  }

  return { session, transaction };
}

export async function cancelPSSession({ sessionId, reason, actorId }) {
  const session = await PSSession.findById(sessionId);
  if (!session) throw new AppError('الجلسة غير موجودة', 404);
  if (session.status !== 'ACTIVE') throw new AppError('يمكن إلغاء الجلسات النشطة فقط', 409);

  session.status = 'CANCELLED';
  session.endedAt = new Date();
  session.closedBy = actorId;
  if (reason) session.notes = reason.trim();
  await session.save();
  return session;
}

/**
 * Quick manual start-to-end session calculator & recorder (when players already played and cashier enters start & end times).
 */
export async function recordQuickCalculatedSession({
  consoleId,
  playMode = 'SINGLE',
  startedAt,
  endedAt,
  roundingStep = 1,
  extrasAmount = 0,
  discountAmount = 0,
  finalAmountOverride,
  paymentMethod = 'CASH',
  customerName,
  notes,
  actorId,
}) {
  const psConsole = await PSConsole.findById(consoleId);
  if (!psConsole) throw new AppError('الجهاز غير موجود', 404);

  const startObj = new Date(startedAt);
  const endObj = new Date(endedAt);
  if (Number.isNaN(startObj.getTime()) || Number.isNaN(endObj.getTime())) {
    throw new AppError('يرجى إدخال وقت دخول وخروج صالح', 400);
  }
  if (endObj.getTime() <= startObj.getTime()) {
    throw new AppError('وقت الخروج يجب أن يكون بعد وقت الدخول', 400);
  }

  const minutes = (endObj.getTime() - startObj.getTime()) / 60000;
  if (minutes > 24 * 60) {
    throw new AppError('المدة لا يمكن أن تتجاوز 24 ساعة', 400);
  }

  const mode = playMode === 'MULTI' ? 'MULTI' : 'SINGLE';
  const hourlyRate = roundMoney(
    mode === 'MULTI' ? psConsole.multiPricePerHour : psConsole.singlePricePerHour
  );
  const rawPlay = roundMoney((minutes / 60) * hourlyRate);
  const roundedPlay = roundToStep(rawPlay, Number(roundingStep) || 0);
  const extras = roundMoney(Math.max(0, Number(extrasAmount || 0)));
  const discount = roundMoney(Math.max(0, Number(discountAmount || 0)));
  const computedTotal = roundMoney(Math.max(0, roundedPlay + extras - discount));
  const totalAmount =
    finalAmountOverride !== undefined && finalAmountOverride !== null && finalAmountOverride !== ''
      ? roundMoney(Math.max(0, Number(finalAmountOverride)))
      : computedTotal;

  const businessDate = getClubTodayDateString(hostConfig.booking.timezone, endObj);
  const sessionCode = generateSessionCode(businessDate);

  const session = await PSSession.create({
    sessionCode,
    console: psConsole._id,
    status: 'COMPLETED',
    sessionType: 'OPEN',
    currentPlayMode: mode,
    currentHourlyRate: hourlyRate,
    customerName: customerName?.trim() || 'عميل مباشر',
    businessDate,
    startedAt: startObj,
    endedAt: endObj,
    totalDurationMinutes: Math.max(1, Math.round(minutes)),
    segments: [
      {
        playMode: mode,
        hourlyRate,
        startedAt: startObj,
        endedAt: endObj,
        durationMinutes: Math.max(1, Math.round(minutes)),
        amount: rawPlay,
      },
    ],
    playAmount: roundedPlay,
    extrasAmount: extras,
    discountAmount: discount,
    totalAmount,
    currency: psConsole.currency || PS_CONFIG.defaultCurrency,
    paymentMethod: paymentMethod || 'CASH',
    startedBy: actorId,
    closedBy: actorId,
    notes: notes?.trim() || undefined,
  });

  let transaction = null;
  if (totalAmount > 0) {
    transaction = await PSTransaction.create({
      type: 'SESSION_COLLECTED',
      direction: 'IN',
      amount: totalAmount,
      currency: session.currency,
      paymentMethod: paymentMethod || 'CASH',
      session: session._id,
      console: psConsole._id,
      source: 'ADMIN',
      actor: actorId,
      businessDate,
      notes: `حساب وقت سريع (${session.totalDurationMinutes} دقيقة) — ${psConsole.name} (${sessionCode})`,
    });
  }

  const populated = await PSSession.findById(session._id).populate(
    'console',
    'name consoleNumber type'
  );
  return { session: populated, transaction };
}
