import { matchedData } from 'express-validator';
import { catchAsync, getClubTodayDateString, hostConfig } from '../adapter.js';
import {
  adminCollectPSRemaining,
  adminReschedulePSBooking,
  adminUpdatePSBookingStatus,
  cancelPSBookingByCode,
  createAdminManualPSBooking,
  createPSDraftBooking,
  getAdminPSSchedule,
  getMyPSBookings,
  getPSDraftBooking,
  listAdminPSBookings,
  lookupPSBookingByCode,
  releasePSDraftBooking,
  submitPSCashPaymentProof,
} from '../services/psBooking.service.js';

export const postCreatePSDraft = catchAsync(async (req, res) => {
  const body = matchedData(req, { locations: ['body'], includeOptionals: false });
  const result = await createPSDraftBooking({
    ...body,
    userId: req.user?.id,
    clientIp: req.ip,
  });
  res.status(201).json({
    status: 'success',
    data: result,
  });
});

export const getPSDraft = catchAsync(async (req, res) => {
  const { code } = matchedData(req, { locations: ['params'] });
  const draftToken = req.headers['x-draft-token'] || '';
  const data = await getPSDraftBooking({
    code,
    draftToken,
    userId: req.user?.id,
  });
  res.status(200).json({
    status: 'success',
    data,
  });
});

export const postReleasePSDraft = catchAsync(async (req, res) => {
  const { code } = matchedData(req, { locations: ['params'] });
  const draftToken = req.headers['x-draft-token'] || '';
  const result = await releasePSDraftBooking({
    code,
    draftToken,
    userId: req.user?.id,
  });
  res.status(200).json({
    status: 'success',
    data: result,
  });
});

export const postSubmitPSProof = catchAsync(async (req, res) => {
  const { code } = matchedData(req, { locations: ['params'] });
  const body = matchedData(req, { locations: ['body'], includeOptionals: false });
  const draftToken = req.headers['x-draft-token'] || '';
  const data = await submitPSCashPaymentProof({
    code,
    draftToken,
    userId: req.user?.id,
    ...body,
  });
  res.status(200).json({
    status: 'success',
    data,
  });
});

export const getLookupPSBooking = catchAsync(async (req, res) => {
  const { code } = matchedData(req, { locations: ['params'] });
  const data = await lookupPSBookingByCode(code);
  res.status(200).json({
    status: 'success',
    data,
  });
});

export const getMinePSBookings = catchAsync(async (req, res) => {
  const bookings = await getMyPSBookings(req.user.id);
  res.status(200).json({
    status: 'success',
    data: { bookings },
  });
});

export const postCancelPSBooking = catchAsync(async (req, res) => {
  const { code } = matchedData(req, { locations: ['params'] });
  const body = matchedData(req, { locations: ['body'], includeOptionals: false });
  const result = await cancelPSBookingByCode({
    code,
    customerPhone: body.customerPhone,
    userId: req.user?.id,
    reason: body.reason,
  });
  res.status(200).json({
    status: 'success',
    data: result,
  });
});

export const getAdminSchedule = catchAsync(async (req, res) => {
  const q = matchedData(req, { locations: ['query'], includeOptionals: false });
  const dateStr = q.date || getClubTodayDateString(hostConfig.booking.timezone);
  const data = await getAdminPSSchedule(dateStr);
  res.status(200).json({
    status: 'success',
    data,
  });
});

export const getAdminBookings = catchAsync(async (req, res) => {
  const q = matchedData(req, { locations: ['query'], includeOptionals: false });
  const data = await listAdminPSBookings(q);
  res.status(200).json({
    status: 'success',
    data,
  });
});

export const postAdminManualBooking = catchAsync(async (req, res) => {
  const body = matchedData(req, { locations: ['body'], includeOptionals: false });
  const data = await createAdminManualPSBooking({
    ...body,
    actorId: req.user.id,
  });
  res.status(201).json({
    status: 'success',
    data,
  });
});

export const patchAdminStatus = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const body = matchedData(req, { locations: ['body'], includeOptionals: false });
  const data = await adminUpdatePSBookingStatus({
    bookingId: id,
    ...body,
    actorId: req.user.id,
  });
  res.status(200).json({
    status: 'success',
    data,
  });
});

export const postAdminCollectRemaining = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const body = matchedData(req, { locations: ['body'], includeOptionals: false });
  const booking = await adminCollectPSRemaining({
    bookingId: id,
    ...body,
    actorId: req.user.id,
  });
  res.status(200).json({
    status: 'success',
    data: { booking },
  });
});

export const patchAdminReschedule = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const body = matchedData(req, { locations: ['body'], includeOptionals: false });
  const booking = await adminReschedulePSBooking({
    bookingId: id,
    ...body,
  });
  res.status(200).json({
    status: 'success',
    data: { booking },
  });
});
