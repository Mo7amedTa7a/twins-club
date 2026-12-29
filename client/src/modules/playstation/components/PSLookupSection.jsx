import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Copy,
  Gamepad2,
  Phone,
  Search,
  Ticket,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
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
import { psApi } from '../api.js';
import { PS_UI_CONFIG } from '../config.js';
import { PSErrorBoundary } from './PSErrorBoundary.jsx';

const PS_CODE_REGEX = /^(PS|PSS)-\d{8}-[A-Z0-9]{6}$/i;

function statusTone(status) {
  if (status === 'CONFIRMED' || status === 'COMPLETED') return 'success';
  if (status === 'PENDING_ADMIN_REVIEW' || status === 'PENDING_PAYMENT' || status === 'DRAFT_LOCKED') {
    return 'warning';
  }
  if (status === 'CANCELLED' || status === 'REJECTED' || status === 'NO_SHOW') return 'danger';
  return 'neutral';
}

function PSLookupSectionInner({ onNotify }) {
  const { isAuthenticated } = useAuth();
  const [code, setCode] = useState('');
  const [found, setFound] = useState(null);
  const [error, setError] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [copiedCode, setCopiedCode] = useState('');

  const [myBookings, setMyBookings] = useState([]);
  const [isLoadingMy, setIsLoadingMy] = useState(false);
  const [cancellingCode, setCancellingCode] = useState(null);

  const loadMine = useCallback(async () => {
    if (!isAuthenticated) {
      setMyBookings([]);
      return;
    }
    setIsLoadingMy(true);
    try {
      const res = await psApi.getMyBookings();
      setMyBookings(res.data?.data?.bookings || []);
    } catch {
      // Isolated non-blocking failure
    } finally {
      setIsLoadingMy(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadMine();
  }, [loadMine]);

  const handleCopy = async (text) => {
    try {
      await navigator.clipboard.writeText(String(text));
      setCopiedCode(text);
      setTimeout(() => setCopiedCode(''), 1800);
    } catch {
      // Ignore
    }
  };

  const handleSearch = async (e) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (!PS_CODE_REGEX.test(cleaned)) {
      setError('أدخل كود حجز بلايستيشن صحيح (مثال: PS-20261229-ABC123 أو PSS-...).');
      return;
    }
    setError('');
    setIsSearching(true);
    try {
      const res = await psApi.lookupByCode(cleaned);
      setFound(res.data?.data || null);
    } catch (err) {
      setFound(null);
      setError(err.response?.data?.message || 'لم يتم العثور على حجز بلايستيشن بهذا الكود.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleCancelMine = async (bookingCode) => {
    if (!window.confirm(`هل تريد إلغاء حجز البلايستيشن ${bookingCode}؟`)) return;
    setCancellingCode(bookingCode);
    try {
      await psApi.cancelByCode(bookingCode, {});
      onNotify?.({ type: 'success', message: `تم إلغاء حجز البلايستيشن ${bookingCode}.` });
      loadMine();
      if (found?.booking?.bookingCode === bookingCode) setFound(null);
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر إلغاء الحجز.',
      });
    } finally {
      setCancellingCode(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Flagship PlayStation Lookup Card (Matches Pitch Lookup Visual Identity) */}
      <section className="bg-surface border border-line rounded-3xl overflow-hidden shadow-md shadow-indigo-950/5">
        <div className="bg-gradient-to-bl from-indigo-950 via-brand-950 to-violet-950 text-white p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-2xl bg-indigo-500/25 border border-indigo-300/35 flex items-center justify-center shrink-0">
              <Gamepad2 className="w-6 h-6 text-amber-300" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold">الاستعلام عن حجوزات البلايستيشن</h1>
              <p className="text-xs text-indigo-100 mt-0.5">
                أدخل كود حجز البلايستيشن (<span dir="ltr">PS-...</span>) أو كود سلسلة التثبيت (
                <span dir="ltr">PSS-...</span>) لمتابعة حالة الحجز والتفاصيل فوراً.
              </p>
            </div>
          </div>

          <Link
            to={PS_UI_CONFIG.baseRoute}
            className="inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 rounded-xl bg-white/12 hover:bg-white/20 border border-white/20 text-xs font-extrabold text-white transition-colors shrink-0"
          >
            <span>حجز جهاز جديد</span>
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          <form onSubmit={handleSearch} noValidate className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <label htmlFor="ps-lookup-code" className="block text-xs font-bold text-ink mb-1.5">
                كود حجز البلايستيشن (<span dir="ltr">PS-...</span> أو <span dir="ltr">PSS-...</span>)
              </label>
              <div className="relative">
                <Ticket
                  className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="ps-lookup-code"
                  type="text"
                  dir="auto"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="مثال: PS-20261229-XXXXXX"
                  className="w-full min-h-11 pr-9 pl-3 text-right rounded-xl border border-line bg-surface text-sm font-mono font-semibold focus:outline-none focus:border-indigo-700 focus:ring-2 focus:ring-indigo-600/20"
                />
              </div>
              {error && <p className="text-xs font-bold text-red-600 mt-1.5">{error}</p>}
            </div>

            <Button
              type="submit"
              disabled={isSearching}
              className="w-full sm:w-auto shrink-0 bg-indigo-700 hover:bg-indigo-800"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>{isSearching ? 'جاري البحث...' : 'بحث'}</span>
            </Button>
          </form>

          {/* Search Result Card */}
          <AnimatePresence>
            {found?.booking && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="rounded-2xl border border-indigo-200 bg-indigo-50/45 p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-indigo-200/70">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy(found.booking.bookingCode)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-indigo-900 text-white text-xs font-mono font-extrabold cursor-pointer hover:bg-indigo-800"
                      dir="ltr"
                    >
                      <span>{found.booking.bookingCode}</span>
                      {copiedCode === found.booking.bookingCode ? (
                        <Check className="w-3.5 h-3.5 text-emerald-300" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 opacity-80" />
                      )}
                    </button>
                    <Badge tone={statusTone(found.booking.status)}>
                      {translateBookingStatus(found.booking.status)}
                    </Badge>
                    <Badge tone={found.booking.playMode === 'MULTI' ? 'warning' : 'brand'}>
                      {PS_UI_CONFIG.playModeLabels[found.booking.playMode]}
                    </Badge>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="flex items-center gap-2 text-ink">
                    <Gamepad2 className="w-4 h-4 text-indigo-700 shrink-0" />
                    <span className="font-extrabold">
                      {found.booking.console?.name || 'جهاز بلايستيشن'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-ink">
                    <Calendar className="w-4 h-4 text-indigo-700 shrink-0" />
                    <span className="font-bold">{formatDateAr(found.booking.date)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-ink">
                    <Clock className="w-4 h-4 text-indigo-700 shrink-0" />
                    <span className="font-bold">
                      {formatSlotRangeAr(found.booking.startTimeLabel, found.booking.endTimeLabel)} (
                      {found.booking.durationHours} ساعة)
                    </span>
                  </div>
                  {found.booking.customerName && (
                    <div className="text-ink-muted">
                      العميل: <strong className="text-ink">{found.booking.customerName}</strong>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-indigo-200/70 text-center text-xs">
                  <div className="rounded-xl bg-surface border border-line p-2.5">
                    <span className="block text-[11px] text-ink-muted">الإجمالي</span>
                    <strong className="text-ink font-extrabold">
                      {formatMoney(found.booking.totalAmount, found.booking.currency)}
                    </strong>
                  </div>
                  <div className="rounded-xl bg-surface border border-line p-2.5">
                    <span className="block text-[11px] text-ink-muted">المدفوع</span>
                    <strong className="text-emerald-700 font-extrabold">
                      {formatMoney(
                        (found.booking.depositPaid || 0) + (found.booking.remainingPaid || 0),
                        found.booking.currency
                      )}
                    </strong>
                  </div>
                  <div className="rounded-xl bg-surface border border-line p-2.5">
                    <span className="block text-[11px] text-ink-muted">المتبقي بالصالة</span>
                    <strong className="text-indigo-800 font-extrabold">
                      {formatMoney(found.booking.remainingOnSite, found.booking.currency)}
                    </strong>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Club Support Contact Strip (Matches Pitch Card) */}
          <div className="rounded-2xl bg-app/80 border border-line px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2 font-semibold text-ink-muted">
              <Phone className="w-4 h-4 text-indigo-700 shrink-0" aria-hidden="true" />
              <span>هل تحتاج مساعدة في حجز البلايستيشن أو تأكيد الدفع؟ تواصل مع الإدارة:</span>
            </span>
            <a
              href={`tel:${CLUB_CONTACT.supportPhone}`}
              dir="ltr"
              className="font-extrabold text-indigo-900 hover:underline"
            >
              {CLUB_CONTACT.supportPhone}
            </a>
          </div>
        </div>
      </section>

      {/* Logged-in User's PlayStation Bookings Card */}
      {isAuthenticated && (
        <section className="bg-surface border border-line rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-ink flex items-center gap-2">
              <Gamepad2 className="w-5 h-5 text-indigo-700" />
              <span>حجوزاتي في صالة البلايستيشن</span>
            </h2>
            <Badge tone="brand">{myBookings.length} حجز</Badge>
          </div>

          {isLoadingMy ? (
            <div className="space-y-2.5">
              <Skeleton className="h-20 rounded-2xl" />
              <Skeleton className="h-20 rounded-2xl" />
            </div>
          ) : myBookings.length === 0 ? (
            <div className="rounded-2xl bg-app/60 border border-dashed border-line py-7 px-4 text-center space-y-2.5">
              <p className="text-xs font-bold text-ink-muted">
                لا توجد حجوزات بلايستيشن مسجلة على حسابك بعد.
              </p>
              <Link
                to={PS_UI_CONFIG.baseRoute}
                className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-700 hover:underline"
              >
                <span>احجز أول ساعة بلايستيشن الآن</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {myBookings.slice(0, 10).map((b) => {
                const canCancel =
                  ['PENDING_ADMIN_REVIEW', 'PENDING_PAYMENT', 'CONFIRMED'].includes(b.status) &&
                  new Date(b.startTime).getTime() > Date.now();
                return (
                  <div
                    key={b.id}
                    className="rounded-2xl border border-line bg-app/55 hover:border-indigo-300 transition-colors p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="font-mono text-indigo-900" dir="ltr">
                          {b.bookingCode}
                        </strong>
                        <Badge tone={statusTone(b.status)}>{translateBookingStatus(b.status)}</Badge>
                        <Badge tone={b.playMode === 'MULTI' ? 'warning' : 'brand'}>
                          {PS_UI_CONFIG.playModeShort[b.playMode]}
                        </Badge>
                      </div>
                      <p className="text-ink-muted font-medium">
                        {b.console?.name} • {formatDateAr(b.date)} •{' '}
                        {formatSlotRangeAr(b.startTimeLabel, b.endTimeLabel)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="text-left">
                        <strong className="block text-ink text-sm">
                          {formatMoney(b.totalAmount, b.currency)}
                        </strong>
                        {b.remainingOnSite > 0 && (
                          <span className="text-[11px] text-ink-muted">
                            متبقي {formatMoney(b.remainingOnSite, b.currency)}
                          </span>
                        )}
                      </div>
                      {canCancel && (
                        <button
                          type="button"
                          disabled={cancellingCode === b.bookingCode}
                          onClick={() => handleCancelMine(b.bookingCode)}
                          className="h-9 w-9 rounded-xl border border-red-200 bg-white text-red-600 hover:bg-red-50 flex items-center justify-center cursor-pointer"
                          title="إلغاء الحجز"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export function PSLookupSection({ onNotify }) {
  return (
    <PSErrorBoundary>
      <PSLookupSectionInner onNotify={onNotify} />
    </PSErrorBoundary>
  );
}
