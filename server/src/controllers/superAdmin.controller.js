import { matchedData } from 'express-validator';
import { config } from '../config/env.js';
import { getPlatformSettings } from '../models/PlatformSettings.js';
import {
  adjustUserPoints,
  getMyLoyaltyProfile,
  markRewardClaimedBySuperAdmin,
} from '../services/loyalty.service.js';
import {
  addTelegramRecipient,
  getSuperAdminAnalytics,
  getSuperAdminLoyaltyOverview,
  listSuperAdminUsers,
  removeTelegramRecipient,
  testTelegramRecipient,
  updatePlatformSettings,
  updateTelegramRecipient,
  updateUserRoleBySuperAdmin,
} from '../services/superAdmin.service.js';
import { AppError } from '../utils/AppError.js';
import { catchAsync } from '../utils/catchAsync.js';

export const getPublicSettings = catchAsync(async (_req, res) => {
      const settings = await getPlatformSettings();
      res.status(200).json({
        status: 'success',
        data: {
          settings: {
            platformFeeType: settings.platformFeeType,
            platformFeeValue: settings.platformFeeValue,
            platformFeeMode: settings.platformFeeMode,
            pointsPerBooking: settings.pointsPerBooking,
            freeBookingThreshold: settings.freeBookingThreshold,
            loyaltyEnabled: settings.loyaltyEnabled,
            playstationEnabled: Boolean(settings.playstationEnabled),
            psRecurringEnabled: settings.psRecurringEnabled !== false,
            cashWalletNumber: settings.cashWalletNumber || '01067325586',
            currency: settings.currency,
          },
        },
      });
});

export const getMyLoyalty = catchAsync(async (req, res) => {
  const loyalty = await getMyLoyaltyProfile(req.user.id);
  res.status(200).json({
    status: 'success',
    data: { loyalty },
  });
});

export const getAnalytics = catchAsync(async (req, res) => {
  const q = matchedData(req, { locations: ['query'] });
  const analytics = await getSuperAdminAnalytics(q);
  res.status(200).json({
    status: 'success',
    data: analytics,
  });
});

export const getSettings = catchAsync(async (_req, res) => {
  const settings = await getPlatformSettings();
  res.status(200).json({
    status: 'success',
    data: {
      settings,
      envAdminChatIds: config.telegram.adminChatIds,
    },
  });
});

export const patchSettings = catchAsync(async (req, res, next) => {
  const updates = matchedData(req, { locations: ['body'], includeOptionals: false });
  if (Object.keys(updates).length === 0) {
    return next(new AppError('At least one setting must be provided', 400));
  }

  const settings = await updatePlatformSettings({
    updates,
    actorId: req.user.id,
  });

  res.status(200).json({
    status: 'success',
    data: { settings },
  });
});

export const getLoyaltyOverview = catchAsync(async (_req, res) => {
  const data = await getSuperAdminLoyaltyOverview();
  res.status(200).json({
    status: 'success',
    data,
  });
});

export const patchClaimReward = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const bodyData = matchedData(req, { locations: ['body'], includeOptionals: false });

  const reward = await markRewardClaimedBySuperAdmin({
    rewardId: id,
    adminId: req.user.id,
    notes: bodyData.notes,
  });

  res.status(200).json({
    status: 'success',
    data: { reward },
  });
});

export const postAdjustUserPoints = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const { pointsDelta, notes } = matchedData(req, { locations: ['body'] });

  const result = await adjustUserPoints({
    userId: id,
    pointsDelta,
    notes,
    actorId: req.user.id,
  });

  res.status(200).json({
    status: 'success',
    data: result,
  });
});

export const getUsers = catchAsync(async (req, res) => {
  const q = matchedData(req, { locations: ['query'] });
  const data = await listSuperAdminUsers(q);
  res.status(200).json({
    status: 'success',
    data,
  });
});

export const patchUserRole = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const { role } = matchedData(req, { locations: ['body'] });

  const user = await updateUserRoleBySuperAdmin({
    targetUserId: id,
    role,
    actorId: req.user.id,
  });

  res.status(200).json({
    status: 'success',
    data: { user },
  });
});

export const postTelegramRecipient = catchAsync(async (req, res) => {
  const bodyData = matchedData(req, { locations: ['body'], includeOptionals: false });
  const result = await addTelegramRecipient({
    chatId: bodyData.chatId,
    name: bodyData.name,
    roleLabel: bodyData.roleLabel,
    sendWelcome: bodyData.sendWelcome !== false,
    actorId: req.user.id,
  });

  res.status(201).json({
    status: 'success',
    data: {
      settings: result.settings,
      envAdminChatIds: config.telegram.adminChatIds,
      welcomeDelivery: result.welcomeDelivery,
    },
  });
});

export const patchTelegramRecipient = catchAsync(async (req, res, next) => {
  const { chatId } = matchedData(req, { locations: ['params'] });
  const updates = matchedData(req, { locations: ['body'], includeOptionals: false });

  if (Object.keys(updates).length === 0) {
    return next(new AppError('At least one field must be provided to update', 400));
  }

  const settings = await updateTelegramRecipient({
    chatId,
    updates,
    actorId: req.user.id,
  });

  res.status(200).json({
    status: 'success',
    data: {
      settings,
      envAdminChatIds: config.telegram.adminChatIds,
    },
  });
});

export const deleteTelegramRecipient = catchAsync(async (req, res) => {
  const { chatId } = matchedData(req, { locations: ['params'] });
  const settings = await removeTelegramRecipient({
    chatId,
    actorId: req.user.id,
  });

  res.status(200).json({
    status: 'success',
    data: {
      settings,
      envAdminChatIds: config.telegram.adminChatIds,
    },
  });
});

export const postTestTelegramRecipient = catchAsync(async (req, res) => {
  const { chatId } = matchedData(req, { locations: ['params'] });
  const delivery = await testTelegramRecipient({ chatId });

  res.status(200).json({
    status: 'success',
    data: { delivery },
  });
});
