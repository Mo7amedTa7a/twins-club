import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, X } from 'lucide-react';
import { api } from '../../lib/api.js';
import { formatDateAr, formatHourAr } from '../../utils/bookingPricing.js';
import { Button } from '../ui/Button.jsx';
import { Modal } from '../ui/Modal.jsx';

const PHONE_REGEX = /^\+?[0-9]{8,15}$/;
const MEMBER_CODE_REGEX = /^TCU-[A-Z0-9]{6}$/;

export function WalkInModal({ prefill, onClose, onCreated, onNotify }) {
  const [durationHours, setDurationHours] = useState(1);
  const [repeatWeeks, setRepeatWeeks] = useState(1);
  const [memberCode, setMemberCode] = useState('');
  const [resolvedMember, setResolvedMember] = useState(null);
  const [isLookingUpMember, setIsLookingUpMember] = useState(false);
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
      setRepeatWeeks(1);
      setMemberCode('');
      setResolvedMember(null);
      setIsLookingUpMember(false);
      setCustomerName('');
      setCustomerPhone('');
      setSource('ADMIN_WALK_IN');
      setDepositPaid('0');
      setPaymentMethod('CASH');
      setNotes('');
      setErrors({});
    }
  }, [prefill]);

  const lookupMember = useCallback(async (rawCode) => {
    const cleanCode = rawCode.trim().toUpperCase();
    if (!MEMBER_CODE_REGEX.test(cleanCode)) {
      setErrors((prev) => ({
        ...prev,
        memberCode: 'أدخل كود لاعب صحيح مثل TCU-ABC123.',
      }));
      return;
    }

    setIsLookingUpMember(true);
    setErrors((prev) => ({ ...prev, memberCode: undefined, customerName: undefined, customerPhone: undefined }));
    try {
      const res = await api.get(`/bookings/admin/member/${encodeURIComponent(cleanCode)}`);
      const m = res.data?.data?.member;
      if (m) {
        setResolvedMember(m);
        setCustomerName(m.name || '');
        setCustomerPhone(m.phone || '');
      }
    } catch (err) {
      setResolvedMember(null);
      setErrors((prev) => ({
        ...prev,
        memberCode: err.response?.data?.message || 'لم يتم العثور على لاعب بهذا الكود.',
      }));
    } finally {
      setIsLookingUpMember(false);
    }
  }, []);

  if (!prefill) return null;

  const { pitch, date, startTime } = prefill;
  const maxHours = pitch?.maxBookingHours || 4;

  const handleMemberCodeChange = (val) => {
    const upper = val.toUpperCase();
    setMemberCode(upper);
    setResolvedMember(null);
    setErrors((prev) => ({ ...prev, memberCode: undefined }));
    const trimmed = upper.trim();
    if (MEMBER_CODE_REGEX.test(trimmed)) {
      lookupMember(trimmed);
    }
  };

  const handleClearMember = () => {
    setMemberCode('');
    setResolvedMember(null);
    setCustomerName('');
    setCustomerPhone('');
    setErrors((prev) => ({ ...prev, memberCode: undefined }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanCode = memberCode.trim().toUpperCase();
    const usingMemberCode = cleanCode.length > 0;
    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim().replace(/[\s-]+/g, '');
    const depNum = Number(depositPaid || 0);
    const nextErrors = {};

    if (usingMemberCode) {
      if (!MEMBER_CODE_REGEX.test(cleanCode)) {
        nextErrors.memberCode = 'صيغة كود اللاعب غير صحيحة (مثال: TCU-ABC123).';
      }
    } else {
      if (cleanName.length < 2 || cleanName.length > 60) {
        nextErrors.customerName = 'يرجى إدخال اسم العميل (حرفين على الأقل).';
      }
      if (!PHONE_REGEX.test(cleanPhone)) {
        nextErrors.customerPhone = 'يرجى إدخال رقم هاتف صحيح (8-15 رقماً).';
      }
    }
    if (Number.isNaN(depNum) || depNum < 0) {
      nextErrors.depositPaid = 'مبلغ العربون غير صحيح.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      const weeks = Number(repeatWeeks || 1);
      const payload = {
        pitchId: pitch.id,
        date,
        startTime,
        durationHours: Number(durationHours),
        source,
        paymentMethod,
      };
      if (usingMemberCode) {
        payload.memberCode = cleanCode;
      } else {
        payload.customerName = cleanName;
        payload.customerPhone = cleanPhone;
      }
      if (weeks > 1) {
        payload.repeatWeeks = weeks;
        payload.skipConflicts = true;
        payload.fullPrepayment = true;
      } else {
        payload.depositPaid = depNum;
      }
      if (notes.trim()) payload.notes = notes.trim();

      const res = await api.post('/bookings/admin/manual', payload);
      const series = res.data?.data?.series;
      onNotify?.({
        type: 'success',
        message: series
          ? `تم تأكيد ${series.bookingsCount} أسابيع متتالية بنجاح (${series.seriesCode}).`
          : `تم تأكيد الحجز اليدوي بنجاح (${res.data?.data?.booking?.bookingCode}).`,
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
          <label htmlFor="walkin-weeks" className="block text-xs font-bold text-ink mb-1">
            التكرار الأسبوعي
          </label>
          <select
            id="walkin-weeks"
            value={repeatWeeks}
            onChange={(e) => setRepeatWeeks(Number(e.target.value))}
            className="w-full min-h-11 px-3 rounded-lg border border-line bg-surface text-sm"
          >
            <option value={1}>هذا الأسبوع فقط (حجز عادي)</option>
            <option value={2}>تكرار أسبوعي - أسبوعان (دفع كامل مقدماً)</option>
            <option value={3}>تكرار أسبوعي - 3 أسابيع (دفع كامل مقدماً)</option>
            <option value={4}>تكرار أسبوعي - 4 أسابيع / شهر (دفع كامل مقدماً)</option>
          </select>
        </div>

        <div className="rounded-xl border border-brand-200 bg-brand-50/70 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="walkin-member-code" className="text-xs font-extrabold text-brand-900 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-brand-700" aria-hidden="true" />
              <span>حجز سريع بكود اللاعب (TCU-...) - اختياري</span>
            </label>
            {resolvedMember && (
              <button
                type="button"
                onClick={handleClearMember}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700 hover:underline cursor-pointer"
              >
                <X className="w-3 h-3" aria-hidden="true" />
                <span>إلغاء الربط</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              id="walkin-member-code"
              type="text"
              dir="ltr"
              value={memberCode}
              onChange={(e) => handleMemberCodeChange(e.target.value)}
              placeholder="TCU-XXXXXX"
              className="flex-1 min-h-10 px-3 text-right uppercase rounded-lg border border-brand-200 bg-white text-sm font-bold tracking-wider"
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isLookingUpMember || !memberCode.trim()}
              onClick={() => lookupMember(memberCode)}
            >
              {isLookingUpMember ? 'جاري البحث...' : 'جلب البيانات'}
            </Button>
          </div>
          {errors.memberCode && <p className="text-xs text-red-600">{errors.memberCode}</p>}
          {resolvedMember && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-900 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-0.5">
                <p className="font-extrabold">
                  {resolvedMember.name} • <span dir="ltr">{resolvedMember.phone}</span>
                </p>
                <p className="text-[11px] text-emerald-800">
                  الرصيد: {resolvedMember.pointsBalance || 0} نقطة - سيُحفظ الحجز وتُضاف النقاط في ملف اللاعب تلقائياً.
                </p>
              </div>
            </div>
          )}
        </div>

        <div>
          <label htmlFor="walkin-name" className="block text-xs font-bold text-ink mb-1">
            اسم العميل {resolvedMember ? '(معبأ من كود اللاعب)' : ''}
          </label>
          <input
            id="walkin-name"
            type="text"
            value={customerName}
            disabled={Boolean(resolvedMember)}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="مثال: كابتن كريم"
            className="w-full min-h-11 px-3 rounded-lg border border-line bg-surface text-sm disabled:bg-slate-100 disabled:text-ink-muted"
          />
          {errors.customerName && (
            <p className="text-xs text-red-600 mt-1">{errors.customerName}</p>
          )}
        </div>

        <div>
          <label htmlFor="walkin-phone" className="block text-xs font-bold text-ink mb-1">
            رقم الهاتف {resolvedMember ? '(معبأ من كود اللاعب)' : ''}
          </label>
          <input
            id="walkin-phone"
            type="tel"
            dir="ltr"
            value={customerPhone}
            disabled={Boolean(resolvedMember)}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder="01012345678"
            className="w-full min-h-11 px-3 text-right rounded-lg border border-line bg-surface text-sm disabled:bg-slate-100 disabled:text-ink-muted"
          />
          {errors.customerPhone && (
            <p className="text-xs text-red-600 mt-1">{errors.customerPhone}</p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {repeatWeeks === 1 ? (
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
          ) : (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 flex items-center text-xs font-bold text-emerald-900">
              يتم تحصيل كامل مبلغ الأسابيع المتاحة مقدماً تلقائياً (وتخطي أي أسبوع محجوز).
            </div>
          )}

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
