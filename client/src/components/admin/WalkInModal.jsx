import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { formatDateAr, formatHourAr } from '../../utils/bookingPricing.js';
import { Button } from '../ui/Button.jsx';
import { Modal } from '../ui/Modal.jsx';

const PHONE_REGEX = /^\+?[0-9]{8,15}$/;

export function WalkInModal({ prefill, onClose, onCreated, onNotify }) {
  const [durationHours, setDurationHours] = useState(1);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [source, setSource] = useState('ADMIN_WALK_IN');
  const [depositPaid, setDepositPaid] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (prefill) {
      setDurationHours(1);
      setCustomerName('');
      setCustomerPhone('');
      setSource('ADMIN_WALK_IN');
      setDepositPaid('0');
      setPaymentMethod('CASH');
      setNotes('');
      setErrors({});
    }
  }, [prefill]);

  if (!prefill) return null;

  const { pitch, date, startTime } = prefill;
  const maxHours = pitch?.maxBookingHours || 4;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim().replace(/[\s-]+/g, '');
    const depNum = Number(depositPaid || 0);
    const nextErrors = {};

    if (cleanName.length < 2 || cleanName.length > 60) {
      nextErrors.customerName = 'يرجى إدخال اسم العميل (حرفين على الأقل).';
    }
    if (!PHONE_REGEX.test(cleanPhone)) {
      nextErrors.customerPhone = 'يرجى إدخال رقم هاتف صحيح (8-15 رقماً).';
    }
    if (Number.isNaN(depNum) || depNum < 0) {
      nextErrors.depositPaid = 'مبلغ العربون غير صحيح.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      const payload = {
        pitchId: pitch.id,
        date,
        startTime,
        durationHours: Number(durationHours),
        customerName: cleanName,
        customerPhone: cleanPhone,
        source,
        depositPaid: depNum,
        paymentMethod,
      };
      if (notes.trim()) payload.notes = notes.trim();

      const res = await api.post('/bookings/admin/manual', payload);
      onNotify?.({
        type: 'success',
        message: `تم تأكيد الحجز اليدوي بنجاح (${res.data?.data?.booking?.bookingCode}).`,
      });
      onCreated();
      onClose();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر إنشاء الحجز اليدوي.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(prefill)}
      onClose={onClose}
      title="إضافة حجز مباشر / هاتفي"
      subtitle={`${pitch?.name} • ${formatDateAr(date)} • يبدأ ${formatHourAr(startTime)}`}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="walkin-duration" className="block text-xs font-bold text-ink mb-1">
              المدة (بالساعات)
            </label>
            <select
              id="walkin-duration"
              value={durationHours}
              onChange={(e) => setDurationHours(Number(e.target.value))}
              className="w-full min-h-11 px-3 rounded-lg border border-line bg-surface text-sm"
            >
              {Array.from({ length: maxHours }, (_, i) => i + 1).map((h) => (
                <option key={h} value={h}>
                  {h === 1 ? 'ساعة واحدة' : h === 2 ? 'ساعتان' : `${h} ساعات`}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="walkin-source" className="block text-xs font-bold text-ink mb-1">
              مصدر الحجز
            </label>
            <select
              id="walkin-source"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              className="w-full min-h-11 px-3 rounded-lg border border-line bg-surface text-sm"
            >
              <option value="ADMIN_WALK_IN">حضور مباشر (Walk-in)</option>
              <option value="PHONE">حجز هاتفي</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="walkin-name" className="block text-xs font-bold text-ink mb-1">
            اسم العميل
          </label>
          <input
            id="walkin-name"
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="مثال: كابتن كريم"
            className="w-full min-h-11 px-3 rounded-lg border border-line bg-surface text-sm"
          />
          {errors.customerName && (
            <p className="text-xs text-red-600 mt-1">{errors.customerName}</p>
          )}
        </div>

        <div>
          <label htmlFor="walkin-phone" className="block text-xs font-bold text-ink mb-1">
            رقم الهاتف
          </label>
          <input
            id="walkin-phone"
            type="tel"
            dir="ltr"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder="01012345678"
            className="w-full min-h-11 px-3 text-right rounded-lg border border-line bg-surface text-sm"
          />
          {errors.customerPhone && (
            <p className="text-xs text-red-600 mt-1">{errors.customerPhone}</p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="walkin-deposit" className="block text-xs font-bold text-ink mb-1">
              العربون المدفوع الآن
            </label>
            <input
              id="walkin-deposit"
              type="number"
              min="0"
              step="1"
              value={depositPaid}
              onChange={(e) => setDepositPaid(e.target.value)}
              className="w-full min-h-11 px-3 rounded-lg border border-line bg-surface text-sm"
            />
            {errors.depositPaid && (
              <p className="text-xs text-red-600 mt-1">{errors.depositPaid}</p>
            )}
          </div>

          <div>
            <label htmlFor="walkin-method" className="block text-xs font-bold text-ink mb-1">
              طريقة الدفع
            </label>
            <select
              id="walkin-method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full min-h-11 px-3 rounded-lg border border-line bg-surface text-sm"
            >
              <option value="CASH">كاش</option>
              <option value="INSTAPAY">إنستا باي</option>
              <option value="WALLET">محفظة إلكترونية</option>
              <option value="CARD">بطاقة</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="walkin-notes" className="block text-xs font-bold text-ink mb-1">
            ملاحظات (اختياري)
          </label>
          <input
            id="walkin-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full min-h-11 px-3 rounded-lg border border-line bg-surface text-sm"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            إلغاء
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'جاري التأكيد...' : 'تأكيد الحجز فوراً'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
