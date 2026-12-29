import { getClubTodayDateString, hostConfig, parseDateString, roundMoney } from '../adapter.js';
import { PSBooking } from '../models/PSBooking.js';

function buildDateFilter(from, to) {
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
  return { date: range };
}

/**
 * Isolated Super Admin analytics contribution from the PlayStation module.
 * Host analytics calls this inside try/catch so PlayStation errors never impact Pitch analytics.
 */
export async function getPSPlatformAnalyticsContribution({ from, to }) {
  const todayDate = getClubTodayDateString(hostConfig.booking.timezone);
  const monthStart = `${todayDate.slice(0, 7)}-01`;
  const monthEnd = `${todayDate.slice(0, 7)}-31`;

  const confirmedStatuses = ['CONFIRMED', 'COMPLETED'];
  const rangeMatch = {
    status: { $in: confirmedStatuses },
    ...buildDateFilter(from, to),
  };

  const [
    rangeDailyAgg,
    consoleBreakdownAgg,
    sourceBreakdownAgg,
    todayAgg,
    monthAgg,
    registeredBookingsCount,
    guestBookingsCount,
  ] = await Promise.all([
    PSBooking.aggregate([
      { $match: rangeMatch },
      {
        $group: {
          _id: '$date',
          bookingsCount: { $sum: 1 },
          grossVolume: { $sum: '$totalAmount' },
          consoleRevenue: { $sum: '$consoleSubtotal' },
          platformEarnings: { $sum: '$platformFee' },
          clubShare: { $sum: '$clubNetAmount' },
          freeBookings: { $sum: { $cond: ['$isFreeRewardBooking', 1, 0] } },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    PSBooking.aggregate([
      { $match: rangeMatch },
      {
        $group: {
          _id: '$console',
          bookingsCount: { $sum: 1 },
          grossVolume: { $sum: '$totalAmount' },
          platformEarnings: { $sum: '$platformFee' },
          clubShare: { $sum: '$clubNetAmount' },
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
          consoleId: { $toString: '$_id' },
          consoleName: { $ifNull: [{ $arrayElemAt: ['$consoleDoc.name', 0] }, 'Unknown'] },
          consoleType: { $ifNull: [{ $arrayElemAt: ['$consoleDoc.type', 0] }, 'PS5'] },
          bookingsCount: 1,
          grossVolume: 1,
          platformEarnings: 1,
          clubShare: 1,
        },
      },
      { $sort: { bookingsCount: -1 } },
    ]),
    PSBooking.aggregate([
      { $match: rangeMatch },
      {
        $group: {
          _id: '$source',
          bookingsCount: { $sum: 1 },
          platformEarnings: { $sum: '$platformFee' },
          grossVolume: { $sum: '$totalAmount' },
        },
      },
    ]),
    PSBooking.aggregate([
      { $match: { date: todayDate, status: { $in: confirmedStatuses } } },
      {
        $group: {
          _id: null,
          bookingsCount: { $sum: 1 },
          platformEarnings: { $sum: '$platformFee' },
          grossVolume: { $sum: '$totalAmount' },
        },
      },
    ]),
    PSBooking.aggregate([
      { $match: { date: { $gte: monthStart, $lte: monthEnd }, status: { $in: confirmedStatuses } } },
      {
        $group: {
          _id: null,
          bookingsCount: { $sum: 1 },
          platformEarnings: { $sum: '$platformFee' },
          grossVolume: { $sum: '$totalAmount' },
          clubShare: { $sum: '$clubNetAmount' },
        },
      },
    ]),
    PSBooking.countDocuments({ ...rangeMatch, user: { $exists: true, $ne: null } }),
    PSBooking.countDocuments({ ...rangeMatch, $or: [{ user: { $exists: false } }, { user: null }] }),
  ]);

  let bookingsCount = 0;
  let grossVolume = 0;
  let platformEarnings = 0;
  let clubShare = 0;
  let freeBookingsCount = 0;

  const dailySeries = rangeDailyAgg.map((row) => {
    bookingsCount += row.bookingsCount;
    grossVolume += row.grossVolume;
    platformEarnings += row.platformEarnings;
    clubShare += row.clubShare;
    freeBookingsCount += row.freeBookings;
    return {
      date: row._id,
      bookingsCount: row.bookingsCount,
      grossVolume: roundMoney(row.grossVolume),
      platformEarnings: roundMoney(row.platformEarnings),
      clubShare: roundMoney(row.clubShare),
      freeBookings: row.freeBookings,
    };
  });

  return {
    kpis: {
      todayBookingsCount: todayAgg[0]?.bookingsCount || 0,
      todayPlatformEarnings: roundMoney(todayAgg[0]?.platformEarnings || 0),
      monthBookingsCount: monthAgg[0]?.bookingsCount || 0,
      monthPlatformEarnings: roundMoney(monthAgg[0]?.platformEarnings || 0),
      monthGrossVolume: roundMoney(monthAgg[0]?.grossVolume || 0),
    },
    totals: {
      bookingsCount,
      registeredBookingsCount,
      guestBookingsCount,
      freeBookingsCount,
      grossVolume: roundMoney(grossVolume),
      platformEarnings: roundMoney(platformEarnings),
      clubShare: roundMoney(clubShare),
    },
    dailySeries,
    consoleBreakdown: consoleBreakdownAgg.map((c) => ({
      ...c,
      grossVolume: roundMoney(c.grossVolume),
      platformEarnings: roundMoney(c.platformEarnings),
      clubShare: roundMoney(c.clubShare),
    })),
    sourceBreakdown: sourceBreakdownAgg.map((s) => ({
      source: s._id,
      bookingsCount: s.bookingsCount,
      grossVolume: roundMoney(s.grossVolume),
      platformEarnings: roundMoney(s.platformEarnings),
    })),
  };
}
