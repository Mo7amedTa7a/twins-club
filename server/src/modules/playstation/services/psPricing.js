import { calculatePlatformFee, formatHourLabel, roundMoney } from '../adapter.js';
import { PS_CONFIG } from '../config.js';

export function getConsoleHourlyPrice(psConsole, playMode = 'SINGLE') {
  const normalizedMode = playMode === 'MULTI' ? 'MULTI' : 'SINGLE';
  const raw =
    normalizedMode === 'MULTI'
      ? psConsole.multiPricePerHour
      : psConsole.singlePricePerHour;
  return {
    playMode: normalizedMode,
    price: roundMoney(raw || 0),
  };
}

export function calculatePSBookingPricing(
  psConsole,
  slots,
  playMode = 'SINGLE',
  platformSettings = null,
  { isFreeReward = false, fullPrepayment = false } = {}
) {
  const normalizedMode = playMode === 'MULTI' ? 'MULTI' : 'SINGLE';
  const { price: hourlyPrice } = getConsoleHourlyPrice(psConsole, normalizedMode);

  const slotBreakdown = slots.map((slot) => ({
    startHour: slot.startHour,
    startTimeLabel: slot.startTimeLabel || formatHourLabel(slot.startHour),
    endTimeLabel: slot.endTimeLabel || formatHourLabel(slot.startHour + 1),
    isNextDay: Boolean(slot.isNextDay),
    playMode: normalizedMode,
    price: hourlyPrice,
  }));

  if (isFreeReward) {
    return {
      currency: psConsole.currency || PS_CONFIG.defaultCurrency,
      playMode: normalizedMode,
      slotBreakdown,
      consoleSubtotal: 0,
      platformFee: 0,
      platformFeeType: platformSettings?.platformFeeType || 'FIXED',
      platformFeeValue: 0,
      platformFeeMode: platformSettings?.platformFeeMode || 'ADDED_TO_CUSTOMER',
      clubNetAmount: 0,
      totalAmount: 0,
      depositRequired: 0,
      remainingOnSite: 0,
    };
  }

  const consoleSubtotal = roundMoney(
    slotBreakdown.reduce((sum, item) => sum + item.price, 0)
  );

  const fee = calculatePlatformFee(consoleSubtotal, platformSettings);

  let consoleDeposit;
  if (fullPrepayment) {
    consoleDeposit = consoleSubtotal;
  } else if (psConsole.depositType === 'FIXED') {
    consoleDeposit = roundMoney(Math.min(psConsole.depositValue, consoleSubtotal));
  } else {
    consoleDeposit = roundMoney((consoleSubtotal * psConsole.depositValue) / 100);
  }

  let totalAmount;
  let depositRequired;
  let remainingOnSite;
  let clubNetAmount;

  if (fee.platformFeeMode === 'DEDUCTED_FROM_CLUB') {
    totalAmount = consoleSubtotal;
    depositRequired = fullPrepayment ? totalAmount : consoleDeposit;
    remainingOnSite = roundMoney(Math.max(0, totalAmount - depositRequired));
    clubNetAmount = roundMoney(Math.max(0, consoleSubtotal - fee.platformFee));
  } else {
    totalAmount = roundMoney(consoleSubtotal + fee.platformFee);
    depositRequired = fullPrepayment
      ? totalAmount
      : roundMoney(Math.min(totalAmount, consoleDeposit + fee.platformFee));
    remainingOnSite = roundMoney(Math.max(0, totalAmount - depositRequired));
    clubNetAmount = consoleSubtotal;
  }

  return {
    currency: psConsole.currency || PS_CONFIG.defaultCurrency,
    playMode: normalizedMode,
    slotBreakdown,
    consoleSubtotal,
    platformFee: fee.platformFee,
    platformFeeType: fee.platformFeeType,
    platformFeeValue: fee.platformFeeValue,
    platformFeeMode: fee.platformFeeMode,
    clubNetAmount,
    totalAmount,
    depositRequired,
    remainingOnSite,
  };
}
