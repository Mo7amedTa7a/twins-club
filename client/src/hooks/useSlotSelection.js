import { useCallback, useEffect, useMemo, useState } from 'react';

/**
 * Manages single-hour and consecutive multi-hour slot selection with instant validation.
 * Prevents skipping over booked, locked, or past slots and enforces maxBookingHours.
 */
export function useSlotSelection(slots = [], maxBookingHours = 4) {
  const [selectedHours, setSelectedHours] = useState([]);
  const [notice, setNotice] = useState(null);

  const slotByHour = useMemo(() => {
    const map = new Map();
    for (const s of slots) {
      map.set(s.startHour, s);
    }
    return map;
  }, [slots]);

  // Drop stale selections whenever slots refresh and a selected hour becomes unavailable
  useEffect(() => {
    setSelectedHours((prev) => {
      if (prev.length === 0) return prev;
      const stillValid = prev.every((h) => slotByHour.get(h)?.status === 'AVAILABLE');
      return stillValid ? prev : [];
    });
  }, [slotByHour]);

  const clearSelection = useCallback(() => {
    setSelectedHours([]);
    setNotice(null);
  }, []);

  const toggleSlot = useCallback(
    (slot) => {
      if (!slot || slot.status !== 'AVAILABLE') return;
      const hour = slot.startHour;
      setNotice(null);

      setSelectedHours((prev) => {
        if (prev.length === 0) {
          return [hour];
        }

        const min = prev[0];
        const max = prev[prev.length - 1];

        // Toggle off single slot or trim range boundary
        if (prev.length === 1 && hour === min) {
          return [];
        }
        if (hour === min) {
          return prev.slice(1);
        }
        if (hour === max) {
          return prev.slice(0, -1);
        }

        // Clicking inside an already-selected range shrinks to that single hour
        if (prev.includes(hour)) {
          return [hour];
        }

        // Extending from either edge or filling a contiguous span
        const nextMin = Math.min(min, hour);
        const nextMax = Math.max(max, hour);
        const nextSpanLength = nextMax - nextMin + 1;

        if (nextSpanLength > maxBookingHours) {
          setNotice(
            `الحد الأقصى للحجز الواحد هو ${maxBookingHours} ساعات متتالية. تم بدء اختيار جديد من هذه الساعة.`
          );
          return [hour];
        }

        const candidateHours = [];
        let allAvailable = true;
        for (let h = nextMin; h <= nextMax; h += 1) {
          if (slotByHour.get(h)?.status !== 'AVAILABLE') {
            allAvailable = false;
            break;
          }
          candidateHours.push(h);
        }

        if (!allAvailable) {
          setNotice('يجب اختيار ساعات متتالية دون تخطي ساعات محجوزة - تم بدء اختيار جديد.');
          return [hour];
        }

        return candidateHours;
      });
    },
    [maxBookingHours, slotByHour]
  );

  const selectedSlots = useMemo(
    () => selectedHours.map((h) => slotByHour.get(h)).filter(Boolean),
    [selectedHours, slotByHour]
  );

  return {
    selectedHours,
    selectedSlots,
    notice,
    clearNotice: () => setNotice(null),
    toggleSlot,
    clearSelection,
  };
}
