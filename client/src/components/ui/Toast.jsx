import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

const STYLES = {
  success: {
    wrap: 'bg-emerald-50/95 border-emerald-300 text-emerald-950 shadow-emerald-900/10',
    Icon: CheckCircle2,
    iconColor: 'text-turf-700',
  },
  error: {
    wrap: 'bg-red-50/95 border-red-300 text-red-950 shadow-red-900/10',
    Icon: AlertCircle,
    iconColor: 'text-red-600',
  },
  warning: {
    wrap: 'bg-amber-50/95 border-amber-300 text-amber-950 shadow-amber-900/10',
    Icon: AlertCircle,
    iconColor: 'text-accent-600',
  },
  info: {
    wrap: 'bg-brand-50/95 border-brand-600/30 text-brand-900 shadow-brand-900/10',
    Icon: Info,
    iconColor: 'text-brand-700',
  },
};

export function Toast({ toast, onDismiss }) {
  const style = toast ? STYLES[toast.type] || STYLES.info : STYLES.info;
  const { wrap, Icon, iconColor } = style;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-20 inset-x-4 sm:inset-x-auto sm:left-6 z-50 max-w-md pointer-events-none"
    >
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className={`pointer-events-auto flex items-start gap-3 rounded-2xl border px-4 py-3.5 shadow-xl backdrop-blur ${wrap}`}
          >
            <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${iconColor}`} aria-hidden="true" />
            <div className="flex-1 text-sm font-semibold leading-relaxed">
              {toast.message}
            </div>
            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                aria-label="إغلاق الإشعار"
                className="p-1 rounded-lg hover:bg-black/5 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
