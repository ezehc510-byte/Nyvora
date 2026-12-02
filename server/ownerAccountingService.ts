import fs from 'fs';
import {
  MEGA_JACKPOT_SPEC,
} from './migrations/optionAMigration.ts';
import { calculateCardFinancials } from './cardFinancials.ts';
import type {
  CardRoundAccountingItem,
  FinancialLedgerSummary,
} from '../src/types/nyvora.ts';
import { fd53ListRows, type Fd53Row } from './fd53Client.ts';
import { getPaymentService } from './payments/paymentService.ts';

function loadFirebaseConfig(): { projectId?: string } {
  try {
    const raw = fs.readFileSync(new URL('../firebase-applet-config.json', import.meta.url), 'utf8');
    return JSON.parse(raw) as { projectId?: string };
  } catch {
    return { projectId: process.env.GOOGLE_CLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID };
  }
}

const firebaseConfig = loadFirebaseConfig();

export interface ComputeOwnerAccountingParams {
  cards: Fd53Row[];
  gameConfigs?: Fd53Row[];
  purchases: Fd53Row[];
  megaPurchases: Fd53Row[];
  draws: Fd53Row[];
  drawEvents: Fd53Row[];
  ads: Fd53Row[];
  withdrawals: Fd53Row[];
  revenueSplits: Fd53Row[];
  ledgerEntries: Fd53Row[];
  prizeAwards: Fd53Row[];
  userMap?: Map<string, { id: string; username: string; email: string; role: string; createdAt: string }>;
  defaultCommissionBps?: number;
}

export function computeOwnerAccountingLedger(params: ComputeOwnerAccountingParams): {
  financialLedger: FinancialLedgerSummary;
  cardRoundAccounting: CardRoundAccountingItem[];
} {
  const defaultBps = params.defaultCommissionBps ?? 1000;

  // 1. Build commission splits map per card
  const splitBpsMap = new Map<string, number>();
  for (const s of params.revenueSplits) {
    const cid = String(s.cardid || '');
    if (cid && s.platformcommissionbps != null) {
      splitBpsMap.set(cid, Number(s.platformcommissionbps));
    }
  }

  // 1b. Parse game_configs + draw_events metadata per card
  const configByCardId = new Map<string, Record<string, unknown>>();
  for (const cfgRow of params.gameConfigs || []) {
    const cid = String(cfgRow.cardid || '').trim();
    if (!cid) continue;
    let parsed: Record<string, unknown> = {};
    if (typeof cfgRow.configjson === 'string' && cfgRow.configjson.trim()) {
      try {
        parsed = JSON.parse(cfgRow.configjson) as Record<string, unknown>;
      } catch {
        parsed = {};
      }
    } else if (cfgRow.configjson && typeof cfgRow.configjson === 'object') {
      parsed = cfgRow.configjson as Record<string, unknown>;
    }
    configByCardId.set(cid, parsed);
  }
  for (const ev of params.drawEvents) {
    const et = String(ev.eventtype || '');
    if (et !== 'card_created' && et !== 'card_config_updated') continue;
    const data = (ev.eventdata as Record<string, unknown>) || {};
    const cid = String(data.cardId || '').trim();
    if (!cid) continue;
    const existing = configByCardId.get(cid) || {};
    configByCardId.set(cid, { ...data, ...existing });
  }

  // 2. Build Card metadata map
  const cardMetaMap = new Map<string, {
    title: string;
    cardNumber: number;
    cardType: 'standard' | 'mega_jackpot';
    entryPriceNgn: number;
    totalSlots: number;
    targetPrizeNgn: number;
    expectedTotalCollectedNgn: number;
    expectedPlatformShareNgn: number;
    effectiveCommissionBps: number;
    payoutMode: 'fixed_payout' | 'commission_percent';
    currentRound: number;
    status: string;
  }>();

  for (const c of params.cards) {
    const cid = String(c.id);
    const cfgMeta = configByCardId.get(cid) || {};
    const entryPrice = Number(cfgMeta.entryPriceNgn ?? c.price ?? c.entrypricengn ?? 5000);
    const totalSlots = Math.max(1, Math.trunc(Number(cfgMeta.totalSlots ?? c.totalnumbers ?? c.totalslots ?? c.maxslots ?? 100)));
    const prizeType = String(cfgMeta.prizeType ?? c.prizetype ?? 'cash');
    const explicitAmounts = Array.isArray(cfgMeta.prizeAmountsNgn)
      ? (cfgMeta.prizeAmountsNgn as unknown[]).map(Number).filter((v) => Number.isFinite(v) && v > 0)
      : undefined;
    const explicitPrize = cfgMeta.prizePoolNgn ?? c.prizeamount ?? c.prizepoolngn ?? null;
    const splitOverrideBps = splitBpsMap.get(cid);

    const financials = calculateCardFinancials({
      numberCount: totalSlots,
      pricePerNumberNgn: entryPrice,
      payoutMode: (cfgMeta.payoutMode as string | undefined) || (explicitPrize != null ? 'fixed_payout' : undefined),
      winnerPayoutNgn: explicitPrize != null ? Number(explicitPrize) : undefined,
      prizeAmountsNgn: explicitAmounts,
      commissionBps: splitOverrideBps ?? (cfgMeta.commissionBps != null ? Number(cfgMeta.commissionBps) : defaultBps),
      prizeType,
    });

    cardMetaMap.set(cid, {
      title: String(cfgMeta.title || c.title || `Card #${c.id}`),
      cardNumber: Number(cfgMeta.cardNumber ?? c.cardnumber ?? c.id ?? 1),
      cardType: 'standard',
      entryPriceNgn: financials.pricePerNumberNgn,
      totalSlots: financials.numberCount,
      targetPrizeNgn: financials.winnerPayoutNgn,
      expectedTotalCollectedNgn: financials.totalCollectedNgn,
      expectedPlatformShareNgn: financials.platformShareNgn,
      effectiveCommissionBps: splitOverrideBps ?? financials.effectiveCommissionBps,
      payoutMode: financials.payoutMode,
      currentRound: Number(c.currentround ?? 1),
      status: String(c.status || 'open'),
    });
  }

  // Mega jackpot card entry
  const megaTotalCollected = MEGA_JACKPOT_SPEC.entryPriceNgn * MEGA_JACKPOT_SPEC.totalNumbers;
  const megaTargetPrize = 1_030_000_000;
  cardMetaMap.set('mega_jackpot', {
    title: MEGA_JACKPOT_SPEC.title,
    cardNumber: 0,
    cardType: 'mega_jackpot',
    entryPriceNgn: MEGA_JACKPOT_SPEC.entryPriceNgn,
    totalSlots: MEGA_JACKPOT_SPEC.totalNumbers,
    targetPrizeNgn: megaTargetPrize,
    expectedTotalCollectedNgn: megaTotalCollected,
    expectedPlatformShareNgn: Math.max(0, megaTotalCollected - megaTargetPrize),
    effectiveCommissionBps: megaTotalCollected > 0 ? Math.round(((megaTotalCollected - megaTargetPrize) / megaTotalCollected) * 10000) : defaultBps,
    payoutMode: 'fixed_payout',
    currentRound: 1,
    status: 'open',
  });

  // 3. Group purchases and revenue by card:round
  const roundPurchasesMap = new Map<string, { count: number; revenueNgn: number; numbersSet: Set<number> }>();
  let totalRevenueFromPurchasesNgn = 0;

  for (const p of params.purchases) {
    const cid = String(p.cardid || p.cardId || '');
    const rnd = Number(p.roundnumber ?? 1);
    const meta = cardMetaMap.get(cid);
    const entryPrice = meta?.entryPriceNgn || 5000;
    const amt = Number(p.amountpaid ?? p.amount ?? entryPrice);
    const num = Number(p.slotnumber ?? p.slotNumber ?? p.number ?? 0);
    const key = `${cid}:${rnd}`;

    if (!roundPurchasesMap.has(key)) {
      roundPurchasesMap.set(key, { count: 0, revenueNgn: 0, numbersSet: new Set() });
    }
    const bucket = roundPurchasesMap.get(key)!;
    bucket.count += 1;
    bucket.revenueNgn += amt;
    if (num > 0) bucket.numbersSet.add(num);
    totalRevenueFromPurchasesNgn += amt;
  }

  for (const r of params.megaPurchases) {
    if (String(r.status) !== 'purchased') continue;
    const cid = String(r.cardid || 'mega_jackpot');
    const rnd = Number(r.roundnumber ?? 1);
    const amt = Number(r.amountpaidngn ?? MEGA_JACKPOT_SPEC.entryPriceNgn);
    const num = Number(r.number ?? 0);
    const key = `${cid}:${rnd}`;

    if (!roundPurchasesMap.has(key)) {
      roundPurchasesMap.set(key, { count: 0, revenueNgn: 0, numbersSet: new Set() });
    }
    const bucket = roundPurchasesMap.get(key)!;
    bucket.count += 1;
    bucket.revenueNgn += amt;
    if (num > 0) bucket.numbersSet.add(num);
    totalRevenueFromPurchasesNgn += amt;
  }

  // 4. Draw events for roundNumber and payout mapping
  const drawEventMetaMap = new Map<string, { roundNumber: number; winnerUsername?: string; payoutNgn?: number }>();
  for (const ev of params.drawEvents) {
    const et = String(ev.eventtype || '');
    if ((et === 'winner_revealed' || et === 'mega_winners_revealed') && ev.drawid) {
      const data = (ev.eventdata as Record<string, unknown>) || {};
      drawEventMetaMap.set(String(ev.drawid), {
        roundNumber: Number(data.roundNumber ?? 1),
        winnerUsername: data.winnerUsername ? String(data.winnerUsername) : undefined,
        payoutNgn: Number(data.payoutNgn ?? data.payoutAmount ?? 0),
      });
    }
  }

  // Link completed draws to card:round
  const roundCompletedMap = new Map<string, {
    drawId: string;
    winningNumber: number;
    winnerUserId: string;
    winnerUsername: string;
    settledAt: string;
    payoutNgn: number;
  }>();

  for (const d of params.draws) {
    if (String(d.status || '').toLowerCase() === 'completed') {
      const cid = String(d.cardid || '');
      const did = String(d.id);
      const evMeta = drawEventMetaMap.get(did);
      const rnd = evMeta?.roundNumber ?? Number(d.roundnumber ?? 1);
      const key = `${cid}:${rnd}`;
      const uInfo = params.userMap?.get(String(d.winnerid || ''));
      roundCompletedMap.set(key, {
        drawId: did,
        winningNumber: Number(d.winningnumber ?? 0),
        winnerUserId: String(d.winnerid ?? ''),
        winnerUsername: evMeta?.winnerUsername || uInfo?.username || String(d.winnerid || 'Winner'),
        settledAt: String(d.completedat || d.startedat || ''),
        payoutNgn: evMeta?.payoutNgn ?? 0,
      });
    }
  }

  // 5. Calculate paid winner payouts from ledger_entries
  let paidWinnerAmountsNgn = 0;
  const roundPaidPayoutsMap = new Map<string, number>();

  for (const l of params.ledgerEntries) {
    const et = String(l.entrytype || '').toLowerCase();
    const isNgn = String(l.canonicalcurrency || '').toUpperCase() === 'NGN';
    if (!isNgn) continue;

    if (et === 'payout') {
      const amt = Number(l.canonicalamount || 0);
      paidWinnerAmountsNgn += amt;
      const meta = (l.metadata as Record<string, unknown>) || {};
      const cid = String(meta.cardId || '');
      const rnd = Number(meta.roundNumber ?? 1);
      if (cid) {
        const key = `${cid}:${rnd}`;
        roundPaidPayoutsMap.set(key, (roundPaidPayoutsMap.get(key) || 0) + amt);
      }
    }
  }

  // If ledger entries had 0 payouts recorded yet (e.g. fresh DB before backfill), check prize_awards
  if (paidWinnerAmountsNgn === 0 && params.prizeAwards.length > 0) {
    for (const pa of params.prizeAwards) {
      const cashAmt = Number(pa.cashamountngn || 0);
      if (cashAmt > 0) {
        paidWinnerAmountsNgn += cashAmt;
        const cid = String(pa.cardid || '');
        const rnd = Number(pa.roundnumber ?? 1);
        if (cid) {
          const key = `${cid}:${rnd}`;
          roundPaidPayoutsMap.set(key, (roundPaidPayoutsMap.get(key) || 0) + cashAmt);
        }
      }
    }
  }

  // 6. Calculate reserved winner pool for active rounds & build cardRoundAccounting
  let reservedWinnerPayoutBalanceNgn = 0;
  const cardRoundAccounting: CardRoundAccountingItem[] = [];

  const allCardRoundKeys = new Set<string>();
  for (const k of roundPurchasesMap.keys()) allCardRoundKeys.add(k);
  for (const [cid, meta] of cardMetaMap.entries()) {
    allCardRoundKeys.add(`${cid}:${meta.currentRound}`);
  }

  for (const key of allCardRoundKeys) {
    const [cid, rndStr] = key.split(':');
    const rnd = Number(rndStr || 1);
    const meta = cardMetaMap.get(cid) || {
      title: `Card #${cid}`,
      cardNumber: 1,
      cardType: 'standard' as const,
      entryPriceNgn: 5000,
      totalSlots: 100,
      targetPrizeNgn: 450000,
      expectedTotalCollectedNgn: 500000,
      expectedPlatformShareNgn: 50000,
      effectiveCommissionBps: defaultBps,
      payoutMode: 'commission_percent' as const,
      currentRound: 1,
      status: 'open',
    };
    const commBps = splitBpsMap.get(cid) ?? meta.effectiveCommissionBps ?? defaultBps;
    const bucket = roundPurchasesMap.get(key) || { count: 0, revenueNgn: 0, numbersSet: new Set() };
    const completedInfo = roundCompletedMap.get(key);
    const isCompleted = Boolean(completedInfo);

    const numbersSold = bucket.count;
    const revenueCollectedNgn = Number(bucket.revenueNgn.toFixed(2));
    const platformCommissionNgn = Number((revenueCollectedNgn * (commBps / 10000)).toFixed(2));

    let payoutAmountReservedNgn = 0;
    let payoutAmountPaidNgn = 0;
    let amountAvailableForOwnerNgn = 0;

    if (isCompleted) {
      payoutAmountPaidNgn = roundPaidPayoutsMap.get(key) ?? (completedInfo?.payoutNgn || 0);
      amountAvailableForOwnerNgn = Math.max(0, Number((revenueCollectedNgn - payoutAmountPaidNgn).toFixed(2)));
    } else {
      if (revenueCollectedNgn > 0) {
        payoutAmountReservedNgn = Math.min(
          revenueCollectedNgn,
          Math.max(0, Number((revenueCollectedNgn - platformCommissionNgn).toFixed(2)))
        );
        reservedWinnerPayoutBalanceNgn += payoutAmountReservedNgn;
      }
      amountAvailableForOwnerNgn = platformCommissionNgn;
    }

    cardRoundAccounting.push({
      cardId: cid,
      cardTitle: meta.title,
      cardNumber: meta.cardNumber,
      cardType: meta.cardType,
      roundNumber: rnd,
      status: isCompleted ? 'completed' : (meta.status === 'opening' ? 'opening' : 'active'),
      totalSlots: meta.totalSlots,
      pricePerNumberNgn: meta.entryPriceNgn,
      expectedTotalCollectedNgn: meta.expectedTotalCollectedNgn,
      expectedWinnerPayoutNgn: meta.targetPrizeNgn,
      expectedPlatformShareNgn: meta.expectedPlatformShareNgn,
      payoutMode: meta.payoutMode,
      numbersSold,
      totalRevenueCollectedNgn: revenueCollectedNgn,
      platformCommissionBps: commBps,
      platformCommissionNgn,
      payoutAmountReservedNgn,
      payoutAmountPaidNgn,
      amountAvailableForOwnerNgn,
      winnerUsername: completedInfo?.winnerUsername || null,
      winningNumber: completedInfo?.winningNumber || null,
      settledAt: completedInfo?.settledAt || null,
    });
  }

  cardRoundAccounting.sort((a, b) => {
    if (a.status !== b.status) {
      if (a.status === 'active') return -1;
      if (b.status === 'active') return 1;
    }
    return b.totalRevenueCollectedNgn - a.totalRevenueCollectedNgn;
  });

  // 7. Withdrawals calculations
  let pendingWithdrawalsNgn = 0;
  let paidWithdrawalsNgn = 0;

  for (const w of params.withdrawals) {
    const st = String(w.status || '').toLowerCase();
    const amt = Number(w.amountngn || 0);
    if (st === 'pending' || st === 'processing') {
      pendingWithdrawalsNgn += amt;
    } else if (st === 'paid') {
      paidWithdrawalsNgn += amt;
    }
  }

  // 8. Ad revenue
  let adRevenueNgn = 0;
  for (const a of params.ads) {
    adRevenueNgn += Number(a.revenuengn || 0);
  }

  // 9. Total gross and available balance
  totalRevenueFromPurchasesNgn = Number(totalRevenueFromPurchasesNgn.toFixed(2));
  adRevenueNgn = Number(adRevenueNgn.toFixed(2));
  const totalGrossRevenueNgn = Number((totalRevenueFromPurchasesNgn + adRevenueNgn).toFixed(2));
  paidWinnerAmountsNgn = Number(paidWinnerAmountsNgn.toFixed(2));
  reservedWinnerPayoutBalanceNgn = Number(reservedWinnerPayoutBalanceNgn.toFixed(2));
  pendingWithdrawalsNgn = Number(pendingWithdrawalsNgn.toFixed(2));
  paidWithdrawalsNgn = Number(paidWithdrawalsNgn.toFixed(2));
  const withdrawnAmountNgn = paidWithdrawalsNgn;

  const availableWithdrawalBalanceNgn = Number(
    Math.max(
      0,
      totalGrossRevenueNgn -
        reservedWinnerPayoutBalanceNgn -
        paidWinnerAmountsNgn -
        pendingWithdrawalsNgn -
        paidWithdrawalsNgn
    ).toFixed(2)
  );

  const remainingBalanceNgn = availableWithdrawalBalanceNgn;

  let referralCommissionsPaidNgn = 0;
  for (const l of params.ledgerEntries) {
    if (String(l.entrytype) === 'referral_commission') {
      referralCommissionsPaidNgn += Number(l.canonicalamount || 0);
    }
  }
  referralCommissionsPaidNgn = Number(referralCommissionsPaidNgn.toFixed(2));

  return {
    financialLedger: {
      totalRevenueFromPurchasesNgn,
      availableWithdrawalBalanceNgn,
      reservedWinnerPayoutBalanceNgn,
      paidWinnerAmountsNgn,
      withdrawnAmountNgn,
      pendingWithdrawalsNgn,
      remainingBalanceNgn,
      adRevenueNgn,
      totalGrossRevenueNgn,
      referralCommissionsPaidNgn,
    },
    cardRoundAccounting,
  };
}

function decodeFirestoreValue(val: Record<string, unknown> | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return String(val.stringValue ?? '');
  if ('integerValue' in val) return Number(val.integerValue ?? 0);
  if ('doubleValue' in val) return Number(val.doubleValue ?? 0);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return String(val.timestampValue ?? '');
  if ('nullValue' in val) return null;
  if ('arrayValue' in val && val.arrayValue && typeof val.arrayValue === 'object') {
    const arr = (val.arrayValue as { values?: Array<Record<string, unknown>> }).values || [];
    return arr.map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val && val.mapValue && typeof val.mapValue === 'object') {
    const fields = (val.mapValue as { fields?: Record<string, Record<string, unknown>> }).fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

async function listFirestoreDocsRest(
  collection: string,
  bearerToken?: string
): Promise<Array<Record<string, unknown>>> {
  const projectId = String(firebaseConfig?.projectId || '').trim();
  if (!projectId || !bearerToken) return [];
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/(default)/documents/${encodeURIComponent(collection)}?pageSize=250`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return [];
    const json = (await res.json().catch(() => ({}))) as {
      documents?: Array<{ name?: string; fields?: Record<string, Record<string, unknown>> }>;
    };
    const docs = Array.isArray(json.documents) ? json.documents : [];
    return docs.map((doc) => {
      const out: Record<string, unknown> = {
        _docId: doc.name ? doc.name.split('/').pop() : '',
      };
      const fields = doc.fields || {};
      for (const [k, v] of Object.entries(fields)) {
        out[k] = decodeFirestoreValue(v);
      }
      return out;
    });
  } catch {
    return [];
  }
}

export async function fetchAndComputeOwnerAccountingLedger(
  defaultCommissionBps = 1000,
  bearerToken?: string
) {
  const emptyRes = { ok: false, status: 500, items: [] as Fd53Row[], raw: {} };
  const paymentService = getPaymentService();
  const [
    cardsRes,
    purchasesRes,
    megaPurchasesRes,
    drawsRes,
    eventsRes,
    adsRes,
    wdItems,
    splitsRes,
    ledgerItems,
    prizeAwardsRes,
    configsRes,
  ] = await Promise.all([
    fd53ListRows('game_cards', undefined, 200).catch(() => emptyRes),
    fd53ListRows('purchases', undefined, 10000).catch(() => emptyRes),
    fd53ListRows('mega_reservations', undefined, 10000).catch(() => emptyRes),
    fd53ListRows('draws', undefined, 500).catch(() => emptyRes),
    fd53ListRows('draw_events', undefined, 500).catch(() => emptyRes),
    fd53ListRows('ads', undefined, 200).catch(() => emptyRes),
    paymentService.listOwnerWithdrawals().catch(() => []),
    fd53ListRows('card_revenue_splits', undefined, 200).catch(() => emptyRes),
    paymentService.listLedgerEntries().catch(() => []),
    fd53ListRows('prize_awards', undefined, 500).catch(() => emptyRes),
    fd53ListRows('game_configs', undefined, 500).catch(() => emptyRes),
  ]);

  const computed = computeOwnerAccountingLedger({
    cards: cardsRes.items,
    purchases: purchasesRes.items,
    megaPurchases: megaPurchasesRes.items,
    draws: drawsRes.items,
    drawEvents: eventsRes.items,
    ads: adsRes.items,
    withdrawals: wdItems.map((w) => ({ ...w, _id: w.id } as unknown as Fd53Row)),
    revenueSplits: splitsRes.items,
    ledgerEntries: ledgerItems.map((l) => ({ ...l, _id: l.id } as unknown as Fd53Row)),
    prizeAwards: prizeAwardsRes.items,
    gameConfigs: configsRes.items,
    defaultCommissionBps,
  });

  // In Firebase mode when FD53 card/purchase tables are offline/empty, derive owner earnings directly from Firestore REST + SQLite withdrawals
  if (
    !cardsRes.ok &&
    computed.financialLedger.totalGrossRevenueNgn === 0 &&
    bearerToken
  ) {
    const [fsCards, fsAds] = await Promise.all([
      listFirestoreDocsRest('cards', bearerToken),
      listFirestoreDocsRest('ads', bearerToken),
    ]);
    if (fsCards.length > 0 || fsAds.length > 0) {
      let totalRevenueFromPurchasesNgn = 0;
      let totalCommissionNgn = 0;
      let totalOwnerProfitNgn = 0;
      let reservedWinnerPayoutBalanceNgn = 0;

      for (const c of fsCards) {
        const totalSlots = Math.max(1, Number(c.totalSlots || 100));
        const price = Number(c.entryPriceNgn || 0);
        const sold = Number(c.purchasedCount || 0);
        const rev = sold * price;
        const fin = calculateCardFinancials({
          numberCount: totalSlots,
          pricePerNumberNgn: price,
          payoutMode: typeof c.payoutMode === 'string' ? c.payoutMode : undefined,
          winnerPayoutNgn: c.winnerPayoutNgn != null ? Number(c.winnerPayoutNgn) : undefined,
          commissionBps: c.commissionBps != null ? Number(c.commissionBps) : defaultCommissionBps,
          prizeType: typeof c.prizeType === 'string' ? c.prizeType : 'cash',
        });
        const ownerBpsRaw = c.ownerBps != null ? Number(c.ownerBps) : 0;
        const comm = Math.round((rev * fin.effectiveCommissionBps) / 10000);
        const ownerCut = Math.round((rev * ownerBpsRaw) / 10000);
        totalRevenueFromPurchasesNgn += rev;
        totalCommissionNgn += comm;
        totalOwnerProfitNgn += ownerCut;
        reservedWinnerPayoutBalanceNgn += Math.max(0, rev - comm - ownerCut);
      }

      let adRevenueNgn = 0;
      for (const a of fsAds) {
        const impressions = Number(a.impressions || 0);
        const clicks = Number(a.clicks || 0);
        const explicitRev = Number(a.revenueNgn || 0);
        adRevenueNgn += explicitRev > 0 ? explicitRev : Math.round((impressions / 1000) * 1500 + clicks * 35);
      }

      let pendingWithdrawalsNgn = 0;
      let paidWithdrawalsNgn = 0;
      for (const w of wdItems) {
        const st = String(w.status || '').toLowerCase();
        const amt = Number(w.amountngn || 0);
        if (st === 'pending' || st === 'processing') pendingWithdrawalsNgn += amt;
        else if (st === 'paid') paidWithdrawalsNgn += amt;
      }

      const totalGrossRevenueNgn = Number((totalRevenueFromPurchasesNgn + adRevenueNgn).toFixed(2));
      const availableWithdrawalBalanceNgn = Number(
        Math.max(
          0,
          totalCommissionNgn + totalOwnerProfitNgn + adRevenueNgn - pendingWithdrawalsNgn - paidWithdrawalsNgn
        ).toFixed(2)
      );

      computed.financialLedger = {
        ...computed.financialLedger,
        totalRevenueFromPurchasesNgn: Number(totalRevenueFromPurchasesNgn.toFixed(2)),
        adRevenueNgn: Number(adRevenueNgn.toFixed(2)),
        totalGrossRevenueNgn,
        reservedWinnerPayoutBalanceNgn: Number(reservedWinnerPayoutBalanceNgn.toFixed(2)),
        pendingWithdrawalsNgn: Number(pendingWithdrawalsNgn.toFixed(2)),
        withdrawnAmountNgn: Number(paidWithdrawalsNgn.toFixed(2)),
        availableWithdrawalBalanceNgn,
        remainingBalanceNgn: availableWithdrawalBalanceNgn,
      };
    }
  }

  return computed;
}
