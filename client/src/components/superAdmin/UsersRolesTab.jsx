import { useCallback, useEffect, useState } from 'react';
import { Search, Shield } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../lib/api.js';
import { Badge } from '../ui/Badge.jsx';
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
              placeholder="بحث بالاسم أو الهاتف..."
              className="w-full sm:w-56 min-h-11 pr-9 pl-3 rounded-xl border border-line text-sm"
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
                      <span className="text-xs text-ink-muted" dir="ltr">
                        {u.phone}
                      </span>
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

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-xs font-bold text-brand-700">
                      {u.pointsBalance || 0} نقطة
                    </span>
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
              );
            })}
          </div>

          {/* Desktop Users Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead>
                <tr className="border-b border-line text-xs text-ink-muted">
                  <th className="py-2.5 px-2 font-bold">الاسم</th>
                  <th className="py-2.5 px-2 font-bold">الهاتف</th>
                  <th className="py-2.5 px-2 font-bold">النقاط</th>
                  <th className="py-2.5 px-2 font-bold">الصلاحية الحالية</th>
                  <th className="py-2.5 px-2 font-bold">تغيير الصلاحية</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {users.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  return (
                    <tr key={u.id}>
                      <td className="py-3 px-2 font-bold text-ink">{u.name}</td>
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
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
