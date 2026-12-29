import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';

export const SETTINGS_UPDATED_EVENT = 'twins:platform-settings-updated';

const FALLBACK_SETTINGS = {
  platformFeeType: 'FIXED',
  platformFeeValue: 5,
  platformFeeMode: 'ADDED_TO_CUSTOMER',
  pointsPerBooking: 50,
  freeBookingThreshold: 5000,
  loyaltyEnabled: true,
  playstationEnabled: false,
  psRecurringEnabled: true,
  cashWalletNumber: '01067325586',
  currency: 'EGP',
};

export function notifyPlatformSettingsUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SETTINGS_UPDATED_EVENT));
  }
}

export function usePlatformSettings() {
  const [settings, setSettings] = useState(FALLBACK_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await api.get('/settings/public');
      if (res.data?.data?.settings) {
        setSettings({
          ...FALLBACK_SETTINGS,
          ...res.data.data.settings,
        });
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

  useEffect(() => {
    const onUpdated = () => refresh();
    window.addEventListener(SETTINGS_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(SETTINGS_UPDATED_EVENT, onUpdated);
  }, [refresh]);

  return { settings, isLoading, refresh };
}
