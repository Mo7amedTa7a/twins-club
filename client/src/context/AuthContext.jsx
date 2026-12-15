import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  api,
  clearAccessToken,
  refreshAuthSession,
  setAccessToken,
  setAuthFailureHandler,
} from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isInitializing, setIsInitializing] = useState(true);

  useEffect(() => {
    setAuthFailureHandler(() => setUser(null));
    return () => setAuthFailureHandler(null);
  }, []);

  // Restore session silently via HttpOnly refresh cookie (access token stays in memory only)
  useEffect(() => {
    let active = true;

    async function bootstrapSession() {
      try {
        const { accessToken, user: loadedUser } = await refreshAuthSession({
          useRecentCache: true,
        });
        if (!active) return;
        if (accessToken && loadedUser) {
          setUser(loadedUser);
        } else {
          setUser(null);
        }
      } catch {
        if (!active) return;
        setUser(null);
      } finally {
        if (active) setIsInitializing(false);
      }
    }

    bootstrapSession();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async ({ phone, password }) => {
    const res = await api.post('/auth/login', { phone, password });
    const { accessToken, user: loggedUser } = res.data?.data || {};
    setAccessToken(accessToken);
    setUser(loggedUser);
    return loggedUser;
  }, []);

  const register = useCallback(async ({ name, phone, email, password }) => {
    const payload = { name, phone, password };
    if (email && email.trim()) payload.email = email.trim();
    const res = await api.post('/auth/register', payload);
    const { accessToken, user: createdUser } = res.data?.data || {};
    setAccessToken(accessToken);
    setUser(createdUser);
    return createdUser;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      clearAccessToken();
      setUser(null);
    }
  }, []);

  const updateUser = useCallback((nextUser) => {
    if (nextUser) setUser(nextUser);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await api.get('/auth/me');
      const fresh = res.data?.data?.user;
      if (fresh) setUser(fresh);
      return fresh || null;
    } catch {
      return null;
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      isInitializing,
      isAuthenticated: Boolean(user),
      isAdmin: user?.role === 'admin' || user?.role === 'super_admin',
      isSuperAdmin: user?.role === 'super_admin',
      login,
      register,
      logout,
      updateUser,
      refreshUser,
    }),
    [user, isInitializing, login, register, logout, updateUser, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
