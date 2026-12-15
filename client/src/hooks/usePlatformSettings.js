import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';

const FALLBACK_SETTINGS = {
  platformFeeType: 'FIXED',
  platformFeeValue: 5,
  platformFeeMode: 'ADDED_TO_CUSTOMER',
  pointsPerBooking: 50,
  freeBookingThreshold: 5000,
  loyaltyEnabled: true,
  cashWalletNumber: '01067325586',
  currency: 'EGP',
};

export function usePlatformSettings() {
  const [settings, setSettings] = useState(FALLBACK_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await api.get('/settings/public');
      if (res.data?.data?.settings) {
        setSettings(res.data.data.settings);
      }
    } catch {
      // Keep safe defaults on transient failure
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { settings, isLoading, refresh };
}
