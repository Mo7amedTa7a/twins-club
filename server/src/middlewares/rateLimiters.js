import rateLimit from 'express-rate-limit';

function createLimiter({ windowMs, max, message, skipSuccessfulRequests = false }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests,
    message: {
      status: 'fail',
      message,
    },
  });
}

export const globalLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: 'Too many requests, please try again later',
});

export const loginLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  message: 'Too many failed login attempts, please try again later',
});

export const registerLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: 'Too many registration attempts, please try again later',
});

export const refreshLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Too many token refresh requests, please try again later',
});

export const bookingLockLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many booking lock requests, please try again later',
});

export const bookingLookupLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many booking lookup attempts, please try again later',
});

export const paymentInitiateLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many payment initiation requests, please try again later',
});

export const paymentWebhookLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 120,
  message: 'Too many webhook requests, please try again later',
});
