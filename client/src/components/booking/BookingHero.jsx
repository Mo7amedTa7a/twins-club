import { motion } from 'framer-motion';
import { Check, Clock, ShieldCheck, Zap } from 'lucide-react';

export function BookingHero({ currentStep = 1, activePitchName, availableCount }) {
  const steps = [
    { num: 1, label: 'اختر الملعب واليوم' },
    { num: 2, label: 'اختر ساعات اللعب' },
    { num: 3, label: 'تأكيد العربون' },
  ];

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
      className="relative overflow-hidden rounded-3xl stadium-hero-bg text-white p-5 sm:p-7 mb-6 shadow-lg shadow-brand-950/15"
    >
      {/* Subtle architectural pitch-line watermark (authentic club geometry) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 800 300"
        fill="none"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.07]"
        preserveAspectRatio="xMidYMid slice"
      >
        <rect x="24" y="24" width="752" height="252" rx="12" stroke="white" strokeWidth="2" />
        <line x1="400" y1="24" x2="400" y2="276" stroke="white" strokeWidth="2" />
        <circle cx="400" cy="150" r="64" stroke="white" strokeWidth="2" />
        <circle cx="400" cy="150" r="5" fill="white" />
        <rect x="24" y="88" width="90" height="124" stroke="white" strokeWidth="2" />
        <rect x="686" y="88" width="90" height="124" stroke="white" strokeWidth="2" />
      </svg>

      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex items-start gap-4 max-w-2xl">
          <div className="hidden sm:block shrink-0 p-1 rounded-2xl bg-white/10 border border-white/20 backdrop-blur-xs shadow-lg">
            <img
              src="/twins-club-logo.jpg"
              alt="Twins Club"
              className="h-16 w-16 rounded-xl object-cover"
            />
          </div>

          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-2.5 rounded-xl bg-white/10 border border-white/20 border-r-[3px] border-r-amber-300 px-3.5 py-1.5 text-xs font-extrabold text-white backdrop-blur-xs">
              <svg
                aria-hidden="true"
                viewBox="0 0 20 16"
                fill="none"
                className="w-4 h-3.5 shrink-0 text-sky-300"
              >
                <path d="M7 1L2 15H5.5L10.5 1H7Z" fill="currentColor" />
                <path d="M14.5 1L9.5 15H13L18 1H14.5Z" fill="#FBBF24" />
              </svg>
              <span>
                {activePitchName && availableCount > 0
                  ? `${activePitchName} • متاح ${availableCount} ساعة للحجز الفوري`
                  : 'حجز فوري ومؤكد لملعب 1 وملعب 2'}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
              احجز ملعبك في Twins Club خلال ثوانٍ
            </h1>

            <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed max-w-xl">
              اختَر الملعب، حدد ساعة أو ساعات متتالية، وشاهد الإجمالي وقيمة العربون بوضوح كامل قبل التأكيد.
            </p>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs text-blue-100/95">
              <span className="inline-flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                <span>تثبيت فوري بدون مكالمات</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                <span>قفل آمن لمدة 10 دقائق</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                <span>سعر رسمي شفاف بدون رسوم خفية</span>
              </span>
            </div>
          </div>
        </div>

        {/* Live 3-Step Visual Stepper */}
        <div
          aria-label="خطوات الحجز"
          className="bg-white/10 border border-white/15 backdrop-blur-sm rounded-2xl p-3.5 sm:p-4 lg:min-w-[270px]"
        >
          <p className="text-[11px] font-bold text-blue-200 mb-3">خطوات الحجز السريع</p>
          <ol className="space-y-2.5">
            {steps.map((step) => {
              const isDone = currentStep > step.num;
              const isCurrent = currentStep === step.num;
              return (
                <li key={step.num} className="flex items-center gap-2.5 text-xs">
                  <span
                    className={`h-6 w-6 rounded-full flex items-center justify-center font-bold shrink-0 transition-colors ${
                      isDone
                        ? 'bg-emerald-400 text-brand-950'
                        : isCurrent
                          ? 'bg-white text-brand-900 shadow-sm'
                          : 'bg-white/15 text-blue-200'
                    }`}
                  >
                    {isDone ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : step.num}
                  </span>
                  <span
                    className={`font-semibold transition-colors ${
                      isCurrent || isDone ? 'text-white' : 'text-blue-200/80'
                    }`}
                  >
                    {step.label}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </motion.section>
  );
}
