import mongoose from 'mongoose';
import { config } from '../config/env.js';
import { Booking } from '../models/Booking.js';
import { Expense } from '../models/Expense.js';
import { Pitch } from '../models/Pitch.js';
import { Transaction } from '../models/Transaction.js';
import { AppError } from '../utils/AppError.js';
import { roundMoney } from '../utils/pricing.js';
import { getClubTodayDateString, parseDateString } from '../utils/timeSlots.js';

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

export async function getAdminKpiSummary() {
  const todayDate = getClubTodayDateString(config.booking.timezone);
  const monthPrefix = todayDate.slice(0, 7);
  const monthStart = `${monthPrefix}-01`;
  const monthEnd = `${monthPrefix}-31`;

  const [todayBookingAgg, todayTxAgg, monthTxAgg, monthExpAgg] = await Promise.all([
    Booking.aggregate([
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
    Transaction.aggregate([
      { $match: { businessDate: todayDate } },
      {
        $group: {
          _id: '$direction',
          total: { $sum: '$amount' },
        },
      },
    ]),
    Transaction.aggregate([
      { $match: { businessDate: { $gte: monthStart, $lte: monthEnd } } },
      {
        $group: {
          _id: '$direction',
          total: { $sum: '$amount' },
        },
      },
    ]),
    Expense.aggregate([
      {
        $match: {
          isVoided: false,
          expenseDate: { $gte: monthStart, $lte: monthEnd },
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: '$amount' },
        },
      },
    ]),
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
    currency: 'EGP',
    todayBookingsCount,
    todayCollected,
    todayPendingRemaining,
    monthlyRevenue,
    monthlyExpenses,
    monthlyNetProfit,
  };
}

export async function getFinanceSummary({ from, to, pitchId, paymentMethod }) {
  const txMatch = {
    ...buildDateMatch('businessDate', from, to),
  };
  const expMatch = {
    isVoided: false,
    ...buildDateMatch('expenseDate', from, to),
  };

  if (pitchId) {
    const pitchObjId = new mongoose.Types.ObjectId(pitchId);
    txMatch.pitch = pitchObjId;
    expMatch.pitch = pitchObjId;
  }
  if (paymentMethod) {
    txMatch.paymentMethod = paymentMethod;
    expMatch.paymentMethod = paymentMethod;
  }

  const [txDaily, expDaily] = await Promise.all([
    Transaction.aggregate([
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
          totalIn: {
            $sum: {
              $cond: [{ $eq: ['$direction', 'IN'] }, '$amount', 0],
            },
          },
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
          totalOut: {
            $sum: {
              $cond: [{ $eq: ['$direction', 'OUT'] }, '$amount', 0],
            },
          },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Expense.aggregate([
      { $match: expMatch },
      {
        $group: {
          _id: '$expenseDate',
          expenses: { $sum: '$amount' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  const byDate = new Map();

  for (const row of txDaily) {
    const revenue = roundMoney(row.totalIn - row.totalOut);
    byDate.set(row._id, {
      date: row._id,
      deposits: roundMoney(row.deposits),
      remainingCollected: roundMoney(row.remainingCollected),
      refunds: roundMoney(row.refunds),
      revenue,
      expenses: 0,
      netProfit: revenue,
    });
  }

  for (const row of expDaily) {
    const existing = byDate.get(row._id) || {
      date: row._id,
      deposits: 0,
      remainingCollected: 0,
      refunds: 0,
      revenue: 0,
      expenses: 0,
      netProfit: 0,
    };
    existing.expenses = roundMoney(row.expenses);
    existing.netProfit = roundMoney(existing.revenue - existing.expenses);
    byDate.set(row._id, existing);
  }

  const dailyBreakdown = Array.from(byDate.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  let depositsReceived = 0;
  let remainingCollected = 0;
  let refundsTotal = 0;
  let totalRevenue = 0;
  let totalExpenses = 0;

  for (const day of dailyBreakdown) {
    depositsReceived += day.deposits;
    remainingCollected += day.remainingCollected;
    refundsTotal += day.refunds;
    totalRevenue += day.revenue;
    totalExpenses += day.expenses;
  }

  totalRevenue = roundMoney(totalRevenue);
  totalExpenses = roundMoney(totalExpenses);

  return {
    currency: 'EGP',
    totals: {
      totalRevenue,
      depositsReceived: roundMoney(depositsReceived),
      remainingCollected: roundMoney(remainingCollected),
      refundsTotal: roundMoney(refundsTotal),
      totalExpenses,
      netProfit: roundMoney(totalRevenue - totalExpenses),
    },
    dailyBreakdown,
  };
}

export async function listTransactions({
  from,
  to,
  pitchId,
  type,
  paymentMethod,
  bookingId,
  page = 1,
  limit = 25,
}) {
  const filter = {
    ...buildDateMatch('businessDate', from, to),
  };
  if (pitchId) filter.pitch = pitchId;
  if (type) filter.type = type;
  if (paymentMethod) filter.paymentMethod = paymentMethod;
  if (bookingId) filter.booking = bookingId;

  const skip = (page - 1) * limit;

  const [transactions, total] = await Promise.all([
    Transaction.find(filter)
      .populate('pitch', 'name slug')
      .populate('booking', 'bookingCode date startTimeLabel endTimeLabel customerName')
      .populate('actor', 'name phone role')
      .sort({ recordedAt: -1 })
      .skip(skip)
      .limit(limit),
    Transaction.countDocuments(filter),
  ]);

  return {
    transactions,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function recordRefundTransaction({
  bookingId,
  amount,
  paymentMethod = 'CASH',
  notes,
  actorId,
}) {
  const booking = await Booking.findById(bookingId);
  if (!booking) {
    throw new AppError('Booking not found', 404);
  }

  const paidTotal = roundMoney(booking.depositPaid + booking.remainingPaid);
  if (paidTotal <= 0) {
    throw new AppError('No collected payments exist for this booking to refund', 400);
  }

  const existingRefundsAgg = await Transaction.aggregate([
    {
      $match: {
        booking: booking._id,
        type: 'REFUND',
        direction: 'OUT',
      },
    },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);

  const alreadyRefunded = roundMoney(existingRefundsAgg[0]?.total || 0);
  const refundableRemaining = roundMoney(paidTotal - alreadyRefunded);
  const requestedAmount = roundMoney(amount);

  if (requestedAmount > refundableRemaining) {
    throw new AppError(
      `Refund amount (${requestedAmount}) exceeds remaining refundable amount (${refundableRemaining})`,
      400
    );
  }

  const now = new Date();
  const businessDate = getClubTodayDateString(config.booking.timezone, now);

  const tx = await Transaction.create({
    type: 'REFUND',
    direction: 'OUT',
    amount: requestedAmount,
    currency: booking.currency || 'EGP',
    paymentMethod,
    booking: booking._id,
    pitch: booking.pitch,
    source: 'ADMIN',
    actor: actorId,
    businessDate,
    recordedAt: now,
    notes,
  });

  await tx.populate('booking', 'bookingCode customerName');
  await tx.populate('pitch', 'name slug');
  return tx;
}

export async function createExpense({
  title,
  category,
  amount,
  pitchId,
  paymentMethod = 'CASH',
  expenseDate,
  notes,
  actorId,
}) {
  if (pitchId) {
    const exists = await Pitch.exists({ _id: pitchId });
    if (!exists) {
      throw new AppError('Pitch not found', 404);
    }
  }

  const resolvedDate = expenseDate || getClubTodayDateString(config.booking.timezone);
  parseDateString(resolvedDate);

  const expense = await Expense.create({
    title,
    category,
    amount: roundMoney(amount),
    currency: 'EGP',
    pitch: pitchId || undefined,
    paymentMethod,
    expenseDate: resolvedDate,
    recordedBy: actorId,
    notes: notes || undefined,
  });

  await expense.populate('pitch', 'name slug');
  return expense;
}

export async function listExpenses({
  from,
  to,
  pitchId,
  category,
  includeVoided = false,
  page = 1,
  limit = 25,
}) {
  const filter = {
    ...buildDateMatch('expenseDate', from, to),
  };
  if (!includeVoided) filter.isVoided = false;
  if (pitchId) filter.pitch = pitchId;
  if (category) filter.category = category;

  const skip = (page - 1) * limit;

  const [expenses, total] = await Promise.all([
    Expense.find(filter)
      .populate('pitch', 'name slug')
      .populate('recordedBy', 'name phone')
      .sort({ expenseDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Expense.countDocuments(filter),
  ]);

  return {
    expenses,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function voidExpense({ expenseId, reason, actorId }) {
  const expense = await Expense.findById(expenseId);
  if (!expense) {
    throw new AppError('Expense not found', 404);
  }

  if (expense.isVoided) {
    throw new AppError('Expense is already voided', 409);
  }

  expense.isVoided = true;
  expense.voidedAt = new Date();
  expense.voidReason = reason;
  expense.voidedBy = actorId;
  await expense.save();

  return expense;
}
