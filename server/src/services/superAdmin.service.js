import { config } from '../config/env.js';
import { Booking } from '../models/Booking.js';
import { LoyaltyReward } from '../models/LoyaltyReward.js';
import { getPlatformSettings } from '../models/PlatformSettings.js';
import { PointsTransaction } from '../models/PointsTransaction.js';
import { User } from '../models/User.js';
import { getPSPlatformAnalyticsContribution } from '../modules/playstation/index.js';
import { AppError } from '../utils/AppError.js';
import { roundMoney } from '../utils/pricing.js';
import { getClubTodayDateString, parseDateString } from '../utils/timeSlots.js';
import {
  invalidateTelegramRecipientsCache,
  sendTelegramTestAlertToChat,
} from './telegram.service.js';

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

export async function getSuperAdminAnalytics({ from, to }) {
  const settings = await getPlatformSettings();
  const todayDate = getClubTodayDateString(config.booking.timezone);
  const monthStart = `${todayDate.slice(0, 7)}-01`;
  const monthEnd = `${todayDate.slice(0, 7)}-31`;

  const confirmedStatuses = ['CONFIRMED', 'COMPLETED'];
  const rangeMatch = {
    status: { $in: confirmedStatuses },
    ...buildDateFilter(from, to),
  };

  const [
    rangeDailyAgg,
    pitchBreakdownAgg,
    sourceBreakdownAgg,
    todayPlatformAgg,
    monthPlatformAgg,
    totalUsersCount,
    registeredBookingsCount,
    guestBookingsCount,
    freeRewardsAgg,
    totalPointsAgg,
  ] = await Promise.all([
    Booking.aggregate([
      { $match: rangeMatch },
      {
        $group: {
          _id: '$date',
          bookingsCount: { $sum: 1 },
          grossVolume: { $sum: '$totalAmount' },
          pitchRevenue: { $sum: '$pitchSubtotal' },
          platformEarnings: { $sum: '$platformFee' },
          clubShare: { $sum: '$clubNetAmount' },
          freeBookings: {
            $sum: { $cond: ['$isFreeRewardBooking', 1, 0] },
          },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Booking.aggregate([
      { $match: rangeMatch },
      {
        $group: {
          _id: '$pitch',
          bookingsCount: { $sum: 1 },
          grossVolume: { $sum: '$totalAmount' },
          platformEarnings: { $sum: '$platformFee' },
          clubShare: { $sum: '$clubNetAmount' },
        },
      },
      {
        $lookup: {
          from: 'pitches',
          localField: '_id',
          foreignField: '_id',
          as: 'pitchDoc',
        },
      },
      {
        $project: {
          pitchId: { $toString: '$_id' },
          pitchName: { $ifNull: [{ $arrayElemAt: ['$pitchDoc.name', 0] }, 'Unknown'] },
          pitchType: { $ifNull: [{ $arrayElemAt: ['$pitchDoc.type', 0] }, ''] },
          bookingsCount: 1,
          grossVolume: 1,
          platformEarnings: 1,
          clubShare: 1,
        },
      },
      { $sort: { bookingsCount: -1 } },
    ]),
    Booking.aggregate([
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
    Booking.aggregate([
      {
        $match: {
          date: todayDate,
          status: { $in: confirmedStatuses },
        },
      },
      {
        $group: {
          _id: null,
          bookingsCount: { $sum: 1 },
          platformEarnings: { $sum: '$platformFee' },
          grossVolume: { $sum: '$totalAmount' },
        },
      },
    ]),
    Booking.aggregate([
      {
        $match: {
          date: { $gte: monthStart, $lte: monthEnd },
          status: { $in: confirmedStatuses },
        },
      },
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
    User.countDocuments({ role: 'customer' }),
    Booking.countDocuments({ ...rangeMatch, user: { $exists: true, $ne: null } }),
    Booking.countDocuments({ ...rangeMatch, $or: [{ user: { $exists: false } }, { user: null }] }),
    LoyaltyReward.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ]),
    PointsTransaction.aggregate([
      { $match: { type: 'BOOKING_EARNED' } },
      { $group: { _id: null, total: { $sum: '$pointsDelta' } } },
    ]),
  ]);

  let totalBookings = 0;
  let totalGrossVolume = 0;
  let totalPlatformEarnings = 0;
  let totalClubShare = 0;
  let totalFreeBookings = 0;

  const dailySeries = rangeDailyAgg.map((row) => {
    totalBookings += row.bookingsCount;
    totalGrossVolume += row.grossVolume;
    totalPlatformEarnings += row.platformEarnings;
    totalClubShare += row.clubShare;
    totalFreeBookings += row.freeBookings;

    return {
      date: row._id,
      bookingsCount: row.bookingsCount,
      grossVolume: roundMoney(row.grossVolume),
      platformEarnings: roundMoney(row.platformEarnings),
      clubShare: roundMoney(row.clubShare),
      freeBookings: row.freeBookings,
    };
  });

  const rewardCounts = { PENDING_CLAIM: 0, CLAIMED: 0, REVOKED: 0 };
  for (const r of freeRewardsAgg) {
    rewardCounts[r._id] = r.count;
  }

  // Fault-isolated PlayStation analytics merge (a failure in PS never breaks Pitch analytics)
  let psStats = null;
  try {
    psStats = await getPSPlatformAnalyticsContribution({ from, to });
  } catch (err) {
    console.warn('[SuperAdmin] PlayStation analytics isolated fallback:', err?.message);
  }

  const pitchTotals = {
    bookingsCount: totalBookings,
    registeredBookingsCount,
    guestBookingsCount,
    freeBookingsCount: totalFreeBookings,
    grossVolume: roundMoney(totalGrossVolume),
    platformEarnings: roundMoney(totalPlatformEarnings),
    clubShare: roundMoney(totalClubShare),
  };

  const psTotals = psStats?.totals || {
    bookingsCount: 0,
    registeredBookingsCount: 0,
    guestBookingsCount: 0,
    freeBookingsCount: 0,
    grossVolume: 0,
    platformEarnings: 0,
    clubShare: 0,
  };

  // Merge daily series across Pitches + PlayStation cleanly
  const dailyMap = new Map();
  for (const d of dailySeries) {
    dailyMap.set(d.date, { ...d });
  }
  for (const pd of psStats?.dailySeries || []) {
    const cur = dailyMap.get(pd.date) || {
      date: pd.date,
      bookingsCount: 0,
      grossVolume: 0,
      platformEarnings: 0,
      clubShare: 0,
      freeBookings: 0,
    };
    cur.bookingsCount += pd.bookingsCount;
    cur.grossVolume = roundMoney(cur.grossVolume + pd.grossVolume);
    cur.platformEarnings = roundMoney(cur.platformEarnings + pd.platformEarnings);
    cur.clubShare = roundMoney(cur.clubShare + pd.clubShare);
    cur.freeBookings += pd.freeBookings;
    dailyMap.set(pd.date, cur);
  }
  const mergedDailySeries = [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date));

  const sourceMap = new Map();
  for (const s of sourceBreakdownAgg) {
    sourceMap.set(s._id, {
      source: s._id,
      bookingsCount: s.bookingsCount,
      grossVolume: roundMoney(s.grossVolume),
      platformEarnings: roundMoney(s.platformEarnings),
    });
  }
  for (const ps of psStats?.sourceBreakdown || []) {
    const cur = sourceMap.get(ps.source) || {
      source: ps.source,
      bookingsCount: 0,
      grossVolume: 0,
      platformEarnings: 0,
    };
    cur.bookingsCount += ps.bookingsCount;
    cur.grossVolume = roundMoney(cur.grossVolume + ps.grossVolume);
    cur.platformEarnings = roundMoney(cur.platformEarnings + ps.platformEarnings);
    sourceMap.set(ps.source, cur);
  }

  return {
    currency: settings.currency || 'EGP',
    settings,
    kpis: {
      todayDate,
      todayBookingsCount:
        (todayPlatformAgg[0]?.bookingsCount || 0) + (psStats?.kpis?.todayBookingsCount || 0),
      todayPlatformEarnings: roundMoney(
        (todayPlatformAgg[0]?.platformEarnings || 0) + (psStats?.kpis?.todayPlatformEarnings || 0)
      ),
      monthBookingsCount:
        (monthPlatformAgg[0]?.bookingsCount || 0) + (psStats?.kpis?.monthBookingsCount || 0),
      monthPlatformEarnings: roundMoney(
        (monthPlatformAgg[0]?.platformEarnings || 0) + (psStats?.kpis?.monthPlatformEarnings || 0)
      ),
      monthGrossVolume: roundMoney(
        (monthPlatformAgg[0]?.grossVolume || 0) + (psStats?.kpis?.monthGrossVolume || 0)
      ),
      totalRegisteredCustomers: totalUsersCount,
      totalPointsIssued: totalPointsAgg[0]?.total || 0,
      pendingFreeWinners: rewardCounts.PENDING_CLAIM,
      claimedFreeWinners: rewardCounts.CLAIMED,
    },
    totals: {
      bookingsCount: pitchTotals.bookingsCount + psTotals.bookingsCount,
      registeredBookingsCount:
        pitchTotals.registeredBookingsCount + psTotals.registeredBookingsCount,
      guestBookingsCount: pitchTotals.guestBookingsCount + psTotals.guestBookingsCount,
      freeBookingsCount: pitchTotals.freeBookingsCount + psTotals.freeBookingsCount,
      grossVolume: roundMoney(pitchTotals.grossVolume + psTotals.grossVolume),
      platformEarnings: roundMoney(pitchTotals.platformEarnings + psTotals.platformEarnings),
      clubShare: roundMoney(pitchTotals.clubShare + psTotals.clubShare),
    },
    moduleSplit: {
      pitches: pitchTotals,
      playstation: psTotals,
    },
    dailySeries: mergedDailySeries,
    pitchBreakdown: pitchBreakdownAgg.map((p) => ({
      ...p,
      grossVolume: roundMoney(p.grossVolume),
      platformEarnings: roundMoney(p.platformEarnings),
      clubShare: roundMoney(p.clubShare),
    })),
    consoleBreakdown: psStats?.consoleBreakdown || [],
    sourceBreakdown: [...sourceMap.values()],
  };
}

export async function updatePlatformSettings({ updates, actorId }) {
  const settings = await getPlatformSettings();

  const allowed = [
    'platformFeeType',
    'platformFeeValue',
    'platformFeeMode',
    'pointsPerBooking',
    'freeBookingThreshold',
    'loyaltyEnabled',
    'playstationEnabled',
    'psRecurringEnabled',
    'cashWalletNumber',
  ];

  for (const key of allowed) {
    if (updates[key] !== undefined) {
      settings[key] = updates[key];
    }
  }

  if (settings.platformFeeType === 'PERCENTAGE' && settings.platformFeeValue > 50) {
    throw new AppError('Percentage platform fee cannot exceed 50%', 400);
  }

  settings.updatedBy = actorId;
  await settings.save();
  return settings;
}

export async function getSuperAdminLoyaltyOverview() {
  const settings = await getPlatformSettings();
  const threshold = settings.freeBookingThreshold;

  const [winners, topPlayers] = await Promise.all([
    LoyaltyReward.find()
      .populate('user', 'name phone memberCode pointsBalance lifetimePointsEarned freeBookingsEarned')
      .populate('claimedBooking', 'bookingCode date startTimeLabel endTimeLabel')
      .populate('claimedByAdmin', 'name phone')
      .sort({ status: -1, achievedAt: -1 })
      .limit(100),
    User.find({ role: 'customer' })
      .select('name phone memberCode pointsBalance lifetimePointsEarned freeBookingsEarned createdAt')
      .sort({ pointsBalance: -1, lifetimePointsEarned: -1 })
      .limit(50),
  ]);

  const leaderboard = topPlayers.map((u) => {
    const balance = u.pointsBalance || 0;
    return {
      id: u.id,
      name: u.name,
      phone: u.phone,
      memberCode: u.memberCode || '',
      pointsBalance: balance,
      lifetimePointsEarned: u.lifetimePointsEarned || 0,
      freeBookingsEarned: u.freeBookingsEarned || 0,
      progressPercent: Math.min(100, Math.round((balance / threshold) * 100)),
      remainingToFree: Math.max(0, threshold - balance),
      createdAt: u.createdAt,
    };
  });

  return {
    settings: {
      pointsPerBooking: settings.pointsPerBooking,
      freeBookingThreshold: threshold,
      loyaltyEnabled: settings.loyaltyEnabled,
    },
    winners,
    leaderboard,
  };
}

export async function listSuperAdminUsers({ search, role, page = 1, limit = 30 }) {
  const filter = {};
  if (role) filter.role = role;
  if (search) {
    const safe = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(safe, 'i');
    filter.$or = [{ name: rx }, { phone: rx }, { email: rx }, { memberCode: rx }];
  }

  const skip = (page - 1) * limit;
  const [users, total] = await Promise.all([
    User.find(filter)
      .select('name phone email memberCode role isVerified pointsBalance lifetimePointsEarned freeBookingsEarned createdAt')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    User.countDocuments(filter),
  ]);

  return {
    users,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function updateUserRoleBySuperAdmin({ targetUserId, role, actorId }) {
  if (targetUserId === actorId) {
    throw new AppError('You cannot change your own role', 400);
  }

  const user = await User.findById(targetUserId);
  if (!user) {
    throw new AppError('User not found', 404);
  }

  user.role = role;
  await user.save();
  return user;
}

export async function addTelegramRecipient({
  chatId,
  name,
  roleLabel,
  sendWelcome = true,
  actorId,
}) {
  const normalizedChatId = String(chatId).trim();
  if (config.telegram.adminChatIds.includes(normalizedChatId)) {
    throw new AppError(
      'This Chat ID is already active as a primary admin in environment configuration',
      409
    );
  }

  const settings = await getPlatformSettings();
  const exists = (settings.telegramRecipients || []).some(
    (r) => String(r.chatId) === normalizedChatId
  );
  if (exists) {
    throw new AppError('This Telegram Chat ID is already registered in recipients list', 409);
  }

  settings.telegramRecipients.push({
    chatId: normalizedChatId,
    name: name.trim(),
    roleLabel: roleLabel?.trim() || 'صاحب الملعب / إدارة',
    isActive: true,
    addedAt: new Date(),
  });
  settings.updatedBy = actorId;
  await settings.save();
  invalidateTelegramRecipientsCache();

  let welcomeDelivery = null;
  if (sendWelcome) {
    welcomeDelivery = await sendTelegramTestAlertToChat({
      chatId: normalizedChatId,
      name: name.trim(),
    }).catch((err) => ({ ok: false, reason: err?.message || 'Delivery failed' }));
  }

  return { settings, welcomeDelivery };
}

export async function updateTelegramRecipient({ chatId, updates, actorId }) {
  const normalizedChatId = String(chatId).trim();
  const settings = await getPlatformSettings();
  const entry = (settings.telegramRecipients || []).find(
    (r) => String(r.chatId) === normalizedChatId
  );
  if (!entry) {
    throw new AppError('Telegram recipient not found', 404);
  }

  if (updates.name !== undefined) entry.name = updates.name.trim();
  if (updates.roleLabel !== undefined) {
    entry.roleLabel = updates.roleLabel?.trim() || 'صاحب الملعب / إدارة';
  }
  if (updates.isActive !== undefined) entry.isActive = Boolean(updates.isActive);

  settings.updatedBy = actorId;
  await settings.save();
  invalidateTelegramRecipientsCache();
  return settings;
}

export async function removeTelegramRecipient({ chatId, actorId }) {
  const normalizedChatId = String(chatId).trim();
  const settings = await getPlatformSettings();
  const beforeLen = (settings.telegramRecipients || []).length;
  settings.telegramRecipients = (settings.telegramRecipients || []).filter(
    (r) => String(r.chatId) !== normalizedChatId
  );

  if (settings.telegramRecipients.length === beforeLen) {
    throw new AppError('Telegram recipient not found', 404);
  }

  settings.updatedBy = actorId;
  await settings.save();
  invalidateTelegramRecipientsCache();
  return settings;
}

export async function testTelegramRecipient({ chatId }) {
  const normalizedChatId = String(chatId).trim();
  const settings = await getPlatformSettings();
  const entry = (settings.telegramRecipients || []).find(
    (r) => String(r.chatId) === normalizedChatId
  );
  const isPrimaryEnv = config.telegram.adminChatIds.includes(normalizedChatId);

  if (!entry && !isPrimaryEnv) {
    throw new AppError('Telegram recipient not found', 404);
  }

  return sendTelegramTestAlertToChat({
    chatId: normalizedChatId,
    name: entry?.name || 'المسؤول الرئيسي',
  });
}
