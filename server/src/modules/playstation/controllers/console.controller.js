import { matchedData } from 'express-validator';
import {
  catchAsync,
  getClubTodayDateString,
  getPlatformSettings,
  hostConfig,
} from '../adapter.js';
import {
  bulkProvisionConsoles,
  createConsole,
  deleteConsole,
  getConsoleAvailability,
  listActiveConsoles,
  listAllConsolesAdmin,
  updateConsole,
} from '../services/console.service.js';
import { previewPSRecurringSeries } from '../services/psBooking.service.js';

export const getPublicConsoles = catchAsync(async (_req, res) => {
  const [consoles, settings] = await Promise.all([
    listActiveConsoles(),
    getPlatformSettings(),
  ]);
  res.status(200).json({
    status: 'success',
    data: {
      consoles,
      recurringEnabled: settings.psRecurringEnabled !== false,
    },
  });
});

export const getAdminConsoles = catchAsync(async (_req, res) => {
  const [consoles, settings] = await Promise.all([
    listAllConsolesAdmin(),
    getPlatformSettings(),
  ]);
  res.status(200).json({
    status: 'success',
    data: {
      consoles,
      psRecurringEnabled: settings.psRecurringEnabled !== false,
      playstationEnabled: Boolean(settings.playstationEnabled),
    },
  });
});

export const postCreateConsole = catchAsync(async (req, res) => {
  const data = matchedData(req, { locations: ['body'], includeOptionals: false });
  const psConsole = await createConsole(data);
  res.status(201).json({
    status: 'success',
    data: { console: psConsole },
  });
});

export const postBulkProvisionConsoles = catchAsync(async (req, res) => {
  const data = matchedData(req, { locations: ['body'], includeOptionals: false });
  const result = await bulkProvisionConsoles(data);
  res.status(201).json({
    status: 'success',
    data: result,
  });
});

export const patchConsole = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const updates = matchedData(req, { locations: ['body'], includeOptionals: false });
  const psConsole = await updateConsole(id, updates);
  res.status(200).json({
    status: 'success',
    data: { console: psConsole },
  });
});

export const removeConsole = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const result = await deleteConsole(id);
  res.status(200).json({
    status: 'success',
    data: result,
  });
});

export const getAvailability = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const q = matchedData(req, { locations: ['query'], includeOptionals: false });
  const dateStr = q.date || getClubTodayDateString(hostConfig.booking.timezone);
  const availability = await getConsoleAvailability(id, dateStr, q.playMode || 'SINGLE');
  res.status(200).json({
    status: 'success',
    data: availability,
  });
});

export const getRecurringPreview = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const q = matchedData(req, { locations: ['query'], includeOptionals: false });
  const preview = await previewPSRecurringSeries({
    consoleId: id,
    date: q.date,
    startTime: q.startTime,
    durationHours: q.durationHours,
    playMode: q.playMode || 'SINGLE',
    weeks: q.weeks,
  });
  res.status(200).json({
    status: 'success',
    data: { preview },
  });
});

export const getPSSettings = catchAsync(async (_req, res) => {
  const settings = await getPlatformSettings();
  res.status(200).json({
    status: 'success',
    data: {
      playstationEnabled: Boolean(settings.playstationEnabled),
      psRecurringEnabled: settings.psRecurringEnabled !== false,
    },
  });
});

export const patchPSSettings = catchAsync(async (req, res) => {
  const { psRecurringEnabled } = matchedData(req, { locations: ['body'] });
  const settings = await getPlatformSettings();
  settings.psRecurringEnabled = Boolean(psRecurringEnabled);
  settings.updatedBy = req.user.id;
  await settings.save();
  res.status(200).json({
    status: 'success',
    data: {
      playstationEnabled: Boolean(settings.playstationEnabled),
      psRecurringEnabled: settings.psRecurringEnabled !== false,
    },
  });
});
