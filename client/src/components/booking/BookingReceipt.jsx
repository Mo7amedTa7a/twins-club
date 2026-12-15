import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Phone,
  Receipt,
  Repeat,
  Search,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { CLUB_CONTACT } from '../../config/clubContact.js';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  formatDateAr,
  formatMoney,
  formatSlotRangeAr,
  translateBookingStatus,
  translatePaymentMethod,
} from '../../utils/bookingPricing.js';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';

const LOCK_TTL_FALLBACK_MS = 10 * 60 * 1000;

function formatCountdown(ms) {
  if (ms <= 0) return '00:00';
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function BookingReceipt({ booking, bookings = [], series = null, payment, onNewBooking }) {
  const { isAuthenticated } = useAuth();
  const [copied, setCopied] = useState(false);
  const [remainingMs, setRemainingMs] = useState(() =>
    booking?.lockExpiresAt ? Math.max(0, new Date(booking.lockExpiresAt).getTime() - Date.now()) : 0
  );

  useEffect(() => {
    if (!booking?.lockExpiresAt || booking.status !== 'PENDING_PAYMENT') return undefined;
    const timer = setInterval(() => {
      setRemainingMs(Math.max(0, new Date(booking.lockExpiresAt).getTime() - Date.now()));
    }, 1000);
    return () => clearInterval(timer);
  }, [booking]);

  const primaryCode = series?.seriesCode || booking?.bookingCode;

  const handleCopyCode = async () => {
    if (!primaryCode) return;
    try {
      await navigator.clipboard.writeText(primaryCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const isConfirmed = booking.status === 'CONFIRMED';
  const isSeries = Boolean(series && bookings.length > 1);
  const displayTotalAmount = isSeries ? series.totalAmount : booking.totalAmount;
  const displayDeposit = isSeries
    ? isConfirmed
      ? series.depositPaid
      : series.depositRequired
    : isConfirmed
      ? booking.depositPaid
      : booking.depositRequired;
  const displayRemaining = isSeries ? series.remainingOnSite : booking.remainingOnSite;
  const progressPct = Math.min(100, Math.max(0, (remainingMs / LOCK_TTL_FALLBACK_MS) * 100));

  return (
    <motion.section
      initial={{ opacity: 0, y: 18, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 360, damping: 30 }}
      className="max-w-2xl mx-auto bg-surface border border-line rounded-3xl overflow-hidden shadow-xl shadow-brand-950/10"
    >
      {/* Stadium Ticket Top Header */}
      <div className="stadium-hero-bg text-white p-6 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <motion.div
              initial={{ scale: 0.5, rotate: -10 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 450, damping: 20, delay: 0.1 }}
              className={`h-13 w-13 rounded-2xl flex items-center justify-center shrink-0 border border-white/20 ${
                isConfirmed ? 'bg-emerald-500/25 text-emerald-300' : 'bg-white/15 text-white'
              }`}
            >
              {isConfirmed ? (
                <CheckCircle2 className="w-7 h-7" aria-hidden="true" />
              ) : (
                <Receipt className="w-7 h-7" aria-hidden="true" />
              )}
            </motion.div>
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold">
                {isSeries
                  ? isConfirmed
                    ? `تم تأكيد حجزك المتكرر (${bookings.length} أسابيع)`
                    : `تم تثبيت ${bookings.length} أسابيع متكررة مؤقتاً`
                  : isConfirmed
                    ? 'تم تأكيد حجزك بنجاح'
                    : 'تم تثبيت ميعادك مؤقتاً'}
              </h2>
              <p className="text-xs text-blue-100 mt-0.5">
                {isSeries
                  ? 'حجز أسبوعي متكرر • الدفع بالكامل مقدماً عبر كود السلسلة الرسمي.'
                  : 'احتفظ بكود الحجز للمتابعة أو تأكيد العربون عند البوابة.'}
              </p>
            </div>
          </div>
          <Badge tone={isConfirmed ? 'success' : 'warning'} className="self-start sm:self-center">
            {isSeries && !isConfirmed ? 'بانتظار الدفع الكامل' : translateBookingStatus(booking.status)}
          </Badge>
        </div>
      </div>

      {/* Perforated Ticket Divider */}
      <div className="relative h-5 bg-surface flex items-center">
        <span className="h-5 w-5 rounded-full bg-app -ms-2.5 border-e border-line" />
        <div className="flex-1 border-t-2 border-dashed border-line mx-2" />
        <span className="h-5 w-5 rounded-full bg-app -me-2.5 border-s border-line" />
      </div>

      <div className="px-6 sm:px-7 pb-7 pt-2 space-y-5">
        {/* Booking / Series Code Highlight */}
        <div className="rounded-2xl bg-brand-50 border border-brand-600/25 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="block text-xs font-semibold text-ink-muted">
              {isSeries ? 'كود السلسلة الأسبوعية الرسمي' : 'كود الحجز الرسمي'}
            </span>
            <span className="block text-2xl font-extrabold tracking-wider text-brand-900 mt-0.5" dir="ltr">
              {primaryCode}
            </span>
          </div>
          <Button variant="secondary" size="sm" onClick={handleCopyCode}>
            {copied ? (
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

        {/* Pending Deposit Live Countdown with Bar */}
        {!isConfirmed && booking.lockExpiresAt && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm text-amber-950">
                <Clock className="w-5 h-5 text-accent-600 shrink-0" aria-hidden="true" />
                <div>
                  <span className="font-extrabold block">
                    {isSeries ? 'مهلة إتمام الدفع الكامل' : 'مهلة إتمام العربون'}
                  </span>
                  <span className="text-xs text-amber-900">
                    سيتحرر الميعاد تلقائياً إذا لم يُؤكَّد الدفع قبل انتهاء العدّاد.
                  </span>
                </div>
              </div>
              <span
                dir="ltr"
                className="text-xl font-extrabold text-amber-950 bg-white border border-amber-300 px-3 py-1 rounded-xl shadow-2xs"
              >
                {formatCountdown(remainingMs)}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-amber-200/80 overflow-hidden">
              <div
                className="h-full bg-accent-600 rounded-full transition-all duration-1000"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Details Grid */}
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
            <span className="block text-xs text-ink-muted">بيانات اللاعب</span>
            <span className="font-extrabold text-ink mt-0.5 block">{booking.customerName}</span>
            <span className="text-xs text-ink-muted" dir="ltr">
              {booking.customerPhone}
            </span>
          </div>
          <div className="rounded-2xl border border-line bg-app/70 p-3.5">
            <span className="block text-xs text-ink-muted">طريقة الدفع والمرجع</span>
            <span className="font-extrabold text-ink mt-0.5 block">
              {translatePaymentMethod(payment?.paymentMethod || booking.paymentMethod)}
            </span>
            {payment?.paymentIntentId && (
              <span className="text-[11px] text-ink-muted block mt-0.5" dir="ltr">
                {payment.paymentIntentId}
              </span>
            )}
          </div>
        </div>

        {/* Recurring Weekly Schedule Breakdown */}
        {isSeries && (
          <div className="rounded-2xl border border-brand-600/20 bg-brand-50/40 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-brand-900">
              <span className="inline-flex items-center gap-1.5">
                <Repeat className="w-4 h-4 text-brand-700" aria-hidden="true" />
                <span>الأسابيع المحجوزة في هذه السلسلة</span>
              </span>
              <span>{bookings.length} أسابيع</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {bookings.map((occ) => (
                <div
                  key={occ.bookingCode}
                  className="rounded-xl bg-white border border-line px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-ink block">{formatDateAr(occ.date)}</span>
                    <span className="text-[11px] text-ink-muted" dir="ltr">
                      {occ.bookingCode}
                    </span>
                  </div>
                  <Badge tone="brand">أسبوع {occ.seriesWeekIndex}</Badge>
                </div>
              ))}
            </div>
            {series.skippedWeeks?.length > 0 && (
              <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 font-medium">
                تم تخطي {series.skippedWeeks.length} أسبوع محجوز مسبقاً لإكمال الحجز في الأسابيع المتاحة فقط.
              </p>
            )}
          </div>
        )}

        {/* Financial Summary */}
        <div className="rounded-2xl border border-line p-4 space-y-2 text-sm">
          <div className="flex justify-between text-ink-muted">
            <span>
              إجمالي الحجز ({booking.durationHours} ساعة
              {isSeries ? ` × ${bookings.length} أسابيع` : ''})
            </span>
            <span className="font-bold text-ink">
              {formatMoney(displayTotalAmount, booking.currency)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="font-extrabold text-brand-900">
              {isSeries
                ? isConfirmed
                  ? 'المدفوع مقدماً بالكامل'
                  : 'المطلوب دفعه الآن (كامل الأسابيع مقدماً)'
                : isConfirmed
                  ? 'العربون المدفوع'
                  : 'العربون المطلوب'}
            </span>
            <span className="font-extrabold text-brand-700">
              {formatMoney(displayDeposit, booking.currency)}
            </span>
          </div>
          <div className="flex justify-between pt-2 border-t border-line">
            <span className="font-bold text-ink">المتبقي عند الحضور للنادي</span>
            <span className="font-extrabold text-accent-600">
              {formatMoney(displayRemaining, booking.currency)}
            </span>
          </div>
        </div>

        {!isAuthenticated && !booking.isFreeRewardBooking && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-3.5 flex flex-wrap items-center justify-between gap-2.5 text-xs text-amber-950">
            <div className="flex items-start gap-2">
              <Award className="w-4 h-4 text-accent-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                <strong>ملاحظة:</strong> تم هذا الحجز بدون تسجيل دخول لذلك <strong>لن تُحتسب نقاط ولاء</strong> عليه. سجّل حساباً مجاناً لحفظ حجوزاتك وكسب النقاط في المرات القادمة.
              </span>
            </div>
            <Link
              to="/login"
              className="font-extrabold text-brand-800 bg-white border border-amber-300 px-3 py-1.5 rounded-xl hover:bg-brand-50 transition-colors whitespace-nowrap"
            >
              إنشاء حساب / دخول ←
            </Link>
          </div>
        )}

        <div className="rounded-2xl border border-brand-600/20 bg-brand-50/50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-brand-950">
            <Phone className="w-4 h-4 text-brand-700 shrink-0" aria-hidden="true" />
            <span>دعم الحجز والتواصل مع إدارة الملعب:</span>
          </div>
          <a
            href={CLUB_CONTACT.supportTel}
            dir="ltr"
            className="font-extrabold text-sm text-brand-800 hover:text-brand-600 hover:underline tracking-wide"
          >
            {CLUB_CONTACT.supportPhone}
          </a>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <Button variant="primary" onClick={onNewBooking}>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
            <span>العودة لجدول الحجز</span>
          </Button>
          <Link
            to="/lookup"
            className="inline-flex items-center gap-1.5 min-h-11 px-4 py-2 rounded-xl border border-line bg-surface text-sm font-bold text-ink hover:bg-slate-50 transition-colors"
          >
            <Search className="w-4 h-4 text-brand-700" aria-hidden="true" />
            <span>متابعة حالة الحجز</span>
          </Link>
        </div>
      </div>
    </motion.section>
  );
}
