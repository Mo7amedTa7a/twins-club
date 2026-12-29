import { formatHourAr, roundMoney } from '../../../utils/bookingPricing.js';

export function formatOperatingRangeAr(openHour, closeHour) {
  const openLbl = formatHourAr(`${String(openHour).padStart(2, '0')}:00`);
  const closeClock = ((closeHour % 24) + 24) % 24;
  const closeLbl = formatHourAr(`${String(closeClock).padStart(2, '0')}:00`);
  return `${openLbl} حتى ${closeLbl}`;
}

export function calculatePSSelectionPricing(
  psConsole,
  selectedSlots,
  playMode = 'SINGLE',
  platformSettings = null,
  { isFreeReward = false, fullPrepayment = false } = {}
) {
  if (!psConsole || !Array.isArray(selectedSlots) || selectedSlots.length === 0) {
    return null;
  }

  const ordered = [...selectedSlots].sort((a, b) => a.startHour - b.startHour);
  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  const durationHours = ordered.length;
  const mode = playMode === 'MULTI' ? 'MULTI' : 'SINGLE';
  const hourlyPrice = roundMoney(
    mode === 'MULTI' ? psConsole.multiPricePerHour : psConsole.singlePricePerHour
  );

  if (isFreeReward) {
    return {
      startTime: first.startTime,
      endTime: last.endTime,
      durationHours,
      playMode: mode,
      hourlyPrice,
      consoleSubtotal: 0,
      platformFee: 0,
      platformFeeMode: platformSettings?.platformFeeMode || 'ADDED_TO_CUSTOMER',
      totalAmount: 0,
      depositRequired: 0,
      remainingOnSite: 0,
      currency: psConsole.currency || 'EGP',
      isFreeReward: true,
    };
  }

  const consoleSubtotal = roundMoney(hourlyPrice * durationHours);
  const feeType = platformSettings?.platformFeeType || 'FIXED';
  const feeValue = Number(platformSettings?.platformFeeValue || 0);
  const feeMode = platformSettings?.platformFeeMode || 'ADDED_TO_CUSTOMER';

  const platformFee =
    feeType === 'PERCENTAGE'
      ? roundMoney((consoleSubtotal * feeValue) / 100)
      : roundMoney(feeValue);

  let consoleDeposit;
  if (fullPrepayment) {
    consoleDeposit = consoleSubtotal;
  } else if (psConsole.depositType === 'FIXED') {
    consoleDeposit = roundMoney(Math.min(psConsole.depositValue, consoleSubtotal));
  } else {
    consoleDeposit = roundMoney((consoleSubtotal * psConsole.depositValue) / 100);
  }

  const totalAmount =
    feeMode === 'DEDUCTED_FROM_CLUB'
      ? consoleSubtotal
      : roundMoney(consoleSubtotal + platformFee);

  const depositRequired = fullPrepayment
    ? totalAmount
    : feeMode === 'DEDUCTED_FROM_CLUB'
      ? consoleDeposit
      : roundMoney(Math.min(totalAmount, consoleDeposit + platformFee));

  const remainingOnSite = roundMoney(Math.max(0, totalAmount - depositRequired));

  return {
    startTime: first.startTime,
    endTime: last.endTime,
    durationHours,
    playMode: mode,
    hourlyPrice,
    consoleSubtotal,
    platformFee,
    platformFeeMode: feeMode,
    totalAmount,
    depositRequired,
    remainingOnSite,
    currency: psConsole.currency || 'EGP',
    isFreeReward: false,
  };
}
