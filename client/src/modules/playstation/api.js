import { api } from '../../lib/api.js';

/**
 * Isolated API client for the PlayStation module (/api/playstation/*).
 */
export const psApi = {
  // Public / Customer
  getConsoles: () => api.get('/playstation/consoles'),
  getAvailability: (consoleId, params) =>
    api.get(`/playstation/consoles/${consoleId}/availability`, { params }),
  getRecurringPreview: (consoleId, params) =>
    api.get(`/playstation/consoles/${consoleId}/recurring-preview`, { params }),
  createDraft: (payload) => api.post('/playstation/bookings/draft', payload),
  getDraft: (code, draftToken) =>
    api.get(`/playstation/bookings/draft/${encodeURIComponent(code)}`, {
      headers: draftToken ? { 'x-draft-token': draftToken } : undefined,
    }),
  releaseDraft: (code, draftToken) =>
    api.post(
      `/playstation/bookings/draft/${encodeURIComponent(code)}/release`,
      {},
      { headers: draftToken ? { 'x-draft-token': draftToken } : undefined }
    ),
  submitProof: (code, payload, draftToken) =>
    api.post(`/playstation/bookings/draft/${encodeURIComponent(code)}/submit-proof`, payload, {
      headers: draftToken ? { 'x-draft-token': draftToken } : undefined,
    }),
  getMyBookings: () => api.get('/playstation/bookings/my'),
  lookupByCode: (code) => api.get(`/playstation/bookings/lookup/${encodeURIComponent(code)}`),
  cancelByCode: (code, payload) =>
    api.post(`/playstation/bookings/${encodeURIComponent(code)}/cancel`, payload),

  // Admin Settings & Consoles
  getSettings: () => api.get('/playstation/settings'),
  updateSettings: (payload) => api.patch('/playstation/settings', payload),
  getAdminConsoles: () => api.get('/playstation/consoles/admin/all'),
  createConsole: (payload) => api.post('/playstation/consoles', payload),
  bulkProvisionConsoles: (payload) => api.post('/playstation/consoles/bulk-provision', payload),
  updateConsole: (id, payload) => api.patch(`/playstation/consoles/${id}`, payload),
  deleteConsole: (id) => api.delete(`/playstation/consoles/${id}`),

  // Admin Bookings & Schedule
  getAdminSchedule: (date) => api.get('/playstation/bookings/admin/schedule', { params: { date } }),
  getAdminBookings: (params) => api.get('/playstation/bookings/admin', { params }),
  createManualBooking: (payload) => api.post('/playstation/bookings/admin/manual', payload),
  updateBookingStatus: (id, payload) => api.patch(`/playstation/bookings/admin/${id}/status`, payload),
  collectRemaining: (id, payload) =>
    api.post(`/playstation/bookings/admin/${id}/collect-remaining`, payload),
  rescheduleBooking: (id, payload) =>
    api.patch(`/playstation/bookings/admin/${id}/reschedule`, payload),

  // Admin Finance
  getKpi: () => api.get('/playstation/finance/kpi'),
  getFinanceSummary: (params) => api.get('/playstation/finance/summary', { params }),
  getTransactions: (params) => api.get('/playstation/finance/transactions', { params }),
  recordRefund: (payload) => api.post('/playstation/finance/refunds', payload),
  getExpenses: (params) => api.get('/playstation/finance/expenses', { params }),
  createExpense: (payload) => api.post('/playstation/finance/expenses', payload),
  voidExpense: (id, payload) => api.patch(`/playstation/finance/expenses/${id}/void`, payload),

  // Admin Live Console Timer Sessions (POS)
  getLiveSessionsBoard: (params) => api.get('/playstation/sessions/live', { params }),
  startSession: (payload) => api.post('/playstation/sessions/start', payload),
  quickRecordSession: (payload) => api.post('/playstation/sessions/quick-record', payload),
  switchSessionMode: (id, playMode) =>
    api.patch(`/playstation/sessions/${id}/mode`, { playMode }),
  extendSession: (id, payload) => api.patch(`/playstation/sessions/${id}/extend`, payload),
  transferSession: (id, targetConsoleId) =>
    api.patch(`/playstation/sessions/${id}/transfer`, { targetConsoleId }),
  addSessionExtra: (id, payload) => api.post(`/playstation/sessions/${id}/extras`, payload),
  removeSessionExtra: (id, extraId) =>
    api.delete(`/playstation/sessions/${id}/extras/${extraId}`),
  checkoutSession: (id, payload) => api.post(`/playstation/sessions/${id}/checkout`, payload),
  cancelSession: (id, payload) => api.post(`/playstation/sessions/${id}/cancel`, payload),
};
