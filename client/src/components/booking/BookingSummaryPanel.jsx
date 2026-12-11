import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Award,
  Check,
  ChevronUp,
  CreditCard,
  Gift,
  Phone,
  ShieldCheck,
  Smartphone,
  Sparkles,
  User,
  Zap,
} from 'lucide-react';
import {
  formatDateAr,
  formatHourAr,
  formatMoney,
  formatSlotRangeAr,
} from '../../utils/bookingPricing.js';
import { Button } from '../ui/Button.jsx';

const PHONE_REGEX = /^\+?[0-9]{8,15}$/;

const PAYMENT_OPTIONS = [
  { id: 'INSTAPAY', label: 'إنستا باي', sub: 'تحويل فوري', Icon: Zap },
  { id: 'WALLET', label: 'محفظة', sub: 'فودافون / كاش', Icon: Smartphone },
  { id: 'CARD', label: 'بطاقة', sub: 'فيزا / ماستر', Icon: CreditCard },
];

export function BookingSummaryPanel({
  pitch,
  dateStr,
  selectedSlots = [],
  pricing,
  platformSettings,
  availableRewards = [],
  selectedRewardCode = '',
  onSelectRewardCode,
  user,
  isSubmitting,
  onSubmit,
  onClearSelection,
}) {
  const [customerName, setCustomerName] = useState(user?.name || '');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [paymentMethod, setPaymentMethod] = useState('INSTAPAY');
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [mobileExpanded, setMobileExpanded] = useState(false);

  useEffect(() => {
    if (user?.name && !customerName) setCustomerName(user.name);
    if (user?.phone && !customerPhone) setCustomerPhone(user.phone);
  }, [user, customerName, customerPhone]);

  useEffect(() => {
    if (!pricing) setMobileExpanded(false);
  }, [pricing]);

  const validateForm = () => {
    const errs = {};
    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim().replace(/[\s-]+/g, '');

    if (cleanName.length < 2 || cleanName.length > 60) {
      errs.customerName = 'يرجى إدخال الاسم بالكامل (من 2 إلى 60 حرفاً).';
    }
    if (!PHONE_REGEX.test(cleanPhone)) {
      errs.customerPhone = 'يرجى إدخال رقم هاتف صحيح (من 8 إلى 15 رقماً).';
    }
    if (notes.trim().length > 300) {
      errs.notes = 'الملاحظات يجب ألا تزيد عن 300 حرف.';
    }

    setFieldErrors(errs);
    return { valid: Object.keys(errs).length === 0, cleanName, cleanPhone };
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (!pricing || isSubmitting) return;
    const { valid, cleanName, cleanPhone } = validateForm();
    if (!valid) return;

    await onSubmit({
      customerName: cleanName,
      customerPhone: cleanPhone,
      paymentMethod,
      notes: notes.trim() || undefined,
      rewardCode: selectedRewardCode || undefined,
    });
  };

  const canRedeemFree = availableRewards.length > 0 && selectedSlots.length === 1;
  const isFree = Boolean(pricing?.isFreeReward);
  const showAddedFee =
    !isFree &&
    pricing?.platformFee > 0 &&
    pricing?.platformFeeMode === 'ADDED_TO_CUSTOMER';

  const renderFormContent = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-line">
        <h2 className="text-sm font-extrabold text-ink flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-brand-700 text-white text-xs font-bold shadow-xs">
            3
          </span>
          <span>ملخص الحجز وتأكيد العربون</span>
        </h2>
        {pricing && (
          <button
            type="button"
            onClick={onClearSelection}
            className="text-xs font-bold text-ink-muted hover:text-red-600 transition-colors cursor-pointer"
          >
            مسح
          </button>
        )}
      </div>

      <AnimatePresence mode="wait">
        {!pricing ? (
          <motion.div
            key="empty-summary"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="rounded-2xl border border-dashed border-brand-600/30 bg-brand-50/40 p-6 text-center space-y-2.5"
          >
            <div className="h-11 w-11 rounded-2xl bg-brand-100/80 text-brand-700 flex items-center justify-center mx-auto">
              <Sparkles className="w-5 h-5" aria-hidden="true" />
            </div>
            <p className="text-sm font-extrabold text-brand-900">اختر ميعادك من الجدول</p>
            <p className="text-xs text-ink-muted leading-relaxed">
              اضغط على أي ساعة خضراء متاحة (أو عدة ساعات متتالية) وسنحسب لك التكلفة والعربون فوراً هنا.
            </p>
          </motion.div>
        ) : (
          <motion.div
            key="filled-summary"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            {/* Free Booking Voucher Redemption Toggle (for winners!) */}
            {canRedeemFree && (
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50/80 p-3.5 space-y-2">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedRewardCode)}
                    onChange={(e) =>
                      onSelectRewardCode?.(
                        e.target.checked ? availableRewards[0].rewardCode : ''
                      )
                    }
                    className="mt-0.5 h-4 w-4 accent-turf-700"
                  />
                  <div className="text-xs">
                    <span className="font-extrabold text-turf-700 flex items-center gap-1">
                      <Gift className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>استخدم قسيمة الحجز المجاني ({availableRewards[0].rewardCode})</span>
                    </span>
                    <span className="block text-emerald-900 mt-0.5">
                      سيصبح هذا الحجز مجانياً بالكامل (0 ج.م) ومؤكداً فوراً!
                    </span>
                  </div>
                </label>
              </div>
            )}

            {/* Selected Booking Card */}
            <div className="rounded-2xl border border-brand-700/20 bg-gradient-to-b from-brand-50/80 to-white p-4 space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs text-ink-muted">الملعب</span>
                <span className="font-extrabold text-brand-900">
                  {pitch?.name} ({pitch?.type})
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-ink-muted">التاريخ</span>
                <span className="font-bold text-ink text-xs sm:text-sm">
                  {formatDateAr(dateStr)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-ink-muted">الميعاد</span>
                <span className="font-extrabold text-brand-800">
                  {formatSlotRangeAr(pricing.startTimeLabel, pricing.endTimeLabel)}
                </span>
              </div>

              {selectedSlots.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {selectedSlots.map((s) => (
                    <span
                      key={s.startHour}
                      className="inline-flex items-center gap-1 rounded-lg bg-white border border-line px-2 py-1 text-[11px] font-semibold text-ink"
                    >
                      <span>{formatHourAr(s.startTimeLabel)}</span>
                      <span className="text-brand-700 font-bold">
                        {formatMoney(s.price, pricing.currency)}
                      </span>
                    </span>
                  ))}
                </div>
              )}

              <div className="border-t border-brand-600/15 pt-3 space-y-2">
                {!isFree && (
                  <>
                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span>
                        سعر الملعب (
                        {pricing.durationHours === 1
                          ? 'ساعة'
                          : pricing.durationHours === 2
                            ? 'ساعتان'
                            : `${pricing.durationHours} ساعات`}
                        )
                      </span>
                      <span className="font-bold text-ink">
                        {formatMoney(pricing.pitchSubtotal, pricing.currency)}
                      </span>
                    </div>

                    {showAddedFee && (
                      <div className="flex items-center justify-between text-xs text-ink-muted">
                        <span>رسوم خدمة الموقع</span>
                        <span className="font-bold text-brand-700">
                          +{formatMoney(pricing.platformFee, pricing.currency)}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-xs text-ink-muted pt-1 border-t border-line/60">
                      <span className="font-bold text-ink">الإجمالي الكلي</span>
                      <span className="font-extrabold text-ink text-sm">
                        {formatMoney(pricing.totalAmount, pricing.currency)}
                      </span>
                    </div>
                  </>
                )}

                <div
                  className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between text-white ${isFree ? 'bg-turf-700' : 'bg-brand-700'
                    }`}
                >
                  <span className="text-xs font-bold text-white/90">
                    {isFree ? 'حجز مجاني بمكافأة النقاط' : 'العربون المطلوب الآن'}
                  </span>
                  <motion.span
                    key={pricing.depositRequired}
                    initial={{ scale: 1.08 }}
                    animate={{ scale: 1 }}
                    className="text-base font-extrabold"
                  >
                    {formatMoney(pricing.depositRequired, pricing.currency)}
                  </motion.span>
                </div>

                {!isFree && (
                  <div className="flex items-center justify-between text-xs bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-amber-950">
                    <span className="font-medium">المتبقي عند الوصول للنادي</span>
                    <span className="font-extrabold">
                      {formatMoney(pricing.remainingOnSite, pricing.currency)}
                    </span>
                  </div>
                )}

                {user && !isFree && platformSettings?.loyaltyEnabled && (
                  <div className="flex items-center justify-between text-[11px] bg-emerald-50/70 border border-emerald-200/70 rounded-xl px-3 py-1.5 text-turf-700 font-bold">
                    <span className="inline-flex items-center gap-1">
                      <Award className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>نقاط ستربحها عند التأكيد</span>
                    </span>
                    <span>+{platformSettings.pointsPerBooking} نقطة</span>
                  </div>
                )}
              </div>
            </div>

            {/* Checkout Form */}
            <form onSubmit={handleFormSubmit} noValidate className="space-y-3.5">
              <div>
                <label
                  htmlFor="booking-name"
                  className="block text-xs font-bold text-ink mb-1.5"
                >
                  الاسم الكامل
                </label>
                <div className="relative">
                  <User
                    className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="booking-name"
                    type="text"
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      if (fieldErrors.customerName) {
                        setFieldErrors((p) => ({ ...p, customerName: undefined }));
                      }
                    }}
                    placeholder="مثال: أحمد محمود"
                    autoComplete="name"
                    className="w-full min-h-11 pr-9 pl-3 rounded-xl border border-line bg-surface text-sm text-ink placeholder:text-slate-400 focus:outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                  />
                </div>
                {fieldErrors.customerName && (
                  <p className="text-xs text-red-600 font-medium mt-1">
                    {fieldErrors.customerName}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="booking-phone"
                  className="block text-xs font-bold text-ink mb-1.5"
                >
                  رقم الهاتف (واتساب / اتصال)
                </label>
                <div className="relative">
                  <Phone
                    className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="booking-phone"
                    type="tel"
                    dir="ltr"
                    value={customerPhone}
                    onChange={(e) => {
                      setCustomerPhone(e.target.value);
                      if (fieldErrors.customerPhone) {
                        setFieldErrors((p) => ({ ...p, customerPhone: undefined }));
                      }
                    }}
                    placeholder="01012345678"
                    autoComplete="tel"
                    className="w-full min-h-11 pr-9 pl-3 text-right rounded-xl border border-line bg-surface text-sm text-ink placeholder:text-slate-400 focus:outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                  />
                </div>
                {fieldErrors.customerPhone && (
                  <p className="text-xs text-red-600 font-medium mt-1">
                    {fieldErrors.customerPhone}
                  </p>
                )}
              </div>

              {!isFree && (
                <div>
                  <span className="block text-xs font-bold text-ink mb-1.5">
                    طريقة دفع العربون
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {PAYMENT_OPTIONS.map(({ id, label, sub, Icon }) => {
                      const active = paymentMethod === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setPaymentMethod(id)}
                          className={`relative min-h-[60px] px-2 py-2 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center ${active
                              ? 'bg-brand-50 border-brand-700 text-brand-900 ring-1 ring-brand-700'
                              : 'bg-surface border-line text-ink-muted hover:bg-app'
                            }`}
                        >
                          {active && (
                            <span className="absolute top-1.5 left-1.5 h-3.5 w-3.5 rounded-full bg-brand-700 text-white flex items-center justify-center">
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                            </span>
                          )}
                          <Icon
                            className={`w-4 h-4 mb-0.5 ${active ? 'text-brand-700' : 'text-ink-muted'
                              }`}
                            aria-hidden="true"
                          />
                          <span className="block text-xs font-bold leading-tight">{label}</span>
                          <span className="block text-[10px] opacity-80">{sub}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="booking-notes"
                  className="block text-xs font-bold text-ink mb-1.5"
                >
                  ملاحظات إضافية (اختياري)
                </label>
                <input
                  id="booking-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="مثال: نحتاج كرة إضافية"
                  className="w-full min-h-11 px-3 rounded-xl border border-line bg-surface text-sm text-ink placeholder:text-slate-400 focus:outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                />
                {fieldErrors.notes && (
                  <p className="text-xs text-red-600 font-medium mt-1">{fieldErrors.notes}</p>
                )}
              </div>

              <Button
                type="submit"
                size="lg"
                variant={isFree ? 'success' : 'primary'}
                disabled={isSubmitting}
                className="w-full"
              >
                <span>
                  {isSubmitting
                    ? 'جاري التنفيذ...'
                    : isFree
                      ? 'تأكيد الحجز المجاني الآن (0 ج.م)'
                      : `تثبيت الحجز - عربون ${formatMoney(pricing.depositRequired, pricing.currency)}`}
                </span>
              </Button>

              <p className="text-[11px] text-ink-muted flex items-center justify-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-turf-700 shrink-0" aria-hidden="true" />
                <span>
                  {isFree
                    ? 'سيتم تأكيد ساعتك المجانية فوراً بقسيمة النقاط'
                    : 'يتم تأمين الساعات لك لمدة 10 دقائق لإتمام دفع العربون'}
                </span>
              </p>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block bg-surface border border-line rounded-2xl p-5 shadow-sm lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
        {renderFormContent()}
      </aside>

      <div className="lg:hidden">
        <AnimatePresence>
          {mobileExpanded && pricing && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-brand-950/60 backdrop-blur-[2px] flex items-end"
              onClick={(e) => {
                if (e.target === e.currentTarget) setMobileExpanded(false);
              }}
            >
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', stiffness: 360, damping: 34 }}
                className="bg-surface w-full max-h-[88vh] overflow-y-auto rounded-t-3xl p-5 border-t border-line shadow-2xl"
              >
                <div className="flex justify-center mb-3">
                  <button
                    type="button"
                    onClick={() => setMobileExpanded(false)}
                    aria-label="إغلاق الملخص"
                    className="h-1.5 w-12 rounded-full bg-slate-300 cursor-pointer"
                  />
                </div>
                {renderFormContent()}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {pricing && !mobileExpanded && (
            <motion.div
              initial={{ y: 90, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 90, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              className="fixed bottom-0 inset-x-0 z-30 bg-surface/95 backdrop-blur-md border-t border-line px-4 py-3 shadow-2xl"
            >
              <div className="max-w-lg mx-auto flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-ink-muted">
                    {pricing.durationHours} ساعة •{' '}
                    {formatSlotRangeAr(pricing.startTimeLabel, pricing.endTimeLabel)}
                  </div>
                  <div className="text-sm font-extrabold text-brand-900">
                    {isFree ? (
                      <span className="text-turf-700">حجز مجاني (0 ج.م)</span>
                    ) : (
                      <>
                        عربون {formatMoney(pricing.depositRequired, pricing.currency)}{' '}
                        <span className="text-xs font-medium text-ink-muted">
                          (الإجمالي {formatMoney(pricing.totalAmount, pricing.currency)})
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <Button onClick={() => setMobileExpanded(true)} className="shrink-0">
                  <span>إكمال الحجز</span>
                  <ChevronUp className="w-4 h-4" aria-hidden="true" />
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
