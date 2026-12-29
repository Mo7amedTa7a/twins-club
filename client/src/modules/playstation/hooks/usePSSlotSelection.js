import { useCallback, useEffect, useMemo, useState } from 'react';

export function usePSSlotSelection(slots, maxHours = 6) {
  const [selectedHours, setSelectedHours] = useState([]);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    setSelectedHours((prev) => {
      if (prev.length === 0) return prev;
      const availableSet = new Set(
        slots.filter((s) => s.status === 'AVAILABLE').map((s) => s.startHour)
      );
      const valid = prev.filter((h) => availableSet.has(h));
      return valid.length === prev.length ? prev : valid;
    });
  }, [slots]);

  const clearSelection = useCallback(() => {
    setSelectedHours([]);
    setNotice(null);
  }, []);

  const toggleSlot = useCallback(
    (slot) => {
      if (!slot || slot.status !== 'AVAILABLE') return;
      setNotice(null);

      setSelectedHours((prev) => {
        const hour = slot.startHour;
        if (prev.length === 0) return [hour];

        const sorted = [...prev].sort((a, b) => a - b);
        const min = sorted[0];
        const max = sorted[sorted.length - 1];

        if (prev.includes(hour)) {
          if (hour === min) return sorted.slice(1);
          if (hour === max) return sorted.slice(0, -1);
          return [hour];
        }

        if (hour === max + 1 || hour === min - 1) {
          if (sorted.length >= maxHours) {
            setNotice(`الحد الأقصى للحجز الواحد هو ${maxHours} ساعات متتالية.`);
            return sorted;
          }
          return [...sorted, hour].sort((a, b) => a - b);
        }

        setNotice('تم بدء اختيار جديد لأن الساعات يجب أن تكون متتالية.');
        return [hour];
      });
    },
    [maxHours]
  );

  const selectedSlots = useMemo(() => {
    const map = new Map(slots.map((s) => [s.startHour, s]));
    return [...selectedHours]
      .sort((a, b) => a - b)
      .map((h) => map.get(h))
      .filter(Boolean);
  }, [slots, selectedHours]);

  return {
    selectedHours,
    selectedSlots,
    notice,
    toggleSlot,
    clearSelection,
  };
}
