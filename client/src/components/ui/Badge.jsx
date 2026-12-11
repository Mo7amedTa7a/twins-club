const TONES = {
  brand: 'bg-brand-50 text-brand-700 border-brand-600/25',
  success: 'bg-emerald-50 text-turf-700 border-emerald-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-300',
  danger: 'bg-red-50 text-red-700 border-red-200',
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
};

export function Badge({ children, tone = 'neutral', className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold border ${
        TONES[tone] || TONES.neutral
      } ${className}`}
    >
      {children}
    </span>
  );
}
