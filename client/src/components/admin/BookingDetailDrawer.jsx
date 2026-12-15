import { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  CalendarClock,
  CheckCircle2,
  Phone,
  Repeat,
  UserX,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api.js';
import {
  formatDateAr,
  formatHourAr,
  formatMoney,
  formatSlotRangeAr,
  translateBookingSource,
  translateBookingStatus,
} from '../../utils/bookingPricing.js';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';
import { Drawer } from '../ui/Drawer.jsx';

export function BookingDetailDrawer({
  booking,
  pitches = [],
  onClose,
  onUpdated,
  onNotify,
  canReviewPayments = true,
  canCancelReschedule = true,
}) {
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [cancelReason, setCancelReason] = useState('');
  const [refundCollected, setRefundCollected] = useState(false);
  const [showReschedule, setShowReschedule] = useState(false);
  const [reschedulePitchId, setReschedulePitchId] = useState('');
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleStartTime, setRescheduleStartTime] = useState('');
  const [rescheduleDuration, setRescheduleDuration] = useState(1);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (!booking) return;
    setPaymentMethod(booking.paymentMethod || 'CASH');
    setCancelReason('');
    setRefundCollected((booking.depositPaid || 0) + (booking.remainingPaid || 0) > 0);
    setShowReschedule(false);
    setReschedulePitchId(booking.pitch?.id || booking.pitch?._id || '');
    setRescheduleDate(booking.date || '');
    setRescheduleStartTime(booking.startTimeLabel || '18:00');
    setRescheduleDuration(booking.durationHours || 1);
  }, [booking]);

  const targetPitch = useMemo(
    () => pitches.find((p) => p.id === reschedulePitchId) || booking?.pitch || null,
    [pitches, reschedulePitchId, booking]
  );

  const hourOptions = useMemo(() => {
    const open = targetPitch?.openHour ?? 8;
    const close = targetPitch?.closeHour ?? 26;
    const list = [];
    for (let h = open; h < close; h += 1) {
      const clock = ((h % 24) + 24) % 24;
      const val = `${String(clock).padStart(2, '0')}:00`;
      list.push({
        value: val,
        label: `${formatHourAr(val)}${h >= 24 ? ' (اليوم التالي)' : ''}`,
      });
    }
    return list;
  }, [targetPitch]);

  if (!booking) return null;

  const isPending =
    booking.status === 'PENDING_PAYMENT' ||
    booking.status === 'PENDING_ADMIN_REVIEW' ||
    booking.status === 'DRAFT_LOCKED';
  const isAwaitingReview = booking.status === 'PENDING_ADMIN_REVIEW';
  const isConfirmed = booking.status === 'CONFIRMED';
  const isTerminal = ['CANCELLED', 'NO_SHOW', 'EXPIRED', 'COMPLETED', 'REJECTED'].includes(
    booking.status
  );
  const paidTotal = (booking.depositPaid || 0) + (booking.remainingPaid || 0);

  const runAction = async (fn, successMsg) => {
    setIsBusy(true);
    try {
      await fn();
      onNotify?.({ type: 'success', message: successMsg });
      onUpdated();
      onClose();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تنفيذ الإجراء.',
      });
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Drawer
      isOpen={Boolean(booking)}
      onClose={onClose}
      title={`تفاصيل الحجز ${booking.bookingCode}`}
      subtitle={`${booking.pitch?.name || ''} • ${formatDateAr(booking.date)}`}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            tone={
              booking.status === 'CONFIRMED' || booking.status === 'COMPLETED'
                ? 'success'
                : isPending
                  ? 'warning'
                  : 'danger'
            }
          >
            {translateBookingStatus(booking.status)}
          </Badge>
          <Badge tone="brand">{translateBookingSource(booking.source)}</Badge>
          {booking.isRecurring && (
            <Badge tone="brand">
              <Repeat className="w-3 h-3" aria-hidden="true" /> أسبوع {booking.seriesWeekIndex} من{' '}
              {booking.seriesTotalWeeks} ({booking.seriesCode})
            </Badge>
          )}
          {booking.isFullPrepayment && <Badge tone="success">دفع كامل مقدماً</Badge>}
        </div>

        {/* Customer & Time Info */}
        <div className="rounded-xl border border-line bg-app p-4 space-y-2.5 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-ink-muted">العميل</span>
            <span className="font-bold text-ink">
              {booking.customerName || 'بانتظار استكمال البيانات'}
            </span>
          </div>
          {booking.customerPhone && (
            <div className="flex items-center justify-between">
              <span className="text-ink-muted">الهاتف</span>
              <a
                href={`tel:${booking.customerPhone}`}
                dir="ltr"
                className="inline-flex items-center gap-1 font-bold text-brand-700 hover:underline"
              >
                <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{booking.customerPhone}</span>
              </a>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-ink-muted">الميعاد</span>
            <span className="font-bold text-ink">
              {formatSlotRangeAr(booking.startTimeLabel, booking.endTimeLabel)} ({booking.durationHours} س)
            </span>
          </div>
          {booking.notes && (
            <div className="pt-2 border-t border-line text-xs text-ink-muted">
              <strong className="text-ink">ملاحظات: </strong>
              {booking.notes}
            </div>
          )}
        </div>

        {/* Uploaded Cash Payment Proof Preview */}
        {(booking.paymentProof?.imageUrl || booking.paymentProof?.imageDataUrl) && (
          <div className="rounded-xl border border-amber-300 bg-amber-50/50 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-extrabold text-amber-950">
              <span>صورة إيصال التحويل الكاش</span>
              {booking.paymentProof.cashNumberUsed && (
                <span dir="ltr">إلى: {booking.paymentProof.cashNumberUsed}</span>
              )}
            </div>
            <img
              src={booking.paymentProof.imageUrl || booking.paymentProof.imageDataUrl}
              alt={`إيصال ${booking.bookingCode}`}
              className="max-h-60 w-full rounded-xl border border-line bg-white object-contain"
            />
            {booking.paymentProof.imageUrl && (
              <a
                href={booking.paymentProof.imageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block text-xs font-extrabold text-brand-700 hover:underline"
              >
                فتح الصورة الأصلية ↗
              </a>
            )}
            {(booking.paymentProof.senderPhone || booking.paymentProof.transferReference) && (
              <div className="flex flex-wrap gap-3 text-xs text-ink-muted">
                {booking.paymentProof.senderPhone && (
                  <span>
                    رقم المحوّل: <strong dir="ltr">{booking.paymentProof.senderPhone}</strong>
                  </span>
                )}
                {booking.paymentProof.transferReference && (
                  <span>
                    المرجع: <strong>{booking.paymentProof.transferReference}</strong>
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Financial Breakdown */}
        <div className="rounded-xl border border-line p-4 space-y-2 text-sm">
          <div className="flex justify-between text-ink-muted">
            <span>إجمالي الحجز</span>
            <span className="font-bold text-ink">
              {formatMoney(booking.totalAmount, booking.currency)}
            </span>
          </div>
          <div className="flex justify-between text-ink-muted">
            <span>العربون المدفوع</span>
            <span className="font-semibold text-turf-700">
              {formatMoney(booking.depositPaid, booking.currency)}
            </span>
          </div>
          <div className="flex justify-between text-ink-muted">
            <span>المتبقي المحصّل</span>
            <span className="font-semibold text-turf-700">
              {formatMoney(booking.remainingPaid, booking.currency)}
            </span>
          </div>
          <div className="flex justify-between pt-2 border-t border-line">
            <span className="font-bold text-ink">المتبقي عند الوصول</span>
            <span
              className={`font-bold text-base ${
                booking.remainingOnSite > 0 ? 'text-accent-600' : 'text-turf-700'
              }`}
            >
              {formatMoney(booking.remainingOnSite, booking.currency)}
            </span>
          </div>
        </div>

        {/* Operational Actions */}
        {!isTerminal && (canReviewPayments || canCancelReschedule) && (
          <div className="space-y-3 pt-2 border-t border-line">
            <div>
              <label htmlFor="drawer-method" className="block text-xs font-bold text-ink mb-1">
                طريقة التحصيل
              </label>
              <select
                id="drawer-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full min-h-11 px-3 rounded-lg border border-line bg-surface text-sm"
              >
                <option value="CASH">كاش في النادي</option>
                <option value="INSTAPAY">إنستا باي</option>
                <option value="WALLET">محفظة إلكترونية</option>
                <option value="CARD">بطاقة</option>
              </select>
            </div>

            {isPending && canReviewPayments && (
              <div className="space-y-2">
                <Button
                  variant="primary"
                  className="w-full"
                  disabled={isBusy}
                  onClick={() =>
                    runAction(
                      () =>
                        api.patch(`/bookings/admin/${booking.id}/status`, {
                          status: 'CONFIRMED',
                          depositPaid: booking.depositRequired,
                          paymentMethod,
                          scope: 'SINGLE',
                        }),
                      'تم تأكيد الحجز وتسجيل العربون في السجل المالي.'
                    )
                  }
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isAwaitingReview
                      ? `تأكيد وصول التحويل وتثبيت الحجز (${formatMoney(booking.depositRequired, booking.currency)})`
                      : `تأكيد هذا الأسبوع واستلام (${formatMoney(booking.depositRequired, booking.currency)})`}
                  </span>
                </Button>
                {isAwaitingReview && (
                  <Button
                    variant="danger"
                    className="w-full"
                    disabled={isBusy}
                    onClick={() =>
                      runAction(
                        () =>
                          api.patch(`/bookings/admin/${booking.id}/status`, {
                            status: 'REJECTED',
                            cancelReason:
                              cancelReason.trim() || 'رفض إيصال التحويل الكاش — لم يصل المبلغ',
                            scope: booking.isRecurring ? 'UPCOMING_SERIES' : 'SINGLE',
                          }),
                        'تم رفض التحويل وتحرير الميعاد للجميع.'
                      )
                    }
                  >
                    <XCircle className="w-4 h-4" aria-hidden="true" />
                    <span>رفض التحويل وتحرير الميعاد</span>
                  </Button>
                )}
                {booking.isRecurring && booking.seriesCode && (
                  <Button
                    variant="secondary"
                    className="w-full"
                    disabled={isBusy}
                    onClick={() =>
                      runAction(
                        () =>
                          api.patch(`/bookings/admin/${booking.id}/status`, {
                            status: 'CONFIRMED',
                            paymentMethod,
                            scope: 'UPCOMING_SERIES',
                          }),
                        'تم تأكيد جميع الأسابيع المعلّقة في السلسلة وتسجيلها مالياً.'
                      )
                    }
                  >
                    <Repeat className="w-4 h-4 text-brand-700" aria-hidden="true" />
                    <span>تأكيد كل الأسابيع المعلّقة في السلسلة</span>
                  </Button>
                )}
              </div>
            )}

            {isConfirmed && canReviewPayments && booking.remainingOnSite > 0 && (
              <Button
                variant="success"
                className="w-full"
                disabled={isBusy}
                onClick={() =>
                  runAction(
                    () =>
                      api.post(`/bookings/admin/${booking.id}/collect-remaining`, {
                        paymentMethod,
                        markCompleted: false,
                      }),
                    'تم تحصيل المبلغ المتبقي وتسجيله في السجل المالي.'
                  )
                }
              >
                <Banknote className="w-4 h-4" aria-hidden="true" />
                <span>
                  تحصيل المتبقي الآن ({formatMoney(booking.remainingOnSite, booking.currency)})
                </span>
              </Button>
            )}

            {isConfirmed && canReviewPayments && (
              <Button
                variant="secondary"
                className="w-full"
                disabled={isBusy}
                onClick={() =>
                  runAction(
                    () =>
                      api.patch(`/bookings/admin/${booking.id}/status`, {
                        status: 'COMPLETED',
                      }),
                    'تم تسجيل الحجز كمكتمل.'
                  )
                }
              >
                <CheckCircle2 className="w-4 h-4 text-turf-700" aria-hidden="true" />
                <span>إغلاق الحجز كمكتمل</span>
              </Button>
            )}

            {canCancelReschedule && (
              <>
            <div className="rounded-xl border border-line bg-app/70 p-3 space-y-2.5">
              <button
                type="button"
                onClick={() => setShowReschedule((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-extrabold text-brand-900 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClock className="w-4 h-4 text-brand-700" aria-hidden="true" />
                  <span>تعديل / نقل ميعاد الحجز</span>
                </span>
                <span className="text-brand-700">{showReschedule ? 'إغلاق' : 'فتح'}</span>
              </button>

              {showReschedule && (
                <div className="space-y-2.5 pt-2 border-t border-line">
                  {pitches.length > 0 && (
                    <div>
                      <label htmlFor="resched-pitch" className="block text-[11px] font-bold text-ink-muted mb-1">
                        الملعب
                      </label>
                      <select
                        id="resched-pitch"
                        value={reschedulePitchId}
                        onChange={(e) => setReschedulePitchId(e.target.value)}
                        className="w-full min-h-10 px-2.5 rounded-lg border border-line bg-surface text-xs font-bold"
                      >
                        {pitches.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.type})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="resched-date" className="block text-[11px] font-bold text-ink-muted mb-1">
                        التاريخ الجديد
                      </label>
                      <input
                        id="resched-date"
                        type="date"
                        value={rescheduleDate}
                        onChange={(e) => setRescheduleDate(e.target.value)}
                        className="w-full min-h-10 px-2 rounded-lg border border-line bg-surface text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label htmlFor="resched-start" className="block text-[11px] font-bold text-ink-muted mb-1">
                        ساعة البداية
                      </label>
                      <select
                        id="resched-start"
                        value={rescheduleStartTime}
                        onChange={(e) => setRescheduleStartTime(e.target.value)}
                        className="w-full min-h-10 px-2 rounded-lg border border-line bg-surface text-xs font-bold"
                      >
                        {hourOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="resched-dur" className="block text-[11px] font-bold text-ink-muted mb-1">
                      عدد الساعات
                    </label>
                    <select
                      id="resched-dur"
                      value={rescheduleDuration}
                      onChange={(e) => setRescheduleDuration(Number(e.target.value))}
                      className="w-full min-h-10 px-2.5 rounded-lg border border-line bg-surface text-xs font-bold"
                    >
                      {Array.from({ length: targetPitch?.maxBookingHours || 4 }, (_, i) => i + 1).map((h) => (
                        <option key={h} value={h}>
                          {h === 1 ? 'ساعة واحدة' : h === 2 ? 'ساعتان' : `${h} ساعات`}
                        </option>
                      ))}
                    </select>
                  </div>

                  <Button
                    variant="primary"
                    size="sm"
                    className="w-full"
                    disabled={isBusy}
                    onClick={() =>
                      runAction(
                        () =>
                          api.patch(`/bookings/admin/${booking.id}/reschedule`, {
                            ...(reschedulePitchId ? { pitchId: reschedulePitchId } : {}),
                            date: rescheduleDate,
                            startTime: rescheduleStartTime,
                            durationHours: rescheduleDuration,
                          }),
                        'تم نقل وتعديل ميعاد الحجز بنجاح وتحرير الميعاد السابق.'
                      )
                    }
                  >
                    حفظ الميعاد الجديد
                  </Button>
                </div>
              )}
            </div>

            <div className="space-y-2.5 pt-2 border-t border-line">
              <div>
                <label htmlFor="drawer-cancel-reason" className="block text-[11px] font-bold text-ink-muted mb-1">
                  سبب الإلغاء (اختياري)
                </label>
                <input
                  id="drawer-cancel-reason"
                  type="text"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="مثال: طلب العميل / صيانة / أمطار"
                  className="w-full min-h-10 px-3 rounded-lg border border-line bg-surface text-xs"
                />
              </div>

              {paidTotal > 0 && (
                <label className="flex items-center gap-2 text-xs font-bold text-ink bg-amber-50 border border-amber-200 rounded-xl p-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={refundCollected}
                    onChange={(e) => setRefundCollected(e.target.checked)}
                    className="h-4 w-4 accent-brand-700"
                  />
                  <span>
                    تسجيل استرداد المبلغ المدفوع ({formatMoney(paidTotal, booking.currency)}) في السجل المالي تلقائياً
                  </span>
                </label>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <Button
                variant="secondary"
                disabled={isBusy}
                onClick={() =>
                  runAction(
                    () =>
                      api.patch(`/bookings/admin/${booking.id}/status`, {
                        status: 'NO_SHOW',
                        cancelReason: cancelReason.trim() || 'العميل لم يحضر',
                      }),
                    'تم تسجيل عدم حضور العميل وتحرير الملعب.'
                  )
                }
              >
                <UserX className="w-4 h-4 text-accent-600" aria-hidden="true" />
                <span>لم يحضر</span>
              </Button>

              <Button
                variant="danger"
                disabled={isBusy}
                onClick={() =>
                  runAction(
                    () =>
                      api.patch(`/bookings/admin/${booking.id}/status`, {
                        status: 'CANCELLED',
                        cancelReason: cancelReason.trim() || 'إلغاء من الإدارة',
                        paymentMethod,
                        refundCollected,
                        scope: 'SINGLE',
                      }),
                    refundCollected && paidTotal > 0
                      ? 'تم إلغاء الميعاد وتسجيل استرداد المبلغ وتحرير الساعات.'
                      : 'تم إلغاء الميعاد وتحرير الساعات للآخرين.'
                  )
                }
              >
                <XCircle className="w-4 h-4" aria-hidden="true" />
                <span>{booking.isRecurring ? 'إلغاء هذا الأسبوع' : 'إلغاء الحجز'}</span>
              </Button>
            </div>

            {booking.isRecurring && booking.seriesCode && (
              <Button
                variant="danger"
                className="w-full"
                disabled={isBusy}
                onClick={() =>
                  runAction(
                    () =>
                      api.patch(`/bookings/admin/${booking.id}/status`, {
                        status: 'CANCELLED',
                        cancelReason: cancelReason.trim() || 'إلغاء جميع الأسابيع القادمة من الإدارة',
                        paymentMethod,
                        refundCollected,
                        scope: 'UPCOMING_SERIES',
                      }),
                    'تم إلغاء جميع الأسابيع القادمة في السلسلة وتحرير الملاعب.'
                  )
                }
              >
                <Repeat className="w-4 h-4" aria-hidden="true" />
                <span>إلغاء هذا الأسبوع وكل الأسابيع القادمة في السلسلة</span>
              </Button>
            )}
              </>
            )}
          </div>
        )}
      </div>
    </Drawer>
  );
}
