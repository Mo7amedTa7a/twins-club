import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Award,
  Calendar,
  Gift,
  Phone,
  Repeat,
  Search,
  Ticket,
  Trash2,
  Trophy,
  UserCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { CLUB_CONTACT } from '../../config/clubContact.js';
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

const CODE_REGEX = /^((TC|SER)-\d{8}|TCU)-[A-Z0-9]{6}$/i;
const PHONE_REGEX = /^\+?[0-9]{8,15}$/;

function statusTone(status) {
  if (status === 'CONFIRMED' || status === 'COMPLETED') return 'success';
  if (status === 'PENDING_PAYMENT' || status === 'PENDING_ADMIN_REVIEW' || status === 'DRAFT_LOCKED') {
    return 'warning';
  }
  if (status === 'CANCELLED' || status === 'NO_SHOW' || status === 'REJECTED') return 'danger';
  return 'neutral';
}

export function BookingLookupView({ onNotify }) {
  const { isAuthenticated } = useAuth();
  const [bookingCode, setBookingCode] = useState('');
  const [errors, setErrors] = useState({});
  const [isSearching, setIsSearching] = useState(false);
  const [foundMember, setFoundMember] = useState(null);
  const [foundBooking, setFoundBooking] = useState(null);
  const [foundSeriesBookings, setFoundSeriesBookings] = useState([]);

  const [myBookings, setMyBookings] = useState([]);
  const [loyalty, setLoyalty] = useState(null);
  const [isLoadingMy, setIsLoadingMy] = useState(false);
  const [cancellingCode, setCancellingCode] = useState(null);
  const [cancellingSeriesCode, setCancellingSeriesCode] = useState(null);
  const [confirmSeriesCode, setConfirmSeriesCode] = useState(null);

  const loadMine = useCallback(async () => {
    if (!isAuthenticated) {
      setMyBookings([]);
      setLoyalty(null);
      return;
    }
    setIsLoadingMy(true);
    try {
      const [bookingsRes, loyaltyRes] = await Promise.all([
        api.get('/bookings/my'),
        api.get('/settings/loyalty/me'),
      ]);
      setMyBookings(bookingsRes.data?.data?.bookings || []);
      setLoyalty(loyaltyRes.data?.data?.loyalty || null);
    } catch {
      // Handled silently
    } finally {
      setIsLoadingMy(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadMine();
  }, [loadMine]);

  const activeSeriesGroups = useMemo(() => {
    const nowMs = Date.now();
    const map = new Map();
    for (const b of myBookings) {
      if (!b.seriesCode) continue;
      const isUpcomingActive =
        (b.status === 'PENDING_PAYMENT' || b.status === 'CONFIRMED') &&
        new Date(b.startTime).getTime() > nowMs;
      if (!isUpcomingActive) continue;
      if (!map.has(b.seriesCode)) {
        map.set(b.seriesCode, {
          seriesCode: b.seriesCode,
          pitchName: b.pitch?.name || '',
          timeRange: formatSlotRangeAr(b.startTimeLabel, b.endTimeLabel),
          bookings: [],
        });
      }
      map.get(b.seriesCode).bookings.push(b);
    }
    return Array.from(map.values()).filter((g) => g.bookings.length > 1);
  }, [myBookings]);

  const handleLookup = async (e) => {
    e.preventDefault();
    const rawInput = bookingCode.trim();
    const cleanCode = rawInput.toUpperCase();
    const cleanPhone = rawInput.replace(/[\s-]+/g, '');
    const isCode = CODE_REGEX.test(cleanCode);
    const isPhone = !isCode && PHONE_REGEX.test(cleanPhone);
    const nextErrors = {};

    if (!isCode && !isPhone) {
      nextErrors.bookingCode =
        'أدخل كود صحيح (TC-... أو SER-... أو TCU-...) أو رقم هاتف صحيح (8 إلى 15 رقماً).';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSearching(true);
    setFoundMember(null);
    setFoundBooking(null);
    setFoundSeriesBookings([]);
    try {
      const payload = isCode ? { bookingCode: cleanCode } : { customerPhone: cleanPhone };
      const res = await api.post('/bookings/lookup', payload);
      setFoundMember(res.data?.data?.member || null);
      setFoundBooking(res.data?.data?.booking || null);
      setFoundSeriesBookings(res.data?.data?.seriesBookings || []);
    } catch (err) {
      const msg =
        err.response?.status === 404
          ? isCode
            ? 'لم يتم العثور على حجز أو ملف لاعب مطابق لهذا الكود.'
            : 'لم يتم العثور على حجوزات أو حساب مسجّل بهذا الرقم.'
          : err.response?.data?.message || 'تعذر الاستعلام.';
      onNotify?.({ type: 'error', message: msg });
    } finally {
      setIsSearching(false);
    }
  };

  const handleCancelOwn = async (booking) => {
    const code = booking.bookingCode;
    const wasConfirmed = booking.status === 'CONFIRMED';
    setCancellingCode(code);
    try {
      const res = await api.post(`/bookings/${code}/cancel`);
      const updated = res.data?.data?.booking;
      setMyBookings((prev) => prev.map((b) => (b.bookingCode === code ? { ...b, ...updated } : b)));
      if (wasConfirmed) loadMine();
      onNotify?.({
        type: 'success',
        message: wasConfirmed
          ? 'تم إلغاء هذا الأسبوع وتحرير الساعات. يرجى مراجعة إدارة النادي لتسوية استرداد المبلغ.'
          : 'تم إلغاء الحجز المعلّق وتحرير الساعات.',
      });
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر إلغاء الحجز.',
      });
    } finally {
      setCancellingCode(null);
    }
  };

  const handleCancelSeries = async (seriesCode) => {
    setCancellingSeriesCode(seriesCode);
    try {
      const res = await api.post(`/bookings/series/${seriesCode}/cancel`);
      const confirmedCancelled = res.data?.data?.confirmedCancelledCount || 0;
      const cancelledCount = res.data?.data?.cancelledCount || 0;
      setConfirmSeriesCode(null);
      await loadMine();
      onNotify?.({
        type: 'success',
        message:
          confirmedCancelled > 0
            ? `تم إلغاء ${cancelledCount} أسابيع قادمة وتحرير الملاعب. يرجى مراجعة الإدارة لاسترداد المبلغ المدفوع.`
            : `تم إلغاء ${cancelledCount} أسابيع معلّقة في السلسلة بنجاح.`,
      });
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر إلغاء السلسلة.',
      });
    } finally {
      setCancellingSeriesCode(null);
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
                  تكسب +{loyalty.pointsPerBooking} نقطة على كل ساعة لعب مؤكدة من حسابك
                </p>
              </div>
            </div>
            <div className="text-left">
              <span className="block text-2xl font-extrabold text-amber-300">
                {new Intl.NumberFormat('en-US').format(loyalty.pointsBalance)} نقطة
              </span>
              <Link
                to="/profile"
                className="inline-block text-[11px] font-bold text-emerald-300 hover:underline mt-0.5"
              >
                فتح ملفي الشخصي وسجل الأكواد ←
              </Link>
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
            <h1 className="text-lg sm:text-xl font-extrabold">الاستعلام بالكود أو رقم الهاتف</h1>
            <p className="text-xs text-blue-100 mt-0.5">
              أدخل كود الحجز (TC-...) أو السلسلة (SER-...) أو كود اللاعب (TCU-...) — أو أدخل رقم هاتفك لو نسيت الكود لعرض حجوزاتك ونقاطك فوراً.
            </p>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          <form onSubmit={handleLookup} noValidate className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <label htmlFor="lookup-code" className="block text-xs font-bold text-ink mb-1.5">
                كود الحجز / اللاعب (TCU-...) أو رقم الهاتف
              </label>
              <div className="relative">
                <Ticket
                  className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="lookup-code"
                  type="text"
                  dir="auto"
                  value={bookingCode}
                  onChange={(e) => setBookingCode(e.target.value)}
                  placeholder="TC-... / TCU-... أو رقم الهاتف 010..."
                  className="w-full min-h-11 pr-9 pl-3 text-right rounded-xl border border-line bg-surface text-sm focus:outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                />
              </div>
              {errors.bookingCode && (
                <p className="text-xs text-red-600 mt-1">{errors.bookingCode}</p>
              )}
            </div>

            <Button type="submit" disabled={isSearching} className="w-full sm:w-auto shrink-0">
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>{isSearching ? 'جاري البحث...' : 'بحث'}</span>
            </Button>
          </form>

          <AnimatePresence>
            {foundMember && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="rounded-2xl border border-brand-600/25 bg-brand-50/50 p-4 sm:p-5 space-y-4 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-brand-600/15">
                  <div className="flex items-center gap-2.5">
                    <span className="h-10 w-10 rounded-xl bg-brand-700 text-white flex items-center justify-center shrink-0">
                      <UserCheck className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="font-extrabold text-brand-950 text-base">{foundMember.name}</h3>
                      <span className="text-xs font-extrabold text-brand-700" dir="ltr">
                        {foundMember.memberCode}
                      </span>
                    </div>
                  </div>
                  <Badge tone="brand">
                    <Trophy className="w-3.5 h-3.5" aria-hidden="true" />{' '}
                    {new Intl.NumberFormat('en-US').format(foundMember.pointsBalance || 0)} /{' '}
                    {new Intl.NumberFormat('en-US').format(foundMember.freeBookingThreshold || 5000)}{' '}
                    نقطة
                  </Badge>
                </div>

                {foundMember.rewards && foundMember.rewards.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-ink inline-flex items-center gap-1">
                      <Gift className="w-3.5 h-3.5 text-brand-700" aria-hidden="true" />
                      <span>القسائم:</span>
                    </span>
                    {foundMember.rewards.map((r) => (
                      <Badge
                        key={r.id || r._id || r.rewardCode}
                        tone={r.status === 'PENDING_CLAIM' ? 'success' : 'neutral'}
                      >
                        <span dir="ltr">{r.rewardCode}</span> (
                        {r.status === 'PENDING_CLAIM' ? 'متاحة' : 'مُستخدمة'})
                      </Badge>
                    ))}
                  </div>
                )}

                {foundSeriesBookings.length === 0 ? (
                  <p className="text-xs text-ink-muted">لا توجد حجوزات مسجّلة على هذا الحساب حتى الآن.</p>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs font-extrabold text-brand-900">
                      سجل حجوزات اللاعب ({foundSeriesBookings.length})
                    </p>
                    <div className="grid grid-cols-1 gap-2">
                      {foundSeriesBookings.map((sb) => (
                        <div
                          key={sb.id}
                          className="rounded-xl bg-white border border-line px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-extrabold text-brand-900" dir="ltr">
                                {sb.bookingCode}
                              </span>
                              <span className="font-bold text-ink">{sb.pitch?.name}</span>
                            </div>
                            <span className="text-ink-muted block">
                              {formatDateAr(sb.date)} •{' '}
                              {formatSlotRangeAr(sb.startTimeLabel, sb.endTimeLabel)} • المتبقي:{' '}
                              <strong>
                                {sb.isFullPrepayment && sb.remainingOnSite === 0
                                  ? '0 ج.م (مدفوع مقدماً)'
                                  : formatMoney(sb.remainingOnSite, sb.currency)}
                              </strong>
                            </span>
                          </div>
                          <Badge tone={statusTone(sb.status)}>
                            {translateBookingStatus(sb.status)}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </motion.div>
            )}

            {!foundMember && foundBooking && (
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
                      {foundBooking.isFullPrepayment && foundBooking.remainingOnSite === 0
                        ? '0 ج.م (مدفوع مقدماً)'
                        : formatMoney(foundBooking.remainingOnSite, foundBooking.currency)}
                    </strong>
                  </div>
                </div>
                {foundSeriesBookings.length > 1 && (
                  <div className="pt-2 border-t border-brand-600/15 space-y-2">
                    <div className="flex items-center justify-between text-xs font-extrabold text-brand-900">
                      <span className="inline-flex items-center gap-1.5">
                        <Repeat className="w-3.5 h-3.5 text-brand-700" aria-hidden="true" />
                        <span>
                          {foundBooking.seriesCode
                            ? `مواعيد السلسلة الأسبوعية (${foundSeriesBookings.length} أسابيع)`
                            : `جميع الحجوزات المرتبطة بهذا الرقم (${foundSeriesBookings.length})`}
                        </span>
                      </span>
                      {foundBooking.seriesCode && <span dir="ltr">{foundBooking.seriesCode}</span>}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {foundSeriesBookings.map((sb) => (
                        <div
                          key={sb.id}
                          className="rounded-xl bg-white border border-line px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <span className="font-bold block">
                              {sb.pitch?.name ? `${sb.pitch.name} • ` : ''}
                              {formatDateAr(sb.date)} ({formatSlotRangeAr(sb.startTimeLabel, sb.endTimeLabel)})
                            </span>
                            <span className="text-[11px] text-ink-muted" dir="ltr">
                              {sb.bookingCode}
                            </span>
                          </div>
                          <Badge tone={statusTone(sb.status)}>
                            {translateBookingStatus(sb.status)}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="rounded-2xl border border-line bg-app/75 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-ink">
              <Phone className="w-4 h-4 text-brand-700 shrink-0" aria-hidden="true" />
              <span>هل تحتاج مساعدة في حجزك أو تأكيد الدفع؟ تواصل مع إدارة الملعب:</span>
            </div>
            <a
              href={CLUB_CONTACT.supportTel}
              dir="ltr"
              className="font-extrabold text-sm text-brand-800 hover:text-brand-600 hover:underline tracking-wide"
            >
              {CLUB_CONTACT.supportPhone}
            </a>
          </div>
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
            <div className="space-y-4">
              {activeSeriesGroups.length > 0 && (
                <div className="space-y-2.5">
                  {activeSeriesGroups.map((group) => (
                    <div
                      key={group.seriesCode}
                      className="rounded-2xl border border-brand-600/25 bg-brand-50/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5 text-xs">
                        <div className="flex flex-wrap items-center gap-2 font-extrabold text-brand-900">
                          <Repeat className="w-4 h-4 text-brand-700" aria-hidden="true" />
                          <span>سلسلة أسبوعية متكررة ({group.bookings.length} أسابيع قادمة)</span>
                          <Badge tone="brand" dir="ltr">
                            {group.seriesCode}
                          </Badge>
                        </div>
                        <p className="text-ink-muted">
                          {group.pitchName} • {group.timeRange}
                        </p>
                      </div>

                      {confirmSeriesCode === group.seriesCode ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={cancellingSeriesCode === group.seriesCode}
                            onClick={() => handleCancelSeries(group.seriesCode)}
                          >
                            {cancellingSeriesCode === group.seriesCode
                              ? 'جاري الإلغاء...'
                              : 'تأكيد إلغاء كل الأسابيع'}
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setConfirmSeriesCode(null)}
                          >
                            تراجع
                          </Button>
                        </div>
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setConfirmSeriesCode(group.seriesCode)}
                          className="shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
                          <span>إلغاء جميع الأسابيع القادمة</span>
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-3">
                {myBookings.map((b) => {
                  const canCancelBooking =
                    b.status === 'PENDING_PAYMENT' ||
                    (b.status === 'CONFIRMED' &&
                      b.isRecurring &&
                      new Date(b.startTime).getTime() > Date.now());

                  return (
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
                          {b.isRecurring && (
                            <Badge tone="brand">
                              أسبوع {b.seriesWeekIndex || 1} من {b.seriesTotalWeeks || 1}
                            </Badge>
                          )}
                          {b.isFullPrepayment && b.remainingOnSite === 0 && (
                            <Badge tone="success">مدفوع مقدماً</Badge>
                          )}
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
                          <strong
                            className={
                              b.isFullPrepayment && b.remainingOnSite === 0
                                ? 'text-turf-700'
                                : 'text-accent-600'
                            }
                          >
                            {b.isFullPrepayment && b.remainingOnSite === 0
                              ? '0 ج.م (مدفوع مقدماً)'
                              : formatMoney(b.remainingOnSite, b.currency)}
                          </strong>
                        </div>
                      </div>

                      {canCancelBooking && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={cancellingCode === b.bookingCode}
                          onClick={() => handleCancelOwn(b)}
                        >
                          <Trash2 className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
                          <span>
                            {cancellingCode === b.bookingCode
                              ? 'جاري الإلغاء...'
                              : b.isRecurring
                                ? 'إلغاء هذا الأسبوع'
                                : 'إلغاء القفل'}
                          </span>
                        </Button>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}
    </motion.div>
  );
}
