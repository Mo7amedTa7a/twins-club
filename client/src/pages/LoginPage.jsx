import { useState } from 'react';
import { motion } from 'framer-motion';
import { Lock, Phone, ShieldCheck, User } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const PHONE_REGEX = /^\+?[0-9]{8,15}$/;

export function LoginPage({ onNotify }) {
  const { user, isAdmin, isSuperAdmin, canAccessAdminPanel, login, register } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (user) {
    const dest = isSuperAdmin ? '/super-admin' : canAccessAdminPanel ? '/admin' : '/book';
    return <Navigate to={dest} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanPhone = phone.trim().replace(/[\s-]+/g, '');
    const nextErrors = {};

    if (mode === 'register' && name.trim().length < 2) {
      nextErrors.name = 'يرجى إدخال الاسم بالكامل (حرفين على الأقل).';
    }
    if (!PHONE_REGEX.test(cleanPhone)) {
      nextErrors.phone = 'يرجى إدخال رقم هاتف صحيح (من 8 إلى 15 رقماً).';
    }
    if (mode === 'register') {
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        nextErrors.password = 'كلمة المرور يجب أن تكون 8 أحرف على الأقل وتحتوي على حرف ورقم.';
      }
    } else if (!password) {
      nextErrors.password = 'يرجى إدخال كلمة المرور.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      const authedUser =
        mode === 'login'
          ? await login({ phone: cleanPhone, password })
          : await register({ name: name.trim(), phone: cleanPhone, password });

      onNotify?.({
        type: 'success',
        message: `أهلاً بك يا ${authedUser.name}`,
      });
      const dest =
        authedUser.role === 'super_admin'
          ? '/super-admin'
          : authedUser.role === 'admin' ||
              (authedUser.role === 'staff' && (authedUser.staffPermissions?.length || 0) > 0)
            ? '/admin'
            : '/book';
      navigate(dest, { replace: true });
    } catch (err) {
      onNotify?.({
        type: 'error',
        message:
          err.response?.status === 401
            ? 'رقم الهاتف أو كلمة المرور غير صحيحة.'
            : err.response?.data?.message || 'تعذر تسجيل الدخول.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="max-w-md mx-auto bg-surface border border-line rounded-3xl overflow-hidden shadow-xl shadow-brand-950/10"
    >
      {/* Club Crest Dark Royal Header */}
      <div className="stadium-hero-bg text-white p-6 text-center space-y-2.5">
        <div className="inline-block p-1 rounded-2xl bg-white/10 border border-white/20 shadow-lg">
          <img
            src="/twins-club-logo.jpg"
            alt="شعار Twins Club"
            className="h-16 w-16 rounded-xl object-cover"
          />
        </div>
        <h1 className="text-xl font-extrabold">
          {mode === 'login' ? 'تسجيل الدخول إلى Twins Club' : 'إنشاء حساب لاعب جديد'}
        </h1>
        <p className="text-xs text-blue-100/90 leading-relaxed">
          {mode === 'login'
            ? 'دخول الإدارة لمتابعة الملاعب والأرباح، أو دخول اللاعبين لحفظ حجوزاتهم وكسب نقاط الولاء.'
            : 'أنشئ حساباً لكسب +50 نقطة على كل ساعة لعب وحفظ جميع حجوزاتك بأكوادها في ملفك الشخصي.'}
        </p>
      </div>

      <div className="p-6 sm:p-7 space-y-5">
        {/* Animated Segmented Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-app border border-line rounded-2xl">
          {[
            { id: 'login', label: 'تسجيل الدخول' },
            { id: 'register', label: 'حساب جديد' },
          ].map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setErrors({});
                }}
                className={`relative min-h-10 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
                  active ? 'text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="auth-mode-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="absolute inset-0 rounded-xl bg-brand-700 shadow-xs"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {mode === 'register' && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-bold text-ink mb-1.5">
                الاسم الكامل
              </label>
              <div className="relative">
                <User
                  className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="auth-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="أحمد محمد"
                  className="w-full min-h-11 pr-9 pl-3 rounded-xl border border-line text-sm focus:outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                />
              </div>
              {errors.name && <p className="text-xs text-red-600 mt-1">{errors.name}</p>}
            </div>
          )}

          <div>
            <label htmlFor="auth-phone" className="block text-xs font-bold text-ink mb-1.5">
              رقم الهاتف
            </label>
            <div className="relative">
              <Phone
                className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="auth-phone"
                type="tel"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01012345678"
                autoComplete="tel"
                className="w-full min-h-11 pr-9 pl-3 text-right rounded-xl border border-line text-sm focus:outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
              />
            </div>
            {errors.phone && <p className="text-xs text-red-600 mt-1">{errors.phone}</p>}
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-bold text-ink mb-1.5">
              كلمة المرور
            </label>
            <div className="relative">
              <Lock
                className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="auth-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                className="w-full min-h-11 pr-9 pl-3 rounded-xl border border-line text-sm focus:outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
              />
            </div>
            {errors.password && <p className="text-xs text-red-600 mt-1">{errors.password}</p>}
          </div>

          <Button type="submit" size="lg" disabled={isSubmitting} className="w-full">
            {isSubmitting
              ? 'جاري المتابعة...'
              : mode === 'login'
                ? 'دخول الآن'
                : 'إنشاء الحساب'}
          </Button>

          <p className="text-[11px] text-ink-muted flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-turf-700 shrink-0" aria-hidden="true" />
            <span>جلسات مشفّرة وآمنة بالكامل</span>
          </p>
        </form>
      </div>
    </motion.div>
  );
}
