import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { api } from '../../lib/api.js';
import { formatHourAr, formatMoney } from '../../utils/bookingPricing.js';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';
import { Modal } from '../ui/Modal.jsx';

const EMPTY_FORM = {
  name: '',
  type: '5v5',
  surface: 'نجيل صناعي',
  description: '',
  openHour: 8,
  closeHour: 26,
  nightStartHour: 18,
  dayPricePerHour: 250,
  nightPricePerHour: 350,
  depositType: 'PERCENTAGE',
  depositValue: 50,
  maxBookingHours: 4,
  isActive: true,
};

function hourLabelFromTimeline(h) {
  const clock = ((h % 24) + 24) % 24;
  return `${formatHourAr(`${String(clock).padStart(2, '0')}:00`)}${h >= 24 ? ' (اليوم التالي)' : ''}`;
}

export function PitchManager({ pitches, onUpdated, onNotify }) {
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const openCreate = () => {
    setEditing('NEW');
    setForm(EMPTY_FORM);
  };

  const openEdit = (pitch) => {
    setEditing(pitch);
    setForm({
      name: pitch.name,
      type: pitch.type,
      surface: pitch.surface || 'نجيل صناعي',
      description: pitch.description || '',
      openHour: pitch.openHour,
      closeHour: pitch.closeHour,
      nightStartHour: pitch.nightStartHour,
      dayPricePerHour: pitch.dayPricePerHour,
      nightPricePerHour: pitch.nightPricePerHour,
      depositType: pitch.depositType,
      depositValue: pitch.depositValue,
      maxBookingHours: pitch.maxBookingHours,
      isActive: pitch.isActive,
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const payload = {
        name: form.name.trim(),
        type: form.type,
        description: form.description.trim(),
        openHour: Number(form.openHour),
        closeHour: Number(form.closeHour),
        nightStartHour: Number(form.nightStartHour),
        dayPricePerHour: Number(form.dayPricePerHour),
        nightPricePerHour: Number(form.nightPricePerHour),
        depositType: form.depositType,
        depositValue: Number(form.depositValue),
        maxBookingHours: Number(form.maxBookingHours),
        isActive: Boolean(form.isActive),
      };

      const cleanSurface = form.surface.trim();
      if (cleanSurface.length >= 2) {
        payload.surface = cleanSurface;
      }

      if (editing === 'NEW') {
        await api.post('/pitches', payload);
        onNotify?.({ type: 'success', message: 'تم إضافة الملعب بنجاح.' });
      } else {
        await api.patch(`/pitches/${editing.id}`, payload);
        onNotify?.({ type: 'success', message: 'تم تحديث إعدادات ووصف الملعب بنجاح.' });
      }
      setEditing(null);
      onUpdated();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر حفظ إعدادات الملعب.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="bg-surface border border-line rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-ink">إدارة الملاعب والأسعار</h2>
          <p className="text-xs text-ink-muted mt-0.5">
            تعديل الاسم والوصف ونوع الأرضية وأسعار النهار والذروة وساعات العمل ونسبة العربون.
          </p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>إضافة ملعب</span>
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {pitches.map((pitch) => (
          <div
            key={pitch.id}
            className="rounded-xl border border-line bg-app p-4 space-y-3 flex flex-col justify-between"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <h3 className="text-base font-bold text-ink truncate">{pitch.name}</h3>
                  <Badge tone="brand">{pitch.type}</Badge>
                </div>
                <Badge tone={pitch.isActive ? 'success' : 'neutral'} className="shrink-0">
                  {pitch.isActive ? 'نشط' : 'معطّل'}
                </Badge>
              </div>

              {pitch.description && (
                <p
                  dir="auto"
                  className="text-xs text-ink-muted bg-surface border border-line/80 rounded-lg px-3 py-2 leading-relaxed"
                >
                  {pitch.description}
                </p>
              )}

              <div className="grid grid-cols-2 gap-2 text-xs text-ink-muted pt-1">
                <div>
                  سعر النهار:{' '}
                  <strong className="text-ink">
                    {formatMoney(pitch.dayPricePerHour, pitch.currency)}
                  </strong>
                </div>
                <div>
                  سعر الليل/الذروة:{' '}
                  <strong className="text-ink">
                    {formatMoney(pitch.nightPricePerHour, pitch.currency)}
                  </strong>
                </div>
                <div>
                  العربون:{' '}
                  <strong className="text-ink">
                    {pitch.depositType === 'FIXED'
                      ? formatMoney(pitch.depositValue, pitch.currency)
                      : `${pitch.depositValue}%`}
                  </strong>
                </div>
                <div>
                  الأرضية:{' '}
                  <strong className="text-ink">{pitch.surface || 'نجيل صناعي'}</strong>
                </div>
                <div className="col-span-2">
                  مواعيد العمل:{' '}
                  <strong className="text-ink">
                    {hourLabelFromTimeline(pitch.openHour)} — {hourLabelFromTimeline(pitch.closeHour)}
                  </strong>{' '}
                  (الذروة من{' '}
                  <strong className="text-ink">
                    {formatHourAr(`${String(pitch.nightStartHour).padStart(2, '0')}:00`)}
                  </strong>
                  )
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-line flex justify-end">
              <Button variant="secondary" size="sm" onClick={() => openEdit(pitch)}>
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                <span>تعديل الإعدادات</span>
              </Button>
            </div>
          </div>
        ))}
      </div>

      <Modal
        isOpen={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing === 'NEW' ? 'إضافة ملعب جديد' : `تعديل ${editing?.name}`}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-ink mb-1">اسم الملعب</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full min-h-11 px-3 rounded-lg border border-line text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-ink mb-1">المقاس</label>
              <select
                value={form.type}
                onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
                className="w-full min-h-11 px-3 rounded-lg border border-line text-sm"
              >
                <option value="5v5">5v5</option>
                <option value="7v7">7v7</option>
                <option value="9v9">9v9</option>
                <option value="11v11">11v11</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-ink mb-1">نوع الأرضية</label>
            <input
              type="text"
              minLength={2}
              maxLength={60}
              value={form.surface}
              onChange={(e) => setForm((f) => ({ ...f, surface: e.target.value }))}
              placeholder="مثال: نجيل صناعي تركي"
              className="w-full min-h-11 px-3 rounded-lg border border-line text-sm"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold text-ink">
                وصف الملعب (يظهر في الصفحة الرئيسية)
              </label>
              <span className="text-[11px] text-ink-muted">
                {form.description.length} / 300
              </span>
            </div>
            <textarea
              rows={3}
              maxLength={300}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="مثال: ملعب خماسي بنجيل صناعي عالي الجودة وإضاءة LED ليلية وموقع مميز خلف هابي مول"
              className="w-full p-3 rounded-lg border border-line text-sm resize-none focus:outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-ink mb-1">سعر النهار (ج.م)</label>
              <input
                type="number"
                min="0"
                required
                value={form.dayPricePerHour}
                onChange={(e) => setForm((f) => ({ ...f, dayPricePerHour: e.target.value }))}
                className="w-full min-h-11 px-3 rounded-lg border border-line text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-ink mb-1">سعر الذروة الليلية (ج.م)</label>
              <input
                type="number"
                min="0"
                required
                value={form.nightPricePerHour}
                onChange={(e) => setForm((f) => ({ ...f, nightPricePerHour: e.target.value }))}
                className="w-full min-h-11 px-3 rounded-lg border border-line text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-ink mb-1">ساعة الفتح (0-23)</label>
              <input
                type="number"
                min="0"
                max="23"
                required
                value={form.openHour}
                onChange={(e) => setForm((f) => ({ ...f, openHour: e.target.value }))}
                className="w-full min-h-11 px-3 rounded-lg border border-line text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-ink mb-1">الإغلاق (26=2ص)</label>
              <input
                type="number"
                min="1"
                max="30"
                required
                value={form.closeHour}
                onChange={(e) => setForm((f) => ({ ...f, closeHour: e.target.value }))}
                className="w-full min-h-11 px-3 rounded-lg border border-line text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-ink mb-1">بداية الذروة</label>
              <input
                type="number"
                min="0"
                max="23"
                required
                value={form.nightStartHour}
                onChange={(e) => setForm((f) => ({ ...f, nightStartHour: e.target.value }))}
                className="w-full min-h-11 px-3 rounded-lg border border-line text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-ink mb-1">نوع العربون</label>
              <select
                value={form.depositType}
                onChange={(e) => setForm((f) => ({ ...f, depositType: e.target.value }))}
                className="w-full min-h-11 px-3 rounded-lg border border-line text-sm"
              >
                <option value="PERCENTAGE">نسبة مئوية (%)</option>
                <option value="FIXED">مبلغ ثابت (ج.م)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-ink mb-1">قيمة العربون</label>
              <input
                type="number"
                min="0"
                required
                value={form.depositValue}
                onChange={(e) => setForm((f) => ({ ...f, depositValue: e.target.value }))}
                className="w-full min-h-11 px-3 rounded-lg border border-line text-sm"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm font-semibold text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
              className="h-4 w-4 accent-brand-700"
            />
            <span>الملعب نشط ومتاح للحجز</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditing(null)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'جاري الحفظ...' : 'حفظ التغييرات'}
            </Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
