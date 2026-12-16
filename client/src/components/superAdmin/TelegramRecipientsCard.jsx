import { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Plus,
  Power,
  Send,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { api } from '../../lib/api.js';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';
import { Skeleton } from '../ui/Skeleton.jsx';

export function TelegramRecipientsCard({ onNotify, onChanged }) {
  const [recipients, setRecipients] = useState([]);
  const [envAdminChatIds, setEnvAdminChatIds] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const [name, setName] = useState('');
  const [roleLabel, setRoleLabel] = useState('صاحب الملعب');
  const [chatId, setChatId] = useState('');
  const [sendWelcome, setSendWelcome] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const [busyChatId, setBusyChatId] = useState(null);

  const loadRecipients = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/super-admin/settings');
      setRecipients(res.data?.data?.settings?.telegramRecipients || []);
      setEnvAdminChatIds(res.data?.data?.envAdminChatIds || []);
    } catch {
      // Handled gracefully
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRecipients();
  }, [loadRecipients]);

  const applyServerData = (resData) => {
    const nextSettings = resData?.data?.settings;
    if (nextSettings) {
      setRecipients(nextSettings.telegramRecipients || []);
    }
    if (Array.isArray(resData?.data?.envAdminChatIds)) {
      setEnvAdminChatIds(resData.data.envAdminChatIds);
    }
    onChanged?.();
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanChatId = chatId.trim().replace(/\s+/g, '');

    if (cleanName.length < 2) {
      onNotify?.({ type: 'error', message: 'يرجى إدخال الاسم (حرفين على الأقل).' });
      return;
    }
    if (!/^-?\d{5,20}$/.test(cleanChatId)) {
      onNotify?.({
        type: 'error',
        message: 'رقم Chat ID يجب أن يكون أرقاماً فقط (5 إلى 20 رقماً، ويمكن أن يبدأ بـ - للجروبات).',
      });
      return;
    }

    setIsAdding(true);
    try {
      const res = await api.post('/super-admin/telegram-recipients', {
        name: cleanName,
        roleLabel: roleLabel.trim() || 'صاحب الملعب / إدارة',
        chatId: cleanChatId,
        sendWelcome,
      });
      applyServerData(res.data);

      const delivered = res.data?.data?.welcomeDelivery;
      onNotify?.({
        type: 'success',
        message:
          sendWelcome && delivered?.ok === false
            ? `تمت إضافة ${cleanName}، لكن تعذر إرسال رسالة الترحيب (تأكد أنه ضغط Start في البوت أولاً).`
            : `تمت إضافة ${cleanName} لبوت التليجرام بنجاح.`,
      });

      setName('');
      setChatId('');
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر إضافة المستلم إلى بوت التليجرام.',
      });
    } finally {
      setIsAdding(false);
    }
  };

  const handleToggle = async (item) => {
    setBusyChatId(item.chatId);
    try {
      const nextActive = item.isActive === false;
      const res = await api.patch(`/super-admin/telegram-recipients/${item.chatId}`, {
        isActive: nextActive,
      });
      applyServerData(res.data);
      onNotify?.({
        type: 'success',
        message: nextActive
          ? `تم تفعيل إشعارات وصلاحيات البوت لـ ${item.name}.`
          : `تم إيقاف ${item.name} مؤقتاً من البوت.`,
      });
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تحديث حالة المستلم.',
      });
    } finally {
      setBusyChatId(null);
    }
  };

  const handleTest = async (item) => {
    setBusyChatId(item.chatId);
    try {
      await api.post(`/super-admin/telegram-recipients/${item.chatId}/test`);
      onNotify?.({
        type: 'success',
        message: `تم إرسال رسالة اختبار بالبوت إلى ${item.name} بنجاح.`,
      });
    } catch (err) {
      onNotify?.({
        type: 'error',
        message:
          err.response?.data?.message ||
          'تعذر الإرسال. تأكد أن الشخص فتح البوت وضغط Start أولاً.',
      });
    } finally {
      setBusyChatId(null);
    }
  };

  const handleRemove = async (item) => {
    setBusyChatId(item.chatId);
    try {
      const res = await api.delete(`/super-admin/telegram-recipients/${item.chatId}`);
      applyServerData(res.data);
      onNotify?.({
        type: 'success',
        message: `تمت إزالة ${item.name} من بوت التليجرام.`,
      });
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر حذف المستلم.',
      });
    } finally {
      setBusyChatId(null);
    }
  };

  return (
    <section className="bg-surface border border-line rounded-2xl p-5 space-y-5 shadow-2xs">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-line">
        <div className="flex items-center gap-2.5">
          <span className="h-9 w-9 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
            <BellRing className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-extrabold text-ink">
              إدارة مستلمي بوت التليجرام (صاحب الملعب والفريق)
            </h2>
            <p className="text-xs text-ink-muted">
              أي شخص مضاف ومفعّل هنا سيستلم إشعارات الحجوزات والإيصالات والتذكيرات ويستطيع استخدام أزرار الفلترة (`/review`, `/confirmed`, `/today`) بنفس صلاحياتك على البوت.
            </p>
          </div>
        </div>
      </div>

      {/* Clear 3-step onboarding instructions */}
      <div className="rounded-xl bg-brand-50/70 border border-brand-600/20 p-3.5 text-xs text-ink space-y-1">
        <p className="font-extrabold text-brand-900">كيف تضيف صاحب الملعب أو أي موظف في 10 ثوانٍ؟</p>
        <p className="text-ink-muted leading-relaxed">
          1. خليه يفتح بوت النادي على تليجرام (<strong>@twinsclubbot</strong>) ويضغط <strong>Start</strong>.<br />
          2. البوت سيرد عليه فوراً برقم <strong>Chat ID</strong> الخاص به — خده منه.<br />
          3. اكتب اسمه ووظيفته ورقم الـ <strong>Chat ID</strong> هنا واضغط إضافة؛ وسيبدأ العمل معاه فوراً.
        </p>
      </div>

      {/* Add Recipient Form */}
      <form
        onSubmit={handleAdd}
        className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end rounded-xl border border-line bg-app/60 p-3.5"
      >
        <div className="sm:col-span-4">
          <label htmlFor="tg-rec-name" className="block text-xs font-bold text-ink mb-1">
            الاسم *
          </label>
          <input
            id="tg-rec-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="مثال: الحاج أحمد (صاحب الملعب)"
            className="w-full min-h-11 px-3 rounded-xl border border-line bg-surface text-sm"
            required
          />
        </div>

        <div className="sm:col-span-3">
          <label htmlFor="tg-rec-role" className="block text-xs font-bold text-ink mb-1">
            الصفة / الدور
          </label>
          <input
            id="tg-rec-role"
            type="text"
            value={roleLabel}
            onChange={(e) => setRoleLabel(e.target.value)}
            placeholder="صاحب الملعب / كاشير"
            className="w-full min-h-11 px-3 rounded-xl border border-line bg-surface text-sm"
          />
        </div>

        <div className="sm:col-span-3">
          <label htmlFor="tg-rec-chatid" className="block text-xs font-bold text-ink mb-1">
            Telegram Chat ID *
          </label>
          <input
            id="tg-rec-chatid"
            type="text"
            dir="ltr"
            value={chatId}
            onChange={(e) => setChatId(e.target.value)}
            placeholder="5990257817"
            className="w-full min-h-11 px-3 rounded-xl border border-line bg-surface text-sm font-mono"
            required
          />
        </div>

        <div className="sm:col-span-2">
          <Button type="submit" className="w-full" disabled={isAdding}>
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            <span>{isAdding ? 'إضافة...' : 'إضافة'}</span>
          </Button>
        </div>

        <div className="sm:col-span-12">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink-muted cursor-pointer">
            <input
              type="checkbox"
              checked={sendWelcome}
              onChange={(e) => setSendWelcome(e.target.checked)}
              className="h-4 w-4 accent-brand-700"
            />
            <span>إرسال رسالة ترحيب واختبار مع أزرار الفلترة فور الإضافة</span>
          </label>
        </div>
      </form>

      {/* Active Recipients List */}
      {isLoading ? (
        <Skeleton className="h-24 w-full rounded-xl" />
      ) : (
        <div className="space-y-3">
          {/* Primary Env Admin Chats */}
          {envAdminChatIds.length > 0 && (
            <div className="rounded-xl border border-line bg-slate-50/80 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <ShieldCheck className="w-4 h-4 text-brand-700 shrink-0" aria-hidden="true" />
                <span className="font-bold text-ink">الحساب الرئيسي من إعدادات السيرفر (.env):</span>
                <span className="font-mono text-brand-800 font-bold" dir="ltr">
                  {envAdminChatIds.join(', ')}
                </span>
              </div>
              <Badge tone="brand">أساسي دائم</Badge>
            </div>
          )}

          {recipients.length === 0 ? (
            <p className="text-xs text-ink-muted text-center py-4 border border-dashed border-line rounded-xl">
              لم تتم إضافة أي حسابات إضافية من لوحة التحكم بعد. استخدم النموذج أعلاه لإضافة صاحب الملعب أو طاقم الإدارة.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {recipients.map((item) => {
                const active = item.isActive !== false;
                const busy = busyChatId === item.chatId;

                return (
                  <div
                    key={item.chatId}
                    className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 ${
                      active ? 'border-line bg-surface' : 'border-slate-200 bg-slate-50/70 opacity-80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-extrabold text-ink truncate">
                            {item.name}
                          </span>
                          <Badge tone={active ? 'success' : 'danger'}>
                            {active ? 'مفعّل' : 'موقوف'}
                          </Badge>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-ink-muted">
                          {item.roleLabel && (
                            <span className="px-2 py-0.5 rounded-md bg-brand-50 text-brand-800 font-bold text-[11px]">
                              {item.roleLabel}
                            </span>
                          )}
                          <span className="font-mono font-bold text-ink" dir="ltr">
                            ID: {item.chatId}
                          </span>
                        </div>
                      </div>
                      {active && (
                        <CheckCircle2
                          className="w-4 h-4 text-turf-700 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-line/70">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleTest(item)}
                      >
                        <Send className="w-3.5 h-3.5 text-brand-700" aria-hidden="true" />
                        <span>تجربة</span>
                      </Button>

                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleToggle(item)}
                      >
                        <Power
                          className={`w-3.5 h-3.5 ${active ? 'text-amber-600' : 'text-turf-700'}`}
                          aria-hidden="true"
                        />
                        <span>{active ? 'إيقاف' : 'تفعيل'}</span>
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleRemove(item)}
                        className="text-red-700 hover:bg-red-50 mr-auto"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>حذف</span>
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
