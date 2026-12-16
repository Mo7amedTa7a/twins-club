import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  Crown,
  SlidersHorizontal,
  Trophy,
  Users,
} from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { LoyaltyWinnersTab } from '../components/superAdmin/LoyaltyWinnersTab.jsx';
import { PlatformAnalyticsTab } from '../components/superAdmin/PlatformAnalyticsTab.jsx';
import { PlatformSettingsTab } from '../components/superAdmin/PlatformSettingsTab.jsx';
import { UsersRolesTab } from '../components/superAdmin/UsersRolesTab.jsx';
import { Skeleton } from '../components/ui/Skeleton.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../lib/api.js';
import { formatMoney } from '../utils/bookingPricing.js';

export function SuperAdminPage({ onNotify }) {
  const { user, isSuperAdmin, isInitializing } = useAuth();

  const [activeTab, setActiveTab] = useState('analytics');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const [analytics, setAnalytics] = useState(null);
  const [isLoadingAnalytics, setIsLoadingAnalytics] = useState(true);
  const [loyaltyData, setLoyaltyData] = useState(null);

  const loadAnalytics = useCallback(async () => {
    setIsLoadingAnalytics(true);
    try {
      const params = {};
      if (from) params.from = from;
      if (to) params.to = to;
      const res = await api.get('/super-admin/analytics', { params });
      setAnalytics(res.data?.data || null);
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تحميل تحليلات السوبر أدمن.',
      });
    } finally {
      setIsLoadingAnalytics(false);
    }
  }, [from, to, onNotify]);

  const loadLoyalty = useCallback(async () => {
    try {
      const res = await api.get('/super-admin/loyalty');
      setLoyaltyData(res.data?.data || null);
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    if (!isSuperAdmin) return;
    loadAnalytics();
  }, [isSuperAdmin, loadAnalytics]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    loadLoyalty();
  }, [isSuperAdmin, loadLoyalty]);

  if (isInitializing) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full rounded-3xl" />
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  if (!isSuperAdmin) {
    return <Navigate to="/login" replace />;
  }

  const refreshAll = () => {
    loadAnalytics();
    loadLoyalty();
  };

  const settings = analytics?.settings;
  const pendingWinners = analytics?.kpis?.pendingFreeWinners || 0;

  const tabs = [
    { id: 'analytics', label: 'تحليلات المنصة وأرباحك', shortLabel: 'التحليلات', Icon: BarChart3 },
    { id: 'settings', label: 'الرسوم والنقاط والتليجرام', shortLabel: 'الإعدادات', Icon: SlidersHorizontal },
    {
      id: 'loyalty',
      label: `الفائزون والنقاط${pendingWinners > 0 ? ` (${pendingWinners})` : ''}`,
      shortLabel: `الفائزون${pendingWinners > 0 ? ` (${pendingWinners})` : ''}`,
      Icon: Trophy,
    },
    { id: 'users', label: 'المستخدمون والصلاحيات', shortLabel: 'المستخدمون', Icon: Users },
  ];

  return (
    <div className="space-y-6">
      {/* Executive Super Admin Banner */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-3xl bg-gradient-to-bl from-brand-950 via-brand-900 to-slate-900 text-white p-5 sm:p-7 shadow-xl border border-amber-400/25"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="h-14 w-14 rounded-2xl bg-amber-400/15 border border-amber-300/35 text-amber-300 flex items-center justify-center shrink-0 shadow-lg">
              <Crown className="w-7 h-7" aria-hidden="true" />
            </div>
            <div>
              <span className="inline-block text-[11px] font-extrabold text-amber-300 tracking-wide">
                SUPER ADMIN • مالك المنصة
              </span>
              <h1 className="text-xl sm:text-2xl font-extrabold mt-0.5">
                لوحة تحكم المنصة - أهلاً {user?.name}
              </h1>
              <p className="text-xs text-blue-200 mt-0.5">
                تحليلات أرباح المنصة، التحكم الكامل في رسوم/عمولة الحجز، ومتابعة الفائزين بالحجز المجاني.
              </p>
            </div>
          </div>

          {settings && (
            <div className="grid grid-cols-2 sm:flex gap-2 text-xs w-full md:w-auto">
              <div className="rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2">
                <span className="block text-blue-200 text-[11px]">رسوم الموقع الحالية</span>
                <strong className="text-amber-300 font-extrabold">
                  {settings.platformFeeType === 'PERCENTAGE'
                    ? `${settings.platformFeeValue}%`
                    : formatMoney(settings.platformFeeValue, settings.currency)}
                </strong>
              </div>
              <div className="rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2">
                <span className="block text-blue-200 text-[11px]">نظام النقاط</span>
                <strong className="text-emerald-300 font-extrabold">
                  +{settings.pointsPerBooking} / {settings.freeBookingThreshold} نقطة
                </strong>
              </div>
            </div>
          )}
        </div>
      </motion.section>

      {/* Responsive Animated Tabs */}
      <div
        role="tablist"
        aria-label="أقسام السوبر أدمن"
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
              onClick={() => setActiveTab(tab.id)}
              className={`relative inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-11 px-2.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition-colors cursor-pointer ${active ? 'text-white' : 'text-ink-muted hover:text-ink'
                }`}
            >
              {active && (
                <motion.span
                  layoutId="superadmin-active-tab"
                  transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                  className="absolute inset-0 rounded-xl bg-brand-900 shadow-sm"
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
          {activeTab === 'analytics' && (
            <PlatformAnalyticsTab
              analytics={analytics}
              isLoading={isLoadingAnalytics}
              from={from}
              to={to}
              onChangeFrom={setFrom}
              onChangeTo={setTo}
              onRefresh={refreshAll}
            />
          )}

          {activeTab === 'settings' && (
            <PlatformSettingsTab
              settings={settings}
              onSaved={refreshAll}
              onNotify={onNotify}
            />
          )}

          {activeTab === 'loyalty' && (
            <LoyaltyWinnersTab
              loyaltyData={loyaltyData}
              onRefresh={refreshAll}
              onNotify={onNotify}
            />
          )}

          {activeTab === 'users' && <UsersRolesTab onNotify={onNotify} />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
