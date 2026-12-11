import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { supportsTransactions } from '../config/db.js';
import { config } from '../config/env.js';
import { Booking } from '../models/Booking.js';
import { BookingSlot } from '../models/BookingSlot.js';
import { Transaction } from '../models/Transaction.js';
import { releaseExpiredLocks } from './booking.service.js';
import { awardBookingLoyaltyPoints } from './loyalty.service.js';
import { sendBookingConfirmedAlert, sendSeriesConfirmedAlert } from './telegram.service.js';
import { AppError } from '../utils/AppError.js';
import { roundMoney } from '../utils/pricing.js';
import { getClubTodayDateString } from '../utils/timeSlots.js';

export function signWebhookPayload(rawBody, timestampSec, secret = config.payment.webhookSecret) {
  const payloadStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
  const hmac = crypto
    .createHmac('sha256', secret)
    .update(`${timestampSec}.${payloadStr}`)
    .digest('hex');
  return `sha256=${hmac}`;
}

export function verifyWebhookSignature({
  rawBody,
  timestampHeader,
  signatureHeader,
  secret = config.payment.webhookSecret,
  toleranceSeconds = config.payment.webhookToleranceSeconds,
}) {
  if (!rawBody || !timestampHeader || !signatureHeader) {
    throw new AppError('Missing webhook signature headers', 401);
  }

  const tsStr = String(timestampHeader).trim();
  if (!/^\d+$/.test(tsStr)) {
    throw new AppError('Invalid webhook timestamp', 401);
  }

  const ts = Number.parseInt(tsStr, 10);
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - ts) > toleranceSeconds) {
    throw new AppError('Webhook timestamp outside allowed replay window', 401);
  }

  const rawSig = String(signatureHeader).trim();
  const providedHex = rawSig.startsWith('sha256=') ? rawSig.slice(7) : rawSig;
  if (!/^[0-9a-fA-F]{64}$/.test(providedHex)) {
    throw new AppError('Invalid webhook signature', 401);
  }

  const payloadStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(`${tsStr}.${payloadStr}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const providedBuf = Buffer.from(providedHex, 'hex');

  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    throw new AppError('Invalid webhook signature', 401);
  }

  return true;
}

async function runAtomic(work) {
  if (supportsTransactions()) {
    const session = await mongoose.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        result = await work(session);
      });
      return result;
    } finally {
      await session.endSession();
    }
  }
  return work(null);
}

export async function initiateDepositPayment({
  bookingCode,
  seriesCode,
  customerPhone,
  paymentMethod,
}) {
  await releaseExpiredLocks();

  const normalizedSeriesCode =
    seriesCode?.toUpperCase() ||
    (bookingCode?.toUpperCase().startsWith('SER-') ? bookingCode.toUpperCase() : null);

  if (normalizedSeriesCode) {
    const bookings = await Booking.find({
      seriesCode: normalizedSeriesCode,
      customerPhone,
    })
      .populate('pitch', 'name slug type currency')
      .sort({ seriesWeekIndex: 1, startTime: 1 });

    if (bookings.length === 0) {
      throw new AppError('Booking series not found', 404);
    }

    const pendingBookings = bookings.filter((b) => b.status === 'PENDING_PAYMENT');
    if (pendingBookings.length === 0) {
      throw new AppError(
        `Payment can only be initiated for PENDING_PAYMENT bookings (current status: ${bookings[0].status})`,
        409
      );
    }

    const now = new Date();
    const minLockExp = pendingBookings.reduce(
      (minDate, b) => (!b.lockExpiresAt || b.lockExpiresAt < minDate ? b.lockExpiresAt : minDate),
      pendingBookings[0].lockExpiresAt
    );

    if (!minLockExp || minLockExp.getTime() <= now.getTime()) {
      await releaseExpiredLocks(pendingBookings[0].pitch?._id || pendingBookings[0].pitch);
      throw new AppError('Booking lock has expired; please select slots again', 409);
    }

    const paymentIntentId =
      pendingBookings[0].paymentIntentId ||
      `PI-${crypto.randomBytes(10).toString('hex').toUpperCase()}`;

    await Booking.updateMany(
      { _id: { $in: pendingBookings.map((b) => b._id) } },
      { $set: { paymentIntentId, paymentMethod } }
    );

    const totalRequired = roundMoney(
      pendingBookings.reduce((sum, b) => sum + Number(b.depositRequired || 0), 0)
    );

    return {
      paymentIntentId,
      seriesCode: normalizedSeriesCode,
      bookingCode: pendingBookings[0].bookingCode,
      bookingCodes: pendingBookings.map((b) => b.bookingCode),
      bookingsCount: pendingBookings.length,
      amount: totalRequired,
      currency: pendingBookings[0].currency,
      paymentMethod,
      provider: config.payment.provider,
      lockExpiresAt: minLockExp,
      isFullPrepayment: true,
    };
  }

  if (!bookingCode) {
    throw new AppError('bookingCode or seriesCode is required', 400);
  }

  const booking = await Booking.findOne({
    bookingCode: bookingCode.toUpperCase(),
    customerPhone,
  }).populate('pitch', 'name slug type currency');

  if (!booking) {
    throw new AppError('Booking not found', 404);
  }

  if (booking.status !== 'PENDING_PAYMENT') {
    throw new AppError(
      `Payment can only be initiated for PENDING_PAYMENT bookings (current status: ${booking.status})`,
      409
    );
  }

  const now = new Date();
  if (!booking.lockExpiresAt || booking.lockExpiresAt.getTime() <= now.getTime()) {
    await releaseExpiredLocks(booking.pitch?._id || booking.pitch);
    throw new AppError('Booking lock has expired; please select a slot again', 409);
  }

  if (!booking.paymentIntentId) {
    booking.paymentIntentId = `PI-${crypto.randomBytes(10).toString('hex').toUpperCase()}`;
  }
  booking.paymentMethod = paymentMethod;
  await booking.save();

  return {
    paymentIntentId: booking.paymentIntentId,
    bookingCode: booking.bookingCode,
    amount: booking.depositRequired,
    currency: booking.currency,
    paymentMethod,
    provider: config.payment.provider,
    lockExpiresAt: booking.lockExpiresAt,
  };
}

export async function processPaymentWebhook({
  eventId,
  eventType,
  bookingCode,
  seriesCode,
  amount,
  currency,
  paymentMethod,
  providerReference,
}) {
  if (eventType !== 'payment.succeeded') {
    return {
      ignored: true,
      idempotent: false,
      message: `Event type ${eventType} acknowledged without state change`,
    };
  }

  // Fast-path idempotency check
  const existingTx = await Transaction.findOne({ providerEventId: eventId });
  if (existingTx) {
    const existingBooking = existingTx.booking
      ? await Booking.findById(existingTx.booking).populate('pitch', 'name slug type surface currency')
      : null;
    return {
      ignored: false,
      idempotent: true,
      transaction: existingTx,
      booking: existingBooking,
      bookings: existingBooking ? [existingBooking] : [],
    };
  }

  await releaseExpiredLocks();

  const normalizedSeriesCode =
    seriesCode?.toUpperCase() ||
    (bookingCode?.toUpperCase().startsWith('SER-') ? bookingCode.toUpperCase() : null);

  if (normalizedSeriesCode) {
    const allSeries = await Booking.find({ seriesCode: normalizedSeriesCode }).sort({
      seriesWeekIndex: 1,
      startTime: 1,
    });

    if (allSeries.length === 0) {
      throw new AppError('Booking series not found for payment webhook', 404);
    }

    const pendingBookings = allSeries.filter((b) => b.status === 'PENDING_PAYMENT');
    if (pendingBookings.length === 0) {
      if (allSeries.some((b) => b.status === 'CONFIRMED' || b.status === 'COMPLETED')) {
        throw new AppError('Booking series is already confirmed', 409);
      }
      throw new AppError(
        `Booking series cannot be confirmed from status ${allSeries[0].status}`,
        409
      );
    }

    const now = new Date();
    const expired = pendingBookings.some(
      (b) => b.lockExpiresAt && b.lockExpiresAt.getTime() <= now.getTime()
    );
    if (expired) {
      await releaseExpiredLocks(pendingBookings[0].pitch);
      throw new AppError('Booking lock expired before payment confirmation', 409);
    }

    const normalizedCurrency = String(currency || '').trim().toUpperCase();
    if (normalizedCurrency !== pendingBookings[0].currency) {
      throw new AppError('Payment currency does not match booking currency', 400);
    }

    const requiredDepositTotal = roundMoney(
      pendingBookings.reduce((sum, b) => sum + Number(b.depositRequired || 0), 0)
    );
    const fullTotal = roundMoney(
      pendingBookings.reduce((sum, b) => sum + Number(b.totalAmount || 0), 0)
    );
    const verifiedAmount = roundMoney(amount);

    if (verifiedAmount < requiredDepositTotal || verifiedAmount > fullTotal) {
      throw new AppError(
        'Payment amount does not satisfy server-calculated recurring prepayment/total rules',
        400
      );
    }

    const businessDate = getClubTodayDateString(config.booking.timezone, now);
    let seriesResult;

    try {
      seriesResult = await runAtomic(async (session) => {
        const sessionOpt = session ? { session } : {};
        const transactions = [];
        const confirmedBookings = [];

        for (let idx = 0; idx < pendingBookings.length; idx += 1) {
          const b = pendingBookings[idx];
          const perBookingPaid =
            idx === pendingBookings.length - 1
              ? roundMoney(
                  verifiedAmount -
                    transactions.reduce((acc, t) => acc + Number(t.amount || 0), 0)
                )
              : b.depositRequired;

          const txDoc = new Transaction({
            type: 'DEPOSIT_ONLINE',
            direction: 'IN',
            amount: perBookingPaid,
            currency: b.currency,
            paymentMethod: paymentMethod || b.paymentMethod || 'ONLINE_GATEWAY',
            booking: b._id,
            pitch: b.pitch,
            provider: config.payment.provider,
            providerEventId: idx === 0 ? eventId : `${eventId}#${idx + 1}`,
            providerReference: providerReference || undefined,
            source: 'WEBHOOK',
            businessDate,
            recordedAt: now,
            notes: `Online recurring prepayment (${b.seriesWeekIndex}/${b.seriesTotalWeeks}) for ${b.bookingCode}`,
          });
          await txDoc.save(sessionOpt);
          transactions.push(txDoc);

          const updated = await Booking.findOneAndUpdate(
            { _id: b._id, status: 'PENDING_PAYMENT' },
            {
              $set: {
                status: 'CONFIRMED',
                depositPaid: perBookingPaid,
                remainingOnSite: roundMoney(
                  Math.max(0, b.totalAmount - perBookingPaid - b.remainingPaid)
                ),
                paymentMethod: paymentMethod || b.paymentMethod || 'ONLINE_GATEWAY',
                confirmedAt: now,
              },
              $unset: { lockExpiresAt: 1 },
            },
            { returnDocument: 'after', ...sessionOpt }
          );

          if (!updated) {
            throw new AppError('Booking state changed concurrently during confirmation', 409);
          }

          await BookingSlot.updateMany(
            { booking: b._id },
            { $set: { status: 'CONFIRMED' }, $unset: { expiresAt: 1 } },
            sessionOpt
          );
          confirmedBookings.push(updated);
        }

        return { transactions, confirmedBookings };
      });
    } catch (err) {
      if (err.code === 11000 && err.keyPattern?.providerEventId) {
        const dupTx = await Transaction.findOne({ providerEventId: eventId });
        const dupBooking = dupTx?.booking
          ? await Booking.findById(dupTx.booking).populate('pitch', 'name slug type surface currency')
          : null;
        return {
          ignored: false,
          idempotent: true,
          transaction: dupTx,
          booking: dupBooking,
          bookings: dupBooking ? [dupBooking] : [],
        };
      }
      throw err;
    }

    await Promise.all(
      seriesResult.confirmedBookings.map((b) =>
        b.populate('pitch', 'name slug type surface currency')
      )
    );

    for (const confirmed of seriesResult.confirmedBookings) {
      await awardBookingLoyaltyPoints(confirmed).catch((err) => {
        if (!config.isTest) {
          console.error('Loyalty award error:', err.message);
        }
      });
    }

    await sendSeriesConfirmedAlert(seriesResult.confirmedBookings).catch((err) => {
      if (!config.isTest) {
        console.error('Telegram Event 1 series alert error:', err.message);
      }
    });

    return {
      ignored: false,
      idempotent: false,
      transaction: seriesResult.transactions[0],
      transactions: seriesResult.transactions,
      booking: seriesResult.confirmedBookings[0],
      bookings: seriesResult.confirmedBookings,
    };
  }

  if (!bookingCode) {
    throw new AppError('bookingCode or seriesCode is required', 400);
  }

  const booking = await Booking.findOne({
    bookingCode: bookingCode.toUpperCase(),
  });

  if (!booking) {
    throw new AppError('Booking not found for payment webhook', 404);
  }

  if (booking.status === 'CONFIRMED' || booking.status === 'COMPLETED') {
    throw new AppError('Booking is already confirmed', 409);
  }

  if (booking.status !== 'PENDING_PAYMENT') {
    throw new AppError(
      `Booking cannot be confirmed from status ${booking.status}`,
      409
    );
  }

  const now = new Date();
  if (booking.lockExpiresAt && booking.lockExpiresAt.getTime() <= now.getTime()) {
    await releaseExpiredLocks(booking.pitch);
    throw new AppError('Booking lock expired before payment confirmation', 409);
  }

  const normalizedCurrency = String(currency || '').trim().toUpperCase();
  if (normalizedCurrency !== booking.currency) {
    throw new AppError('Payment currency does not match booking currency', 400);
  }

  const verifiedAmount = roundMoney(amount);
  if (verifiedAmount < booking.depositRequired || verifiedAmount > booking.totalAmount) {
    throw new AppError(
      'Payment amount does not satisfy server-calculated deposit/total rules',
      400
    );
  }

  const businessDate = getClubTodayDateString(config.booking.timezone, now);

  let result;
  try {
    result = await runAtomic(async (session) => {
      const sessionOpt = session ? { session } : {};

      // Append-only financial transaction with unique providerEventId guard
      const txDoc = new Transaction({
        type: 'DEPOSIT_ONLINE',
        direction: 'IN',
        amount: verifiedAmount,
        currency: booking.currency,
        paymentMethod: paymentMethod || booking.paymentMethod || 'ONLINE_GATEWAY',
        booking: booking._id,
        pitch: booking.pitch,
        provider: config.payment.provider,
        providerEventId: eventId,
        providerReference: providerReference || undefined,
        source: 'WEBHOOK',
        businessDate,
        recordedAt: now,
        notes: `Online deposit verified via webhook for ${booking.bookingCode}`,
      });

      await txDoc.save(sessionOpt);

      // Atomic conditional transition so a racing webhook cannot double-confirm
      const confirmedBooking = await Booking.findOneAndUpdate(
        { _id: booking._id, status: 'PENDING_PAYMENT' },
        {
          $set: {
            status: 'CONFIRMED',
            depositPaid: verifiedAmount,
            remainingOnSite: roundMoney(
              Math.max(0, booking.totalAmount - verifiedAmount - booking.remainingPaid)
            ),
            paymentMethod: paymentMethod || booking.paymentMethod || 'ONLINE_GATEWAY',
            confirmedAt: now,
          },
          $unset: { lockExpiresAt: 1 },
        },
        { returnDocument: 'after', ...sessionOpt }
      );

      if (!confirmedBooking) {
        throw new AppError('Booking state changed concurrently during confirmation', 409);
      }

      await BookingSlot.updateMany(
        { booking: booking._id },
        { $set: { status: 'CONFIRMED' }, $unset: { expiresAt: 1 } },
        sessionOpt
      );

      return { transaction: txDoc, booking: confirmedBooking };
    });
  } catch (err) {
    // Handle concurrent duplicate webhook hitting unique providerEventId index
    if (err.code === 11000 && err.keyPattern?.providerEventId) {
      const dupTx = await Transaction.findOne({ providerEventId: eventId });
      const dupBooking = dupTx?.booking
        ? await Booking.findById(dupTx.booking).populate('pitch', 'name slug type surface currency')
        : null;
      return {
        ignored: false,
        idempotent: true,
        transaction: dupTx,
        booking: dupBooking,
      };
    }
    throw err;
  }

  await result.booking.populate('pitch', 'name slug type surface currency');

  // Award loyalty points to registered account (idempotent)
  await awardBookingLoyaltyPoints(result.booking).catch((err) => {
    if (!config.isTest) {
      console.error('Loyalty award error:', err.message);
    }
  });

  // Event 1: Immediate Telegram confirmation alert (non-blocking)
  await sendBookingConfirmedAlert(result.booking).catch((err) => {
    if (!config.isTest) {
      console.error('Telegram Event 1 alert error:', err.message);
    }
  });

  return {
    ignored: false,
    idempotent: false,
    transaction: result.transaction,
    booking: result.booking,
  };
}
