import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  Lock,
  Plus,
  RefreshCw,
  Repeat,
  UserCheck,
} from 'lucide-react';
import {
  addDays,
  formatDateAr,
  formatMoney,
  formatSlotRangeAr,
  getTodayDateStr,
} from '../../utils/bookingPricing.js';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';
import { Skeleton } from '../ui/Skeleton.jsx';

export function ScheduleBoard({
  date,
  onChangeDate,
  schedule,
  isLoading,
  error,
  onRetry,
  onOpenWalkIn,
  onSelectBooking,
  onGoToBookings,
  canCreateManualBooking = true,
}) {
  const [selectedPitchId, setSelectedPitchId] = useState('');

  // Keep an active pitch tab selected cleanly
  useEffect(() => {
    if (schedule.length === 0) return;
    setSelectedPitchId((curr) =>
      schedule.some((entry) => entry.pitch.id === curr) ? curr : schedule[0].pitch.id
    );
  }, [schedule]);

  const activeEntry = useMemo(
    () => schedule.find((e) => e.pitch.id === selectedPitchId) || schedule[0] || null,
    [schedule, selectedPitchId]
  );

  const pitchSummaries = useMemo(() => {
    const map = new Map();
    for (const entry of schedule) {
      const bookingMap = new Map();
      for (const b of entry.bookings || []) {
        bookingMap.set(b.id, b);
      }

      let available = 0;
      let pending = 0;
      let booked = 0;
      let past = 0;

      for (const slot of entry.slots || []) {
        if (slot.status === 'AVAILABLE') available += 1;
        else if (
          slot.status === 'PENDING_PAYMENT' ||
          slot.status === 'PENDING_ADMIN_REVIEW' ||
          slot.status === 'DRAFT_LOCKED'
        ) {
          pending += 1;
        } else if (slot.status === 'BOOKED') booked += 1;
        else past += 1;
      }

      map.set(entry.pitch.id, {
        bookingMap,
        available,
        pending,
        booked,
        past,
        total: (entry.slots || []).length,
      });
    }
    return map;
  }, [schedule]);

  const activeSummary = activeEntry ? pitchSummaries.get(activeEntry.pitch.id) : null;

  const renderSlotCard = (pitch, slot, booking) => {
    const isPast = slot.status === 'PAST';
    const isAvailable = !booking && slot.status === 'AVAILABLE';
    const isAwaitingReview = booking?.status === 'PENDING_ADMIN_REVIEW';
    const isDraftLocked = booking?.status === 'DRAFT_LOCKED';
    const isPending =
      booking?.status === 'PENDING_PAYMENT' || isAwaitingReview || isDraftLocked;
    const hasRemaining = (booking?.remainingOnSite || 0) > 0;

    if (booking) {
      return (
        <motion.button
          key={slot.startHour}
          type="button"
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.985 }}
          onClick={() => onSelectBooking(booking)}
          className={`w-full text-right rounded-2xl border p-3.5 min-h-[104px] transition-all cursor-pointer flex flex-col justify-between gap-2 shadow-2xs ${isPending
              ? 'bg-amber-50/90 border-amber-300 hover:border-amber-500 text-amber-950'
              : 'bg-brand-50/85 border-brand-600/35 hover:border-brand-700 hover:shadow-sm text-ink'
            }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-brand-950">
              <Clock className="w-3.5 h-3.5 shrink-0 opacity-75" aria-hidden="true" />
              <span>{formatSlotRangeAr(slot.startTimeLabel, slot.endTimeLabel)}</span>
            </span>

            <Badge tone={isPending ? 'warning' : hasRemaining ? 'brand' : 'success'}>
              {isAwaitingReview
                ? 'مراجعة إيصال'
                : isDraftLocked
                  ? 'قيد الدفع (10د)'
                  : isPending
                    ? 'بانتظار التأكيد'
                    : hasRemaining
                      ? `متبقي ${formatMoney(booking.remainingOnSite, booking.currency)}`
                      : 'مدفوع بالكامل'}
            </Badge>
          </div>

          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="font-extrabold text-sm truncate flex items-center gap-1.5 min-w-0">
              {isPending ? (
                <Lock className="w-3.5 h-3.5 text-accent-600 shrink-0" aria-hidden="true" />
              ) : (
                <UserCheck className="w-3.5 h-3.5 text-brand-700 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{booking.customerName || 'قيد إدخال البيانات'}</span>
            </span>
            {booking.customerPhone && (
              <span className="text-[11px] font-bold text-ink-muted shrink-0" dir="ltr">
                {booking.customerPhone}
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-ink-muted pt-1 border-t border-black/5">
            <span dir="ltr">{booking.bookingCode}</span>
            <span className="inline-flex items-center gap-1">
              {booking.isRecurring && (
                <span className="inline-flex items-center gap-0.5 text-brand-700 font-bold">
                  <Repeat className="w-3 h-3" aria-hidden="true" />
                  {booking.seriesWeekIndex}/{booking.seriesTotalWeeks}
                </span>
              )}
              <span>• {booking.durationHours} س</span>
              <span className="text-brand-700 font-bold">• إدارة / إلغاء</span>
            </span>
          </div>
        </motion.button>
      );
    }

    return (
      <motion.button
        key={slot.startHour}
        type="button"
        disabled={isPast || !canCreateManualBooking}
        whileHover={isAvailable && canCreateManualBooking ? { y: -2 } : undefined}
        whileTap={isAvailable && canCreateManualBooking ? { scale: 0.985 } : undefined}
        onClick={() => canCreateManualBooking && onOpenWalkIn({ pitch, date, startTime: slot.startTimeLabel })}
        className={`w-full text-right rounded-2xl border p-3.5 min-h-[104px] transition-all flex flex-col justify-between gap-2 ${isPast
            ? 'bg-slate-50 border-slate-200/80 text-slate-400 cursor-not-allowed'
            : canCreateManualBooking
              ? 'bg-emerald-50/55 border-emerald-200 hover:bg-emerald-50 hover:border-turf-600 hover:shadow-sm text-ink cursor-pointer'
              : 'bg-emerald-50/40 border-emerald-200/75 text-ink cursor-default'
          }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
            <Clock className="w-3.5 h-3.5 shrink-0 opacity-70" aria-hidden="true" />
            <span>{formatSlotRangeAr(slot.startTimeLabel, slot.endTimeLabel)}</span>
          </span>
          {slot.isNextDay && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-brand-50 text-brand-700">
              اليوم التالي
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-2">
          <span
            className={`text-xs font-extrabold flex items-center gap-1 ${isPast ? 'text-slate-400' : 'text-turf-700'
              }`}
          >
            {!isPast && <Plus className="w-3.5 h-3.5" aria-hidden="true" />}
            <span>
              {isPast ? 'انتهى الوقت' : canCreateManualBooking ? 'متاح • حجز سريع' : 'متاح'}
            </span>
          </span>
          <span className={`text-sm font-extrabold ${isPast ? 'text-slate-400' : 'text-brand-900'}`}>
            {formatMoney(slot.price, pitch.currency)}
          </span>
        </div>
      </motion.button>
    );
  };

  return (
    <section className="bg-surface border border-line rounded-2xl p-4 sm:p-5 space-y-5 shadow-2xs">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-line/70">
        <div>
          <h2 className="text-base font-extrabold text-ink">جدول الساعات لكل ملعب</h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {formatDateAr(date)} • اختر الملعب لعرض ساعاته فقط بوضوح وإضافة أو تأكيد أي حجز.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onChangeDate(addDays(date, -1))}
            aria-label="اليوم السابق"
            className="shrink-0"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </Button>

          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && onChangeDate(e.target.value)}
            aria-label="اختيار التاريخ"
            className="flex-1 sm:flex-initial min-w-[130px] min-h-11 px-2.5 sm:px-3 rounded-xl border border-line bg-surface text-xs sm:text-sm font-bold text-ink focus:outline-none focus:border-brand-700"
          />

          <Button
            variant="secondary"
            size="sm"
            onClick={() => onChangeDate(addDays(date, 1))}
            aria-label="اليوم التالي"
            className="shrink-0"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => onChangeDate(getTodayDateStr())}
            className="shrink-0"
          >
            اليوم
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={onRetry}
            disabled={isLoading}
            aria-label="تحديث الجدول"
            className="shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </Button>

          {onGoToBookings && (
            <Button
              variant="secondary"
              size="sm"
              onClick={onGoToBookings}
              className="shrink-0"
            >
              <span>كل الحجوزات بالأيام</span>
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {isLoading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-[104px] w-full rounded-2xl" />
          ))}
        </div>
      )}

      {error && !isLoading && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-center space-y-3">
          <p className="text-sm font-bold text-red-900">{error}</p>
          <Button variant="secondary" onClick={onRetry}>
            إعادة المحاولة
          </Button>
        </div>
      )}

      {!isLoading && !error && schedule.length === 0 && (
        <div className="rounded-xl border border-line bg-app p-8 text-center text-sm text-ink-muted">
          لا توجد ملاعب نشطة حالياً. أضف ملعباً من تبويب إدارة الملاعب.
        </div>
      )}

      {!isLoading && !error && activeEntry && (
        <div className="space-y-4">
          {/* Separated Pitch Switcher Tabs (One pitch in view at a time - zero confusion) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="tablist" aria-label="اختر الملعب">
            {schedule.map((entry) => {
              const summary = pitchSummaries.get(entry.pitch.id);
              const active = entry.pitch.id === activeEntry.pitch.id;
              return (
                <button
                  key={entry.pitch.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedPitchId(entry.pitch.id)}
                  className={`text-right rounded-2xl border p-4 transition-all cursor-pointer flex items-center justify-between gap-3 ${active
                      ? 'stadium-hero-bg text-white border-brand-900 shadow-md'
                      : 'bg-app border-line text-ink hover:border-brand-600/40 hover:bg-brand-50/40'
                    }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm sm:text-base font-extrabold truncate">
                        {entry.pitch.name}
                      </span>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${active ? 'bg-white/15 text-white' : 'bg-slate-200 text-ink-muted'
                          }`}
                      >
                        {entry.pitch.type}
                      </span>
                    </div>
                    <p className={`text-xs mt-1 ${active ? 'text-blue-100' : 'text-ink-muted'}`}>
                      متاح {summary?.available || 0} ساعة • محجوز {(summary?.booked || 0) + (summary?.pending || 0)} ساعة
                    </p>
                  </div>

                  {(summary?.pending || 0) > 0 && (
                    <span
                      className={`text-[11px] font-extrabold px-2.5 py-1 rounded-full shrink-0 ${active
                          ? 'bg-amber-400 text-brand-950'
                          : 'bg-amber-100 text-amber-900 border border-amber-300'
                        }`}
                    >
                      {summary.pending} معلّق
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Compact Status Counter Strip for Selected Pitch Only */}
          {activeSummary && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-turf-700">
                متاح للحجز: {activeSummary.available} س
              </span>
              <span className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                بانتظار التأكيد: {activeSummary.pending} س
              </span>
              <span className="px-3 py-1.5 rounded-xl bg-brand-50 border border-brand-200 text-brand-900">
                مؤكد: {activeSummary.booked} س
              </span>
              {activeSummary.past > 0 && (
                <span className="px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-ink-muted">
                  منتهي: {activeSummary.past} س
                </span>
              )}
            </div>
          )}

          {/* Simple Clean Grid of Hour Cards for ONLY the Selected Pitch */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {(activeEntry.slots || []).map((slot) => {
              const booking = slot.bookingId
                ? activeSummary?.bookingMap.get(slot.bookingId) || null
                : null;
              return renderSlotCard(activeEntry.pitch, slot, booking);
            })}
          </div>
        </div>
      )}
    </section>
  );
}
