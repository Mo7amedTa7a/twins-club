import { useEffect, useState } from 'react';
import { Button } from '../../../../components/ui/Button.jsx';
import { Modal } from '../../../../components/ui/Modal.jsx';
import { formatMoney } from '../../../../utils/bookingPricing.js';
import { psApi } from '../../api.js';

export function PSWalkInModal({
  prefill,
  consoles,
  psRecurringEnabled,
  onClose,
  onCreated,
  onNotify,
}) {
  const [consoleId, setConsoleId] = useState('');
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('16:00');
  const [durationHours, setDurationHours] = useState(1);
  const [playMode, setPlayMode] = useState('SINGLE');
  const [repeatWeeks, setRepeatWeeks] = useState(1);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [source, setSource] = useState('ADMIN_WALK_IN');
  const [depositPaid, setDepositPaid] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!prefill) return;
    setConsoleId(prefill.console?.id || consoles[0]?.id || '');
    setDate(prefill.date || '');
    setStartTime(prefill.startTime || '16:00');
    setDurationHours(1);
    setPlayMode('SINGLE');
    setRepeatWeeks(1);
    setCustomerName('');
    setCustomerPhone('');
    setDepositPaid('0');
    setNotes('');
  }, [prefill, consoles]);

  const selectedConsole = consoles.find((c) => c.id === consoleId) || prefill?.console || null;
  const estTotal = selectedConsole
    ? (playMode === 'MULTI'
        ? selectedConsole.multiPricePerHour
        : selectedConsole.singlePricePerHour) *
      Number(durationHours || 1) *
      Number(repeatWeeks || 1)
    : 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await psApi.createManualBooking({
        consoleId,
        date,
        startTime,
        durationHours: Number(durationHours),
        playMode,
        repeatWeeks: psRecurringEnabled ? Number(repeatWeeks) : 1,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim().replace(/[\s-]+/g, ''),
        source,
        depositPaid: Number(depositPaid || 0),
        paymentMethod,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      onNotify?.({ type: 'success', message: 'تم تسجيل حجز البلايستيشن اليدوي بنجاح.' });
      onClose();
      onCreated();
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
    <Modal isOpen={Boolean(prefill)} onClose={onClose} title="إضافة حجز بلايستيشن يدوي / مباشر">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-ink mb-1">الجهاز</label>
            <select
              value={consoleId}
              onChange={(e) => setConsoleId(e.target.value)}
              className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-semibold"
              required
            >
              {consoles.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.consoleNumber} — {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-ink mb-1">نظام اللعب</label>
            <select
              value={playMode}
              onChange={(e) => setPlayMode(e.target.value)}
              className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-semibold"
            >
              <option value="SINGLE">
                سنجل ({selectedConsole ? formatMoney(selectedConsole.singlePricePerHour) : '—'}/س)
              </option>
              <option value="MULTI">
                مالتي ({selectedConsole ? formatMoney(selectedConsole.multiPricePerHour) : '—'}/س)
              </option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-ink mb-1">التاريخ</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-semibold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-ink mb-1">ساعة البداية (HH:00)</label>
            <input
              type="text"
              dir="ltr"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              placeholder="16:00"
              className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-ink mb-1">عدد الساعات</label>
            <input
              type="number"
              min="1"
              max={selectedConsole?.maxBookingHours || 6}
              value={durationHours}
              onChange={(e) => setDurationHours(e.target.value)}
              className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-bold"
            />
          </div>

          {psRecurringEnabled && (
            <div>
              <label className="block text-xs font-bold text-ink mb-1">التثبيت (عدد الأسابيع)</label>
              <select
                value={repeatWeeks}
                onChange={(e) => setRepeatWeeks(Number(e.target.value))}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-semibold"
              >
                <option value={1}>مرة واحدة</option>
                <option value={2}>أسبوعان</option>
                <option value={3}>3 أسابيع</option>
                <option value={4}>4 أسابيع</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-ink mb-1">اسم العميل *</label>
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="w-full min-h-11 px-3 rounded-xl border border-line text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-ink mb-1">رقم الموبايل *</label>
            <input
              type="tel"
              dir="ltr"
              required
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="010xxxxxxxx"
              className="w-full min-h-11 px-3 text-right rounded-xl border border-line text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-ink mb-1">المدفوع الآن (ج.م)</label>
            <input
              type="number"
              min="0"
              value={depositPaid}
              onChange={(e) => setDepositPaid(e.target.value)}
              className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-ink mb-1">طريقة الدفع / المصدر</label>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="min-h-11 px-2 rounded-xl border border-line text-xs font-semibold"
              >
                <option value="CASH">كاش</option>
                <option value="WALLET">محفظة</option>
                <option value="INSTAPAY">إنستاباي</option>
                <option value="CARD">بطاقة</option>
              </select>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="min-h-11 px-2 rounded-xl border border-line text-xs font-semibold"
              >
                <option value="ADMIN_WALK_IN">مباشر</option>
                <option value="PHONE">تليفون</option>
              </select>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-ink mb-1">ملاحظات</label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full min-h-11 px-3 rounded-xl border border-line text-sm"
          />
        </div>

        <div className="rounded-xl bg-indigo-50 border border-indigo-200 px-3.5 py-2.5 flex items-center justify-between text-xs">
          <span className="font-bold text-indigo-900">التكلفة التقديرية للجهاز</span>
          <strong className="text-sm font-extrabold text-indigo-950">{formatMoney(estTotal)}</strong>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <Button type="button" variant="secondary" onClick={onClose}>
            إلغاء
          </Button>
          <Button type="submit" disabled={isSubmitting} className="bg-indigo-700 hover:bg-indigo-800">
            {isSubmitting ? 'جاري التسجيل...' : 'تأكيد الحجز اليدوي'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
