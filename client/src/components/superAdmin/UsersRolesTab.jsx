import { useCallback, useEffect, useState } from 'react';
import { Calendar, Eye, Gift, Phone, Search, Shield, Trophy } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../lib/api.js';
import {
  formatDateAr,
  formatMoney,
  formatSlotRangeAr,
  translateBookingStatus,
} from '../../utils/bookingPricing.js';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';
import { Modal } from '../ui/Modal.jsx';
import { Skeleton } from '../ui/Skeleton.jsx';

const ROLE_LABELS = {
  customer: 'لاعب',
  staff: 'موظف',
  admin: 'أدمن النادي',
  super_admin: 'سوبر أدمن',
};

export function UsersRolesTab({ onNotify }) {
  const { user: currentUser } = useAuth();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [users, setUsers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectData, setInspectData] = useState(null);

  const loadUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = { limit: 50 };
      if (search.trim()) params.search = search.trim();
      if (roleFilter) params.role = roleFilter;
      const res = await api.get('/super-admin/users', { params });
      setUsers(res.data?.data?.users || []);
    } catch {
      // Handled silently
    } finally {
      setIsLoading(false);
    }
  }, [search, roleFilter]);

  useEffect(() => {
    const t = setTimeout(loadUsers, 250);
    return () => clearTimeout(t);
  }, [loadUsers]);

  const handleChangeRole = async (targetUser, nextRole) => {
    setUpdatingId(targetUser.id);
    try {
      await api.patch(`/super-admin/users/${targetUser.id}/role`, { role: nextRole });
      setUsers((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, role: nextRole } : u))
      );
      onNotify?.({
        type: 'success',
        message: `تم تحديث صلاحية ${targetUser.name} إلى ${ROLE_LABELS[nextRole]}.`,
      });
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تحديث الصلاحية.',
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleInspectMember = async (targetUser) => {
    if (!targetUser?.memberCode) return;
    setInspectOpen(true);
    setInspectLoading(true);
    setInspectData(null);
    try {
      const res = await api.get(
        `/bookings/admin/member/${encodeURIComponent(targetUser.memberCode)}`
      );
      setInspectData(res.data?.data || null);
    } catch (err) {
      setInspectOpen(false);
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تحميل ملف وحجوزات اللاعب.',
      });
    } finally {
      setInspectLoading(false);
    }
  };

  return (
    <section className="bg-surface border border-line rounded-2xl p-5 space-y-4 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-line">
        <div className="flex items-center gap-2.5">
          <span className="h-9 w-9 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center">
            <Shield className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-extrabold text-ink">المستخدمون والصلاحيات</h2>
            <p className="text-xs text-ink-muted">
              إدارة حسابات اللاعبين وترقية مديري النادي وموظفي الاستقبال.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-initial">
            <Search
              className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالاسم أو الهاتف أو TCU-..."
              className="w-full sm:w-64 min-h-11 pr-9 pl-3 rounded-xl border border-line text-sm"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="w-full sm:w-auto min-h-11 px-3 rounded-xl border border-line text-sm font-semibold"
          >
            <option value="">كل الصلاحيات</option>
            <option value="customer">لاعب</option>
            <option value="staff">موظف</option>
            <option value="admin">أدمن النادي</option>
            <option value="super_admin">سوبر أدمن</option>
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2.5">
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
        </div>
      ) : users.length === 0 ? (
        <p className="text-sm text-ink-muted py-4">لا توجد حسابات مطابقة للبحث.</p>
      ) : (
        <>
          {/* Mobile User Cards */}
          <div className="md:hidden space-y-3">
            {users.map((u) => {
              const isSelf = u.id === currentUser?.id;
              return (
                <div
                  key={u.id}
                  className="rounded-2xl border border-line bg-app/70 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-extrabold text-sm text-ink block truncate">
                        {u.name}
                      </span>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5">
                        <span className="text-xs text-ink-muted" dir="ltr">
                          {u.phone}
                        </span>
                        {u.memberCode && (
                          <span
                            dir="ltr"
                            className="text-[11px] font-extrabold text-brand-800 bg-brand-50 border border-brand-200 px-1.5 py-0.5 rounded"
                          >
                            {u.memberCode}
                          </span>
                        )}
                      </div>
                    </div>
                    <Badge
                      tone={
                        u.role === 'super_admin'
                          ? 'warning'
                          : u.role === 'admin'
                            ? 'brand'
                            : 'neutral'
                      }
                      className="shrink-0"
                    >
                      {ROLE_LABELS[u.role] || u.role}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-xs font-bold text-brand-700">
                      {u.pointsBalance || 0} نقطة
                    </span>
                    <div className="flex items-center gap-2">
                      {u.memberCode && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => handleInspectMember(u)}
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>الحجوزات</span>
                        </Button>
                      )}
                      <select
                        disabled={isSelf || updatingId === u.id}
                        value={u.role}
                        onChange={(e) => handleChangeRole(u, e.target.value)}
                        className="min-h-11 px-3 rounded-xl border border-line text-xs font-bold bg-surface disabled:opacity-50"
                      >
                        <option value="customer">لاعب</option>
                        <option value="staff">موظف</option>
                        <option value="admin">أدمن النادي</option>
                        <option value="super_admin">سوبر أدمن</option>
                      </select>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Users Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead>
                <tr className="border-b border-line text-xs text-ink-muted">
                  <th className="py-2.5 px-2 font-bold">الاسم</th>
                  <th className="py-2.5 px-2 font-bold">كود اللاعب</th>
                  <th className="py-2.5 px-2 font-bold">الهاتف</th>
                  <th className="py-2.5 px-2 font-bold">النقاط</th>
                  <th className="py-2.5 px-2 font-bold">الصلاحية الحالية</th>
                  <th className="py-2.5 px-2 font-bold">إجراءات / صلاحية</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {users.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  return (
                    <tr key={u.id}>
                      <td className="py-3 px-2 font-bold text-ink">{u.name}</td>
                      <td className="py-3 px-2">
                        {u.memberCode ? (
                          <span
                            dir="ltr"
                            className="text-xs font-extrabold text-brand-800 bg-brand-50 border border-brand-200 px-2 py-0.5 rounded"
                          >
                            {u.memberCode}
                          </span>
                        ) : (
                          <span className="text-xs text-ink-muted">-</span>
                        )}
                      </td>
                      <td className="py-3 px-2 text-xs text-ink-muted" dir="ltr">
                        {u.phone}
                      </td>
                      <td className="py-3 px-2 text-xs font-bold text-brand-700">
                        {u.pointsBalance || 0} نقطة
                      </td>
                      <td className="py-3 px-2">
                        <Badge
                          tone={
                            u.role === 'super_admin'
                              ? 'warning'
                              : u.role === 'admin'
                                ? 'brand'
                                : 'neutral'
                          }
                        >
                          {ROLE_LABELS[u.role] || u.role}
                        </Badge>
                      </td>
                      <td className="py-3 px-2">
                        <div className="flex items-center gap-2">
                          {u.memberCode && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleInspectMember(u)}
                            >
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>ملف اللاعب</span>
                            </Button>
                          )}
                          <select
                            disabled={isSelf || updatingId === u.id}
                            value={u.role}
                            onChange={(e) => handleChangeRole(u, e.target.value)}
                            className="min-h-10 px-2.5 rounded-lg border border-line text-xs font-bold bg-surface disabled:opacity-50"
                          >
                            <option value="customer">لاعب</option>
                            <option value="staff">موظف</option>
                            <option value="admin">أدمن النادي</option>
                            <option value="super_admin">سوبر أدمن</option>
                          </select>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Modal
        isOpen={inspectOpen}
        onClose={() => setInspectOpen(false)}
        title={inspectData?.member ? `ملف اللاعب: ${inspectData.member.name}` : 'ملف اللاعب والحجوزات'}
        subtitle={
          inspectData?.member
            ? `${inspectData.member.memberCode} • ${inspectData.member.phone}`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {inspectLoading ? (
          <div className="space-y-3 py-2">
            <Skeleton className="h-20 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
        ) : inspectData?.member ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-brand-50/70 border border-brand-200 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 text-xs">
                <div className="flex items-center gap-2 font-extrabold text-brand-900">
                  <span dir="ltr" className="text-sm">{inspectData.member.memberCode}</span>
                  <a
                    href={`tel:${inspectData.member.phone}`}
                    dir="ltr"
                    className="inline-flex items-center gap-1 text-brand-700 hover:underline"
                  >
                    <Phone className="w-3 h-3" aria-hidden="true" />
                    <span>{inspectData.member.phone}</span>
                  </a>
                </div>
                <p className="text-ink-muted">
                  إجمالي النقاط المكتسبة: <strong>{inspectData.member.lifetimePointsEarned || 0}</strong> • حجوزات مجانية: <strong>{inspectData.member.freeBookingsEarned || 0}</strong>
                </p>
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-brand-200 text-xs font-extrabold text-brand-800">
                <Trophy className="w-4 h-4 text-amber-500" aria-hidden="true" />
                <span>{inspectData.member.pointsBalance || 0} نقطة حالية</span>
              </div>
            </div>

            {inspectData.rewards && inspectData.rewards.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-extrabold text-ink flex items-center gap-1.5">
                  <Gift className="w-4 h-4 text-brand-700" aria-hidden="true" />
                  <span>قسائم المكافآت</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {inspectData.rewards.map((r) => (
                    <Badge key={r.id || r._id || r.rewardCode} tone={r.status === 'PENDING_CLAIM' ? 'success' : 'neutral'}>
                      <span dir="ltr">{r.rewardCode}</span> ({r.status === 'PENDING_CLAIM' ? 'متاحة' : 'مُستخدمة'})
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-extrabold text-ink flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-brand-700" aria-hidden="true" />
                <span>سجل الحجوزات ({inspectData.bookings?.length || 0})</span>
              </p>
              {!inspectData.bookings || inspectData.bookings.length === 0 ? (
                <p className="text-xs text-ink-muted py-3">لا توجد حجوزات مسجّلة لهذا اللاعب حتى الآن.</p>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-line rounded-xl border border-line">
                  {inspectData.bookings.map((b) => (
                    <div key={b.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 font-bold">
                          <span dir="ltr" className="text-brand-800">{b.bookingCode}</span>
                          <span>{b.pitch?.name}</span>
                        </div>
                        <p className="text-ink-muted">
                          {formatDateAr(b.date)} • {formatSlotRangeAr(b.startTimeLabel, b.endTimeLabel)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold">{formatMoney(b.totalAmount, b.currency)}</span>
                        <Badge tone={b.status === 'CONFIRMED' || b.status === 'COMPLETED' ? 'success' : b.status === 'PENDING_PAYMENT' ? 'warning' : 'danger'}>
                          {translateBookingStatus(b.status)}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
