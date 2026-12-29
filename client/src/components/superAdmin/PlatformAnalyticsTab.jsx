import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Building2,
  Coins,
  Gamepad2,
  RefreshCw,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import {
  formatMoney,
  getTodayDateStr,
  translateBookingSource,
} from '../../utils/bookingPricing.js';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';
import { Skeleton } from '../ui/Skeleton.jsx';

export function PlatformAnalyticsTab({
  analytics,
  isLoading,
  from,
  to,
  onChangeFrom,
  onChangeTo,
  onRefresh,
}) {
  const today = getTodayDateStr();
  const monthStart = `${today.slice(0, 7)}-01`;
  const currency = analytics?.currency || 'EGP';
  const totals = analytics?.totals || {};
  const kpis = analytics?.kpis || {};
  const dailySeries = analytics?.dailySeries || [];
  const pitchBreakdown = analytics?.pitchBreakdown || [];
  const consoleBreakdown = analytics?.consoleBreakdown || [];
  const moduleSplit = analytics?.moduleSplit || null;
  const sourceBreakdown = analytics?.sourceBreakdown || [];

  return (
    <div className="space-y-6">
      {/* Date Filter Bar */}
      <section className="bg-surface border border-line rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-3.5 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-3 w-full lg:w-auto">
          <div className="grid grid-cols-2 gap-2.5 w-full sm:w-auto">
            <div>
              <label htmlFor="sa-from" className="block text-xs font-bold text-ink-muted mb-1">
                من تاريخ
              </label>
              <input
                id="sa-from"
                type="date"
                value={from}
                onChange={(e) => onChangeFrom(e.target.value)}
                className="w-full min-h-11 px-2.5 sm:px-3 rounded-xl border border-line text-xs sm:text-sm font-semibold"
              />
            </div>
            <div>
              <label htmlFor="sa-to" className="block text-xs font-bold text-ink-muted mb-1">
                إلى تاريخ
              </label>
              <input
                id="sa-to"
                type="date"
                value={to}
                onChange={(e) => onChangeTo(e.target.value)}
                className="w-full min-h-11 px-2.5 sm:px-3 rounded-xl border border-line text-xs sm:text-sm font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 sm:flex items-center gap-1.5 w-full sm:w-auto">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onChangeFrom(today);
                onChangeTo(today);
              }}
            >
              اليوم
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onChangeFrom(monthStart);
                onChangeTo(today);
              }}
            >
              هذا الشهر
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onChangeFrom('');
                onChangeTo('');
              }}
            >
              كل الفترات
            </Button>
          </div>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={onRefresh}
          disabled={isLoading}
          className="w-full sm:w-auto shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          <span>تحديث التحليلات</span>
        </Button>
      </section>

      {/* Executive Summary Cards */}
      {isLoading && !analytics ? (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
          <div className="col-span-2 lg:col-span-1 bg-gradient-to-bl from-amber-50 via-white to-amber-50/40 border border-amber-300 rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-amber-900">أرباحك من المنصة</span>
              <Coins className="w-4 h-4 text-accent-600 shrink-0" aria-hidden="true" />
            </div>
            <p className="text-2xl font-extrabold text-amber-950 mt-2">
              {formatMoney(totals.platformEarnings || 0, currency)}
            </p>
            <p className="text-[11px] text-amber-800 mt-1">
              اليوم: {formatMoney(kpis.todayPlatformEarnings || 0, currency)}
            </p>
          </div>

          <div className="bg-surface border border-line rounded-2xl p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-bold text-ink-muted">حجم الحجوزات</span>
              <Wallet className="w-4 h-4 text-brand-700 shrink-0" aria-hidden="true" />
            </div>
            <p className="text-lg sm:text-xl font-extrabold text-ink mt-2">
              {formatMoney(totals.grossVolume || 0, currency)}
            </p>
            <p className="text-[11px] text-ink-muted mt-1">
              {totals.bookingsCount || 0} حجز مؤكد
            </p>
          </div>

          <div className="bg-surface border border-line rounded-2xl p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-bold text-ink-muted">صافي حصة النادي</span>
              <Building2 className="w-4 h-4 text-turf-700 shrink-0" aria-hidden="true" />
            </div>
            <p className="text-lg sm:text-xl font-extrabold text-turf-700 mt-2">
              {formatMoney(totals.clubShare || 0, currency)}
            </p>
            <p className="text-[11px] text-ink-muted mt-1">
              حجوزات مجانية: {totals.freeBookingsCount || 0}
            </p>
          </div>

          <div className="bg-surface border border-line rounded-2xl p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-bold text-ink-muted">اللاعبون المسجّلون</span>
              <Users className="w-4 h-4 text-brand-700 shrink-0" aria-hidden="true" />
            </div>
            <p className="text-lg sm:text-xl font-extrabold text-brand-900 mt-2">
              {kpis.totalRegisteredCustomers || 0}
            </p>
            <p className="text-[11px] text-ink-muted mt-1">
              بحساب: {totals.registeredBookingsCount || 0} • ضيف: {totals.guestBookingsCount || 0}
            </p>
          </div>

          <div className="bg-surface border border-line rounded-2xl p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-bold text-ink-muted">الفائزون بمجاني</span>
              <Trophy className="w-4 h-4 text-accent-600 shrink-0" aria-hidden="true" />
            </div>
            <p className="text-lg sm:text-xl font-extrabold text-ink mt-2">
              {(kpis.pendingFreeWinners || 0) + (kpis.claimedFreeWinners || 0)}
            </p>
            <p className="text-[11px] text-ink-muted mt-1">
              معلق: <strong className="text-accent-600">{kpis.pendingFreeWinners || 0}</strong> • مستخدم: {kpis.claimedFreeWinners || 0}
            </p>
          </div>
        </div>
      )}

      {/* Daily Platform Earnings Chart */}
      <section className="bg-surface border border-line rounded-2xl p-4 sm:p-5 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="text-sm font-extrabold text-ink">
            أرباح المنصة اليومية مقابل حجم الحجوزات
          </h3>
          <span className="text-xs text-ink-muted">
            إجمالي النقاط الموزعة: <strong>{kpis.totalPointsIssued || 0} نقطة</strong>
          </span>
        </div>

        {dailySeries.length === 0 ? (
          <p className="text-sm text-ink-muted text-center py-10">
            لا توجد حجوزات مؤكدة في الفترة المحددة لعرض التحليلات البيانية.
          </p>
        ) : (
          <div className="h-60 sm:h-72 w-full min-w-0" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailySeries} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                <Tooltip
                  formatter={(value, name) => [
                    formatMoney(value, currency),
                    name === 'platformEarnings' ? 'أرباح المنصة' : 'حجم الحجوزات',
                  ]}
                />
                <Bar
                  dataKey="grossVolume"
                  name="grossVolume"
                  fill="#0B4C8C"
                  radius={[6, 6, 0, 0]}
                />
                <Bar
                  dataKey="platformEarnings"
                  name="platformEarnings"
                  fill="#D97706"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Module Split: Pitches vs PlayStation */}
      {moduleSplit && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-line bg-surface p-4 flex items-center justify-between gap-3">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-brand-800">
                <Trophy className="w-4 h-4" />
                <span>موديول الملاعب</span>
              </span>
              <p className="text-sm font-extrabold text-ink">
                {moduleSplit.pitches?.bookingsCount || 0} حجز • إجمالي{' '}
                {formatMoney(moduleSplit.pitches?.grossVolume || 0, currency)}
              </p>
              <p className="text-xs text-ink-muted">
                حصة النادي: {formatMoney(moduleSplit.pitches?.clubShare || 0, currency)}
              </p>
            </div>
            <div className="text-left">
              <span className="block text-[11px] text-ink-muted">أرباح المنصة</span>
              <strong className="text-base font-extrabold text-accent-600">
                {formatMoney(moduleSplit.pitches?.platformEarnings || 0, currency)}
              </strong>
            </div>
          </div>

          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 flex items-center justify-between gap-3">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-800">
                <Gamepad2 className="w-4 h-4" />
                <span>موديول البلايستيشن</span>
              </span>
              <p className="text-sm font-extrabold text-ink">
                {moduleSplit.playstation?.bookingsCount || 0} حجز • إجمالي{' '}
                {formatMoney(moduleSplit.playstation?.grossVolume || 0, currency)}
              </p>
              <p className="text-xs text-ink-muted">
                حصة الصالة: {formatMoney(moduleSplit.playstation?.clubShare || 0, currency)}
              </p>
            </div>
            <div className="text-left">
              <span className="block text-[11px] text-ink-muted">أرباح المنصة</span>
              <strong className="text-base font-extrabold text-indigo-800">
                {formatMoney(moduleSplit.playstation?.platformEarnings || 0, currency)}
              </strong>
            </div>
          </div>
        </div>
      )}

      {/* Pitch & Source Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-surface border border-line rounded-2xl p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-ink">أداء كل ملعب</h3>
          {pitchBreakdown.length === 0 ? (
            <p className="text-xs text-ink-muted py-4">لا توجد بيانات بعد.</p>
          ) : (
            <div className="space-y-2.5">
              {pitchBreakdown.map((p) => (
                <div
                  key={p.pitchId}
                  className="rounded-xl border border-line bg-app/70 p-3.5 flex items-center justify-between gap-3 text-sm"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-ink">{p.pitchName}</span>
                      {p.pitchType && <Badge tone="brand">{p.pitchType}</Badge>}
                    </div>
                    <span className="text-xs text-ink-muted">
                      {p.bookingsCount} حجز • الإجمالي {formatMoney(p.grossVolume, currency)}
                    </span>
                  </div>
                  <div className="text-left">
                    <span className="block text-xs text-ink-muted">أرباح المنصة</span>
                    <span className="font-extrabold text-accent-600">
                      {formatMoney(p.platformEarnings, currency)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-surface border border-line rounded-2xl p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-ink">توزيع مصادر الحجز</h3>
          {sourceBreakdown.length === 0 ? (
            <p className="text-xs text-ink-muted py-4">لا توجد بيانات بعد.</p>
          ) : (
            <div className="space-y-2.5">
              {sourceBreakdown.map((s) => (
                <div
                  key={s.source}
                  className="rounded-xl border border-line bg-app/70 p-3.5 flex items-center justify-between gap-3 text-sm"
                >
                  <div>
                    <span className="font-extrabold text-ink block">
                      {translateBookingSource(s.source)}
                    </span>
                    <span className="text-xs text-ink-muted">
                      {s.bookingsCount} حجز • الإجمالي {formatMoney(s.grossVolume, currency)}
                    </span>
                  </div>
                  <div className="text-left">
                    <span className="block text-xs text-ink-muted">نصيب المنصة</span>
                    <span className="font-extrabold text-brand-800">
                      {formatMoney(s.platformEarnings, currency)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {consoleBreakdown.length > 0 && (
        <section className="bg-surface border border-indigo-200 rounded-2xl p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-indigo-950 flex items-center gap-2">
            <Gamepad2 className="w-4 h-4 text-indigo-700" />
            <span>أداء أجهزة البلايستيشن</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {consoleBreakdown.map((c) => (
              <div
                key={c.consoleId}
                className="rounded-xl border border-line bg-app/70 p-3.5 flex items-center justify-between gap-3 text-sm"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-ink">{c.consoleName}</span>
                    {c.consoleType && <Badge tone="brand">{c.consoleType}</Badge>}
                  </div>
                  <span className="text-xs text-ink-muted">
                    {c.bookingsCount} حجز • الإجمالي {formatMoney(c.grossVolume, currency)}
                  </span>
                </div>
                <div className="text-left">
                  <span className="block text-xs text-ink-muted">أرباح المنصة</span>
                  <span className="font-extrabold text-indigo-800">
                    {formatMoney(c.platformEarnings, currency)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
