import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Ban, Plus, RefreshCw } from 'lucide-react';
import { api } from '../../lib/api.js';
import {
  formatMoney,
  getTodayDateStr,
  translateExpenseCategory,
  translatePaymentMethod,
  translateTransactionType,
} from '../../utils/bookingPricing.js';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';
import { Modal } from '../ui/Modal.jsx';
import { Skeleton } from '../ui/Skeleton.jsx';

const EXPENSE_CATEGORIES = [
  'MAINTENANCE',
  'UTILITIES',
  'STAFF',
  'EQUIPMENT',
  'MARKETING',
  'RENT',
  'OTHER',
];

export function FinanceView({
  pitches,
  onChanged,
  onNotify,
  canViewFinance = true,
  canManageExpenses = true,
}) {
  const today = getTodayDateStr();
  const monthStart = `${today.slice(0, 7)}-01`;

  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [pitchId, setPitchId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');

  const [summary, setSummary] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  // Add Expense Modal state
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState('MAINTENANCE');
  const [expAmount, setExpAmount] = useState('');
  const [expPitchId, setExpPitchId] = useState('');
  const [expMethod, setExpMethod] = useState('CASH');
  const [expDate, setExpDate] = useState(today);
  const [expNotes, setExpNotes] = useState('');
  const [expSubmitting, setExpSubmitting] = useState(false);
  const [expErrors, setExpErrors] = useState({});

  // Void Expense Modal state
  const [voidTarget, setVoidTarget] = useState(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidSubmitting, setVoidSubmitting] = useState(false);

  const loadFinanceData = useCallback(async () => {
    if (!canViewFinance) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const params = {};
      if (from) params.from = from;
      if (to) params.to = to;
      if (pitchId) params.pitchId = pitchId;
      if (paymentMethod) params.paymentMethod = paymentMethod;

      const expParams = {};
      if (from) expParams.from = from;
      if (to) expParams.to = to;
      if (pitchId) expParams.pitchId = pitchId;

      const [sumRes, txRes, expRes] = await Promise.all([
        api.get('/finance/summary', { params }),
        api.get('/finance/transactions', { params: { ...params, limit: 50 } }),
        api.get('/finance/expenses', { params: { ...expParams, limit: 50 } }),
      ]);

      setSummary(sumRes.data?.data || null);
      setTransactions(txRes.data?.data?.transactions || []);
      setExpenses(expRes.data?.data?.expenses || []);
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر تحميل البيانات المالية.');
    } finally {
      setIsLoading(false);
    }
  }, [from, to, pitchId, paymentMethod]);

  useEffect(() => {
    loadFinanceData();
  }, [loadFinanceData]);

  const handleCreateExpense = async (e) => {
    e.preventDefault();
    const errs = {};
    const amt = Number(expAmount);
    if (expTitle.trim().length < 2) errs.title = 'يرجى إدخال عنوان المصروف.';
    if (Number.isNaN(amt) || amt <= 0) errs.amount = 'يرجى إدخال مبلغ صحيح أكبر من صفر.';
    setExpErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setExpSubmitting(true);
    try {
      const payload = {
        title: expTitle.trim(),
        category: expCategory,
        amount: amt,
        paymentMethod: expMethod,
        expenseDate: expDate,
      };
      if (expPitchId) payload.pitchId = expPitchId;
      if (expNotes.trim()) payload.notes = expNotes.trim();

      await api.post('/finance/expenses', payload);
      onNotify?.({ type: 'success', message: 'تم تسجيل المصروف بنجاح.' });
      setExpenseModalOpen(false);
      setExpTitle('');
      setExpAmount('');
      setExpNotes('');
      loadFinanceData();
      onChanged?.();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تسجيل المصروف.',
      });
    } finally {
      setExpSubmitting(false);
    }
  };

  const handleVoidExpense = async (e) => {
    e.preventDefault();
    if (!voidTarget || voidReason.trim().length < 3) return;
    setVoidSubmitting(true);
    try {
      await api.patch(`/finance/expenses/${voidTarget.id}/void`, {
        reason: voidReason.trim(),
      });
      onNotify?.({ type: 'success', message: 'تم إلغاء المصروف محاسبياً وتحديث صافي الربح.' });
      setVoidTarget(null);
      setVoidReason('');
      loadFinanceData();
      onChanged?.();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر إلغاء المصروف.',
      });
    } finally {
      setVoidSubmitting(false);
    }
  };

  const totals = summary?.totals || {
    totalRevenue: 0,
    depositsReceived: 0,
    remainingCollected: 0,
    totalExpenses: 0,
    netProfit: 0,
  };
  const currency = summary?.currency || 'EGP';
  const chartData = summary?.dailyBreakdown || [];

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <section className="bg-surface border border-line rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink">السجل المالي وتقارير الأرباح</h2>
            <p className="text-xs text-ink-muted mt-0.5">
              سجل مالي موثق للإضافة فقط (Append-Only) مع فصل كامل للإيرادات والمصروفات.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={loadFinanceData} disabled={isLoading}>
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>تحديث</span>
            </Button>
            {canManageExpenses && (
              <Button size="sm" onClick={() => setExpenseModalOpen(true)}>
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>إضافة مصروف</span>
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="fin-from" className="block text-xs font-bold text-ink-muted mb-1">
              من تاريخ
            </label>
            <input
              id="fin-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="w-full min-h-11 px-3 rounded-lg border border-line bg-surface text-sm"
            />
          </div>
          <div>
            <label htmlFor="fin-to" className="block text-xs font-bold text-ink-muted mb-1">
              إلى تاريخ
            </label>
            <input
              id="fin-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-full min-h-11 px-3 rounded-lg border border-line bg-surface text-sm"
            />
          </div>
          <div>
            <label htmlFor="fin-pitch" className="block text-xs font-bold text-ink-muted mb-1">
              الملعب
            </label>
            <select
              id="fin-pitch"
              value={pitchId}
              onChange={(e) => setPitchId(e.target.value)}
              className="w-full min-h-11 px-3 rounded-lg border border-line bg-surface text-sm"
            >
              <option value="">كل الملاعب</option>
              {pitches.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="fin-method" className="block text-xs font-bold text-ink-muted mb-1">
              طريقة الدفع
            </label>
            <select
              id="fin-method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full min-h-11 px-3 rounded-lg border border-line bg-surface text-sm"
            >
              <option value="">كل الطرق</option>
              <option value="CASH">كاش في النادي</option>
              <option value="INSTAPAY">إنستا باي</option>
              <option value="WALLET">محفظة إلكترونية</option>
              <option value="CARD">بطاقة بنكية</option>
              <option value="ONLINE_GATEWAY">بوابة الدفع الإلكتروني</option>
            </select>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 flex items-center justify-between gap-3">
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={loadFinanceData}>
            إعادة المحاولة
          </Button>
        </div>
      )}

      {/* 5 Summary Cards */}
      {isLoading && !summary ? (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-surface border border-line rounded-xl p-3.5 sm:p-4">
            <span className="text-xs font-semibold text-ink-muted">إجمالي الإيرادات</span>
            <p className="text-base sm:text-lg font-bold text-ink mt-1">
              {formatMoney(totals.totalRevenue, currency)}
            </p>
          </div>
          <div className="bg-surface border border-line rounded-xl p-3.5 sm:p-4">
            <span className="text-xs font-semibold text-ink-muted">العربون المحصّل</span>
            <p className="text-base sm:text-lg font-bold text-brand-700 mt-1">
              {formatMoney(totals.depositsReceived, currency)}
            </p>
          </div>
          <div className="bg-surface border border-line rounded-xl p-3.5 sm:p-4">
            <span className="text-xs font-semibold text-ink-muted">المتبقي عند الوصول</span>
            <p className="text-base sm:text-lg font-bold text-turf-700 mt-1">
              {formatMoney(totals.remainingCollected, currency)}
            </p>
          </div>
          <div className="bg-surface border border-line rounded-xl p-3.5 sm:p-4">
            <span className="text-xs font-semibold text-ink-muted">المصروفات</span>
            <p className="text-base sm:text-lg font-bold text-accent-600 mt-1">
              {formatMoney(totals.totalExpenses, currency)}
            </p>
          </div>
          <div className="col-span-2 lg:col-span-1 bg-brand-50/70 border border-brand-600/30 rounded-xl p-3.5 sm:p-4">
            <span className="text-xs font-bold text-brand-800">صافي الربح</span>
            <p
              className={`text-lg font-extrabold mt-1 ${totals.netProfit < 0 ? 'text-red-600' : 'text-brand-800'
                }`}
            >
              {formatMoney(totals.netProfit, currency)}
            </p>
          </div>
        </div>
      )}

      {/* Daily Revenue vs Expenses Chart */}
      <section className="bg-surface border border-line rounded-2xl p-4 sm:p-5 min-w-0">
        <h3 className="text-sm font-bold text-ink mb-4">ملخص الإيرادات والمصروفات اليومي</h3>
        {chartData.length === 0 ? (
          <p className="text-sm text-ink-muted py-8 text-center">
            لا توجد حركات مالية في الفترة المحددة لعرض الرسم البياني.
          </p>
        ) : (
          <div className="h-56 sm:h-64 w-full min-w-0" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                <Tooltip
                  formatter={(value, name) => [
                    formatMoney(value, currency),
                    name === 'revenue' ? 'الإيرادات' : 'المصروفات',
                  ]}
                />
                <Bar dataKey="revenue" name="revenue" fill="#0B4C8C" radius={[6, 6, 0, 0]} />
                <Bar dataKey="expenses" name="expenses" fill="#D97706" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Append-Only Transactions Ledger */}
      <section className="bg-surface border border-line rounded-2xl p-4 sm:p-5 space-y-3">
        <h3 className="text-sm font-bold text-ink">سجل المعاملات المالية</h3>
        {transactions.length === 0 ? (
          <p className="text-sm text-ink-muted py-4">لا توجد معاملات مالية في هذه الفترة.</p>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-2.5">
              {transactions.map((tx) => (
                <div
                  key={tx.id}
                  className="rounded-xl border border-line bg-app/70 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone={tx.direction === 'OUT' ? 'danger' : 'brand'}>
                      {translateTransactionType(tx.type)}
                    </Badge>
                    <span
                      className={`font-extrabold text-sm ${tx.direction === 'OUT' ? 'text-red-600' : 'text-turf-700'
                        }`}
                    >
                      {tx.direction === 'OUT' ? '-' : '+'}
                      {formatMoney(tx.amount, tx.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                    <span className="font-semibold text-ink">{tx.pitch?.name || '-'}</span>
                    <span>{translatePaymentMethod(tx.paymentMethod)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                    <span>{tx.businessDate}</span>
                    {tx.booking?.bookingCode && <span dir="ltr">{tx.booking.bookingCode}</span>}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead>
                  <tr className="border-b border-line text-xs text-ink-muted">
                    <th className="py-2.5 px-2 font-semibold">التاريخ</th>
                    <th className="py-2.5 px-2 font-semibold">النوع</th>
                    <th className="py-2.5 px-2 font-semibold">الملعب / الحجز</th>
                    <th className="py-2.5 px-2 font-semibold">الطريقة</th>
                    <th className="py-2.5 px-2 font-semibold">المبلغ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-3 px-2 whitespace-nowrap text-xs text-ink-muted">
                        {tx.businessDate}
                      </td>
                      <td className="py-3 px-2 whitespace-nowrap">
                        <Badge tone={tx.direction === 'OUT' ? 'danger' : 'brand'}>
                          {translateTransactionType(tx.type)}
                        </Badge>
                      </td>
                      <td className="py-3 px-2 text-xs">
                        <span className="font-semibold text-ink">{tx.pitch?.name || '-'}</span>
                        {tx.booking?.bookingCode && (
                          <span className="block text-ink-muted" dir="ltr">
                            {tx.booking.bookingCode}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-2 text-xs text-ink-muted whitespace-nowrap">
                        {translatePaymentMethod(tx.paymentMethod)}
                      </td>
                      <td
                        className={`py-3 px-2 font-bold whitespace-nowrap ${tx.direction === 'OUT' ? 'text-red-600' : 'text-turf-700'
                          }`}
                      >
                        {tx.direction === 'OUT' ? '-' : '+'}
                        {formatMoney(tx.amount, tx.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Expenses Table */}
      <section className="bg-surface border border-line rounded-2xl p-4 sm:p-5 space-y-3">
        <h3 className="text-sm font-bold text-ink">سجل المصروفات</h3>
        {expenses.length === 0 ? (
          <p className="text-sm text-ink-muted py-4">لا توجد مصروفات مسجلة في هذه الفترة.</p>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-2.5">
              {expenses.map((exp) => (
                <div
                  key={exp.id}
                  className="rounded-xl border border-line bg-app/70 p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-bold text-sm text-ink block truncate">{exp.title}</span>
                      <span className="text-[11px] text-ink-muted">
                        {exp.expenseDate} • {exp.pitch?.name || 'النادي بالكامل'}
                      </span>
                    </div>
                    <span className="font-extrabold text-sm text-accent-600 shrink-0">
                      {formatMoney(exp.amount, exp.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <Badge tone="neutral">{translateExpenseCategory(exp.category)}</Badge>
                    {canManageExpenses && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setVoidTarget(exp);
                          setVoidReason('');
                        }}
                      >
                        <Ban className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
                        <span>إلغاء</span>
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead>
                  <tr className="border-b border-line text-xs text-ink-muted">
                    <th className="py-2.5 px-2 font-semibold">التاريخ</th>
                    <th className="py-2.5 px-2 font-semibold">البند</th>
                    <th className="py-2.5 px-2 font-semibold">التصنيف</th>
                    <th className="py-2.5 px-2 font-semibold">الملعب</th>
                    <th className="py-2.5 px-2 font-semibold">المبلغ</th>
                    <th className="py-2.5 px-2 font-semibold">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {expenses.map((exp) => (
                    <tr key={exp.id}>
                      <td className="py-3 px-2 whitespace-nowrap text-xs text-ink-muted">
                        {exp.expenseDate}
                      </td>
                      <td className="py-3 px-2 font-semibold text-ink">{exp.title}</td>
                      <td className="py-3 px-2 text-xs">
                        <Badge tone="neutral">{translateExpenseCategory(exp.category)}</Badge>
                      </td>
                      <td className="py-3 px-2 text-xs text-ink-muted">
                        {exp.pitch?.name || 'النادي بالكامل'}
                      </td>
                      <td className="py-3 px-2 font-bold text-accent-600 whitespace-nowrap">
                        {formatMoney(exp.amount, exp.currency)}
                      </td>
                      <td className="py-3 px-2">
                        {canManageExpenses ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setVoidTarget(exp);
                              setVoidReason('');
                            }}
                          >
                            <Ban className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
                            <span>إلغاء</span>
                          </Button>
                        ) : (
                          <span className="text-xs text-ink-muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Add Expense Modal */}
      <Modal
        isOpen={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        title="تسجيل مصروف جديد"
        subtitle="يتم خصم المصروف تلقائياً من صافي الربح في التقارير"
      >
        <form onSubmit={handleCreateExpense} noValidate className="space-y-4">
          <div>
            <label htmlFor="exp-title" className="block text-xs font-bold text-ink mb-1">
              عنوان المصروف
            </label>
            <input
              id="exp-title"
              type="text"
              value={expTitle}
              onChange={(e) => setExpTitle(e.target.value)}
              placeholder="مثال: صيانة كشافات الملعب"
              className="w-full min-h-11 px-3 rounded-lg border border-line text-sm"
            />
            {expErrors.title && <p className="text-xs text-red-600 mt-1">{expErrors.title}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="exp-cat" className="block text-xs font-bold text-ink mb-1">
                التصنيف
              </label>
              <select
                id="exp-cat"
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value)}
                className="w-full min-h-11 px-3 rounded-lg border border-line text-sm"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {translateExpenseCategory(c)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="exp-amount" className="block text-xs font-bold text-ink mb-1">
                المبلغ (ج.م)
              </label>
              <input
                id="exp-amount"
                type="number"
                min="1"
                step="0.5"
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                className="w-full min-h-11 px-3 rounded-lg border border-line text-sm"
              />
              {expErrors.amount && (
                <p className="text-xs text-red-600 mt-1">{expErrors.amount}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="exp-pitch" className="block text-xs font-bold text-ink mb-1">
                الملعب (اختياري)
              </label>
              <select
                id="exp-pitch"
                value={expPitchId}
                onChange={(e) => setExpPitchId(e.target.value)}
                className="w-full min-h-11 px-3 rounded-lg border border-line text-sm"
              >
                <option value="">مصروف عام للنادي</option>
                {pitches.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="exp-date" className="block text-xs font-bold text-ink mb-1">
                التاريخ
              </label>
              <input
                id="exp-date"
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="w-full min-h-11 px-3 rounded-lg border border-line text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="exp-method" className="block text-xs font-bold text-ink mb-1">
              طريقة الدفع
            </label>
            <select
              id="exp-method"
              value={expMethod}
              onChange={(e) => setExpMethod(e.target.value)}
              className="w-full min-h-11 px-3 rounded-lg border border-line text-sm"
            >
              <option value="CASH">كاش</option>
              <option value="INSTAPAY">إنستا باي</option>
              <option value="BANK_TRANSFER">تحويل بنكي</option>
              <option value="WALLET">محفظة إلكترونية</option>
            </select>
          </div>

          <div>
            <label htmlFor="exp-notes" className="block text-xs font-bold text-ink mb-1">
              ملاحظات (اختياري)
            </label>
            <input
              id="exp-notes"
              type="text"
              value={expNotes}
              onChange={(e) => setExpNotes(e.target.value)}
              className="w-full min-h-11 px-3 rounded-lg border border-line text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setExpenseModalOpen(false)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={expSubmitting}>
              {expSubmitting ? 'جاري الحفظ...' : 'حفظ المصروف'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Void Expense Modal */}
      <Modal
        isOpen={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        title="إلغاء مصروف محاسبياً"
        subtitle={voidTarget ? `${voidTarget.title} - ${formatMoney(voidTarget.amount)}` : ''}
      >
        <form onSubmit={handleVoidExpense} className="space-y-4">
          <div>
            <label htmlFor="void-reason" className="block text-xs font-bold text-ink mb-1">
              سبب الإلغاء (مطلوب لسجل المراجعة)
            </label>
            <input
              id="void-reason"
              type="text"
              required
              minLength={3}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="مثال: إدخال مكرر بالخطأ"
              className="w-full min-h-11 px-3 rounded-lg border border-line text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setVoidTarget(null)}>
              تراجع
            </Button>
            <Button
              type="submit"
              variant="danger"
              disabled={voidSubmitting || voidReason.trim().length < 3}
            >
              {voidSubmitting ? 'جاري الإلغاء...' : 'تأكيد الإلغاء'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
