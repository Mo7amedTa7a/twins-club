import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';

export function useHealth() {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchHealth = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await api.get('/health');
      setData(response.data);
    } catch (err) {
      const message =
        err.response?.data?.message || 'تعذر الاتصال بالخادم. يرجى المحاولة مرة أخرى.';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHealth();
  }, [fetchHealth]);

  return { data, isLoading, error, retry: fetchHealth };
}
