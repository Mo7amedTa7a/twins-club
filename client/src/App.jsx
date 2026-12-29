import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell.jsx';
import { Skeleton } from './components/ui/Skeleton.jsx';
import { Toast } from './components/ui/Toast.jsx';
import { BookingPage } from './pages/BookingPage.jsx';
import { CashPaymentPage } from './pages/CashPaymentPage.jsx';
import { LandingPage } from './pages/LandingPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { LookupPage } from './pages/LookupPage.jsx';
import { ProfilePage } from './pages/ProfilePage.jsx';
import { PSErrorBoundary } from './modules/playstation/components/PSErrorBoundary.jsx';

const PSBookingPage = lazy(() =>
  import('./modules/playstation/pages/PSBookingPage.jsx').then((m) => ({
    default: m.PSBookingPage,
  }))
);

const PSCashPaymentPage = lazy(() =>
  import('./modules/playstation/pages/PSCashPaymentPage.jsx').then((m) => ({
    default: m.PSCashPaymentPage,
  }))
);

const AdminPage = lazy(() =>
  import('./pages/AdminPage.jsx').then((m) => ({ default: m.AdminPage }))
);

const SuperAdminPage = lazy(() =>
  import('./pages/SuperAdminPage.jsx').then((m) => ({ default: m.SuperAdminPage }))
);

function RouteFallback() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-24 w-full rounded-2xl" />
      <Skeleton className="h-72 w-full rounded-2xl" />
    </div>
  );
}

export default function App() {
  const [toast, setToast] = useState(null);

  const notify = useCallback((nextToast) => {
    setToast({ id: Date.now(), ...nextToast });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <AppShell>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/book" element={<BookingPage onNotify={notify} />} />
          <Route path="/pay/:code" element={<CashPaymentPage onNotify={notify} />} />
          <Route
            path="/playstation"
            element={
              <PSErrorBoundary>
                <PSBookingPage onNotify={notify} />
              </PSErrorBoundary>
            }
          />
          <Route
            path="/playstation/pay/:code"
            element={
              <PSErrorBoundary>
                <PSCashPaymentPage onNotify={notify} />
              </PSErrorBoundary>
            }
          />
          <Route path="/lookup" element={<LookupPage onNotify={notify} />} />
          <Route path="/profile" element={<ProfilePage onNotify={notify} />} />
          <Route path="/login" element={<LoginPage onNotify={notify} />} />
          <Route path="/admin" element={<AdminPage initialTab="schedule" onNotify={notify} />} />
          <Route
            path="/admin/bookings"
            element={<AdminPage initialTab="bookings" onNotify={notify} />}
          />
          <Route path="/super-admin" element={<SuperAdminPage onNotify={notify} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </AppShell>
  );
}
