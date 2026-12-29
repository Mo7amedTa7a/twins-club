import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CalendarRange,
  ClipboardList,
  Gamepad2,
  Play,
  RefreshCw,
  Settings2,
} from 'lucide-react';
import { Badge } from '../../../components/ui/Badge.jsx';
import { useAuth } from '../../../context/AuthContext.jsx';
import { getTodayDateStr } from '../../../utils/bookingPricing.js';
import { psApi } from '../api.js';
import { PSErrorBoundary } from '../components/PSErrorBoundary.jsx';
import { ConsoleManager } from '../components/admin/ConsoleManager.jsx';
import { PSBookingDetailDrawer } from '../components/admin/PSBookingDetailDrawer.jsx';
import { PSBookingsView } from '../components/admin/PSBookingsView.jsx';
import { PSFinanceView } from '../components/admin/PSFinanceView.jsx';
import { PSKpiStrip } from '../components/admin/PSKpiStrip.jsx';
import { PSLiveSessionsBoard } from '../components/admin/PSLiveSessionsBoard.jsx';
import { PSScheduleBoard } from '../components/admin/PSScheduleBoard.jsx';
import { PSWalkInModal } from '../components/admin/PSWalkInModal.jsx';

function PSAdminSectionInner({ onNotify }) {
  const { hasPermission, hasAnyPermission } = useAuth();

  const canViewSchedule = hasPermission('PS_VIEW_SCHEDULE');
  const canViewBookings = hasPermission('PS_VIEW_BOOKINGS');
  const canCreateManual = hasPermission('PS_CREATE_MANUAL_BOOKING');
  const canReviewPayments = hasPermission('PS_REVIEW_CASH_PAYMENTS');
  const canCancelReschedule = hasPermission('PS_CANCEL_RESCHEDULE_BOOKINGS');
  const canViewFinance = hasPermission('PS_VIEW_FINANCE');
  const canManageExpenses = hasPermission('PS_MANAGE_EXPENSES_REFUNDS');
  const canManageConsoles = hasPermission('PS_MANAGE_CONSOLES');
  const canLoadConsoles = hasAnyPermission(
    'PS_VIEW_SCHEDULE',
    'PS_VIEW_BOOKINGS',
    'PS_CREATE_MANUAL_BOOKING',
    'PS_VIEW_FINANCE',
    'PS_MANAGE_CONSOLES'
  );

  const [activeTab, setActiveTab] = useState('live');
  const [selectedDate, setSelectedDate] = useState(getTodayDateStr());
  const [refreshKey, setRefreshKey] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [activeSessionsCount, setActiveSessionsCount] = useState(0);

  const [kpi, setKpi] = useState(null);
  const [isLoadingKpi, setIsLoadingKpi] = useState(true);
  const [schedule, setSchedule] = useState([]);
  const [isLoadingSchedule, setIsLoadingSchedule] = useState(true);
  const [scheduleError, setScheduleError] = useState(null);
  const [consoles, setConsoles] = useState([]);
  const [playstationEnabled, setPlaystationEnabled] = useState(false);
  const [psRecurringEnabled, setPsRecurringEnabled] = useState(true);

  const [walkInPrefill, setWalkInPrefill] = useState(null);
  const [selectedBooking, setSelectedBooking] = useState(null);

  const loadKpi = useCallback(async () => {
    setIsLoadingKpi(true);
    try {
      const res = await psApi.getKpi();
      setKpi(res.data?.data?.kpi || null);
    } catch {
      // Non-fatal
    } finally {
      setIsLoadingKpi(false);
    }
  }, []);

  const loadConsoles = useCallback(async () => {
    try {
      const res = await psApi.getAdminConsoles();
      const d = res.data?.data || {};
      setConsoles(d.consoles || []);
      if (d.playstationEnabled !== undefined) setPlaystationEnabled(Boolean(d.playstationEnabled));
      if (d.psRecurringEnabled !== undefined) setPsRecurringEnabled(Boolean(d.psRecurringEnabled));
    } catch {
      // Handled silently
    }
  }, []);

  const loadSchedule = useCallback(async () => {
    setIsLoadingSchedule(true);
    setScheduleError(null);
    try {
      const res = await psApi.getAdminSchedule(selectedDate);
      setSchedule(res.data?.data?.schedule || []);
    } catch (err) {
      setScheduleError(err.response?.data?.message || 'تعذر تحميل جدول أجهزة البلايستيشن.');
    } finally {
      setIsLoadingSchedule(false);
    }
  }, [selectedDate]);

  const loadPendingBadge = useCallback(async () => {
    try {
      const res = await psApi.getAdminBookings({ limit: 1 });
      setPendingCount(Number(res.data?.data?.pendingCount || 0));
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    if (canViewFinance) loadKpi();
    else setIsLoadingKpi(false);
    if (canLoadConsoles) loadConsoles();
    if (canViewBookings) loadPendingBadge();
  }, [canViewFinance, canLoadConsoles, canViewBookings, loadKpi, loadConsoles, loadPendingBadge]);

  useEffect(() => {
    if (canViewSchedule) loadSchedule();
    else setIsLoadingSchedule(false);
  }, [canViewSchedule, loadSchedule]);

  const tabs = [
    ...(canViewSchedule || canCreateManual || canReviewPayments
      ? [
          {
            id: 'live',
            label:
              activeSessionsCount > 0
                ? `تشغيل الأجهزة (${activeSessionsCount} شغّال)`
                : 'تشغيل الأجهزة (الوقت المباشر)',
            shortLabel: activeSessionsCount > 0 ? `تشغيل (${activeSessionsCount})` : 'تشغيل',
            Icon: Play,
          },
        ]
      : []),
    ...(canViewSchedule
      ? [{ id: 'schedule', label: 'جدول الحجوزات اليومي', shortLabel: 'الجدول', Icon: CalendarRange }]
      : []),
    ...(canViewBookings
      ? [
          {
            id: 'bookings',
            label: pendingCount > 0 ? `حجوزات البلايستيشن (${pendingCount})` : 'حجوزات البلايستيشن',
            shortLabel: pendingCount > 0 ? `الحجوزات (${pendingCount})` : 'الحجوزات',
            Icon: ClipboardList,
          },
        ]
      : []),
    ...(canViewFinance || canManageExpenses
      ? [{ id: 'finance', label: 'مالية البلايستيشن', shortLabel: 'المالية', Icon: BarChart3 }]
      : []),
    ...(canManageConsoles
      ? [{ id: 'consoles', label: 'إدارة الأجهزة والتثبيت', shortLabel: 'الأجهزة', Icon: Settings2 }]
      : []),
  ];

  useEffect(() => {
    if (tabs.length > 0 && !tabs.some((t) => t.id === activeTab)) {
      setActiveTab(tabs[0].id);
    }
  }, [activeTab, tabs]);

  const refreshAll = () => {
    if (canViewFinance) loadKpi();
    if (canViewSchedule) loadSchedule();
    if (canLoadConsoles) loadConsoles();
    if (canViewBookings) loadPendingBadge();
    setRefreshKey((k) => k + 1);
  };

  return (
    <div className="space-y-5">
      {/* Status Banner */}
      <div className="rounded-2xl bg-gradient-to-l from-indigo-950 via-indigo-900 to-violet-950 text-white p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-md">
        <div className="flex items-center gap-3">
          <span className="h-11 w-11 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
            <Gamepad2 className="w-6 h-6 text-amber-300" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold">لوحة إدارة صالة البلايستيشن</h2>
              <Badge tone={playstationEnabled ? 'success' : 'warning'}>
                {playstationEnabled ? 'ظاهرة للعملاء' : 'مخفية عن العملاء'}
              </Badge>
            </div>
            <p className="text-xs text-indigo-200 mt-0.5">
              موديول منفصل بالكامل — تحكم في الأجهزة والأسعار والمواعيد والمالية بشكل مستقل عن الملاعب.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={refreshAll}
          className="inline-flex items-center gap-1.5 min-h-10 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoadingKpi || isLoadingSchedule ? 'animate-spin' : ''}`} />
          <span>تحديث البلايستيشن</span>
        </button>
      </div>

      {!playstationEnabled && (
        <div className="rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 text-xs font-bold text-amber-950 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            حجز البلايستيشن مخفي حالياً عن الزوار — يمكنك تجهيز الأجهزة والأسعار هنا ثم تشغيله للعملاء
            من لوحة السوبر أدمن ← الإعدادات.
          </span>
        </div>
      )}

      {canViewFinance && <PSKpiStrip kpi={kpi} isLoading={isLoadingKpi} />}

      {/* Sub-navigation Tabs */}
      <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto items-center gap-1.5 p-1.5 bg-surface border border-line rounded-2xl shadow-2xs">
        {tabs.map((tab) => {
          const IconComp = tab.Icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center justify-center gap-1.5 min-h-10 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition-colors cursor-pointer ${
                active
                  ? 'bg-indigo-700 text-white shadow-sm'
                  : 'text-ink-muted hover:text-ink hover:bg-slate-100'
              }`}
            >
              <IconComp className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{tab.label}</span>
              <span className="sm:hidden">{tab.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'live' && (canViewSchedule || canCreateManual || canReviewPayments) && (
        <PSLiveSessionsBoard
          onChanged={refreshAll}
          onActiveCountChange={setActiveSessionsCount}
          onNotify={onNotify}
          canOperate={canCreateManual || canReviewPayments}
        />
      )}

      {activeTab === 'schedule' && canViewSchedule && (
        <PSScheduleBoard
          date={selectedDate}
          onChangeDate={setSelectedDate}
          schedule={schedule}
          isLoading={isLoadingSchedule}
          error={scheduleError}
          onRetry={loadSchedule}
          onOpenWalkIn={setWalkInPrefill}
          onSelectBooking={setSelectedBooking}
          canCreateManualBooking={canCreateManual}
        />
      )}

      {activeTab === 'bookings' && canViewBookings && (
        <PSBookingsView
          consoles={consoles}
          refreshKey={refreshKey}
          onSelectBooking={setSelectedBooking}
          onChanged={refreshAll}
          onPendingCountChange={setPendingCount}
          onNotify={onNotify}
          canReviewPayments={canReviewPayments}
        />
      )}

      {activeTab === 'finance' && (canViewFinance || canManageExpenses) && (
        <PSFinanceView
          consoles={consoles}
          onChanged={canViewFinance ? loadKpi : undefined}
          onNotify={onNotify}
          canViewFinance={canViewFinance}
          canManageExpenses={canManageExpenses}
        />
      )}

      {activeTab === 'consoles' && canManageConsoles && (
        <ConsoleManager
          consoles={consoles}
          psRecurringEnabled={psRecurringEnabled}
          onUpdated={refreshAll}
          onNotify={onNotify}
        />
      )}

      {canCreateManual && (
        <PSWalkInModal
          prefill={walkInPrefill}
          consoles={consoles}
          psRecurringEnabled={psRecurringEnabled}
          onClose={() => setWalkInPrefill(null)}
          onCreated={refreshAll}
          onNotify={onNotify}
        />
      )}

      <PSBookingDetailDrawer
        booking={selectedBooking}
        consoles={consoles}
        onClose={() => setSelectedBooking(null)}
        onUpdated={refreshAll}
        onNotify={onNotify}
        canReviewPayments={canReviewPayments}
        canCancelReschedule={canCancelReschedule}
        canManageRefunds={canManageExpenses}
      />
    </div>
  );
}

export function PSAdminSection({ onNotify }) {
  return (
    <PSErrorBoundary>
      <PSAdminSectionInner onNotify={onNotify} />
    </PSErrorBoundary>
  );
}
