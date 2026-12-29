import { Router } from 'express';
import authRoutes from './auth.routes.js';
import bookingRoutes from './booking.routes.js';
import cronRoutes from './cron.routes.js';
import financeRoutes from './finance.routes.js';
import healthRoutes from './health.routes.js';
import paymentRoutes from './payment.routes.js';
import pitchRoutes from './pitch.routes.js';
import { playstationRoutes } from '../modules/playstation/index.js';
import settingsRoutes from './settings.routes.js';
import staffRoutes from './staff.routes.js';
import superAdminRoutes from './superAdmin.routes.js';
import telegramRoutes from './telegram.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/pitches', pitchRoutes);
router.use('/playstation', playstationRoutes);
router.use('/bookings', bookingRoutes);
router.use('/payments', paymentRoutes);
router.use('/finance', financeRoutes);
router.use('/settings', settingsRoutes);
router.use('/staff', staffRoutes);
router.use('/super-admin', superAdminRoutes);
router.use('/telegram', telegramRoutes);
router.use('/cron', cronRoutes);

export default router;
