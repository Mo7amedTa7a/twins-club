import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Award,
  Calendar,
  Check,
  Clock,
  Copy,
  Edit3,
  Gift,
  History,
  Mail,
  Phone,
  Plus,
  Repeat,
  Save,
  Search,
  ShieldCheck,
  Ticket,
  Trash2,
  Trophy,
  User as UserIcon,
  X,
} from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Skeleton } from '../components/ui/Skeleton.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { usePlatformSettings } from '../hooks/usePlatformSettings.js';
import { api } from '../lib/api.js';

const PSLookupSection = lazy(() =>
  import('../modules/playstation/components/PSLookupSection.jsx').then((m) => ({
    default: m.PSLookupSection,
  }))
);
import {
  formatDateAr,
  formatMoney,
  formatSlotRangeAr,
  translateBookingSource,
  translateBookingStatus,
  translatePaymentMethod,
} from '../utils/bookingPricing.js';

const ROLE_LABELS = {
  super_admin: 'سوبر أدمن',
  admin: 'أدمن النادي',
  staff: 'موظف النادي',
  customer: 'لاعب مسجّل',
};

const FILTER_TABS = [
  { id: 'all', label: 'كل الحجوزات' },
  { id: 'confirmed', label: 'المؤكدة' },
  { id: 'pending', label: 'بانتظار الدفع' },
  { id: 'completed', label: 'المكتملة' },
  { id: 'cancelled', label: 'الملغاة / المنتهية' },
];

const CLAIM_CODE_REGEX = /^(TC|SER)-\d{8}-[A-Z0-9]{6}$/i;

function statusTone(status) {
  if (status === 'CONFIRMED' || status === 'COMPLETED') return 'success';
  if (status === 'PENDING_PAYMENT' || status === 'PENDING_ADMIN_REVIEW' || status === 'DRAFT_LOCKED') {
    return 'warning';
  }
  if (status === 'CANCELLED' || status === 'NO_SHOW' || status === 'REJECTED') return 'danger';
  return 'neutral';
}

function translatePointsType(type) {
  switch (type) {
    case 'BOOKING_EARNED':
      return 'مكافأة حجز مؤكد';
    case 'BOOKING_CLAWBACK':
      return 'استرداد نقاط حجز ملغي';
    case 'REWARD_UNLOCKED':
      return 'فتح قسيمة حجز مجاني';
    case 'ADMIN_ADJUSTMENT':
      return 'تعديل إداري للنقاط';
    default:
      return type;
  }
}

export function ProfilePage({ onNotify }) {
  const { user, isAuthenticated, isInitializing, updateUser, refreshUser } = useAuth();
  const { settings: platformSettings } = usePlatformSettings();

  const [bookings, setBookings] = useState([]);
  const [loyalty, setLoyalty] = useState(null);
  const [isLoadingData, setIsLoadingData] = useState(true);

  const [copiedKey, setCopiedKey] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchCode, setSearchCode] = useState('');

  // Edit profile state
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Claim previous booking by code state
  const [showClaimForm, setShowClaimForm] = useState(false);
  const [claimCode, setClaimCode] = useState('');
  const [isClaiming, setIsClaiming] = useState(false);

  // Cancel states
  const [cancellingCode, setCancellingCode] = useState(null);
  const [confirmSeriesCode, setConfirmSeriesCode] = useState(null);
  const [cancellingSeriesCode, setCancellingSeriesCode] = useState(null);

  const loadProfileData = useCallback(async () => {
    if (!isAuthenticated) return;
    setIsLoadingData(true);
    try {
      const [bookingsRes, loyaltyRes] = await Promise.all([
        api.get('/bookings/my'),
        api.get('/settings/loyalty/me'),
        refreshUser(),
      ]);
      setBookings(bookingsRes.data?.data?.bookings || []);
      setLoyalty(loyaltyRes.data?.data?.loyalty || null);
    } catch {
      onNotify?.({ type: 'error', message: 'تعذر تحميل بيانات الملف الشخصي.' });
    } finally {
      setIsLoadingData(false);
    }
  }, [isAuthenticated, refreshUser, onNotify]);

  useEffect(() => {
    if (isAuthenticated) {
      loadProfileData();
    }
  }, [isAuthenticated, loadProfileData]);

  useEffect(() => {
    if (user) {
      setEditName(user.name || '');
      setEditEmail(user.email || '');
    }
  }, [user]);

  const handleCopy = async (text, key) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 2000);
    } catch {
      // Clipboard may be unavailable
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const cleanName = editName.trim();
    const cleanEmail = editEmail.trim();

    if (cleanName.length < 2 || cleanName.length > 60) {
      onNotify?.({ type: 'error', message: 'الاسم يجب أن يكون بين حرفين و60 حرفاً.' });
      return;
    }

    setIsSavingProfile(true);
    try {
      const payload = { name: cleanName };
      if (cleanEmail) payload.email = cleanEmail;
      const res = await api.patch('/auth/me', payload);
      const updated = res.data?.data?.user;
      if (updated) updateUser(updated);
      setIsEditing(false);
      onNotify?.({ type: 'success', message: 'تم تحديث بيانات حسابك بنجاح.' });
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تحديث البيانات.',
      });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleClaimBooking = async (e) => {
    e.preventDefault();
    const clean = claimCode.trim().toUpperCase();
    if (!CLAIM_CODE_REGEX.test(clean)) {
      onNotify?.({
        type: 'error',
        message: 'يرجى إدخال كود حجز صحيح (مثال: TC-... أو SER-...).',
      });
      return;
    }

    setIsClaiming(true);
    try {
      const res = await api.post('/bookings/claim', { bookingCode: clean });
      const linked = res.data?.data?.linkedCount || 0;
      setClaimCode('');
      setShowClaimForm(false);
      await loadProfileData();
      onNotify?.({
        type: 'success',
        message:
          linked > 0
            ? `تم ربط وحفظ الحجز (${clean}) في ملفك الشخصي بنجاح.`
            : 'هذا الحجز محفوظ بالفعل داخل ملفك الشخصي.',
      });
    } catch (err) {
      onNotify?.({
        type: 'error',
        message:
          err.response?.data?.message ||
          'تعذر العثور على حجز بهذا الكود ومطابق لرقم هاتف حسابك.',
      });
    } finally {
      setIsClaiming(false);
    }
  };

  const handleCancelBooking = async (booking) => {
    const code = booking.bookingCode;
    const wasConfirmed = booking.status === 'CONFIRMED';
    setCancellingCode(code);
    try {
      await api.post(`/bookings/${code}/cancel`);
      await loadProfileData();
      onNotify?.({
        type: 'success',
        message: wasConfirmed
          ? 'تم إلغاء هذا الأسبوع وتحرير الساعات. يرجى مراجعة إدارة النادي لاسترداد المبلغ المدفوع.'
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
      const cancelledCount = res.data?.data?.cancelledCount || 0;
      const confirmedCancelled = res.data?.data?.confirmedCancelledCount || 0;
      setConfirmSeriesCode(null);
      await loadProfileData();
      onNotify?.({
        type: 'success',
        message:
          confirmedCancelled > 0
            ? `تم إلغاء ${cancelledCount} أسابيع قادمة. يرجى مراجعة إدارة النادي لاسترداد المبلغ المدفوع.`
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

  const activeSeriesGroups = useMemo(() => {
    const nowMs = Date.now();
    const map = new Map();
    for (const b of bookings) {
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
  }, [bookings]);

  const filteredBookings = useMemo(() => {
    const q = searchCode.trim().toUpperCase();
    return bookings.filter((b) => {
      if (statusFilter === 'confirmed' && b.status !== 'CONFIRMED') return false;
      if (statusFilter === 'pending' && b.status !== 'PENDING_PAYMENT') return false;
      if (statusFilter === 'completed' && b.status !== 'COMPLETED') return false;
      if (
        statusFilter === 'cancelled' &&
        !['CANCELLED', 'NO_SHOW', 'EXPIRED'].includes(b.status)
      ) {
        return false;
      }

      if (q) {
        const hay = `${b.bookingCode || ''} ${b.seriesCode || ''} ${b.pitch?.name || ''}`.toUpperCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bookings, statusFilter, searchCode]);

  if (isInitializing) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-36 w-full rounded-3xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }

  const memberCode = user.memberCode || '-';
  const pointsBalance = loyalty?.pointsBalance ?? user.pointsBalance ?? 0;
  const lifetimePoints = loyalty?.lifetimePointsEarned ?? user.lifetimePointsEarned ?? 0;
  const threshold = loyalty?.freeBookingThreshold ?? 5000;
  const progressPct = loyalty?.progressPercent ?? Math.min(100, Math.round((pointsBalance / threshold) * 100));
  const rewards = loyalty?.rewards || [];
  const availableRewardsCount = rewards.filter((r) => r.status === 'PENDING_CLAIM').length;
  const recentHistory = loyalty?.recentHistory || [];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-6"
    >
      {/* Profile Hero Banner with Permanent Member Tracking Code */}
      <section className="stadium-hero-bg text-white rounded-3xl p-5 sm:p-7 shadow-xl shadow-brand-950/15">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4">
            <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0 shadow-md">
              <UserIcon className="w-7 h-7 sm:w-8 sm:h-8 text-white" aria-hidden="true" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold truncate">{user.name}</h1>
                <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-blue-100">
                  {ROLE_LABELS[user.role] || user.role}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-blue-100/90">
                <span className="inline-flex items-center gap-1" dir="ltr">
                  <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                  {user.phone}
                </span>
                {user.email && (
                  <span className="inline-flex items-center gap-1" dir="ltr">
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    {user.email}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Permanent Player Tracking Code Card */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="rounded-2xl bg-white/10 border border-white/20 backdrop-blur-xs px-4 py-3 flex items-center justify-between gap-4">
              <div>
                <span className="block text-[11px] font-semibold text-blue-200">
                  كود اللاعب الشخصي للمتابعة
                </span>
                <span
                  className="block text-lg sm:text-xl font-extrabold tracking-wider text-amber-300 mt-0.5"
                  dir="ltr"
                >
                  {memberCode}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(memberCode, 'member')}
                className="inline-flex items-center gap-1.5 min-h-9 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
              >
                {copiedKey === 'member' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                    <span>تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>نسخ</span>
                  </>
                )}
              </button>
            </div>

            <Link
              to="/book"
              className="inline-flex items-center justify-center gap-2 min-h-11 px-5 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-brand-950 text-sm font-extrabold shadow-md transition-colors whitespace-nowrap"
            >
              <Calendar className="w-4 h-4" aria-hidden="true" />
              <span>احجز ملعبك الآن</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-surface border border-line rounded-2xl p-4 shadow-2xs space-y-1">
          <span className="text-xs font-bold text-ink-muted flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-accent-600" aria-hidden="true" />
            <span>رصيد النقاط الحالي</span>
          </span>
          <div className="text-xl sm:text-2xl font-extrabold text-brand-900">
            {new Intl.NumberFormat('en-US').format(pointsBalance)}{' '}
            <span className="text-xs font-bold text-ink-muted">نقطة</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden mt-2">
            <div
              className="h-full rounded-full bg-gradient-to-l from-brand-700 to-turf-600 transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="bg-surface border border-line rounded-2xl p-4 shadow-2xs space-y-1">
          <span className="text-xs font-bold text-ink-muted flex items-center gap-1.5">
            <Award className="w-4 h-4 text-brand-700" aria-hidden="true" />
            <span>إجمالي النقاط المكتسبة</span>
          </span>
          <div className="text-xl sm:text-2xl font-extrabold text-ink">
            {new Intl.NumberFormat('en-US').format(lifetimePoints)}
          </div>
          <span className="text-[11px] text-ink-muted block">
            الهدف للحجز المجاني: {new Intl.NumberFormat('en-US').format(threshold)}
          </span>
        </div>

        <div className="bg-surface border border-line rounded-2xl p-4 shadow-2xs space-y-1">
          <span className="text-xs font-bold text-ink-muted flex items-center gap-1.5">
            <Ticket className="w-4 h-4 text-turf-700" aria-hidden="true" />
            <span>الحجوزات المحفوظة</span>
          </span>
          <div className="text-xl sm:text-2xl font-extrabold text-ink">{bookings.length}</div>
          <span className="text-[11px] text-ink-muted block">كل حجز محفوظ بكود المتابعة</span>
        </div>

        <div className="bg-surface border border-line rounded-2xl p-4 shadow-2xs space-y-1">
          <span className="text-xs font-bold text-ink-muted flex items-center gap-1.5">
            <Gift className="w-4 h-4 text-turf-700" aria-hidden="true" />
            <span>قسائم الحجز المجاني</span>
          </span>
          <div className="text-xl sm:text-2xl font-extrabold text-turf-700">
            {availableRewardsCount} <span className="text-xs font-bold text-ink-muted">متاحة</span>
          </div>
          <span className="text-[11px] text-ink-muted block">
            إجمالي المكتسبة: {user.freeBookingsEarned || 0}
          </span>
        </div>
      </div>

      {/* Main Content Split: Account Info + Loyalty History (4 cols) & Saved Bookings with Codes (8 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Right Column: User Info & Points Wallet */}
        <div className="lg:col-span-4 space-y-5">
          {/* Account Information Card */}
          <section className="bg-surface border border-line rounded-2xl p-5 space-y-4 shadow-2xs">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-line">
              <h2 className="text-sm sm:text-base font-extrabold text-ink flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-brand-700" aria-hidden="true" />
                <span>معلوماتي الشخصية</span>
              </h2>
              {!isEditing && (
                <Button variant="secondary" size="sm" onClick={() => setIsEditing(true)}>
                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>تعديل</span>
                </Button>
              )}
            </div>

            {isEditing ? (
              <form onSubmit={handleSaveProfile} className="space-y-3">
                <div>
                  <label htmlFor="prof-name" className="block text-xs font-bold text-ink mb-1">
                    الاسم الكامل
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full min-h-11 px-3 rounded-xl border border-line bg-surface text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="prof-email" className="block text-xs font-bold text-ink mb-1">
                    البريد الإلكتروني (اختياري)
                  </label>
                  <input
                    id="prof-email"
                    type="email"
                    dir="ltr"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full min-h-11 px-3 text-right rounded-xl border border-line bg-surface text-sm"
                  />
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <Button type="submit" size="sm" disabled={isSavingProfile} className="flex-1">
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isSavingProfile ? 'جاري الحفظ...' : 'حفظ'}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setIsEditing(false);
                      setEditName(user.name || '');
                      setEditEmail(user.email || '');
                    }}
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>إلغاء</span>
                  </Button>
                </div>
              </form>
            ) : (
              <div className="space-y-2.5 text-xs sm:text-sm">
                <div className="flex items-center justify-between py-1.5 border-b border-line/60">
                  <span className="text-ink-muted">الاسم</span>
                  <strong className="text-ink">{user.name}</strong>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-line/60">
                  <span className="text-ink-muted">رقم الهاتف</span>
                  <strong className="text-ink" dir="ltr">
                    {user.phone}
                  </strong>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-line/60">
                  <span className="text-ink-muted">البريد الإلكتروني</span>
                  <strong className="text-ink" dir="ltr">
                    {user.email || 'غير مسجّل'}
                  </strong>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-line/60">
                  <span className="text-ink-muted">كود المتابعة الشخصي</span>
                  <strong className="text-brand-800 font-extrabold" dir="ltr">
                    {memberCode}
                  </strong>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span className="text-ink-muted">تاريخ الانضمام</span>
                  <strong className="text-ink">
                    {user.createdAt ? formatDateAr(String(user.createdAt).slice(0, 10)) : '-'}
                  </strong>
                </div>
              </div>
            )}
          </section>

          {/* Free Booking Vouchers */}
          <section className="bg-surface border border-line rounded-2xl p-5 space-y-3 shadow-2xs">
            <h2 className="text-sm sm:text-base font-extrabold text-ink flex items-center gap-2">
              <Gift className="w-4 h-4 text-accent-600" aria-hidden="true" />
              <span>قسائم الحجز المجاني</span>
            </h2>
            {rewards.length === 0 ? (
              <p className="text-xs text-ink-muted leading-relaxed">
                عند وصول رصيدك إلى {new Intl.NumberFormat('en-US').format(threshold)} نقطة، ستظهر قسيمة ساعة مجانية 100% هنا تلقائياً.
              </p>
            ) : (
              <div className="space-y-2">
                {rewards.map((r) => (
                  <div
                    key={r.id}
                    className={`rounded-xl border p-3 flex items-center justify-between gap-2 text-xs ${r.status === 'PENDING_CLAIM'
                        ? 'bg-emerald-50/70 border-emerald-200'
                        : 'bg-app border-line text-ink-muted'
                      }`}
                  >
                    <div>
                      <span className="font-extrabold text-sm block text-brand-900" dir="ltr">
                        {r.rewardCode}
                      </span>
                      <span className="text-[11px]">
                        {r.status === 'PENDING_CLAIM' ? 'جاهزة للاستخدام الآن' : 'تم الاستخدام'}
                      </span>
                    </div>
                    {r.status === 'PENDING_CLAIM' ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopy(r.rewardCode, `rew-${r.id}`)}
                          className="p-2 rounded-lg border border-emerald-300 bg-white text-turf-700 hover:bg-emerald-50 cursor-pointer"
                          aria-label="نسخ كود القسيمة"
                        >
                          {copiedKey === `rew-${r.id}` ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <Link
                          to="/book"
                          className="px-2.5 py-1.5 rounded-lg bg-turf-700 text-white font-bold hover:bg-turf-600 transition-colors"
                        >
                          استخدمها
                        </Link>
                      </div>
                    ) : (
                      <Badge tone="neutral">مُستخدمة</Badge>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Points History Ledger */}
          <section className="bg-surface border border-line rounded-2xl p-5 space-y-3 shadow-2xs">
            <h2 className="text-sm sm:text-base font-extrabold text-ink flex items-center gap-2">
              <History className="w-4 h-4 text-brand-700" aria-hidden="true" />
              <span>سجل حركات النقاط</span>
            </h2>
            {isLoadingData ? (
              <Skeleton className="h-24 w-full rounded-xl" />
            ) : recentHistory.length === 0 ? (
              <p className="text-xs text-ink-muted">
                لا توجد حركات نقاط بعد. كل ساعة لعب مؤكدة تمنحك +{loyalty?.pointsPerBooking ?? 50} نقطة.
              </p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pe-1">
                {recentHistory.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-line bg-app/70 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-ink block truncate">
                        {translatePointsType(item.type)}
                      </span>
                      <span className="text-[11px] text-ink-muted block truncate" dir="ltr">
                        {item.booking?.bookingCode || item.notes || ''}
                      </span>
                    </div>
                    <span
                      className={`font-extrabold shrink-0 ${item.pointsDelta >= 0 ? 'text-turf-700' : 'text-red-600'
                        }`}
                      dir="ltr"
                    >
                      {item.pointsDelta > 0 ? `+${item.pointsDelta}` : item.pointsDelta}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Left Column: Saved Bookings & Codes */}
        <section className="lg:col-span-8 bg-surface border border-line rounded-2xl p-5 space-y-4 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-line">
            <div>
              <h2 className="text-base font-extrabold text-ink flex items-center gap-2">
                <Ticket className="w-5 h-5 text-brand-700" aria-hidden="true" />
                <span>حجوزاتي المحفوظة بأكواد المتابعة</span>
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                يُحفظ هنا كل حجز تقوم به مع كوده الرسمي لمتابعته أو نسخه بسهولة في أي وقت.
              </p>
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowClaimForm((v) => !v)}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>حفظ حجز سابق بكوده</span>
            </Button>
          </div>

          {showClaimForm && (
            <form
              onSubmit={handleClaimBooking}
              className="rounded-2xl border border-brand-600/25 bg-brand-50/60 p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
            >
              <input
                type="text"
                dir="ltr"
                value={claimCode}
                onChange={(e) => setClaimCode(e.target.value)}
                placeholder="أدخل كود الحجز TC-... أو السلسلة SER-..."
                className="flex-1 min-h-10 px-3 text-right uppercase rounded-xl border border-line bg-white text-xs sm:text-sm"
              />
              <Button type="submit" size="sm" disabled={isClaiming} className="shrink-0">
                {isClaiming ? 'جاري الربط...' : 'إضافة إلى ملفي'}
              </Button>
            </form>
          )}

          {/* Filter & Search Bar */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {FILTER_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`min-h-9 px-3 py-1 rounded-xl text-xs font-extrabold border transition-colors cursor-pointer ${statusFilter === tab.id
                      ? 'bg-brand-700 border-brand-800 text-white'
                      : 'bg-app border-line text-ink-muted hover:text-ink'
                    }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search
                className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="profile-bookings-search"
                name="searchCode"
                type="text"
                value={searchCode}
                onChange={(e) => setSearchCode(e.target.value)}
                placeholder="ابحث بكود الحجز (TC-...) أو السلسلة (SER-...) أو اسم الملعب..."
                className="w-full min-h-10 pr-9 pl-3 rounded-xl border border-line bg-app/60 text-xs sm:text-sm"
              />
            </div>
          </div>

          {activeSeriesGroups.length > 0 && (
            <div className="space-y-2">
              {activeSeriesGroups.map((group) => (
                <div
                  key={group.seriesCode}
                  className="rounded-2xl border border-brand-600/25 bg-brand-50/55 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="text-xs space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 font-extrabold text-brand-900">
                      <Repeat className="w-4 h-4 text-brand-700" aria-hidden="true" />
                      <span>سلسلة متكررة نشطة ({group.bookings.length} أسابيع قادمة)</span>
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
                        {cancellingSeriesCode === group.seriesCode ? 'جاري الإلغاء...' : 'تأكيد إلغاء الكل'}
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
                      <span>إلغاء كل الأسابيع القادمة</span>
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}

          {isLoadingData ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full rounded-2xl" />
              <Skeleton className="h-24 w-full rounded-2xl" />
            </div>
          ) : filteredBookings.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line bg-app p-8 text-center space-y-2">
              <Ticket className="w-8 h-8 text-ink-muted mx-auto" aria-hidden="true" />
              <p className="text-sm font-bold text-ink">لا توجد حجوزات في هذا التصنيف حالياً</p>
              <Link to="/book" className="text-xs font-extrabold text-brand-700 hover:underline inline-block">
                احجز ملعبك الآن واحصل على نقاطك ←
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredBookings.map((b) => {
                const isPaidUpfront = b.isFullPrepayment && b.remainingOnSite === 0;
                const canCancel =
                  b.status === 'PENDING_PAYMENT' ||
                  (b.status === 'CONFIRMED' &&
                    b.isRecurring &&
                    new Date(b.startTime).getTime() > Date.now());

                return (
                  <div
                    key={b.id}
                    className="rounded-2xl border border-line bg-app/65 p-4 space-y-3 transition-colors hover:border-brand-600/35"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopy(b.bookingCode, `bk-${b.id}`)}
                          title="نسخ كود الحجز"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-brand-900 text-white text-xs sm:text-sm font-extrabold cursor-pointer hover:bg-brand-700 transition-colors"
                          dir="ltr"
                        >
                          <span>{b.bookingCode}</span>
                          {copiedKey === `bk-${b.id}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
                          )}
                        </button>

                        <Badge tone={statusTone(b.status)}>{translateBookingStatus(b.status)}</Badge>
                        {b.isRecurring && (
                          <Badge tone="brand">
                            أسبوع {b.seriesWeekIndex || 1}/{b.seriesTotalWeeks || 1}
                          </Badge>
                        )}
                        {b.loyaltyPointsAwarded && b.loyaltyPointsAmount > 0 && (
                          <Badge tone="brand">
                            <Award className="w-3 h-3" aria-hidden="true" /> +{b.loyaltyPointsAmount} نقطة
                          </Badge>
                        )}
                      </div>

                      <span className="text-[11px] font-semibold text-ink-muted">
                        {translateBookingSource(b.source)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      <div className="rounded-xl bg-white border border-line px-3 py-2">
                        <span className="text-ink-muted block">الملعب والتاريخ</span>
                        <strong className="text-ink block mt-0.5">
                          {b.pitch?.name} • {formatDateAr(b.date)}
                        </strong>
                      </div>
                      <div className="rounded-xl bg-white border border-line px-3 py-2">
                        <span className="text-ink-muted block">الميعاد</span>
                        <strong className="text-ink inline-flex items-center gap-1 mt-0.5">
                          <Clock className="w-3 h-3 text-brand-700" aria-hidden="true" />
                          {formatSlotRangeAr(b.startTimeLabel, b.endTimeLabel)} ({b.durationHours} س)
                        </strong>
                      </div>
                      <div className="rounded-xl bg-white border border-line px-3 py-2">
                        <span className="text-ink-muted block">التفاصيل المالية</span>
                        <strong className="text-ink block mt-0.5">
                          {formatMoney(b.totalAmount, b.currency)} •{' '}
                          <span className={isPaidUpfront ? 'text-turf-700' : 'text-accent-600'}>
                            {isPaidUpfront
                              ? 'مدفوع مقدماً'
                              : `متبقي ${formatMoney(b.remainingOnSite, b.currency)}`}
                          </span>
                        </strong>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                      <div className="flex flex-wrap items-center gap-3">
                        {b.paymentMethod && (
                          <span>طريقة الدفع: {translatePaymentMethod(b.paymentMethod)}</span>
                        )}
                        {b.seriesCode && (
                          <span dir="ltr">سلسلة: {b.seriesCode}</span>
                        )}
                        {b.paymentIntentId && (
                          <span dir="ltr">مرجع: {b.paymentIntentId}</span>
                        )}
                      </div>

                      {canCancel && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={cancellingCode === b.bookingCode}
                          onClick={() => handleCancelBooking(b)}
                        >
                          <Trash2 className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
                          <span>
                            {cancellingCode === b.bookingCode
                              ? 'جاري الإلغاء...'
                              : b.isRecurring
                                ? 'إلغاء هذا الأسبوع'
                                : 'إلغاء الحجز المعلّق'}
                          </span>
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {platformSettings.playstationEnabled && (
        <Suspense fallback={null}>
          <PSLookupSection onNotify={onNotify} />
        </Suspense>
      )}
    </motion.div>
  );
}
