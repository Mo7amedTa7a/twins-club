import dns from 'node:dns';
import { config } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { app } from './app.js';
import { startReminderJob, stopReminderJob } from './jobs/reminder.job.js';
import {
  startCloudinaryCleanupJob,
  stopCloudinaryCleanupJob,
} from './jobs/cloudinaryCleanup.job.js';
import {
  startTelegramBotPolling,
  stopTelegramBotPolling,
} from './jobs/telegramBot.job.js';
import {
  startExpiredLockSweep,
  stopExpiredLockSweep,
} from './services/booking.service.js';
import {
  startPSExpiredLockSweep,
  stopPSExpiredLockSweep,
} from './modules/playstation/index.js';

// Prefer IPv4 first on Windows dual-stack networks so outbound Telegram API calls do not hang on IPv6
dns.setDefaultResultOrder('ipv4first');

let server;
let isShuttingDown = false;

async function shutdown(signal, exitCode = 0) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`${signal} received. Shutting down gracefully...`);

  try {
    stopReminderJob();
    stopExpiredLockSweep();
    stopPSExpiredLockSweep();
    stopCloudinaryCleanupJob();
    stopTelegramBotPolling();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
    process.exit(exitCode);
  } catch (err) {
    console.error('Error during shutdown:', err.message);
    process.exit(1);
  }
}

process.on('unhandledRejection', (err) => {
  console.error('Unhandled Promise Rejection:', err?.message || err);
  if (err?.stack) console.error(err.stack);
  shutdown('UNHANDLED_REJECTION', 1);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err?.message || err);
  if (err?.stack) console.error(err.stack);
  shutdown('UNCAUGHT_EXCEPTION', 1);
});

process.on('SIGINT', () => shutdown('SIGINT', 0));
process.on('SIGTERM', () => shutdown('SIGTERM', 0));

async function start() {
  try {
    await connectDB();
  } catch (err) {
    console.error('Failed to connect to MongoDB:', err.message);
    process.exit(1);
  }

  startExpiredLockSweep();
  startPSExpiredLockSweep();
  startReminderJob();
  startCloudinaryCleanupJob();
  startTelegramBotPolling();

  server = app.listen(config.port, () => {
    console.log(`Server running in ${config.env} mode on http://localhost:${config.port}`);
  });

  // Keep sockets alive longer than Vite dev proxy / reverse proxy idle timers (Node default is 5s)
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
}

start();
