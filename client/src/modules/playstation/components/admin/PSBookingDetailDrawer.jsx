import { useEffect, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Coins,
  Gamepad2,
  Image as ImageIcon,
  XCircle,
} from 'lucide-react';
import { Badge } from '../../../../components/ui/Badge.jsx';
import { Button } from '../../../../components/ui/Button.jsx';
import { Drawer } from '../../../../components/ui/Drawer.jsx';
import {
  formatDateAr,
  formatMoney,
  formatSlotRangeAr,
  translateBookingStatus,
} from '../../../../utils/bookingPricing.js';
import { psApi } from '../../api.js';
import { PS_UI_CONFIG } from '../../config.js';

export function PSBookingDetailDrawer({
  booking,
  consoles,
  onClose,
  onUpdated,
  onNotify,
  canReviewPayments,
  canCancelReschedule,
  canManageRefunds,
}) {
  const [busy, setBusy] = useState(false);
  const [collectMethod, setCollectMethod] = useState('CASH');
  const [collectAmount, setCollectAmount] = useState('');
  const [showReschedule, setShowReschedule] = useState(false);
  const [resConsoleId, setResConsoleId] = useState('');
  const [resDate, setResDate] = useState('');
  const [resStartTime, setResStartTime] = useState('');
  const [resDuration, setResDuration] = useState(1);
  const [resPlayMode, setResPlayMode] = useState('SINGLE');
  const [refundAmount, setRefundAmount] = useState('');

  useEffect(() => {
    if (!booking) return;
    setCollectAmount(String(booking.remainingOnSite || ''));
    setShowReschedule(false);
    setResConsoleId(booking.console?.id || booking.console?._id || '');
    setResDate(booking.date || '');
    setResStartTime(booking.startTimeLabel || '16:00');
    setResDuration(booking.durationHours || 1);
    setResPlayMode(booking.playMode || 'SINGLE');
    setRefundAmount('');
  }, [booking]);

  if (!booking) return null;

  const proofImg = booking.paymentProof?.imageUrl || booking.paymentProof?.imageDataUrl;
  const totalPaid = (booking.depositPaid || 0) + (booking.remainingPaid || 0);

  const runAction = async (fn, successMsg) => {
    setBusy(true);
    try {
      await fn();
      onNotify?.({ type: 'success', message: successMsg });
      onUpdated();
      onClose();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تنفيذ الإجراء المطلوب.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      isOpen={Boolean(booking)}
      onClose={onClose}
      title={`حجز بلايستيشن ${booking.bookingCode}`}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={booking.status === 'CONFIRMED' || booking.status === 'COMPLETED' ? 'success' : 'warning'}>
            {translateBookingStatus(booking.status)}
          </Badge>
          <Badge tone={booking.playMode === 'MULTI' ? 'warning' : 'brand'}>
            {PS_UI_CONFIG.playModeLabels[booking.playMode] || booking.playMode}
          </Badge>
          {booking.seriesCode && (
            <Badge tone="brand">
              سلسلة {booking.seriesCode} ({booking.seriesWeekIndex}/{booking.seriesTotalWeeks})
            </Badge>
          )}
        </div>

        {/* Summary Details */}
        <div className="rounded-2xl bg-app border border-line p-4 space-y-2 text-xs">
          <div className="flex justify-between">
            <span className="text-ink-muted">الجهاز</span>
            <strong className="flex items-center gap-1">
              <Gamepad2 className="w-3.5 h-3.5 text-indigo-700" />
              <span>{booking.console?.name}</span>
            </strong>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-muted">التاريخ والميعاد</span>
            <strong>
              {formatDateAr(booking.date)} • {formatSlotRangeAr(booking.startTimeLabel, booking.endTimeLabel)}
            </strong>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-muted">العميل</span>
            <strong>
              {booking.customerName} (<span dir="ltr">{booking.customerPhone}</span>)
            </strong>
          </div>
          <div className="flex justify-between pt-2 border-t border-line">
            <span className="text-ink-muted">الإجمالي</span>
            <strong>{formatMoney(booking.totalAmount, booking.currency)}</strong>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-muted">المدفوع حتى الآن</span>
            <strong className="text-emerald-700">{formatMoney(totalPaid, booking.currency)}</strong>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-muted">المتبقي في الصالة</span>
            <strong className="text-amber-800">
              {formatMoney(booking.remainingOnSite, booking.currency)}
            </strong>
          </div>
          {booking.notes && (
            <div className="pt-2 border-t border-line">
              <span className="block text-ink-muted mb-0.5">ملاحظات:</span>
              <p className="font-semibold text-ink">{booking.notes}</p>
            </div>
          )}
        </div>

        {/* Receipt Proof Image */}
        {proofImg && (
          <div className="rounded-2xl border border-line p-3 space-y-2">
            <p className="text-xs font-extrabold text-ink flex items-center gap-1.5">
              <ImageIcon className="w-4 h-4 text-indigo-700" />
              <span>صورة إيصال التحويل</span>
            </p>
            <a href={proofImg} target="_blank" rel="noopener noreferrer" className="block">
              <img
                src={proofImg}
                alt="إيصال التحويل"
                className="w-full max-h-60 object-contain rounded-xl bg-slate-950/5 border border-line"
              />
            </a>
            {booking.paymentProof?.senderPhone && (
              <p className="text-[11px] text-ink-muted">
                محوّل من: <strong dir="ltr">{booking.paymentProof.senderPhone}</strong>
              </p>
            )}
            {booking.paymentProof?.transferReference && (
              <p className="text-[11px] text-ink-muted">
                المرجع: <strong>{booking.paymentProof.transferReference}</strong>
              </p>
            )}
          </div>
        )}

        {/* Review Payment Actions */}
        {canReviewPayments &&
          ['PENDING_ADMIN_REVIEW', 'PENDING_PAYMENT'].includes(booking.status) && (
            <div className="grid grid-cols-2 gap-2">
              <Button
                disabled={busy}
                className="bg-emerald-700 hover:bg-emerald-800"
                onClick={() =>
                  runAction(
                    () =>
                      psApi.updateBookingStatus(booking.id, {
                        status: 'CONFIRMED',
                        depositPaid: booking.depositRequired,
                        paymentMethod: 'WALLET',
                        scope: booking.seriesCode ? 'UPCOMING_SERIES' : 'SINGLE',
                      }),
                    'تم تأكيد الحجز بنجاح.'
                  )
                }
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>تأكيد التحويل</span>
              </Button>

              <Button
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  runAction(
                    () =>
                      psApi.updateBookingStatus(booking.id, {
                        status: 'REJECTED',
                        cancelReason: 'تم رفض التحويل من لوحة الإدارة',
                        scope: booking.seriesCode ? 'UPCOMING_SERIES' : 'SINGLE',
                      }),
                    'تم رفض التحويل وتحرير الجهاز.'
                  )
                }
              >
                <XCircle className="w-4 h-4 text-red-600" />
                <span>رفض التحويل</span>
              </Button>
            </div>
          )}

        {/* Collect Remaining */}
        {canReviewPayments &&
          booking.status === 'CONFIRMED' &&
          Number(booking.remainingOnSite) > 0 && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
              <h4 className="text-xs font-extrabold text-emerald-950 flex items-center gap-1.5">
                <Coins className="w-4 h-4 text-emerald-700" />
                <span>تحصيل المتبقي في الصالة</span>
              </h4>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min="1"
                  max={booking.remainingOnSite}
                  value={collectAmount}
                  onChange={(e) => setCollectAmount(e.target.value)}
                  className="min-h-10 px-3 rounded-xl border border-line bg-white text-xs font-bold"
                />
                <select
                  value={collectMethod}
                  onChange={(e) => setCollectMethod(e.target.value)}
                  className="min-h-10 px-2 rounded-xl border border-line bg-white text-xs font-semibold"
                >
                  <option value="CASH">كاش</option>
                  <option value="WALLET">محفظة</option>
                  <option value="INSTAPAY">إنستاباي</option>
                  <option value="CARD">بطاقة</option>
                </select>
              </div>
              <Button
                size="sm"
                className="w-full bg-emerald-700 hover:bg-emerald-800"
                disabled={busy}
                onClick={() =>
                  runAction(
                    () =>
                      psApi.collectRemaining(booking.id, {
                        amount: Number(collectAmount),
                        paymentMethod: collectMethod,
                      }),
                    'تم تحصيل المتبقي وتسجيله في السجل المالي.'
                  )
                }
              >
                تسجيل التحصيل الآن
              </Button>
            </div>
          )}

        {/* Reschedule Section */}
        {canCancelReschedule && !['CANCELLED', 'REJECTED', 'EXPIRED', 'NO_SHOW', 'COMPLETED'].includes(booking.status) && (
          <div className="rounded-2xl border border-line p-4 space-y-3">
            <button
              type="button"
              onClick={() => setShowReschedule((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-extrabold text-indigo-900 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <CalendarClock className="w-4 h-4 text-indigo-700" />
                <span>تغيير الجهاز / الميعاد / وضع اللعب</span>
              </span>
              <span>{showReschedule ? 'إغلاق' : 'فتح'}</span>
            </button>

            {showReschedule && (
              <div className="space-y-2.5 pt-2 border-t border-line">
                <select
                  value={resConsoleId}
                  onChange={(e) => setResConsoleId(e.target.value)}
                  className="w-full min-h-10 px-3 rounded-xl border border-line text-xs font-semibold"
                >
                  {consoles.map((c) => (
                    <option key={c.id} value={c.id}>
                      #{c.consoleNumber} — {c.name}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={resDate}
                    onChange={(e) => setResDate(e.target.value)}
                    className="min-h-10 px-2.5 rounded-xl border border-line text-xs font-semibold"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    value={resStartTime}
                    onChange={(e) => setResStartTime(e.target.value)}
                    placeholder="16:00"
                    className="min-h-10 px-2.5 rounded-xl border border-line text-xs font-bold"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min="1"
                    max="12"
                    value={resDuration}
                    onChange={(e) => setResDuration(Number(e.target.value))}
                    className="min-h-10 px-2.5 rounded-xl border border-line text-xs font-bold"
                  />
                  <select
                    value={resPlayMode}
                    onChange={(e) => setResPlayMode(e.target.value)}
                    className="min-h-10 px-2.5 rounded-xl border border-line text-xs font-semibold"
                  >
                    <option value="SINGLE">سنجل</option>
                    <option value="MULTI">مالتي</option>
                  </select>
                </div>
                <Button
                  size="sm"
                  className="w-full bg-indigo-700 hover:bg-indigo-800"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () =>
                        psApi.rescheduleBooking(booking.id, {
                          consoleId: resConsoleId,
                          date: resDate,
                          startTime: resStartTime,
                          durationHours: resDuration,
                          playMode: resPlayMode,
                        }),
                      'تم تعديل ميعاد/جهاز الحجز بنجاح.'
                    )
                  }
                >
                  حفظ التعديل
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Status Terminal Actions */}
        {canCancelReschedule && booking.status === 'CONFIRMED' && (
          <div className="grid grid-cols-3 gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                runAction(
                  () => psApi.updateBookingStatus(booking.id, { status: 'COMPLETED' }),
                  'تم تسجيل الحجز كمكتمل.'
                )
              }
            >
              مكتمل
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                runAction(
                  () => psApi.updateBookingStatus(booking.id, { status: 'NO_SHOW' }),
                  'تم تسجيل عدم حضور العميل وتحرير الجهاز.'
                )
              }
            >
              لم يحضر
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                runAction(
                  () =>
                    psApi.updateBookingStatus(booking.id, {
                      status: 'CANCELLED',
                      cancelReason: 'إلغاء من لوحة الإدارة',
                    }),
                  'تم إلغاء الحجز وتحرير الجهاز.'
                )
              }
            >
              إلغاء الحجز
            </Button>
          </div>
        )}

        {/* Refund Box */}
        {canManageRefunds && totalPaid > 0 && (
          <div className="rounded-2xl border border-red-200 bg-red-50/40 p-3.5 space-y-2">
            <span className="block text-xs font-extrabold text-red-900">تسجيل استرداد مالي (Refund)</span>
            <div className="flex gap-2">
              <input
                type="number"
                min="1"
                max={totalPaid}
                placeholder={`حتى ${totalPaid}`}
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                className="flex-1 min-h-10 px-3 rounded-xl border border-line bg-white text-xs font-bold"
              />
              <Button
                size="sm"
                variant="secondary"
                disabled={busy || !refundAmount}
                onClick={() =>
                  runAction(
                    () =>
                      psApi.recordRefund({
                        bookingId: booking.id,
                        amount: Number(refundAmount),
                        paymentMethod: 'CASH',
                      }),
                    'تم تسجيل الاسترداد في السجل المالي.'
                  )
                }
              >
                تسجيل استرداد
              </Button>
            </div>
          </div>
        )}
      </div>
    </Drawer>
  );
}
