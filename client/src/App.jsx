import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell.jsx';
import { Skeleton } from './components/ui/Skeleton.jsx';
import { Toast } from './components/ui/Toast.jsx';
import { BookingPage } from './pages/BookingPage.jsx';
import { LandingPage } from './pages/LandingPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { LookupPage } from './pages/LookupPage.jsx';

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
          <Route path="/lookup" element={<LookupPage onNotify={notify} />} />
          <Route path="/login" element={<LoginPage onNotify={notify} />} />
          <Route path="/admin" element={<AdminPage onNotify={notify} />} />
          <Route path="/super-admin" element={<SuperAdminPage onNotify={notify} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </AppShell>
  );
}
