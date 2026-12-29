import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Calculator,
  CheckCircle2,
  Clock,
  Coffee,
  Gamepad2,
  Play,
  Plus,
  RefreshCw,
  Square,
  Timer,
  Trash2,
  User,
  Users,
  XCircle,
} from 'lucide-react';
import { Badge } from '../../../../components/ui/Badge.jsx';
import { Button } from '../../../../components/ui/Button.jsx';
import { Modal } from '../../../../components/ui/Modal.jsx';
import { Skeleton } from '../../../../components/ui/Skeleton.jsx';
import { formatMoney, roundMoney } from '../../../../utils/bookingPricing.js';
import { psApi } from '../../api.js';
import { PS_UI_CONFIG } from '../../config.js';

function formatClockTimeAr(isoStr) {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
}

function formatHMS(ms) {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDurationAr(totalMinutes) {
  const mins = Math.max(1, Math.round(totalMinutes || 0));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} دقيقة`;
  if (m === 0) return h === 1 ? 'ساعة واحدة' : `${h} ساعات`;
  return `${h} س و ${m} د`;
}

function roundToStep(value, step) {
  const safe = Math.max(0, Number(value || 0));
  if (!step || step <= 0) return roundMoney(safe);
  if (step === 1) return Math.round(safe);
  return Math.round(safe / step) * step;
}

function computeClientLiveSession(session, nowMs) {
  const segments = Array.isArray(session.segments) ? session.segments : [];
  let totalMinutes = 0;
  let playAmount = 0;

  const evaluatedSegments = segments.map((seg) => {
    const startMs = new Date(seg.startedAt).getTime();
    const endMs = seg.endedAt ? new Date(seg.endedAt).getTime() : Math.max(startMs, nowMs);
    const mins = Math.max(0, (endMs - startMs) / 60000);
    const amt = roundMoney((mins / 60) * Number(seg.hourlyRate || 0));
    totalMinutes += mins;
    playAmount += amt;
    return {
      ...seg,
      liveMinutes: Math.max(1, Math.round(mins)),
      liveAmount: amt,
    };
  });

  const extrasAmount = roundMoney(
    (session.extras || []).reduce((s, item) => s + Number(item.totalPrice || 0), 0)
  );
  playAmount = roundMoney(playAmount);

  const startedMs = new Date(session.startedAt).getTime();
  const elapsedMs = Math.max(0, nowMs - startedMs);
  const plannedEndMs = session.plannedEndsAt ? new Date(session.plannedEndsAt).getTime() : null;
  const remainingMs = plannedEndMs !== null ? plannedEndMs - nowMs : null;
  const isTimeUp = plannedEndMs !== null && remainingMs <= 0;

  return {
    elapsedMs,
    remainingMs,
    isTimeUp,
    totalMinutes: Math.max(1, Math.round(totalMinutes)),
    playAmount,
    extrasAmount,
    rawTotal: roundMoney(playAmount + extrasAmount),
    segments: evaluatedSegments,
  };
}

function toTimeInputValue(dateObj) {
  const h = String(dateObj.getHours()).padStart(2, '0');
  const m = String(dateObj.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function buildTodayDateFromTimeInput(timeStr, baseDate = new Date()) {
  const [hh, mm] = String(timeStr || '00:00')
    .split(':')
    .map((n) => Number.parseInt(n, 10));
  const d = new Date(baseDate);
  d.setHours(Number.isNaN(hh) ? 0 : hh, Number.isNaN(mm) ? 0 : mm, 0, 0);
  return d;
}

export function PSLiveSessionsBoard({
  onChanged,
  onActiveCountChange,
  onNotify,
  canOperate,
}) {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busyId, setBusyId] = useState(null);

  // Start Session Modal state
  const [startTarget, setStartTarget] = useState(null);
  const [startMode, setStartMode] = useState('SINGLE');
  const [startType, setStartType] = useState('OPEN');
  const [startMinutes, setStartMinutes] = useState(60);
  const [startCustomer, setStartCustomer] = useState('');
  const [startCustomTime, setStartCustomTime] = useState('');
  const [startNotes, setStartNotes] = useState('');
  const [isStarting, setIsStarting] = useState(false);

  // Checkout Modal state
  const [checkoutTarget, setCheckoutTarget] = useState(null);
  const [checkoutRounding, setCheckoutRounding] = useState(1);
  const [checkoutDiscount, setCheckoutDiscount] = useState('0');
  const [checkoutOverride, setCheckoutOverride] = useState('');
  const [checkoutMethod, setCheckoutMethod] = useState('CASH');
  const [checkoutNotes, setCheckoutNotes] = useState('');
  const [isCheckingOut, setIsCheckingOut] = useState(false);

  // Extra Item Modal state
  const [extraTarget, setExtraTarget] = useState(null);
  const [extraName, setExtraName] = useState('');
  const [extraQty, setExtraQty] = useState('1');
  const [extraPrice, setExtraPrice] = useState('');
  const [isSavingExtra, setIsSavingExtra] = useState(false);

  // Transfer Modal state
  const [transferTarget, setTransferTarget] = useState(null);
  const [transferDestId, setTransferDestId] = useState('');
  const [isTransferring, setIsTransferring] = useState(false);

  // Quick Manual Time Calculator Modal state
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcConsoleId, setCalcConsoleId] = useState('');
  const [calcMode, setCalcMode] = useState('SINGLE');
  const [calcStartTime, setCalcStartTime] = useState(() =>
    toTimeInputValue(new Date(Date.now() - 60 * 60 * 1000))
  );
  const [calcEndTime, setCalcEndTime] = useState(() => toTimeInputValue(new Date()));
  const [calcRounding, setCalcRounding] = useState(1);
  const [calcExtras, setCalcExtras] = useState('0');
  const [calcDiscount, setCalcDiscount] = useState('0');
  const [calcCustomer, setCalcCustomer] = useState('');
  const [calcMethod, setCalcMethod] = useState('CASH');
  const [isRecordingCalc, setIsRecordingCalc] = useState(false);

  const loadBoard = useCallback(async () => {
    try {
      const res = await psApi.getLiveSessionsBoard();
      const d = res.data?.data || null;
      setData(d);
      onActiveCountChange?.(Number(d?.activeCount || 0));
      if (d?.serverNow) {
        const offset = Date.now() - new Date(d.serverNow).getTime();
        setServerOffsetMs(offset);
        setNowMs(Date.now() - offset);
      }
      if (d?.board?.length > 0) {
        setCalcConsoleId((prev) => prev || d.board[0].console.id);
      }
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تحميل لوحة تشغيل الأجهزة.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [onActiveCountChange, onNotify]);

  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  // Live 1-second stopwatch tick
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now() - serverOffsetMs);
    }, 1000);
    return () => clearInterval(timer);
  }, [serverOffsetMs]);

  const board = data?.board || [];
  const completedSessions = data?.completedSessions || [];
  const availableConsoles = useMemo(
    () => board.filter((row) => !row.activeSession && row.console.isActive).map((r) => r.console),
    [board]
  );

  const openStartModal = (psConsole) => {
    setStartTarget(psConsole);
    setStartMode('SINGLE');
    setStartType('OPEN');
    setStartMinutes(60);
    setStartCustomer('');
    setStartCustomTime('');
    setStartNotes('');
  };

  const handleStartSession = async (e) => {
    e.preventDefault();
    if (!startTarget) return;
    setIsStarting(true);
    try {
      let startedAtIso;
      if (startCustomTime) {
        const customDt = buildTodayDateFromTimeInput(startCustomTime);
        if (customDt.getTime() > Date.now() + 2 * 60 * 1000) {
          customDt.setDate(customDt.getDate() - 1);
        }
        startedAtIso = customDt.toISOString();
      }
      await psApi.startSession({
        consoleId: startTarget.id,
        playMode: startMode,
        sessionType: startType,
        ...(startType === 'TIMED' ? { plannedDurationMinutes: Number(startMinutes) } : {}),
        ...(startedAtIso ? { startedAt: startedAtIso } : {}),
        ...(startCustomer.trim() ? { customerName: startCustomer.trim() } : {}),
        ...(startNotes.trim() ? { notes: startNotes.trim() } : {}),
      });
      onNotify?.({
        type: 'success',
        message: `تم تشغيل ${startTarget.name} (${PS_UI_CONFIG.playModeShort[startMode]}) بنجاح!`,
      });
      setStartTarget(null);
      loadBoard();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تشغيل الجهاز.',
      });
    } finally {
      setIsStarting(false);
    }
  };

  const handleSwitchMode = async (session) => {
    const nextMode = session.currentPlayMode === 'MULTI' ? 'SINGLE' : 'MULTI';
    setBusyId(session.id);
    try {
      await psApi.switchSessionMode(session.id, nextMode);
      onNotify?.({
        type: 'success',
        message: `تم تبديل ${session.console?.name} إلى ${PS_UI_CONFIG.playModeShort[nextMode]} (وتم حساب الوقت السابق بسعره تلقائياً).`,
      });
      loadBoard();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تبديل وضع اللعب.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleExtend = async (session, payload, msg) => {
    setBusyId(session.id);
    try {
      await psApi.extendSession(session.id, payload);
      onNotify?.({ type: 'success', message: msg });
      loadBoard();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تعديل الوقت.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const openCheckoutModal = (session) => {
    setCheckoutTarget(session);
    setCheckoutRounding(1);
    setCheckoutDiscount('0');
    setCheckoutOverride('');
    setCheckoutMethod('CASH');
    setCheckoutNotes(session.notes || '');
  };

  const checkoutCalc = useMemo(() => {
    if (!checkoutTarget) return null;
    const live = computeClientLiveSession(checkoutTarget, nowMs);
    const roundedPlay = roundToStep(live.playAmount, Number(checkoutRounding));
    const discount = Math.max(0, Number(checkoutDiscount || 0));
    const suggestedTotal = roundMoney(Math.max(0, roundedPlay + live.extrasAmount - discount));
    const finalTotal =
      checkoutOverride !== '' ? roundMoney(Math.max(0, Number(checkoutOverride))) : suggestedTotal;
    return { ...live, roundedPlay, discount, suggestedTotal, finalTotal };
  }, [checkoutTarget, nowMs, checkoutRounding, checkoutDiscount, checkoutOverride]);

  const handleCheckoutSubmit = async (e) => {
    e.preventDefault();
    if (!checkoutTarget) return;
    setIsCheckingOut(true);
    try {
      const res = await psApi.checkoutSession(checkoutTarget.id, {
        roundingStep: Number(checkoutRounding),
        discountAmount: Number(checkoutDiscount || 0),
        ...(checkoutOverride !== '' ? { finalAmountOverride: Number(checkoutOverride) } : {}),
        paymentMethod: checkoutMethod,
        ...(checkoutNotes.trim() ? { notes: checkoutNotes.trim() } : {}),
      });
      const closed = res.data?.data?.session;
      onNotify?.({
        type: 'success',
        message: `تم إنهاء الجلسة وتحصيل ${formatMoney(closed?.totalAmount || 0)} بنجاح وتسجيلها في المالية.`,
      });
      setCheckoutTarget(null);
      loadBoard();
      onChanged?.();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر إنهاء الجلسة.',
      });
    } finally {
      setIsCheckingOut(false);
    }
  };

  const handleCancelSession = async (session) => {
    if (!window.confirm(`هل تريد إلغاء تشغيل "${session.console?.name}" بدون تسجيل أي مبلغ؟`)) {
      return;
    }
    setBusyId(session.id);
    try {
      await psApi.cancelSession(session.id, { reason: 'إلغاء من لوحة تشغيل الأجهزة' });
      onNotify?.({ type: 'info', message: 'تم إلغاء الجلسة وإغلاق الجهاز بدون حساب.' });
      setCheckoutTarget(null);
      loadBoard();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر إلغاء الجلسة.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleAddExtra = async (e) => {
    e.preventDefault();
    if (!extraTarget) return;
    setIsSavingExtra(true);
    try {
      await psApi.addSessionExtra(extraTarget.id, {
        name: extraName.trim(),
        qty: Number(extraQty || 1),
        unitPrice: Number(extraPrice || 0),
      });
      onNotify?.({ type: 'success', message: 'تمت إضافة الطلب لحساب الجهاز.' });
      setExtraName('');
      setExtraQty('1');
      setExtraPrice('');
      setExtraTarget(null);
      loadBoard();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر إضافة الطلب.',
      });
    } finally {
      setIsSavingExtra(false);
    }
  };

  const handleRemoveExtra = async (sessionId, extraId) => {
    try {
      await psApi.removeSessionExtra(sessionId, extraId);
      loadBoard();
    } catch {
      // Non-fatal
    }
  };

  const handleTransferSubmit = async (e) => {
    e.preventDefault();
    if (!transferTarget || !transferDestId) return;
    setIsTransferring(true);
    try {
      await psApi.transferSession(transferTarget.id, transferDestId);
      onNotify?.({ type: 'success', message: 'تم نقل الجلسة للجهاز الجديد بنجاح.' });
      setTransferTarget(null);
      loadBoard();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر نقل الجهاز.',
      });
    } finally {
      setIsTransferring(false);
    }
  };

  // Quick Manual Time Calculator computation
  const calcPreview = useMemo(() => {
    const c = board.find((r) => r.console.id === calcConsoleId)?.console;
    if (!c || !calcStartTime || !calcEndTime) return null;
    const startObj = buildTodayDateFromTimeInput(calcStartTime);
    const endObj = buildTodayDateFromTimeInput(calcEndTime);
    if (endObj.getTime() <= startObj.getTime()) {
      endObj.setDate(endObj.getDate() + 1); // handles crossing midnight (e.g. 23:30 -> 01:15)
    }
    const mins = Math.max(1, (endObj.getTime() - startObj.getTime()) / 60000);
    const rate = calcMode === 'MULTI' ? c.multiPricePerHour : c.singlePricePerHour;
    const rawPlay = roundMoney((mins / 60) * rate);
    const roundedPlay = roundToStep(rawPlay, Number(calcRounding));
    const extras = Math.max(0, Number(calcExtras || 0));
    const discount = Math.max(0, Number(calcDiscount || 0));
    const total = roundMoney(Math.max(0, roundedPlay + extras - discount));
    return {
      console: c,
      startObj,
      endObj,
      minutes: Math.round(mins),
      rate,
      rawPlay,
      roundedPlay,
      total,
    };
  }, [board, calcConsoleId, calcMode, calcStartTime, calcEndTime, calcRounding, calcExtras, calcDiscount]);

  const handleRecordQuickCalc = async (e) => {
    e.preventDefault();
    if (!calcPreview) return;
    setIsRecordingCalc(true);
    try {
      await psApi.quickRecordSession({
        consoleId: calcPreview.console.id,
        playMode: calcMode,
        startedAt: calcPreview.startObj.toISOString(),
        endedAt: calcPreview.endObj.toISOString(),
        roundingStep: Number(calcRounding),
        extrasAmount: Number(calcExtras || 0),
        discountAmount: Number(calcDiscount || 0),
        paymentMethod: calcMethod,
        ...(calcCustomer.trim() ? { customerName: calcCustomer.trim() } : {}),
      });
      onNotify?.({
        type: 'success',
        message: `تم تسجيل الحساب (${formatMoney(calcPreview.total)}) في إيرادات البلايستيشن بنجاح.`,
      });
      setCalcOpen(false);
      setCalcCustomer('');
      setCalcExtras('0');
      setCalcDiscount('0');
      loadBoard();
      onChanged?.();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تسجيل الحساب.',
      });
    } finally {
      setIsRecordingCalc(false);
    }
  };

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-52 rounded-2xl" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Live Operations Top Summary Bar */}
      <section className="bg-surface border border-line rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="rounded-xl bg-indigo-50 border border-indigo-200 px-3 py-2">
            <span className="text-indigo-700 font-bold">شغّال الآن: </span>
            <strong className="text-indigo-950 text-sm">{data?.activeCount || 0}</strong>
          </div>
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2">
            <span className="text-emerald-700 font-bold">متاح الآن: </span>
            <strong className="text-emerald-950 text-sm">{availableConsoles.length}</strong>
          </div>
          <div className="rounded-xl bg-app border border-line px-3 py-2">
            <span className="text-ink-muted font-bold">إيراد الوقت المباشر اليوم: </span>
            <strong className="text-ink text-sm">
              {formatMoney(data?.todaySessionsRevenue || 0)}
            </strong>
            <span className="text-ink-muted ms-1">({data?.todayCompletedCount || 0} جلسة)</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canOperate && board.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setCalcEndTime(toTimeInputValue(new Date()));
                setCalcOpen(true);
              }}
            >
              <Calculator className="w-4 h-4 text-indigo-700" />
              <span>حاسبة وقت سريع (دخول / خروج)</span>
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={loadBoard}>
            <RefreshCw className="w-4 h-4" />
            <span>تحديث</span>
          </Button>
        </div>
      </section>

      {/* Live Consoles Grid */}
      {board.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-ink-muted">
          لا توجد أجهزة مضافة بعد. أضف الأجهزة من تبويب <strong>إدارة الأجهزة والتثبيت</strong> لتبدأ
          بتشغيل الوقت عليها.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {board.map(({ console: psConsole, activeSession }) => {
            const live = activeSession ? computeClientLiveSession(activeSession, nowMs) : null;
            const isRunning = Boolean(activeSession);
            const isTimeUp = Boolean(live?.isTimeUp);

            return (
              <article
                key={psConsole.id}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-4 transition-all shadow-2xs ${
                  isTimeUp
                    ? 'border-red-400 bg-red-50/60 ring-2 ring-red-400/30'
                    : isRunning
                      ? 'border-indigo-400 bg-indigo-50/40 ring-1 ring-indigo-300'
                      : 'border-line bg-surface'
                }`}
              >
                {/* Card Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`h-10 px-3 rounded-xl text-sm font-extrabold flex items-center gap-1.5 ${
                        isTimeUp
                          ? 'bg-red-600 text-white animate-pulse'
                          : isRunning
                            ? 'bg-indigo-700 text-white'
                            : 'bg-emerald-100 text-emerald-900'
                      }`}
                    >
                      <Gamepad2 className="w-4 h-4" />
                      <span>#{psConsole.consoleNumber}</span>
                    </span>
                    <div>
                      <h3 className="text-sm font-extrabold text-ink">{psConsole.name}</h3>
                      <span className="text-[11px] text-ink-muted">
                        سنجل {formatMoney(psConsole.singlePricePerHour)} • مالتي{' '}
                        {formatMoney(psConsole.multiPricePerHour)}
                      </span>
                    </div>
                  </div>

                  {isTimeUp ? (
                    <Badge tone="danger">الوقت انتهى!</Badge>
                  ) : isRunning ? (
                    <Badge tone="brand">
                      {activeSession.sessionType === 'TIMED' ? 'وقت محدد' : 'وقت مفتوح'}
                    </Badge>
                  ) : (
                    <Badge tone={psConsole.isActive ? 'success' : 'neutral'}>
                      {psConsole.isActive ? 'متاح الآن' : 'متوقف'}
                    </Badge>
                  )}
                </div>

                {/* Running Timer Body OR Available Body */}
                {isRunning && live ? (
                  <div className="space-y-3">
                    <div className="rounded-2xl bg-surface border border-indigo-200/80 p-3.5 text-center space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-ink-muted">
                        <span>بدأ: {formatClockTimeAr(activeSession.startedAt)}</span>
                        <Badge tone={activeSession.currentPlayMode === 'MULTI' ? 'warning' : 'brand'}>
                          {PS_UI_CONFIG.playModeShort[activeSession.currentPlayMode]} (
                          {formatMoney(activeSession.currentHourlyRate)}/س)
                        </Badge>
                      </div>

                      <p
                        className={`text-3xl font-extrabold font-mono tracking-wider py-1 ${
                          isTimeUp ? 'text-red-700' : 'text-indigo-950'
                        }`}
                        dir="ltr"
                      >
                        {activeSession.sessionType === 'TIMED' && !isTimeUp
                          ? formatHMS(live.remainingMs)
                          : formatHMS(live.elapsedMs)}
                      </p>

                      {activeSession.sessionType === 'TIMED' && (
                        <p className="text-[11px] font-bold text-ink-muted">
                          {isTimeUp
                            ? `انتهى الوقت المحدد (الفعلي: ${formatDurationAr(live.totalMinutes)})`
                            : `الوقت المحدد: ${formatDurationAr(activeSession.plannedDurationMinutes)} • المنقضي: ${formatDurationAr(live.totalMinutes)}`}
                        </p>
                      )}

                      <div className="pt-2 mt-1 border-t border-line flex items-center justify-between text-xs">
                        <span className="font-bold text-ink-muted">الحساب حتى الآن:</span>
                        <strong className="text-lg font-extrabold text-emerald-700">
                          {formatMoney(Math.round(live.rawTotal), activeSession.currency)}
                        </strong>
                      </div>
                    </div>

                    {/* Customer + Segments + Extras Preview */}
                    <div className="text-[11px] text-ink-muted space-y-1 px-1">
                      <div className="flex items-center justify-between">
                        <span>
                          العميل: <strong className="text-ink">{activeSession.customerName}</strong>
                        </span>
                        {live.segments.length > 1 && (
                          <span className="text-indigo-700 font-bold">
                            ({live.segments.length} فترات سنجل/مالتي)
                          </span>
                        )}
                      </div>

                      {(activeSession.extras || []).length > 0 && (
                        <div className="rounded-xl bg-amber-50/70 border border-amber-200 px-2.5 py-1.5 space-y-1">
                          <span className="font-extrabold text-amber-900 block">
                            طلبات إضافية ({formatMoney(live.extrasAmount)}):
                          </span>
                          {activeSession.extras.map((ex) => (
                            <div key={ex._id} className="flex items-center justify-between">
                              <span>
                                {ex.qty}× {ex.name} ({formatMoney(ex.totalPrice)})
                              </span>
                              {canOperate && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveExtra(activeSession.id, ex._id)}
                                  className="text-red-600 hover:underline cursor-pointer"
                                >
                                  حذف
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Quick Controls */}
                    {canOperate && (
                      <div className="space-y-2 pt-1">
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === activeSession.id}
                            onClick={() => handleSwitchMode(activeSession)}
                            className="min-h-9 px-2 rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50 text-[11px] font-extrabold text-indigo-900 flex items-center justify-center gap-1 cursor-pointer"
                            title="تبديل بين سنجل ومالتي مع حفظ حساب الوقت السابق"
                          >
                            {activeSession.currentPlayMode === 'MULTI' ? (
                              <User className="w-3.5 h-3.5" />
                            ) : (
                              <Users className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {activeSession.currentPlayMode === 'MULTI' ? 'لـ سنجل' : 'لـ مالتي'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setExtraTarget(activeSession)}
                            className="min-h-9 px-2 rounded-xl border border-line bg-white hover:bg-slate-50 text-[11px] font-extrabold text-ink flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Coffee className="w-3.5 h-3.5 text-amber-700" />
                            <span>+ طلب</span>
                          </button>

                          <button
                            type="button"
                            disabled={availableConsoles.length === 0}
                            onClick={() => {
                              setTransferTarget(activeSession);
                              setTransferDestId(availableConsoles[0]?.id || '');
                            }}
                            className="min-h-9 px-2 rounded-xl border border-line bg-white hover:bg-slate-50 disabled:opacity-40 text-[11px] font-extrabold text-ink flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5 text-indigo-700" />
                            <span>نقل</span>
                          </button>
                        </div>

                        {activeSession.sessionType === 'TIMED' && (
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === activeSession.id}
                              onClick={() =>
                                handleExtend(
                                  activeSession,
                                  { addMinutes: 30 },
                                  'تم تمديد الوقت +30 دقيقة.'
                                )
                              }
                              className="min-h-8 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-[11px] font-extrabold text-indigo-900 cursor-pointer"
                            >
                              +30 دقيقة
                            </button>
                            <button
                              type="button"
                              disabled={busyId === activeSession.id}
                              onClick={() =>
                                handleExtend(
                                  activeSession,
                                  { convertToOpen: true },
                                  'تم تحويل الجلسة إلى وقت مفتوح.'
                                )
                              }
                              className="min-h-8 rounded-lg border border-line bg-white hover:bg-slate-50 text-[11px] font-extrabold text-ink cursor-pointer"
                            >
                              تحويل لمفتوح
                            </button>
                          </div>
                        )}

                        <Button
                          size="sm"
                          className="w-full bg-emerald-700 hover:bg-emerald-800"
                          onClick={() => openCheckoutModal(activeSession)}
                        >
                          <Square className="w-3.5 h-3.5 fill-current" />
                          <span>إنهاء وحساب الفاتورة</span>
                        </Button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3 pt-2">
                    <div className="rounded-xl bg-app/70 border border-dashed border-line py-5 px-3 text-center text-xs text-ink-muted">
                      الجهاز جاهز لاستقبال لاعبين الآن
                    </div>
                    {canOperate && psConsole.isActive && (
                      <Button
                        size="md"
                        className="w-full bg-indigo-700 hover:bg-indigo-800"
                        onClick={() => openStartModal(psConsole)}
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>تشغيل الجهاز (فتح وقت)</span>
                      </Button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Today's Completed Sessions Log */}
      <section className="bg-surface border border-line rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xs">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-ink flex items-center gap-2">
            <Clock className="w-4 h-4 text-indigo-700" />
            <span>جلسات الوقت المباشر المنتهية اليوم ({completedSessions.length})</span>
          </h3>
          <strong className="text-sm font-extrabold text-emerald-700">
            {formatMoney(data?.todaySessionsRevenue || 0)}
          </strong>
        </div>

        {completedSessions.length === 0 ? (
          <p className="text-xs text-ink-muted text-center py-4">
            لم تنتهِ أي جلسات وقت مباشر اليوم بعد.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-app border-b border-line text-ink-muted">
                <tr>
                  <th className="p-2.5">الجهاز</th>
                  <th className="p-2.5">العميل</th>
                  <th className="p-2.5">الدخول ← الخروج</th>
                  <th className="p-2.5">المدة</th>
                  <th className="p-2.5">النظام</th>
                  <th className="p-2.5">الإجمالي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {completedSessions.map((s) => (
                  <tr key={s.id}>
                    <td className="p-2.5 font-extrabold text-ink">{s.console?.name || '—'}</td>
                    <td className="p-2.5">{s.customerName || 'عميل مباشر'}</td>
                    <td className="p-2.5 font-semibold">
                      {formatClockTimeAr(s.startedAt)} ← {formatClockTimeAr(s.endedAt)}
                    </td>
                    <td className="p-2.5 font-bold text-indigo-800">
                      {formatDurationAr(s.totalDurationMinutes)}
                    </td>
                    <td className="p-2.5">
                      <Badge tone={s.currentPlayMode === 'MULTI' ? 'warning' : 'brand'}>
                        {s.segments?.length > 1
                          ? 'مختلط'
                          : PS_UI_CONFIG.playModeShort[s.currentPlayMode]}
                      </Badge>
                    </td>
                    <td className="p-2.5 font-extrabold text-emerald-700">
                      {formatMoney(s.totalAmount, s.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 1. Start Session Modal */}
      <Modal
        isOpen={Boolean(startTarget)}
        onClose={() => setStartTarget(null)}
        title={`تشغيل ${startTarget?.name || ''}`}
      >
        <form onSubmit={handleStartSession} className="space-y-4">
          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-ink">نظام اللعب</span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setStartMode('SINGLE')}
                className={`rounded-xl border p-3 text-right cursor-pointer ${
                  startMode === 'SINGLE'
                    ? 'bg-indigo-700 border-indigo-800 text-white'
                    : 'bg-app border-line text-ink'
                }`}
              >
                <span className="block text-xs font-extrabold">سنجل (فردي)</span>
                <strong className="text-sm">
                  {startTarget ? formatMoney(startTarget.singlePricePerHour) : '—'} / ساعة
                </strong>
              </button>
              <button
                type="button"
                onClick={() => setStartMode('MULTI')}
                className={`rounded-xl border p-3 text-right cursor-pointer ${
                  startMode === 'MULTI'
                    ? 'bg-violet-700 border-violet-800 text-white'
                    : 'bg-app border-line text-ink'
                }`}
              >
                <span className="block text-xs font-extrabold">مالتي (جماعي)</span>
                <strong className="text-sm">
                  {startTarget ? formatMoney(startTarget.multiPricePerHour) : '—'} / ساعة
                </strong>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-ink">نوع الوقت</span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setStartType('OPEN')}
                className={`rounded-xl border p-3 text-right cursor-pointer ${
                  startType === 'OPEN'
                    ? 'bg-indigo-50 border-indigo-600 text-indigo-950 font-extrabold'
                    : 'bg-app border-line text-ink'
                }`}
              >
                <span className="block text-xs font-extrabold">⏱️ وقت مفتوح</span>
                <span className="block text-[11px] text-ink-muted">يعد لحد ما يخلصوا ويحسب السعر</span>
              </button>
              <button
                type="button"
                onClick={() => setStartType('TIMED')}
                className={`rounded-xl border p-3 text-right cursor-pointer ${
                  startType === 'TIMED'
                    ? 'bg-indigo-50 border-indigo-600 text-indigo-950 font-extrabold'
                    : 'bg-app border-line text-ink'
                }`}
              >
                <span className="block text-xs font-extrabold">⏳ وقت محدد</span>
                <span className="block text-[11px] text-ink-muted">عد تنازلي وينبّهك عند الانتهاء</span>
              </button>
            </div>
          </div>

          {startType === 'TIMED' && (
            <div className="space-y-2">
              <label className="block text-xs font-bold text-ink">المدة المطلوبة (بالدقائق)</label>
              <div className="grid grid-cols-4 gap-1.5">
                {[30, 60, 90, 120].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setStartMinutes(m)}
                    className={`min-h-9 rounded-lg border text-xs font-extrabold cursor-pointer ${
                      Number(startMinutes) === m
                        ? 'bg-indigo-700 border-indigo-800 text-white'
                        : 'bg-surface border-line text-ink'
                    }`}
                  >
                    {m < 60 ? `${m} د` : `${m / 60} س`}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min="15"
                max="720"
                value={startMinutes}
                onChange={(e) => setStartMinutes(e.target.value)}
                className="w-full min-h-10 px-3 rounded-xl border border-line text-xs font-bold"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-ink mb-1">اسم اللاعب (اختياري)</label>
              <input
                type="text"
                value={startCustomer}
                onChange={(e) => setStartCustomer(e.target.value)}
                placeholder="عميل مباشر"
                className="w-full min-h-10 px-3 rounded-xl border border-line text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-ink mb-1">
                وقت الدخول (اتركه فارغاً لـ الآن)
              </label>
              <input
                type="time"
                value={startCustomTime}
                onChange={(e) => setStartCustomTime(e.target.value)}
                className="w-full min-h-10 px-3 rounded-xl border border-line text-sm font-bold"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setStartTarget(null)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={isStarting} className="bg-indigo-700 hover:bg-indigo-800">
              <Play className="w-4 h-4 fill-current" />
              <span>{isStarting ? 'جاري التشغيل...' : 'ابدأ الوقت الآن'}</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* 2. Checkout Invoice Modal */}
      <Modal
        isOpen={Boolean(checkoutTarget)}
        onClose={() => setCheckoutTarget(null)}
        title={`فاتورة إنهاء ${checkoutTarget?.console?.name || ''}`}
      >
        {checkoutTarget && checkoutCalc && (
          <form onSubmit={handleCheckoutSubmit} className="space-y-4">
            <div className="rounded-2xl bg-app border border-line p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-ink-muted">الدخول ← الخروج</span>
                <strong>
                  {formatClockTimeAr(checkoutTarget.startedAt)} ← الآن (
                  {formatClockTimeAr(new Date(nowMs).toISOString())})
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">إجمالي مدة الجلوس</span>
                <strong className="text-indigo-800">
                  {formatDurationAr(checkoutCalc.totalMinutes)}
                </strong>
              </div>

              <div className="pt-2 border-t border-line space-y-1">
                {checkoutCalc.segments.map((seg, idx) => (
                  <div key={idx} className="flex justify-between text-[11px]">
                    <span>
                      {PS_UI_CONFIG.playModeShort[seg.playMode]} ({formatDurationAr(seg.liveMinutes)} ×{' '}
                      {formatMoney(seg.hourlyRate)}/س)
                    </span>
                    <strong>{formatMoney(seg.liveAmount)}</strong>
                  </div>
                ))}
                {checkoutCalc.extrasAmount > 0 && (
                  <div className="flex justify-between text-[11px] text-amber-800 font-bold">
                    <span>طلبات / مشروبات إضافية</span>
                    <strong>{formatMoney(checkoutCalc.extrasAmount)}</strong>
                  </div>
                )}
              </div>
            </div>

            <div>
              <span className="block text-xs font-bold text-ink mb-1.5">تقريب حساب اللعب</span>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { v: 0, lbl: 'دقيق' },
                  { v: 1, lbl: 'أقرب 1 ج' },
                  { v: 5, lbl: 'أقرب 5 ج' },
                  { v: 10, lbl: 'أقرب 10 ج' },
                ].map((opt) => (
                  <button
                    key={opt.v}
                    type="button"
                    onClick={() => setCheckoutRounding(opt.v)}
                    className={`min-h-9 rounded-lg border text-xs font-extrabold cursor-pointer ${
                      checkoutRounding === opt.v
                        ? 'bg-indigo-700 border-indigo-800 text-white'
                        : 'bg-surface border-line text-ink'
                    }`}
                  >
                    {opt.lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-ink mb-1">خصم (ج.م)</label>
                <input
                  type="number"
                  min="0"
                  value={checkoutDiscount}
                  onChange={(e) => setCheckoutDiscount(e.target.value)}
                  className="w-full min-h-10 px-3 rounded-xl border border-line text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-ink mb-1">تعديل المبلغ (اختياري)</label>
                <input
                  type="number"
                  min="0"
                  placeholder={String(checkoutCalc.suggestedTotal)}
                  value={checkoutOverride}
                  onChange={(e) => setCheckoutOverride(e.target.value)}
                  className="w-full min-h-10 px-3 rounded-xl border border-line text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-ink mb-1">طريقة الدفع</label>
                <select
                  value={checkoutMethod}
                  onChange={(e) => setCheckoutMethod(e.target.value)}
                  className="w-full min-h-10 px-2.5 rounded-xl border border-line text-xs font-semibold"
                >
                  <option value="CASH">كاش</option>
                  <option value="WALLET">محفظة</option>
                  <option value="INSTAPAY">إنستاباي</option>
                  <option value="CARD">بطاقة</option>
                </select>
              </div>
            </div>

            <div className="rounded-2xl bg-emerald-50 border border-emerald-300 p-4 flex items-center justify-between">
              <span className="text-sm font-extrabold text-emerald-950">المطلوب تحصيله الآن</span>
              <strong className="text-2xl font-extrabold text-emerald-800">
                {formatMoney(checkoutCalc.finalTotal, checkoutTarget.currency)}
              </strong>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
              <button
                type="button"
                onClick={() => handleCancelSession(checkoutTarget)}
                className="inline-flex items-center gap-1 text-xs font-bold text-red-600 hover:underline cursor-pointer"
              >
                <XCircle className="w-4 h-4" />
                <span>إلغاء بدون حساب</span>
              </button>

              <div className="flex items-center gap-2">
                <Button type="button" variant="secondary" onClick={() => setCheckoutTarget(null)}>
                  رجوع
                </Button>
                <Button
                  type="submit"
                  disabled={isCheckingOut}
                  className="bg-emerald-700 hover:bg-emerald-800"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isCheckingOut ? 'جاري التسجيل...' : 'تأكيد التحصيل وإغلاق الجهاز'}</span>
                </Button>
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* 3. Add Extra / Drink Modal */}
      <Modal
        isOpen={Boolean(extraTarget)}
        onClose={() => setExtraTarget(null)}
        title={`إضافة طلب لـ ${extraTarget?.console?.name || ''}`}
      >
        <form onSubmit={handleAddExtra} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-ink mb-1">اسم الطلب *</label>
            <input
              type="text"
              required
              value={extraName}
              onChange={(e) => setExtraName(e.target.value)}
              placeholder="مثال: بيبسي / شاي / مياه / إندومي"
              className="w-full min-h-11 px-3 rounded-xl border border-line text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-ink mb-1">الكمية</label>
              <input
                type="number"
                min="1"
                max="50"
                value={extraQty}
                onChange={(e) => setExtraQty(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-ink mb-1">سعر الوحدة (ج.م) *</label>
              <input
                type="number"
                min="0"
                required
                value={extraPrice}
                onChange={(e) => setExtraPrice(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-bold"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setExtraTarget(null)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={isSavingExtra} className="bg-indigo-700 hover:bg-indigo-800">
              <Plus className="w-4 h-4" />
              <span>{isSavingExtra ? 'جاري الإضافة...' : 'إضافة للحساب'}</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* 4. Transfer Console Modal */}
      <Modal
        isOpen={Boolean(transferTarget)}
        onClose={() => setTransferTarget(null)}
        title={`نقل جلسة ${transferTarget?.console?.name || ''} لجهاز آخر`}
      >
        <form onSubmit={handleTransferSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-ink mb-1">اختر الجهاز المتاح</label>
            <select
              value={transferDestId}
              onChange={(e) => setTransferDestId(e.target.value)}
              className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-semibold"
              required
            >
              {availableConsoles.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.consoleNumber} — {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setTransferTarget(null)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={isTransferring} className="bg-indigo-700 hover:bg-indigo-800">
              {isTransferring ? 'جاري النقل...' : 'تأكيد النقل'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 5. Quick Start-End Time Calculator Modal */}
      <Modal
        isOpen={calcOpen}
        onClose={() => setCalcOpen(false)}
        title="حاسبة وقت سريعة (دخول ← خروج)"
      >
        <form onSubmit={handleRecordQuickCalc} className="space-y-4">
          <p className="text-xs text-ink-muted">
            لو نسيت تفتح التايمر على جهاز: اختر الجهاز ووقت الدخول والخروج وهيحسبلك المدة والسعر فوراً
            مع إمكانية حفظه مباشرة في إيرادات اليوم.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-ink mb-1">الجهاز</label>
              <select
                value={calcConsoleId}
                onChange={(e) => setCalcConsoleId(e.target.value)}
                className="w-full min-h-10 px-2.5 rounded-xl border border-line text-xs font-semibold"
              >
                {board.map(({ console: c }) => (
                  <option key={c.id} value={c.id}>
                    #{c.consoleNumber} — {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-ink mb-1">نظام اللعب</label>
              <select
                value={calcMode}
                onChange={(e) => setCalcMode(e.target.value)}
                className="w-full min-h-10 px-2.5 rounded-xl border border-line text-xs font-semibold"
              >
                <option value="SINGLE">سنجل</option>
                <option value="MULTI">مالتي</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">وقت الدخول</label>
              <input
                type="time"
                required
                value={calcStartTime}
                onChange={(e) => setCalcStartTime(e.target.value)}
                className="w-full min-h-10 px-3 rounded-xl border border-line text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-ink mb-1">وقت الخروج</label>
              <input
                type="time"
                required
                value={calcEndTime}
                onChange={(e) => setCalcEndTime(e.target.value)}
                className="w-full min-h-10 px-3 rounded-xl border border-line text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">طلبات إضافية (ج.م)</label>
              <input
                type="number"
                min="0"
                value={calcExtras}
                onChange={(e) => setCalcExtras(e.target.value)}
                className="w-full min-h-10 px-3 rounded-xl border border-line text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-ink mb-1">خصم (ج.م)</label>
              <input
                type="number"
                min="0"
                value={calcDiscount}
                onChange={(e) => setCalcDiscount(e.target.value)}
                className="w-full min-h-10 px-3 rounded-xl border border-line text-xs font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">تقريب الحساب</label>
              <select
                value={calcRounding}
                onChange={(e) => setCalcRounding(Number(e.target.value))}
                className="w-full min-h-10 px-2.5 rounded-xl border border-line text-xs font-semibold"
              >
                <option value={0}>بدون تقريب</option>
                <option value={1}>أقرب 1 ج.م</option>
                <option value={5}>أقرب 5 ج.م</option>
                <option value={10}>أقرب 10 ج.م</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-ink mb-1">طريقة الدفع</label>
              <select
                value={calcMethod}
                onChange={(e) => setCalcMethod(e.target.value)}
                className="w-full min-h-10 px-2.5 rounded-xl border border-line text-xs font-semibold"
              >
                <option value="CASH">كاش</option>
                <option value="WALLET">محفظة</option>
                <option value="INSTAPAY">إنستاباي</option>
                <option value="CARD">بطاقة</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-ink mb-1">اسم العميل (اختياري)</label>
            <input
              type="text"
              value={calcCustomer}
              onChange={(e) => setCalcCustomer(e.target.value)}
              placeholder="عميل مباشر"
              className="w-full min-h-10 px-3 rounded-xl border border-line text-xs"
            />
          </div>

          {calcPreview && (
            <div className="rounded-2xl bg-indigo-50 border border-indigo-200 p-4 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-indigo-800">المدة المحسوبة</span>
                <strong className="text-indigo-950">{formatDurationAr(calcPreview.minutes)}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-indigo-800">سعر الساعة</span>
                <strong>{formatMoney(calcPreview.rate)} / ساعة</strong>
              </div>
              <div className="flex justify-between pt-2 border-t border-indigo-200 items-center">
                <span className="font-extrabold text-indigo-950 text-sm">الإجمالي النهائي</span>
                <strong className="text-xl font-extrabold text-emerald-700">
                  {formatMoney(calcPreview.total)}
                </strong>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setCalcOpen(false)}>
              إغلاق
            </Button>
            <Button
              type="submit"
              disabled={isRecordingCalc || !calcPreview}
              className="bg-emerald-700 hover:bg-emerald-800"
            >
              <Timer className="w-4 h-4" />
              <span>{isRecordingCalc ? 'جاري التسجيل...' : 'تسجيل في إيرادات اليوم'}</span>
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
