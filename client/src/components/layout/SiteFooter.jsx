import {
  ArrowUpLeft,
  CalendarDays,
  Code2,
  Coffee,
  Gamepad2,
  Headset,
  Phone,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { CLUB_CONTACT } from '../../config/clubContact.js';

export function SiteFooter({ user, isAdmin }) {
  const currentYear = new Date().getFullYear();

  const quickLinks = [
    { to: '/', label: 'الرئيسية' },
    { to: '/book', label: 'احجز ملعبك الآن' },
    { to: '/lookup', label: 'الاستعلام بالكود والنقاط' },
    user
      ? { to: '/profile', label: 'ملفي الشخصي وأكوادي' }
      : { to: '/login', label: 'تسجيل الدخول / حساب جديد' },
    ...(isAdmin ? [{ to: '/admin', label: 'لوحة إدارة النادي' }] : []),
  ];

  return (
    <footer className="relative mt-14 bg-brand-950 text-blue-100 overflow-hidden">
      {/* Subtle top stadium hairline & ambient floodlight */}
      <div
        aria-hidden="true"
        className="h-px w-full bg-gradient-to-r from-transparent via-brand-500/70 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 start-1/4 h-56 w-96 rounded-full bg-brand-600/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 end-1/4 h-56 w-80 rounded-full bg-turf-600/15 blur-3xl"
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-7">
        {/* Top 3-Column Editorial Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-10 pb-8">
          {/* Column 1: Brand Crest & Club Identity */}
          <div className="lg:col-span-5 space-y-4">
            <Link to="/" className="inline-flex items-center gap-3.5 group">
              <div className="h-12 w-12 rounded-2xl p-1 bg-white/10 ring-1 ring-white/20 shadow-lg shadow-black/25 shrink-0 transition-transform duration-300 group-hover:scale-105">
                <img
                  src="/twins-club-logo.jpg"
                  alt="شعار Twins Club"
                  className="h-full w-full rounded-xl object-cover"
                />
              </div>
              <div className="leading-tight">
                <span className="block text-lg font-extrabold tracking-tight text-white">
                  Twins Club
                </span>
                <span className="block text-xs font-semibold text-sky-300 mt-0.5">
                  مجمعك الرياضي والترفيهي المتكامل
                </span>
              </div>
            </Link>

            <p className="text-xs sm:text-sm text-blue-100/80 leading-relaxed max-w-md">
              احجز ساعتك على ملاعب النجيل الصناعي المضيئة في ثوانٍ بدون مكالمات، واجمع نقاط
              الولاء مع كل حجز مؤكد لحسابك نحو حجوزات مجانية.
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] font-bold text-blue-100">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                <span>ملعبان بإضاءة LED</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] font-bold text-blue-100">
                <Coffee className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                <span>مطاعم وكافيه</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] font-bold text-blue-100">
                <Gamepad2 className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                <span>صالة بلايستيشن</span>
              </span>
            </div>
          </div>

          {/* Column 2: Quick Links */}
          <div className="lg:col-span-3 lg:justify-self-center space-y-3.5">
            <h2 className="text-xs font-extrabold text-sky-300 tracking-wide">
              روابط سريعة
            </h2>
            <ul className="space-y-2">
              {quickLinks.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="group inline-flex items-center gap-2 py-1 text-xs sm:text-sm font-semibold text-blue-100/85 hover:text-white transition-colors"
                  >
                    <ArrowUpLeft
                      className="w-3.5 h-3.5 text-brand-500 transition-transform duration-200 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-sky-300"
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: Direct Club Support Card */}
          <div className="md:col-span-2 lg:col-span-4">
            <div className="rounded-2xl bg-white/[0.05] border border-white/12 p-4 sm:p-5 space-y-4 backdrop-blur-xs">
              <div className="flex items-start gap-3">
                <span className="h-10 w-10 rounded-xl bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 flex items-center justify-center shrink-0">
                  <Headset className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="space-y-0.5">
                  <h2 className="text-sm font-extrabold text-white">
                    دعم النادي وإدارة الملعب
                  </h2>
                  <p className="text-xs text-blue-100/75 leading-relaxed">
                    للاستفسار عن المواعيد أو تأكيد الحجوزات تواصل مباشرة مع صاحب الملعب.
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-stretch gap-2.5">
                <a
                  href={CLUB_CONTACT.supportTel}
                  className="flex-1 inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-brand-950 font-extrabold text-sm shadow-md shadow-emerald-950/30 transition-colors"
                >
                  <Phone className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span dir="ltr" className="tracking-wider">
                    {CLUB_CONTACT.supportPhone}
                  </span>
                </a>
                <Link
                  to="/book"
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-xs transition-colors whitespace-nowrap"
                >
                  <CalendarDays className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
                  <span>احجز الآن</span>
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Legal & Developer Signature Bar */}
        <div className="pt-5 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-right">
          <p className="text-xs text-blue-200/70 font-medium">
            © {currentYear} <span className="font-bold text-white">Twins Club</span> - جميع الحقوق محفوظة.
          </p>

          <div className="group w-full sm:w-auto p-[1px] rounded-2xl bg-gradient-to-l from-sky-400/50 via-amber-300/40 to-brand-500/35 hover:from-sky-300/80 hover:via-amber-300/70 hover:to-brand-400/60 shadow-lg shadow-black/30 transition-all duration-300">
            <div className="relative rounded-[15px] bg-gradient-to-l from-[#07213F]/95 via-[#061C36]/95 to-[#04152B]/98 px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-3 sm:gap-4 overflow-hidden">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-8 -start-8 h-20 w-20 rounded-full bg-sky-400/15 blur-xl transition-opacity duration-300 group-hover:opacity-100 opacity-70"
              />

              <div className="relative flex items-center gap-2.5 sm:gap-3 min-w-0">
                <span className="h-9 w-9 rounded-xl bg-gradient-to-br from-sky-400/25 via-brand-600/30 to-brand-900 border border-sky-300/30 text-sky-200 flex items-center justify-center shrink-0 shadow-inner transition-transform duration-300 group-hover:scale-105">
                  <Code2 className="w-4 h-4" aria-hidden="true" />
                </span>

                <div className="flex flex-col items-start text-right leading-tight min-w-0">
                  <div className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="h-1 w-3 rounded-full bg-gradient-to-l from-amber-300 to-sky-400 shrink-0"
                    />
                    <span className="text-[10px] font-bold text-blue-200/80 tracking-wide whitespace-nowrap">
                      تصميم وتطوير
                    </span>
                  </div>
                  <span
                    dir="ltr"
                    className="text-xs sm:text-sm font-extrabold tracking-wide bg-gradient-to-l from-white via-sky-100 to-amber-100 bg-clip-text text-transparent mt-0.5 whitespace-nowrap"
                  >
                    {CLUB_CONTACT.developerName}
                  </span>
                </div>
              </div>

              <span aria-hidden="true" className="h-7 w-px bg-white/12 shrink-0" />

              <a
                href={CLUB_CONTACT.developerTel}
                className="relative inline-flex items-center gap-1.5 min-h-9 px-2.5 sm:px-3 py-1.5 rounded-xl bg-sky-400/12 hover:bg-sky-400/22 border border-sky-300/25 text-sky-200 hover:text-white text-[11px] sm:text-xs font-extrabold transition-all shrink-0 whitespace-nowrap"
              >
                <Phone className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                <span dir="ltr" className="tracking-wider">
                  {CLUB_CONTACT.developerPhone}
                </span>
                <ArrowUpLeft className="hidden sm:inline-block w-3 h-3 opacity-75 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
