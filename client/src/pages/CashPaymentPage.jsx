import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  ImagePlus,
  Lock,
  Phone,
  Repeat,
  Search,
  ShieldCheck,
  Smartphone,
  Upload,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { BookingReceipt } from '../components/booking/BookingReceipt.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Skeleton } from '../components/ui/Skeleton.jsx';
import { CLUB_CONTACT } from '../config/clubContact.js';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../lib/api.js';
import {
  formatDateAr,
  formatMoney,
  formatSlotRangeAr,
  translateBookingStatus,
} from '../utils/bookingPricing.js';
import { compressReceiptImageFile } from '../utils/imageUpload.js';

const PHONE_REGEX = /^\+?[0-9]{8,15}$/;
const HOLD_DURATION_MS = 10 * 60 * 1000;

function draftStorageKey(code) {
  return `twins_draft_${String(code || '').toUpperCase()}`;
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
    // Ignore storage unavailability
  }
}

function formatTimerMMSS(ms) {
  const safeMs = Math.max(0, ms);
  const totalSec = Math.ceil(safeMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function CashPaymentPage({ onNotify }) {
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
  const displayCurrency = booking?.currency || 'EGP';

  const redirectToBookOnExpiry = useCallback(
    (msg) => {
      if (expiredHandledRef.current) return;
      expiredHandledRef.current = true;
      clearStoredDraftToken(normalizedCode);
      onNotify?.({
        type: 'warning',
        message:
          msg ||
          'انتهت مهلة الـ 10 دقائق دون رفع إيصال التحويل، وتم تحرير الميعاد تلقائياً لباقي اللاعبين.',
      });
      navigate('/book', { replace: true });
    },
    [normalizedCode, navigate, onNotify]
  );

  // Sync authoritative state & countdown from server on mount / refresh
  useEffect(() => {
    if (isInitializing || !normalizedCode) return;
    let active = true;

    const loadDraft = async () => {
      try {
        const res = await api.get(`/bookings/draft/${encodeURIComponent(normalizedCode)}`, {
          headers: draftToken ? { 'x-draft-token': draftToken } : undefined,
        });
        if (!active) return;
        const data = res.data?.data;
        if (!data || data.expired) {
          redirectToBookOnExpiry();
          return;
        }
        setDraftData(data);
        if (data.serverNow) {
          setServerOffsetMs(Date.now() - new Date(data.serverNow).getTime());
        }
        const exp = data.booking?.lockExpiresAt || data.series?.lockExpiresAt;
        if (exp) {
          const offset = data.serverNow ? Date.now() - new Date(data.serverNow).getTime() : 0;
          setRemainingMs(Math.max(0, new Date(exp).getTime() - (Date.now() - offset)));
        }
      } catch (err) {
        if (!active) return;
        const st = err.response?.status;
        if (st === 404 || st === 410) {
          redirectToBookOnExpiry('انتهت مهلة الحجز أو لم يعد هذا القفل متاحاً، يمكنك اختيار ميعاد جديد.');
        } else if (st === 403) {
          onNotify?.({
            type: 'error',
            message: 'انتهت صلاحية الجلسة لهذا الحجز أو لا تملك صلاحية فتحه.',
          });
          navigate('/book', { replace: true });
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    loadDraft();
    return () => {
      active = false;
    };
  }, [isInitializing, normalizedCode, draftToken, navigate, onNotify, redirectToBookOnExpiry]);

  // Prefill customer name & phone from logged-in account or draft
  useEffect(() => {
    if (!customerName && (booking?.customerName || user?.name)) {
      setCustomerName(booking?.customerName || user?.name || '');
    }
    if (!customerPhone && (booking?.customerPhone || user?.phone)) {
      setCustomerPhone(booking?.customerPhone || user?.phone || '');
    }
    if (!notes && booking?.notes) {
      setNotes(booking.notes);
    }
  }, [booking, user, customerName, customerPhone, notes]);

  // Live server-synced 10-minute countdown timer
  useEffect(() => {
    if (!isDraftLocked || !booking?.lockExpiresAt) return undefined;
    const expiryMs = new Date(booking.lockExpiresAt).getTime();

    const tick = () => {
      const syncedNowMs = Date.now() - serverOffsetMs;
      const left = Math.max(0, expiryMs - syncedNowMs);
      setRemainingMs(left);

      if (left <= 0 && !expiredHandledRef.current) {
        api
          .post(
            `/bookings/draft/${encodeURIComponent(normalizedCode)}/expire`,
            {},
            { headers: draftToken ? { 'x-draft-token': draftToken } : undefined }
          )
          .catch(() => {})
          .finally(() => {
            redirectToBookOnExpiry();
          });
      }
    };

    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [isDraftLocked, booking?.lockExpiresAt, serverOffsetMs, normalizedCode, draftToken, redirectToBookOnExpiry]);

  const handleCopyText = async (text, setter) => {
    try {
      await navigator.clipboard.writeText(text);
      setter(true);
      setTimeout(() => setter(false), 2000);
    } catch {
      // Clipboard may be unavailable
    }
  };

  const handleImagePick = async (e) => {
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
        receiptImage: err.message || 'تعذر معالجة صورة الإيصال.',
      }));
    } finally {
      setIsCompressingImage(false);
    }
  };

  const handleCancelAndRelease = async () => {
    if (isReleasing || isSubmitting) return;
    setIsReleasing(true);
    try {
      await api.post(
        `/bookings/draft/${encodeURIComponent(normalizedCode)}/expire`,
        {},
        { headers: draftToken ? { 'x-draft-token': draftToken } : undefined }
      );
      clearStoredDraftToken(normalizedCode);
      onNotify?.({
        type: 'info',
        message: 'تم إلغاء القفل وإتاحة الميعاد للجميع.',
      });
      navigate('/book', { replace: true });
    } catch {
      clearStoredDraftToken(normalizedCode);
      navigate('/book', { replace: true });
    } finally {
      setIsReleasing(false);
    }
  };

  const handleSubmitProof = async (e) => {
    e.preventDefault();
    if (!isDraftLocked || isSubmitting) return;

    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim().replace(/[\s-]+/g, '');
    const cleanSender = senderPhone.trim().replace(/[\s-]+/g, '');
    const nextErrors = {};

    if (cleanName.length < 2 || cleanName.length > 60) {
      nextErrors.customerName = 'يرجى إدخال الاسم الكامل (حرفين على الأقل).';
    }
    if (!PHONE_REGEX.test(cleanPhone)) {
      nextErrors.customerPhone = 'يرجى إدخال رقم هاتف صحيح (8 إلى 15 رقماً).';
    }
    if (!PHONE_REGEX.test(cleanSender)) {
      nextErrors.senderPhone = 'يرجى إدخال الرقم المحوّل منه صحيحاً (8 إلى 15 رقماً).';
    }
    if (!receiptImage) {
      nextErrors.receiptImage = 'يرجى إرفاق صورة إيصال التحويل الكاش قبل التأكيد.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      const payload = {
        customerName: cleanName,
        customerPhone: cleanPhone,
        senderPhone: cleanSender,
        receiptImage,
      };
      if (draftToken) payload.draftToken = draftToken;
      if (transferReference.trim()) payload.transferReference = transferReference.trim();
      if (receiptFileName) payload.fileName = receiptFileName;
      if (notes.trim()) payload.notes = notes.trim();

      const res = await api.post(
        `/bookings/draft/${encodeURIComponent(normalizedCode)}/submit-proof`,
        payload,
        { headers: draftToken ? { 'x-draft-token': draftToken } : undefined }
      );

      setDraftData(res.data?.data || null);
      clearStoredDraftToken(normalizedCode);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      onNotify?.({
        type: 'success',
        message:
          'تم استلام صورة التحويل وإرسال إشعار فوري للإدارة للمراجعة وتأكيد الحجز!',
      });
    } catch (err) {
      const st = err.response?.status;
      if (st === 410) {
        redirectToBookOnExpiry(err.response?.data?.message);
        return;
      }
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر إرسال إيصال الدفع. يرجى المحاولة مرة أخرى.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const timerPct = useMemo(
    () => Math.min(100, Math.max(0, (remainingMs / HOLD_DURATION_MS) * 100)),
    [remainingMs]
  );
  const isUrgent = remainingMs > 0 && remainingMs <= 120 * 1000;

  if (isLoading) {
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <Skeleton className="h-32 w-full rounded-3xl" />
        <Skeleton className="h-64 w-full rounded-3xl" />
      </div>
    );
  }

  if (!booking) return null;

  if (isConfirmed) {
    return (
      <BookingReceipt
        booking={booking}
        bookings={bookingsList}
        series={series}
        onNewBooking={() => navigate('/book')}
      />
    );
  }

  if (isRejected) {
    return (
      <div className="max-w-xl mx-auto bg-surface border border-red-200 rounded-3xl p-6 sm:p-8 text-center space-y-4 shadow-md">
        <div className="h-14 w-14 rounded-2xl bg-red-100 text-red-700 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-7 h-7" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-extrabold text-ink">تم رفض تأكيد التحويل</h1>
        <p className="text-sm text-ink-muted leading-relaxed">
          {booking.cancelReason ||
            'لم يتم التحقق من وصول مبلغ التحويل الكاش. تم تحرير الميعاد ويمكنك الحجز مرة أخرى أو التواصل مع الإدارة.'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button onClick={() => navigate('/book')}>العودة لجدول المواعيد</Button>
          <a
            href={CLUB_CONTACT.supportTel}
            className="inline-flex items-center gap-1.5 min-h-11 px-4 py-2 rounded-xl border border-line text-sm font-bold text-ink hover:bg-app"
          >
            <Phone className="w-4 h-4 text-brand-700" aria-hidden="true" />
            <span dir="ltr">{CLUB_CONTACT.supportPhone}</span>
          </a>
        </div>
      </div>
    );
  }

  // Submitted successfully -> Pending Admin Verification view
  if (isUnderReview) {
    return (
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-2xl mx-auto bg-surface border border-line rounded-3xl overflow-hidden shadow-xl shadow-brand-950/10"
      >
        <div className="stadium-hero-bg text-white p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="h-13 w-13 rounded-2xl bg-emerald-500/25 border border-emerald-300/35 text-emerald-300 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-7 h-7" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold">
                تم رفع إيصال التحويل بنجاح
              </h1>
              <p className="text-xs text-blue-100 mt-0.5">
                وصل إشعار فوري للإدارة عبر تيليجرام ولوحة التحكم لمراجعة وصول التحويل وتأكيد حجزك.
              </p>
            </div>
          </div>
          <Badge tone="warning">{translateBookingStatus(booking.status)}</Badge>
        </div>

        <div className="p-6 sm:p-7 space-y-5">
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-start gap-3 text-xs sm:text-sm text-emerald-950">
            <Lock className="w-5 h-5 text-turf-700 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong>ميعادك محجوز ومؤمَّن الآن:</strong> لا يمكن لأي لاعب آخر حجز هذه الساعات أثناء مراجعة الإدارة لإيصالك. احتفظ بكود المتابعة التالي:
            </p>
          </div>

          <div className="rounded-2xl bg-brand-50 border border-brand-600/25 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="block text-xs font-semibold text-ink-muted">
                {isSeries ? 'كود السلسلة للمتابعة' : 'كود الحجز للمتابعة'}
              </span>
              <span className="block text-2xl font-extrabold tracking-wider text-brand-900 mt-0.5" dir="ltr">
                {normalizedCode}
              </span>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleCopyText(normalizedCode, setCopiedCode)}
            >
              {copiedCode ? (
                <>
                  <Check className="w-4 h-4 text-turf-700" aria-hidden="true" />
                  <span>تم النسخ</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" aria-hidden="true" />
                  <span>نسخ الكود</span>
                </>
              )}
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div className="rounded-2xl border border-line bg-app/70 p-3.5">
              <span className="block text-xs text-ink-muted">الملعب</span>
              <span className="font-extrabold text-ink mt-0.5 block">
                {booking.pitch?.name} ({booking.pitch?.type})
              </span>
            </div>
            <div className="rounded-2xl border border-line bg-app/70 p-3.5">
              <span className="block text-xs text-ink-muted">التاريخ والميعاد</span>
              <span className="font-extrabold text-ink mt-0.5 block">
                {formatDateAr(booking.date)} •{' '}
                {formatSlotRangeAr(booking.startTimeLabel, booking.endTimeLabel)}
              </span>
            </div>
            <div className="rounded-2xl border border-line bg-app/70 p-3.5">
              <span className="block text-xs text-ink-muted">المبلغ المحوّل (للمراجعة)</span>
              <span className="font-extrabold text-brand-800 mt-0.5 block">
                {formatMoney(displayDeposit, displayCurrency)}
              </span>
            </div>
            <div className="rounded-2xl border border-line bg-app/70 p-3.5">
              <span className="block text-xs text-ink-muted">المتبقي عند الحضور</span>
              <span className="font-extrabold text-accent-600 mt-0.5 block">
                {formatMoney(displayRemaining, displayCurrency)}
              </span>
            </div>
          </div>

          {(booking.paymentProof?.imageUrl || booking.paymentProof?.imageDataUrl) && (
            <div className="rounded-2xl border border-line p-3.5 space-y-2 bg-app/50">
              <span className="block text-xs font-bold text-ink">صورة الإيصال المرفوعة</span>
              <img
                src={booking.paymentProof.imageUrl || booking.paymentProof.imageDataUrl}
                alt="إيصال التحويل"
                className="max-h-56 w-auto rounded-xl border border-line object-contain mx-auto bg-white"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <Button variant="primary" onClick={() => navigate('/book')}>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
              <span>العودة لجدول الحجز</span>
            </Button>
            <div className="flex items-center gap-2">
              <Link
                to="/lookup"
                className="inline-flex items-center gap-1.5 min-h-11 px-4 py-2 rounded-xl border border-line bg-surface text-sm font-bold text-ink hover:bg-slate-50"
              >
                <Search className="w-4 h-4 text-brand-700" aria-hidden="true" />
                <span>متابعة الحالة بالكود</span>
              </Link>
              <a
                href={CLUB_CONTACT.supportTel}
                className="inline-flex items-center gap-1.5 min-h-11 px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-extrabold text-turf-700 hover:bg-emerald-100"
              >
                <Phone className="w-4 h-4" aria-hidden="true" />
                <span dir="ltr">{CLUB_CONTACT.supportPhone}</span>
              </a>
            </div>
          </div>
        </div>
      </motion.section>
    );
  }

  // Active 10-minute DRAFT_LOCKED Cash Payment Checkout
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-4xl mx-auto space-y-5"
    >
      {/* Top Server-Synced 10-Minute Lock Countdown Banner */}
      <section
        className={`rounded-3xl border p-5 sm:p-6 shadow-md transition-colors ${
          isUrgent
            ? 'bg-red-50 border-red-300 text-red-950'
            : 'bg-brand-950 border-brand-800 text-white'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span
              className={`h-11 w-11 rounded-2xl flex items-center justify-center shrink-0 ${
                isUrgent
                  ? 'bg-red-200/80 text-red-800'
                  : 'bg-emerald-400/20 border border-emerald-300/35 text-emerald-300'
              }`}
            >
              <Clock className="w-6 h-6" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold">
                ميعادك محجوز ومؤمَّن لك لمدة 10 دقائق
              </h1>
              <p
                className={`text-xs mt-0.5 leading-relaxed ${
                  isUrgent ? 'text-red-800 font-bold' : 'text-blue-100'
                }`}
              >
                حوّل العربون على رقم الكاش الظاهر بالأسفل ثم ارفع صورة التحويل وبياناتك قبل انتهاء العداد؛ وإلا سيتحرر الميعاد تلقائياً.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 self-start sm:self-center shrink-0">
            <div
              dir="ltr"
              className={`px-4 py-2 rounded-2xl border text-2xl font-extrabold tracking-wider ${
                isUrgent
                  ? 'bg-white border-red-400 text-red-700'
                  : 'bg-white/10 border-white/25 text-amber-300'
              }`}
            >
              {formatTimerMMSS(remainingMs)}
            </div>
          </div>
        </div>

        <div
          className={`mt-4 h-2 w-full rounded-full overflow-hidden ${
            isUrgent ? 'bg-red-200' : 'bg-white/15'
          }`}
        >
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              isUrgent ? 'bg-red-600' : 'bg-gradient-to-l from-emerald-400 to-amber-300'
            }`}
            style={{ width: `${timerPct}%` }}
          />
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Right/Top Column: Cash Transfer Instructions & Booking Summary */}
        <div className="lg:col-span-5 space-y-4">
          <section className="bg-surface border border-brand-600/30 rounded-3xl p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-line">
              <span className="h-10 w-10 rounded-xl bg-emerald-50 border border-emerald-200 text-turf-700 flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-extrabold text-ink">بيانات التحويل الكاش</h2>
                <p className="text-[11px] text-ink-muted">فودافون كاش / محفظة إلكترونية / إنستا باي</p>
              </div>
            </div>

            <div className="rounded-2xl bg-brand-50/80 border border-brand-600/25 p-4 text-center space-y-2.5">
              <span className="block text-xs font-bold text-brand-900">
                رقم الكاش لتحويل العربون إليه
              </span>
              <div
                dir="ltr"
                className="text-2xl sm:text-3xl font-extrabold tracking-widest text-brand-950 select-all"
              >
                {cashWalletNumber}
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => handleCopyText(cashWalletNumber, setCopiedCash)}
              >
                {copiedCash ? (
                  <>
                    <Check className="w-4 h-4 text-turf-700" aria-hidden="true" />
                    <span>تم نسخ رقم الكاش</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" aria-hidden="true" />
                    <span>نسخ رقم الكاش</span>
                  </>
                )}
              </Button>
            </div>

            <div className="rounded-2xl border border-line p-3.5 space-y-2 text-xs sm:text-sm">
              <div className="flex justify-between text-ink-muted">
                <span>الإجمالي الكلي</span>
                <span className="font-bold text-ink">{formatMoney(displayTotal, displayCurrency)}</span>
              </div>
              <div className="flex justify-between items-center rounded-xl bg-brand-700 text-white px-3 py-2">
                <span className="font-bold text-xs">
                  {isSeries ? 'المطلوب تحويله الآن (كامل الأسابيع)' : 'مبلغ العربون المطلوب تحويله'}
                </span>
                <span className="text-base font-extrabold">
                  {formatMoney(displayDeposit, displayCurrency)}
                </span>
              </div>
              <div className="flex justify-between text-xs pt-1">
                <span className="font-semibold text-ink-muted">المتبقي عند الوصول للملعب</span>
                <span className="font-extrabold text-accent-600">
                  {formatMoney(displayRemaining, displayCurrency)}
                </span>
              </div>
            </div>

            <div className="rounded-2xl bg-app/80 border border-line p-3.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between font-extrabold text-brand-900">
                <span>{booking.pitch?.name}</span>
                <span dir="ltr">{normalizedCode}</span>
              </div>
              <div className="flex items-center gap-1.5 text-ink-muted">
                <Calendar className="w-3.5 h-3.5 text-brand-700 shrink-0" aria-hidden="true" />
                <span>
                  {formatDateAr(booking.date)} •{' '}
                  {formatSlotRangeAr(booking.startTimeLabel, booking.endTimeLabel)} ({booking.durationHours} س)
                </span>
              </div>
              {isSeries && (
                <div className="flex items-center gap-1.5 text-brand-800 font-bold pt-1">
                  <Repeat className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>سلسلة أسبوعية ({bookingsList.length} أسابيع)</span>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Left/Bottom Column: Customer Details & Transfer Screenshot Upload */}
        <section className="lg:col-span-7 bg-surface border border-line rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="pb-3 border-b border-line">
            <h2 className="text-base font-extrabold text-ink">
              بياناتك وإيصال الدفع
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              أكمل بياناتك وارفع صورة (سكرين شوت) التحويل لإخطار الإدارة فوراً بتأكيد الحجز.
            </p>
          </div>

          <form onSubmit={handleSubmitProof} noValidate className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="pay-name" className="block text-xs font-bold text-ink mb-1.5">
                  الاسم الكامل <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <User
                    className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="pay-name"
                    type="text"
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      setErrors((p) => ({ ...p, customerName: undefined }));
                    }}
                    placeholder="مثال: أحمد محمود"
                    className="w-full min-h-11 pr-9 pl-3 rounded-xl border border-line bg-surface text-sm focus:outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                  />
                </div>
                {errors.customerName && (
                  <p className="text-xs text-red-600 mt-1">{errors.customerName}</p>
                )}
              </div>

              <div>
                <label htmlFor="pay-phone" className="block text-xs font-bold text-ink mb-1.5">
                  رقم الهاتف للتواصل <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <Phone
                    className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="pay-phone"
                    type="tel"
                    dir="ltr"
                    value={customerPhone}
                    onChange={(e) => {
                      setCustomerPhone(e.target.value);
                      setErrors((p) => ({ ...p, customerPhone: undefined }));
                    }}
                    placeholder="01012345678"
                    className="w-full min-h-11 pr-9 pl-3 text-right rounded-xl border border-line bg-surface text-sm focus:outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                  />
                </div>
                {errors.customerPhone && (
                  <p className="text-xs text-red-600 mt-1">{errors.customerPhone}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="pay-sender" className="block text-xs font-bold text-ink mb-1.5">
                  الرقم المحوّل منه <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <Smartphone
                    className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="pay-sender"
                    type="tel"
                    dir="ltr"
                    value={senderPhone}
                    onChange={(e) => {
                      setSenderPhone(e.target.value);
                      setErrors((p) => ({ ...p, senderPhone: undefined }));
                    }}
                    placeholder="010..."
                    className="w-full min-h-11 pr-9 pl-3 text-right rounded-xl border border-line bg-surface text-sm focus:outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                  />
                </div>
                {errors.senderPhone && (
                  <p className="text-xs text-red-600 mt-1">{errors.senderPhone}</p>
                )}
              </div>

              <div>
                <label htmlFor="pay-ref" className="block text-xs font-bold text-ink mb-1.5">
                  رقم مرجع التحويل (اختياري)
                </label>
                <div className="relative">
                  <FileText
                    className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="pay-ref"
                    type="text"
                    value={transferReference}
                    onChange={(e) => setTransferReference(e.target.value)}
                    placeholder="مثال: آخر 4 أرقام للعملية"
                    className="w-full min-h-11 pr-9 pl-3 rounded-xl border border-line bg-surface text-sm focus:outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                  />
                </div>
              </div>
            </div>

            {/* Receipt Upload Zone */}
            <div>
              <label htmlFor="pay-receipt" className="block text-xs font-bold text-ink mb-1.5">
                صورة إيصال التحويل الكاش <span className="text-red-600">*</span>
              </label>

              {!receiptImage ? (
                <label
                  htmlFor="pay-receipt"
                  className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand-600/35 bg-brand-50/40 hover:bg-brand-50/80 px-4 py-6 text-center cursor-pointer transition-colors"
                >
                  <span className="h-11 w-11 rounded-2xl bg-brand-100 text-brand-700 flex items-center justify-center">
                    <ImagePlus className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <span className="text-sm font-extrabold text-brand-900">
                    {isCompressingImage ? 'جاري تجهيز الصورة...' : 'اضغط لرفع صورة التحويل (JPG / PNG / WebP)'}
                  </span>
                  <span className="text-[11px] text-ink-muted">
                    ستصل الصورة فوراً لإدارة الملعب لمطابقة التحويل وتأكيد حجزك
                  </span>
                  <input
                    id="pay-receipt"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleImagePick}
                    className="sr-only"
                  />
                </label>
              ) : (
                <div className="rounded-2xl border border-emerald-300 bg-emerald-50/40 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-extrabold text-turf-700 truncate">
                      ✓ تم إرفاق الإيصال: {receiptFileName || 'صورة التحويل'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setReceiptImage('');
                        setReceiptFileName('');
                      }}
                      className="inline-flex items-center gap-1 font-bold text-red-700 hover:underline cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>تغيير الصورة</span>
                    </button>
                  </div>
                  <img
                    src={receiptImage}
                    alt="معاينة إيصال الدفع"
                    className="max-h-56 w-auto rounded-xl border border-line object-contain mx-auto bg-white"
                  />
                </div>
              )}

              {errors.receiptImage && (
                <p className="text-xs text-red-600 mt-1">{errors.receiptImage}</p>
              )}
            </div>

            <div>
              <label htmlFor="pay-notes" className="block text-xs font-bold text-ink mb-1.5">
                ملاحظات إضافية (اختياري)
              </label>
              <input
                id="pay-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مثال: تم التحويل من فرع أو محفظة أخرى"
                className="w-full min-h-11 px-3 rounded-xl border border-line bg-surface text-sm"
              />
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              <Button
                type="submit"
                size="lg"
                disabled={isSubmitting || isCompressingImage || isReleasing}
                className="flex-1"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>
                  {isSubmitting
                    ? 'جاري رفع الإيصال وإخطار الإدارة...'
                    : 'تأكيد وإرسال إيصال الدفع للإدارة'}
                </span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                size="lg"
                disabled={isSubmitting || isReleasing}
                onClick={handleCancelAndRelease}
              >
                {isReleasing ? 'جاري الإلغاء...' : 'إلغاء والعودة للمواعيد'}
              </Button>
            </div>

            <p className="text-[11px] text-ink-muted flex items-center justify-center gap-1.5 pt-1">
              <ShieldCheck className="w-3.5 h-3.5 text-turf-700 shrink-0" aria-hidden="true" />
              <span>بمجرد الضغط سيتم إخطار الإدارة فوراً على تيليجرام لمراجعة التحويل.</span>
            </p>
          </form>
        </section>
      </div>
    </motion.div>
  );
}
