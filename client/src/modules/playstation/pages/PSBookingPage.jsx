import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Gamepad2,
  Gift,
  Lock,
  Monitor,
  RefreshCw,
  Repeat,
  ShieldCheck,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { useAuth } from '../../../context/AuthContext.jsx';
import { usePlatformSettings } from '../../../hooks/usePlatformSettings.js';
import { api } from '../../../lib/api.js';
import {
  buildDateStrip,
  formatDateAr,
  formatMoney,
  formatSlotRangeAr,
} from '../../../utils/bookingPricing.js';
import { psApi } from '../api.js';
import { PS_UI_CONFIG } from '../config.js';
import { usePSSlotSelection } from '../hooks/usePSSlotSelection.js';
import { calculatePSSelectionPricing, formatOperatingRangeAr } from '../utils/psPricing.js';

function saveDraftToken(code, token) {
  try {
    if (code && token) {
      sessionStorage.setItem(`twins_ps_draft_${String(code).toUpperCase()}`, token);
    }
  } catch {
    // Ignore storage unavailability
  }
}

export function PSBookingPage({ onNotify }) {
  const navigate = useNavigate();
  const { isAuthenticated, isAdmin } = useAuth();
  const { settings: platformSettings, isLoading: isLoadingSettings } = usePlatformSettings();
  const [searchParams] = useSearchParams();
  const initialConsoleParam = searchParams.get('console') || '';

  const dates = useMemo(() => buildDateStrip(14), []);

  const [consoles, setConsoles] = useState([]);
  const [recurringEnabled, setRecurringEnabled] = useState(true);
  const [isLoadingConsoles, setIsLoadingConsoles] = useState(true);
  const [consolesError, setConsolesError] = useState(null);

  const [selectedConsoleId, setSelectedConsoleId] = useState(initialConsoleParam);
  const [playMode, setPlayMode] = useState('SINGLE');
  const [selectedDate, setSelectedDate] = useState(dates[0].dateStr);

  const [slots, setSlots] = useState([]);
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);
  const [slotsError, setSlotsError] = useState(null);

  const [loyalty, setLoyalty] = useState(null);
  const [selectedRewardCode, setSelectedRewardCode] = useState('');

  const [repeatWeeks, setRepeatWeeks] = useState(1);
  const [recurringPreview, setRecurringPreview] = useState(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [freeBookingReceipt, setFreeBookingReceipt] = useState(null);

  const selectedConsole = useMemo(
    () => consoles.find((c) => c.id === selectedConsoleId) || null,
    [consoles, selectedConsoleId]
  );

  const availableCount = useMemo(
    () => slots.filter((s) => s.status === 'AVAILABLE').length,
    [slots]
  );

  const {
    selectedHours,
    selectedSlots,
    notice: selectionNotice,
    toggleSlot,
    clearSelection,
  } = usePSSlotSelection(slots, selectedConsole?.maxBookingHours || 6);

  useEffect(() => {
    if (selectedSlots.length !== 1 && selectedRewardCode) {
      setSelectedRewardCode('');
    }
  }, [selectedSlots.length, selectedRewardCode]);

  useEffect(() => {
    if ((!recurringEnabled || selectedRewardCode) && repeatWeeks > 1) {
      setRepeatWeeks(1);
    }
  }, [recurringEnabled, selectedRewardCode, repeatWeeks]);

  const isUsingFreeReward = Boolean(selectedRewardCode && selectedSlots.length === 1);

  const pricing = useMemo(
    () =>
      calculatePSSelectionPricing(selectedConsole, selectedSlots, playMode, platformSettings, {
        isFreeReward: isUsingFreeReward,
        fullPrepayment: repeatWeeks > 1 && !isUsingFreeReward,
      }),
    [selectedConsole, selectedSlots, playMode, platformSettings, isUsingFreeReward, repeatWeeks]
  );

  const fetchConsoles = useCallback(async () => {
    setIsLoadingConsoles(true);
    setConsolesError(null);
    try {
      const res = await psApi.getConsoles();
      const list = res.data?.data?.consoles || [];
      setConsoles(list);
      setRecurringEnabled(res.data?.data?.recurringEnabled !== false);
      if (list.length > 0) {
        setSelectedConsoleId((prev) =>
          prev && list.some((c) => c.id === prev) ? prev : list[0].id
        );
      }
    } catch (err) {
      setConsolesError(
        err.response?.data?.message || 'تعذر تحميل أجهزة البلايستيشن حالياً.'
      );
    } finally {
      setIsLoadingConsoles(false);
    }
  }, []);

  const fetchAvailability = useCallback(async () => {
    if (!selectedConsoleId || !selectedDate) return;
    setIsLoadingSlots(true);
    setSlotsError(null);
    try {
      const res = await psApi.getAvailability(selectedConsoleId, {
        date: selectedDate,
        playMode,
      });
      setSlots(res.data?.data?.slots || []);
      if (res.data?.data?.recurringEnabled !== undefined) {
        setRecurringEnabled(Boolean(res.data.data.recurringEnabled));
      }
    } catch (err) {
      setSlots([]);
      setSlotsError(err.response?.data?.message || 'تعذر تحميل مواعيد الجهاز.');
    } finally {
      setIsLoadingSlots(false);
    }
  }, [selectedConsoleId, selectedDate, playMode]);

  const fetchRecurringPreview = useCallback(async () => {
    if (
      !recurringEnabled ||
      !selectedConsoleId ||
      !selectedDate ||
      !pricing ||
      repeatWeeks <= 1 ||
      isUsingFreeReward
    ) {
      setRecurringPreview(null);
      setPreviewError(null);
      return;
    }

    setIsLoadingPreview(true);
    setPreviewError(null);
    try {
      const res = await psApi.getRecurringPreview(selectedConsoleId, {
        date: selectedDate,
        startTime: pricing.startTime,
        durationHours: pricing.durationHours,
        playMode,
        weeks: repeatWeeks,
      });
      setRecurringPreview(res.data?.data?.preview || null);
    } catch (err) {
      setRecurringPreview(null);
      setPreviewError(
        err.response?.data?.message || 'تعذر التحقق من توفر الأسابيع القادمة.'
      );
    } finally {
      setIsLoadingPreview(false);
    }
  }, [
    recurringEnabled,
    selectedConsoleId,
    selectedDate,
    pricing?.startTime,
    pricing?.durationHours,
    playMode,
    repeatWeeks,
    isUsingFreeReward,
  ]);

  const loadMyLoyalty = useCallback(async () => {
    if (!isAuthenticated) {
      setLoyalty(null);
      return;
    }
    try {
      const res = await api.get('/settings/loyalty/me');
      setLoyalty(res.data?.data?.loyalty || null);
    } catch {
      // Non-blocking
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isLoadingSettings && platformSettings.playstationEnabled) {
      fetchConsoles();
    }
  }, [isLoadingSettings, platformSettings.playstationEnabled, fetchConsoles]);

  useEffect(() => {
    if (platformSettings.playstationEnabled) {
      fetchAvailability();
    }
  }, [platformSettings.playstationEnabled, fetchAvailability]);

  useEffect(() => {
    fetchRecurringPreview();
  }, [fetchRecurringPreview]);

  useEffect(() => {
    loadMyLoyalty();
  }, [loadMyLoyalty]);

  if (!isLoadingSettings && !platformSettings.playstationEnabled) {
    if (isAdmin) {
      return (
        <div className="max-w-xl mx-auto my-10 rounded-3xl border border-amber-300 bg-amber-50/80 p-6 sm:p-8 text-center space-y-4">
          <Gamepad2 className="w-10 h-10 text-amber-700 mx-auto" />
          <h1 className="text-xl font-extrabold text-amber-950">
            ميزة حجز البلايستيشن مخفية حالياً عن العملاء
          </h1>
          <p className="text-sm text-amber-900 leading-relaxed">
            يمكنك تفعيلها في أي وقت من لوحة <strong>السوبر أدمن ← الإعدادات</strong>، كما يمكنك تجهيز
            الأجهزة والأسعار الآن من لوحة إدارة النادي.
          </p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <Link
              to="/admin"
              className="inline-flex items-center gap-2 min-h-11 px-5 py-2.5 rounded-xl bg-brand-800 text-white text-sm font-extrabold hover:bg-brand-900"
            >
              إدارة أجهزة البلايستيشن
            </Link>
            <Link
              to="/super-admin"
              className="inline-flex items-center gap-2 min-h-11 px-5 py-2.5 rounded-xl bg-white border border-amber-300 text-amber-950 text-sm font-extrabold hover:bg-amber-100"
            >
              تفعيل من السوبر أدمن
            </Link>
          </div>
        </div>
      );
    }
    return <Navigate to="/" replace />;
  }

  const pendingRewards = (loyalty?.rewards || []).filter((r) => r.status === 'PENDING_CLAIM');

  const handleLockAndPay = async () => {
    if (!selectedConsole || !pricing) return;
    if (repeatWeeks > 1 && recurringPreview && !recurringPreview.allAvailable) {
      onNotify?.({
        type: 'error',
        message: 'يوجد أسبوع غير متاح ضمن التثبيت المختار، اختر ميعاداً أو جهازاً آخر.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        consoleId: selectedConsole.id,
        date: selectedDate,
        startTime: pricing.startTime,
        durationHours: pricing.durationHours,
        playMode,
        repeatWeeks: isUsingFreeReward ? 1 : repeatWeeks,
        ...(isUsingFreeReward ? { rewardCode: selectedRewardCode } : {}),
      };

      const res = await psApi.createDraft(payload);
      const data = res.data?.data;

      if (data?.isFreeReward && data?.booking) {
        setFreeBookingReceipt(data.booking);
        clearSelection();
        fetchAvailability();
        loadMyLoyalty();
        onNotify?.({
          type: 'success',
          message: `تم تأكيد حجز البلايستيشن المجاني بنجاح! كودك: ${data.booking.bookingCode}`,
        });
        return;
      }

      const targetCode = data?.series?.seriesCode || data?.booking?.bookingCode;
      if (targetCode && data?.draftToken) {
        saveDraftToken(targetCode, data.draftToken);
      }

      navigate(`${PS_UI_CONFIG.payRoutePrefix}/${encodeURIComponent(targetCode)}`, {
        state: { draftData: data },
      });
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر حجز الميعاد حالياً، يرجى المحاولة مرة أخرى.',
      });
      fetchAvailability();
    } finally {
      setIsSubmitting(false);
    }
  };

  if (freeBookingReceipt) {
    return (
      <div className="max-w-xl mx-auto rounded-3xl bg-surface border border-emerald-300 p-6 sm:p-8 shadow-md space-y-5 text-center">
        <div className="h-14 w-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <div>
          <Badge tone="success" className="mb-2">
            حجز بلايستيشن مجاني مؤكد
          </Badge>
          <h2 className="text-2xl font-extrabold text-ink">تم تأكيد حجزك بنجاح!</h2>
          <p className="text-sm text-ink-muted mt-1">احتفظ بكود الحجز وقدّمه عند الوصول لصالة البلايستيشن.</p>
        </div>

        <div className="rounded-2xl bg-app border border-line p-4 space-y-2 text-sm text-right">
          <div className="flex justify-between">
            <span className="text-ink-muted">كود الحجز</span>
            <strong className="font-mono text-indigo-800" dir="ltr">
              {freeBookingReceipt.bookingCode}
            </strong>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-muted">الجهاز</span>
            <strong>{freeBookingReceipt.console?.name}</strong>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-muted">نظام اللعب</span>
            <strong>{PS_UI_CONFIG.playModeLabels[freeBookingReceipt.playMode]}</strong>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-muted">الميعاد</span>
            <strong>
              {formatDateAr(freeBookingReceipt.date)} •{' '}
              {formatSlotRangeAr(freeBookingReceipt.startTimeLabel, freeBookingReceipt.endTimeLabel)}
            </strong>
          </div>
        </div>

        <div className="flex flex-wrap justify-center gap-2.5">
          <Button onClick={() => setFreeBookingReceipt(null)}>حجز موعد آخر</Button>
          <Link
            to="/lookup?tab=playstation"
            className="inline-flex items-center justify-center min-h-11 px-5 rounded-xl border border-line bg-surface font-extrabold text-sm text-ink hover:bg-slate-50"
          >
            عرض حجوزاتي
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Gaming Hero Banner */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-3xl bg-gradient-to-bl from-indigo-950 via-brand-950 to-violet-950 text-white p-5 sm:p-8 shadow-xl border border-indigo-400/20"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-300/30 text-indigo-200 text-xs font-extrabold">
              <Gamepad2 className="w-4 h-4 text-amber-300" aria-hidden="true" />
              <span>{PS_UI_CONFIG.subtitle} • حجز فوري أونلاين</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              احجز جهاز البلايستيشن الخاص بك في ثوانٍ
            </h1>
            <p className="text-xs sm:text-sm text-indigo-100/90 max-w-2xl leading-relaxed">
              اختر رقم الجهاز، حدّد نظام اللعب (<strong>سنجل</strong> أو <strong>مالتي</strong>)،
              واختار يومك والساعات المتاحة — واكسب{' '}
              <strong className="text-amber-300">
                +{platformSettings.pointsPerBooking} نقطة
              </strong>{' '}
              مع كل ساعة لعب مؤكدة لحسابك.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <div className="rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2.5">
              <span className="block text-indigo-200 text-[11px]">الأجهزة المتاحة</span>
              <strong className="text-base font-extrabold text-white">
                {consoles.length} جهاز
              </strong>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2.5">
              <span className="block text-indigo-200 text-[11px]">الساعات المتاحة اليوم</span>
              <strong className="text-base font-extrabold text-emerald-300">
                {availableCount} ساعة
              </strong>
            </div>
          </div>
        </div>
      </motion.section>

      {isLoadingConsoles ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-36 rounded-2xl" />
          <Skeleton className="h-36 rounded-2xl" />
          <Skeleton className="h-36 rounded-2xl" />
        </div>
      ) : consolesError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center space-y-3">
          <p className="text-sm font-bold text-red-800">{consolesError}</p>
          <Button variant="secondary" size="sm" onClick={fetchConsoles}>
            <RefreshCw className="w-4 h-4" />
            <span>إعادة المحاولة</span>
          </Button>
        </div>
      ) : consoles.length === 0 ? (
        <div className="rounded-3xl border border-line bg-surface p-8 text-center space-y-3">
          <Gamepad2 className="w-10 h-10 text-ink-muted mx-auto" />
          <h2 className="text-lg font-extrabold text-ink">لا توجد أجهزة بلايستيشن متاحة حالياً</h2>
          <p className="text-sm text-ink-muted">
            جاري تجهيز الأجهزة من إدارة الصالة، يرجى المحاولة لاحقاً.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Left/Right Column: Console Picker + Play Mode + Date + Slots */}
          <div className="lg:col-span-8 space-y-5">
            {/* Step 1: Select Console Number */}
            <section className="bg-surface border border-line rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-7 w-7 rounded-lg bg-indigo-600 text-white text-xs font-extrabold flex items-center justify-center">
                    1
                  </span>
                  <h2 className="text-base font-extrabold text-ink">اختر رقم الجهاز</h2>
                </div>
                <span className="text-xs font-semibold text-ink-muted">
                  اضغط على الجهاز لعرض مواعيده
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {consoles.map((c) => {
                  const active = c.id === selectedConsoleId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedConsoleId(c.id);
                        clearSelection();
                      }}
                      className={`text-right rounded-2xl border p-3.5 transition-all cursor-pointer ${
                        active
                          ? 'bg-indigo-50/90 border-indigo-600 ring-2 ring-indigo-600/20 shadow-sm'
                          : 'bg-app/60 border-line hover:border-indigo-400 hover:bg-surface'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center justify-center h-8 px-2.5 rounded-xl text-xs font-extrabold ${
                            active
                              ? 'bg-indigo-600 text-white'
                              : 'bg-indigo-100 text-indigo-800'
                          }`}
                        >
                          #{c.consoleNumber}
                        </span>
                        <Badge tone={c.type === 'VIP_ROOM' ? 'warning' : 'brand'}>
                          {PS_UI_CONFIG.consoleTypeLabels[c.type] || c.type}
                        </Badge>
                      </div>

                      <h3 className="text-sm font-extrabold text-ink mt-2.5 truncate">{c.name}</h3>
                      {c.specs && (
                        <p className="text-[11px] text-ink-muted mt-0.5 flex items-center gap-1 truncate">
                          <Monitor className="w-3 h-3 shrink-0" />
                          <span className="truncate">{c.specs}</span>
                        </p>
                      )}

                      <div className="grid grid-cols-2 gap-1.5 mt-3 pt-2.5 border-t border-line text-[11px]">
                        <div className="rounded-lg bg-surface border border-line px-2 py-1 text-center">
                          <span className="block text-ink-muted">سنجل</span>
                          <strong className="text-ink font-extrabold">
                            {formatMoney(c.singlePricePerHour, c.currency)}
                          </strong>
                        </div>
                        <div className="rounded-lg bg-surface border border-line px-2 py-1 text-center">
                          <span className="block text-ink-muted">مالتي</span>
                          <strong className="text-indigo-700 font-extrabold">
                            {formatMoney(c.multiPricePerHour, c.currency)}
                          </strong>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Play Mode Selector (Single vs Multi) */}
              {selectedConsole && (
                <div className="pt-3 border-t border-line space-y-2">
                  <span className="block text-xs font-extrabold text-ink">
                    اختر نظام اللعب (سنجل أو مالتي):
                  </span>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setPlayMode('SINGLE')}
                      className={`flex items-center justify-between gap-2 rounded-2xl border p-3.5 transition-all cursor-pointer ${
                        playMode === 'SINGLE'
                          ? 'bg-indigo-600 border-indigo-700 text-white shadow-sm'
                          : 'bg-app border-line text-ink hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-right">
                        <User className="w-4 h-4 shrink-0" />
                        <div>
                          <span className="block text-xs sm:text-sm font-extrabold">سنجل (فردي)</span>
                          <span
                            className={`block text-[11px] ${
                              playMode === 'SINGLE' ? 'text-indigo-100' : 'text-ink-muted'
                            }`}
                          >
                            حتى 2 دراع
                          </span>
                        </div>
                      </div>
                      <strong className="text-sm font-extrabold whitespace-nowrap">
                        {formatMoney(selectedConsole.singlePricePerHour, selectedConsole.currency)}
                      </strong>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPlayMode('MULTI')}
                      className={`flex items-center justify-between gap-2 rounded-2xl border p-3.5 transition-all cursor-pointer ${
                        playMode === 'MULTI'
                          ? 'bg-violet-600 border-violet-700 text-white shadow-sm'
                          : 'bg-app border-line text-ink hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-right">
                        <Users className="w-4 h-4 shrink-0" />
                        <div>
                          <span className="block text-xs sm:text-sm font-extrabold">مالتي (جماعي)</span>
                          <span
                            className={`block text-[11px] ${
                              playMode === 'MULTI' ? 'text-violet-100' : 'text-ink-muted'
                            }`}
                          >
                            حتى 4 دراعات
                          </span>
                        </div>
                      </div>
                      <strong className="text-sm font-extrabold whitespace-nowrap">
                        {formatMoney(selectedConsole.multiPricePerHour, selectedConsole.currency)}
                      </strong>
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Step 2: Select Date & Hourly Slots */}
            <section className="bg-surface border border-line rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-7 w-7 rounded-lg bg-indigo-600 text-white text-xs font-extrabold flex items-center justify-center">
                    2
                  </span>
                  <div>
                    <h2 className="text-base font-extrabold text-ink">اختر اليوم والساعات</h2>
                    {selectedConsole && (
                      <p className="text-[11px] text-ink-muted">
                        مواعيد العمل:{' '}
                        {formatOperatingRangeAr(
                          selectedConsole.openHour,
                          selectedConsole.closeHour
                        )}{' '}
                        • حتى {selectedConsole.maxBookingHours} ساعات متتالية
                      </p>
                    )}
                  </div>
                </div>

                {selectedHours.length > 0 && (
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="text-xs font-bold text-red-600 hover:underline cursor-pointer"
                  >
                    مسح الاختيار ({selectedHours.length} س)
                  </button>
                )}
              </div>

              {/* 14-day Date Strip */}
              <div className="flex gap-2 overflow-x-auto pb-1.5 -mx-1 px-1">
                {dates.map((d) => {
                  const active = d.dateStr === selectedDate;
                  return (
                    <button
                      key={d.dateStr}
                      type="button"
                      onClick={() => {
                        setSelectedDate(d.dateStr);
                        clearSelection();
                      }}
                      className={`shrink-0 min-w-[74px] rounded-xl border px-3 py-2 text-center transition-all cursor-pointer ${
                        active
                          ? 'bg-indigo-700 border-indigo-800 text-white shadow-sm'
                          : 'bg-app border-line text-ink hover:border-indigo-400'
                      }`}
                    >
                      <span
                        className={`block text-[11px] font-bold ${
                          active ? 'text-indigo-200' : 'text-ink-muted'
                        }`}
                      >
                        {d.isToday ? 'اليوم' : d.dayName}
                      </span>
                      <span className="block text-sm font-extrabold mt-0.5">{d.dayNum}</span>
                      <span
                        className={`block text-[10px] ${
                          active ? 'text-indigo-200' : 'text-ink-muted'
                        }`}
                      >
                        {d.monthShort}
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectionNotice && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs font-bold text-amber-900 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{selectionNotice}</span>
                </div>
              )}

              {/* Hourly Slot Grid */}
              {isLoadingSlots ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <Skeleton key={i} className="h-20 rounded-xl" />
                  ))}
                </div>
              ) : slotsError ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-center space-y-2">
                  <p className="text-xs font-bold text-red-700">{slotsError}</p>
                  <Button variant="secondary" size="sm" onClick={fetchAvailability}>
                    تحديث المواعيد
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {slots.map((slot) => {
                    const isSelected = selectedHours.includes(slot.startHour);
                    const isAvailable = slot.status === 'AVAILABLE';
                    const price =
                      playMode === 'MULTI' ? slot.multiPrice : slot.singlePrice;

                    let cardStyle =
                      'bg-surface border-line hover:border-indigo-500 text-ink cursor-pointer';
                    let statusText = 'متاح';

                    if (isSelected) {
                      cardStyle =
                        'bg-indigo-600 border-indigo-700 text-white shadow-md ring-2 ring-indigo-500/30 cursor-pointer';
                      statusText = 'مختار ✓';
                    } else if (slot.status === 'BOOKED') {
                      cardStyle = 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed';
                      statusText = 'محجوز';
                    } else if (slot.status === 'PENDING_ADMIN_REVIEW') {
                      cardStyle =
                        'bg-amber-50/70 border-amber-200 text-amber-800/75 cursor-not-allowed';
                      statusText = 'قيد المراجعة';
                    } else if (slot.status === 'LOCKED') {
                      cardStyle =
                        'bg-amber-50/60 border-amber-200 text-amber-700/75 cursor-not-allowed';
                      statusText = 'محجوز مؤقتاً';
                    } else if (slot.status === 'PAST') {
                      cardStyle =
                        'bg-slate-50 border-slate-200/70 text-slate-300 cursor-not-allowed';
                      statusText = 'انتهى';
                    }

                    return (
                      <button
                        key={slot.startHour}
                        type="button"
                        disabled={!isAvailable}
                        onClick={() => toggleSlot(slot)}
                        className={`rounded-xl border p-3 text-right transition-all ${cardStyle}`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <Clock className="w-3.5 h-3.5 shrink-0 opacity-75" />
                          <span className="text-[10px] font-extrabold">{statusText}</span>
                        </div>
                        <p className="text-xs font-extrabold mt-1.5" dir="ltr">
                          {formatSlotRangeAr(slot.startTime, slot.endTime)}
                        </p>
                        <div className="flex items-center justify-between mt-1 text-[11px]">
                          <span className={isSelected ? 'text-indigo-100' : 'text-ink-muted'}>
                            {slot.isNextDay ? 'بعد منتصف الليل' : PS_UI_CONFIG.playModeShort[playMode]}
                          </span>
                          <strong className="font-extrabold">
                            {formatMoney(price, slot.currency)}
                          </strong>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Sticky Booking Summary Panel */}
          <aside className="lg:col-span-4 lg:sticky lg:top-20 bg-surface border border-line rounded-2xl p-5 space-y-4 shadow-sm">
            <div className="flex items-center gap-2 pb-3 border-b border-line">
              <span className="h-7 w-7 rounded-lg bg-indigo-600 text-white text-xs font-extrabold flex items-center justify-center">
                3
              </span>
              <h2 className="text-base font-extrabold text-ink">ملخص حجز البلايستيشن</h2>
            </div>

            {!pricing ? (
              <div className="py-8 text-center space-y-2 text-ink-muted">
                <Calendar className="w-8 h-8 mx-auto opacity-50" />
                <p className="text-sm font-bold text-ink">اختر ساعة أو أكثر من الجدول</p>
                <p className="text-xs">
                  سيظهر هنا إجمالي التكلفة والعربون المطلوب تأكيده فوراً.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl bg-app border border-line p-3.5 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-ink-muted">الجهاز</span>
                    <strong className="text-ink">{selectedConsole?.name}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">نظام اللعب</span>
                    <Badge tone={playMode === 'MULTI' ? 'warning' : 'brand'}>
                      {PS_UI_CONFIG.playModeShort[playMode]}
                    </Badge>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">اليوم</span>
                    <strong className="text-ink">{formatDateAr(selectedDate)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">الميعاد</span>
                    <strong className="text-indigo-800">
                      {formatSlotRangeAr(pricing.startTime, pricing.endTime)} ({pricing.durationHours} س)
                    </strong>
                  </div>
                </div>

                {/* Weekly Recurring Option (Toggled by Admin!) */}
                {recurringEnabled && !isUsingFreeReward && (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                        <Repeat className="w-3.5 h-3.5 text-indigo-700" />
                        <span>تثبيت أسبوعي لنفس الميعاد</span>
                      </span>
                      <span className="text-[10px] font-bold text-indigo-700">دفع كامل مقدم</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => setRepeatWeeks(w)}
                          className={`min-h-9 rounded-lg text-xs font-extrabold border transition-all cursor-pointer ${
                            repeatWeeks === w
                              ? 'bg-indigo-700 border-indigo-800 text-white'
                              : 'bg-white border-line text-ink hover:border-indigo-400'
                          }`}
                        >
                          {w === 1 ? 'مرة' : `${w} أسابيع`}
                        </button>
                      ))}
                    </div>

                    {repeatWeeks > 1 && (
                      <div className="text-[11px] space-y-1 pt-1">
                        {isLoadingPreview ? (
                          <p className="text-indigo-700 font-semibold">جاري فحص توفر الأسابيع...</p>
                        ) : previewError ? (
                          <p className="text-red-700 font-bold">{previewError}</p>
                        ) : recurringPreview ? (
                          <>
                            {recurringPreview.occurrences.map((o) => (
                              <div
                                key={o.date}
                                className="flex items-center justify-between text-[11px]"
                              >
                                <span>
                                  أسبوع {o.weekIndex}: {o.date}
                                </span>
                                <span
                                  className={
                                    o.available
                                      ? 'font-bold text-emerald-700'
                                      : 'font-bold text-red-600'
                                  }
                                >
                                  {o.available ? 'متاح ✓' : 'غير متاح ✕'}
                                </span>
                              </div>
                            ))}
                          </>
                        ) : null}
                      </div>
                    )}
                  </div>
                )}

                {/* Free Loyalty Reward Toggle (1 hour only) */}
                {isAuthenticated && pendingRewards.length > 0 && selectedSlots.length === 1 && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2">
                    <label className="flex items-center justify-between gap-2 text-xs font-extrabold text-emerald-950 cursor-pointer">
                      <span className="flex items-center gap-1.5">
                        <Gift className="w-4 h-4 text-emerald-700" />
                        <span>استخدام قسيمة ساعة مجانية</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={Boolean(selectedRewardCode)}
                        onChange={(e) =>
                          setSelectedRewardCode(e.target.checked ? pendingRewards[0].rewardCode : '')
                        }
                        className="h-4 w-4 accent-emerald-700"
                      />
                    </label>
                    {selectedRewardCode && (
                      <p className="text-[11px] text-emerald-800">
                        الكود المستخدم: <strong dir="ltr">{selectedRewardCode}</strong> (الإجمالي 0 ج.م)
                      </p>
                    )}
                  </div>
                )}

                {/* Financial Breakdown */}
                <div className="rounded-xl bg-app border border-line p-3.5 space-y-2 text-sm">
                  <div className="flex justify-between text-xs">
                    <span className="text-ink-muted">
                      تكلفة الجهاز ({pricing.durationHours} س × {formatMoney(pricing.hourlyPrice)})
                    </span>
                    <span className="font-bold">
                      {formatMoney(
                        repeatWeeks > 1 && recurringPreview
                          ? recurringPreview.totalAmount - pricing.platformFee * repeatWeeks
                          : pricing.consoleSubtotal,
                        pricing.currency
                      )}
                    </span>
                  </div>

                  {pricing.platformFee > 0 &&
                    pricing.platformFeeMode === 'ADDED_TO_CUSTOMER' && (
                      <div className="flex justify-between text-xs">
                        <span className="text-ink-muted">رسوم خدمة الموقع</span>
                        <span className="font-bold">
                          {formatMoney(pricing.platformFee * repeatWeeks, pricing.currency)}
                        </span>
                      </div>
                    )}

                  <div className="flex justify-between pt-2 border-t border-line font-extrabold">
                    <span>الإجمالي</span>
                    <span>
                      {formatMoney(
                        repeatWeeks > 1 && recurringPreview
                          ? recurringPreview.totalAmount
                          : pricing.totalAmount,
                        pricing.currency
                      )}
                    </span>
                  </div>

                  <div className="flex justify-between text-indigo-800 font-extrabold">
                    <span>{repeatWeeks > 1 ? 'المطلوب دفعه الآن (كامل)' : 'العربون المطلوب الآن'}</span>
                    <span>
                      {formatMoney(
                        repeatWeeks > 1 && recurringPreview
                          ? recurringPreview.depositRequired
                          : pricing.depositRequired,
                        pricing.currency
                      )}
                    </span>
                  </div>

                  <div className="flex justify-between text-xs text-ink-muted">
                    <span>المتبقي عند الوصول للصالة</span>
                    <span className="font-bold text-ink">
                      {formatMoney(
                        repeatWeeks > 1 ? 0 : pricing.remainingOnSite,
                        pricing.currency
                      )}
                    </span>
                  </div>
                </div>

                {platformSettings.loyaltyEnabled && !isUsingFreeReward && (
                  <div className="flex items-center gap-2 text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                    <Award className="w-4 h-4 shrink-0 text-amber-600" />
                    <span>
                      {isAuthenticated
                        ? `ستكسب +${pricing.durationHours * repeatWeeks * platformSettings.pointsPerBooking} نقطة ولاء عند التأكيد!`
                        : 'سجّل دخولك قبل الحجز لكسب نقاط ولاء نحو ساعات مجانية.'}
                    </span>
                  </div>
                )}

                <Button
                  size="lg"
                  className="w-full bg-indigo-700 hover:bg-indigo-800"
                  disabled={
                    isSubmitting ||
                    (repeatWeeks > 1 && (!recurringPreview || !recurringPreview.allAvailable))
                  }
                  onClick={handleLockAndPay}
                >
                  {isUsingFreeReward ? (
                    <Sparkles className="w-4 h-4" />
                  ) : (
                    <Lock className="w-4 h-4" />
                  )}
                  <span>
                    {isSubmitting
                      ? 'جاري تأمين الميعاد...'
                      : isUsingFreeReward
                        ? 'تأكيد الحجز المجاني فوراً'
                        : 'تأمين الميعاد والانتقال للدفع'}
                  </span>
                  <ArrowLeft className="w-4 h-4" />
                </Button>

                <p className="text-[11px] text-ink-muted text-center flex items-center justify-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>يتم حفظ الميعاد باسمك 10 دقائق لإتمام التحويل</span>
                </p>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
