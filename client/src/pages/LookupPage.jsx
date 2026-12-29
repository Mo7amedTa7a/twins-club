import { Suspense, lazy, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Gamepad2, Trophy } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { BookingLookupView } from '../components/booking/BookingLookupView.jsx';
import { Skeleton } from '../components/ui/Skeleton.jsx';
import { usePlatformSettings } from '../hooks/usePlatformSettings.js';

const PSLookupSection = lazy(() =>
  import('../modules/playstation/components/PSLookupSection.jsx').then((m) => ({
    default: m.PSLookupSection,
  }))
);

export function LookupPage({ onNotify }) {
  const { settings } = usePlatformSettings();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab =
    searchParams.get('tab') === 'playstation' && settings.playstationEnabled
      ? 'playstation'
      : 'pitches';

  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => {
    if (!settings.playstationEnabled && activeTab === 'playstation') {
      setActiveTab('pitches');
    } else if (searchParams.get('tab') === 'playstation' && settings.playstationEnabled) {
      setActiveTab('playstation');
    }
  }, [settings.playstationEnabled, searchParams, activeTab]);

  const handleTabChange = (nextTab) => {
    setActiveTab(nextTab);
    if (nextTab === 'playstation') {
      setSearchParams({ tab: 'playstation' }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {settings.playstationEnabled && (
        <div
          role="tablist"
          aria-label="نوع الاستعلام"
          className="grid grid-cols-2 gap-1.5 p-1.5 bg-surface border border-line rounded-2xl shadow-2xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'pitches'}
            onClick={() => handleTabChange('pitches')}
            className={`relative inline-flex items-center justify-center gap-2 min-h-11 px-3 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition-colors cursor-pointer ${
              activeTab === 'pitches'
                ? 'text-white'
                : 'text-ink-muted hover:text-ink hover:bg-slate-100/70'
            }`}
          >
            {activeTab === 'pitches' && (
              <motion.span
                layoutId="lookup-active-tab"
                transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                className="absolute inset-0 rounded-xl bg-brand-900 shadow-sm"
              />
            )}
            <Trophy className="relative z-10 w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="relative z-10">حجوزات الملاعب والنقاط</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'playstation'}
            onClick={() => handleTabChange('playstation')}
            className={`relative inline-flex items-center justify-center gap-2 min-h-11 px-3 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition-colors cursor-pointer ${
              activeTab === 'playstation'
                ? 'text-white'
                : 'text-ink-muted hover:text-ink hover:bg-slate-100/70'
            }`}
          >
            {activeTab === 'playstation' && (
              <motion.span
                layoutId="lookup-active-tab"
                transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                className="absolute inset-0 rounded-xl bg-indigo-700 shadow-sm"
              />
            )}
            <Gamepad2 className="relative z-10 w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="relative z-10">حجوزات البلايستيشن</span>
          </button>
        </div>
      )}

      <AnimatePresence mode="wait">
        {activeTab === 'playstation' && settings.playstationEnabled ? (
          <motion.div
            key="playstation"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            <Suspense
              fallback={
                <div className="space-y-4">
                  <Skeleton className="h-44 w-full rounded-3xl" />
                  <Skeleton className="h-32 w-full rounded-3xl" />
                </div>
              }
            >
              <PSLookupSection onNotify={onNotify} />
            </Suspense>
          </motion.div>
        ) : (
          <motion.div
            key="pitches"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            <BookingLookupView onNotify={onNotify} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
