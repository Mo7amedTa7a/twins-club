import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  CalendarRange,
  ClipboardList,
  Gamepad2,
  RefreshCw,
  Settings2,
  Trophy,
  Users,
} from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AdminBookingsView } from '../components/admin/AdminBookingsView.jsx';
import { BookingDetailDrawer } from '../components/admin/BookingDetailDrawer.jsx';
import { FinanceView } from '../components/admin/FinanceView.jsx';
import { KpiStrip } from '../components/admin/KpiStrip.jsx';
import { PitchManager } from '../components/admin/PitchManager.jsx';
import { ScheduleBoard } from '../components/admin/ScheduleBoard.jsx';
import { StaffManager } from '../components/admin/StaffManager.jsx';
import { WalkInModal } from '../components/admin/WalkInModal.jsx';
import { Skeleton } from '../components/ui/Skeleton.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../lib/api.js';
import { formatDateAr, getTodayDateStr } from '../utils/bookingPricing.js';

const PSAdminSection = lazy(() =>
  import('../modules/playstation/pages/PSAdminSection.jsx').then((m) => ({
    default: m.PSAdminSection,
  }))
);

export function AdminPage({ onNotify, initialTab = 'schedule' }) {
  const { user, isAdmin, canAccessAdminPanel, hasPermission, hasAnyPermission, isInitializing } =
    useAuth();
  const navigate = useNavigate();

  const canViewSchedule = hasPermission('VIEW_SCHEDULE');
  const canViewBookings = hasPermission('VIEW_BOOKINGS');
  const canCreateManualBooking = hasPermission('CREATE_MANUAL_BOOKING');
  const canReviewPayments = hasPermission('REVIEW_CASH_PAYMENTS');
  const canCancelReschedule = hasPermission('CANCEL_RESCHEDULE_BOOKINGS');
  const canViewFinance = hasPermission('VIEW_FINANCE');
  const canManageExpenses = hasPermission('MANAGE_EXPENSES_REFUNDS');
  const canManagePitches = hasPermission('MANAGE_PITCHES');
  const canLoadPitches = hasAnyPermission(
    'VIEW_SCHEDULE',
    'VIEW_BOOKINGS',
    'CREATE_MANUAL_BOOKING',
    'VIEW_FINANCE',
    'MANAGE_PITCHES'
  );
  const canAccessPitchesModule =
    isAdmin ||
    hasAnyPermission(
      'VIEW_SCHEDULE',
      'VIEW_BOOKINGS',
      'CREATE_MANUAL_BOOKING',
      'REVIEW_CASH_PAYMENTS',
      'CANCEL_RESCHEDULE_BOOKINGS',
      'VIEW_FINANCE',
      'MANAGE_EXPENSES_REFUNDS',
      'MANAGE_PITCHES'
    );
  const canAccessPSModule =
    isAdmin ||
    hasAnyPermission(
      'PS_VIEW_SCHEDULE',
      'PS_VIEW_BOOKINGS',
      'PS_CREATE_MANUAL_BOOKING',
      'PS_REVIEW_CASH_PAYMENTS',
      'PS_CANCEL_RESCHEDULE_BOOKINGS',
      'PS_VIEW_FINANCE',
      'PS_MANAGE_EXPENSES_REFUNDS',
      'PS_MANAGE_CONSOLES'
    );

  const [activeModule, setActiveModule] = useState('pitches');
  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => {
    if (!canAccessPitchesModule && canAccessPSModule) {
      setActiveModule('playstation');
    } else if (canAccessPitchesModule && !canAccessPSModule) {
      setActiveModule('pitches');
    }
  }, [canAccessPitchesModule, canAccessPSModule]);
  const [selectedDate, setSelectedDate] = useState(getTodayDateStr());
  const [bookingsRefreshKey, setBookingsRefreshKey] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  const [kpi, setKpi] = useState(null);
  const [isLoadingKpi, setIsLoadingKpi] = useState(true);

  const [schedule, setSchedule] = useState([]);
  const [isLoadingSchedule, setIsLoadingSchedule] = useState(true);
  const [scheduleError, setScheduleError] = useState(null);

  const [allPitches, setAllPitches] = useState([]);

  const [walkInPrefill, setWalkInPrefill] = useState(null);
  const [selectedBooking, setSelectedBooking] = useState(null);

  const loadKpi = useCallback(async () => {
    setIsLoadingKpi(true);
    try {
      const res = await api.get('/finance/kpi');
      setKpi(res.data?.data?.kpi || null);
    } catch {
      // Non-fatal
    } finally {
      setIsLoadingKpi(false);
    }
  }, []);

  const loadSchedule = useCallback(async () => {
    setIsLoadingSchedule(true);
    setScheduleError(null);
    try {
      const res = await api.get('/bookings/admin/schedule', {
        params: { date: selectedDate },
      });
      setSchedule(res.data?.data?.schedule || []);
    } catch (err) {
      setScheduleError(err.response?.data?.message || 'تعذر تحميل جدول الملاعب.');
    } finally {
      setIsLoadingSchedule(false);
    }
  }, [selectedDate]);

  const loadAllPitches = useCallback(async () => {
    try {
      const res = await api.get('/pitches/admin/all');
      setAllPitches(res.data?.data?.pitches || []);
    } catch {
      // Handled silently
    }
  }, []);

  const loadPendingBadge = useCallback(async () => {
    try {
      const res = await api.get('/bookings/admin', {
        params: { limit: 1 },
      });
      setPendingCount(Number(res.data?.data?.pendingCount || 0));
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    if (!canAccessAdminPanel) return;
    if (canViewFinance) {
      loadKpi();
    } else {
      setIsLoadingKpi(false);
    }
    if (canLoadPitches) loadAllPitches();
    if (canViewBookings) loadPendingBadge();
  }, [
    canAccessAdminPanel,
    canViewFinance,
    canLoadPitches,
    canViewBookings,
    loadKpi,
    loadAllPitches,
    loadPendingBadge,
  ]);

  useEffect(() => {
    if (!canAccessAdminPanel) return;
    if (canViewSchedule) {
      loadSchedule();
    } else {
      setIsLoadingSchedule(false);
    }
  }, [canAccessAdminPanel, canViewSchedule, loadSchedule]);

  const tabs = [
    ...(canViewSchedule
      ? [{ id: 'schedule', label: 'جدول الساعات لكل ملعب', shortLabel: 'الجدول', Icon: CalendarRange }]
      : []),
    ...(canViewBookings
      ? [
          {
            id: 'bookings',
            label: pendingCount > 0 ? `الحجوزات بالأيام (${pendingCount})` : 'الحجوزات بالأيام',
            shortLabel: pendingCount > 0 ? `الحجوزات (${pendingCount})` : 'الحجوزات',
            Icon: ClipboardList,
          },
        ]
      : []),
    ...(canViewFinance || canManageExpenses
      ? [{ id: 'finance', label: 'السجل المالي والأرباح', shortLabel: 'المالية', Icon: BarChart3 }]
      : []),
    ...(canManagePitches
      ? [{ id: 'pitches', label: 'إدارة الملاعب', shortLabel: 'الملاعب', Icon: Settings2 }]
      : []),
    ...(isAdmin
      ? [{ id: 'staff', label: 'فريق العمل والصلاحيات', shortLabel: 'الموظفين', Icon: Users }]
      : []),
  ];

  useEffect(() => {
    if (tabs.length === 0) return;
    if (!tabs.some((t) => t.id === activeTab)) {
      setActiveTab(tabs[0].id);
    }
  }, [activeTab, tabs]);

  if (isInitializing) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full rounded-3xl" />
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  if (!canAccessAdminPanel) {
    return <Navigate to="/login" replace />;
  }

  const refreshAll = () => {
    if (canViewFinance) loadKpi();
    if (canViewSchedule) loadSchedule();
    if (canLoadPitches) loadAllPitches();
    if (canViewBookings) loadPendingBadge();
    setBookingsRefreshKey((k) => k + 1);
  };

  const handleTabSelect = (tabId) => {
    setActiveTab(tabId);
    if (tabId === 'bookings') {
      navigate('/admin/bookings');
    } else if (initialTab === 'bookings') {
      navigate('/admin');
    }
  };

  return (
    <div className="space-y-6">
      {/* Admin Command-Center Hero Banner */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="stadium-hero-bg text-white rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg shadow-brand-950/15"
      >
        <div className="flex items-center gap-3.5">
          <div className="p-1 rounded-2xl bg-white/10 border border-white/20 shrink-0">
            <img
              src="/twins-club-logo.jpg"
              alt="Twins Club"
              className="h-12 w-12 rounded-xl object-cover"
            />
          </div>
          <div>
            <p className="text-xs font-semibold text-blue-200">
              مرحباً، {user?.name} • {formatDateAr(getTodayDateStr())}
            </p>
            <h1 className="text-xl sm:text-2xl font-extrabold mt-0.5">
              مركز إدارة Twins Club
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={refreshAll}
          className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-sm font-bold text-white transition-colors cursor-pointer self-start sm:self-center"
        >
          <RefreshCw
            className={`w-4 h-4 ${isLoadingKpi || isLoadingSchedule ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>تحديث البيانات</span>
        </button>
      </motion.section>

      {/* Top Module Switcher (Isolated Pitches vs PlayStation) */}
      {canAccessPitchesModule && canAccessPSModule && (
        <div
          role="tablist"
          aria-label="اختيار الموديول"
          className="inline-flex items-center gap-1.5 p-1.5 bg-surface border border-line rounded-2xl shadow-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeModule === 'pitches'}
            onClick={() => setActiveModule('pitches')}
            className={`inline-flex items-center gap-2 min-h-11 px-4 py-2 rounded-xl text-sm font-extrabold transition-all cursor-pointer ${
              activeModule === 'pitches'
                ? 'bg-brand-800 text-white shadow-sm'
                : 'text-ink-muted hover:text-ink hover:bg-slate-100'
            }`}
          >
            <Trophy className="w-4 h-4" aria-hidden="true" />
            <span>إدارة الملاعب</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeModule === 'playstation'}
            onClick={() => setActiveModule('playstation')}
            className={`inline-flex items-center gap-2 min-h-11 px-4 py-2 rounded-xl text-sm font-extrabold transition-all cursor-pointer ${
              activeModule === 'playstation'
                ? 'bg-indigo-700 text-white shadow-sm'
                : 'text-ink-muted hover:text-ink hover:bg-slate-100'
            }`}
          >
            <Gamepad2 className="w-4 h-4" aria-hidden="true" />
            <span>إدارة البلايستيشن</span>
          </button>
        </div>
      )}

      {activeModule === 'playstation' && canAccessPSModule ? (
        <Suspense
          fallback={
            <div className="space-y-4">
              <Skeleton className="h-24 w-full rounded-2xl" />
              <Skeleton className="h-80 w-full rounded-2xl" />
            </div>
          }
        >
          <PSAdminSection onNotify={onNotify} />
        </Suspense>
      ) : (
        <>
          {/* Top KPI Strip (Finance-authorized only) */}
          {canViewFinance && <KpiStrip kpi={kpi} isLoading={isLoadingKpi} />}

      {/* Animated Responsive Section Tabs */}
      <div
        role="tablist"
        aria-label="أقسام لوحة الإدارة"
        className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto items-center gap-1.5 p-1.5 bg-surface border border-line rounded-2xl shadow-2xs"
      >
        {tabs.map((tab) => {
          const IconComp = tab.Icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleTabSelect(tab.id)}
              className={`relative inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-11 px-2.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition-colors cursor-pointer ${
                active ? 'text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="admin-active-tab"
                  transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                  className="absolute inset-0 rounded-xl bg-brand-700 shadow-sm"
                />
              )}
              <IconComp className="relative z-10 w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="relative z-10 hidden sm:inline">{tab.label}</span>
              <span className="relative z-10 sm:hidden">{tab.shortLabel}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18 }}
        >
          {activeTab === 'schedule' && canViewSchedule && (
            <ScheduleBoard
              date={selectedDate}
              onChangeDate={setSelectedDate}
              schedule={schedule}
              isLoading={isLoadingSchedule}
              error={scheduleError}
              onRetry={loadSchedule}
              onOpenWalkIn={setWalkInPrefill}
              onSelectBooking={setSelectedBooking}
              onGoToBookings={canViewBookings ? () => handleTabSelect('bookings') : undefined}
              canCreateManualBooking={canCreateManualBooking}
            />
          )}

          {activeTab === 'bookings' && canViewBookings && (
            <AdminBookingsView
              pitches={allPitches}
              refreshKey={bookingsRefreshKey}
              onSelectBooking={setSelectedBooking}
              onChanged={refreshAll}
              onPendingCountChange={setPendingCount}
              onNotify={onNotify}
              canReviewPayments={canReviewPayments}
              canCancelReschedule={canCancelReschedule}
            />
          )}

          {activeTab === 'finance' && (canViewFinance || canManageExpenses) && (
            <FinanceView
              pitches={allPitches}
              onChanged={canViewFinance ? loadKpi : undefined}
              onNotify={onNotify}
              canViewFinance={canViewFinance}
              canManageExpenses={canManageExpenses}
            />
          )}

          {activeTab === 'pitches' && canManagePitches && (
            <PitchManager
              pitches={allPitches}
              onUpdated={refreshAll}
              onNotify={onNotify}
            />
          )}

          {activeTab === 'staff' && isAdmin && (
            <StaffManager onNotify={onNotify} />
          )}
        </motion.div>
      </AnimatePresence>

      {canCreateManualBooking && (
        <WalkInModal
          prefill={walkInPrefill}
          onClose={() => setWalkInPrefill(null)}
          onCreated={refreshAll}
          onNotify={onNotify}
        />
      )}

      <BookingDetailDrawer
        booking={selectedBooking}
        pitches={allPitches}
        onClose={() => setSelectedBooking(null)}
        onUpdated={refreshAll}
        onNotify={onNotify}
        canReviewPayments={canReviewPayments}
        canCancelReschedule={canCancelReschedule}
      />
        </>
      )}
    </div>
  );
}
