import { motion } from 'framer-motion';

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  disabled = false,
  type = 'button',
  ...props
}) {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer select-none';

  const sizes = {
    sm: 'min-h-11 px-3.5 py-2 text-xs',
    md: 'min-h-11 px-4 py-2.5 text-sm',
    lg: 'min-h-12 px-5 py-3 text-base',
  };

  const variants = {
    primary:
      'bg-brand-700 text-white shadow-sm shadow-brand-900/15 hover:bg-brand-600 hover:shadow-md hover:shadow-brand-900/20',
    secondary:
      'bg-surface text-ink border border-line hover:bg-slate-50 hover:border-slate-300 shadow-2xs',
    success:
      'bg-turf-700 text-white shadow-sm shadow-turf-700/20 hover:bg-turf-600',
    warning: 'bg-accent-600 text-white shadow-sm hover:bg-accent-500',
    danger: 'bg-red-600 text-white shadow-sm hover:bg-red-700',
    ghost: 'bg-transparent text-ink-muted hover:bg-slate-100 hover:text-ink',
  };

  return (
    <motion.button
      type={type}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 500, damping: 32 }}
      className={`${base} ${sizes[size] || sizes.md} ${
        variants[variant] || variants.primary
      } ${className}`}
      {...props}
    >
      {children}
    </motion.button>
  );
}
