import { matchedData } from 'express-validator';
import {
  createExpense,
  getAdminKpiSummary,
  getFinanceSummary,
  listExpenses,
  listTransactions,
  recordRefundTransaction,
  voidExpense,
} from '../services/finance.service.js';
import { catchAsync } from '../utils/catchAsync.js';

export const getKpi = catchAsync(async (_req, res) => {
  const kpi = await getAdminKpiSummary();
  res.status(200).json({
    status: 'success',
    data: { kpi },
  });
});

export const getSummary = catchAsync(async (req, res) => {
  const q = matchedData(req, { locations: ['query'] });
  const summary = await getFinanceSummary(q);
  res.status(200).json({
    status: 'success',
    data: summary,
  });
});

export const getTransactions = catchAsync(async (req, res) => {
  const q = matchedData(req, { locations: ['query'] });
  const result = await listTransactions(q);
  res.status(200).json({
    status: 'success',
    data: result,
  });
});

export const postRefund = catchAsync(async (req, res) => {
  const data = matchedData(req, { locations: ['body'], includeOptionals: false });
  const transaction = await recordRefundTransaction({
    bookingId: data.bookingId,
    amount: data.amount,
    paymentMethod: data.paymentMethod || 'CASH',
    notes: data.notes,
    actorId: req.user.id,
  });

  res.status(201).json({
    status: 'success',
    data: { transaction },
  });
});

export const getExpenses = catchAsync(async (req, res) => {
  const q = matchedData(req, { locations: ['query'] });
  const result = await listExpenses(q);
  res.status(200).json({
    status: 'success',
    data: result,
  });
});

export const postExpense = catchAsync(async (req, res) => {
  const data = matchedData(req, { locations: ['body'], includeOptionals: false });
  const expense = await createExpense({
    title: data.title,
    category: data.category,
    amount: data.amount,
    pitchId: data.pitchId,
    paymentMethod: data.paymentMethod || 'CASH',
    expenseDate: data.expenseDate,
    notes: data.notes,
    actorId: req.user.id,
  });

  res.status(201).json({
    status: 'success',
    data: { expense },
  });
});

export const patchVoidExpense = catchAsync(async (req, res) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const { reason } = matchedData(req, { locations: ['body'] });
  const expense = await voidExpense({
    expenseId: id,
    reason,
    actorId: req.user.id,
  });

  res.status(200).json({
    status: 'success',
    data: { expense },
  });
});
