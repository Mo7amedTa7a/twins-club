import { matchedData } from 'express-validator';
import { catchAsync } from '../adapter.js';
import {
  addPSSessionExtra,
  cancelPSSession,
  checkoutPSSession,
  extendOrConvertPSSession,
  getLiveConsoleBoard,
  recordQuickCalculatedSession,
  removePSSessionExtra,
  startPSSession,
  switchPSSessionMode,
  transferPSSessionConsole,
} from '../services/psSession.service.js';

export const getPSLiveBoard = catchAsync(async (req, res) => {
  const q = matchedData(req, { locations: ['query'], includeOptionals: false });
  const data = await getLiveConsoleBoard(q);
  res.status(200).json({ status: 'success', data });
});

export const postStartPSSession = catchAsync(async (req, res) => {
  const body = matchedData(req, { locations: ['body'], includeOptionals: false });
  const session = await startPSSession({ ...body, actorId: req.user.id });
  res.status(201).json({ status: 'success', data: { session } });
});

export const patchSwitchPSSessionMode = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const { playMode } = matchedData(req, { locations: ['body'] });
  const session = await switchPSSessionMode({ sessionId: id, playMode });
  res.status(200).json({ status: 'success', data: { session } });
});

export const patchExtendPSSession = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const body = matchedData(req, { locations: ['body'], includeOptionals: false });
  const session = await extendOrConvertPSSession({ sessionId: id, ...body });
  res.status(200).json({ status: 'success', data: { session } });
});

export const patchTransferPSSession = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const { targetConsoleId } = matchedData(req, { locations: ['body'] });
  const session = await transferPSSessionConsole({ sessionId: id, targetConsoleId });
  res.status(200).json({ status: 'success', data: { session } });
});

export const postAddPSSessionExtra = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const body = matchedData(req, { locations: ['body'], includeOptionals: false });
  const session = await addPSSessionExtra({ sessionId: id, ...body });
  res.status(200).json({ status: 'success', data: { session } });
});

export const deletePSSessionExtra = catchAsync(async (req, res) => {
  const { id, extraId } = matchedData(req, { locations: ['params'] });
  const session = await removePSSessionExtra({ sessionId: id, extraId });
  res.status(200).json({ status: 'success', data: { session } });
});

export const postCheckoutPSSession = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const body = matchedData(req, { locations: ['body'], includeOptionals: false });
  const data = await checkoutPSSession({ sessionId: id, ...body, actorId: req.user.id });
  res.status(200).json({ status: 'success', data });
});

export const postCancelPSSession = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const body = matchedData(req, { locations: ['body'], includeOptionals: false });
  const session = await cancelPSSession({ sessionId: id, ...body, actorId: req.user.id });
  res.status(200).json({ status: 'success', data: { session } });
});

export const postQuickCalculatePSSession = catchAsync(async (req, res) => {
  const body = matchedData(req, { locations: ['body'], includeOptionals: false });
  const data = await recordQuickCalculatedSession({ ...body, actorId: req.user.id });
  res.status(201).json({ status: 'success', data });
});
