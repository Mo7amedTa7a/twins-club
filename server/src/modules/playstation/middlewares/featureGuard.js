import { AppError, catchAsync, getPlatformSettings } from '../adapter.js';
import { PS_CONFIG } from '../config.js';

/**
 * Blocks public/customer PlayStation API requests when Super Admin has disabled the feature.
 * Always passes in PS_STANDALONE_MODE=true.
 */
export const requirePlayStationEnabled = catchAsync(async (_req, _res, next) => {
  if (PS_CONFIG.standaloneMode) {
    return next();
  }
  const settings = await getPlatformSettings();
  if (!settings.playstationEnabled) {
    return next(new AppError('خدمة حجز البلايستيشن غير مفعّلة حالياً', 404));
  }
  return next();
});
