import { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, Gift } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookingHero } from '../components/booking/BookingHero.jsx';
import { BookingReceipt } from '../components/booking/BookingReceipt.jsx';
import { BookingSummaryPanel } from '../components/booking/BookingSummaryPanel.jsx';
import { PitchDateBar } from '../components/booking/PitchDateBar.jsx';
import { SlotGrid } from '../components/booking/SlotGrid.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { usePlatformSettings } from '../hooks/usePlatformSettings.js';
import { useSlotSelection } from '../hooks/useSlotSelection.js';
import { api } from '../lib/api.js';
import {
  addDays,
  buildDateStrip,
  calculateSelectionPricing,
} from '../utils/bookingPricing.js';

export function BookingPage({ onNotify }) {
  const { user, isAuthenticated } = useAuth();
  const { settings: platformSettings } = usePlatformSettings();
  const [searchParams] = useSearchParams();
  const initialPitchParam = searchParams.get('pitch') || '';

  const dates = useMemo(() => buildDateStrip(14), []);

  const [pitches, setPitches] = useState([]);
  const [isLoadingPitches, setIsLoadingPitches] = useState(true);
  const [pitchesError, setPitchesError] = useState(null);

  const [selectedPitchId, setSelectedPitchId] = useState(initialPitchParam);
  const [selectedDate, setSelectedDate] = useState(dates[0].dateStr);

  const [slots, setSlots] = useState([]);
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);
  const [slotsError, setSlotsError] = useState(null);

  const [loyalty, setLoyalty] = useState(null);
  const [selectedRewardCode, setSelectedRewardCode] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [receipt, setReceipt] = useState(null);

  const selectedPitch = useMemo(
    () => pitches.find((p) => p.id === selectedPitchId) || null,
    [pitches, selectedPitchId]
  );

  const otherPitch = useMemo(
    () => pitches.find((p) => p.id !== selectedPitchId) || null,
    [pitches, selectedPitchId]
  );

  const availableCount = useMemo(
    () => slots.filter((s) => s.status === 'AVAILABLE').length,
    [slots]
  );

  const {
    selectedHours,
    selectedSlots,
    notice: selectionNotice,
    toggleSlot,
    clearSelection,
  } = useSlotSelection(slots, selectedPitch?.maxBookingHours || 4);

  // Clear reward toggle if user selects more than 1 hour (free reward = 1 hour)
  useEffect(() => {
    if (selectedSlots.length !== 1 && selectedRewardCode) {
      setSelectedRewardCode('');
    }
  }, [selectedSlots.length, selectedRewardCode]);

  const isUsingFreeReward = Boolean(selectedRewardCode && selectedSlots.length === 1);

  const pricing = useMemo(
    () =>
      calculateSelectionPricing(selectedPitch, selectedSlots, platformSettings, {
        isFreeReward: isUsingFreeReward,
      }),
    [selectedPitch, selectedSlots, platformSettings, isUsingFreeReward]
  );

  const currentStep = pricing ? 3 : selectedPitchId ? 2 : 1;

  const loadMyLoyalty = useCallback(async () => {
    if (!isAuthenticated) {
      setLoyalty(null);
      return;
    }
    try {
      const res = await api.get('/settings/loyalty/me');
      setLoyalty(res.data?.data?.loyalty || null);
    } catch {
      // Non-blocking
    }
  }, [isAuthenticated]);

  const fetchPitches = useCallback(async () => {
    setIsLoadingPitches(true);
    setPitchesError(null);
    try {
      const res = await api.get('/pitches');
      const list = res.data?.data?.pitches || [];
      setPitches(list);
      if (list.length > 0) {
        setSelectedPitchId((curr) =>
          list.some((p) => p.id === curr) ? curr : list[0].id
        );
      }
    } catch (err) {
      setPitchesError(
        err.response?.data?.message || 'تعذر تحميل قائمة الملاعب. يرجى المحاولة مرة أخرى.'
      );
    } finally {
      setIsLoadingPitches(false);
    }
  }, []);

  const fetchAvailability = useCallback(async () => {
    if (!selectedPitchId || !selectedDate) return;
    setIsLoadingSlots(true);
    setSlotsError(null);
    try {
      const res = await api.get(`/pitches/${selectedPitchId}/availability`, {
        params: { date: selectedDate },
      });
      setSlots(res.data?.data?.slots || []);
    } catch (err) {
      setSlotsError(
        err.response?.data?.message || 'تعذر تحميل المواعيد المتاحة. يرجى إعادة المحاولة.'
      );
    } finally {
      setIsLoadingSlots(false);
    }
  }, [selectedPitchId, selectedDate]);

  useEffect(() => {
    fetchPitches();
  }, [fetchPitches]);

  useEffect(() => {
    loadMyLoyalty();
  }, [loadMyLoyalty]);

  useEffect(() => {
    clearSelection();
    setSelectedRewardCode('');
    fetchAvailability();
  }, [selectedPitchId, selectedDate, clearSelection, fetchAvailability]);

  const handleCheckoutSubmit = async ({
    customerName,
    customerPhone,
    paymentMethod,
    notes,
    rewardCode,
  }) => {
    if (!selectedPitch || !pricing) return;
    setIsSubmitting(true);
    try {
      const lockPayload = {
        pitchId: selectedPitch.id,
        date: selectedDate,
        startTime: pricing.startTime,
        durationHours: pricing.durationHours,
        customerName,
        customerPhone,
      };
      if (notes) lockPayload.notes = notes;
      if (rewardCode) lockPayload.rewardCode = rewardCode;

      const lockRes = await api.post('/bookings/lock', lockPayload);
      const lockedBooking = lockRes.data?.data?.booking;

      let initiatedPayment = null;
      if (lockedBooking.status === 'PENDING_PAYMENT') {
        try {
          const payRes = await api.post('/payments/initiate', {
            bookingCode: lockedBooking.bookingCode,
            customerPhone,
            paymentMethod,
          });
          initiatedPayment = payRes.data?.data?.payment || null;
        } catch {
          // Lock succeeded; payment intent can be retried if needed
        }
      }

      setReceipt({ booking: lockedBooking, payment: initiatedPayment });
      clearSelection();
      setSelectedRewardCode('');
      loadMyLoyalty();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      onNotify?.({
        type: 'success',
        message: lockedBooking.isFreeRewardBooking
          ? 'مبروك! تم تأكيد حجزك المجاني بنجاح!'
          : 'تم تثبيت الميعاد بنجاح! احتفظ بكود الحجز لإتمام العربون.',
      });
    } catch (err) {
      const status = err.response?.status;
      if (status === 409) {
        onNotify?.({
          type: 'warning',
          message: 'تم حجز هذه الساعة للتو بواسطة لاعب آخر. تم تحديث الجدول المتاح.',
        });
        clearSelection();
        fetchAvailability();
      } else if (status === 429) {
        onNotify?.({
          type: 'warning',
          message:
            'لديك بالفعل الحد الأقصى من الحجوزات المعلّقة. يرجى إتمام أحدها أو إلغاؤه أولاً.',
        });
      } else {
        onNotify?.({
          type: 'error',
          message: err.response?.data?.message || 'تعذر تثبيت الحجز. يرجى المحاولة مرة أخرى.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (receipt) {
    return (
      <BookingReceipt
        booking={receipt.booking}
        payment={receipt.payment}
        onNewBooking={() => {
          setReceipt(null);
          fetchAvailability();
        }}
      />
    );
  }

  const availableRewards = (loyalty?.rewards || []).filter(
    (r) => r.status === 'PENDING_CLAIM'
  );

  return (
    <div className={pricing ? 'pb-24 lg:pb-0' : ''}>
      <BookingHero
        currentStep={currentStep}
        activePitchName={selectedPitch?.name}
        availableCount={availableCount}
      />

      {/* Compact Loyalty Bar (Registered User Progress OR Guest Invite) */}
      {platformSettings.loyaltyEnabled && (
        <div className="mb-5">
          {isAuthenticated && loyalty ? (
            <div className="bg-surface border border-brand-600/25 rounded-2xl p-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
              <div className="flex items-center gap-3">
                <span className="h-10 w-10 rounded-xl bg-amber-50 border border-amber-200 text-accent-600 flex items-center justify-center shrink-0">
                  {availableRewards.length > 0 ? (
                    <Gift className="w-5 h-5" aria-hidden="true" />
                  ) : (
                    <Award className="w-5 h-5" aria-hidden="true" />
                  )}
                </span>
                <div>
                  <div className="text-xs sm:text-sm font-extrabold text-ink">
                    رصيد نقاطك:{' '}
                    <span className="text-brand-700">
                      {new Intl.NumberFormat('en-US').format(loyalty.pointsBalance)}
                    </span>{' '}
                    / {new Intl.NumberFormat('en-US').format(loyalty.freeBookingThreshold)} نقطة
                  </div>
                  <div className="text-[11px] text-ink-muted">
                    {availableRewards.length > 0
                      ? `لديك ${availableRewards.length} قسيمة حجز مجاني جاهزة للاستخدام الآن!`
                      : `ستكسب +${loyalty.pointsPerBooking} نقطة فور تأكيد حجزك القادم`}
                  </div>
                </div>
              </div>

              <div className="sm:w-52 space-y-1">
                <div className="flex justify-between text-[11px] font-bold text-ink-muted">
                  <span>التقدم نحو حجز مجاني</span>
                  <span className="text-brand-700">{loyalty.progressPercent}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-brand-700 to-turf-600 transition-all duration-500"
                    style={{ width: `${loyalty.progressPercent}%` }}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-brand-50/75 border border-brand-600/20 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-brand-900 flex items-center gap-2">
                <Award className="w-4 h-4 text-accent-600 shrink-0" aria-hidden="true" />
                <span>
                  سجّل دخولك لتكسب{' '}
                  <strong>+{platformSettings.pointsPerBooking} نقطة</strong> على كل حجز مؤكد
                  وتصل لحجز مجاني عند{' '}
                  {new Intl.NumberFormat('en-US').format(platformSettings.freeBookingThreshold)}{' '}
                  نقطة!
                </span>
              </span>
              <Link
                to="/login"
                className="font-extrabold text-brand-700 hover:underline whitespace-nowrap"
              >
                تسجيل / إنشاء حساب ←
              </Link>
            </div>
          )}
        </div>
      )}

      {pitchesError ? (
        <div className="bg-surface border border-red-200 rounded-2xl p-6 text-center space-y-3">
          <p className="text-sm font-bold text-red-800">{pitchesError}</p>
          <button
            type="button"
            onClick={fetchPitches}
            className="min-h-11 px-4 py-2 rounded-xl bg-brand-700 text-white text-sm font-bold cursor-pointer"
          >
            إعادة المحاولة
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-5">
            <PitchDateBar
              pitches={pitches}
              isLoadingPitches={isLoadingPitches}
              selectedPitchId={selectedPitchId}
              onSelectPitch={setSelectedPitchId}
              dates={dates}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
            />

            <SlotGrid
              slots={slots}
              currency={selectedPitch?.currency || 'EGP'}
              isLoading={isLoadingSlots || isLoadingPitches}
              error={slotsError}
              onRetry={fetchAvailability}
              selectedHours={selectedHours}
              onToggleSlot={toggleSlot}
              selectionNotice={selectionNotice}
              otherPitch={otherPitch}
              onSwitchPitch={setSelectedPitchId}
              onNextDay={() => setSelectedDate((d) => addDays(d, 1))}
              maxBookingHours={selectedPitch?.maxBookingHours || 4}
            />
          </div>

          <div className="lg:col-span-4 lg:sticky lg:top-20 lg:self-start">
            <BookingSummaryPanel
              pitch={selectedPitch}
              dateStr={selectedDate}
              selectedSlots={selectedSlots}
              pricing={pricing}
              platformSettings={platformSettings}
              availableRewards={availableRewards}
              selectedRewardCode={selectedRewardCode}
              onSelectRewardCode={setSelectedRewardCode}
              user={user}
              isSubmitting={isSubmitting}
              onSubmit={handleCheckoutSubmit}
              onClearSelection={clearSelection}
            />
          </div>
        </div>
      )}
    </div>
  );
}
