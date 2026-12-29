import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Award,
  CalendarDays,
  Car,
  Clock,
  Coffee,
  ExternalLink,
  Gamepad2,
  Gift,
  Lightbulb,
  Moon,
  ShieldCheck,
  Sun,
  Trophy,
  UtensilsCrossed,
  Zap,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '../components/ui/Badge.jsx';
import { Skeleton } from '../components/ui/Skeleton.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { usePlatformSettings } from '../hooks/usePlatformSettings.js';
import { api } from '../lib/api.js';
import { formatHourAr, formatMoney } from '../utils/bookingPricing.js';

function getPitchPhoto(pitch, index) {
  if (pitch?.type === '7v7' || pitch?.slug === 'pitch-2' || index === 1) {
    return '/images/pitch-7v7.jpg';
  }
  return '/images/pitch-5v5.jpg';
}

function formatOperatingHours(openHour, closeHour) {
  const openLbl = formatHourAr(`${String(openHour).padStart(2, '0')}:00`);
  const closeClock = ((closeHour % 24) + 24) % 24;
  const closeLbl = formatHourAr(`${String(closeClock).padStart(2, '0')}:00`);
  return `${openLbl} حتى ${closeLbl}`;
}

export function LandingPage() {
  const { isAuthenticated } = useAuth();
  const { settings } = usePlatformSettings();

  const [pitches, setPitches] = useState([]);
  const [isLoadingPitches, setIsLoadingPitches] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await api.get('/pitches');
        if (active) setPitches(res.data?.data?.pitches || []);
      } catch {
        // Non-blocking
      } finally {
        if (active) setIsLoadingPitches(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const bookingsNeeded =
    settings.pointsPerBooking > 0
      ? Math.ceil(settings.freeBookingThreshold / settings.pointsPerBooking)
      : 0;

  const amenities = [
    {
      title: 'مطعم فومو (FOMO)',
      subtitle: 'FOMO Fast Food',
      description:
        'استمتع بأشهى وجبات الفاست فود والفرايد تشيكن بعد الماتش، اضغط هنا لتصفح منيو مطعم فومو والطلب مباشرة.',
      image: '/images/fomo-restaurant.jpg',
      Icon: UtensilsCrossed,
      highlights: ['فرايد تشيكن', 'وجبات سريعة وطازجة', 'منيو أونلاين'],
      href: 'https://fomo-fast-food.vercel.app/',
      ctaLabel: 'افتح موقع مطعم فومو',
    },
    {
      title: 'تفويلة التوينز',
      subtitle: 'Tafwila Twins',
      description:
        'أحلى تفويلة وسندوتشات الحلو على أصولها بعد الماتش في جلسات مريحة ومطلة مباشرة على أرضية الملاعب.',
      image: '/images/tafweela-twins.jpg',
      imageContainerClass:
        'flex items-center justify-center bg-[radial-gradient(ellipse_at_center,#3B0E01_0%,#2C0A01_58%,#210700_100%)]',
      imageClass:
        'h-full w-auto max-w-full object-contain [mask-image:linear-gradient(to_right,transparent,black_2%,black_98%,transparent)] transition-transform duration-500 group-hover:scale-105',
      overlayClass: 'bg-gradient-to-t from-[#1A0500]/75 via-transparent to-transparent',
      Icon: UtensilsCrossed,
      highlights: ['سندوتشات وتفويلة', 'طلبات سريعة للمجموعات', 'جلسات عائلية وشبابية'],
    },
    {
      title: 'كافيه ولاونج متكامل',
      subtitle: 'Sports Café Lounge',
      description:
        'قهوة مختصة، عصائر فريش، ومشروبات باردة وساخنة مع شاشات عرض للمباريات العالمية وسط أجواء رياضية مميزة.',
      image: '/images/cafe-coming-soon.jpg',
      Icon: Coffee,
      highlights: ['مشروبات ساخنة وباردة', 'إطلالة مباشرة على الملاعب', 'بث مباشر للمباريات'],
    },
    {
      title: 'صالة بلايستيشن 5',
      subtitle: 'PlayStation Gaming Lounge',
      description:
        'كمل السهرة مع أصحابك في صالة PS5 مجهّزة بشاشات 4K كبيرة وأحدث ألعاب كرة القدم وجلسات مريحة ومكيّفة.',
      image: '/images/playstation-lounge.jpg',
      Icon: Gamepad2,
      highlights: ['أجهزة PlayStation 5', 'شاشات 4K عملاقة', 'بطولات وتجمعات الأصحاب'],
      ...(settings.playstationEnabled
        ? {
            to: '/playstation',
            ctaLabel: 'احجز جهاز البلايستيشن الآن',
          }
        : {}),
    },
    {
      title: 'بينج بونج وبلياردو',
      subtitle: 'Table Tennis & Billiards',
      description:
        'تحدّى أصحابك في مباريات البينج بونج والبلياردو داخل صالة الألعاب المجهزة في النادي قبل أو بعد الماتش.',
      image: '/images/pingpong-billiards.jpg',
      Icon: Trophy,
      highlights: ['تنس طاولة (بينج بونج)', 'ترابيزات بلياردو', 'تحديات الأصحاب'],
    },
  ];

  const extraPerks = [
    { Icon: Lightbulb, label: 'كشافات LED احترافية للمباريات الليلية' },
    { Icon: ShieldCheck, label: 'نجيل صناعي عالي الجودة وآمن' },
    { Icon: Car, label: 'مساحة انتظار سيارات مريحة' },
    { Icon: Clock, label: 'حجوزات ممتدة لما بعد منتصف الليل' },
  ];

  return (
    <div className="space-y-12">
      {/* 1. Flagship Stadium Hero (Full-viewport edge-to-edge on mobile, boxed card on md+) */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
        className="relative overflow-hidden min-h-[calc(100svh-4.25rem)] flex flex-col justify-between stadium-hero-bg text-white p-5 sm:p-8 shadow-2xl shadow-brand-950/20 md:min-h-0 md:block md:rounded-3xl md:p-10"
      >
        {/* Subtle Architectural Pitch Lines */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1000 420"
          fill="none"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.07]"
          preserveAspectRatio="xMidYMid slice"
        >
          <rect x="28" y="28" width="944" height="364" rx="18" stroke="white" strokeWidth="2" />
          <line x1="500" y1="28" x2="500" y2="392" stroke="white" strokeWidth="2" />
          <circle cx="500" cy="210" r="82" stroke="white" strokeWidth="2" />
          <rect x="28" y="122" width="110" height="176" stroke="white" strokeWidth="2" />
          <rect x="862" y="122" width="110" height="176" stroke="white" strokeWidth="2" />
        </svg>

        <div className="relative z-10 my-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2.5 rounded-xl bg-white/10 border border-white/20 border-r-[3px] border-r-amber-300 px-3.5 py-1.5 text-xs font-extrabold text-white backdrop-blur-xs shadow-xs">
              <svg
                aria-hidden="true"
                viewBox="0 0 20 16"
                fill="none"
                className="w-4 h-3.5 shrink-0 text-sky-300"
              >
                <path d="M7 1L2 15H5.5L10.5 1H7Z" fill="currentColor" />
                <path d="M14.5 1L9.5 15H13L18 1H14.5Z" fill="#FBBF24" />
              </svg>
              <span>ملعبان احترافيان • مطاعم • كافيه • بلايستيشن</span>
            </div>

            <div className="flex items-center gap-4">
              <div className="p-1.5 rounded-2xl bg-white/10 border border-white/20 shadow-lg shrink-0">
                <img
                  src="/twins-club-logo.jpg"
                  alt="شعار Twins Club"
                  className="h-16 w-16 sm:h-20 sm:w-20 rounded-xl object-cover"
                />
              </div>
              <div>
                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight">
                  Twins Club
                </h1>
                <p className="text-sm sm:text-base font-semibold text-blue-200 mt-1">
                  مجمعك الرياضي والترفيهي المتكامل
                </p>
              </div>
            </div>

            <p className="text-sm sm:text-base text-blue-100/95 leading-relaxed max-w-2xl">
              احجز ساعتك على <strong>ملعب 1 (خماسي)</strong> أو <strong>ملعب 2 (خماسي)</strong> في ثوانٍ بدون مكالمات،
              واستمتع بعد الماتش بالمطاعم والكافيه وصالة البلايستيشن - واجمع{' '}
              <strong className="text-amber-300">
                {settings.pointsPerBooking} نقطة
              </strong>{' '}
              مع كل حجز مؤكد لحسابك نحو <strong className="text-emerald-300">حجز مجاني بالكامل</strong>.
            </p>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
              <Link
                to="/book"
                className="inline-flex items-center justify-center gap-2 min-h-12 px-6 py-3 rounded-xl bg-white text-brand-900 font-extrabold text-sm sm:text-base shadow-lg hover:bg-blue-50 transition-all"
              >
                <CalendarDays className="w-5 h-5 text-brand-700" aria-hidden="true" />
                <span>احجز ملعبك الآن</span>
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              </Link>

              {settings.playstationEnabled && (
                <Link
                  to="/playstation"
                  className="inline-flex items-center justify-center gap-2 min-h-12 px-6 py-3 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white font-extrabold text-sm sm:text-base shadow-lg border border-indigo-300/40 transition-all"
                >
                  <Gamepad2 className="w-5 h-5 text-amber-300" aria-hidden="true" />
                  <span>احجز بلايستيشن</span>
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                </Link>
              )}

              <Link
                to={isAuthenticated ? '/lookup' : '/login'}
                className="inline-flex items-center justify-center gap-2 min-h-12 px-5 py-3 rounded-xl bg-white/12 hover:bg-white/20 border border-white/25 text-white font-bold text-sm transition-all"
              >
                <Trophy className="w-4 h-4 text-amber-300" aria-hidden="true" />
                <span>{isAuthenticated ? 'نقاطي وحجوزاتي' : 'سجّل واكسب النقاط'}</span>
              </Link>
            </div>
          </div>

          {/* Right Visual Collage */}
          <div className="lg:col-span-5 grid grid-cols-2 gap-3">
            <motion.div
              whileHover={{ y: -4 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              className="col-span-2 relative rounded-2xl overflow-hidden border border-white/20 shadow-xl aspect-[16/9]"
            >
              <img
                src="/images/pitch-5v5.jpg"
                alt="ملعب Twins Club المضيء"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-brand-950/80 via-transparent to-transparent" />
              <div className="absolute bottom-3 right-3 left-3 flex items-center justify-between text-xs">
                <span className="font-extrabold text-white">ملاعب نجيل صناعي بإضاءة LED</span>
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/90 text-white font-bold">
                  حجز فوري
                </span>
              </div>
            </motion.div>

            <motion.div
              whileHover={{ y: -3 }}
              className="relative rounded-2xl overflow-hidden border border-white/20 shadow-lg aspect-[16/10]"
            >
              <img
                src="/images/fomo-restaurant.jpg"
                alt="مطعم فومو Twins Club"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-brand-950/80 via-transparent to-transparent" />
              <span className="absolute bottom-2 right-2.5 text-[11px] font-bold text-white">
                مطعم
              </span>
            </motion.div>

            <motion.div
              whileHover={{ y: -3 }}
              className="relative rounded-2xl overflow-hidden border border-white/20 shadow-lg aspect-[16/10]"
            >
              <img
                src="/images/playstation-lounge.jpg"
                alt="صالة بلايستيشن 5 في Twins Club"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-brand-950/80 via-transparent to-transparent" />
              <span className="absolute bottom-2 right-2.5 text-[11px] font-bold text-white">
                صالة PS5
              </span>
            </motion.div>
          </div>
        </div>

        {/* Bottom Club Highlight Strip */}
        <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-3 mt-8 pt-6 border-t border-white/15">
          {extraPerks.map(({ Icon, label }) => (
            <div key={label} className="flex items-center gap-2 text-xs font-semibold text-blue-100">
              <Icon className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </div>
          ))}
        </div>
      </motion.section>

      <div className="space-y-12 px-3 sm:px-6 md:px-0">
        {/* 2. Our Two Pitches Showcase (Dynamic Pricing from API) */}
        <section className="space-y-5" aria-labelledby="pitches-showcase-heading">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <Badge tone="brand" className="mb-2">
                ملاعب Twins Club
              </Badge>
              <h2 id="pitches-showcase-heading" className="text-2xl font-extrabold text-brand-950">
                اختر الملعب المناسب لفريقك
              </h2>
              <p className="text-sm text-ink-muted mt-1">
                أرضيات نجيل صناعي ممتازة، إضاءة ليلية قوية، وأسعار واضحة للنهار والذروة.
              </p>
            </div>
            <Link
              to="/book"
              className="inline-flex items-center gap-1.5 text-sm font-extrabold text-brand-700 hover:text-brand-600"
            >
              <span>تصفح كل المواعيد المتاحة</span>
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>

          {isLoadingPitches ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Skeleton className="h-96 w-full rounded-3xl" />
              <Skeleton className="h-96 w-full rounded-3xl" />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {pitches.map((pitch, idx) => (
                <motion.article
                  key={pitch.id}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.35, delay: idx * 0.08 }}
                  whileHover={{ y: -4 }}
                  className="group bg-surface border border-line rounded-3xl overflow-hidden shadow-sm hover:shadow-xl hover:shadow-brand-950/10 transition-all flex flex-col"
                >
                  <div className="relative aspect-[16/10] overflow-hidden bg-brand-950">
                    <img
                      src={getPitchPhoto(pitch, idx)}
                      alt={`${pitch.name} - ${pitch.type}`}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-brand-950/85 via-brand-950/20 to-transparent" />
                    <div className="absolute top-4 right-4 flex items-center gap-2">
                      <span className="px-3 py-1 rounded-xl bg-brand-700/95 text-white text-xs font-extrabold shadow-md">
                        {pitch.type}
                      </span>
                      <span className="px-3 py-1 rounded-xl bg-white/90 text-brand-900 text-xs font-bold">
                        {pitch.surface || 'نجيل صناعي'}
                      </span>
                    </div>
                    <div className="absolute bottom-4 right-4 left-4 flex items-end justify-between gap-2 text-white">
                      <div>
                        <h3 className="text-xl font-extrabold">{pitch.name}</h3>
                        <p className="text-xs text-blue-100 mt-0.5 flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{formatOperatingHours(pitch.openHour, pitch.closeHour)}</span>
                        </p>
                      </div>
                      <span className="text-xs font-bold bg-white/15 border border-white/25 px-2.5 py-1 rounded-lg backdrop-blur-xs">
                        عربون{' '}
                        {pitch.depositType === 'FIXED'
                          ? formatMoney(pitch.depositValue, pitch.currency)
                          : `${pitch.depositValue}%`}
                      </span>
                    </div>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <p dir="auto" className="text-sm text-ink-muted leading-relaxed">
                        {pitch.description ||
                          'ملعب مجهّز بأحدث الإضاءة الليلية والنجيل الصناعي لمتعة لعب احترافية طوال اليوم.'}
                      </p>

                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <div className="rounded-2xl bg-emerald-50/75 border border-emerald-200/80 px-2.5 py-2.5 flex flex-wrap items-center justify-between gap-1">
                          <span className="inline-flex items-center gap-1 font-bold text-turf-700 whitespace-nowrap">
                            <Sun className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>نهاراً</span>
                          </span>
                          <strong className="text-sm font-extrabold text-ink whitespace-nowrap">
                            {formatMoney(pitch.dayPricePerHour, pitch.currency)}
                          </strong>
                        </div>

                        <div className="rounded-2xl bg-amber-50/85 border border-amber-200/80 px-2.5 py-2.5 flex flex-wrap items-center justify-between gap-1">
                          <span className="inline-flex items-center gap-1 font-bold text-amber-800 whitespace-nowrap">
                            <Moon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>ذروة</span>
                          </span>
                          <strong className="text-sm font-extrabold text-ink whitespace-nowrap">
                            {formatMoney(pitch.nightPricePerHour, pitch.currency)}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <Link
                      to={`/book?pitch=${pitch.id}`}
                      className="inline-flex items-center justify-center gap-2 min-h-12 w-full rounded-xl bg-brand-700 hover:bg-brand-600 text-white font-extrabold text-sm shadow-sm transition-colors"
                    >
                      <CalendarDays className="w-4 h-4" aria-hidden="true" />
                      <span>احجز {pitch.name} الآن</span>
                      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                    </Link>
                  </div>
                </motion.article>
              ))}
            </div>
          )}
        </section>

        {/* 3. On-Site Services & Amenities (Restaurants, Café, PlayStation) */}
        <section className="space-y-5" aria-labelledby="amenities-heading">
          <div>
            <Badge tone="warning" className="mb-2">
              خدمات ومرافق المكان
            </Badge>
            <h2 id="amenities-heading" className="text-2xl font-extrabold text-brand-950">
              أكتر من مجرد ملعب كرة
            </h2>
            <p className="text-sm text-ink-muted mt-1">
              كل اللي تحتاجه أنت وأصحابك قبل وبعد الماتش متوفر داخل النادي في مكان واحد.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {amenities.map(
              (
                {
                  title,
                  subtitle,
                  description,
                  image,
                  imageContainerClass,
                  imageClass,
                  overlayClass,
                  Icon,
                  highlights,
                  href,
                  to,
                  ctaLabel,
                },
                idx
              ) => {
                const isInteractive = Boolean(href || to);
                const cardContent = (
                  <>
                    <div
                      className={`relative aspect-[16/10] overflow-hidden ${imageContainerClass || 'bg-brand-950'}`}
                    >
                      <img
                        src={image}
                        alt={title}
                        className={
                          imageClass ||
                          'w-full h-full object-cover transition-transform duration-500 group-hover:scale-105'
                        }
                      />
                      <div
                        className={`absolute inset-0 ${overlayClass || 'bg-gradient-to-t from-brand-950/75 via-transparent to-transparent'}`}
                      />
                      <span className="absolute top-3.5 right-3.5 h-10 w-10 rounded-xl bg-white/95 text-brand-800 flex items-center justify-center shadow-md">
                        <Icon className="w-5 h-5" aria-hidden="true" />
                      </span>
                      {href && (
                        <span className="absolute top-3.5 left-3.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400 text-brand-950 text-[11px] font-extrabold shadow-md">
                          <span>زيارة الموقع</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </span>
                      )}
                      {to && !href && (
                        <span className="absolute top-3.5 left-3.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-500 text-white text-[11px] font-extrabold shadow-md">
                          <span>حجز أونلاين</span>
                          <ArrowLeft className="w-3 h-3" aria-hidden="true" />
                        </span>
                      )}
                      <span className="absolute bottom-3 right-3.5 text-[11px] font-bold text-blue-100">
                        {subtitle}
                      </span>
                    </div>

                    <div className="p-5 space-y-3 flex-1 flex flex-col justify-between">
                      <div className="space-y-2">
                        <h3 className="text-lg font-extrabold text-ink group-hover:text-brand-800 transition-colors">
                          {title}
                        </h3>
                        <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                          {description}
                        </p>
                      </div>

                      <div className="space-y-2.5 pt-2 border-t border-line">
                        <ul className="flex flex-wrap gap-1.5">
                          {highlights.map((h) => (
                            <li
                              key={h}
                              className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-app border border-line text-ink"
                            >
                              {h}
                            </li>
                          ))}
                        </ul>
                        {href && (
                          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-brand-700 group-hover:text-brand-900">
                            <span>{ctaLabel || 'زيارة الموقع'}</span>
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </div>
                        )}
                        {to && !href && (
                          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-700 group-hover:text-indigo-900">
                            <span>{ctaLabel || 'احجز الآن'}</span>
                            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                );

                return (
                  <motion.article
                    key={title}
                    initial={{ opacity: 0, y: 16 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{ duration: 0.35, delay: idx * 0.08 }}
                    whileHover={{ y: -4 }}
                    className={`group bg-surface border rounded-3xl overflow-hidden shadow-sm hover:shadow-xl hover:shadow-brand-950/10 transition-all flex flex-col ${isInteractive ? 'border-brand-600/30 hover:border-brand-700 cursor-pointer' : 'border-line'
                      }`}
                  >
                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex flex-col flex-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 rounded-3xl"
                      >
                        {cardContent}
                      </a>
                    ) : to ? (
                      <Link
                        to={to}
                        className="flex flex-col flex-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-700 rounded-3xl"
                      >
                        {cardContent}
                      </Link>
                    ) : (
                      cardContent
                    )}
                  </motion.article>
                );
              }
            )}
          </div>
        </section>

        {/* 4. Loyalty Points & Free Booking Program */}
        {settings.loyaltyEnabled && (
          <motion.section
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.4 }}
            aria-labelledby="loyalty-heading"
            className="relative overflow-hidden rounded-3xl border border-brand-700/25 bg-gradient-to-bl from-brand-950 via-brand-900 to-brand-800 text-white p-6 sm:p-9 shadow-xl"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-4">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/35 text-amber-200 text-xs font-extrabold">
                  <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>برنامج نقاط الولاء الحصري للأعضاء المسجّلين</span>
                </span>

                <h2 id="loyalty-heading" className="text-2xl sm:text-3xl font-extrabold leading-tight">
                  سجّل حسابك واكسب{' '}
                  <span className="text-amber-300">{settings.pointsPerBooking} نقطة</span> على كل
                  ساعة لعب - ووصل لحجز مجاني!
                </h2>

                <p className="text-sm text-blue-100/90 leading-relaxed">
                  كل ساعة لعب مؤكدة من خلال حسابك المسجّل في الموقع تضيف رصيدك تلقائياً (مثلاً ساعتان ={' '}
                  {settings.pointsPerBooking * 2} نقطة). عند وصولك إلى{' '}
                  <strong className="text-white">
                    {new Intl.NumberFormat('en-US').format(settings.freeBookingThreshold)} نقطة
                  </strong>{' '}
                  {bookingsNeeded > 0 ? `(حوالي ${bookingsNeeded} ساعة لعب)` : ''}، تحصل فوراً على قسيمة{' '}
                  <strong className="text-emerald-300">حجز ساعة مجانية 100%</strong>!
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  {[
                    {
                      Icon: Zap,
                      title: '1. سجّل حسابك مجاناً',
                      sub: 'برقم هاتفك في أقل من دقيقة',
                    },
                    {
                      Icon: Award,
                      title: `2. +${settings.pointsPerBooking} نقطة لكل ساعة`,
                      sub: 'تُضاف تلقائياً عن كل ساعة مؤكدة',
                    },
                    {
                      Icon: Gift,
                      title: '3. حجز مجاني بالكامل',
                      sub: `عند جمع ${new Intl.NumberFormat('en-US').format(settings.freeBookingThreshold)} نقطة`,
                    },
                  ].map(({ Icon, title, sub }) => (
                    <div
                      key={title}
                      className="rounded-2xl bg-white/10 border border-white/15 p-3.5 space-y-1 backdrop-blur-xs"
                    >
                      <Icon className="w-5 h-5 text-amber-300" aria-hidden="true" />
                      <p className="text-xs font-extrabold text-white">{title}</p>
                      <p className="text-[11px] text-blue-200">{sub}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="rounded-2xl bg-white text-ink p-5 sm:p-6 shadow-2xl space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-ink-muted">مثال لهدف المكافأة</span>
                    <Badge tone="success">حجز مجاني</Badge>
                  </div>

                  <div>
                    <div className="flex items-baseline justify-between mb-1.5">
                      <span className="text-2xl font-extrabold text-brand-900">
                        {new Intl.NumberFormat('en-US').format(settings.freeBookingThreshold)} نقطة
                      </span>
                      <span className="text-xs font-bold text-turf-700">
                        +{settings.pointsPerBooking} نقطة / ساعة
                      </span>
                    </div>
                    <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden p-0.5 border border-line">
                      <div className="h-full w-3/4 rounded-full bg-gradient-to-l from-brand-700 via-brand-600 to-turf-600" />
                    </div>
                  </div>

                  <p className="text-xs text-ink-muted leading-relaxed">
                    النقاط تُحسب فقط للحجوزات المؤكدة عبر حساب مسجّل على الموقع، وتقدر تتابع رصيدك وقسائمك المجانية من صفحة <strong>حجزي ونقاطي</strong>.
                  </p>

                  <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                    <Link
                      to={isAuthenticated ? '/book' : '/login'}
                      className="flex-1 inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 rounded-xl bg-brand-700 hover:bg-brand-600 text-white text-sm font-extrabold transition-colors"
                    >
                      <span>{isAuthenticated ? 'احجز واجمع نقاطك' : 'سجّل حسابك الآن'}</span>
                      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                    </Link>
                    <Link
                      to="/book"
                      className="inline-flex items-center justify-center min-h-11 px-4 py-2.5 rounded-xl border border-line bg-app hover:bg-slate-100 text-ink text-xs font-bold transition-colors"
                    >
                      احجز بدون حساب
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </motion.section>
        )}
      </div>
    </div>
  );
}
