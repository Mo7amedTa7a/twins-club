import { useState } from 'react';
import {
  Gamepad2,
  Layers,
  Pencil,
  Plus,
  Power,
  Repeat,
  Trash2,
} from 'lucide-react';
import { Badge } from '../../../../components/ui/Badge.jsx';
import { Button } from '../../../../components/ui/Button.jsx';
import { Modal } from '../../../../components/ui/Modal.jsx';
import { formatHourAr, formatMoney } from '../../../../utils/bookingPricing.js';
import { psApi } from '../../api.js';
import { PS_UI_CONFIG } from '../../config.js';
import { formatOperatingRangeAr } from '../../utils/psPricing.js';

const EMPTY_FORM = {
  consoleNumber: 1,
  name: '',
  type: 'PS5',
  specs: 'شاشة 4K • 4 دراعات أصلية',
  description: '',
  openHour: 12,
  closeHour: 28,
  singlePricePerHour: 60,
  multiPricePerHour: 90,
  depositType: 'PERCENTAGE',
  depositValue: 50,
  maxBookingHours: 6,
  isActive: true,
};

function hourLabel(h) {
  const clock = ((h % 24) + 24) % 24;
  return `${formatHourAr(`${String(clock).padStart(2, '0')}:00`)}${h >= 24 ? ' (اليوم التالي)' : ''}`;
}

export function ConsoleManager({
  consoles,
  psRecurringEnabled,
  onUpdated,
  onNotify,
}) {
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkCount, setBulkCount] = useState(String(Math.max(4, consoles.length + 2)));
  const [bulkType, setBulkType] = useState('PS5');
  const [bulkSingle, setBulkSingle] = useState('60');
  const [bulkMulti, setBulkMulti] = useState('90');
  const [bulkOpenHour, setBulkOpenHour] = useState('12');
  const [bulkCloseHour, setBulkCloseHour] = useState('28');
  const [isBulking, setIsBulking] = useState(false);

  const [isTogglingRecurring, setIsTogglingRecurring] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const nextNumber =
    consoles.length > 0
      ? Math.max(...consoles.map((c) => Number(c.consoleNumber || 0))) + 1
      : 1;

  const openCreate = () => {
    setEditing('NEW');
    setForm({
      ...EMPTY_FORM,
      consoleNumber: nextNumber,
      name: `جهاز ${nextNumber}`,
    });
  };

  const openEdit = (c) => {
    setEditing(c);
    setForm({
      consoleNumber: c.consoleNumber,
      name: c.name,
      type: c.type || 'PS5',
      specs: c.specs || '',
      description: c.description || '',
      openHour: c.openHour,
      closeHour: c.closeHour,
      singlePricePerHour: c.singlePricePerHour,
      multiPricePerHour: c.multiPricePerHour,
      depositType: c.depositType || 'PERCENTAGE',
      depositValue: c.depositValue ?? 50,
      maxBookingHours: c.maxBookingHours ?? 6,
      isActive: c.isActive !== false,
    });
  };

  const handleToggleRecurring = async () => {
    setIsTogglingRecurring(true);
    try {
      const nextVal = !psRecurringEnabled;
      await psApi.updateSettings({ psRecurringEnabled: nextVal });
      onNotify?.({
        type: 'success',
        message: nextVal
          ? 'تم تفعيل نظام التثبيت الأسبوعي لحجوزات البلايستيشن.'
          : 'تم إيقاف نظام التثبيت الأسبوعي (الحجز الآن بالساعة/اليوم فقط).',
      });
      onUpdated();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تحديث إعداد نظام التثبيت.',
      });
    } finally {
      setIsTogglingRecurring(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const payload = {
        consoleNumber: Number(form.consoleNumber),
        name: form.name.trim() || `جهاز ${form.consoleNumber}`,
        type: form.type,
        specs: form.specs.trim(),
        description: form.description.trim(),
        openHour: Number(form.openHour),
        closeHour: Number(form.closeHour),
        singlePricePerHour: Number(form.singlePricePerHour),
        multiPricePerHour: Number(form.multiPricePerHour),
        depositType: form.depositType,
        depositValue: Number(form.depositValue),
        maxBookingHours: Number(form.maxBookingHours),
        isActive: Boolean(form.isActive),
      };

      if (editing === 'NEW') {
        await psApi.createConsole(payload);
        onNotify?.({ type: 'success', message: 'تم إضافة جهاز البلايستيشن بنجاح.' });
      } else {
        await psApi.updateConsole(editing.id, payload);
        onNotify?.({ type: 'success', message: 'تم تحديث إعدادات الجهاز بنجاح.' });
      }
      setEditing(null);
      onUpdated();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر حفظ بيانات الجهاز.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleBulkProvision = async (e) => {
    e.preventDefault();
    setIsBulking(true);
    try {
      const res = await psApi.bulkProvisionConsoles({
        targetCount: Number(bulkCount),
        type: bulkType,
        singlePricePerHour: Number(bulkSingle),
        multiPricePerHour: Number(bulkMulti),
        openHour: Number(bulkOpenHour),
        closeHour: Number(bulkCloseHour),
      });
      const createdCount = res.data?.data?.createdCount ?? 0;
      onNotify?.({
        type: 'success',
        message:
          createdCount > 0
            ? `تم إنشاء ${createdCount} أجهزة جديدة بنجاح.`
            : 'جميع الأجهزة المطلوبة موجودة بالفعل.',
      });
      setBulkOpen(false);
      onUpdated();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تجهيز الأجهزة دفعة واحدة.',
      });
    } finally {
      setIsBulking(false);
    }
  };

  const handleToggleActive = async (c) => {
    try {
      await psApi.updateConsole(c.id, { isActive: !c.isActive });
      onNotify?.({
        type: 'success',
        message: c.isActive ? `تم إيقاف ${c.name} مؤقتاً.` : `تم تفعيل ${c.name} للحجز.`,
      });
      onUpdated();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تغيير حالة الجهاز.',
      });
    }
  };

  const handleDelete = async (c) => {
    if (!window.confirm(`هل أنت متأكد من حذف "${c.name}"؟`)) return;
    setDeletingId(c.id);
    try {
      await psApi.deleteConsole(c.id);
      onNotify?.({ type: 'success', message: `تم حذف ${c.name}.` });
      onUpdated();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر حذف الجهاز.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Recurring / Fixed-Slot Admin Control Card */}
      <section className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="h-10 w-10 rounded-xl bg-indigo-700 text-white flex items-center justify-center shrink-0">
            <Repeat className="w-5 h-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-extrabold text-indigo-950">
                نظام التثبيت الأسبوعي (1 إلى 4 أسابيع)
              </h3>
              <Badge tone={psRecurringEnabled ? 'success' : 'neutral'}>
                {psRecurringEnabled ? 'مفعّل' : 'مغلق'}
              </Badge>
            </div>
            <p className="text-xs text-indigo-900/80 mt-0.5 leading-relaxed">
              تحكّم في السماح للعملاء والإدارة بتثبيت نفس الساعة أسبوعياً على البلايستيشن أو إلغاء
              التثبيت والاكتفاء بالحجز الفردي فقط.
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant={psRecurringEnabled ? 'secondary' : 'primary'}
          disabled={isTogglingRecurring}
          onClick={handleToggleRecurring}
          className="shrink-0"
        >
          <Power className="w-4 h-4" />
          <span>
            {isTogglingRecurring
              ? 'جاري التحديث...'
              : psRecurringEnabled
                ? 'إيقاف نظام التثبيت'
                : 'تفعيل نظام التثبيت'}
          </span>
        </Button>
      </section>

      {/* Header & Quick Add Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-ink">
            إدارة أجهزة البلايستيشن ({consoles.length} جهاز)
          </h2>
          <p className="text-xs text-ink-muted">
            تحكّم في عدد الأجهزة وأسعار السنجل والمالتي ومواعيد العمل والعربون لكل جهاز.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setBulkOpen(true)}>
            <Layers className="w-4 h-4" />
            <span>ضبط / إضافة عدة أجهزة</span>
          </Button>
          <Button size="sm" className="bg-indigo-700 hover:bg-indigo-800" onClick={openCreate}>
            <Plus className="w-4 h-4" />
            <span>إضافة جهاز جديد</span>
          </Button>
        </div>
      </div>

      {/* Consoles Grid */}
      {consoles.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-indigo-300 bg-surface p-8 text-center space-y-3">
          <Gamepad2 className="w-10 h-10 text-indigo-600 mx-auto" />
          <h3 className="text-base font-extrabold text-ink">لم تتم إضافة أي أجهزة بلايستيشن بعد</h3>
          <p className="text-xs text-ink-muted">
            ابدأ بإنشاء عدة أجهزة دفعة واحدة (مثلاً 4 أو 6 أجهزة) أو أضف جهازاً واحداً يدوياً.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button size="sm" className="bg-indigo-700 hover:bg-indigo-800" onClick={() => setBulkOpen(true)}>
              <Layers className="w-4 h-4" />
              <span>تجهيز أجهزة دفعة واحدة</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={openCreate}>
              <Plus className="w-4 h-4" />
              <span>إضافة جهاز واحد</span>
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {consoles.map((c) => (
            <article
              key={c.id}
              className={`rounded-2xl border p-4 bg-surface space-y-3 shadow-2xs ${
                c.isActive ? 'border-line' : 'border-slate-300 opacity-75'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-9 px-2.5 rounded-xl bg-indigo-100 text-indigo-900 text-sm font-extrabold flex items-center justify-center">
                    #{c.consoleNumber}
                  </span>
                  <div>
                    <h3 className="text-sm font-extrabold text-ink">{c.name}</h3>
                    <span className="text-[11px] text-ink-muted">
                      {PS_UI_CONFIG.consoleTypeLabels[c.type] || c.type}
                    </span>
                  </div>
                </div>
                <Badge tone={c.isActive ? 'success' : 'neutral'}>
                  {c.isActive ? 'مفعّل' : 'متوقف'}
                </Badge>
              </div>

              {c.specs && <p className="text-xs text-ink-muted">{c.specs}</p>}

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-app border border-line p-2.5">
                  <span className="block text-ink-muted text-[11px]">ساعة سنجل</span>
                  <strong className="text-ink font-extrabold">
                    {formatMoney(c.singlePricePerHour, c.currency)}
                  </strong>
                </div>
                <div className="rounded-xl bg-indigo-50/70 border border-indigo-200 p-2.5">
                  <span className="block text-indigo-700 text-[11px]">ساعة مالتي</span>
                  <strong className="text-indigo-900 font-extrabold">
                    {formatMoney(c.multiPricePerHour, c.currency)}
                  </strong>
                </div>
              </div>

              <div className="text-[11px] text-ink-muted space-y-1 pt-2 border-t border-line">
                <p>
                  مواعيد العمل:{' '}
                  <strong className="text-ink">{formatOperatingRangeAr(c.openHour, c.closeHour)}</strong>
                </p>
                <p>
                  العربون:{' '}
                  <strong className="text-ink">
                    {c.depositType === 'FIXED'
                      ? formatMoney(c.depositValue, c.currency)
                      : `${c.depositValue}%`}
                  </strong>{' '}
                  • الحد الأقصى: <strong className="text-ink">{c.maxBookingHours} س</strong>
                </p>
              </div>

              <div className="flex items-center gap-1.5 pt-2 border-t border-line">
                <Button variant="secondary" size="sm" className="flex-1" onClick={() => openEdit(c)}>
                  <Pencil className="w-3.5 h-3.5" />
                  <span>تعديل</span>
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleToggleActive(c)}
                  title={c.isActive ? 'إيقاف مؤقت' : 'تفعيل'}
                >
                  <Power className="w-3.5 h-3.5" />
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={deletingId === c.id}
                  onClick={() => handleDelete(c)}
                  title="حذف (للأجهزة بدون حجوزات)"
                >
                  <Trash2 className="w-3.5 h-3.5 text-red-600" />
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Single Console Create/Edit Modal */}
      <Modal
        isOpen={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing === 'NEW' ? 'إضافة جهاز بلايستيشن جديد' : `تعديل ${editing?.name || ''}`}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-ink mb-1">رقم الجهاز *</label>
              <input
                type="number"
                min="1"
                max="999"
                required
                value={form.consoleNumber}
                onChange={(e) => setForm({ ...form, consoleNumber: e.target.value })}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">اسم الجهاز *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="مثال: جهاز 1 - PS5"
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">نوع الجهاز</label>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-semibold"
              >
                <option value="PS5">PlayStation 5</option>
                <option value="PS4">PlayStation 4</option>
                <option value="VIP_ROOM">غرفة VIP خاصة</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">المواصفات</label>
              <input
                type="text"
                value={form.specs}
                onChange={(e) => setForm({ ...form, specs: e.target.value })}
                placeholder="شاشة 4K • 4 دراعات"
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">سعر الساعة سنجل (ج.م) *</label>
              <input
                type="number"
                min="0"
                step="1"
                required
                value={form.singlePricePerHour}
                onChange={(e) => setForm({ ...form, singlePricePerHour: e.target.value })}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">سعر الساعة مالتي (ج.م) *</label>
              <input
                type="number"
                min="0"
                step="1"
                required
                value={form.multiPricePerHour}
                onChange={(e) => setForm({ ...form, multiPricePerHour: e.target.value })}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">ساعة الفتح</label>
              <select
                value={form.openHour}
                onChange={(e) => setForm({ ...form, openHour: Number(e.target.value) })}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm"
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    {hourLabel(h)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">ساعة الإغلاق</label>
              <select
                value={form.closeHour}
                onChange={(e) => setForm({ ...form, closeHour: Number(e.target.value) })}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm"
              >
                {Array.from({ length: 30 }, (_, i) => i + 1).map((h) => (
                  <option key={h} value={h}>
                    {hourLabel(h)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">نوع العربون</label>
              <select
                value={form.depositType}
                onChange={(e) => setForm({ ...form, depositType: e.target.value })}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm"
              >
                <option value="PERCENTAGE">نسبة مئوية (%)</option>
                <option value="FIXED">مبلغ ثابت (ج.م)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">
                {form.depositType === 'FIXED' ? 'قيمة العربون (ج.م)' : 'نسبة العربون (%)'}
              </label>
              <input
                type="number"
                min="0"
                max={form.depositType === 'PERCENTAGE' ? 100 : 10000}
                value={form.depositValue}
                onChange={(e) => setForm({ ...form, depositValue: e.target.value })}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">الحد الأقصى للساعات</label>
              <input
                type="number"
                min="1"
                max="12"
                value={form.maxBookingHours}
                onChange={(e) => setForm({ ...form, maxBookingHours: e.target.value })}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-bold"
              />
            </div>

            <div className="flex items-center pt-5">
              <label className="inline-flex items-center gap-2 text-xs font-extrabold cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="h-4 w-4 accent-indigo-700"
                />
                <span>الجهاز متاح ومفعّل للحجز</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={isSaving} className="bg-indigo-700 hover:bg-indigo-800">
              {isSaving ? 'جاري الحفظ...' : 'حفظ الجهاز'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Bulk Provision Modal */}
      <Modal
        isOpen={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="ضبط / تجهيز عدد الأجهزة دفعة واحدة"
      >
        <form onSubmit={handleBulkProvision} className="space-y-4">
          <p className="text-xs text-ink-muted leading-relaxed">
            أدخل إجمالي عدد الأجهزة المطلوب (مثلاً 6) ليتم إنشاء الأجهزة الناقصة تلقائياً بأرقام متسلسلة
            دون التأثير على الأجهزة الموجودة حالياً.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-ink mb-1">إجمالي عدد الأجهزة (1 إلى 50)</label>
              <input
                type="number"
                min="1"
                max="50"
                required
                value={bulkCount}
                onChange={(e) => setBulkCount(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">نوع الأجهزة الجديدة</label>
              <select
                value={bulkType}
                onChange={(e) => setBulkType(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm"
              >
                <option value="PS5">PlayStation 5</option>
                <option value="PS4">PlayStation 4</option>
                <option value="VIP_ROOM">غرفة VIP</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">سعر السنجل الافتراضي (ج.م)</label>
              <input
                type="number"
                min="0"
                required
                value={bulkSingle}
                onChange={(e) => setBulkSingle(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">سعر المالتي الافتراضي (ج.م)</label>
              <input
                type="number"
                min="0"
                required
                value={bulkMulti}
                onChange={(e) => setBulkMulti(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">ساعة الفتح</label>
              <input
                type="number"
                min="0"
                max="23"
                value={bulkOpenHour}
                onChange={(e) => setBulkOpenHour(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-ink mb-1">ساعة الإغلاق (حتى 30)</label>
              <input
                type="number"
                min="1"
                max="30"
                value={bulkCloseHour}
                onChange={(e) => setBulkCloseHour(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-bold"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setBulkOpen(false)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={isBulking} className="bg-indigo-700 hover:bg-indigo-800">
              {isBulking ? 'جاري التجهيز...' : 'تجهيز الأجهزة الآن'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
