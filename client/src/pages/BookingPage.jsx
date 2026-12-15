import { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, Gift } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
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
  const navigate = useNavigate();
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

  const [repeatWeeks, setRepeatWeeks] = useState(1);
  const [recurringPreview, setRecurringPreview] = useState(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState(null);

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

  // Free reward cannot be combined with weekly recurring series
  useEffect(() => {
    if (selectedRewardCode && repeatWeeks > 1) {
      setRepeatWeeks(1);
    }
  }, [selectedRewardCode, repeatWeeks]);

  const isUsingFreeReward = Boolean(selectedRewardCode && selectedSlots.length === 1);

  const pricing = useMemo(
    () =>
      calculateSelectionPricing(selectedPitch, selectedSlots, platformSettings, {
        isFreeReward: isUsingFreeReward,
        fullPrepayment: repeatWeeks > 1 && !isUsingFreeReward,
      }),
    [selectedPitch, selectedSlots, platformSettings, isUsingFreeReward, repeatWeeks]
  );

  const currentStep = pricing ? 3 : selectedPitchId ? 2 : 1;

  const fetchRecurringPreview = useCallback(async () => {
    if (!selectedPitchId || !selectedDate || !pricing || repeatWeeks <= 1 || isUsingFreeReward) {
      setRecurringPreview(null);
      setPreviewError(null);
      return;
    }

    setIsLoadingPreview(true);
    setPreviewError(null);
    try {
      const res = await api.get(`/pitches/${selectedPitchId}/recurring-preview`, {
        params: {
          date: selectedDate,
          startTime: pricing.startTime,
          durationHours: pricing.durationHours,
          weeks: repeatWeeks,
        },
      });
      setRecurringPreview(res.data?.data?.preview || null);
    } catch (err) {
      setRecurringPreview(null);
      setPreviewError(
        err.response?.data?.message || 'تعذر التحقق من توفر الأسابيع القادمة.'
      );
    } finally {
      setIsLoadingPreview(false);
    }
  }, [
    selectedPitchId,
    selectedDate,
    pricing?.startTime,
    pricing?.durationHours,
    repeatWeeks,
    isUsingFreeReward,
  ]);

  useEffect(() => {
    fetchRecurringPreview();
  }, [fetchRecurringPreview]);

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
    setRepeatWeeks(1);
    setRecurringPreview(null);
    fetchAvailability();
  }, [selectedPitchId, selectedDate, clearSelection, fetchAvailability]);

  const handleCheckoutSubmit = async ({
    customerName,
    customerPhone,
    notes,
    rewardCode,
  }) => {
    if (!selectedPitch || !pricing) return;
    setIsSubmitting(true);
    try {
      // Free loyalty reward booking confirms directly without cash deposit
      if (rewardCode) {
        const lockPayload = {
          pitchId: selectedPitch.id,
          date: selectedDate,
          startTime: pricing.startTime,
          durationHours: pricing.durationHours,
          customerName,
          customerPhone,
          rewardCode,
        };
        if (notes) lockPayload.notes = notes;

        const lockRes = await api.post('/bookings/lock', lockPayload);
        const lockedBooking = lockRes.data?.data?.booking;
        const series = lockRes.data?.data?.series || null;
        const bookingsList = lockRes.data?.data?.bookings || (lockedBooking ? [lockedBooking] : []);

        setReceipt({
          booking: lockedBooking,
          bookings: bookingsList,
          series,
          payment: null,
        });
        clearSelection();
        setSelectedRewardCode('');
        setRepeatWeeks(1);
        setRecurringPreview(null);
        loadMyLoyalty();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        onNotify?.({
          type: 'success',
          message: 'مبروك! تم تأكيد حجزك المجاني بنجاح!',
        });
        return;
      }

      // Paid booking -> atomically lock slots for 10 minutes (DRAFT_LOCKED) and go to Cash Payment Page
      const draftPayload = {
        pitchId: selectedPitch.id,
        date: selectedDate,
        startTime: pricing.startTime,
        durationHours: pricing.durationHours,
      };
      if (customerName) draftPayload.customerName = customerName;
      if (customerPhone) draftPayload.customerPhone = customerPhone;
      if (repeatWeeks > 1) {
        draftPayload.repeatWeeks = repeatWeeks;
        draftPayload.skipConflicts = true;
      }
      if (notes) draftPayload.notes = notes;

      const draftRes = await api.post('/bookings/draft-lock', draftPayload);
      const data = draftRes.data?.data;
      const targetCode = data?.series?.seriesCode || data?.booking?.bookingCode;

      if (targetCode && data?.draftToken) {
        try {
          sessionStorage.setItem(`twins_draft_${targetCode.toUpperCase()}`, data.draftToken);
        } catch {
          // Ignore storage unavailability
        }
      }

      clearSelection();
      setRepeatWeeks(1);
      setRecurringPreview(null);
      navigate(`/pay/${encodeURIComponent(targetCode)}`, {
        state: { draftData: data },
      });
    } catch (err) {
      const status = err.response?.status;
      if (status === 409) {
        onNotify?.({
          type: 'warning',
          message:
            err.response?.data?.message ||
            'تم حجز أو تثبيت هذه الساعة للتو بواسطة لاعب آخر. تم تحديث الجدول المتاح.',
        });
        if (repeatWeeks > 1) {
          fetchRecurringPreview();
        } else {
          clearSelection();
        }
        fetchAvailability();
      } else if (status === 429) {
        onNotify?.({
          type: 'warning',
          message:
            'لديك بالفعل الحد الأقصى من الحجوزات المعلّقة. يرجى إتمام الدفع أو إلغاء أحدها أولاً.',
        });
      } else {
        onNotify?.({
          type: 'error',
          message: err.response?.data?.message || 'تعذر تأمين الميعاد. يرجى المحاولة مرة أخرى.',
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
        bookings={receipt.bookings}
        series={receipt.series}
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
                      : `ستكسب +${loyalty.pointsPerBooking} نقطة على كل ساعة لعب تؤكدها من حسابك`}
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
            <div className="bg-amber-50/90 border border-amber-300 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <span className="font-bold text-amber-950 flex items-center gap-2">
                <Award className="w-4 h-4 text-accent-600 shrink-0" aria-hidden="true" />
                <span>
                  <strong>تنبيه: الحجز بدون تسجيل دخول لا يحتسب لك نقاط ولاء.</strong> سجّل دخولك أو أنشئ حساباً مجاناً على الموقع لتكسب{' '}
                  <strong>+{platformSettings.pointsPerBooking} نقطة لكل ساعة لعب</strong> وتصل لحجز مجاني!
                </span>
              </span>
              <Link
                to="/login"
                className="font-extrabold text-brand-800 bg-white border border-amber-300 px-3 py-1.5 rounded-xl hover:bg-brand-50 transition-colors whitespace-nowrap"
              >
                تسجيل الدخول / حساب جديد ←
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
              repeatWeeks={repeatWeeks}
              onChangeRepeatWeeks={setRepeatWeeks}
              recurringPreview={recurringPreview}
              isLoadingPreview={isLoadingPreview}
              previewError={previewError}
              user={user}
              isSubmitting={isSubmitting}
              onSubmit={handleCheckoutSubmit}
              onClearSelection={() => {
                clearSelection();
                setRepeatWeeks(1);
                setRecurringPreview(null);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
