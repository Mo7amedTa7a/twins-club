import { Calendar, Clock, Gamepad2, Plus, RefreshCw } from 'lucide-react';
import { Badge } from '../../../../components/ui/Badge.jsx';
import { Button } from '../../../../components/ui/Button.jsx';
import { Skeleton } from '../../../../components/ui/Skeleton.jsx';
import {
  addDays,
  formatDateAr,
  formatSlotRangeAr,
  getTodayDateStr,
} from '../../../../utils/bookingPricing.js';
import { PS_UI_CONFIG } from '../../config.js';

export function PSScheduleBoard({
  date,
  onChangeDate,
  schedule,
  isLoading,
  error,
  onRetry,
  onOpenWalkIn,
  onSelectBooking,
  canCreateManualBooking,
}) {
  const today = getTodayDateStr();

  return (
    <div className="space-y-5">
      {/* Date Picker Bar */}
      <section className="bg-surface border border-line rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 text-sm font-extrabold text-ink">
            <Calendar className="w-4 h-4 text-indigo-700" />
            <span>{formatDateAr(date)}</span>
          </div>
          <input
            type="date"
            value={date}
            onChange={(e) => onChangeDate(e.target.value)}
            className="min-h-10 px-3 rounded-xl border border-line bg-surface text-xs font-bold"
          />
          <div className="flex items-center gap-1.5">
            <Button variant="secondary" size="sm" onClick={() => onChangeDate(today)}>
              اليوم
            </Button>
            <Button variant="secondary" size="sm" onClick={() => onChangeDate(addDays(today, 1))}>
              غداً
            </Button>
          </div>
        </div>

        <Button variant="secondary" size="sm" onClick={onRetry} disabled={isLoading}>
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          <span>تحديث الجدول</span>
        </Button>
      </section>

      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-44 rounded-2xl" />
          <Skeleton className="h-44 rounded-2xl" />
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center space-y-2">
          <p className="text-sm font-bold text-red-700">{error}</p>
          <Button variant="secondary" size="sm" onClick={onRetry}>
            إعادة المحاولة
          </Button>
        </div>
      ) : schedule.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-ink-muted">
          لا توجد أجهزة بلايستيشن مضافة حتى الآن. أضف الأجهزة من تبويب <strong>إدارة الأجهزة</strong>.
        </div>
      ) : (
        <div className="space-y-4">
          {schedule.map(({ console: psConsole, slots }) => (
            <section
              key={psConsole.id}
              className="bg-surface border border-line rounded-2xl overflow-hidden shadow-2xs"
            >
              <div className="bg-indigo-50/75 border-b border-line px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="h-8 px-2.5 rounded-xl bg-indigo-700 text-white text-xs font-extrabold flex items-center gap-1">
                    <Gamepad2 className="w-3.5 h-3.5" />
                    <span>#{psConsole.consoleNumber}</span>
                  </span>
                  <h3 className="text-sm font-extrabold text-indigo-950">{psConsole.name}</h3>
                  <Badge tone={psConsole.isActive ? 'brand' : 'neutral'}>
                    {PS_UI_CONFIG.consoleTypeLabels[psConsole.type] || psConsole.type}
                  </Badge>
                </div>

                {canCreateManualBooking && psConsole.isActive && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      onOpenWalkIn({
                        console: psConsole,
                        date,
                        startTime: slots.find((s) => s.status === 'AVAILABLE')?.startTime || '16:00',
                      })
                    }
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>حجز يدوي</span>
                  </Button>
                )}
              </div>

              <div className="p-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
                {slots.map((slot) => {
                  const isBooked = slot.status === 'BOOKED';
                  const isReview = slot.status === 'PENDING_ADMIN_REVIEW';
                  const isLocked = slot.status === 'LOCKED';
                  const isAvailable = slot.status === 'AVAILABLE';

                  let style = 'bg-slate-50 border-slate-200 text-slate-400';
                  if (isAvailable) {
                    style =
                      'bg-emerald-50/60 border-emerald-200 text-emerald-950 hover:border-emerald-500 cursor-pointer';
                  } else if (isBooked) {
                    style =
                      'bg-indigo-600 border-indigo-700 text-white hover:bg-indigo-700 cursor-pointer';
                  } else if (isReview) {
                    style =
                      'bg-amber-100 border-amber-400 text-amber-950 hover:bg-amber-200 cursor-pointer';
                  } else if (isLocked) {
                    style = 'bg-amber-50 border-amber-200 text-amber-800';
                  }

                  return (
                    <button
                      key={slot.startHour}
                      type="button"
                      disabled={!isAvailable && !slot.booking}
                      onClick={() => {
                        if (slot.booking) {
                          onSelectBooking(slot.booking);
                        } else if (isAvailable && canCreateManualBooking) {
                          onOpenWalkIn({
                            console: psConsole,
                            date,
                            startTime: slot.startTime,
                          });
                        }
                      }}
                      className={`rounded-xl border p-2.5 text-right transition-all ${style}`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-bold">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>
                          {isAvailable
                            ? 'متاح'
                            : isBooked
                              ? PS_UI_CONFIG.playModeShort[slot.booking?.playMode] || 'محجوز'
                              : isReview
                                ? 'مراجعة'
                                : isLocked
                                  ? 'معلق'
                                  : 'انتهى'}
                        </span>
                      </div>
                      <p className="text-[11px] font-extrabold mt-1" dir="ltr">
                        {formatSlotRangeAr(slot.startTime, slot.endTime)}
                      </p>
                      {slot.booking && (
                        <p className="text-[10px] truncate mt-0.5 opacity-90 font-bold">
                          {slot.booking.customerName || slot.booking.bookingCode}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
