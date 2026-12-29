import axios from 'axios';

// Keep short-lived access tokens strictly in memory (never in localStorage)
let accessToken = null;
let refreshPromise = null;
let lastRefreshResult = null;
let authFailureHandler = null;

const BOOTSTRAP_CACHE_TTL_MS = 2000;
const REFRESH_LOCK_NAME = 'twins-club-auth-refresh';

export function setAccessToken(token) {
  accessToken = token || null;
  lastRefreshResult = null;
}

export function getAccessToken() {
  return accessToken;
}

export function clearAccessToken() {
  accessToken = null;
  lastRefreshResult = null;
}

export function setAuthFailureHandler(handler) {
  authFailureHandler = typeof handler === 'function' ? handler : null;
}

const baseURL = `${import.meta.env.VITE_API_URL ?? ''}/api`;

export const api = axios.create({
  baseURL,
  withCredentials: true,
  timeout: 15000,
});

function withCrossTabRefreshLock(task) {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request(REFRESH_LOCK_NAME, task);
  }
  return task();
}

/**
 * Single-flight session refresh shared across AuthProvider bootstrap and 401 retries.
 * Prevents React StrictMode double-mounts, concurrent 401s, or simultaneous tabs
 * from sending duplicate rotating refresh cookies and tripping reuse detection.
 */
export function refreshAuthSession({ useRecentCache = false, optional = false } = {}) {
  if (
    useRecentCache &&
    lastRefreshResult &&
    Date.now() - lastRefreshResult.timestamp < BOOTSTRAP_CACHE_TTL_MS
  ) {
    if (lastRefreshResult.error) {
      return Promise.reject(lastRefreshResult.error);
    }
    return Promise.resolve(lastRefreshResult.data);
  }

  if (!refreshPromise) {
    refreshPromise = withCrossTabRefreshLock(async () => {
      try {
        const res = await api.post(optional ? '/auth/refresh?optional=1' : '/auth/refresh');
        const { accessToken: newToken = null, user = null } = res.data?.data || {};
        accessToken = newToken;
        const data = { accessToken: newToken, user };
        lastRefreshResult = { data, error: null, timestamp: Date.now() };
        return data;
      } catch (err) {
        accessToken = null;
        lastRefreshResult = { data: null, error: err, timestamp: Date.now() };
        throw err;
      }
    }).finally(() => {
      refreshPromise = null;
    });
  }

  return refreshPromise;
}

api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;
    const requestUrl = originalRequest?.url || '';

    if (
      status !== 401 ||
      !originalRequest ||
      originalRequest._retry ||
      requestUrl.includes('/auth/')
    ) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    // If another concurrent request already rotated the access token, retry immediately
    const sentAuthHeader = originalRequest.headers?.Authorization;
    if (accessToken && sentAuthHeader !== `Bearer ${accessToken}`) {
      originalRequest.headers.Authorization = `Bearer ${accessToken}`;
      return api(originalRequest);
    }

    try {
      const { accessToken: freshToken } = await refreshAuthSession();
      if (!freshToken) {
        clearAccessToken();
        authFailureHandler?.();
        return Promise.reject(error);
      }

      originalRequest.headers.Authorization = `Bearer ${freshToken}`;
      return api(originalRequest);
    } catch (refreshError) {
      clearAccessToken();
      authFailureHandler?.();
      return Promise.reject(refreshError);
    }
  }
);
