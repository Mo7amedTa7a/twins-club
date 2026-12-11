import { motion } from 'framer-motion';
import { Banknote, CalendarCheck2, ClockAlert, TrendingUp } from 'lucide-react';
import { formatMoney } from '../../utils/bookingPricing.js';
import { Skeleton } from '../ui/Skeleton.jsx';

export function KpiStrip({ kpi, isLoading }) {
  if (isLoading && !kpi) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-30 w-full rounded-2xl" />
        ))}
      </div>
    );
  }

  const currency = kpi?.currency || 'EGP';
  const cards = [
    {
      label: 'حجوزات اليوم',
      value: kpi?.todayBookingsCount ?? 0,
      sub: kpi?.todayDate || '',
      Icon: CalendarCheck2,
      stripe: 'bg-brand-700',
      iconBg: 'bg-brand-50 text-brand-700',
      valueClass: 'text-ink',
    },
    {
      label: 'المحصّل اليوم',
      value: formatMoney(kpi?.todayCollected ?? 0, currency),
      sub: 'عربون + متبقي اليوم',
      Icon: Banknote,
      stripe: 'bg-turf-600',
      iconBg: 'bg-emerald-50 text-turf-700',
      valueClass: 'text-turf-700',
    },
    {
      label: 'متبقي للتحصيل اليوم',
      value: formatMoney(kpi?.todayPendingRemaining ?? 0, currency),
      sub: 'يُحصّل عند وصول اللاعبين',
      Icon: ClockAlert,
      stripe: 'bg-accent-500',
      iconBg: 'bg-amber-50 text-accent-600',
      valueClass: (kpi?.todayPendingRemaining ?? 0) > 0 ? 'text-accent-600' : 'text-ink',
    },
    {
      label: 'صافي ربح الشهر',
      value: formatMoney(kpi?.monthlyNetProfit ?? 0, currency),
      sub: `الإيرادات ${formatMoney(kpi?.monthlyRevenue ?? 0, currency)}`,
      Icon: TrendingUp,
      stripe: 'bg-brand-900',
      iconBg: 'bg-brand-50 text-brand-800',
      valueClass: (kpi?.monthlyNetProfit ?? 0) < 0 ? 'text-red-600' : 'text-brand-900',
    },
  ];

  return (
    <section
      aria-label="مؤشرات الأداء اليومية"
      className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
    >
      {cards.map((card, idx) => {
        const IconComp = card.Icon;
        return (
          <motion.div
            key={card.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.05, duration: 0.25 }}
            whileHover={{ y: -2 }}
            className="relative overflow-hidden bg-surface border border-line rounded-2xl p-3.5 sm:p-5 flex items-start justify-between gap-2 sm:gap-3 shadow-2xs hover:shadow-md transition-shadow"
          >
            <span className={`absolute top-0 inset-x-0 h-1 ${card.stripe}`} />
            <div className="min-w-0 pt-0.5">
              <p className="text-[11px] sm:text-xs font-bold text-ink-muted truncate">{card.label}</p>
              <p className={`text-lg sm:text-2xl font-extrabold mt-1 sm:mt-1.5 truncate ${card.valueClass}`}>
                {card.value}
              </p>
              <p className="text-[10px] sm:text-[11px] font-medium text-ink-muted mt-1 truncate">{card.sub}</p>
            </div>
            <span
              className={`h-9 w-9 sm:h-11 sm:w-11 rounded-xl sm:rounded-2xl flex items-center justify-center shrink-0 ${card.iconBg}`}
            >
              <IconComp className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
            </span>
          </motion.div>
        );
      })}
    </section>
  );
}
