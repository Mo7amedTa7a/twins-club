import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Filter,
  Gift,
  Image as ImageIcon,
  Phone,
  RefreshCw,
  Repeat,
  Search,
  Trophy,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api.js';
import {
  addDays,
  formatDateAr,
  formatMoney,
  formatSlotRangeAr,
  getTodayDateStr,
  translateBookingSource,
  translateBookingStatus,
  translatePaymentMethod,
} from '../../utils/bookingPricing.js';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';
import { Modal } from '../ui/Modal.jsx';
import { Skeleton } from '../ui/Skeleton.jsx';

const STATUS_FILTERS = [
  { id: '', label: 'الكل' },
  { id: 'PENDING_ADMIN_REVIEW', label: 'مراجعة إيصالات الدفع' },
  { id: 'PENDING_PAYMENT', label: 'بانتظار التأكيد' },
  { id: 'DRAFT_LOCKED', label: 'قيد الدفع (10د)' },
  { id: 'CONFIRMED', label: 'مؤكد' },
  { id: 'COMPLETED', label: 'مكتمل' },
  { id: 'REJECTED', label: 'مرفوض' },
  { id: 'CANCELLED', label: 'ملغي' },
  { id: 'EXPIRED', label: 'منتهي الصلاحية' },
];

function statusTone(status) {
  if (status === 'CONFIRMED' || status === 'COMPLETED') return 'success';
  if (status === 'PENDING_PAYMENT' || status === 'PENDING_ADMIN_REVIEW' || status === 'DRAFT_LOCKED') {
    return 'warning';
  }
  if (status === 'CANCELLED' || status === 'NO_SHOW' || status === 'REJECTED') return 'danger';
  return 'neutral';
}

function formatClockCairo(dateValue) {
  if (!dateValue) return '';
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(dateValue));
  } catch {
    return '';
  }
}

export function AdminBookingsView({
  pitches = [],
  refreshKey = 0,
  onSelectBooking,
  onChanged,
  onPendingCountChange,
  onNotify,
  canReviewPayments = true,
  canCancelReschedule = true,
}) {
  const todayStr = getTodayDateStr();
  const tomorrowStr = addDays(todayStr, 1);

  const [dateScope, setDateScope] = useState('upcoming'); // upcoming | all | single
  const [singleDate, setSingleDate] = useState(todayStr);
  const [statusFilter, setStatusFilter] = useState('');
  const [pitchFilter, setPitchFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [bookings, setBookings] = useState([]);
  const [matchedMember, setMatchedMember] = useState(null);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [pendingCount, setPendingCount] = useState(0);
  const [reviewCount, setReviewCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [confirmingId, setConfirmingId] = useState(null);
  const [rejectingId, setRejectingId] = useState(null);
  const [cancellingTargetId, setCancellingTargetId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const [previewProofBooking, setPreviewProofBooking] = useState(null);

  const loadBookings = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = {
        page,
        limit: 50,
      };
      if (dateScope === 'upcoming') {
        params.from = todayStr;
        params.sort = 'date_asc';
      } else if (dateScope === 'single') {
        params.date = singleDate;
        params.sort = 'date_asc';
      } else {
        params.sort = 'date_desc';
      }

      if (statusFilter) params.status = statusFilter;
      if (pitchFilter) params.pitchId = pitchFilter;
      if (appliedSearch) params.search = appliedSearch;

      const res = await api.get('/bookings/admin', { params });
      const data = res.data?.data || {};
      setBookings(data.bookings || []);
      setMatchedMember(data.member || null);
      setPagination(data.pagination || { page: 1, totalPages: 1, total: 0 });
      const pCount = Number(data.pendingCount || 0);
      setPendingCount(pCount);
      setReviewCount(Number(data.reviewCount || 0));
      onPendingCountChange?.(pCount);
    } catch (err) {
      setError(err.response?.data?.message || 'تعذر تحميل قائمة الحجوزات.');
    } finally {
      setIsLoading(false);
    }
  }, [
    page,
    dateScope,
    todayStr,
    singleDate,
    statusFilter,
    pitchFilter,
    appliedSearch,
    onPendingCountChange,
  ]);

  useEffect(() => {
    loadBookings();
  }, [loadBookings, refreshKey]);

  const groupedDays = useMemo(() => {
    const groups = [];
    const byDate = new Map();
    for (const b of bookings) {
      if (!byDate.has(b.date)) {
        const entry = {
          date: b.date,
          items: [],
          pendingCount: 0,
          confirmedTotal: 0,
        };
        byDate.set(b.date, entry);
        groups.push(entry);
      }
      const g = byDate.get(b.date);
      g.items.push(b);
      if (b.status === 'PENDING_PAYMENT' || b.status === 'PENDING_ADMIN_REVIEW') {
        g.pendingCount += 1;
      }
      if (b.status === 'CONFIRMED' || b.status === 'COMPLETED') {
        g.confirmedTotal += Number(b.totalAmount || 0);
      }
    }
    return groups;
  }, [bookings]);

  const handleQuickConfirm = async (booking) => {
    setConfirmingId(booking.id);
    try {
      const method = ['CASH', 'INSTAPAY', 'WALLET', 'CARD', 'ONLINE_GATEWAY', 'OTHER'].includes(
        booking.paymentMethod
      )
        ? booking.paymentMethod
        : 'INSTAPAY';

      await api.patch(`/bookings/admin/${booking.id}/status`, {
        status: 'CONFIRMED',
        depositPaid: booking.depositRequired,
        paymentMethod: method,
        scope: 'SINGLE',
      });
      onNotify?.({
        type: 'success',
        message: `تم تأكيد الحجز ${booking.bookingCode} وتسجيله مالياً بنجاح.`,
      });
      loadBookings();
      onChanged?.();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تأكيد الحجز.',
      });
    } finally {
      setConfirmingId(null);
    }
  };

  const handleQuickReject = async (booking) => {
    setRejectingId(booking.id);
    try {
      await api.patch(`/bookings/admin/${booking.id}/status`, {
        status: 'REJECTED',
        cancelReason: 'رفض إيصال التحويل الكاش — لم يتم التأكد من وصول المبلغ',
        scope: 'SINGLE',
      });
      onNotify?.({
        type: 'info',
        message: `تم رفض التحويل للحجز ${booking.bookingCode} وإتاحة الميعاد للجميع.`,
      });
      loadBookings();
      onChanged?.();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر رفض الحجز.',
      });
    } finally {
      setRejectingId(null);
    }
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  };

  const handleDirectCancel = async (booking, { refundCollected = false } = {}) => {
    setCancellingId(booking.id);
    try {
      const method = ['CASH', 'INSTAPAY', 'WALLET', 'CARD', 'ONLINE_GATEWAY', 'OTHER'].includes(
        booking.paymentMethod
      )
        ? booking.paymentMethod
        : 'CASH';

      await api.patch(`/bookings/admin/${booking.id}/status`, {
        status: 'CANCELLED',
        cancelReason: 'إلغاء من الإدارة',
        paymentMethod: method,
        refundCollected,
        scope: 'SINGLE',
      });
      setCancellingTargetId(null);
      onNotify?.({
        type: 'success',
        message: refundCollected
          ? `تم إلغاء الحجز ${booking.bookingCode} وتسجيل استرداد المبلغ وتحرير الميعاد.`
          : `تم إلغاء الحجز ${booking.bookingCode} وتحرير الساعات للآخرين.`,
      });
      loadBookings();
      onChanged?.();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر إلغاء الحجز.',
      });
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <section className="space-y-5">
      {/* Filter & Search Toolbar */}
      <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-line/70">
          <div>
            <h2 className="text-base font-extrabold text-ink flex items-center gap-2">
              <Calendar className="w-5 h-5 text-brand-700" aria-hidden="true" />
              <span>سجل الحجوزات بالأيام وكامل التفاصيل</span>
              {pendingCount > 0 && (
                <Badge tone="warning">{pendingCount} بانتظار التأكيد</Badge>
              )}
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              تصل هنا كل حجوزات اللاعبين أونلاين والمباشرة مرتبة بالأيام مع بيانات العميل والتفاصيل المالية وأزرار التأكيد السريع.
            </p>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={loadBookings}
            disabled={isLoading}
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>تحديث القائمة</span>
          </Button>
        </div>

        {/* Status Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_FILTERS.map((s) => {
            const active = statusFilter === s.id;
            return (
              <button
                key={s.id || 'all'}
                type="button"
                onClick={() => {
                  setPage(1);
                  setStatusFilter(s.id);
                }}
                className={`min-h-9 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-brand-700 border-brand-800 text-white shadow-2xs'
                    : 'bg-app border-line text-ink-muted hover:text-ink hover:bg-slate-100'
                }`}
              >
                {s.label}
                {s.id === 'PENDING_ADMIN_REVIEW' && reviewCount > 0 ? ` (${reviewCount})` : ''}
                {s.id === 'PENDING_PAYMENT' && pendingCount > reviewCount
                  ? ` (${pendingCount - reviewCount})`
                  : ''}
              </button>
            );
          })}
        </div>

        {/* Date Scope, Pitch & Search Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4 space-y-1">
            <label htmlFor="bk-date-scope" className="block text-[11px] font-bold text-ink-muted">
              نطاق الأيام
            </label>
            <div className="flex items-center gap-2">
              <select
                id="bk-date-scope"
                value={dateScope}
                onChange={(e) => {
                  setPage(1);
                  setDateScope(e.target.value);
                }}
                className="flex-1 min-h-11 px-3 rounded-xl border border-line bg-surface text-xs sm:text-sm font-bold text-ink"
              >
                <option value="upcoming">من اليوم والأيام القادمة</option>
                <option value="all">كل الأيام (الأحدث تاريخاً أولاً)</option>
                <option value="single">يوم محدد فقط</option>
              </select>
              {dateScope === 'single' && (
                <input
                  type="date"
                  value={singleDate}
                  onChange={(e) => {
                    if (e.target.value) {
                      setPage(1);
                      setSingleDate(e.target.value);
                    }
                  }}
                  aria-label="تاريخ محدد"
                  className="min-h-11 px-2.5 rounded-xl border border-line bg-surface text-xs font-bold"
                />
              )}
            </div>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label htmlFor="bk-pitch-filter" className="block text-[11px] font-bold text-ink-muted">
              الملعب
            </label>
            <div className="relative">
              <Filter
                className="w-3.5 h-3.5 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <select
                id="bk-pitch-filter"
                value={pitchFilter}
                onChange={(e) => {
                  setPage(1);
                  setPitchFilter(e.target.value);
                }}
                className="w-full min-h-11 pr-8 pl-3 rounded-xl border border-line bg-surface text-xs sm:text-sm font-bold text-ink"
              >
                <option value="">كل الملاعب</option>
                {pitches.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.type})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <form onSubmit={handleSearchSubmit} className="md:col-span-5 flex items-end gap-2">
            <div className="flex-1 space-y-1">
              <label htmlFor="bk-search" className="block text-[11px] font-bold text-ink-muted">
                بحث سريع (الاسم / الهاتف / كود الحجز أو كود اللاعب TCU-...)
              </label>
              <div className="relative">
                <Search
                  className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="bk-search"
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="مثال: أحمد أو 010... أو TC-... أو TCU-..."
                  className="w-full min-h-11 pr-9 pl-3 rounded-xl border border-line bg-surface text-xs sm:text-sm"
                />
              </div>
            </div>
            <Button type="submit" variant="primary" className="shrink-0">
              بحث
            </Button>
            {appliedSearch && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setSearchInput('');
                  setAppliedSearch('');
                  setPage(1);
                }}
                className="shrink-0"
              >
                مسح
              </Button>
            )}
          </form>
        </div>
      </div>

      {/* Loading / Error / Empty */}
      {isLoading && (
        <div className="space-y-4">
          <Skeleton className="h-32 w-full rounded-2xl" />
          <Skeleton className="h-32 w-full rounded-2xl" />
        </div>
      )}

      {error && !isLoading && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center space-y-3">
          <p className="text-sm font-bold text-red-900">{error}</p>
          <Button variant="secondary" onClick={loadBookings}>
            إعادة المحاولة
          </Button>
        </div>
      )}

      {!isLoading && !error && matchedMember && (
        <div className="stadium-hero-bg text-white rounded-3xl p-5 shadow-md space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <UserCheck className="w-5 h-5 text-emerald-300" aria-hidden="true" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-extrabold">{matchedMember.name}</h3>
                  <span
                    dir="ltr"
                    className="px-2.5 py-0.5 rounded-lg bg-amber-400/20 border border-amber-300/40 text-amber-200 text-xs font-extrabold tracking-wider"
                  >
                    {matchedMember.memberCode}
                  </span>
                </div>
                <a
                  href={`tel:${matchedMember.phone}`}
                  dir="ltr"
                  className="inline-flex items-center gap-1 text-xs font-bold text-blue-100 hover:underline mt-0.5"
                >
                  <Phone className="w-3 h-3" aria-hidden="true" />
                  <span>{matchedMember.phone}</span>
                </a>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="rounded-xl bg-white/10 border border-white/20 px-3 py-1.5 flex items-center gap-1.5">
                <Trophy className="w-4 h-4 text-amber-300" aria-hidden="true" />
                <span className="font-extrabold text-amber-200">
                  {matchedMember.pointsBalance || 0} / {matchedMember.freeBookingThreshold || 5000} نقطة
                </span>
              </div>
              <span className="rounded-xl bg-white/10 border border-white/20 px-3 py-1.5 font-bold text-blue-100">
                الإجمالي: {matchedMember.lifetimePointsEarned || 0} نقطة
              </span>
            </div>
          </div>

          {matchedMember.rewards && matchedMember.rewards.length > 0 && (
            <div className="pt-2 border-t border-white/15 flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 font-bold text-amber-200">
                <Gift className="w-3.5 h-3.5" aria-hidden="true" />
                <span>القسائم:</span>
              </span>
              {matchedMember.rewards.map((r) => (
                <span
                  key={r.id || r._id || r.rewardCode}
                  dir="ltr"
                  className={`px-2 py-0.5 rounded-lg font-extrabold border ${
                    r.status === 'PENDING_CLAIM'
                      ? 'bg-emerald-400/20 border-emerald-300/40 text-emerald-200'
                      : 'bg-white/10 border-white/20 text-blue-100'
                  }`}
                >
                  {r.rewardCode} ({r.status === 'PENDING_CLAIM' ? 'متاحة' : 'مُستخدمة'})
                </span>
              ))}
            </div>
          )}

          {groupedDays.length === 0 && dateScope !== 'all' && (
            <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-100">
              <span>لا توجد حجوزات لهذا اللاعب ضمن نطاق الأيام المحدد حالياً.</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setPage(1);
                  setDateScope('all');
                }}
              >
                عرض كل الحجوزات (السابقة والقادمة)
              </Button>
            </div>
          )}
        </div>
      )}

      {!isLoading && !error && groupedDays.length === 0 && (
        <div className="bg-surface border border-line rounded-2xl p-10 text-center space-y-2">
          <Calendar className="w-9 h-9 text-ink-muted mx-auto" aria-hidden="true" />
          <p className="text-sm font-extrabold text-ink">لا توجد حجوزات مطابقة لهذه التصفية</p>
          <p className="text-xs text-ink-muted">
            جرّب اختيار «كل الأيام» أو مسح الفلاتر لعرض جميع الحجوزات السابقة والقادمة.
          </p>
        </div>
      )}

      {/* Day-by-Day Grouped Bookings */}
      {!isLoading && !error && groupedDays.length > 0 && (
        <div className="space-y-6">
          {groupedDays.map((dayGroup) => {
            const relChip =
              dayGroup.date === todayStr
                ? 'اليوم'
                : dayGroup.date === tomorrowStr
                  ? 'غداً'
                  : null;

            return (
              <div
                key={dayGroup.date}
                className="bg-surface border border-line rounded-3xl overflow-hidden shadow-2xs"
              >
                {/* Sticky-style Day Banner */}
                <div className="bg-brand-50/85 border-b border-line px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="h-8 w-8 rounded-xl bg-brand-700 text-white flex items-center justify-center shrink-0">
                      <Calendar className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <h3 className="text-sm sm:text-base font-extrabold text-brand-950">
                      {formatDateAr(dayGroup.date)}
                    </h3>
                    {relChip && <Badge tone="brand">{relChip}</Badge>}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                    <span className="px-2.5 py-1 rounded-lg bg-white border border-line text-ink">
                      {dayGroup.items.length} حجز
                    </span>
                    {dayGroup.pendingCount > 0 && (
                      <Badge tone="warning">{dayGroup.pendingCount} معلّق</Badge>
                    )}
                    {dayGroup.confirmedTotal > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-turf-700">
                        مؤكد: {formatMoney(dayGroup.confirmedTotal)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Day Bookings Cards */}
                <div className="divide-y divide-line">
                  {dayGroup.items.map((b) => {
                    const isAwaitingReview = b.status === 'PENDING_ADMIN_REVIEW';
                    const isPending = b.status === 'PENDING_PAYMENT' || isAwaitingReview;
                    const isDraftLocked = b.status === 'DRAFT_LOCKED';
                    const isPaidUpfront = b.isFullPrepayment && b.remainingOnSite === 0;
                    const collected = Number(b.depositPaid || 0) + Number(b.remainingPaid || 0);

                    return (
                      <motion.div
                        key={b.id}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className={`p-4 sm:p-5 space-y-3 transition-colors ${
                          isPending || isDraftLocked
                            ? 'bg-amber-50/35 hover:bg-amber-50/60'
                            : 'hover:bg-app/60'
                        }`}
                      >
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          {/* Primary Booking Identity */}
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-extrabold text-sm sm:text-base text-brand-900" dir="ltr">
                                {b.bookingCode}
                              </span>
                              <Badge tone={statusTone(b.status)}>
                                {translateBookingStatus(b.status)}
                              </Badge>
                              <Badge tone="neutral">{translateBookingSource(b.source)}</Badge>
                              {b.isRecurring && (
                                <Badge tone="brand">
                                  <Repeat className="w-3 h-3" aria-hidden="true" /> أسبوع{' '}
                                  {b.seriesWeekIndex || 1}/{b.seriesTotalWeeks || 1} ({b.seriesCode})
                                </Badge>
                              )}
                              {b.isFreeRewardBooking && <Badge tone="success">مكافأة نقاط</Badge>}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-ink">
                              <span className="font-extrabold text-brand-800">
                                {b.pitch?.name || 'ملعب'} ({b.pitch?.type || ''})
                              </span>
                              <span className="inline-flex items-center gap-1 font-bold text-ink">
                                <Clock className="w-3.5 h-3.5 text-brand-700" aria-hidden="true" />
                                {formatSlotRangeAr(b.startTimeLabel, b.endTimeLabel)} ({b.durationHours} س)
                              </span>
                              {isPending && b.lockExpiresAt && (
                                <span className="text-xs font-bold text-amber-800">
                                  ينتهي القفل: {formatClockCairo(b.lockExpiresAt)}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                              <span>
                                العميل:{' '}
                                <strong className="text-ink">
                                  {b.customerName || 'بانتظار رفع البيانات'}
                                </strong>
                              </span>
                              {b.customerPhone && (
                                <a
                                  href={`tel:${b.customerPhone}`}
                                  dir="ltr"
                                  className="inline-flex items-center gap-1 font-extrabold text-brand-700 hover:underline"
                                >
                                  <Phone className="w-3 h-3" aria-hidden="true" />
                                  <span>{b.customerPhone}</span>
                                </a>
                              )}
                              {b.paymentMethod && (
                                <span>
                                  الدفع:{' '}
                                  <strong className="text-ink">
                                    {translatePaymentMethod(b.paymentMethod)}
                                  </strong>
                                </span>
                              )}
                            </div>

                            {(b.paymentProof?.imageUrl || b.paymentProof?.imageDataUrl) && (
                              <div className="rounded-2xl border border-amber-300 bg-white p-3 flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => setPreviewProofBooking(b)}
                                    className="h-14 w-14 rounded-xl overflow-hidden border border-line bg-app shrink-0 cursor-pointer hover:opacity-90"
                                    title="عرض صورة التحويل بالحجم الكامل"
                                  >
                                    <img
                                      src={b.paymentProof.imageUrl || b.paymentProof.imageDataUrl}
                                      alt={`إيصال ${b.bookingCode}`}
                                      className="h-full w-full object-cover"
                                    />
                                  </button>
                                  <div className="text-xs space-y-0.5 min-w-0">
                                    <span className="font-extrabold text-brand-900 flex items-center gap-1">
                                      <ImageIcon className="w-3.5 h-3.5 text-brand-700 shrink-0" aria-hidden="true" />
                                      <span>إيصال تحويل كاش مرفق</span>
                                    </span>
                                    <div className="text-[11px] text-ink-muted flex flex-wrap gap-x-3">
                                      {b.paymentProof.cashNumberUsed && (
                                        <span>إلى: <strong dir="ltr">{b.paymentProof.cashNumberUsed}</strong></span>
                                      )}
                                      {b.paymentProof.senderPhone && (
                                        <span>من: <strong dir="ltr">{b.paymentProof.senderPhone}</strong></span>
                                      )}
                                      {b.paymentProof.transferReference && (
                                        <span>مرجع: <strong>{b.paymentProof.transferReference}</strong></span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => setPreviewProofBooking(b)}
                                >
                                  معاينة الإيصال
                                </Button>
                              </div>
                            )}

                            {b.notes && (
                              <p className="inline-flex items-center gap-1 text-xs text-ink-muted bg-white border border-line rounded-lg px-2.5 py-1">
                                <FileText className="w-3.5 h-3.5 text-brand-700 shrink-0" aria-hidden="true" />
                                <span>ملاحظات: {b.notes}</span>
                              </p>
                            )}
                          </div>

                          {/* Financial Summary + Actions */}
                          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-between gap-2.5 shrink-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="px-2.5 py-1.5 rounded-xl bg-app border border-line">
                                الإجمالي: <strong>{formatMoney(b.totalAmount, b.currency)}</strong>
                              </span>
                              {isPending ? (
                                <span className="px-2.5 py-1.5 rounded-xl bg-amber-100/80 border border-amber-300 text-amber-950 font-bold">
                                  المطلوب تأكيده: {formatMoney(b.depositRequired, b.currency)}
                                </span>
                              ) : (
                                <span className="px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-turf-700 font-bold">
                                  المحصّل: {formatMoney(collected, b.currency)}
                                </span>
                              )}
                              <span
                                className={`px-2.5 py-1.5 rounded-xl border font-bold ${
                                  isPaidUpfront || b.remainingOnSite === 0
                                    ? 'bg-emerald-50 border-emerald-200 text-turf-700'
                                    : 'bg-amber-50 border-amber-200 text-amber-950'
                                }`}
                              >
                                {isPaidUpfront
                                  ? 'مدفوع بالكامل مقدماً'
                                  : `متبقي: ${formatMoney(b.remainingOnSite, b.currency)}`}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {isPending && canReviewPayments && (
                                <Button
                                  variant="primary"
                                  size="sm"
                                  disabled={
                                    confirmingId === b.id ||
                                    rejectingId === b.id ||
                                    cancellingId === b.id
                                  }
                                  onClick={() => handleQuickConfirm(b)}
                                >
                                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                                  <span>
                                    {confirmingId === b.id
                                      ? 'جاري التأكيد...'
                                      : isAwaitingReview
                                        ? 'تأكيد وصول التحويل'
                                        : 'تأكيد سريع الآن'}
                                  </span>
                                </Button>
                              )}
                              {isAwaitingReview && canReviewPayments && (
                                <Button
                                  variant="danger"
                                  size="sm"
                                  disabled={confirmingId === b.id || rejectingId === b.id}
                                  onClick={() => handleQuickReject(b)}
                                >
                                  <XCircle className="w-4 h-4" aria-hidden="true" />
                                  <span>{rejectingId === b.id ? 'جاري الرفض...' : 'رفض التحويل'}</span>
                                </Button>
                              )}
                              {canCancelReschedule &&
                                (b.status === 'PENDING_PAYMENT' || b.status === 'CONFIRMED') &&
                                (cancellingTargetId === b.id ? (
                                  <div className="flex flex-wrap items-center gap-1.5 bg-red-50 border border-red-200 rounded-xl p-1.5">
                                    {collected > 0 ? (
                                      <>
                                        <Button
                                          variant="danger"
                                          size="sm"
                                          disabled={cancellingId === b.id}
                                          onClick={() =>
                                            handleDirectCancel(b, { refundCollected: true })
                                          }
                                        >
                                          {cancellingId === b.id
                                            ? 'جاري...'
                                            : `إلغاء + استرداد ${formatMoney(collected, b.currency)}`}
                                        </Button>
                                        <Button
                                          variant="secondary"
                                          size="sm"
                                          disabled={cancellingId === b.id}
                                          onClick={() =>
                                            handleDirectCancel(b, { refundCollected: false })
                                          }
                                        >
                                          إلغاء بدون استرداد
                                        </Button>
                                      </>
                                    ) : (
                                      <Button
                                        variant="danger"
                                        size="sm"
                                        disabled={cancellingId === b.id}
                                        onClick={() =>
                                          handleDirectCancel(b, { refundCollected: false })
                                        }
                                      >
                                        {cancellingId === b.id ? 'جاري...' : 'تأكيد الإلغاء'}
                                      </Button>
                                    )}
                                    <Button
                                      variant="secondary"
                                      size="sm"
                                      disabled={cancellingId === b.id}
                                      onClick={() => setCancellingTargetId(null)}
                                    >
                                      تراجع
                                    </Button>
                                  </div>
                                ) : (
                                  <Button
                                    variant="danger"
                                    size="sm"
                                    onClick={() => setCancellingTargetId(b.id)}
                                  >
                                    <XCircle className="w-4 h-4" aria-hidden="true" />
                                    <span>إلغاء الحجز</span>
                                  </Button>
                                ))}
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => onSelectBooking(b)}
                              >
                                <Eye className="w-4 h-4" aria-hidden="true" />
                                <span>تفاصيل وإدارة</span>
                              </Button>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                الصفحة السابقة
              </Button>
              <span className="text-xs font-bold text-ink-muted">
                صفحة {pagination.page} من {pagination.totalPages} ({pagination.total} حجز)
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                الصفحة التالية
              </Button>
            </div>
          )}
        </div>
      )}
      <Modal
        isOpen={Boolean(previewProofBooking)}
        onClose={() => setPreviewProofBooking(null)}
        title={
          previewProofBooking
            ? `إيصال التحويل — ${previewProofBooking.bookingCode}`
            : 'معاينة الإيصال'
        }
        subtitle={
          previewProofBooking
            ? `${previewProofBooking.customerName} • ${previewProofBooking.customerPhone} • المطلوب: ${formatMoney(
                previewProofBooking.depositRequired,
                previewProofBooking.currency
              )}`
            : undefined
        }
        maxWidthClass="max-w-xl"
      >
        {(previewProofBooking?.paymentProof?.imageUrl ||
          previewProofBooking?.paymentProof?.imageDataUrl) && (
          <div className="space-y-4">
            <img
              src={
                previewProofBooking.paymentProof.imageUrl ||
                previewProofBooking.paymentProof.imageDataUrl
              }
              alt="صورة إيصال التحويل"
              className="max-h-[65vh] w-auto mx-auto rounded-2xl border border-line bg-app object-contain"
            />
            {previewProofBooking.paymentProof.imageUrl && (
              <div className="text-center">
                <a
                  href={previewProofBooking.paymentProof.imageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-extrabold text-brand-700 hover:underline"
                >
                  فتح الصورة الأصلية في نافذة جديدة ↗
                </a>
              </div>
            )}
            {previewProofBooking.status === 'PENDING_ADMIN_REVIEW' && canReviewPayments && (
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-line">
                <Button
                  variant="danger"
                  size="sm"
                  disabled={rejectingId === previewProofBooking.id}
                  onClick={async () => {
                    const target = previewProofBooking;
                    setPreviewProofBooking(null);
                    await handleQuickReject(target);
                  }}
                >
                  رفض وتحرير الميعاد
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={confirmingId === previewProofBooking.id}
                  onClick={async () => {
                    const target = previewProofBooking;
                    setPreviewProofBooking(null);
                    await handleQuickConfirm(target);
                  }}
                >
                  تأكيد وصول التحويل وتثبيت الحجز
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </section>
  );
}
