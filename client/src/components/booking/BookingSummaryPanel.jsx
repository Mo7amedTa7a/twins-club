import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Award,
  CalendarClock,
  ChevronUp,
  Gift,
  Repeat,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {
  formatDateAr,
  formatHourAr,
  formatMoney,
  formatSlotRangeAr,
} from '../../utils/bookingPricing.js';
import { Link } from 'react-router-dom';
import { Button } from '../ui/Button.jsx';

export function BookingSummaryPanel({
  pitch,
  dateStr,
  selectedSlots = [],
  pricing,
  platformSettings,
  availableRewards = [],
  selectedRewardCode = '',
  onSelectRewardCode,
  repeatWeeks = 1,
  onChangeRepeatWeeks,
  recurringPreview = null,
  isLoadingPreview = false,
  previewError = null,
  user,
  isSubmitting,
  onSubmit,
  onClearSelection,
}) {
  const [notes, setNotes] = useState('');
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (!pricing || isSubmitting) return;

    await onSubmit({
      customerName: user?.name || undefined,
      customerPhone: user?.phone || undefined,
      notes: notes.trim() || undefined,
      rewardCode: selectedRewardCode || undefined,
    });
  };

  const canRedeemFree = availableRewards.length > 0 && selectedSlots.length === 1;
  const isFree = Boolean(pricing?.isFreeReward);
  const isRecurringMode = !isFree && repeatWeeks > 1;
  const previewSummary = recurringPreview?.summary || null;
  const occurrences = recurringPreview?.occurrences || [];
  const recurringReady = Boolean(isRecurringMode && previewSummary?.canBookRecurring);
  const recurringBlockedInsufficientWeeks = Boolean(
    isRecurringMode && !isLoadingPreview && previewSummary && !previewSummary.canBookRecurring
  );

  const effectiveTotalAmount = recurringReady ? previewSummary.totalAmount : pricing?.totalAmount || 0;
  const effectiveDepositRequired = recurringReady
    ? previewSummary.depositRequired
    : pricing?.depositRequired || 0;
  const effectiveRemainingOnSite = recurringReady
    ? previewSummary.remainingOnSite
    : pricing?.remainingOnSite || 0;
  const effectivePitchSubtotal = recurringReady
    ? previewSummary.pitchSubtotal
    : pricing?.pitchSubtotal || 0;
  const effectivePlatformFee = recurringReady
    ? previewSummary.platformFee
    : pricing?.platformFee || 0;

  const estimatedPoints = recurringReady
    ? previewSummary.estimatedPoints
    : (pricing?.durationHours || 0) * (platformSettings?.pointsPerBooking || 0);

  const showAddedFee =
    !isFree &&
    effectivePlatformFee > 0 &&
    pricing?.platformFeeMode === 'ADDED_TO_CUSTOMER';

  const submitDisabled =
    isSubmitting || (isRecurringMode && (isLoadingPreview || !recurringReady || Boolean(previewError)));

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

            {/* Recurring Weekly Mode Switcher (This week only vs 2-4 weeks recurring) */}
            {!isFree && (
              <div className="rounded-2xl border border-brand-600/25 bg-surface p-3.5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-extrabold text-brand-900">
                  <Repeat className="w-4 h-4 text-brand-700 shrink-0" aria-hidden="true" />
                  <span>هل تريد الحجز لهذا الأسبوع فقط أم تثبيته أسبوعياً؟</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onChangeRepeatWeeks?.(1)}
                    className={`text-right rounded-xl border p-2.5 transition-all cursor-pointer ${
                      repeatWeeks === 1
                        ? 'bg-brand-50 border-brand-700 ring-1 ring-brand-700 text-brand-950'
                        : 'bg-app border-line text-ink-muted hover:bg-slate-100'
                    }`}
                  >
                    <span className="block text-xs font-extrabold">هذا الأسبوع فقط</span>
                    <span className="block text-[10px] opacity-85 mt-0.5">
                      يتاح الميعاد للجميع الأسبوع القادم
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onChangeRepeatWeeks?.(repeatWeeks > 1 ? repeatWeeks : 4)}
                    className={`text-right rounded-xl border p-2.5 transition-all cursor-pointer ${
                      repeatWeeks > 1
                        ? 'bg-brand-50 border-brand-700 ring-1 ring-brand-700 text-brand-950'
                        : 'bg-app border-line text-ink-muted hover:bg-slate-100'
                    }`}
                  >
                    <span className="block text-xs font-extrabold">تثبيت لأكثر من أسبوع</span>
                    <span className="block text-[10px] opacity-85 mt-0.5">
                      تكرار أسبوعي (دفع كامل مقدماً)
                    </span>
                  </button>
                </div>

                {repeatWeeks > 1 && (
                  <div className="space-y-2.5 pt-1 border-t border-line/70">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-ink-muted">عدد الأسابيع:</span>
                      <div className="flex items-center gap-1.5">
                        {[2, 3, 4].map((w) => (
                          <button
                            key={w}
                            type="button"
                            onClick={() => onChangeRepeatWeeks?.(w)}
                            className={`min-h-8 px-2.5 py-1 rounded-lg text-xs font-extrabold border transition-colors cursor-pointer ${
                              repeatWeeks === w
                                ? 'bg-brand-700 border-brand-800 text-white'
                                : 'bg-surface border-line text-ink hover:bg-slate-100'
                            }`}
                          >
                            {w} {w === 2 ? 'أسبوعان' : 'أسابيع'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {isLoadingPreview && (
                      <div className="rounded-xl bg-app border border-line p-3 text-xs text-ink-muted flex items-center gap-2">
                        <CalendarClock className="w-4 h-4 animate-spin text-brand-700" aria-hidden="true" />
                        <span>جاري فحص توفر الميعاد خلال الأسابيع القادمة...</span>
                      </div>
                    )}

                    {previewError && !isLoadingPreview && (
                      <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-xs text-red-800 font-semibold">
                        {previewError}
                      </div>
                    )}

                    {!isLoadingPreview && occurrences.length > 0 && (
                      <div className="space-y-1.5">
                        {occurrences.map((occ) => (
                          <div
                            key={occ.date}
                            className={`rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 text-xs ${
                              occ.available
                                ? 'bg-emerald-50/70 border-emerald-200 text-ink'
                                : 'bg-slate-100 border-slate-200 text-ink-muted'
                            }`}
                          >
                            <div className="min-w-0">
                              <span className="font-extrabold text-[11px] block truncate">
                                الأسبوع {occ.weekNumber}: {formatDateAr(occ.date)}
                              </span>
                              <span
                                className={`text-[10px] font-bold ${
                                  occ.available
                                    ? 'text-turf-700'
                                    : occ.status === 'PENDING_PAYMENT'
                                      ? 'text-amber-700'
                                      : 'text-red-600'
                                }`}
                              >
                                {occ.available
                                  ? 'متاح للحجز'
                                  : occ.status === 'BOOKED'
                                    ? 'محجوز مسبقاً (سيتم تخطيه)'
                                    : occ.status === 'PENDING_PAYMENT'
                                      ? 'معلّق الدفع (سيتم تخطيه)'
                                      : 'غير متاح في هذه المدة'}
                              </span>
                            </div>
                            <span
                              className={`font-extrabold shrink-0 ${
                                occ.available ? 'text-brand-900' : 'line-through opacity-60'
                              }`}
                            >
                              {formatMoney(occ.pricing.totalAmount, occ.pricing.currency)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {recurringBlockedInsufficientWeeks && (
                      <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 space-y-2 text-xs text-amber-950">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-accent-600 shrink-0 mt-0.5" aria-hidden="true" />
                          <span className="font-semibold leading-relaxed">
                            لا توجد أسابيع قادمة كافية في هذا الميعاد لتكرار الحجز (أقل من أسبوعين متاحين). يمكنك الحجز لهذا الأسبوع فقط.
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onChangeRepeatWeeks?.(1)}
                          className="w-full min-h-9 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold transition-colors cursor-pointer"
                        >
                          احجز هذا الأسبوع فقط بدلاً من التكرار
                        </button>
                      </div>
                    )}
                  </div>
                )}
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
                <span className="text-xs text-ink-muted">
                  {recurringReady ? 'بداية التكرار' : 'التاريخ'}
                </span>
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
              {recurringReady && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-ink-muted">الأسابيع المؤكدة بالحجز</span>
                  <span className="font-extrabold text-turf-700 text-xs">
                    {previewSummary.availableWeeksCount} أسابيع أسبوعياً
                    {previewSummary.conflictWeeksCount > 0
                      ? ` (تخطّي ${previewSummary.conflictWeeksCount})`
                      : ''}
                  </span>
                </div>
              )}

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
                        {recurringReady ? ` × ${previewSummary.availableWeeksCount} أسابيع` : ''}
                        )
                      </span>
                      <span className="font-bold text-ink">
                        {formatMoney(effectivePitchSubtotal, pricing.currency)}
                      </span>
                    </div>

                    {showAddedFee && (
                      <div className="flex items-center justify-between text-xs text-ink-muted">
                        <span>رسوم خدمة الموقع</span>
                        <span className="font-bold text-brand-700">
                          +{formatMoney(effectivePlatformFee, pricing.currency)}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-xs text-ink-muted pt-1 border-t border-line/60">
                      <span className="font-bold text-ink">الإجمالي الكلي</span>
                      <span className="font-extrabold text-ink text-sm">
                        {formatMoney(effectiveTotalAmount, pricing.currency)}
                      </span>
                    </div>
                  </>
                )}

                <div
                  className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between text-white ${isFree ? 'bg-turf-700' : 'bg-brand-700'
                    }`}
                >
                  <span className="text-xs font-bold text-white/90">
                    {isFree
                      ? 'حجز مجاني بمكافأة النقاط'
                      : recurringReady
                        ? 'المطلوب دفعه الآن (كامل الأسابيع مقدماً)'
                        : 'العربون المطلوب الآن'}
                  </span>
                  <motion.span
                    key={effectiveDepositRequired}
                    initial={{ scale: 1.08 }}
                    animate={{ scale: 1 }}
                    className="text-base font-extrabold"
                  >
                    {formatMoney(effectiveDepositRequired, pricing.currency)}
                  </motion.span>
                </div>

                {!isFree && (
                  <div
                    className={`flex items-center justify-between text-xs rounded-xl px-3 py-2 border ${
                      recurringReady
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                        : 'bg-amber-50 border-amber-200 text-amber-950'
                    }`}
                  >
                    <span className="font-medium">المتبقي عند الوصول للنادي</span>
                    <span className="font-extrabold">
                      {recurringReady
                        ? `${formatMoney(0, pricing.currency)} (مدفوع مقدماً)`
                        : formatMoney(effectiveRemainingOnSite, pricing.currency)}
                    </span>
                  </div>
                )}

                {!isFree && platformSettings?.loyaltyEnabled && (
                  user ? (
                    <div className="flex items-center justify-between text-[11px] bg-emerald-50/70 border border-emerald-200/70 rounded-xl px-3 py-1.5 text-turf-700 font-bold">
                      <span className="inline-flex items-center gap-1">
                        <Award className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          نقاط ستربحها عند التأكيد ({pricing.durationHours} س ×{' '}
                          {platformSettings.pointsPerBooking}
                          {recurringReady ? ` × ${previewSummary.availableWeeksCount} أسابيع` : ''})
                        </span>
                      </span>
                      <span>+{estimatedPoints} نقطة</span>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-amber-50/90 border border-amber-300 px-3 py-2 text-[11px] space-y-1 text-amber-950">
                      <div className="flex items-center justify-between font-extrabold">
                        <span className="inline-flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 text-accent-600 shrink-0" aria-hidden="true" />
                          <span>بدون تسجيل دخول: 0 نقطة</span>
                        </span>
                        <span className="text-red-700 font-extrabold">لا تُحتسب نقاط</span>
                      </div>
                      <p className="text-[11px] text-amber-900 leading-relaxed">
                        يجب إنشاء حساب وتسجيل الدخول على الموقع لاحتساب{' '}
                        <strong>+{estimatedPoints} نقطة</strong> لهذا الحجز.
                      </p>
                      <Link
                        to="/login"
                        className="inline-block font-extrabold text-brand-800 hover:underline"
                      >
                        سجّل دخولك أو أنشئ حساباً الآن ←
                      </Link>
                    </div>
                  )
                )}
              </div>
            </div>

            {/* Checkout Step Action */}
            <form onSubmit={handleFormSubmit} noValidate className="space-y-3.5">
              {!isFree && (
                <div className="rounded-xl bg-brand-50/75 border border-brand-600/20 p-3 flex items-start gap-2.5 text-xs text-brand-950">
                  <Wallet className="w-4 h-4 text-brand-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="leading-relaxed">
                    عند الضغط سيتم قفل الساعات باسمك لمدة <strong>10 دقائق</strong> ونقلك لصفحة الدفع برقم الكاش ورفع صورة الإيصال.
                  </p>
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
              </div>

              <Button
                type="submit"
                size="lg"
                variant={isFree ? 'success' : 'primary'}
                disabled={submitDisabled}
                className="w-full"
              >
                <span>
                  {isSubmitting
                    ? 'جاري تأمين الميعاد...'
                    : isFree
                      ? 'تأكيد الحجز المجاني الآن (0 ج.م)'
                      : recurringReady
                        ? `تثبيت ${previewSummary.availableWeeksCount} أسابيع والدفع كاش - ${formatMoney(effectiveDepositRequired, pricing.currency)}`
                        : `تثبيت الحجز والدفع - عربون ${formatMoney(effectiveDepositRequired, pricing.currency)}`}
                </span>
              </Button>

              <p className="text-[11px] text-ink-muted flex items-center justify-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-turf-700 shrink-0" aria-hidden="true" />
                <span>
                  {isFree
                    ? 'سيتم تأكيد ساعتك المجانية فوراً بقسيمة النقاط'
                    : recurringReady
                      ? 'يتم إغلاق الأسابيع المتاحة لك لمدة 10 دقائق لإتمام التحويل ورفع الإيصال'
                      : 'يتم إغلاق الساعات لباقي اللاعبين لمدة 10 دقائق لحين رفع صورة التحويل'}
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
                    {pricing.durationHours} ساعة
                    {recurringReady ? ` × ${previewSummary.availableWeeksCount} أسابيع` : ''} •{' '}
                    {formatSlotRangeAr(pricing.startTimeLabel, pricing.endTimeLabel)}
                  </div>
                  <div className="text-sm font-extrabold text-brand-900">
                    {isFree ? (
                      <span className="text-turf-700">حجز مجاني (0 ج.م)</span>
                    ) : recurringReady ? (
                      <span>
                        دفع كامل {formatMoney(effectiveDepositRequired, pricing.currency)}
                      </span>
                    ) : (
                      <>
                        عربون {formatMoney(effectiveDepositRequired, pricing.currency)}{' '}
                        <span className="text-xs font-medium text-ink-muted">
                          (الإجمالي {formatMoney(effectiveTotalAmount, pricing.currency)})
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
