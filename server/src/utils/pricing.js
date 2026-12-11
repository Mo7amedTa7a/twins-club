import { formatHourLabel } from './timeSlots.js';

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function isPeakHour(pitch, operatingHour) {
  return operatingHour >= pitch.nightStartHour;
}

export function getSlotPricing(pitch, operatingHour) {
  const isPeak = isPeakHour(pitch, operatingHour);
  const price = roundMoney(isPeak ? pitch.nightPricePerHour : pitch.dayPricePerHour);
  return { isPeak, price };
}

export function calculatePlatformFee(pitchSubtotal, platformSettings) {
  if (!platformSettings) {
    return {
      platformFee: 0,
      platformFeeType: 'FIXED',
      platformFeeValue: 0,
      platformFeeMode: 'ADDED_TO_CUSTOMER',
    };
  }

  const feeType = platformSettings.platformFeeType || 'FIXED';
  const feeValue = Number(platformSettings.platformFeeValue || 0);
  const feeMode = platformSettings.platformFeeMode || 'ADDED_TO_CUSTOMER';

  let platformFee = 0;
  if (feeType === 'PERCENTAGE') {
    platformFee = roundMoney((pitchSubtotal * feeValue) / 100);
  } else {
    platformFee = roundMoney(feeValue);
  }

  return {
    platformFee,
    platformFeeType: feeType,
    platformFeeValue: feeValue,
    platformFeeMode: feeMode,
  };
}

export function calculateBookingPricing(
  pitch,
  slots,
  platformSettings = null,
  { isFreeReward = false, fullPrepayment = false } = {}
) {
  const slotBreakdown = slots.map((slot) => {
    const { isPeak, price } = getSlotPricing(pitch, slot.startHour);
    return {
      startHour: slot.startHour,
      startTimeLabel: slot.startTimeLabel || formatHourLabel(slot.startHour),
      endTimeLabel: slot.endTimeLabel || formatHourLabel(slot.startHour + 1),
      isNextDay: Boolean(slot.isNextDay),
      isPeak,
      price,
    };
  });

  if (isFreeReward) {
    return {
      currency: pitch.currency || 'EGP',
      slotBreakdown,
      pitchSubtotal: 0,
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

  const pitchSubtotal = roundMoney(
    slotBreakdown.reduce((sum, item) => sum + item.price, 0)
  );

  const fee = calculatePlatformFee(pitchSubtotal, platformSettings);

  let pitchDeposit;
  if (fullPrepayment) {
    pitchDeposit = pitchSubtotal;
  } else if (pitch.depositType === 'FIXED') {
    pitchDeposit = roundMoney(Math.min(pitch.depositValue, pitchSubtotal));
  } else {
    pitchDeposit = roundMoney((pitchSubtotal * pitch.depositValue) / 100);
  }

  let totalAmount;
  let depositRequired;
  let remainingOnSite;
  let clubNetAmount;

  if (fee.platformFeeMode === 'DEDUCTED_FROM_CLUB') {
    totalAmount = pitchSubtotal;
    depositRequired = fullPrepayment ? totalAmount : pitchDeposit;
    remainingOnSite = roundMoney(Math.max(0, totalAmount - depositRequired));
    clubNetAmount = roundMoney(Math.max(0, pitchSubtotal - fee.platformFee));
  } else {
    // ADDED_TO_CUSTOMER: platform fee added transparently and included in upfront deposit
    totalAmount = roundMoney(pitchSubtotal + fee.platformFee);
    depositRequired = fullPrepayment
      ? totalAmount
      : roundMoney(Math.min(totalAmount, pitchDeposit + fee.platformFee));
    remainingOnSite = roundMoney(Math.max(0, totalAmount - depositRequired));
    clubNetAmount = pitchSubtotal;
  }

  return {
    currency: pitch.currency || 'EGP',
    slotBreakdown,
    pitchSubtotal,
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
