import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  CalendarX2,
  Check,
  Clock,
  Lock,
  Moon,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { formatMoney, formatSlotRangeAr } from '../../utils/bookingPricing.js';
import { Button } from '../ui/Button.jsx';
import { Skeleton } from '../ui/Skeleton.jsx';

const PERIOD_FILTERS = [
  { id: 'all', label: 'كل الساعات', Icon: Clock },
  { id: 'day', label: 'نهاري', Icon: Sun },
  { id: 'night', label: 'مسائي (ذروة)', Icon: Moon },
  { id: 'after_midnight', label: 'بعد منتصف الليل', Icon: Moon },
];

export function SlotGrid({
  slots,
  currency = 'EGP',
  isLoading,
  error,
  onRetry,
  selectedHours,
  onToggleSlot,
  selectionNotice,
  otherPitch,
  onSwitchPitch,
  onNextDay,
  maxBookingHours = 4,
}) {
  const [period, setPeriod] = useState('all');

  const availableCount = useMemo(
    () => slots.filter((s) => s.status === 'AVAILABLE').length,
    [slots]
  );

  const periodCounts = useMemo(
    () => ({
      all: slots.filter((s) => s.status === 'AVAILABLE').length,
      day: slots.filter((s) => !s.isPeak && !s.isNextDay && s.status === 'AVAILABLE').length,
      night: slots.filter((s) => s.isPeak && !s.isNextDay && s.status === 'AVAILABLE').length,
      after_midnight: slots.filter((s) => s.isNextDay && s.status === 'AVAILABLE').length,
    }),
    [slots]
  );

  const visibleSlots = useMemo(() => {
    if (period === 'day') return slots.filter((s) => !s.isPeak && !s.isNextDay);
    if (period === 'night') return slots.filter((s) => s.isPeak && !s.isNextDay);
    if (period === 'after_midnight') return slots.filter((s) => s.isNextDay);
    return slots;
  }, [slots, period]);

  const isFullyBooked = !isLoading && !error && slots.length > 0 && availableCount === 0;

  return (
    <section
      aria-labelledby="slot-grid-heading"
      className="bg-surface border border-line rounded-2xl p-4 sm:p-5 shadow-2xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2 id="slot-grid-heading" className="text-sm font-extrabold text-ink flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-brand-700 text-white text-xs font-bold shadow-xs">
              2
            </span>
            <span>اختر ساعات اللعب</span>
            {!isLoading && !error && (
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                  availableCount > 0
                    ? 'bg-emerald-50 text-turf-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-500 border border-slate-200'
                }`}
              >
                {availableCount > 0 ? `متاح ${availableCount} ساعة` : 'مكتمل'}
              </span>
            )}
          </h2>
          <p className="text-xs text-ink-muted mt-1">
            اضغط على ساعة واحدة أو ساعتين متتاليتين (حتى {maxBookingHours} ساعات)، ثم حدّد الحجز لهذا الأسبوع فقط أو تكراره أسبوعياً.
          </p>
        </div>

        {/* Crisp Status Legend */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-3.5 rounded-xs bg-emerald-500" />
            متاح
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-3.5 rounded-xs bg-brand-700" />
            مختار
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-3.5 rounded-xs bg-amber-500" />
            معلّق
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-3.5 rounded-xs bg-slate-300" />
            محجوز
          </span>
        </div>
      </div>

      {/* Quick Time-of-Day Filter Bar */}
      {!isLoading && !error && !isFullyBooked && slots.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-3 mb-3 border-b border-line/70">
          {PERIOD_FILTERS.map(({ id, label, Icon }) => {
            const active = period === id;
            const availInPeriod = periodCounts[id];
            return (
              <button
                key={id}
                type="button"
                onClick={() => setPeriod(id)}
                className={`relative shrink-0 inline-flex items-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  active ? 'text-white' : 'text-ink-muted hover:text-ink hover:bg-slate-100'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="slot-period-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="absolute inset-0 rounded-xl bg-brand-800 -z-0"
                  />
                )}
                <Icon className="relative z-10 w-3.5 h-3.5" aria-hidden="true" />
                <span className="relative z-10">{label}</span>
                <span
                  className={`relative z-10 text-[10px] px-1.5 py-0.5 rounded-md ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-200/70 text-ink-muted'
                  }`}
                >
                  {availInPeriod}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <AnimatePresence>
        {selectionNotice && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            role="status"
            className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-950 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 text-accent-600 shrink-0" aria-hidden="true" />
            <span>{selectionNotice}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {isLoading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {Array.from({ length: 12 }).map((_, i) => (
            <Skeleton key={i} className="h-[86px] w-full rounded-2xl" />
          ))}
        </div>
      )}

      {error && !isLoading && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center space-y-3"
        >
          <AlertCircle className="w-7 h-7 text-red-600 mx-auto" aria-hidden="true" />
          <p className="text-sm font-bold text-red-900">{error}</p>
          <Button variant="secondary" onClick={onRetry}>
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>إعادة المحاولة</span>
          </Button>
        </div>
      )}

      {isFullyBooked && (
        <div className="rounded-2xl border border-line bg-app p-7 text-center space-y-4">
          <CalendarX2 className="w-9 h-9 text-ink-muted mx-auto" aria-hidden="true" />
          <div>
            <p className="text-base font-bold text-ink">لا توجد ساعات متاحة في هذا اليوم</p>
            <p className="text-xs text-ink-muted mt-1">
              كل الساعات محجوزة أو انتهى وقتها. يمكنك التبديل للملعب الآخر أو تصفح اليوم التالي فوراً.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {otherPitch && (
              <Button variant="primary" onClick={() => onSwitchPitch(otherPitch.id)}>
                جرّب {otherPitch.name}
              </Button>
            )}
            <Button variant="secondary" onClick={onNextDay}>
              اعرض اليوم التالي
            </Button>
          </div>
        </div>
      )}

      {!isLoading && !error && !isFullyBooked && visibleSlots.length === 0 && slots.length > 0 && (
        <div className="rounded-2xl border border-dashed border-line bg-app p-6 text-center space-y-2">
          <p className="text-sm font-bold text-ink">لا توجد ساعات في هذه الفترة</p>
          <Button variant="secondary" size="sm" onClick={() => setPeriod('all')}>
            عرض كل الساعات
          </Button>
        </div>
      )}

      {!isLoading && !error && visibleSlots.length > 0 && !isFullyBooked && (
        <motion.div
          key={`${period}-${slots[0]?.startTime || ''}`}
          initial="hidden"
          animate="show"
          variants={{
            hidden: {},
            show: { transition: { staggerChildren: 0.018 } },
          }}
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5"
        >
          {visibleSlots.map((slot) => {
            const isSelected = selectedHours.includes(slot.startHour);
            const isAvailable = slot.status === 'AVAILABLE';
            const isDraftLocked = slot.status === 'DRAFT_LOCKED';
            const isUnderReview = slot.status === 'PENDING_ADMIN_REVIEW';
            const isPending =
              slot.status === 'PENDING_PAYMENT' || isDraftLocked || isUnderReview;
            const isBooked = slot.status === 'BOOKED';
            const isPast = slot.status === 'PAST';

            let stateClass =
              'bg-slate-50 border-slate-200/80 text-slate-400 cursor-not-allowed';

            if (isSelected) {
              stateClass =
                'bg-gradient-to-bl from-brand-700 to-brand-800 border-brand-900 text-white shadow-md shadow-brand-900/20 cursor-pointer';
            } else if (isAvailable) {
              stateClass =
                'bg-emerald-50/60 border-emerald-300/80 text-ink hover:bg-emerald-50 hover:border-turf-600 hover:shadow-sm cursor-pointer';
            } else if (isPending) {
              stateClass =
                'bg-amber-50/90 border-amber-300 text-amber-950 cursor-not-allowed';
            } else if (isBooked) {
              stateClass =
                'bg-slate-100/90 border-red-200/70 text-slate-500 cursor-not-allowed';
            }

            return (
              <motion.button
                key={slot.startHour}
                type="button"
                disabled={!isAvailable}
                aria-pressed={isSelected}
                variants={{
                  hidden: { opacity: 0, y: 8 },
                  show: { opacity: 1, y: 0 },
                }}
                whileHover={isAvailable ? { y: -2 } : undefined}
                whileTap={isAvailable ? { scale: 0.97 } : undefined}
                transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                onClick={() => onToggleSlot(slot)}
                className={`relative overflow-hidden text-right rounded-2xl border p-3.5 min-h-[84px] flex flex-col justify-between transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${stateClass}`}
              >
                {/* Right semantic accent bar */}
                {isAvailable && !isSelected && (
                  <span className="absolute inset-y-2.5 right-0 w-1 rounded-l-full bg-turf-600" />
                )}

                <div className="flex items-start justify-between gap-2 pe-1">
                  <div className="flex items-center gap-1.5 font-extrabold text-sm">
                    <Clock
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isSelected
                          ? 'text-blue-200'
                          : isAvailable
                            ? 'text-turf-700'
                            : 'text-current opacity-60'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{formatSlotRangeAr(slot.startTimeLabel, slot.endTimeLabel)}</span>
                  </div>

                  {isSelected && (
                    <motion.span
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                      className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-white text-brand-700 shrink-0 shadow-xs"
                    >
                      <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />
                    </motion.span>
                  )}

                  {isPending && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-200/80 text-amber-950 shrink-0">
                      <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                      {isUnderReview ? 'قيد المراجعة' : isDraftLocked ? 'قيد الدفع' : 'معلّق'}
                    </span>
                  )}

                  {isBooked && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-red-100/90 text-red-700 shrink-0">
                      محجوز
                    </span>
                  )}

                  {isPast && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-slate-200/80 text-slate-500 shrink-0">
                      منتهي
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 mt-2.5 pe-1 text-xs">
                  <span
                    className={`font-extrabold ${
                      isSelected
                        ? 'text-white'
                        : isAvailable
                          ? 'text-turf-700'
                          : 'opacity-75'
                    }`}
                  >
                    {formatMoney(slot.price, currency)}
                  </span>

                  <div className="flex items-center gap-1">
                    {slot.isNextDay && (
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                          isSelected
                            ? 'bg-white/20 text-white'
                            : 'bg-brand-50 text-brand-700 border border-brand-600/20'
                        }`}
                      >
                        اليوم التالي
                      </span>
                    )}
                    {slot.isPeak && (
                      <span
                        className={`inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                          isSelected
                            ? 'bg-white/20 text-white'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        <Moon className="w-2.5 h-2.5" aria-hidden="true" />
                        ذروة
                      </span>
                    )}
                  </div>
                </div>
              </motion.button>
            );
          })}
        </motion.div>
      )}
    </section>
  );
}
