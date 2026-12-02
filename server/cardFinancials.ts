import { convertFromNgn, type FxRateBundle, type MoneyDisplay } from './currencyAndFx.ts';

export type PayoutMode = 'fixed_payout' | 'commission_percent';

export interface CardFinancialBreakdown {
  numberCount: number;
  pricePerNumberNgn: number;
  totalCollectedNgn: number;
  winnerPayoutNgn: number;
  platformShareNgn: number;
  winnerSharePercent: number;
  platformSharePercent: number;
  payoutMode: PayoutMode;
  effectiveCommissionBps: number;
  prizeAmountsNgn: number[];
}

export interface CardFinancialBreakdownWithDisplay extends CardFinancialBreakdown {
  pricePerNumberDisplay: MoneyDisplay;
  totalCollectedDisplay: MoneyDisplay;
  winnerPayoutDisplay: MoneyDisplay;
  platformShareDisplay: MoneyDisplay;
}

export function normalizePayoutMode(raw: unknown, hasExplicitFixedPrize = false): PayoutMode {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'fixed_payout' || s === 'fixed') return 'fixed_payout';
  if (s === 'commission_percent' || s === 'commission' || s === 'percentage') return 'commission_percent';
  return hasExplicitFixedPrize ? 'fixed_payout' : 'commission_percent';
}

export function calculateCardFinancials(params: {
  numberCount: number;
  pricePerNumberNgn: number;
  payoutMode?: PayoutMode | string | null;
  winnerPayoutNgn?: number | null;
  prizeAmountsNgn?: number[] | null;
  commissionBps?: number | null;
  commissionPercent?: number | null;
  winnersCount?: number;
  prizeType?: string;
}): CardFinancialBreakdown {
  const numberCount = Math.max(1, Math.trunc(Number(params.numberCount) || 100));
  const pricePerNumberNgn = Math.max(0, Number((Number(params.pricePerNumberNgn) || 0).toFixed(2)));
  const totalCollectedNgn = Number((numberCount * pricePerNumberNgn).toFixed(2));
  const winnersCount = Math.max(1, Math.min(10, Math.trunc(Number(params.winnersCount) || 1)));
  const prizeType = String(params.prizeType || 'cash').trim().toLowerCase();

  const sanitizedTiers = Array.isArray(params.prizeAmountsNgn)
    ? params.prizeAmountsNgn.map(Number).filter((v) => Number.isFinite(v) && v >= 0)
    : [];
  const positiveTiers = sanitizedTiers.filter((v) => v > 0);
  const explicitFixedAmount =
    positiveTiers.length > 0
      ? Number(positiveTiers.reduce((a, b) => a + b, 0).toFixed(2))
      : params.winnerPayoutNgn != null && Number.isFinite(Number(params.winnerPayoutNgn)) && Number(params.winnerPayoutNgn) > 0
        ? Number(Number(params.winnerPayoutNgn).toFixed(2))
        : null;

  const payoutMode = normalizePayoutMode(params.payoutMode, explicitFixedAmount !== null);

  let requestedCommissionBps = 1000;
  if (params.commissionPercent != null && Number.isFinite(Number(params.commissionPercent))) {
    requestedCommissionBps = Math.max(0, Math.min(9500, Math.round(Number(params.commissionPercent) * 100)));
  } else if (params.commissionBps != null && Number.isFinite(Number(params.commissionBps))) {
    requestedCommissionBps = Math.max(0, Math.min(9500, Math.round(Number(params.commissionBps))));
  }

  let winnerPayoutNgn = 0;
  if (payoutMode === 'fixed_payout' && explicitFixedAmount !== null) {
    winnerPayoutNgn = explicitFixedAmount;
  } else if (payoutMode === 'commission_percent') {
    winnerPayoutNgn = Number((totalCollectedNgn * (1 - requestedCommissionBps / 10000)).toFixed(2));
  } else if (explicitFixedAmount !== null) {
    winnerPayoutNgn = explicitFixedAmount;
  } else {
    winnerPayoutNgn = Number((totalCollectedNgn * (1 - requestedCommissionBps / 10000)).toFixed(2));
  }

  const platformShareNgn = Number(Math.max(0, totalCollectedNgn - winnerPayoutNgn).toFixed(2));
  const effectiveCommissionBps =
    totalCollectedNgn > 0
      ? Math.max(0, Math.min(10000, Math.round((platformShareNgn / totalCollectedNgn) * 10000)))
      : requestedCommissionBps;

  const platformSharePercent =
    totalCollectedNgn > 0 ? Number(((platformShareNgn / totalCollectedNgn) * 100).toFixed(2)) : Number((effectiveCommissionBps / 100).toFixed(2));
  const winnerSharePercent =
    totalCollectedNgn > 0 ? Number(((winnerPayoutNgn / totalCollectedNgn) * 100).toFixed(2)) : Number((100 - platformSharePercent).toFixed(2));

  const prizeAmountsNgn =
    positiveTiers.length > 0 && Math.abs(positiveTiers.reduce((a, b) => a + b, 0) - winnerPayoutNgn) < 1
      ? sanitizedTiers
      : winnersCount === 1
        ? [winnerPayoutNgn]
        : prizeType === 'cash'
          ? Array.from({ length: winnersCount }, (_, i) => {
              const weight = winnersCount - i;
              const totalWeight = (winnersCount * (winnersCount + 1)) / 2;
              return Number(((winnerPayoutNgn * weight) / totalWeight).toFixed(2));
            })
          : [winnerPayoutNgn, ...Array.from({ length: winnersCount - 1 }, () => 0)];

  return {
    numberCount,
    pricePerNumberNgn,
    totalCollectedNgn,
    winnerPayoutNgn,
    platformShareNgn,
    winnerSharePercent,
    platformSharePercent,
    payoutMode,
    effectiveCommissionBps,
    prizeAmountsNgn,
  };
}

export function attachDisplayToCardFinancials(
  breakdown: CardFinancialBreakdown,
  displayCurrency: string,
  fx: FxRateBundle,
  legacyUsd?: { entryPriceUsd?: number; prizePoolUsd?: number; createdAt?: string }
): CardFinancialBreakdownWithDisplay {
  if (legacyUsd) {
    const mkLegacy = (amount: number): MoneyDisplay => ({
      canonicalCurrency: 'NGN',
      canonicalAmount: amount,
      displayCurrency: 'USD',
      displayAmount: amount,
      currencySymbol: '$',
      formatted: `$${amount.toFixed(2)} USD (Legacy)`,
      formattedCanonical: `$${amount.toFixed(2)} USD`,
      fxRate: 1,
      fxProvider: 'legacy_usd',
      fxFetchedAt: legacyUsd.createdAt || new Date().toISOString(),
    });
    return {
      ...breakdown,
      pricePerNumberDisplay: mkLegacy(breakdown.pricePerNumberNgn),
      totalCollectedDisplay: mkLegacy(breakdown.totalCollectedNgn),
      winnerPayoutDisplay: mkLegacy(breakdown.winnerPayoutNgn),
      platformShareDisplay: mkLegacy(breakdown.platformShareNgn),
    };
  }

  return {
    ...breakdown,
    pricePerNumberDisplay: convertFromNgn(breakdown.pricePerNumberNgn, displayCurrency, fx),
    totalCollectedDisplay: convertFromNgn(breakdown.totalCollectedNgn, displayCurrency, fx),
    winnerPayoutDisplay: convertFromNgn(breakdown.winnerPayoutNgn, displayCurrency, fx),
    platformShareDisplay: convertFromNgn(breakdown.platformShareNgn, displayCurrency, fx),
  };
}
