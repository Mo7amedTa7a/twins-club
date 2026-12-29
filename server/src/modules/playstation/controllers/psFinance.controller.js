import { matchedData } from 'express-validator';
import { catchAsync } from '../adapter.js';
import {
  createPSExpense,
  getAdminPSKpiSummary,
  getPSFinanceSummary,
  listPSExpenses,
  listPSTransactions,
  recordPSRefund,
  voidPSExpense,
} from '../services/psFinance.service.js';

export const getPSKpi = catchAsync(async (_req, res) => {
  const kpi = await getAdminPSKpiSummary();
  res.status(200).json({
    status: 'success',
    data: { kpi },
  });
});

export const getPSSummary = catchAsync(async (req, res) => {
  const q = matchedData(req, { locations: ['query'], includeOptionals: false });
  const summary = await getPSFinanceSummary(q);
  res.status(200).json({
    status: 'success',
    data: summary,
  });
});

export const getPSTransactions = catchAsync(async (req, res) => {
  const q = matchedData(req, { locations: ['query'], includeOptionals: false });
  const data = await listPSTransactions(q);
  res.status(200).json({
    status: 'success',
    data,
  });
});

export const postPSRefund = catchAsync(async (req, res) => {
  const body = matchedData(req, { locations: ['body'], includeOptionals: false });
  const transaction = await recordPSRefund({
    ...body,
    actorId: req.user.id,
  });
  res.status(201).json({
    status: 'success',
    data: { transaction },
  });
});

export const getPSExpenses = catchAsync(async (req, res) => {
  const q = matchedData(req, { locations: ['query'], includeOptionals: false });
  const data = await listPSExpenses(q);
  res.status(200).json({
    status: 'success',
    data,
  });
});

export const postPSExpense = catchAsync(async (req, res) => {
  const body = matchedData(req, { locations: ['body'], includeOptionals: false });
  const expense = await createPSExpense({
    ...body,
    actorId: req.user.id,
  });
  res.status(201).json({
    status: 'success',
    data: { expense },
  });
});

export const patchVoidPSExpense = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const body = matchedData(req, { locations: ['body'], includeOptionals: false });
  const expense = await voidPSExpense({
    expenseId: id,
    voidReason: body.voidReason,
    actorId: req.user.id,
  });
  res.status(200).json({
    status: 'success',
    data: { expense },
  });
});
