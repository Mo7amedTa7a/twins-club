import { Router } from 'express';
import { config } from '../config/env.js';
import {
  handleTelegramUpdate,
  registerBotCommands,
} from '../jobs/telegramBot.job.js';
import { callTelegramBotMethod } from '../services/telegram.service.js';
import { AppError } from '../utils/AppError.js';
import { catchAsync } from '../utils/catchAsync.js';
import { extractCronToken, safeTokenMatches } from './cron.routes.js';

const router = Router();

/**
 * Telegram Bot Webhook endpoint (replaces getUpdates polling on Serverless hosts like Vercel).
 * Protected by X-Telegram-Bot-Api-Secret-Token + strict admin chatId verification inside handleTelegramUpdate.
 */
router.post(
  '/webhook',
  catchAsync(async (req, res, next) => {
    if (!config.telegram.webhookSecret) {
      return next(
        new AppError('TELEGRAM_WEBHOOK_SECRET is not configured on the server', 503)
      );
    }

    const headerSecret = req.headers['x-telegram-bot-api-secret-token'];
    if (!safeTokenMatches(headerSecret, config.telegram.webhookSecret)) {
      return next(new AppError('Invalid Telegram webhook secret token', 401));
    }

    const result = await handleTelegramUpdate(req.body);
    res.status(200).json({
      ok: true,
      result,
    });
  })
);

/**
 * Registers the HTTPS webhook URL & slash commands with Telegram Bot API.
 * Protected by CRON_SECRET so only the server owner can bind or inspect it.
 */
const setupWebhook = catchAsync(async (req, res, next) => {
  if (!config.cronSecret) {
    return next(new AppError('CRON_SECRET is not configured on the server', 503));
  }
  if (!config.telegram.webhookSecret) {
    return next(
      new AppError('TELEGRAM_WEBHOOK_SECRET is not configured on the server', 503)
    );
  }

  const provided = extractCronToken(req);
  if (!safeTokenMatches(provided, config.cronSecret)) {
    return next(new AppError('Unauthorized setup request', 401));
  }

  const explicitUrl =
    typeof req.body?.url === 'string'
      ? req.body.url.trim()
      : typeof req.query?.url === 'string'
        ? req.query.url.trim()
        : '';

  const host = req.get('x-forwarded-host') || req.get('host');
  const webhookUrl = explicitUrl || `https://${host}/api/telegram/webhook`;

  if (!webhookUrl.startsWith('https://')) {
    return next(new AppError('Telegram webhook URL must use https://', 400));
  }

  await callTelegramBotMethod('setWebhook', {
    url: webhookUrl,
    secret_token: config.telegram.webhookSecret,
    allowed_updates: ['message', 'callback_query'],
    drop_pending_updates: false,
  });

  await registerBotCommands();

  res.status(200).json({
    status: 'success',
    data: {
      webhookUrl,
      commandsRegistered: true,
    },
  });
});

router.get('/setup-webhook', setupWebhook);
router.post('/setup-webhook', setupWebhook);

export default router;
