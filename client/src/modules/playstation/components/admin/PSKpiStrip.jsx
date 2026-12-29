import { Coins, Gamepad2, TrendingUp, Wallet } from 'lucide-react';
import { Skeleton } from '../../../../components/ui/Skeleton.jsx';
import { formatMoney } from '../../../../utils/bookingPricing.js';

export function PSKpiStrip({ kpi, isLoading }) {
  if (isLoading && !kpi) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
    );
  }

  const currency = kpi?.currency || 'EGP';

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      <div className="bg-surface border border-line rounded-2xl p-4 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-bold text-ink-muted">
          <span>حجوزات اليوم</span>
          <Gamepad2 className="w-4 h-4 text-indigo-700" />
        </div>
        <p className="text-2xl font-extrabold text-ink mt-1.5">{kpi?.todayBookingsCount || 0}</p>
        <p className="text-[11px] text-ink-muted mt-0.5">
          الأجهزة المفعّلة: <strong>{kpi?.activeConsolesCount || 0}</strong>
        </p>
      </div>

      <div className="bg-surface border border-line rounded-2xl p-4 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-bold text-ink-muted">
          <span>محصّل اليوم</span>
          <Wallet className="w-4 h-4 text-emerald-700" />
        </div>
        <p className="text-xl sm:text-2xl font-extrabold text-emerald-700 mt-1.5">
          {formatMoney(kpi?.todayCollected || 0, currency)}
        </p>
        <p className="text-[11px] text-ink-muted mt-0.5">
          متبقي اليوم: {formatMoney(kpi?.todayPendingRemaining || 0, currency)}
        </p>
      </div>

      <div className="bg-surface border border-line rounded-2xl p-4 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-bold text-ink-muted">
          <span>إيرادات الشهر</span>
          <Coins className="w-4 h-4 text-indigo-700" />
        </div>
        <p className="text-xl sm:text-2xl font-extrabold text-ink mt-1.5">
          {formatMoney(kpi?.monthlyRevenue || 0, currency)}
        </p>
        <p className="text-[11px] text-ink-muted mt-0.5">
          مصروفات الشهر: {formatMoney(kpi?.monthlyExpenses || 0, currency)}
        </p>
      </div>

      <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-4 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-bold text-indigo-900">
          <span>صافي ربح الشهر</span>
          <TrendingUp className="w-4 h-4 text-indigo-700" />
        </div>
        <p
          className={`text-xl sm:text-2xl font-extrabold mt-1.5 ${
            (kpi?.monthlyNetProfit || 0) < 0 ? 'text-red-600' : 'text-indigo-900'
          }`}
        >
          {formatMoney(kpi?.monthlyNetProfit || 0, currency)}
        </p>
        <p className="text-[11px] text-indigo-700 mt-0.5">خاص بصالة البلايستيشن فقط</p>
      </div>
    </div>
  );
}
