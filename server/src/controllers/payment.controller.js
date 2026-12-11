import { matchedData } from 'express-validator';
import {
  initiateDepositPayment,
  processPaymentWebhook,
  verifyWebhookSignature,
} from '../services/payment.service.js';
import { catchAsync } from '../utils/catchAsync.js';

export const initiatePayment = catchAsync(async (req, res) => {
  const data = matchedData(req, { locations: ['body'], includeOptionals: false });

  const payment = await initiateDepositPayment({
    bookingCode: data.bookingCode,
    seriesCode: data.seriesCode,
    customerPhone: data.customerPhone,
    paymentMethod: data.paymentMethod || 'ONLINE_GATEWAY',
  });

  res.status(200).json({
    status: 'success',
    data: { payment },
  });
});

export const verifyPaymentWebhookHeader = (req, _res, next) => {
  try {
    verifyWebhookSignature({
      rawBody: req.rawBody,
      timestampHeader: req.headers['x-webhook-timestamp'],
      signatureHeader: req.headers['x-webhook-signature'],
    });
    next();
  } catch (err) {
    next(err);
  }
};

export const handlePaymentWebhook = catchAsync(async (req, res) => {
  const data = matchedData(req, { locations: ['body'], includeOptionals: false });

  const result = await processPaymentWebhook({
    eventId: data.eventId,
    eventType: data.eventType,
    bookingCode: data.bookingCode,
    seriesCode: data.seriesCode,
    amount: data.amount,
    currency: data.currency,
    paymentMethod: data.paymentMethod,
    providerReference: data.providerReference,
  });

  res.status(200).json({
    status: 'success',
    idempotent: result.idempotent,
    ignored: result.ignored,
    data: result.ignored
      ? { message: result.message }
      : {
          booking: result.booking,
          ...(result.bookings ? { bookings: result.bookings } : {}),
          transaction: result.transaction,
        },
  });
});
