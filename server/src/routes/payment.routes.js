import { Router } from 'express';
import {
  handlePaymentWebhook,
  initiatePayment,
  verifyPaymentWebhookHeader,
} from '../controllers/payment.controller.js';
import { optionalAuthenticate } from '../middlewares/authenticate.js';
import {
  paymentInitiateLimiter,
  paymentWebhookLimiter,
} from '../middlewares/rateLimiters.js';
import { validate } from '../middlewares/validate.js';
import {
  initiatePaymentValidator,
  paymentWebhookValidator,
} from '../validators/payment.validators.js';

const router = Router();

router.post(
  '/initiate',
  paymentInitiateLimiter,
  optionalAuthenticate,
  validate(initiatePaymentValidator),
  initiatePayment
);

// Cryptographically verify HMAC-SHA256 signature on raw body BEFORE trusting payload
router.post(
  '/webhook',
  paymentWebhookLimiter,
  verifyPaymentWebhookHeader,
  validate(paymentWebhookValidator),
  handlePaymentWebhook
);

export default router;
