import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import cron from 'node-cron';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load server/.env without overriding already-set process environment variables
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const errors = [];

const getTrimmed = (key) => {
  const val = process.env[key];
  return typeof val === 'string' ? val.trim() : '';
};

const parseIntInRange = (key, raw, min, max, defaultValue) => {
  if (!raw) {
    if (defaultValue !== undefined) return defaultValue;
    errors.push(`${key}: is required`);
    return undefined;
  }
  if (!/^-?\d+$/.test(raw)) {
    errors.push(`${key}: must be an integer`);
    return undefined;
  }
  const num = Number.parseInt(raw, 10);
  if (num < min || num > max) {
    errors.push(`${key}: must be between ${min} and ${max}`);
    return undefined;
  }
  return num;
};

// NODE_ENV
const rawEnv = getTrimmed('NODE_ENV') || 'development';
const allowedEnvs = ['development', 'production', 'test'];
if (!allowedEnvs.includes(rawEnv)) {
  errors.push(`NODE_ENV: must be one of ${allowedEnvs.join(', ')}`);
}

// PORT (defaults to 5000 if unset, e.g. in serverless runtimes like Vercel)
const port = parseIntInRange('PORT', getTrimmed('PORT'), 1, 65535, 5000);

// MONGO_URI
const mongoUri = getTrimmed('MONGO_URI');
if (!mongoUri) {
  errors.push('MONGO_URI: is required');
} else if (!mongoUri.startsWith('mongodb://') && !mongoUri.startsWith('mongodb+srv://')) {
  errors.push('MONGO_URI: must start with mongodb:// or mongodb+srv://');
}

// JWT secrets
const accessSecret = getTrimmed('JWT_SECRET');
if (!accessSecret) {
  errors.push('JWT_SECRET: is required');
} else if (accessSecret.length < 32) {
  errors.push('JWT_SECRET: must be at least 32 characters');
}

const refreshSecret = getTrimmed('JWT_REFRESH_SECRET');
if (!refreshSecret) {
  errors.push('JWT_REFRESH_SECRET: is required');
} else if (refreshSecret.length < 32) {
  errors.push('JWT_REFRESH_SECRET: must be at least 32 characters');
}

if (accessSecret && refreshSecret && accessSecret === refreshSecret) {
  errors.push('JWT_REFRESH_SECRET: must differ from JWT_SECRET');
}

const accessExpiresIn = getTrimmed('JWT_ACCESS_EXPIRES_IN') || '15m';
const refreshTtlDays = parseIntInRange(
  'REFRESH_TOKEN_TTL_DAYS',
  getTrimmed('REFRESH_TOKEN_TTL_DAYS'),
  1,
  30,
  7
);
const bcryptRounds = parseIntInRange(
  'BCRYPT_SALT_ROUNDS',
  getTrimmed('BCRYPT_SALT_ROUNDS'),
  12,
  15,
  12
);
const trustProxy = parseIntInRange(
  'TRUST_PROXY',
  getTrimmed('TRUST_PROXY'),
  0,
  10,
  process.env.VERCEL ? 1 : 0
);

// Booking & club defaults (optional)
const clubTimezone = getTrimmed('CLUB_TIMEZONE') || 'Africa/Cairo';
try {
  new Intl.DateTimeFormat('en-US', { timeZone: clubTimezone });
} catch {
  errors.push('CLUB_TIMEZONE: must be a valid IANA timezone (e.g. Africa/Cairo)');
}

const lockTtlMinutes = parseIntInRange(
  'LOCK_TTL_MINUTES',
  getTrimmed('LOCK_TTL_MINUTES'),
  1,
  60,
  10
);

const maxActiveLocksPerUser = parseIntInRange(
  'MAX_ACTIVE_LOCKS_PER_USER',
  getTrimmed('MAX_ACTIVE_LOCKS_PER_USER'),
  1,
  5,
  2
);

const maxBookingAdvanceDays = parseIntInRange(
  'MAX_BOOKING_ADVANCE_DAYS',
  getTrimmed('MAX_BOOKING_ADVANCE_DAYS'),
  1,
  90,
  45
);

// Payment webhook & Telegram reminder defaults
const paymentWebhookSecret = getTrimmed('PAYMENT_WEBHOOK_SECRET');
if (!paymentWebhookSecret) {
  errors.push('PAYMENT_WEBHOOK_SECRET: is required');
} else if (paymentWebhookSecret.length < 32) {
  errors.push('PAYMENT_WEBHOOK_SECRET: must be at least 32 characters');
}

const paymentProvider = getTrimmed('PAYMENT_PROVIDER') || 'generic_hmac';
const cashWalletNumber = getTrimmed('CASH_WALLET_NUMBER') || '01067325586';
const webhookToleranceSeconds = parseIntInRange(
  'WEBHOOK_TOLERANCE_SECONDS',
  getTrimmed('WEBHOOK_TOLERANCE_SECONDS'),
  30,
  900,
  300
);

// Cloudinary receipt storage (optional until credentials are configured)
const cloudinaryCloudName = getTrimmed('CLOUDINARY_CLOUD_NAME');
const cloudinaryApiKey = getTrimmed('CLOUDINARY_API_KEY');
const cloudinaryApiSecret = getTrimmed('CLOUDINARY_API_SECRET');
const cloudinaryReceiptsFolder =
  getTrimmed('CLOUDINARY_RECEIPTS_FOLDER') || 'twins-club/receipts';
const cloudinaryRetentionDays = parseIntInRange(
  'CLOUDINARY_RETENTION_DAYS',
  getTrimmed('CLOUDINARY_RETENTION_DAYS'),
  1,
  365,
  60
);
const cloudinaryCleanupCronExpression =
  getTrimmed('CLOUDINARY_CLEANUP_CRON_EXPRESSION') || '30 3 * * *';
if (!cron.validate(cloudinaryCleanupCronExpression)) {
  errors.push('CLOUDINARY_CLEANUP_CRON_EXPRESSION: must be a valid 5-field cron expression');
}

const providedCloudinaryCount = [
  cloudinaryCloudName,
  cloudinaryApiKey,
  cloudinaryApiSecret,
].filter(Boolean).length;
if (providedCloudinaryCount > 0 && providedCloudinaryCount < 3) {
  errors.push(
    'CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET must all be set together'
  );
}

const reminderLeadMinutes = parseIntInRange(
  'REMINDER_LEAD_MINUTES',
  getTrimmed('REMINDER_LEAD_MINUTES'),
  5,
  120,
  30
);

const reminderCronExpression = getTrimmed('REMINDER_CRON_EXPRESSION') || '*/1 * * * *';
if (!cron.validate(reminderCronExpression)) {
  errors.push('REMINDER_CRON_EXPRESSION: must be a valid 5-field cron expression');
}

// Optional Vercel serverless cron & webhook security settings
const cronSecret = getTrimmed('CRON_SECRET');
if (cronSecret && cronSecret.length < 16) {
  errors.push('CRON_SECRET: must be at least 16 characters when provided');
}

const telegramWebhookSecret = getTrimmed('TELEGRAM_WEBHOOK_SECRET');
if (telegramWebhookSecret && !/^[A-Za-z0-9_-]{8,256}$/.test(telegramWebhookSecret)) {
  errors.push(
    'TELEGRAM_WEBHOOK_SECRET: must be 8 to 256 characters of letters, digits, _ or -'
  );
}

const rawCookieSameSite = (getTrimmed('COOKIE_SAME_SITE') || 'strict').toLowerCase();
if (!['strict', 'lax', 'none'].includes(rawCookieSameSite)) {
  errors.push('COOKIE_SAME_SITE: must be strict, lax, or none');
}

// CLIENT_URL (comma-separated origins)
const rawClientUrls = getTrimmed('CLIENT_URL');
const clientOrigins = [];
if (!rawClientUrls) {
  errors.push('CLIENT_URL: is required');
} else {
  const parts = rawClientUrls.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) {
    errors.push('CLIENT_URL: must contain at least one valid URL');
  }
  for (const part of parts) {
    try {
      const parsed = new URL(part);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        errors.push('CLIENT_URL: entries must use http or https protocol');
        break;
      }
      clientOrigins.push(parsed.origin);
    } catch {
      errors.push('CLIENT_URL: contains an invalid URL');
      break;
    }
  }
}

// TELEGRAM_BOT_TOKEN
const botToken = getTrimmed('TELEGRAM_BOT_TOKEN');
if (!botToken) {
  errors.push('TELEGRAM_BOT_TOKEN: is required');
} else if (!/^\d{6,}:[A-Za-z0-9_-]{30,}$/.test(botToken)) {
  errors.push('TELEGRAM_BOT_TOKEN: format is invalid');
}

// TELEGRAM_ADMIN_CHAT_ID (comma-separated numeric IDs)
const rawChatIds = getTrimmed('TELEGRAM_ADMIN_CHAT_ID');
const adminChatIds = [];
if (!rawChatIds) {
  errors.push('TELEGRAM_ADMIN_CHAT_ID: is required');
} else {
  const parts = rawChatIds.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) {
    errors.push('TELEGRAM_ADMIN_CHAT_ID: must contain at least one chat ID');
  }
  for (const id of parts) {
    if (!/^-?\d+$/.test(id)) {
      errors.push('TELEGRAM_ADMIN_CHAT_ID: each ID must be a valid integer');
      break;
    }
    adminChatIds.push(id);
  }
}

if (errors.length > 0) {
  const detail = errors.join('; ');
  console.error('Environment configuration validation failed:');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  if (process.env.VERCEL) {
    throw new Error(`Environment configuration validation failed: ${detail}`);
  }
  process.exit(1);
}

export const config = Object.freeze({
  env: rawEnv,
  isProduction: rawEnv === 'production',
  isTest: rawEnv === 'test',
  port,
  mongoUri,
  jwt: Object.freeze({
    accessSecret,
    refreshSecret,
    accessExpiresIn,
    refreshTtlDays,
    refreshTtlMs: refreshTtlDays * 24 * 60 * 60 * 1000,
  }),
  clientOrigins: Object.freeze(clientOrigins),
  telegram: Object.freeze({
    botToken,
    adminChatIds: Object.freeze(adminChatIds),
    reminderLeadMinutes,
    reminderCronExpression,
    webhookSecret: telegramWebhookSecret,
  }),
  cronSecret,
  cookieSameSite: rawCookieSameSite,
  payment: Object.freeze({
    provider: paymentProvider,
    cashWalletNumber,
    webhookSecret: paymentWebhookSecret,
    webhookToleranceSeconds,
  }),
  cloudinary: Object.freeze({
    enabled: Boolean(cloudinaryCloudName && cloudinaryApiKey && cloudinaryApiSecret),
    cloudName: cloudinaryCloudName,
    apiKey: cloudinaryApiKey,
    apiSecret: cloudinaryApiSecret,
    receiptsFolder: cloudinaryReceiptsFolder,
    retentionDays: cloudinaryRetentionDays,
    cleanupCronExpression: cloudinaryCleanupCronExpression,
  }),
  bcryptRounds,
  trustProxy,
  booking: Object.freeze({
    timezone: clubTimezone,
    lockTtlMinutes,
    lockTtlMs: lockTtlMinutes * 60 * 1000,
    maxActiveLocksPerUser,
    maxBookingAdvanceDays,
  }),
});
