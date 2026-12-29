import mongoose from 'mongoose';
import {
  AppError,
  getClubTodayDateString,
  hostConfig,
  parseDateString,
  roundMoney,
} from '../adapter.js';
import { PS_CONFIG } from '../config.js';
import { PSBooking } from '../models/PSBooking.js';
import { PSConsole } from '../models/PSConsole.js';
import { PSExpense } from '../models/PSExpense.js';
import { PSTransaction } from '../models/PSTransaction.js';

function buildDateMatch(field, from, to) {
  if (!from && !to) return {};
  const range = {};
  if (from) {
    parseDateString(from);
    range.$gte = from;
  }
  if (to) {
    parseDateString(to);
    range.$lte = to;
  }
  return { [field]: range };
}

export async function getAdminPSKpiSummary() {
  const todayDate = getClubTodayDateString(hostConfig.booking.timezone);
  const monthPrefix = todayDate.slice(0, 7);
  const monthStart = `${monthPrefix}-01`;
  const monthEnd = `${monthPrefix}-31`;

  const [todayBookingAgg, todayTxAgg, monthTxAgg, monthExpAgg, consolesCount] = await Promise.all([
    PSBooking.aggregate([
      {
        $match: {
          date: todayDate,
          status: { $in: ['CONFIRMED', 'COMPLETED'] },
        },
      },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          pendingRemaining: { $sum: '$remainingOnSite' },
        },
      },
    ]),
    PSTransaction.aggregate([
      { $match: { businessDate: todayDate } },
      { $group: { _id: '$direction', total: { $sum: '$amount' } } },
    ]),
    PSTransaction.aggregate([
      { $match: { businessDate: { $gte: monthStart, $lte: monthEnd } } },
      { $group: { _id: '$direction', total: { $sum: '$amount' } } },
    ]),
    PSExpense.aggregate([
      {
        $match: {
          isVoided: false,
          expenseDate: { $gte: monthStart, $lte: monthEnd },
        },
      },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    PSConsole.countDocuments({ isActive: true }),
  ]);

  const toNet = (rows) => {
    let incoming = 0;
    let outgoing = 0;
    for (const row of rows) {
      if (row._id === 'IN') incoming += row.total;
      if (row._id === 'OUT') outgoing += row.total;
    }
    return roundMoney(incoming - outgoing);
  };

  const todayBookingsCount = todayBookingAgg[0]?.count || 0;
  const todayPendingRemaining = roundMoney(todayBookingAgg[0]?.pendingRemaining || 0);
  const todayCollected = toNet(todayTxAgg);
  const monthlyRevenue = toNet(monthTxAgg);
  const monthlyExpenses = roundMoney(monthExpAgg[0]?.total || 0);
  const monthlyNetProfit = roundMoney(monthlyRevenue - monthlyExpenses);

  return {
    todayDate,
    month: monthPrefix,
    currency: PS_CONFIG.defaultCurrency,
    activeConsolesCount: consolesCount,
    todayBookingsCount,
    todayCollected,
    todayPendingRemaining,
    monthlyRevenue,
    monthlyExpenses,
    monthlyNetProfit,
  };
}

export async function getPSFinanceSummary({ from, to, consoleId, paymentMethod }) {
  const txMatch = { ...buildDateMatch('businessDate', from, to) };
  const expMatch = { isVoided: false, ...buildDateMatch('expenseDate', from, to) };

  if (consoleId) {
    const objId = new mongoose.Types.ObjectId(consoleId);
    txMatch.console = objId;
    expMatch.console = objId;
  }
  if (paymentMethod) {
    txMatch.paymentMethod = paymentMethod;
    expMatch.paymentMethod = paymentMethod;
  }

  const [txDaily, expDaily, byConsoleAgg] = await Promise.all([
    PSTransaction.aggregate([
      { $match: txMatch },
      {
        $group: {
          _id: '$businessDate',
          deposits: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$direction', 'IN'] },
                    { $in: ['$type', ['DEPOSIT_ONLINE', 'DEPOSIT_MANUAL']] },
                  ],
                },
                '$amount',
                0,
              ],
            },
          },
          remainingCollected: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$direction', 'IN'] },
                    { $eq: ['$type', 'REMAINING_COLLECTED'] },
                  ],
                },
                '$amount',
                0,
              ],
            },
          },
          sessionsCollected: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$direction', 'IN'] },
                    { $eq: ['$type', 'SESSION_COLLECTED'] },
                  ],
                },
                '$amount',
                0,
              ],
            },
          },
          totalIn: { $sum: { $cond: [{ $eq: ['$direction', 'IN'] }, '$amount', 0] } },
          refunds: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$direction', 'OUT'] },
                    { $eq: ['$type', 'REFUND'] },
                  ],
                },
                '$amount',
                0,
              ],
            },
          },
          totalOut: { $sum: { $cond: [{ $eq: ['$direction', 'OUT'] }, '$amount', 0] } },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    PSExpense.aggregate([
      { $match: expMatch },
      { $group: { _id: '$expenseDate', expenses: { $sum: '$amount' } } },
      { $sort: { _id: 1 } },
    ]),
    PSTransaction.aggregate([
      { $match: txMatch },
      {
        $group: {
          _id: '$console',
          totalIn: { $sum: { $cond: [{ $eq: ['$direction', 'IN'] }, '$amount', 0] } },
          totalOut: { $sum: { $cond: [{ $eq: ['$direction', 'OUT'] }, '$amount', 0] } },
          txCount: { $sum: 1 },
        },
      },
      {
        $lookup: {
          from: 'psconsoles',
          localField: '_id',
          foreignField: '_id',
          as: 'consoleDoc',
        },
      },
      {
        $project: {
          consoleId: { $cond: [{ $ifNull: ['$_id', false] }, { $toString: '$_id' }, null] },
          consoleName: { $ifNull: [{ $arrayElemAt: ['$consoleDoc.name', 0] }, 'عام'] },
          netRevenue: { $subtract: ['$totalIn', '$totalOut'] },
          txCount: 1,
        },
      },
      { $sort: { netRevenue: -1 } },
    ]),
  ]);

  const dailyMap = new Map();
  for (const row of txDaily) {
    dailyMap.set(row._id, {
      date: row._id,
      deposits: roundMoney(row.deposits),
      remainingCollected: roundMoney(row.remainingCollected),
      sessionsCollected: roundMoney(row.sessionsCollected || 0),
      totalIn: roundMoney(row.totalIn),
      refunds: roundMoney(row.refunds),
      totalOut: roundMoney(row.totalOut),
      netRevenue: roundMoney(row.totalIn - row.totalOut),
      expenses: 0,
      netProfit: roundMoney(row.totalIn - row.totalOut),
    });
  }

  for (const row of expDaily) {
    const existing = dailyMap.get(row._id) || {
      date: row._id,
      deposits: 0,
      remainingCollected: 0,
      sessionsCollected: 0,
      totalIn: 0,
      refunds: 0,
      totalOut: 0,
      netRevenue: 0,
      expenses: 0,
      netProfit: 0,
    };
    existing.expenses = roundMoney(row.expenses);
    existing.netProfit = roundMoney(existing.netRevenue - existing.expenses);
    dailyMap.set(row._id, existing);
  }

  const daily = [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date));
  const totals = daily.reduce(
    (acc, d) => {
      acc.deposits = roundMoney(acc.deposits + d.deposits);
      acc.remainingCollected = roundMoney(acc.remainingCollected + d.remainingCollected);
      acc.sessionsCollected = roundMoney(acc.sessionsCollected + (d.sessionsCollected || 0));
      acc.totalIn = roundMoney(acc.totalIn + d.totalIn);
      acc.refunds = roundMoney(acc.refunds + d.refunds);
      acc.totalOut = roundMoney(acc.totalOut + d.totalOut);
      acc.netRevenue = roundMoney(acc.netRevenue + d.netRevenue);
      acc.expenses = roundMoney(acc.expenses + d.expenses);
      acc.netProfit = roundMoney(acc.netProfit + d.netProfit);
      return acc;
    },
    {
      deposits: 0,
      remainingCollected: 0,
      sessionsCollected: 0,
      totalIn: 0,
      refunds: 0,
      totalOut: 0,
      netRevenue: 0,
      expenses: 0,
      netProfit: 0,
    }
  );

  return {
    currency: PS_CONFIG.defaultCurrency,
    totals,
    daily,
    byConsole: byConsoleAgg.map((c) => ({
      ...c,
      netRevenue: roundMoney(c.netRevenue),
    })),
  };
}

export async function listPSTransactions({
  from,
  to,
  consoleId,
  type,
  paymentMethod,
  page = 1,
  limit = 50,
}) {
  const filter = { ...buildDateMatch('businessDate', from, to) };
  if (consoleId) filter.console = consoleId;
  if (type) filter.type = type;
  if (paymentMethod) filter.paymentMethod = paymentMethod;

  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);

  const [transactions, total] = await Promise.all([
    PSTransaction.find(filter)
      .populate('console', 'name consoleNumber type')
      .populate('booking', 'bookingCode customerName date startTimeLabel endTimeLabel playMode')
      .populate('actor', 'name role')
      .sort({ recordedAt: -1, createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit),
    PSTransaction.countDocuments(filter),
  ]);

  return {
    transactions,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      pages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

export async function recordPSRefund({ bookingId, amount, paymentMethod = 'CASH', notes, actorId }) {
  const booking = await PSBooking.findById(bookingId);
  if (!booking) {
    throw new AppError('لم يتم العثور على حجز البلايستيشن', 404);
  }

  const paidTotal = roundMoney((booking.depositPaid || 0) + (booking.remainingPaid || 0));
  const priorRefunds = await PSTransaction.aggregate([
    { $match: { booking: booking._id, type: 'REFUND', direction: 'OUT' } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  const alreadyRefunded = roundMoney(priorRefunds[0]?.total || 0);
  const refundable = roundMoney(Math.max(0, paidTotal - alreadyRefunded));

  if (amount > refundable) {
    throw new AppError(`المبلغ المتاح للاسترداد هو ${refundable} ${booking.currency} فقط`, 400);
  }

  const todayDate = getClubTodayDateString(hostConfig.booking.timezone);
  const tx = await PSTransaction.create({
    type: 'REFUND',
    direction: 'OUT',
    amount: roundMoney(amount),
    currency: booking.currency || PS_CONFIG.defaultCurrency,
    paymentMethod,
    booking: booking._id,
    console: booking.console,
    source: 'ADMIN',
    actor: actorId,
    businessDate: todayDate,
    notes: notes || `استرداد لحجز البلايستيشن ${booking.bookingCode}`,
  });

  return tx;
}

export async function listPSExpenses({
  from,
  to,
  consoleId,
  category,
  includeVoided = false,
  page = 1,
  limit = 50,
}) {
  const filter = { ...buildDateMatch('expenseDate', from, to) };
  if (!includeVoided) filter.isVoided = false;
  if (consoleId) filter.console = consoleId;
  if (category) filter.category = category;

  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);

  const [expenses, total] = await Promise.all([
    PSExpense.find(filter)
      .populate('console', 'name consoleNumber')
      .populate('recordedBy', 'name role')
      .sort({ expenseDate: -1, createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit),
    PSExpense.countDocuments(filter),
  ]);

  return {
    expenses,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      pages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

export async function createPSExpense({
  title,
  category,
  amount,
  consoleId,
  paymentMethod = 'CASH',
  expenseDate,
  notes,
  actorId,
}) {
  if (consoleId) {
    const exists = await PSConsole.exists({ _id: consoleId });
    if (!exists) throw new AppError('الجهاز المحدد غير موجود', 404);
  }
  const safeDate = expenseDate || getClubTodayDateString(hostConfig.booking.timezone);
  parseDateString(safeDate);

  return PSExpense.create({
    title,
    category,
    amount: roundMoney(amount),
    currency: PS_CONFIG.defaultCurrency,
    console: consoleId || undefined,
    paymentMethod,
    expenseDate: safeDate,
    recordedBy: actorId,
    notes,
  });
}

export async function voidPSExpense({ expenseId, voidReason, actorId }) {
  const doc = await PSExpense.findById(expenseId);
  if (!doc) throw new AppError('المصروف غير موجود', 404);
  if (doc.isVoided) throw new AppError('تم إلغاء هذا المصروف بالفعل', 409);

  doc.isVoided = true;
  doc.voidedAt = new Date();
  doc.voidReason = voidReason || 'إلغاء بواسطة الإدارة';
  doc.voidedBy = actorId;
  await doc.save();
  return doc;
}
