import { useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  Phone,
  UserX,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api.js';
import {
  formatDateAr,
  formatMoney,
  formatSlotRangeAr,
  translateBookingSource,
  translateBookingStatus,
} from '../../utils/bookingPricing.js';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';
import { Drawer } from '../ui/Drawer.jsx';

export function BookingDetailDrawer({ booking, onClose, onUpdated, onNotify }) {
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [isBusy, setIsBusy] = useState(false);

  if (!booking) return null;

  const isPending = booking.status === 'PENDING_PAYMENT';
  const isConfirmed = booking.status === 'CONFIRMED';
  const isTerminal = ['CANCELLED', 'NO_SHOW', 'EXPIRED', 'COMPLETED'].includes(booking.status);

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
                : booking.status === 'PENDING_PAYMENT'
                  ? 'warning'
                  : 'danger'
            }
          >
            {translateBookingStatus(booking.status)}
          </Badge>
          <Badge tone="brand">{translateBookingSource(booking.source)}</Badge>
        </div>

        {/* Customer & Time Info */}
        <div className="rounded-xl border border-line bg-app p-4 space-y-2.5 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-ink-muted">العميل</span>
            <span className="font-bold text-ink">{booking.customerName}</span>
          </div>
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
        {!isTerminal && (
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

            {isPending && (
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
                      }),
                    'تم تأكيد الحجز وتسجيل العربون في السجل المالي.'
                  )
                }
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>
                  تأكيد الحجز واستلام العربون ({formatMoney(booking.depositRequired, booking.currency)})
                </span>
              </Button>
            )}

            {isConfirmed && booking.remainingOnSite > 0 && (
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

            {isConfirmed && (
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

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <Button
                variant="secondary"
                disabled={isBusy}
                onClick={() =>
                  runAction(
                    () =>
                      api.patch(`/bookings/admin/${booking.id}/status`, {
                        status: 'NO_SHOW',
                        cancelReason: 'العميل لم يحضر',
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
                        cancelReason: 'إلغاء من الإدارة',
                      }),
                    'تم إلغاء الحجز وتحرير الساعات.'
                  )
                }
              >
                <XCircle className="w-4 h-4" aria-hidden="true" />
                <span>إلغاء الحجز</span>
              </Button>
            </div>
          </div>
        )}
      </div>
    </Drawer>
  );
}
