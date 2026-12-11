import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Award,
  Calendar,
  Gift,
  Phone,
  Search,
  Ticket,
  Trash2,
  Trophy,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../lib/api.js';
import {
  formatDateAr,
  formatMoney,
  formatSlotRangeAr,
  translateBookingStatus,
} from '../../utils/bookingPricing.js';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';
import { Skeleton } from '../ui/Skeleton.jsx';

const PHONE_REGEX = /^\+?[0-9]{8,15}$/;
const CODE_REGEX = /^TC-\d{8}-[A-Z0-9]{6}$/i;

function statusTone(status) {
  if (status === 'CONFIRMED' || status === 'COMPLETED') return 'success';
  if (status === 'PENDING_PAYMENT') return 'warning';
  if (status === 'CANCELLED' || status === 'NO_SHOW') return 'danger';
  return 'neutral';
}

export function BookingLookupView({ onNotify }) {
  const { isAuthenticated } = useAuth();
  const [bookingCode, setBookingCode] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [errors, setErrors] = useState({});
  const [isSearching, setIsSearching] = useState(false);
  const [foundBooking, setFoundBooking] = useState(null);

  const [myBookings, setMyBookings] = useState([]);
  const [loyalty, setLoyalty] = useState(null);
  const [isLoadingMy, setIsLoadingMy] = useState(false);
  const [cancellingCode, setCancellingCode] = useState(null);

  useEffect(() => {
    if (!isAuthenticated) {
      setMyBookings([]);
      setLoyalty(null);
      return;
    }

    let active = true;
    async function loadMine() {
      setIsLoadingMy(true);
      try {
        const [bookingsRes, loyaltyRes] = await Promise.all([
          api.get('/bookings/my'),
          api.get('/settings/loyalty/me'),
        ]);
        if (active) {
          setMyBookings(bookingsRes.data?.data?.bookings || []);
          setLoyalty(loyaltyRes.data?.data?.loyalty || null);
        }
      } catch {
        // Handled silently
      } finally {
        if (active) setIsLoadingMy(false);
      }
    }
    loadMine();
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  const handleLookup = async (e) => {
    e.preventDefault();
    const cleanCode = bookingCode.trim().toUpperCase();
    const cleanPhone = customerPhone.trim().replace(/[\s-]+/g, '');
    const nextErrors = {};

    if (!CODE_REGEX.test(cleanCode)) {
      nextErrors.bookingCode = 'صيغة كود الحجز غير صحيحة (مثال: TC-20261212-AB12CD).';
    }
    if (!PHONE_REGEX.test(cleanPhone)) {
      nextErrors.customerPhone = 'يرجى إدخال رقم الهاتف المستخدم في الحجز.';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSearching(true);
    setFoundBooking(null);
    try {
      const res = await api.post('/bookings/lookup', {
        bookingCode: cleanCode,
        customerPhone: cleanPhone,
      });
      setFoundBooking(res.data?.data?.booking || null);
    } catch (err) {
      const msg =
        err.response?.status === 404
          ? 'لم يتم العثور على حجز مطابق للكود ورقم الهاتف.'
          : err.response?.data?.message || 'تعذر الاستعلام عن الحجز.';
      onNotify?.({ type: 'error', message: msg });
    } finally {
      setIsSearching(false);
    }
  };

  const handleCancelOwn = async (code) => {
    setCancellingCode(code);
    try {
      const res = await api.post(`/bookings/${code}/cancel`);
      const updated = res.data?.data?.booking;
      setMyBookings((prev) => prev.map((b) => (b.bookingCode === code ? { ...b, ...updated } : b)));
      onNotify?.({ type: 'success', message: 'تم إلغاء الحجز المعلّق وتحرير الساعات.' });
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
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="max-w-3xl mx-auto space-y-6"
    >
      {/* Logged-in Player Loyalty Points & Free Vouchers Card */}
      {isAuthenticated && loyalty && (
        <section className="stadium-hero-bg text-white rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-2xl bg-amber-400/20 border border-amber-300/35 text-amber-300 flex items-center justify-center shrink-0">
                <Trophy className="w-6 h-6" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold">نقاط الولاء والمكافآت</h2>
                <p className="text-xs text-blue-100">
                  تكسب +{loyalty.pointsPerBooking} نقطة على كل حجز مؤكد من حسابك
                </p>
              </div>
            </div>
            <div className="text-left">
              <span className="block text-2xl font-extrabold text-amber-300">
                {new Intl.NumberFormat('en-US').format(loyalty.pointsBalance)} نقطة
              </span>
              <span className="block text-[11px] text-blue-200">
                متبقي {new Intl.NumberFormat('en-US').format(loyalty.remainingToFree)} نقطة للحجز المجاني
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="h-2.5 w-full rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-l from-emerald-400 to-amber-300 transition-all duration-500"
                style={{ width: `${loyalty.progressPercent}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-blue-200 font-semibold">
              <span>إجمالي النقاط المكتسبة: {loyalty.lifetimePointsEarned}</span>
              <span>الهدف: {new Intl.NumberFormat('en-US').format(loyalty.freeBookingThreshold)} نقطة</span>
            </div>
          </div>

          {loyalty.rewards && loyalty.rewards.length > 0 && (
            <div className="pt-2 border-t border-white/15 space-y-2">
              <p className="text-xs font-extrabold text-amber-200 flex items-center gap-1.5">
                <Gift className="w-4 h-4" aria-hidden="true" />
                <span>قسائم الحجز المجاني الخاصة بك</span>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {loyalty.rewards.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-2xl bg-white/10 border border-white/20 p-3 flex items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-extrabold text-sm block" dir="ltr">
                        {r.rewardCode}
                      </span>
                      <span className="text-[11px] text-blue-100">
                        {r.status === 'PENDING_CLAIM' ? 'جاهزة للاستخدام الآن' : 'تم الاستخدام'}
                      </span>
                    </div>
                    {r.status === 'PENDING_CLAIM' ? (
                      <Link
                        to="/book"
                        className="px-3 py-1.5 rounded-xl bg-emerald-400 text-brand-950 text-xs font-extrabold hover:bg-emerald-300 transition-colors"
                      >
                        احجز مجاناً
                      </Link>
                    ) : (
                      <Badge tone="neutral">مُستخدمة</Badge>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Guest / Direct Lookup Form */}
      <section className="bg-surface border border-line rounded-3xl overflow-hidden shadow-md shadow-brand-950/5">
        <div className="bg-brand-900 text-white p-5 sm:p-6 flex items-center gap-3.5">
          <div className="h-12 w-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            <Ticket className="w-6 h-6 text-white" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold">الاستعلام عن حالة حجز</h1>
            <p className="text-xs text-blue-100 mt-0.5">
              أدخل كود الحجز ورقم الهاتف المسجّل للاطلاع على حالة التأكيد والتفاصيل المالية.
            </p>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          <form onSubmit={handleLookup} noValidate className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="lookup-code" className="block text-xs font-bold text-ink mb-1.5">
                كود الحجز
              </label>
              <div className="relative">
                <Ticket
                  className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="lookup-code"
                  type="text"
                  dir="ltr"
                  value={bookingCode}
                  onChange={(e) => setBookingCode(e.target.value)}
                  placeholder="TC-20261212-XXXXXX"
                  className="w-full min-h-11 pr-9 pl-3 text-right uppercase rounded-xl border border-line bg-surface text-sm focus:outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                />
              </div>
              {errors.bookingCode && (
                <p className="text-xs text-red-600 mt-1">{errors.bookingCode}</p>
              )}
            </div>

            <div>
              <label htmlFor="lookup-phone" className="block text-xs font-bold text-ink mb-1.5">
                رقم الهاتف
              </label>
              <div className="relative">
                <Phone
                  className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="lookup-phone"
                  type="tel"
                  dir="ltr"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="01012345678"
                  className="w-full min-h-11 pr-9 pl-3 text-right rounded-xl border border-line bg-surface text-sm focus:outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                />
              </div>
              {errors.customerPhone && (
                <p className="text-xs text-red-600 mt-1">{errors.customerPhone}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <Button type="submit" disabled={isSearching} className="w-full sm:w-auto">
                <Search className="w-4 h-4" aria-hidden="true" />
                <span>{isSearching ? 'جاري البحث...' : 'بحث عن الحجز'}</span>
              </Button>
            </div>
          </form>

          <AnimatePresence>
            {foundBooking && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="rounded-2xl border border-brand-600/25 bg-brand-50/50 p-4 space-y-3 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-brand-600/15">
                  <span className="font-extrabold text-brand-900 text-base" dir="ltr">
                    {foundBooking.bookingCode}
                  </span>
                  <Badge tone={statusTone(foundBooking.status)}>
                    {translateBookingStatus(foundBooking.status)}
                  </Badge>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-xl bg-white border border-line p-3">
                    <span className="text-ink-muted block">الملعب</span>
                    <strong className="text-ink font-extrabold mt-0.5 block">
                      {foundBooking.pitch?.name}
                    </strong>
                  </div>
                  <div className="rounded-xl bg-white border border-line p-3">
                    <span className="text-ink-muted block">الميعاد</span>
                    <strong className="text-ink font-extrabold mt-0.5 block">
                      {formatDateAr(foundBooking.date)} •{' '}
                      {formatSlotRangeAr(foundBooking.startTimeLabel, foundBooking.endTimeLabel)}
                    </strong>
                  </div>
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
                    <span className="text-amber-900 block">المتبقي عند الوصول</span>
                    <strong className="text-accent-600 font-extrabold text-sm mt-0.5 block">
                      {formatMoney(foundBooking.remainingOnSite, foundBooking.currency)}
                    </strong>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </section>

      {isAuthenticated && (
        <section className="bg-surface border border-line rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xs">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-brand-700" aria-hidden="true" />
            <h2 className="text-base font-extrabold text-ink">حجوزاتي المسجّلة</h2>
          </div>

          {isLoadingMy ? (
            <div className="space-y-3">
              <Skeleton className="h-20 w-full rounded-2xl" />
              <Skeleton className="h-20 w-full rounded-2xl" />
            </div>
          ) : myBookings.length === 0 ? (
            <p className="text-sm text-ink-muted">لا توجد حجوزات مسجّلة على حسابك حالياً.</p>
          ) : (
            <div className="space-y-3">
              {myBookings.map((b) => (
                <motion.div
                  key={b.id}
                  whileHover={{ y: -1 }}
                  className="rounded-2xl border border-line bg-app/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-brand-900" dir="ltr">
                        {b.bookingCode}
                      </span>
                      <Badge tone={statusTone(b.status)}>
                        {translateBookingStatus(b.status)}
                      </Badge>
                      {b.isFreeRewardBooking && <Badge tone="success">حجز مجاني</Badge>}
                      {b.loyaltyPointsAwarded && b.loyaltyPointsAmount > 0 && (
                        <Badge tone="brand">
                          <Award className="w-3 h-3" /> +{b.loyaltyPointsAmount} نقطة
                        </Badge>
                      )}
                    </div>
                    <div className="text-xs text-ink-muted">
                      {b.pitch?.name} • {formatDateAr(b.date)} •{' '}
                      {formatSlotRangeAr(b.startTimeLabel, b.endTimeLabel)}
                    </div>
                    <div className="text-xs">
                      الإجمالي: <strong>{formatMoney(b.totalAmount, b.currency)}</strong> • المتبقي:{' '}
                      <strong className="text-accent-600">
                        {formatMoney(b.remainingOnSite, b.currency)}
                      </strong>
                    </div>
                  </div>

                  {b.status === 'PENDING_PAYMENT' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={cancellingCode === b.bookingCode}
                      onClick={() => handleCancelOwn(b.bookingCode)}
                    >
                      <Trash2 className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
                      <span>
                        {cancellingCode === b.bookingCode ? 'جاري الإلغاء...' : 'إلغاء القفل'}
                      </span>
                    </Button>
                  )}
                </motion.div>
              ))}
            </div>
          )}
        </section>
      )}
    </motion.div>
  );
}
