import { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Badge } from '../../../../components/ui/Badge.jsx';
import { Button } from '../../../../components/ui/Button.jsx';
import { Modal } from '../../../../components/ui/Modal.jsx';
import { Skeleton } from '../../../../components/ui/Skeleton.jsx';
import { formatMoney, getTodayDateStr } from '../../../../utils/bookingPricing.js';
import { psApi } from '../../api.js';
import { PS_UI_CONFIG } from '../../config.js';

const TX_TYPE_LABELS = {
  DEPOSIT_ONLINE: 'عربون أونلاين',
  DEPOSIT_MANUAL: 'عربون / تحويل',
  REMAINING_COLLECTED: 'تحصيل متبقي',
  SESSION_COLLECTED: 'حساب وقت مباشر',
  REFUND: 'استرداد',
  ADJUSTMENT: 'تسوية',
};

export function PSFinanceView({
  consoles,
  onChanged,
  onNotify,
  canViewFinance,
  canManageExpenses,
}) {
  const today = getTodayDateStr();
  const monthStart = `${today.slice(0, 7)}-01`;

  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [consoleId, setConsoleId] = useState('');
  const [subTab, setSubTab] = useState(canViewFinance ? 'summary' : 'expenses');

  const [summary, setSummary] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const [expenseModal, setExpenseModal] = useState(false);
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState('CONTROLLERS');
  const [expAmount, setExpAmount] = useState('');
  const [expConsoleId, setExpConsoleId] = useState('');
  const [expDate, setExpDate] = useState(today);
  const [expNotes, setExpNotes] = useState('');
  const [isSavingExp, setIsSavingExp] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = {};
      if (from) params.from = from;
      if (to) params.to = to;
      if (consoleId) params.consoleId = consoleId;

      const jobs = [];
      if (canViewFinance) {
        jobs.push(
          psApi.getFinanceSummary(params).then((r) => setSummary(r.data?.data || null)),
          psApi.getTransactions(params).then((r) => setTransactions(r.data?.data?.transactions || []))
        );
      }
      if (canViewFinance || canManageExpenses) {
        jobs.push(
          psApi.getExpenses(params).then((r) => setExpenses(r.data?.data?.expenses || []))
        );
      }
      await Promise.all(jobs);
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تحميل البيانات المالية للبلايستيشن.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [from, to, consoleId, canViewFinance, canManageExpenses, onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateExpense = async (e) => {
    e.preventDefault();
    setIsSavingExp(true);
    try {
      await psApi.createExpense({
        title: expTitle.trim(),
        category: expCategory,
        amount: Number(expAmount),
        ...(expConsoleId ? { consoleId: expConsoleId } : {}),
        expenseDate: expDate,
        ...(expNotes.trim() ? { notes: expNotes.trim() } : {}),
      });
      onNotify?.({ type: 'success', message: 'تم تسجيل مصروف البلايستيشن بنجاح.' });
      setExpenseModal(false);
      setExpTitle('');
      setExpAmount('');
      setExpNotes('');
      loadData();
      onChanged?.();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تسجيل المصروف.',
      });
    } finally {
      setIsSavingExp(false);
    }
  };

  const handleVoidExpense = async (exp) => {
    if (!window.confirm(`هل تريد إلغاء المصروف "${exp.title}"؟`)) return;
    try {
      await psApi.voidExpense(exp.id, { voidReason: 'إلغاء من لوحة البلايستيشن' });
      onNotify?.({ type: 'success', message: 'تم إلغاء المصروف.' });
      loadData();
      onChanged?.();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر إلغاء المصروف.',
      });
    }
  };

  const totals = summary?.totals || {};

  return (
    <div className="space-y-5">
      {/* Filter Controls */}
      <section className="bg-surface border border-line rounded-2xl p-4 flex flex-wrap items-end justify-between gap-3 shadow-2xs">
        <div className="flex flex-wrap items-end gap-2.5">
          <div>
            <label className="block text-[11px] font-bold text-ink-muted mb-1">من</label>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="min-h-10 px-2.5 rounded-xl border border-line text-xs font-semibold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-ink-muted mb-1">إلى</label>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="min-h-10 px-2.5 rounded-xl border border-line text-xs font-semibold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-ink-muted mb-1">الجهاز</label>
            <select
              value={consoleId}
              onChange={(e) => setConsoleId(e.target.value)}
              className="min-h-10 px-2.5 rounded-xl border border-line text-xs font-semibold"
            >
              <option value="">كل الأجهزة</option>
              {consoles.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.consoleNumber} — {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {canManageExpenses && (
            <Button size="sm" className="bg-indigo-700 hover:bg-indigo-800" onClick={() => setExpenseModal(true)}>
              <Plus className="w-4 h-4" />
              <span>إضافة مصروف</span>
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={loadData} disabled={isLoading}>
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </section>

      {/* Summary Cards */}
      {canViewFinance && (
        isLoading && !summary ? (
          <Skeleton className="h-28 rounded-2xl" />
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="bg-surface border border-line rounded-xl p-3.5">
              <span className="text-xs font-bold text-ink-muted">العربون المحصّل</span>
              <p className="text-lg font-extrabold text-ink mt-1">{formatMoney(totals.deposits || 0)}</p>
            </div>
            <div className="bg-surface border border-line rounded-xl p-3.5">
              <span className="text-xs font-bold text-ink-muted">تحصيل المتبقي</span>
              <p className="text-lg font-extrabold text-emerald-700 mt-1">
                {formatMoney(totals.remainingCollected || 0)}
              </p>
            </div>
            <div className="bg-surface border border-line rounded-xl p-3.5">
              <span className="text-xs font-bold text-ink-muted">حساب الوقت المباشر</span>
              <p className="text-lg font-extrabold text-indigo-700 mt-1">
                {formatMoney(totals.sessionsCollected || 0)}
              </p>
            </div>
            <div className="bg-surface border border-line rounded-xl p-3.5">
              <span className="text-xs font-bold text-ink-muted">المرتجعات</span>
              <p className="text-lg font-extrabold text-red-600 mt-1">
                {formatMoney(totals.refunds || 0)}
              </p>
            </div>
            <div className="bg-surface border border-line rounded-xl p-3.5">
              <span className="text-xs font-bold text-ink-muted">المصروفات</span>
              <p className="text-lg font-extrabold text-amber-800 mt-1">
                {formatMoney(totals.expenses || 0)}
              </p>
            </div>
            <div className="col-span-2 lg:col-span-1 bg-indigo-50/75 border border-indigo-200 rounded-xl p-3.5">
              <span className="text-xs font-bold text-indigo-900">صافي الربح</span>
              <p
                className={`text-lg font-extrabold mt-1 ${
                  (totals.netProfit || 0) < 0 ? 'text-red-600' : 'text-indigo-900'
                }`}
              >
                {formatMoney(totals.netProfit || 0)}
              </p>
            </div>
          </div>
        )
      )}

      {/* Sub-tabs */}
      <div className="flex gap-2">
        {canViewFinance && (
          <>
            <Button
              size="sm"
              variant={subTab === 'summary' ? 'primary' : 'secondary'}
              onClick={() => setSubTab('summary')}
            >
              إيراد كل جهاز
            </Button>
            <Button
              size="sm"
              variant={subTab === 'transactions' ? 'primary' : 'secondary'}
              onClick={() => setSubTab('transactions')}
            >
              العمليات ({transactions.length})
            </Button>
          </>
        )}
        <Button
          size="sm"
          variant={subTab === 'expenses' ? 'primary' : 'secondary'}
          onClick={() => setSubTab('expenses')}
        >
          المصروفات ({expenses.length})
        </Button>
      </div>

      {/* Console Revenue Breakdown */}
      {subTab === 'summary' && canViewFinance && (
        <div className="bg-surface border border-line rounded-2xl p-4 space-y-2">
          <h3 className="text-sm font-extrabold text-ink mb-2">تفصيل الإيراد حسب الجهاز</h3>
          {(summary?.byConsole || []).length === 0 ? (
            <p className="text-xs text-ink-muted py-4 text-center">لا توجد إيرادات مسجلة في هذه الفترة.</p>
          ) : (
            <div className="divide-y divide-line">
              {summary.byConsole.map((row) => (
                <div
                  key={row.consoleId || row.consoleName}
                  className="py-2.5 flex items-center justify-between text-xs"
                >
                  <div>
                    <strong className="text-ink">{row.consoleName}</strong>
                    <span className="text-ink-muted ms-2">({row.txCount} عملية)</span>
                  </div>
                  <strong className="text-indigo-800 text-sm">{formatMoney(row.netRevenue)}</strong>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Transactions Table */}
      {subTab === 'transactions' && canViewFinance && (
        <div className="bg-surface border border-line rounded-2xl overflow-x-auto">
          <table className="w-full text-xs text-right">
            <thead className="bg-app border-b border-line text-ink-muted">
              <tr>
                <th className="p-3">التاريخ</th>
                <th className="p-3">النوع</th>
                <th className="p-3">الجهاز / الكود</th>
                <th className="p-3">الطريقة</th>
                <th className="p-3">المبلغ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {transactions.map((tx) => (
                <tr key={tx.id}>
                  <td className="p-3 font-semibold">{tx.businessDate}</td>
                  <td className="p-3">
                    <Badge tone={tx.direction === 'IN' ? 'success' : 'danger'}>
                      {TX_TYPE_LABELS[tx.type] || tx.type}
                    </Badge>
                  </td>
                  <td className="p-3">
                    {tx.console?.name || '—'}{' '}
                    {tx.booking?.bookingCode && (
                      <span className="font-mono text-[11px] text-indigo-700" dir="ltr">
                        ({tx.booking.bookingCode})
                      </span>
                    )}
                  </td>
                  <td className="p-3">{tx.paymentMethod}</td>
                  <td
                    className={`p-3 font-extrabold ${
                      tx.direction === 'IN' ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {tx.direction === 'IN' ? '+' : '-'}
                    {formatMoney(tx.amount, tx.currency)}
                  </td>
                </tr>
              ))}
              {transactions.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-ink-muted">
                    لا توجد معاملات مالية في هذه الفترة.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Expenses List */}
      {subTab === 'expenses' && (
        <div className="bg-surface border border-line rounded-2xl divide-y divide-line">
          {expenses.map((exp) => (
            <div key={exp.id} className="p-4 flex items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-extrabold text-ink">{exp.title}</p>
                <p className="text-ink-muted mt-0.5">
                  {PS_UI_CONFIG.expenseCategoryLabels[exp.category] || exp.category} • {exp.expenseDate}
                  {exp.console?.name ? ` • ${exp.console.name}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <strong className="text-red-600 text-sm">{formatMoney(exp.amount, exp.currency)}</strong>
                {canManageExpenses && !exp.isVoided && (
                  <button
                    type="button"
                    onClick={() => handleVoidExpense(exp)}
                    className="p-1.5 rounded-lg hover:bg-red-50 text-red-600 cursor-pointer"
                    title="إلغاء المصروف"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
          {expenses.length === 0 && (
            <p className="p-6 text-center text-xs text-ink-muted">لا توجد مصروفات مسجلة في هذه الفترة.</p>
          )}
        </div>
      )}

      {/* Add Expense Modal */}
      <Modal isOpen={expenseModal} onClose={() => setExpenseModal(false)} title="تسجيل مصروف لصالة البلايستيشن">
        <form onSubmit={handleCreateExpense} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-ink mb-1">بيان المصروف *</label>
            <input
              type="text"
              required
              value={expTitle}
              onChange={(e) => setExpTitle(e.target.value)}
              placeholder="مثال: صيانة دراعات أو شراء لعبة جديدة"
              className="w-full min-h-11 px-3 rounded-xl border border-line text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-ink mb-1">التصنيف</label>
              <select
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-xs font-semibold"
              >
                {Object.entries(PS_UI_CONFIG.expenseCategoryLabels).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-ink mb-1">المبلغ (ج.م) *</label>
              <input
                type="number"
                min="1"
                required
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-ink mb-1">الجهاز (اختياري)</label>
              <select
                value={expConsoleId}
                onChange={(e) => setExpConsoleId(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-xs"
              >
                <option value="">عام للصالة</option>
                {consoles.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.consoleNumber} — {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-ink mb-1">التاريخ</label>
              <input
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-xs font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-ink mb-1">ملاحظات</label>
            <input
              type="text"
              value={expNotes}
              onChange={(e) => setExpNotes(e.target.value)}
              className="w-full min-h-11 px-3 rounded-xl border border-line text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setExpenseModal(false)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={isSavingExp} className="bg-indigo-700 hover:bg-indigo-800">
              {isSavingExp ? 'جاري الحفظ...' : 'حفظ المصروف'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
