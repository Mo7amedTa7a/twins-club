import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Gamepad2,
  Image as ImageIcon,
  Phone,
  RefreshCw,
  Search,
  XCircle,
} from 'lucide-react';
import { Badge } from '../../../../components/ui/Badge.jsx';
import { Button } from '../../../../components/ui/Button.jsx';
import { Skeleton } from '../../../../components/ui/Skeleton.jsx';
import {
  formatDateAr,
  formatMoney,
  formatSlotRangeAr,
  translateBookingSource,
  translateBookingStatus,
} from '../../../../utils/bookingPricing.js';
import { psApi } from '../../api.js';
import { PS_UI_CONFIG } from '../../config.js';

function statusTone(status) {
  if (status === 'CONFIRMED' || status === 'COMPLETED') return 'success';
  if (status === 'PENDING_ADMIN_REVIEW' || status === 'PENDING_PAYMENT' || status === 'DRAFT_LOCKED') {
    return 'warning';
  }
  if (status === 'CANCELLED' || status === 'REJECTED' || status === 'NO_SHOW') return 'danger';
  return 'neutral';
}

export function PSBookingsView({
  consoles,
  refreshKey,
  onSelectBooking,
  onChanged,
  onPendingCountChange,
  onNotify,
  canReviewPayments,
}) {
  const [statusFilter, setStatusFilter] = useState('');
  const [consoleFilter, setConsoleFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [search, setSearch] = useState('');
  const [bookings, setBookings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const loadBookings = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = { limit: 60 };
      if (statusFilter) params.status = statusFilter;
      if (consoleFilter) params.consoleId = consoleFilter;
      if (dateFilter) params.date = dateFilter;
      if (search.trim()) params.search = search.trim();
      const res = await psApi.getAdminBookings(params);
      setBookings(res.data?.data?.bookings || []);
      onPendingCountChange?.(Number(res.data?.data?.pendingCount || 0));
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تحميل حجوزات البلايستيشن.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, consoleFilter, dateFilter, search, onPendingCountChange, onNotify]);

  useEffect(() => {
    loadBookings();
  }, [loadBookings, refreshKey]);

  const handleQuickDecision = async (booking, decision) => {
    setBusyId(booking.id);
    try {
      await psApi.updateBookingStatus(booking.id, {
        status: decision,
        ...(decision === 'CONFIRMED'
          ? { depositPaid: booking.depositRequired, paymentMethod: 'WALLET' }
          : { cancelReason: 'تم رفض إيصال التحويل من لوحة الإدارة' }),
        scope: booking.seriesCode ? 'UPCOMING_SERIES' : 'SINGLE',
      });
      onNotify?.({
        type: 'success',
        message:
          decision === 'CONFIRMED'
            ? `تم تأكيد حجز البلايستيشن ${booking.bookingCode} بنجاح.`
            : `تم رفض التحويل وتحرير الجهاز.`,
      });
      onChanged?.();
      loadBookings();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تحديث حالة الحجز.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <section className="bg-surface border border-line rounded-2xl p-4 space-y-3 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-ink-muted absolute top-3.5 right-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالكود أو الاسم أو الموبايل..."
              className="w-full min-h-11 pr-9 pl-3 rounded-xl border border-line text-xs font-semibold"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-11 px-3 rounded-xl border border-line text-xs font-semibold"
          >
            <option value="">كل الحالات</option>
            <option value="PENDING_ADMIN_REVIEW">بانتظار مراجعة الإيصال</option>
            <option value="CONFIRMED">مؤكد</option>
            <option value="COMPLETED">مكتمل</option>
            <option value="CANCELLED">ملغي</option>
            <option value="REJECTED">مرفوض</option>
            <option value="NO_SHOW">لم يحضر</option>
          </select>

          <select
            value={consoleFilter}
            onChange={(e) => setConsoleFilter(e.target.value)}
            className="min-h-11 px-3 rounded-xl border border-line text-xs font-semibold"
          >
            <option value="">كل الأجهزة</option>
            {consoles.map((c) => (
              <option key={c.id} value={c.id}>
                #{c.consoleNumber} — {c.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="flex-1 min-h-11 px-3 rounded-xl border border-line text-xs font-semibold"
            />
            <Button variant="secondary" size="sm" onClick={loadBookings} disabled={isLoading}>
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>
      </section>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
      ) : bookings.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-ink-muted">
          لا توجد حجوزات بلايستيشن مطابقة للبحث.
        </div>
      ) : (
        <div className="space-y-3">
          {bookings.map((b) => {
            const proofImg = b.paymentProof?.imageUrl || b.paymentProof?.imageDataUrl;
            const needsReview = b.status === 'PENDING_ADMIN_REVIEW';

            return (
              <article
                key={b.id}
                className={`rounded-2xl border p-4 bg-surface shadow-2xs space-y-3 ${
                  needsReview ? 'border-amber-300 bg-amber-50/30' : 'border-line'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectBooking(b)}
                        className="font-mono text-xs font-extrabold px-2.5 py-1 rounded-lg bg-indigo-900 text-white hover:bg-indigo-700 cursor-pointer"
                        dir="ltr"
                      >
                        {b.bookingCode}
                      </button>
                      <Badge tone={statusTone(b.status)}>{translateBookingStatus(b.status)}</Badge>
                      <Badge tone={b.playMode === 'MULTI' ? 'warning' : 'brand'}>
                        {PS_UI_CONFIG.playModeShort[b.playMode] || 'سنجل'}
                      </Badge>
                      <Badge tone="neutral">{translateBookingSource(b.source)}</Badge>
                      {b.seriesCode && (
                        <Badge tone="brand">
                          تثبيت {b.seriesWeekIndex}/{b.seriesTotalWeeks}
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted pt-1">
                      <span className="inline-flex items-center gap-1 font-bold text-ink">
                        <Gamepad2 className="w-3.5 h-3.5 text-indigo-700" />
                        <span>{b.console?.name || 'جهاز بلايستيشن'}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-indigo-600" />
                        <span>
                          {formatDateAr(b.date)} • {formatSlotRangeAr(b.startTimeLabel, b.endTimeLabel)} (
                          {b.durationHours} س)
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5" />
                        <span>
                          {b.customerName} — <strong dir="ltr">{b.customerPhone}</strong>
                        </span>
                      </span>
                    </div>
                  </div>

                  <div className="text-left sm:text-right text-xs space-y-0.5">
                    <p className="font-extrabold text-ink">
                      الإجمالي: {formatMoney(b.totalAmount, b.currency)}
                    </p>
                    <p className="text-emerald-700 font-bold">
                      المدفوع: {formatMoney((b.depositPaid || 0) + (b.remainingPaid || 0), b.currency)}
                    </p>
                    <p className="text-amber-800 font-bold">
                      المتبقي: {formatMoney(b.remainingOnSite, b.currency)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
                  <div className="flex items-center gap-2">
                    {proofImg && (
                      <a
                        href={proofImg}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-extrabold text-indigo-700 hover:underline"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>عرض الإيصال</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectBooking(b)}
                      className="text-xs font-extrabold text-brand-700 hover:underline cursor-pointer"
                    >
                      التفاصيل والإجراءات ←
                    </button>
                  </div>

                  {needsReview && canReviewPayments && (
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        disabled={busyId === b.id}
                        className="bg-emerald-700 hover:bg-emerald-800"
                        onClick={() => handleQuickDecision(b, 'CONFIRMED')}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>تأكيد التحويل</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busyId === b.id}
                        onClick={() => handleQuickDecision(b, 'REJECTED')}
                      >
                        <XCircle className="w-3.5 h-3.5 text-red-600" />
                        <span>رفض</span>
                      </Button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
