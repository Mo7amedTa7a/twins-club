import { useState } from 'react';
import { Award, CheckCircle2, Gift, Phone, PlusCircle, Trophy } from 'lucide-react';
import { api } from '../../lib/api.js';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';
import { Modal } from '../ui/Modal.jsx';

export function LoyaltyWinnersTab({ loyaltyData, onRefresh, onNotify }) {
  const [claimingId, setClaimingId] = useState(null);
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [pointsDelta, setPointsDelta] = useState('100');
  const [adjustNotes, setAdjustNotes] = useState('');
  const [isAdjusting, setIsAdjusting] = useState(false);

  const winners = loyaltyData?.winners || [];
  const leaderboard = loyaltyData?.leaderboard || [];
  const threshold = loyaltyData?.settings?.freeBookingThreshold || 5000;

  const handleMarkClaimed = async (reward) => {
    setClaimingId(reward.id);
    try {
      await api.patch(`/super-admin/loyalty/rewards/${reward.id}/claim`, {
        notes: 'تم تسليم الحجز المجاني من لوحة السوبر أدمن',
      });
      onNotify?.({
        type: 'success',
        message: `تم تأكيد استخدام قسيمة ${reward.rewardCode} بنجاح.`,
      });
      onRefresh();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تحديث حالة المكافأة.',
      });
    } finally {
      setClaimingId(null);
    }
  };

  const handleAdjustPoints = async (e) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const delta = Number.parseInt(pointsDelta, 10);
    if (Number.isNaN(delta) || delta === 0 || adjustNotes.trim().length < 3) {
      onNotify?.({ type: 'error', message: 'أدخل عدد نقاط صحيح وسبب التعديل (3 أحرف على الأقل).' });
      return;
    }

    setIsAdjusting(true);
    try {
      const res = await api.post(`/super-admin/loyalty/users/${adjustTarget.id}/adjust`, {
        pointsDelta: delta,
        notes: adjustNotes.trim(),
      });
      const unlocked = res.data?.data?.unlockedRewards?.length || 0;
      onNotify?.({
        type: 'success',
        message:
          unlocked > 0
            ? `تم تحديث نقاط ${adjustTarget.name} وفاز تلقائياً بـ ${unlocked} حجز مجاني!`
            : `تم تحديث رصيد نقاط ${adjustTarget.name} بنجاح.`,
      });
      setAdjustTarget(null);
      setPointsDelta('100');
      setAdjustNotes('');
      onRefresh();
    } catch (err) {
      onNotify?.({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تعديل النقاط.',
      });
    } finally {
      setIsAdjusting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Winners List (Players who completed threshold and won Free Bookings!) */}
      <section className="bg-surface border border-line rounded-2xl p-5 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
          <div className="flex items-center gap-2.5">
            <span className="h-9 w-9 rounded-xl bg-amber-50 border border-amber-200 text-accent-600 flex items-center justify-center">
              <Trophy className="w-5 h-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-ink">
                الفائزون بحجز مجاني ({winners.length})
              </h2>
              <p className="text-xs text-ink-muted">
                كل لاعب أكمل {new Intl.NumberFormat('en-US').format(threshold)} نقطة يظهر هنا تلقائياً مع كود الحجز المجاني الخاص به.
              </p>
            </div>
          </div>
        </div>

        {winners.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-app p-8 text-center space-y-2">
            <Gift className="w-8 h-8 text-ink-muted mx-auto" aria-hidden="true" />
            <p className="text-sm font-bold text-ink">لا يوجد فائزون بحجز مجاني بعد</p>
            <p className="text-xs text-ink-muted">
              فور وصول أي لاعب مسجّل إلى {new Intl.NumberFormat('en-US').format(threshold)} نقطة سيظهر هنا فوراً.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {winners.map((w) => {
              const isPending = w.status === 'PENDING_CLAIM';
              return (
                <div
                  key={w.id}
                  className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${isPending
                      ? 'bg-amber-50/70 border-amber-300'
                      : 'bg-app border-line'
                    }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-ink text-sm">
                        {w.user?.name || 'لاعب'}
                      </span>
                      <Badge tone={isPending ? 'warning' : 'success'}>
                        {isPending ? 'مستحق - بانتظار الاستخدام' : 'تم الاستخدام'}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                      {w.user?.phone && (
                        <a
                          href={`tel:${w.user.phone}`}
                          dir="ltr"
                          className="inline-flex items-center gap-1 font-bold text-brand-700 hover:underline"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>{w.user.phone}</span>
                        </a>
                      )}
                      <span
                        dir="ltr"
                        className="font-extrabold text-brand-900 bg-white border border-line px-2 py-0.5 rounded-md"
                      >
                        {w.rewardCode}
                      </span>
                    </div>

                    <p className="text-[11px] text-ink-muted">
                      أكمل {new Intl.NumberFormat('en-US').format(w.pointsSpent)} نقطة
                      {w.claimedBooking?.bookingCode
                        ? ` • استُخدمت في الحجز ${w.claimedBooking.bookingCode}`
                        : ''}
                    </p>
                  </div>

                  {isPending && (
                    <Button
                      variant="success"
                      size="sm"
                      disabled={claimingId === w.id}
                      onClick={() => handleMarkClaimed(w)}
                      className="w-full"
                    >
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {claimingId === w.id ? 'جاري التأكيد...' : 'تأكيد تسليم الحجز المجاني'}
                      </span>
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Top Players Leaderboard */}
      <section className="bg-surface border border-line rounded-2xl p-5 space-y-4 shadow-2xs">
        <div className="flex items-center gap-2.5 pb-3 border-b border-line">
          <span className="h-9 w-9 rounded-xl bg-brand-50 border border-brand-600/20 text-brand-700 flex items-center justify-center">
            <Award className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-extrabold text-ink">
              لوحة المتصدرين وتقدم اللاعبين المسجّلين
            </h2>
            <p className="text-xs text-ink-muted">
              تقدر تتابع قرب كل لاعب من الفوز وتمنح نقاط مكافأة إضافية عند الحاجة.
            </p>
          </div>
        </div>

        {leaderboard.length === 0 ? (
          <p className="text-sm text-ink-muted py-4">لا يوجد لاعبون مسجّلون حتى الآن.</p>
        ) : (
          <>
            {/* Mobile Player Cards */}
            <div className="md:hidden space-y-3">
              {leaderboard.map((player) => (
                <div
                  key={player.id}
                  className="rounded-2xl border border-line bg-app/70 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-extrabold text-sm text-ink block truncate">
                        {player.name}
                      </span>
                      <span className="text-xs text-ink-muted" dir="ltr">
                        {player.phone}
                      </span>
                    </div>
                    <span className="font-extrabold text-sm text-brand-800 shrink-0">
                      {new Intl.NumberFormat('en-US').format(player.pointsBalance)} نقطة
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-bold text-ink-muted">
                      <span>التقدم: {player.progressPercent}%</span>
                      <span>متبقي {player.remainingToFree}</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-200/80 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-l from-brand-700 to-turf-600"
                        style={{ width: `${player.progressPercent}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <Badge tone={player.freeBookingsEarned > 0 ? 'success' : 'neutral'}>
                      {player.freeBookingsEarned} حجز مجاني
                    </Badge>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setAdjustTarget(player);
                        setPointsDelta('100');
                        setAdjustNotes('');
                      }}
                    >
                      <PlusCircle className="w-3.5 h-3.5 text-brand-700" aria-hidden="true" />
                      <span>تعديل نقاط</span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Leaderboard Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead>
                  <tr className="border-b border-line text-xs text-ink-muted">
                    <th className="py-2.5 px-2 font-bold">اللاعب</th>
                    <th className="py-2.5 px-2 font-bold">الرصيد الحالي</th>
                    <th className="py-2.5 px-2 font-bold min-w-[180px]">التقدم للحجز المجاني</th>
                    <th className="py-2.5 px-2 font-bold">حجوزات مجانية فاز بها</th>
                    <th className="py-2.5 px-2 font-bold">تعديل نقاط</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {leaderboard.map((player) => (
                    <tr key={player.id}>
                      <td className="py-3 px-2">
                        <span className="font-bold text-ink block">{player.name}</span>
                        <span className="text-xs text-ink-muted" dir="ltr">
                          {player.phone}
                        </span>
                      </td>
                      <td className="py-3 px-2 font-extrabold text-brand-800 whitespace-nowrap">
                        {new Intl.NumberFormat('en-US').format(player.pointsBalance)} نقطة
                      </td>
                      <td className="py-3 px-2">
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px] font-bold text-ink-muted">
                            <span>{player.progressPercent}%</span>
                            <span>متبقي {player.remainingToFree}</span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-l from-brand-700 to-turf-600"
                              style={{ width: `${player.progressPercent}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-2">
                        <Badge tone={player.freeBookingsEarned > 0 ? 'success' : 'neutral'}>
                          {player.freeBookingsEarned} حجز مجاني
                        </Badge>
                      </td>
                      <td className="py-3 px-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setAdjustTarget(player);
                            setPointsDelta('100');
                            setAdjustNotes('');
                          }}
                        >
                          <PlusCircle className="w-3.5 h-3.5 text-brand-700" aria-hidden="true" />
                          <span>نقاط</span>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Bonus / Adjust Points Modal */}
      <Modal
        isOpen={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title={`تعديل نقاط ${adjustTarget?.name || ''}`}
        subtitle={`الرصيد الحالي: ${adjustTarget?.pointsBalance ?? 0} نقطة`}
      >
        <form onSubmit={handleAdjustPoints} className="space-y-4">
          <div>
            <label htmlFor="adj-pts" className="block text-xs font-bold text-ink mb-1">
              قيمة النقاط (+ للإضافة أو - للخصم)
            </label>
            <input
              id="adj-pts"
              type="number"
              required
              value={pointsDelta}
              onChange={(e) => setPointsDelta(e.target.value)}
              className="w-full min-h-11 px-3 rounded-xl border border-line text-sm font-bold"
            />
          </div>
          <div>
            <label htmlFor="adj-notes" className="block text-xs font-bold text-ink mb-1">
              السبب (يُحفظ في سجل النقاط)
            </label>
            <input
              id="adj-notes"
              type="text"
              required
              minLength={3}
              value={adjustNotes}
              onChange={(e) => setAdjustNotes(e.target.value)}
              placeholder="مثال: مكافأة الفوز بدوري النادي"
              className="w-full min-h-11 px-3 rounded-xl border border-line text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setAdjustTarget(null)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={isAdjusting}>
              {isAdjusting ? 'جاري التنفيذ...' : 'حفظ التعديل'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
