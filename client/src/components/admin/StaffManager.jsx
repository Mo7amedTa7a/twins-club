import { useCallback, useEffect, useState } from 'react';
import {
  Edit3,
  KeyRound,
  Phone,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { api } from '../../lib/api.js';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';
import { Modal } from '../ui/Modal.jsx';
import { Skeleton } from '../ui/Skeleton.jsx';

export const STAFF_PERMISSION_META = [
  {
    key: 'VIEW_SCHEDULE',
    label: 'عرض جدول الساعات اليومي',
    description: 'رؤية المواعيد المتاحة والمحجوزة والبحث بكود اللاعب',
  },
  {
    key: 'VIEW_BOOKINGS',
    label: 'عرض الحجوزات بالأيام',
    description: 'تصفح قائمة الحجوزات وحالاتها وتفاصيل الإيصالات',
  },
  {
    key: 'CREATE_MANUAL_BOOKING',
    label: 'إضافة حجز يدوي / سريع',
    description: 'حجز ساعات للاعبين أو الحجز المباشر في الملعب',
  },
  {
    key: 'REVIEW_CASH_PAYMENTS',
    label: 'تأكيد الدفع الكاش وتحصيل المتبقي',
    description: 'مراجعة وقبول/رفض إيصالات الكاش وتحصيل الباقي بالملعب',
  },
  {
    key: 'CANCEL_RESCHEDULE_BOOKINGS',
    label: 'إلغاء ونقل مواعيد الحجوزات',
    description: 'إلغاء الحجوزات المؤكدة أو تعديل ميعادها وملعبها',
  },
  {
    key: 'VIEW_FINANCE',
    label: 'الاطلاع على السجل المالي والأرباح',
    description: 'عرض إجمالي الإيرادات والتقارير والعمليات المالية',
  },
  {
    key: 'MANAGE_EXPENSES_REFUNDS',
    label: 'إدارة المصروفات والاسترداد',
    description: 'تسجيل مصاريف النادي أو إلغاؤها وعمل استرداد مالي',
  },
  {
    key: 'MANAGE_PITCHES',
    label: 'إدارة الملاعب والأسعار',
    description: 'تعديل بيانات الملاعب وأسعار النهار والذروة والعربون',
  },
  {
    key: 'PS_VIEW_SCHEDULE',
    label: 'بلايستيشن: عرض جدول الأجهزة',
    description: 'رؤية ساعات أجهزة البلايستيشن المتاحة والمحجوزة يومياً',
  },
  {
    key: 'PS_VIEW_BOOKINGS',
    label: 'بلايستيشن: عرض الحجوزات',
    description: 'تصفح قائمة حجوزات البلايستيشن وحالاتها وإيصالاتها',
  },
  {
    key: 'PS_CREATE_MANUAL_BOOKING',
    label: 'بلايستيشن: إضافة حجز يدوي',
    description: 'تسجيل حجز مباشر أو تليفوني على أجهزة البلايستيشن',
  },
  {
    key: 'PS_REVIEW_CASH_PAYMENTS',
    label: 'بلايستيشن: تأكيد التحويلات وتحصيل المتبقي',
    description: 'قبول أو رفض إيصالات حجز البلايستيشن وتحصيل الباقي في الصالة',
  },
  {
    key: 'PS_CANCEL_RESCHEDULE_BOOKINGS',
    label: 'بلايستيشن: إلغاء ونقل الحجوزات',
    description: 'تعديل الجهاز أو الميعاد أو وضع اللعب أو إلغاء حجز البلايستيشن',
  },
  {
    key: 'PS_VIEW_FINANCE',
    label: 'بلايستيشن: السجل المالي والأرباح',
    description: 'الاطلاع على إيرادات وتقارير صالة البلايستيشن فقط',
  },
  {
    key: 'PS_MANAGE_EXPENSES_REFUNDS',
    label: 'بلايستيشن: المصروفات والاسترداد',
    description: 'تسجيل مصروفات الصالة أو عمل استرداد مالي لحجوزات البلايستيشن',
  },
  {
    key: 'PS_MANAGE_CONSOLES',
    label: 'بلايستيشن: إدارة الأجهزة والتثبيت',
    description: 'التحكم في عدد الأجهزة والأسعار (سنجل/مالتي) وتشغيل/إيقاف نظام التثبيت',
  },
];

const PERMISSION_LABEL_MAP = Object.fromEntries(
  STAFF_PERMISSION_META.map((item) => [item.key, item.label])
);

const ROLE_PRESETS = [
  {
    id: 'cashier',
    label: 'موظف استقبال وكاشير',
    permissions: [
      'VIEW_SCHEDULE',
      'VIEW_BOOKINGS',
      'CREATE_MANUAL_BOOKING',
      'REVIEW_CASH_PAYMENTS',
    ],
  },
  {
    id: 'supervisor',
    label: 'مشرف ملاعب كامل (بدون المالية)',
    permissions: [
      'VIEW_SCHEDULE',
      'VIEW_BOOKINGS',
      'CREATE_MANUAL_BOOKING',
      'REVIEW_CASH_PAYMENTS',
      'CANCEL_RESCHEDULE_BOOKINGS',
    ],
  },
  {
    id: 'viewer',
    label: 'مراقب جدول الساعات فقط',
    permissions: ['VIEW_SCHEDULE'],
  },
  {
    id: 'accountant',
    label: 'محاسب مالية ومصروفات',
    permissions: ['VIEW_FINANCE', 'MANAGE_EXPENSES_REFUNDS'],
  },
  {
    id: 'ps_cashier',
    label: 'موظف بلايستيشن (استقبال وكاشير فقط)',
    permissions: [
      'PS_VIEW_SCHEDULE',
      'PS_VIEW_BOOKINGS',
      'PS_CREATE_MANUAL_BOOKING',
      'PS_REVIEW_CASH_PAYMENTS',
    ],
  },
  {
    id: 'ps_supervisor',
    label: 'مشرف صالة بلايستيشن كامل (بدون المالية)',
    permissions: [
      'PS_VIEW_SCHEDULE',
      'PS_VIEW_BOOKINGS',
      'PS_CREATE_MANUAL_BOOKING',
      'PS_REVIEW_CASH_PAYMENTS',
      'PS_CANCEL_RESCHEDULE_BOOKINGS',
      'PS_MANAGE_CONSOLES',
    ],
  },
  {
    id: 'ps_accountant',
    label: 'محاسب بلايستيشن فقط',
    permissions: ['PS_VIEW_FINANCE', 'PS_MANAGE_EXPENSES_REFUNDS'],
  },
];

const PHONE_REGEX = /^\+?[0-9]{8,15}$/;

function formatStaffApiError(err, fallback) {
  const data = err?.response?.data;
  const firstFieldMsg = Array.isArray(data?.errors) ? data.errors[0]?.message : '';
  const rawMsg = firstFieldMsg || data?.message || '';

  if (rawMsg.includes('Phone number is already registered')) {
    return 'رقم الهاتف مسجل بالفعل لحساب آخر (سواء لاعب أو موظف). استخدم رقماً مختلفاً.';
  }
  if (rawMsg.includes('Email is already registered')) {
    return 'البريد الإلكتروني مسجل بالفعل لحساب آخر.';
  }
  if (rawMsg.includes('Password must contain')) {
    return 'كلمة المرور يجب أن تحتوي على حرف إنجليزي واحد ورقم واحد على الأقل.';
  }
  if (rawMsg.includes('Unknown fields')) {
    return 'تم إرسال حقول غير مدعومة، يرجى تحديث الصفحة والمحاولة مرة أخرى.';
  }
  if (rawMsg) {
    return rawMsg;
  }

  const status = err?.response?.status;
  if (status) {
    return `${fallback} (رمز الخطأ: ${status} — تأكد من تشغيل السيرفر وعدم وجود إعادة تشغيل لحظية).`;
  }
  return `${fallback} (تعذر الاتصال بالسيرفر، تأكد أن السيرفر يعمل ثم أعد المحاولة).`;
}

export function StaffManager({ onNotify }) {
  const [staffList, setStaffList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [selectedPermissions, setSelectedPermissions] = useState(ROLE_PRESETS[0].permissions);
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const loadStaff = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await api.get('/staff');
      setStaffList(res.data?.data?.staff || []);
    } catch (err) {
      setError(formatStaffApiError(err, 'تعذر تحميل قائمة فريق العمل'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const openCreateModal = () => {
    setEditingStaff(null);
    setName('');
    setPhone('');
    setEmail('');
    setPassword('');
    setSelectedPermissions(ROLE_PRESETS[0].permissions);
    setIsActive(true);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (member) => {
    setEditingStaff(member);
    setName(member.name || '');
    setPhone(member.phone || '');
    setEmail(member.email || '');
    setPassword('');
    setSelectedPermissions(
      Array.isArray(member.staffPermissions) ? member.staffPermissions : []
    );
    setIsActive(member.isActive !== false);
    setFormError('');
    setModalOpen(true);
  };

  const togglePermission = (key) => {
    setSelectedPermissions((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const cleanName = name.trim();
    const cleanPhone = phone.trim().replace(/[\s-]+/g, '');
    const cleanEmail = email.trim();

    if (cleanName.length < 2) {
      setFormError('يرجى إدخال اسم الموظف (حرفين على الأقل).');
      return;
    }

    if (!editingStaff && !PHONE_REGEX.test(cleanPhone)) {
      setFormError('يرجى إدخال رقم هاتف صحيح من 8 إلى 15 رقماً.');
      return;
    }

    if (!editingStaff || password.length > 0) {
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        setFormError('كلمة المرور يجب أن تكون 8 أحرف على الأقل وتحتوي على حرف ورقم.');
        return;
      }
    }

    if (selectedPermissions.length === 0) {
      setFormError('يجب اختيار صلاحية واحدة على الأقل للموظف.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingStaff) {
        await api.patch(`/staff/${editingStaff.id}`, {
          name: cleanName,
          ...(cleanEmail ? { email: cleanEmail } : {}),
          ...(password ? { password } : {}),
          staffPermissions: selectedPermissions,
          isActive,
        });
        onNotify?.({
          type: 'success',
          message: `تم تحديث حساب وصلاحيات ${cleanName}.`,
        });
      } else {
        await api.post('/staff', {
          name: cleanName,
          phone: cleanPhone,
          ...(cleanEmail ? { email: cleanEmail } : {}),
          password,
          staffPermissions: selectedPermissions,
        });
        onNotify?.({
          type: 'success',
          message: `تم إنشاء حساب الموظف ${cleanName} بالصلاحيات المحددة.`,
        });
      }

      setModalOpen(false);
      await loadStaff();
    } catch (err) {
      setFormError(formatStaffApiError(err, 'تعذر حفظ بيانات الموظف'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (member) => {
    setBusyId(member.id);
    try {
      const nextActive = member.isActive === false;
      await api.patch(`/staff/${member.id}`, { isActive: nextActive });
      onNotify?.({
        type: 'success',
        message: nextActive
          ? `تم تفعيل حساب ${member.name}.`
          : `تم إيقاف حساب ${member.name} فوراً.`,
      });
      await loadStaff();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: formatStaffApiError(err, 'تعذر تغيير حالة الحساب'),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (member) => {
    setBusyId(member.id);
    try {
      await api.delete(`/staff/${member.id}`);
      onNotify?.({
        type: 'success',
        message: `تم حذف حساب ${member.name}.`,
      });
      await loadStaff();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: formatStaffApiError(
          err,
          'تعذر حذف الحساب. يمكنك إيقاف تفعيله بدلاً من الحذف للحفاظ على سجل الحجوزات'
        ),
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <section className="bg-surface border border-line rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div>
          <h2 className="text-base font-extrabold text-ink flex items-center gap-2">
            <Users className="w-5 h-5 text-brand-700" aria-hidden="true" />
            <span>حسابات فريق العمل والصلاحيات المخصصة</span>
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            أنشئ حسابات للموظفين العاملين في النادي وحدد بدقة الميزات المسموح لكل موظف برؤيتها وتنفيذها فقط.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={loadStaff} disabled={isLoading}>
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>تحديث</span>
          </Button>
          <Button size="sm" onClick={openCreateModal}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>إضافة موظف جديد</span>
          </Button>
        </div>
      </section>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-44 w-full rounded-2xl" />
          <Skeleton className="h-44 w-full rounded-2xl" />
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-center space-y-3">
          <p className="text-sm font-bold text-red-900">{error}</p>
          <Button variant="secondary" size="sm" onClick={loadStaff}>
            إعادة المحاولة
          </Button>
        </div>
      ) : staffList.length === 0 ? (
        <div className="bg-surface border border-dashed border-line rounded-2xl p-8 text-center space-y-3">
          <Shield className="w-10 h-10 text-brand-600/60 mx-auto" aria-hidden="true" />
          <h3 className="text-sm font-extrabold text-ink">لا يوجد حسابات موظفين بعد</h3>
          <p className="text-xs text-ink-muted max-w-md mx-auto">
            يمكنك إنشاء حساب لموظف الاستقبال أو الكاشير أو مشرف الملعب وتحديد الصلاحيات المسموحة له فقط (مثل عرض جدول الساعات أو تأكيد الكاش دون الوصول للأرباح أو إلغاء الحجوزات).
          </p>
          <Button size="sm" onClick={openCreateModal}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>إنشاء أول حساب موظف</span>
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {staffList.map((member) => {
            const active = member.isActive !== false;
            const perms = Array.isArray(member.staffPermissions) ? member.staffPermissions : [];
            const busy = busyId === member.id;

            return (
              <article
                key={member.id}
                className={`bg-surface border rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-2xs ${
                  active ? 'border-line' : 'border-slate-200 bg-slate-50/70 opacity-85'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-extrabold text-ink truncate">
                          {member.name}
                        </h3>
                        <Badge tone={active ? 'success' : 'danger'}>
                          {active ? 'نشط' : 'موقوف'}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted mt-1">
                        <span className="inline-flex items-center gap-1 font-bold" dir="ltr">
                          <Phone className="w-3.5 h-3.5 text-brand-700" aria-hidden="true" />
                          {member.phone}
                        </span>
                        {member.email && <span className="truncate">{member.email}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-bold text-ink-muted">
                      الصلاحيات المفعّلة ({perms.length}):
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {perms.map((perm) => (
                        <span
                          key={perm}
                          className="inline-flex items-center px-2.5 py-1 rounded-lg bg-brand-50 text-brand-900 border border-brand-600/20 text-[11px] font-bold"
                        >
                          {PERMISSION_LABEL_MAP[perm] || perm}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-line/70">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => openEditModal(member)}
                  >
                    <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>تعديل الصلاحيات</span>
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => handleToggleActive(member)}
                  >
                    {active ? (
                      <>
                        <UserX className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
                        <span>إيقاف مؤقت</span>
                      </>
                    ) : (
                      <>
                        <UserCheck className="w-3.5 h-3.5 text-turf-700" aria-hidden="true" />
                        <span>إعادة تفعيل</span>
                      </>
                    )}
                  </Button>

                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => handleDelete(member)}
                    className="text-red-700 hover:bg-red-50 mr-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>حذف</span>
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => !isSubmitting && setModalOpen(false)}
        title={editingStaff ? `تعديل حساب ${editingStaff.name}` : 'إضافة موظف بصلاحيات محددة'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="staff-name" className="block text-xs font-bold text-ink mb-1">
                اسم الموظف *
              </label>
              <input
                id="staff-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: أحمد محمد"
                className="w-full min-h-11 px-3 rounded-xl border border-line bg-surface text-sm"
                required
              />
            </div>

            <div>
              <label htmlFor="staff-phone" className="block text-xs font-bold text-ink mb-1">
                رقم الهاتف لتسجيل الدخول *
              </label>
              <input
                id="staff-phone"
                type="tel"
                dir="ltr"
                disabled={Boolean(editingStaff)}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01012345678"
                className="w-full min-h-11 px-3 rounded-xl border border-line bg-surface text-sm disabled:bg-slate-100 disabled:text-ink-muted"
                required={!editingStaff}
              />
            </div>

            <div>
              <label htmlFor="staff-email" className="block text-xs font-bold text-ink mb-1">
                البريد الإلكتروني (اختياري)
              </label>
              <input
                id="staff-email"
                type="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@twinsclub.com"
                className="w-full min-h-11 px-3 rounded-xl border border-line bg-surface text-sm"
              />
            </div>

            <div>
              <label htmlFor="staff-pass" className="block text-xs font-bold text-ink mb-1">
                {editingStaff ? 'كلمة مرور جديدة (اتركها فارغة للإبقاء)' : 'كلمة المرور *'}
              </label>
              <div className="relative">
                <input
                  id="staff-pass"
                  type="password"
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={editingStaff ? '••••••••' : '8 أحرف مع رقم وحرف'}
                  className="w-full min-h-11 px-3 rounded-xl border border-line bg-surface text-sm"
                  required={!editingStaff}
                />
                <KeyRound
                  className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
              </div>
            </div>
          </div>

          {editingStaff && (
            <label className="flex items-center gap-2.5 rounded-xl border border-line bg-app p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 accent-brand-700"
              />
              <span className="text-xs font-bold text-ink">
                الحساب نشط (إلغاء التحديد يمنع الموظف من الدخول أو تنفيذ أي إجراء فوراً)
              </span>
            </label>
          )}

          {/* Quick Role Presets */}
          <div className="space-y-2">
            <span className="block text-xs font-bold text-ink-muted">
              قوالب صلاحيات جاهزة (اختيار سريع):
            </span>
            <div className="flex flex-wrap gap-2">
              {ROLE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setSelectedPermissions(preset.permissions)}
                  className="px-3 py-1.5 rounded-xl border border-brand-600/30 bg-brand-50/70 hover:bg-brand-100/80 text-brand-900 text-xs font-bold transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Granular Permission Checkboxes */}
          <div className="space-y-2">
            <span className="block text-xs font-extrabold text-ink">
              حدد الميزات المسموحة لهذا الحساب فقط:
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {STAFF_PERMISSION_META.map((perm) => {
                const checked = selectedPermissions.includes(perm.key);
                return (
                  <label
                    key={perm.key}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition-colors ${
                      checked
                        ? 'border-brand-700 bg-brand-50/60'
                        : 'border-line bg-surface hover:bg-app'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePermission(perm.key)}
                      className="mt-0.5 h-4 w-4 accent-brand-700 shrink-0"
                    />
                    <div className="min-w-0">
                      <span className="block text-xs font-extrabold text-ink">{perm.label}</span>
                      <span className="block text-[11px] text-ink-muted mt-0.5 leading-snug">
                        {perm.description}
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {formError && (
            <p className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              {formError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
            <Button
              type="button"
              variant="secondary"
              disabled={isSubmitting}
              onClick={() => setModalOpen(false)}
            >
              إلغاء
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? 'جاري الحفظ...'
                : editingStaff
                  ? 'حفظ التعديلات'
                  : 'إنشاء الحساب بالصلاحيات'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
