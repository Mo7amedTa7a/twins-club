import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Gamepad2,
  ImagePlus,
  Lock,
  Phone,
  ShieldCheck,
  Upload,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { CLUB_CONTACT } from '../../../config/clubContact.js';
import { useAuth } from '../../../context/AuthContext.jsx';
import {
  formatDateAr,
  formatMoney,
  formatSlotRangeAr,
  translateBookingStatus,
} from '../../../utils/bookingPricing.js';
import { compressReceiptImageFile } from '../../../utils/imageUpload.js';
import { psApi } from '../api.js';
import { PS_UI_CONFIG } from '../config.js';

const PHONE_REGEX = /^\+?[0-9]{8,15}$/;
const HOLD_DURATION_MS = 10 * 60 * 1000;

function draftStorageKey(code) {
  return `twins_ps_draft_${String(code || '').toUpperCase()}`;
}

function readStoredDraftToken(code) {
  try {
    return sessionStorage.getItem(draftStorageKey(code)) || '';
  } catch {
    return '';
  }
}

function clearStoredDraftToken(code) {
  try {
    sessionStorage.removeItem(draftStorageKey(code));
  } catch {
    // Ignore
  }
}

function formatTimerMMSS(ms) {
  const safeMs = Math.max(0, ms);
  const totalSec = Math.ceil(safeMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function PSCashPaymentPage({ onNotify }) {
  const { code } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isInitializing } = useAuth();

  const normalizedCode = (code || '').trim().toUpperCase();
  const initialState = location.state?.draftData || null;
  const draftToken = initialState?.draftToken || readStoredDraftToken(normalizedCode);

  const [isLoading, setIsLoading] = useState(!initialState?.booking);
  const [draftData, setDraftData] = useState(initialState);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [remainingMs, setRemainingMs] = useState(() => {
    const exp = initialState?.lockExpiresAt || initialState?.booking?.lockExpiresAt;
    return exp ? Math.max(0, new Date(exp).getTime() - Date.now()) : HOLD_DURATION_MS;
  });

  const [copiedCash, setCopiedCash] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [senderPhone, setSenderPhone] = useState('');
  const [transferReference, setTransferReference] = useState('');
  const [notes, setNotes] = useState('');
  const [receiptImage, setReceiptImage] = useState('');
  const [receiptFileName, setReceiptFileName] = useState('');
  const [isCompressingImage, setIsCompressingImage] = useState(false);
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isReleasing, setIsReleasing] = useState(false);

  const expiredHandledRef = useRef(false);

  const booking = draftData?.booking || null;
  const bookingsList = draftData?.bookings || (booking ? [booking] : []);
  const series = draftData?.series || null;
  const cashWalletNumber = draftData?.cashWalletNumber || CLUB_CONTACT.supportPhone;
  const isDraftLocked = booking?.status === 'DRAFT_LOCKED';
  const isUnderReview = booking?.status === 'PENDING_ADMIN_REVIEW';
  const isConfirmed = booking?.status === 'CONFIRMED';
  const isRejected = booking?.status === 'REJECTED';

  const isSeries = Boolean(series && bookingsList.length > 1);
  const displayTotal = isSeries ? series.totalAmount : booking?.totalAmount || 0;
  const displayDeposit = isSeries ? series.depositRequired : booking?.depositRequired || 0;
  const displayRemaining = isSeries ? series.remainingOnSite : booking?.remainingOnSite || 0;
  const displayCurrency = booking?.currency || PS_UI_CONFIG.currency;

  const redirectOnExpiry = useCallback(
    (msg) => {
      if (expiredHandledRef.current) return;
      expiredHandledRef.current = true;
      clearStoredDraftToken(normalizedCode);
      onNotify?.({
        type: 'warning',
        message:
          msg ||
          'انتهت مهلة الـ 10 دقائق دون رفع إيصال التحويل، وتم تحرير الجهاز تلقائياً.',
      });
      navigate(PS_UI_CONFIG.baseRoute, { replace: true });
    },
    [normalizedCode, navigate, onNotify]
  );

  useEffect(() => {
    if (user) {
      setCustomerName((prev) => prev || user.name || '');
      setCustomerPhone((prev) => prev || user.phone || '');
    }
  }, [user]);

  useEffect(() => {
    if (isInitializing || !normalizedCode) return;
    let active = true;

    const loadDraft = async () => {
      try {
        const res = await psApi.getDraft(normalizedCode, draftToken);
        if (!active) return;
        const data = res.data?.data;
        if (!data || data.expired) {
          redirectOnExpiry();
          return;
        }
        setDraftData(data);
        if (data.serverNow) {
          const offset = Date.now() - new Date(data.serverNow).getTime();
          setServerOffsetMs(offset);
          const exp = data.booking?.lockExpiresAt || data.series?.lockExpiresAt;
          if (exp) {
            setRemainingMs(Math.max(0, new Date(exp).getTime() - (Date.now() - offset)));
          }
        }
      } catch (err) {
        if (!active) return;
        onNotify?.({
          type: 'error',
          message: err.response?.data?.message || 'تعذر تحميل تفاصيل الحجز المعلق.',
        });
        navigate(PS_UI_CONFIG.baseRoute, { replace: true });
      } finally {
        if (active) setIsLoading(false);
      }
    };

    loadDraft();
    return () => {
      active = false;
    };
  }, [isInitializing, normalizedCode, draftToken, navigate, onNotify, redirectOnExpiry]);

  useEffect(() => {
    if (!isDraftLocked) return undefined;
    const expStr = booking?.lockExpiresAt || series?.lockExpiresAt;
    if (!expStr) return undefined;
    const expMs = new Date(expStr).getTime();

    const interval = setInterval(() => {
      const left = expMs - (Date.now() - serverOffsetMs);
      if (left <= 0) {
        clearInterval(interval);
        setRemainingMs(0);
        redirectOnExpiry();
      } else {
        setRemainingMs(left);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [isDraftLocked, booking?.lockExpiresAt, series?.lockExpiresAt, serverOffsetMs, redirectOnExpiry]);

  const handleCopy = async (text, setter) => {
    try {
      await navigator.clipboard.writeText(String(text));
      setter(true);
      setTimeout(() => setter(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsCompressingImage(true);
    setErrors((prev) => ({ ...prev, receiptImage: undefined }));
    try {
      const { imageDataUrl, fileName } = await compressReceiptImageFile(file);
      setReceiptImage(imageDataUrl);
      setReceiptFileName(fileName);
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        receiptImage: err?.message || 'تعذر معالجة الصورة، اختر صورة بصيغة JPG أو PNG.',
      }));
    } finally {
      setIsCompressingImage(false);
    }
  };

  const handleReleaseLock = async () => {
    setIsReleasing(true);
    try {
      await psApi.releaseDraft(normalizedCode, draftToken);
      clearStoredDraftToken(normalizedCode);
      onNotify?.({ type: 'info', message: 'تم إلغاء الحجز المؤقت وتحرير الجهاز.' });
      navigate(PS_UI_CONFIG.baseRoute, { replace: true });
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر إلغاء الحجز المؤقت.',
      });
    } finally {
      setIsReleasing(false);
    }
  };

  const handleSubmitProof = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    if (!customerName.trim() || customerName.trim().length < 2) {
      nextErrors.customerName = 'يرجى إدخال الاسم بالكامل (حرفين على الأقل).';
    }
    const cleanPhone = customerPhone.trim().replace(/[\s-]+/g, '');
    if (!PHONE_REGEX.test(cleanPhone)) {
      nextErrors.customerPhone = 'يرجى إدخال رقم موبايل صحيح.';
    }
    const cleanSender = senderPhone.trim().replace(/[\s-]+/g, '');
    if (!PHONE_REGEX.test(cleanSender)) {
      nextErrors.senderPhone = 'يرجى إدخال الرقم المحوّل منه صحيحاً (8 إلى 15 رقماً).';
    }
    if (!receiptImage || typeof receiptImage !== 'string') {
      nextErrors.receiptImage = 'يرجى إرفاق صورة إيصال/سكرين شوت التحويل.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      const res = await psApi.submitProof(
        normalizedCode,
        {
          customerName: customerName.trim(),
          customerPhone: cleanPhone,
          senderPhone: cleanSender,
          ...(transferReference.trim() ? { transferReference: transferReference.trim() } : {}),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
          imageDataUrl: receiptImage,
          fileName: receiptFileName,
        },
        draftToken
      );
      clearStoredDraftToken(normalizedCode);
      setDraftData(res.data?.data);
      onNotify?.({
        type: 'success',
        message: 'تم إرسال إيصال التحويل بنجاح! جاري المراجعة والتأكيد من الإدارة.',
      });
    } catch (err) {
      const firstErr = err.response?.data?.errors?.[0]?.message;
      onNotify?.({
        type: 'error',
        message: firstErr || err.response?.data?.message || 'تعذر إرسال الإيصال، يرجى المحاولة مرة أخرى.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <Skeleton className="h-32 rounded-3xl" />
        <Skeleton className="h-80 rounded-3xl" />
      </div>
    );
  }

  if (!booking) return null;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Header Status Card */}
      <section className="rounded-3xl bg-gradient-to-bl from-indigo-950 via-brand-950 to-violet-950 text-white p-5 sm:p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="h-12 w-12 rounded-2xl bg-indigo-500/25 border border-indigo-300/30 flex items-center justify-center">
              <Gamepad2 className="w-6 h-6 text-amber-300" />
            </span>
            <div>
              <span className="text-xs font-bold text-indigo-200">
                دفع وتأكيد حجز البلايستيشن
              </span>
              <h1 className="text-lg sm:text-xl font-extrabold flex items-center gap-2 mt-0.5">
                <span dir="ltr">{isSeries ? series.seriesCode : booking.bookingCode}</span>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(isSeries ? series.seriesCode : booking.bookingCode, setCopiedCode)
                  }
                  className="p-1 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                  title="نسخ الكود"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </h1>
            </div>
          </div>

          {isDraftLocked ? (
            <div className="rounded-2xl bg-amber-400/20 border border-amber-300/40 px-4 py-2 text-center">
              <span className="block text-[10px] font-bold text-amber-200">الوقت المتبقي للتحويل</span>
              <strong className="text-lg font-extrabold text-amber-300 font-mono" dir="ltr">
                {formatTimerMMSS(remainingMs)}
              </strong>
            </div>
          ) : (
            <Badge tone={isConfirmed ? 'success' : isRejected ? 'danger' : 'warning'}>
              {translateBookingStatus(booking.status)}
            </Badge>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4 pt-4 border-t border-white/15 text-xs">
          <div>
            <span className="block text-indigo-200">الجهاز</span>
            <strong>{booking.console?.name}</strong>
          </div>
          <div>
            <span className="block text-indigo-200">نظام اللعب</span>
            <strong>{PS_UI_CONFIG.playModeShort[booking.playMode]}</strong>
          </div>
          <div>
            <span className="block text-indigo-200">الميعاد</span>
            <strong>
              {formatDateAr(booking.date)} • {formatSlotRangeAr(booking.startTimeLabel, booking.endTimeLabel)}
            </strong>
          </div>
          <div>
            <span className="block text-indigo-200">المطلوب تحويله الآن</span>
            <strong className="text-amber-300 text-sm">
              {formatMoney(displayDeposit, displayCurrency)}
            </strong>
          </div>
        </div>
      </section>

      {isUnderReview && (
        <section className="rounded-3xl bg-amber-50 border border-amber-300 p-6 text-center space-y-3">
          <Clock className="w-10 h-10 text-amber-700 mx-auto" />
          <h2 className="text-lg font-extrabold text-amber-950">
            تم استلام إيصال التحويل وجاري المراجعة
          </h2>
          <p className="text-sm text-amber-900 leading-relaxed">
            جهازك محجوز ومؤمّن بالكامل حالياً. ستقوم الإدارة بمراجعة التحويل وتأكيد حجزك خلال دقائق.
            احتفظ بكود الحجز <strong dir="ltr">{isSeries ? series.seriesCode : booking.bookingCode}</strong>.
          </p>
          <div className="flex flex-wrap justify-center gap-2.5 pt-2">
            <Link
              to="/lookup?tab=playstation"
              className="inline-flex items-center gap-1.5 min-h-11 px-5 rounded-xl bg-indigo-700 text-white text-sm font-extrabold hover:bg-indigo-800"
            >
              متابعة حالة الحجز
            </Link>
            <Link
              to={PS_UI_CONFIG.baseRoute}
              className="inline-flex items-center gap-1.5 min-h-11 px-5 rounded-xl bg-white border border-line text-ink text-sm font-extrabold hover:bg-slate-50"
            >
              العودة لحجز البلايستيشن
            </Link>
          </div>
        </section>
      )}

      {isConfirmed && (
        <section className="rounded-3xl bg-emerald-50 border border-emerald-300 p-6 text-center space-y-3">
          <CheckCircle2 className="w-10 h-10 text-emerald-700 mx-auto" />
          <h2 className="text-lg font-extrabold text-emerald-950">تم تأكيد حجز البلايستيشن بنجاح!</h2>
          <p className="text-sm text-emerald-900">
            المتبقي عند الوصول للصالة: <strong>{formatMoney(displayRemaining, displayCurrency)}</strong>
          </p>
          <Link
            to="/lookup?tab=playstation"
            className="inline-flex items-center gap-1.5 min-h-11 px-5 rounded-xl bg-emerald-700 text-white text-sm font-extrabold hover:bg-emerald-800"
          >
            عرض حجوزاتي
          </Link>
        </section>
      )}

      {isRejected && (
        <section className="rounded-3xl bg-red-50 border border-red-300 p-6 text-center space-y-3">
          <AlertTriangle className="w-10 h-10 text-red-700 mx-auto" />
          <h2 className="text-lg font-extrabold text-red-950">تم رفض التحويل</h2>
          {booking.cancelReason && <p className="text-sm text-red-800">{booking.cancelReason}</p>}
          <Link
            to={PS_UI_CONFIG.baseRoute}
            className="inline-flex items-center gap-1.5 min-h-11 px-5 rounded-xl bg-indigo-700 text-white text-sm font-extrabold"
          >
            حجز موعد جديد
          </Link>
        </section>
      )}

      {/* Cash Transfer & Proof Form */}
      {isDraftLocked && (
        <form onSubmit={handleSubmitProof} className="space-y-5">
          {/* Step 1: Wallet Number */}
          <section className="rounded-2xl bg-surface border border-line p-5 space-y-3 shadow-2xs">
            <div className="flex items-center gap-2">
              <Wallet className="w-5 h-5 text-indigo-700" />
              <h2 className="text-base font-extrabold text-ink">
                1. حوّل مبلغ العربون على رقم الكاش
              </h2>
            </div>

            <div className="rounded-2xl bg-indigo-50 border border-indigo-200 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="block text-xs font-bold text-indigo-800">
                  رقم فودافون كاش / المحفظة
                </span>
                <strong className="text-xl sm:text-2xl font-extrabold text-indigo-950 tracking-wider" dir="ltr">
                  {cashWalletNumber}
                </strong>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => handleCopy(cashWalletNumber, setCopiedCash)}
              >
                {copiedCash ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                <span>{copiedCash ? 'تم النسخ' : 'نسخ الرقم'}</span>
              </Button>
            </div>

            <div className="flex flex-wrap gap-3 text-xs text-ink-muted">
              <span>
                الإجمالي: <strong className="text-ink">{formatMoney(displayTotal, displayCurrency)}</strong>
              </span>
              <span>•</span>
              <span>
                العربون المطلوب تحويله:{' '}
                <strong className="text-indigo-800">{formatMoney(displayDeposit, displayCurrency)}</strong>
              </span>
              <span>•</span>
              <span>
                المتبقي في الصالة:{' '}
                <strong className="text-ink">{formatMoney(displayRemaining, displayCurrency)}</strong>
              </span>
            </div>
          </section>

          {/* Step 2: Customer Details & Screenshot */}
          <section className="rounded-2xl bg-surface border border-line p-5 space-y-4 shadow-2xs">
            <div className="flex items-center gap-2">
              <Upload className="w-5 h-5 text-indigo-700" />
              <h2 className="text-base font-extrabold text-ink">2. بياناتك وصورة إيصال التحويل</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-ink mb-1">الاسم بالكامل *</label>
                <div className="relative">
                  <User className="w-4 h-4 text-ink-muted absolute top-3.5 right-3" />
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="اكتب اسمك"
                    className="w-full min-h-11 pr-9 pl-3 rounded-xl border border-line bg-surface text-sm font-semibold"
                  />
                </div>
                {errors.customerName && (
                  <p className="text-xs text-red-600 font-bold mt-1">{errors.customerName}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-ink mb-1">رقم الموبايل *</label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-ink-muted absolute top-3.5 right-3" />
                  <input
                    type="tel"
                    dir="ltr"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="010xxxxxxxx"
                    className="w-full min-h-11 pr-9 pl-3 text-right rounded-xl border border-line bg-surface text-sm font-semibold"
                  />
                </div>
                {errors.customerPhone && (
                  <p className="text-xs text-red-600 font-bold mt-1">{errors.customerPhone}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-ink mb-1">
                  الرقم المحوّل منه *
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  required
                  value={senderPhone}
                  onChange={(e) => setSenderPhone(e.target.value)}
                  placeholder="010xxxxxxxx"
                  className="w-full min-h-11 px-3 text-right rounded-xl border border-line bg-surface text-sm font-semibold"
                />
                {errors.senderPhone && (
                  <p className="text-xs text-red-600 font-bold mt-1">{errors.senderPhone}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-ink mb-1">
                  رقم مرجع التحويل (اختياري)
                </label>
                <input
                  type="text"
                  value={transferReference}
                  onChange={(e) => setTransferReference(e.target.value)}
                  placeholder="مثال: رقم العملية"
                  className="w-full min-h-11 px-3 rounded-xl border border-line bg-surface text-sm font-semibold"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">
                صورة إيصال التحويل (سكرين شوت) *
              </label>
              {receiptImage ? (
                <div className="relative rounded-2xl border border-emerald-300 bg-emerald-50/40 p-3 flex items-center gap-3">
                  <img
                    src={receiptImage}
                    alt="معاينة الإيصال"
                    className="h-20 w-20 rounded-xl object-cover border border-line shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-extrabold text-emerald-900 truncate">
                      {receiptFileName || 'تم إرفاق صورة الإيصال'}
                    </p>
                    <p className="text-[11px] text-emerald-700 mt-0.5">جاهزة للإرسال للمراجعة</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setReceiptImage('');
                      setReceiptFileName('');
                    }}
                    className="h-9 w-9 rounded-xl bg-white border border-line text-red-600 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50/40 hover:bg-indigo-50 p-6 cursor-pointer transition-colors">
                  <ImagePlus className="w-7 h-7 text-indigo-700" />
                  <span className="text-xs font-extrabold text-indigo-950">
                    {isCompressingImage ? 'جاري ضغط وتجهيز الصورة...' : 'اضغط هنا لرفع صورة الإيصال'}
                  </span>
                  <span className="text-[11px] text-ink-muted">JPG / PNG / WebP</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              )}
              {errors.receiptImage && (
                <p className="text-xs text-red-600 font-bold mt-1">{errors.receiptImage}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">ملاحظات (اختياري)</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مثال: لعبة معينة أو عدد دراعات إضافي"
                className="w-full min-h-11 px-3 rounded-xl border border-line bg-surface text-sm"
              />
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
              <Button
                type="submit"
                size="lg"
                disabled={isSubmitting || isCompressingImage}
                className="bg-indigo-700 hover:bg-indigo-800 flex-1"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{isSubmitting ? 'جاري إرسال الإيصال...' : 'إرسال الإيصال وتأكيد الحجز'}</span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                disabled={isReleasing || isSubmitting}
                onClick={handleReleaseLock}
              >
                <ArrowRight className="w-4 h-4" />
                <span>{isReleasing ? 'جاري الإلغاء...' : 'إلغاء والعودة'}</span>
              </Button>
            </div>
          </section>
        </form>
      )}
    </div>
  );
}
