import crypto from 'node:crypto';
import { Booking } from '../models/Booking.js';
import { LoyaltyReward } from '../models/LoyaltyReward.js';
import { getPlatformSettings } from '../models/PlatformSettings.js';
import { PointsTransaction } from '../models/PointsTransaction.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';

const REWARD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRewardCode() {
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += REWARD_ALPHABET[bytes[i] % REWARD_ALPHABET.length];
  }
  return `FREE-${suffix}`;
}

async function unlockEligibleRewardsForUser(user, threshold) {
  const unlockedRewards = [];

  while (user.pointsBalance >= threshold) {
    user.pointsBalance -= threshold;
    user.freeBookingsEarned += 1;
    await user.save();

    const reward = await LoyaltyReward.create({
      rewardCode: generateRewardCode(),
      user: user._id,
      pointsSpent: threshold,
      status: 'PENDING_CLAIM',
      achievedAt: new Date(),
    });

    await PointsTransaction.create({
      user: user._id,
      type: 'REWARD_UNLOCKED',
      pointsDelta: -threshold,
      balanceAfter: user.pointsBalance,
      reward: reward._id,
      notes: `Unlocked free booking reward ${reward.rewardCode} at ${threshold} points`,
    });

    unlockedRewards.push(reward);
  }

  return unlockedRewards;
}

/**
 * Awards loyalty points to a REGISTERED user once a booking becomes CONFIRMED.
 * Points scale by booked hours (durationHours * pointsPerHour stored in pointsPerBooking).
 * Idempotent: atomic Booking flag guarantees points are never granted twice.
 */
export async function awardBookingLoyaltyPoints(booking) {
  return awardModuleBookingLoyaltyPoints(Booking, booking, 'booking');
}

/**
 * Generic idempotent loyalty award helper reusable across isolated booking modules (e.g. PlayStation).
 */
export async function awardModuleBookingLoyaltyPoints(
  BookingModel,
  booking,
  moduleLabel = 'booking'
) {
  if (!booking || !booking.user || booking.isFreeRewardBooking) {
    return { awarded: false, points: 0, unlockedRewards: [] };
  }

  const settings = await getPlatformSettings();
  if (!settings.loyaltyEnabled || settings.pointsPerBooking <= 0) {
    return { awarded: false, points: 0, unlockedRewards: [] };
  }

  const hoursBooked = Math.max(1, Number(booking.durationHours || 1));
  const pointsToAward = hoursBooked * settings.pointsPerBooking;

  const claimedBooking = await BookingModel.findOneAndUpdate(
    {
      _id: booking._id,
      status: { $in: ['CONFIRMED', 'COMPLETED'] },
      loyaltyPointsAwarded: false,
    },
    {
      $set: {
        loyaltyPointsAwarded: true,
        loyaltyPointsAmount: pointsToAward,
      },
    },
    { returnDocument: 'after' }
  );

  if (!claimedBooking) {
    return { awarded: false, points: 0, unlockedRewards: [] };
  }

  const userId = booking.user?._id || booking.user;
  const user = await User.findByIdAndUpdate(
    userId,
    {
      $inc: {
        pointsBalance: pointsToAward,
        lifetimePointsEarned: pointsToAward,
      },
    },
    { returnDocument: 'after' }
  );

  if (!user) {
    return { awarded: false, points: 0, unlockedRewards: [] };
  }

  await PointsTransaction.create({
    user: user._id,
    type: 'BOOKING_EARNED',
    pointsDelta: pointsToAward,
    balanceAfter: user.pointsBalance,
    booking: BookingModel === Booking ? booking._id : undefined,
    notes: `Earned ${pointsToAward} points (${hoursBooked}h × ${settings.pointsPerBooking}/h) for ${moduleLabel} ${booking.bookingCode}`,
  });

  const unlockedRewards = await unlockEligibleRewardsForUser(
    user,
    settings.freeBookingThreshold
  );

  return {
    awarded: true,
    points: pointsToAward,
    newBalance: user.pointsBalance,
    unlockedRewards,
  };
}

/**
 * Claws back previously awarded points if a confirmed booking is later cancelled or marked no-show.
 */
export async function clawbackBookingLoyaltyPoints(booking, actorId = undefined) {
  return clawbackModuleBookingLoyaltyPoints(Booking, booking, actorId, 'booking');
}

export async function clawbackModuleBookingLoyaltyPoints(
  BookingModel,
  booking,
  actorId = undefined,
  moduleLabel = 'booking'
) {
  if (!booking || !booking.user || !booking.loyaltyPointsAwarded || booking.loyaltyPointsAmount <= 0) {
    return { clawedBack: false, points: 0 };
  }

  const reverted = await BookingModel.findOneAndUpdate(
    { _id: booking._id, loyaltyPointsAwarded: true },
    { $set: { loyaltyPointsAwarded: false } },
    { returnDocument: 'after' }
  );

  if (!reverted) {
    return { clawedBack: false, points: 0 };
  }

  const userId = booking.user?._id || booking.user;
  const user = await User.findById(userId);
  if (!user) {
    return { clawedBack: false, points: 0 };
  }

  const deduct = Math.min(user.pointsBalance, reverted.loyaltyPointsAmount);
  user.pointsBalance = Math.max(0, user.pointsBalance - deduct);
  await user.save();

  if (deduct > 0) {
    await PointsTransaction.create({
      user: user._id,
      type: 'BOOKING_CLAWBACK',
      pointsDelta: -deduct,
      balanceAfter: user.pointsBalance,
      booking: BookingModel === Booking ? booking._id : undefined,
      actor: actorId,
      notes: `Reversed ${deduct} points due to ${moduleLabel} ${booking.bookingCode} cancellation/no-show`,
    });
  }

  return { clawedBack: true, points: deduct };
}

export async function getMyLoyaltyProfile(userId) {
  const [user, settings, rewards, recentHistory] = await Promise.all([
    User.findById(userId).select('name phone pointsBalance lifetimePointsEarned freeBookingsEarned'),
    getPlatformSettings(),
    LoyaltyReward.find({ user: userId })
      .populate('claimedBooking', 'bookingCode date startTimeLabel endTimeLabel')
      .sort({ achievedAt: -1 })
      .limit(20),
    PointsTransaction.find({ user: userId })
      .populate('booking', 'bookingCode date')
      .sort({ createdAt: -1 })
      .limit(20),
  ]);

  if (!user) {
    throw new AppError('User not found', 404);
  }

  const threshold = settings.freeBookingThreshold;
  const pointsBalance = user.pointsBalance || 0;
  const progressPercent = Math.min(100, Math.round((pointsBalance / threshold) * 100));
  const remainingToFree = Math.max(0, threshold - pointsBalance);
  const availableRewards = rewards.filter((r) => r.status === 'PENDING_CLAIM');

  return {
    pointsBalance,
    lifetimePointsEarned: user.lifetimePointsEarned || 0,
    freeBookingsEarned: user.freeBookingsEarned || 0,
    pointsPerBooking: settings.pointsPerBooking,
    freeBookingThreshold: threshold,
    loyaltyEnabled: settings.loyaltyEnabled,
    progressPercent,
    remainingToFree,
    availableRewardsCount: availableRewards.length,
    rewards,
    recentHistory,
  };
}

export async function adjustUserPoints({ userId, pointsDelta, notes, actorId }) {
  if (!Number.isInteger(pointsDelta) || pointsDelta === 0) {
    throw new AppError('pointsDelta must be a non-zero integer', 400);
  }

  const user = await User.findById(userId);
  if (!user) {
    throw new AppError('User not found', 404);
  }

  const settings = await getPlatformSettings();
  const nextBalance = Math.max(0, (user.pointsBalance || 0) + pointsDelta);
  const actualDelta = nextBalance - (user.pointsBalance || 0);

  user.pointsBalance = nextBalance;
  if (actualDelta > 0) {
    user.lifetimePointsEarned = (user.lifetimePointsEarned || 0) + actualDelta;
  }
  await user.save();

  await PointsTransaction.create({
    user: user._id,
    type: 'ADMIN_ADJUSTMENT',
    pointsDelta: actualDelta,
    balanceAfter: user.pointsBalance,
    actor: actorId,
    notes,
  });

  const unlockedRewards =
    actualDelta > 0
      ? await unlockEligibleRewardsForUser(user, settings.freeBookingThreshold)
      : [];

  return {
    user,
    unlockedRewards,
  };
}

export async function markRewardClaimedBySuperAdmin({ rewardId, adminId, notes }) {
  const reward = await LoyaltyReward.findById(rewardId);
  if (!reward) {
    throw new AppError('Reward not found', 404);
  }

  if (reward.status !== 'PENDING_CLAIM') {
    throw new AppError(`Reward is already ${reward.status}`, 409);
  }

  reward.status = 'CLAIMED';
  reward.claimedAt = new Date();
  reward.claimedByAdmin = adminId;
  if (notes) reward.notes = notes;
  await reward.save();

  await reward.populate('user', 'name phone');
  return reward;
}
