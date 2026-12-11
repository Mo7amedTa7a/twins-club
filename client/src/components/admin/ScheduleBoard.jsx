import { useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Lock,
  Plus,
  RefreshCw,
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
}) {
  const timelineHours = useMemo(() => {
    const map = new Map();
    for (const entry of schedule) {
      for (const slot of entry.slots || []) {
        if (!map.has(slot.startHour)) {
          map.set(slot.startHour, {
            startHour: slot.startHour,
            startTimeLabel: slot.startTimeLabel,
            endTimeLabel: slot.endTimeLabel,
            isNextDay: slot.isNextDay,
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.startHour - b.startHour);
  }, [schedule]);

  const bookingLookupByPitch = useMemo(() => {
    const byPitch = new Map();
    for (const entry of schedule) {
      const bMap = new Map();
      for (const b of entry.bookings || []) {
        bMap.set(b.id, b);
      }
      const sMap = new Map();
      let bookedHours = 0;
      for (const s of entry.slots || []) {
        sMap.set(s.startHour, s);
        if (s.bookingId) bookedHours += 1;
      }
      byPitch.set(entry.pitch.id, {
        bMap,
        sMap,
        bookedHours,
        totalHours: (entry.slots || []).length,
      });
    }
    return byPitch;
  }, [schedule]);

  const renderSlotCell = (pitch, slot, booking) => {
    if (!slot) {
      return (
        <div className="h-16 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 flex items-center justify-center text-xs text-slate-400">
          مغلق
        </div>
      );
    }

    if (booking) {
      const isPending = booking.status === 'PENDING_PAYMENT';
      const hasRemaining = booking.remainingOnSite > 0;
      return (
        <motion.button
          type="button"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.985 }}
          onClick={() => onSelectBooking(booking)}
          className={`w-full text-right rounded-xl border p-2.5 min-h-16 transition-all cursor-pointer flex flex-col justify-between shadow-2xs ${isPending
              ? 'bg-amber-50 border-amber-300 hover:border-amber-500 text-amber-950'
              : 'bg-brand-50/85 border-brand-600/40 hover:border-brand-700 hover:shadow-sm text-ink'
            }`}
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="font-extrabold text-xs truncate flex items-center gap-1.5 min-w-0">
              {isPending ? (
                <Lock className="w-3.5 h-3.5 text-accent-600 shrink-0" aria-hidden="true" />
              ) : (
                <UserCheck className="w-3.5 h-3.5 text-brand-700 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{booking.customerName}</span>
            </span>
            <Badge tone={isPending ? 'warning' : hasRemaining ? 'brand' : 'success'} className="shrink-0">
              {isPending
                ? 'معلّق'
                : hasRemaining
                  ? `متبقي ${formatMoney(booking.remainingOnSite, booking.currency)}`
                  : 'مدفوع'}
            </Badge>
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted mt-1">
            <span dir="ltr">{booking.customerPhone}</span>
            <span className="font-semibold">{booking.durationHours} س</span>
          </div>
        </motion.button>
      );
    }

    const isPast = slot.status === 'PAST';
    return (
      <motion.button
        type="button"
        disabled={isPast}
        whileHover={isPast ? undefined : { y: -1 }}
        whileTap={isPast ? undefined : { scale: 0.985 }}
        onClick={() => onOpenWalkIn({ pitch, date, startTime: slot.startTimeLabel })}
        className={`w-full rounded-xl border p-2.5 min-h-16 transition-all flex items-center justify-between gap-2 text-xs ${isPast
            ? 'bg-slate-50 border-slate-200/70 text-slate-400 cursor-not-allowed'
            : 'bg-emerald-50/55 border-emerald-200 hover:bg-emerald-50 hover:border-turf-600 text-turf-700 cursor-pointer'
          }`}
      >
        <span className="font-bold flex items-center gap-1">
          {!isPast && <Plus className="w-3.5 h-3.5" aria-hidden="true" />}
          <span>{isPast ? 'منتهي' : 'حجز سريع'}</span>
        </span>
        <span className="font-extrabold">{formatMoney(slot.price, pitch.currency)}</span>
      </motion.button>
    );
  };

  return (
    <section className="bg-surface border border-line rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-line/70">
        <div>
          <h2 className="text-base font-extrabold text-ink">جدول الملاعب اليومي</h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {formatDateAr(date)} - اضغط على أي ساعة خضراء لإضافة حجز سريع، أو على أي حجز قائم للتحصيل والإدارة.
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
        </div>
      </div>

      {isLoading && (
        <div className="space-y-2.5">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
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

      {!isLoading && !error && schedule.length > 0 && (
        <>
          {/* Desktop Unified Dual/Multi-Pitch Matrix */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full border-separate border-spacing-y-2 border-spacing-x-2">
              <thead>
                <tr>
                  <th className="text-right text-xs font-bold text-ink-muted pb-1 w-40">
                    الميعاد
                  </th>
                  {schedule.map((entry) => {
                    const stats = bookingLookupByPitch.get(entry.pitch.id);
                    return (
                      <th
                        key={entry.pitch.id}
                        className="text-right text-xs font-bold text-brand-900 pb-1"
                      >
                        <div className="stadium-hero-bg text-white rounded-xl px-4 py-3 flex items-center justify-between shadow-xs">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-extrabold">{entry.pitch.name}</span>
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-white/15">
                              {entry.pitch.type}
                            </span>
                          </div>
                          <span className="text-[11px] font-semibold text-blue-100">
                            مشغول {stats?.bookedHours || 0} / {stats?.totalHours || 0} س
                          </span>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {timelineHours.map((row) => (
                  <tr key={row.startHour}>
                    <td className="align-middle text-xs font-extrabold text-ink whitespace-nowrap px-2">
                      <div>{formatSlotRangeAr(row.startTimeLabel, row.endTimeLabel)}</div>
                      {row.isNextDay && (
                        <span className="inline-block mt-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-brand-50 text-brand-700">
                          اليوم التالي
                        </span>
                      )}
                    </td>
                    {schedule.map((entry) => {
                      const lookup = bookingLookupByPitch.get(entry.pitch.id);
                      const slot = lookup?.sMap.get(row.startHour);
                      const booking = slot?.bookingId ? lookup.bMap.get(slot.bookingId) : null;
                      return (
                        <td key={entry.pitch.id} className="align-top">
                          {renderSlotCell(entry.pitch, slot, booking)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Pitch-by-Pitch Cards */}
          <div className="md:hidden space-y-6">
            {schedule.map((entry) => {
              const lookup = bookingLookupByPitch.get(entry.pitch.id);
              return (
                <div key={entry.pitch.id} className="space-y-2.5">
                  <div className="stadium-hero-bg text-white rounded-xl px-3.5 py-3 flex items-center justify-between">
                    <span className="text-sm font-extrabold">{entry.pitch.name}</span>
                    <span className="text-xs font-bold bg-white/15 px-2 py-0.5 rounded-md">
                      {entry.pitch.type} • {lookup?.bookedHours || 0}/{lookup?.totalHours || 0} س
                    </span>
                  </div>
                  <div className="space-y-2">
                    {entry.slots.map((slot) => {
                      const booking = slot.bookingId ? lookup?.bMap.get(slot.bookingId) : null;
                      return (
                        <div key={slot.startHour} className="space-y-1">
                          <div className="text-[11px] font-bold text-ink-muted flex items-center gap-1.5">
                            <span>{formatSlotRangeAr(slot.startTimeLabel, slot.endTimeLabel)}</span>
                            {slot.isNextDay && (
                              <span className="text-[10px] text-brand-700">(اليوم التالي)</span>
                            )}
                          </div>
                          {renderSlotCell(entry.pitch, slot, booking)}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
