import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarDays,
  Crown,
  Home,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';

const ROLE_BADGE_AR = {
  super_admin: 'سوبر أدمن',
  admin: 'أدمن النادي',
  staff: 'موظف',
  customer: 'لاعب',
};

export function AppShell({ children }) {
  const { user, isInitializing, isAdmin, isSuperAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Close mobile menu automatically on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  // Close mobile menu on Escape
  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const handleLogout = async () => {
    setMobileMenuOpen(false);
    await logout();
    navigate('/');
  };

  const navItems = [
    {
      to: '/',
      end: true,
      label: 'الرئيسية',
      Icon: Home,
    },
    {
      to: '/book',
      end: false,
      label: 'احجز ملعبك',
      Icon: CalendarDays,
    },
    {
      to: '/lookup',
      end: false,
      label: 'حجزي ونقاطي',
      Icon: Search,
    },
  ];

  if (isAdmin) {
    navItems.push({
      to: '/admin',
      end: false,
      label: 'لوحة النادي',
      Icon: LayoutDashboard,
    });
  }

  if (isSuperAdmin) {
    navItems.push({
      to: '/super-admin',
      end: false,
      label: 'السوبر أدمن',
      Icon: Crown,
      highlight: true,
    });
  }

  const isBookingPage = location.pathname.startsWith('/book');

  return (
    <div className="min-h-screen bg-app text-ink flex flex-col overflow-x-clip">
      <div className="h-1 bg-gradient-to-l from-brand-900 via-brand-600 to-turf-600" />

      <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur-md border-b border-line/80 shadow-2xs">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          {/* Brand Logo */}
          <Link to="/" className="flex items-center gap-2.5 sm:gap-3 shrink-0 group min-w-0">
            <img
              src="/twins-club-logo.jpg"
              alt="شعار Twins Club"
              className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl object-cover border border-brand-700/25 shrink-0 shadow-sm transition-transform duration-200 group-hover:scale-105"
            />
            <div className="min-w-0">
              <span className="block text-sm sm:text-base font-extrabold tracking-tight text-brand-900 leading-tight group-hover:text-brand-700 transition-colors truncate">
                Twins Club
              </span>
              <span className="hidden lg:block text-[11px] font-medium text-ink-muted truncate">
                ملاعب • مطاعم • كافيه • بلايستيشن
              </span>
            </div>
          </Link>

          {/* Desktop Navigation (lg and above — spacious even with all 5 Super Admin links) */}
          <nav aria-label="التنقل الرئيسي" className="hidden lg:flex items-center gap-1.5">
            {navItems.map(({ to, end, label, Icon, highlight }) => {
              const isActive = end
                ? location.pathname === to
                : location.pathname.startsWith(to);

              return (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={`relative inline-flex items-center gap-1.5 min-h-10 px-2.5 lg:px-3.5 py-2 rounded-xl text-xs lg:text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? highlight
                        ? 'text-amber-900'
                        : 'text-brand-800'
                      : highlight
                        ? 'text-amber-800 hover:bg-amber-50'
                        : 'text-ink-muted hover:text-ink hover:bg-slate-100/80'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="nav-active-pill"
                      transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                      className={`absolute inset-0 rounded-xl border -z-10 ${
                        highlight
                          ? 'bg-amber-50 border-amber-300'
                          : 'bg-brand-50 border-brand-600/25'
                      }`}
                    />
                  )}
                  <Icon
                    className={`w-4 h-4 shrink-0 ${highlight ? 'text-accent-600' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </NavLink>
              );
            })}

            {isInitializing ? (
              <div
                aria-hidden="true"
                className="h-10 w-20 ms-1 rounded-xl bg-slate-200/75 animate-pulse shrink-0"
              />
            ) : user ? (
              <div className="flex items-center gap-1.5 ps-2 ms-1 border-s border-line shrink-0">
                <span className="hidden xl:inline-flex items-center gap-1.5 text-xs font-bold text-brand-900 bg-brand-50/70 border border-brand-600/20 px-2.5 py-1.5 rounded-xl">
                  <UserCheck className="w-3.5 h-3.5 text-brand-700 shrink-0" aria-hidden="true" />
                  <span className="max-w-[110px] truncate">{user.name}</span>
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  title={`تسجيل الخروج (${user.name})`}
                  className="inline-flex items-center gap-1.5 min-h-10 px-2.5 py-2 rounded-xl text-xs lg:text-sm font-bold text-ink-muted hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="hidden lg:inline">خروج</span>
                </button>
              </div>
            ) : (
              <NavLink
                to="/login"
                className="inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 ms-1 rounded-xl text-xs lg:text-sm font-bold bg-brand-900 text-white hover:bg-brand-700 shadow-xs transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>دخول</span>
              </NavLink>
            )}
          </nav>

          {/* Mobile & Tablet Compact Action Bar (< lg) */}
          <div className="flex lg:hidden items-center gap-2 shrink-0">
            {!isBookingPage && (
              <Link
                to="/book"
                className="inline-flex items-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl bg-brand-700 text-white text-xs font-extrabold shadow-xs hover:bg-brand-600 transition-colors whitespace-nowrap"
              >
                <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />
                <span>احجز الآن</span>
              </Link>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              aria-label={mobileMenuOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
              className="inline-flex items-center justify-center h-11 w-11 rounded-xl border border-line bg-surface text-ink hover:bg-slate-100 transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Menu className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Expandable Menu Panel */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              id="mobile-nav-drawer"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: 'easeInOut' }}
              className="lg:hidden overflow-hidden border-t border-line bg-surface shadow-xl"
            >
              <nav aria-label="قائمة الجوال" className="px-4 py-3 space-y-1.5">
                {user && (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-brand-50/70 border border-brand-600/20 px-3.5 py-2.5 mb-2">
                    <div className="min-w-0">
                      <span className="block text-sm font-extrabold text-brand-900 truncate">
                        {user.name}
                      </span>
                      <span className="block text-[11px] text-ink-muted" dir="ltr">
                        {user.phone}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white border border-brand-600/20 text-brand-800 shrink-0">
                      {ROLE_BADGE_AR[user.role] || user.role}
                    </span>
                  </div>
                )}

                {navItems.map(({ to, end, label, Icon, highlight }) => {
                  const isActive = end
                    ? location.pathname === to
                    : location.pathname.startsWith(to);

                  return (
                    <NavLink
                      key={to}
                      to={to}
                      end={end}
                      className={`flex items-center gap-3 min-h-11 px-3.5 py-2.5 rounded-xl text-sm font-bold transition-colors ${
                        isActive
                          ? highlight
                            ? 'bg-amber-50 text-amber-900 border border-amber-300'
                            : 'bg-brand-50 text-brand-800 border border-brand-600/25'
                          : highlight
                            ? 'text-amber-800 hover:bg-amber-50'
                            : 'text-ink hover:bg-slate-100'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          highlight ? 'text-accent-600' : isActive ? 'text-brand-700' : 'text-ink-muted'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{label}</span>
                    </NavLink>
                  );
                })}

                <div className="pt-2 mt-2 border-t border-line">
                  {isInitializing ? (
                    <div
                      aria-hidden="true"
                      className="h-11 w-full rounded-xl bg-slate-200/75 animate-pulse"
                    />
                  ) : user ? (
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center justify-center gap-2 min-h-11 px-3.5 py-2.5 rounded-xl text-sm font-bold text-red-700 bg-red-50 hover:bg-red-100 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" aria-hidden="true" />
                      <span>تسجيل الخروج</span>
                    </button>
                  ) : (
                    <NavLink
                      to="/login"
                      className="w-full flex items-center justify-center gap-2 min-h-11 px-3.5 py-2.5 rounded-xl text-sm font-extrabold bg-brand-900 text-white hover:bg-brand-700 transition-colors"
                    >
                      <LogIn className="w-4 h-4" aria-hidden="true" />
                      <span>تسجيل الدخول / حساب جديد</span>
                    </NavLink>
                  )}
                </div>
              </nav>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-5 sm:py-8 min-w-0">
        {children}
      </main>

      <footer className="border-t border-line bg-surface mt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-ink-muted text-center sm:text-right">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <img
              src="/twins-club-logo.jpg"
              alt="Twins Club"
              className="h-7 w-7 rounded-lg object-cover border border-line"
            />
            <span className="font-bold text-ink">Twins Club</span>
            <span>• ملعبان، مطاعم، كافيه وبلايستيشن</span>
          </div>
          <div className="flex items-center gap-4 font-semibold">
            <Link to="/" className="hover:text-brand-700">
              الرئيسية
            </Link>
            <Link to="/book" className="hover:text-brand-700">
              احجز ملعبك
            </Link>
            <Link to="/lookup" className="hover:text-brand-700">
              حجزي ونقاطي
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
