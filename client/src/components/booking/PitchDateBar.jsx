import { useRef } from 'react';
import { motion } from 'framer-motion';
import { Calendar, CheckCircle2, ChevronLeft, ChevronRight, Moon, Sun } from 'lucide-react';
import { formatMoney } from '../../utils/bookingPricing.js';
import { Skeleton } from '../ui/Skeleton.jsx';

export function PitchDateBar({
  pitches,
  isLoadingPitches,
  selectedPitchId,
  onSelectPitch,
  dates,
  selectedDate,
  onSelectDate,
}) {
  const stripRef = useRef(null);

  const scrollDates = (direction) => {
    if (!stripRef.current) return;
    // RTL scroll adjustment: negative moves toward earlier items visually on left
    stripRef.current.scrollBy({ left: direction * 240, behavior: 'smooth' });
  };

  return (
    <section className="space-y-4" aria-label="اختيار الملعب والتاريخ">
      {/* Step 1A: Dynamic Pitch Switcher */}
      <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 shadow-2xs">
        <div className="flex items-center justify-between mb-3.5">
          <h2 className="text-sm font-extrabold text-ink flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-brand-700 text-white text-xs font-bold shadow-xs">
              1
            </span>
            <span>اختر الملعب</span>
          </h2>
          <span className="text-xs font-medium text-ink-muted">الأسعار للساعة الواحدة</span>
        </div>

        {isLoadingPitches ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
          </div>
        ) : (
          <div
            role="tablist"
            aria-label="الملاعب المتاحة"
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            {pitches.map((pitch) => {
              const isSelected = pitch.id === selectedPitchId;
              return (
                <motion.button
                  key={pitch.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.985 }}
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  onClick={() => onSelectPitch(pitch.id)}
                  className={`relative text-right rounded-2xl border p-4 min-h-11 transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${
                    isSelected
                      ? 'bg-gradient-to-bl from-brand-50 via-white to-brand-50/40 border-brand-700 shadow-md shadow-brand-900/10 ring-1 ring-brand-700'
                      : 'bg-surface border-line hover:border-brand-600/40 hover:shadow-sm'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-base font-extrabold ${
                          isSelected ? 'text-brand-900' : 'text-ink'
                        }`}
                      >
                        {pitch.name}
                      </span>
                      <span
                        className={`text-xs font-bold px-2.5 py-0.5 rounded-lg ${
                          isSelected
                            ? 'bg-brand-700 text-white'
                            : 'bg-slate-100 text-ink-muted'
                        }`}
                      >
                        {pitch.type}
                      </span>
                    </div>

                    {isSelected ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-brand-700">
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        <span>مختار</span>
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-ink-muted">
                        عربون{' '}
                        {pitch.depositType === 'FIXED'
                          ? formatMoney(pitch.depositValue, pitch.currency)
                          : `${pitch.depositValue}%`}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 px-2.5 py-2 flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 text-turf-700 font-medium">
                        <Sun className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>نهاراً</span>
                      </span>
                      <strong className="text-ink font-extrabold">
                        {formatMoney(pitch.dayPricePerHour, pitch.currency)}
                      </strong>
                    </div>

                    <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 px-2.5 py-2 flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
                        <Moon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>ذروة</span>
                      </span>
                      <strong className="text-ink font-extrabold">
                        {formatMoney(pitch.nightPricePerHour, pitch.currency)}
                      </strong>
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}
      </div>

      {/* Step 1B: Horizontal Date Selector Strip */}
      <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 shadow-2xs">
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm font-extrabold text-ink flex items-center gap-2">
            <Calendar className="w-4 h-4 text-brand-700" aria-hidden="true" />
            <span>اختر اليوم</span>
          </span>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-ink-muted hidden sm:inline ms-1">14 يوماً قادماً</span>
            <button
              type="button"
              onClick={() => scrollDates(1)}
              aria-label="التمرير لليمين"
              className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:text-ink hover:bg-slate-50 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollDates(-1)}
              aria-label="التمرير لليسار"
              className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:text-ink hover:bg-slate-50 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          ref={stripRef}
          className="flex gap-2 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1"
        >
          {dates.map((item) => {
            const isSelected = item.dateStr === selectedDate;
            return (
              <motion.button
                key={item.dateStr}
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => onSelectDate(item.dateStr)}
                aria-pressed={isSelected}
                className={`relative shrink-0 min-w-[78px] min-h-[72px] px-3 py-2 rounded-2xl border flex flex-col items-center justify-center transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${
                  isSelected
                    ? 'border-brand-800 text-white shadow-md shadow-brand-900/20'
                    : 'bg-app/70 border-line text-ink hover:border-brand-600/40 hover:bg-brand-50/50'
                }`}
              >
                {isSelected && (
                  <motion.span
                    layoutId="date-active-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="absolute inset-0 rounded-2xl bg-brand-700 -z-0"
                  />
                )}
                <span
                  className={`relative z-10 text-[11px] font-bold ${
                    isSelected ? 'text-blue-100' : 'text-ink-muted'
                  }`}
                >
                  {item.relativeLabel || item.dayName}
                </span>
                <span className="relative z-10 text-lg font-extrabold leading-tight mt-0.5">
                  {item.dayNumber}
                </span>
                <span
                  className={`relative z-10 text-[11px] font-medium ${
                    isSelected ? 'text-blue-100' : 'text-ink-muted'
                  }`}
                >
                  {item.monthName}
                </span>
              </motion.button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
