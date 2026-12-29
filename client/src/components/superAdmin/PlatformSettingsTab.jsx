import { useEffect, useMemo, useState } from 'react';
import { Award, Calculator, Coins, Gamepad2, Repeat, Save } from 'lucide-react';
import { notifyPlatformSettingsUpdated } from '../../hooks/usePlatformSettings.js';
import { api } from '../../lib/api.js';
import { formatMoney, roundMoney } from '../../utils/bookingPricing.js';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';
import { TelegramRecipientsCard } from './TelegramRecipientsCard.jsx';

export function PlatformSettingsTab({ settings, onSaved, onNotify }) {
  const [platformFeeType, setPlatformFeeType] = useState('FIXED');
  const [platformFeeValue, setPlatformFeeValue] = useState('5');
  const [platformFeeMode, setPlatformFeeMode] = useState('ADDED_TO_CUSTOMER');
  const [pointsPerBooking, setPointsPerBooking] = useState('50');
  const [freeBookingThreshold, setFreeBookingThreshold] = useState('5000');
  const [loyaltyEnabled, setLoyaltyEnabled] = useState(true);
  const [playstationEnabled, setPlaystationEnabled] = useState(false);
  const [psRecurringEnabled, setPsRecurringEnabled] = useState(true);
  const [cashWalletNumber, setCashWalletNumber] = useState('01067325586');
  const [samplePrice, setSamplePrice] = useState('350');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setPlatformFeeType(settings.platformFeeType || 'FIXED');
    setPlatformFeeValue(String(settings.platformFeeValue ?? 5));
    setPlatformFeeMode(settings.platformFeeMode || 'ADDED_TO_CUSTOMER');
    setPointsPerBooking(String(settings.pointsPerBooking ?? 50));
    setFreeBookingThreshold(String(settings.freeBookingThreshold ?? 5000));
    setLoyaltyEnabled(Boolean(settings.loyaltyEnabled));
    setPlaystationEnabled(Boolean(settings.playstationEnabled));
    setPsRecurringEnabled(settings.psRecurringEnabled !== false);
    setCashWalletNumber(settings.cashWalletNumber || '01067325586');
  }, [settings]);

  const simulation = useMemo(() => {
    const pitchPrice = Math.max(0, Number(samplePrice || 0));
    const feeVal = Math.max(0, Number(platformFeeValue || 0));
    const platformTake =
      platformFeeType === 'PERCENTAGE'
        ? roundMoney((pitchPrice * feeVal) / 100)
        : roundMoney(feeVal);

    const customerPays =
      platformFeeMode === 'ADDED_TO_CUSTOMER'
        ? roundMoney(pitchPrice + platformTake)
        : pitchPrice;

    const clubNet =
      platformFeeMode === 'DEDUCTED_FROM_CLUB'
        ? roundMoney(Math.max(0, pitchPrice - platformTake))
        : pitchPrice;

    const pts = Math.max(0, Number(pointsPerBooking || 0));
    const threshold = Math.max(50, Number(freeBookingThreshold || 5000));
    const bookingsForFree = pts > 0 ? Math.ceil(threshold / pts) : 0;

    return { pitchPrice, platformTake, customerPays, clubNet, bookingsForFree };
  }, [
    samplePrice,
    platformFeeType,
    platformFeeValue,
    platformFeeMode,
    pointsPerBooking,
    freeBookingThreshold,
  ]);

  const handleSave = async (e) => {
    e.preventDefault();
    const feeNum = Number(platformFeeValue);
    const ptsNum = Number.parseInt(pointsPerBooking, 10);
    const threshNum = Number.parseInt(freeBookingThreshold, 10);

    if (Number.isNaN(feeNum) || feeNum < 0) {
      onNotify?.({ type: 'error', message: 'قيمة الرسوم غير صحيحة.' });
      return;
    }
    if (platformFeeType === 'PERCENTAGE' && feeNum > 50) {
      onNotify?.({ type: 'error', message: 'النسبة المئوية للعمولة لا يمكن أن تتجاوز 50%.' });
      return;
    }
    if (Number.isNaN(ptsNum) || ptsNum < 0 || Number.isNaN(threshNum) || threshNum < 50) {
      onNotify?.({ type: 'error', message: 'يرجى التأكد من قيم النقاط وحد الحجز المجاني.' });
      return;
    }

    const cleanWallet = cashWalletNumber.trim().replace(/[\s-]+/g, '');
    if (!/^\+?[0-9]{8,15}$/.test(cleanWallet)) {
      onNotify?.({ type: 'error', message: 'رقم الكاش غير صحيح (8 إلى 15 رقماً).' });
      return;
    }

    setIsSaving(true);
    try {
      await api.patch('/super-admin/settings', {
        platformFeeType,
        platformFeeValue: feeNum,
        platformFeeMode,
        pointsPerBooking: ptsNum,
        freeBookingThreshold: threshNum,
        loyaltyEnabled,
        playstationEnabled,
        psRecurringEnabled,
        cashWalletNumber: cleanWallet,
      });
      notifyPlatformSettingsUpdated();
      onNotify?.({
        type: 'success',
        message: 'تم حفظ إعدادات المنصة والموديولات وتطبيقها فوراً على الموقع.',
      });
      onSaved?.();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر حفظ الإعدادات.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
    <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 space-y-5">
        {/* Platform Fee / Commission Card */}
        <section className="bg-surface border border-line rounded-2xl p-5 space-y-4 shadow-2xs">
          <div className="flex items-center gap-2.5 pb-3 border-b border-line">
            <span className="h-9 w-9 rounded-xl bg-amber-50 border border-amber-200 text-accent-600 flex items-center justify-center">
              <Coins className="w-5 h-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-ink">رسوم الموقع / نسبتك على كل حجز</h2>
              <p className="text-xs text-ink-muted">
                تحكم كامل في المبلغ الثابت (مثل 5 ج.م) أو النسبة المئوية (%) وكيفية تحصيلها.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="fee-type" className="block text-xs font-bold text-ink mb-1.5">
                نوع الرسوم / العمولة
              </label>
              <select
                id="fee-type"
                value={platformFeeType}
                onChange={(e) => setPlatformFeeType(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl border border-line bg-surface text-sm font-semibold"
              >
                <option value="FIXED">مبلغ ثابت لكل حجز (ج.م)</option>
                <option value="PERCENTAGE">نسبة مئوية من قيمة الحجز (%)</option>
              </select>
            </div>

            <div>
              <label htmlFor="fee-value" className="block text-xs font-bold text-ink mb-1.5">
                {platformFeeType === 'PERCENTAGE' ? 'النسبة المئوية (%)' : 'المبلغ (ج.م)'}
              </label>
              <input
                id="fee-value"
                type="number"
                min="0"
                max={platformFeeType === 'PERCENTAGE' ? '50' : '10000'}
                step="0.5"
                value={platformFeeValue}
                onChange={(e) => setPlatformFeeValue(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl border border-line bg-surface text-sm font-bold"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-bold text-ink mb-2">من يتحمّل الرسوم؟</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPlatformFeeMode('ADDED_TO_CUSTOMER')}
                className={`text-right rounded-xl border p-3.5 transition-all cursor-pointer ${
                  platformFeeMode === 'ADDED_TO_CUSTOMER'
                    ? 'bg-brand-50 border-brand-700 ring-1 ring-brand-700'
                    : 'bg-app border-line hover:bg-slate-100'
                }`}
              >
                <span className="block text-xs font-extrabold text-ink">
                  تُضاف على العميل (رسوم موقع)
                </span>
                <span className="block text-[11px] text-ink-muted mt-0.5">
                  تظهر للعميل كـ "رسوم خدمة الموقع" وتُحصّل مع العربون
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPlatformFeeMode('DEDUCTED_FROM_CLUB')}
                className={`text-right rounded-xl border p-3.5 transition-all cursor-pointer ${
                  platformFeeMode === 'DEDUCTED_FROM_CLUB'
                    ? 'bg-brand-50 border-brand-700 ring-1 ring-brand-700'
                    : 'bg-app border-line hover:bg-slate-100'
                }`}
              >
                <span className="block text-xs font-extrabold text-ink">
                  عمولة تُخصم من حصة النادي
                </span>
                <span className="block text-[11px] text-ink-muted mt-0.5">
                  لا يرى العميل رسوماً إضافية، وتُحسب نسبتك من قيمة الحجز
                </span>
              </button>
            </div>
          </div>
        </section>

        {/* Loyalty Points Rules Card */}
        <section className="bg-surface border border-line rounded-2xl p-5 space-y-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-line">
            <div className="flex items-center gap-2.5">
              <span className="h-9 w-9 rounded-xl bg-brand-50 border border-brand-600/20 text-brand-700 flex items-center justify-center">
                <Award className="w-5 h-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-base font-extrabold text-ink">إعدادات نظام النقاط والمكافآت</h2>
                <p className="text-xs text-ink-muted">
                  تُضاف النقاط تلقائياً للمستخدمين المسجّلين عن كل ساعة لعب مؤكدة (مثلاً ساعتان = ضعف النقاط).
                </p>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-extrabold text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={loyaltyEnabled}
                onChange={(e) => setLoyaltyEnabled(e.target.checked)}
                className="h-4 w-4 accent-brand-700"
              />
              <span>مفعّل</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pts-booking" className="block text-xs font-bold text-ink mb-1.5">
                عدد النقاط لكل ساعة لعب مؤكدة
              </label>
              <input
                id="pts-booking"
                type="number"
                min="0"
                max="10000"
                value={pointsPerBooking}
                onChange={(e) => setPointsPerBooking(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl border border-line bg-surface text-sm font-bold"
              />
            </div>

            <div>
              <label htmlFor="pts-threshold" className="block text-xs font-bold text-ink mb-1.5">
                حد النقاط للفوز بحجز مجاني
              </label>
              <input
                id="pts-threshold"
                type="number"
                min="50"
                max="1000000"
                value={freeBookingThreshold}
                onChange={(e) => setFreeBookingThreshold(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl border border-line bg-surface text-sm font-bold"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="cash-wallet" className="block text-xs font-bold text-ink mb-1.5">
                رقم الكاش الظاهر للاعبين عند الحجز (لتحويل العربون)
              </label>
              <input
                id="cash-wallet"
                type="tel"
                dir="ltr"
                value={cashWalletNumber}
                onChange={(e) => setCashWalletNumber(e.target.value)}
                placeholder="01067325586"
                className="w-full min-h-11 px-3 text-right rounded-xl border border-line bg-surface text-sm font-bold"
              />
            </div>
          </div>

          <div className="pt-2">
            <Button type="submit" size="lg" disabled={isSaving} className="w-full sm:w-auto">
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>{isSaving ? 'جاري الحفظ...' : 'حفظ الإعدادات وتطبيقها فوراً'}</span>
            </Button>
          </div>
        </section>

        {/* Feature Flags / Modules Control Card */}
        <section className="bg-surface border border-indigo-200 rounded-2xl p-5 space-y-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-line">
            <div className="flex items-center gap-2.5">
              <span className="h-9 w-9 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center">
                <Gamepad2 className="w-5 h-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-base font-extrabold text-ink">
                  التحكم في الموديولات والخدمات (Feature Flags)
                </h2>
                <p className="text-xs text-ink-muted">
                  شغّل أو اخفِ ميزة حجز البلايستيشن عن الزوار والعملاء بضغطة واحدة بدون أي تأثير على الملاعب.
                </p>
              </div>
            </div>
            <Badge tone={playstationEnabled ? 'success' : 'neutral'}>
              {playstationEnabled ? 'ظاهر للناس' : 'مخفي حالياً'}
            </Badge>
          </div>

          <div className="space-y-3">
            <label className="flex items-center justify-between gap-3 rounded-xl border border-line bg-app/60 p-3.5 cursor-pointer hover:border-indigo-300 transition-colors">
              <div className="space-y-0.5">
                <span className="block text-xs sm:text-sm font-extrabold text-ink">
                  تفعيل ميزة حجز البلايستيشن للجمهور
                </span>
                <span className="block text-[11px] text-ink-muted">
                  عند الإغلاق تختفي الروابط وصفحة الحجز من الموقع وتُغلق API البلايستيشن العامة تماماً، بينما يظل متاحاً للإدارة تجهيز الأجهزة.
                </span>
              </div>
              <input
                type="checkbox"
                checked={playstationEnabled}
                onChange={(e) => setPlaystationEnabled(e.target.checked)}
                className="h-5 w-5 accent-indigo-700 shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-3 rounded-xl border border-line bg-app/60 p-3.5 cursor-pointer hover:border-indigo-300 transition-colors">
              <div className="flex items-start gap-2">
                <Repeat className="w-4 h-4 text-indigo-700 mt-0.5 shrink-0" />
                <div className="space-y-0.5">
                  <span className="block text-xs sm:text-sm font-extrabold text-ink">
                    نظام التثبيت الأسبوعي في البلايستيشن (1–4 أسابيع)
                  </span>
                  <span className="block text-[11px] text-ink-muted">
                    يمكن أيضاً للأدمن التحكم في هذا الخيار مباشرة من لوحة إدارة البلايستيشن.
                  </span>
                </div>
              </div>
              <input
                type="checkbox"
                checked={psRecurringEnabled}
                onChange={(e) => setPsRecurringEnabled(e.target.checked)}
                className="h-5 w-5 accent-indigo-700 shrink-0"
              />
            </label>
          </div>

          <div className="pt-1">
            <Button type="submit" size="lg" disabled={isSaving} className="w-full sm:w-auto bg-indigo-700 hover:bg-indigo-800">
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>{isSaving ? 'جاري الحفظ...' : 'حفظ وتطبيق حالة الموديولات'}</span>
            </Button>
          </div>
        </section>
      </div>

      {/* Live Revenue & Loyalty Simulation Preview */}
      <aside className="lg:col-span-5 lg:sticky lg:top-20 bg-surface border border-line rounded-2xl p-5 space-y-4 shadow-sm">
        <div className="flex items-center gap-2 pb-3 border-b border-line">
          <Calculator className="w-5 h-5 text-brand-700" aria-hidden="true" />
          <h3 className="text-sm font-extrabold text-ink">معاينة فورية قبل الحفظ</h3>
        </div>

        <div>
          <label htmlFor="sim-price" className="block text-xs font-bold text-ink-muted mb-1">
            جرّب على سعر حجز افتراضي (ج.م)
          </label>
          <input
            id="sim-price"
            type="number"
            min="0"
            value={samplePrice}
            onChange={(e) => setSamplePrice(e.target.value)}
            className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-bold"
          />
        </div>

        <div className="rounded-2xl bg-app border border-line p-4 space-y-2.5 text-sm">
          <div className="flex justify-between">
            <span className="text-ink-muted">سعر الملعب</span>
            <span className="font-bold text-ink">{formatMoney(simulation.pitchPrice)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-muted">ما يدفعه العميل</span>
            <span className="font-extrabold text-brand-900">
              {formatMoney(simulation.customerPays)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-muted">صافي حصة النادي</span>
            <span className="font-bold text-turf-700">{formatMoney(simulation.clubNet)}</span>
          </div>
          <div className="flex justify-between pt-2.5 border-t border-line">
            <span className="font-extrabold text-amber-900">نصيبك كمنصة (أرباحك)</span>
            <span className="text-base font-extrabold text-accent-600">
              {formatMoney(simulation.platformTake)}
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-brand-50/70 border border-brand-600/20 p-4 text-xs space-y-1.5">
          <p className="font-extrabold text-brand-900">ملخص برنامج النقاط</p>
          <p className="text-ink-muted leading-relaxed">
            {loyaltyEnabled && simulation.bookingsForFree > 0 ? (
              <>
                اللاعب المسجّل يحتاج{' '}
                <strong className="text-brand-800">{simulation.bookingsForFree} ساعة لعب مؤكدة</strong>{' '}
                لجمع <strong>{freeBookingThreshold} نقطة</strong> والحصول تلقائياً على قسيمة حجز مجاني.
              </>
            ) : (
              'برنامج النقاط متوقف حالياً أو النقاط مضبوطة على 0.'
            )}
          </p>
        </div>
      </aside>
    </form>

    <TelegramRecipientsCard onNotify={onNotify} onChanged={onSaved} />
    </div>
  );
}
