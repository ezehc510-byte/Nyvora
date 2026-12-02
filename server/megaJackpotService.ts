import crypto from 'crypto';
import {
  fd53InsertRow,
  fd53ListRows,
  fd53PatchRow,
  unwrapFd53Row,
  type Fd53RawRow,
  type Fd53Row,
} from './fd53Client.ts';
import {
  generateThreeDistinctWinningNumbers,
  getOrInitPlatformConfig,
  MEGA_JACKPOT_SPEC,
} from './migrations/optionAMigration.ts';
import { convertFromNgn, getFxRates, type MoneyDisplay } from './currencyAndFx.ts';
import { listActiveReservationsForCard, writeAuditLog } from './reservationService.ts';
import { processReferralCommissionForWinner } from './referralAndSocialService.ts';
import { getSymbolForNumber } from '../src/lib/numberSymbols.ts';
import { getPaymentService } from './payments/paymentService.ts';

const inFlightSlotLocks = new Set<string>();
const inFlightMegaSettlements = new Set<string>();
const inFlightCounterInit = new Map<string, Promise<{
  id: string;
  cardId: string;
  roundNumber: number;
  totalNumbers: number;
  filledCount: number;
  status: string;
}>>();
const inFlightSecretInit = new Map<string, Promise<{
  id: string;
  cardId: string;
  roundNumber: number;
  winningNumbers: [number, number, number];
  revealed: boolean;
  settled: boolean;
  settlementLockId: string | null;
}>>();

export function acquireMegaSlotLocks(
  cardId: string,
  roundNumber: number,
  slotNumbers: number[]
): () => void {
  const keys = slotNumbers.map((n) => `${cardId}:${roundNumber}:${n}`);
  for (const k of keys) {
    if (inFlightSlotLocks.has(k)) {
      const slot = k.split(':').pop();
      throw new Error(`SLOT_LOCKED:Number #${slot} is currently being reserved by another buyer.`);
    }
  }
  for (const k of keys) {
    inFlightSlotLocks.add(k);
  }
  return () => {
    for (const k of keys) {
      inFlightSlotLocks.delete(k);
    }
  };
}

export async function getMegaCounterForRound(cardId: string, roundNumber: number) {
  const lockKey = `${cardId}:${roundNumber}`;
  const pending = inFlightCounterInit.get(lockKey);
  if (pending) return pending;

  const task = (async () => {
    const countersRes = await fd53ListRows('mega_card_counters', undefined, 100);
    const row = countersRes.items.find(
      (c) => String(c.cardid) === cardId && Number(c.roundnumber) === roundNumber
    );
    if (row) {
      return {
        id: row.id,
        cardId,
        roundNumber,
        totalNumbers: MEGA_JACKPOT_SPEC.totalNumbers,
        filledCount: Number(row.filledcount ?? 0),
        status: String(row.status || 'open'),
      };
    }

    const now = new Date().toISOString();
    const inserted = await fd53InsertRow('mega_card_counters', {
      cardid: cardId,
      roundnumber: roundNumber,
      totalnumbers: MEGA_JACKPOT_SPEC.totalNumbers,
      filledcount: 0,
      status: 'open',
      updatedat: now,
    });
    const created = unwrapFd53Row((inserted.data?.data as Fd53RawRow) || {});
    return {
      id: created.id,
      cardId,
      roundNumber,
      totalNumbers: MEGA_JACKPOT_SPEC.totalNumbers,
      filledCount: 0,
      status: 'open',
    };
  })();

  inFlightCounterInit.set(lockKey, task);
  try {
    return await task;
  } finally {
    inFlightCounterInit.delete(lockKey);
  }
}

export async function ensureMegaSecretForRound(
  cardId: string,
  roundNumber: number,
  excludeNumbers?: Iterable<number>
) {
  const lockKey = `${cardId}:${roundNumber}`;
  const pending = inFlightSecretInit.get(lockKey);
  if (pending) return pending;

  const task = (async () => {
    const res = await fd53ListRows('mega_secrets', undefined, 100);
    const existing = res.items.find(
      (s) => String(s.cardid) === cardId && Number(s.roundnumber) === roundNumber
    );
    if (existing) {
      return {
        id: existing.id,
        cardId,
        roundNumber,
        winningNumbers: [
          Number(existing.winningnum1),
          Number(existing.winningnum2),
          Number(existing.winningnum3),
        ] as [number, number, number],
        revealed: Boolean(existing.revealed),
        settled: Boolean(existing.settled),
        settlementLockId: existing.settlementlockid ? String(existing.settlementlockid) : null,
      };
    }

    const priorNumbers = new Set<number>(excludeNumbers || []);
    for (const s of res.items) {
      if (String(s.cardid) === cardId && Number(s.roundnumber) < roundNumber) {
        if (Number(s.winningnum1) > 0) priorNumbers.add(Number(s.winningnum1));
        if (Number(s.winningnum2) > 0) priorNumbers.add(Number(s.winningnum2));
        if (Number(s.winningnum3) > 0) priorNumbers.add(Number(s.winningnum3));
      }
    }

    const [w1, w2, w3] = generateThreeDistinctWinningNumbers(
      MEGA_JACKPOT_SPEC.totalNumbers,
      priorNumbers
    );
    const now = new Date().toISOString();
    const inserted = await fd53InsertRow('mega_secrets', {
      cardid: cardId,
      roundnumber: roundNumber,
      winningnum1: w1,
      winningnum2: w2,
      winningnum3: w3,
      revealed: false,
      settled: false,
      createdat: now,
    });
    const created = unwrapFd53Row((inserted.data?.data as Fd53RawRow) || {});
    return {
      id: created.id,
      cardId,
      roundNumber,
      winningNumbers: [w1, w2, w3] as [number, number, number],
      revealed: false,
      settled: false,
      settlementLockId: null,
    };
  })();

  inFlightSecretInit.set(lockKey, task);
  try {
    return await task;
  } finally {
    inFlightSecretInit.delete(lockKey);
  }
}

export async function getMegaNumberPage(params: {
  cardId: string;
  roundNumber: number;
  page: number;
  pageSize: number;
  search?: string;
  filter?: 'all' | 'available' | 'mine';
  currentUserId: string | null;
}) {
  const totalNumbers = MEGA_JACKPOT_SPEC.totalNumbers;
  const pageSize = Math.min(100, Math.max(10, params.pageSize || 100));
  const [counter, reservationsRes, activeSlotHolds] = await Promise.all([
    getMegaCounterForRound(params.cardId, params.roundNumber),
    fd53ListRows('mega_reservations', undefined, 20000),
    listActiveReservationsForCard(params.cardId, params.roundNumber),
  ]);

  const nowMs = Date.now();
  const takenMap = new Map<
    number,
    {
      userId: string;
      purchasedAt: string;
      kind: 'purchased' | 'reserved';
      reservedUntil: string | null;
    }
  >();

  // 1. Apply active slot_reservations holds
  for (const hold of activeSlotHolds) {
    takenMap.set(hold.slotNumber, {
      userId: hold.userId,
      purchasedAt: hold.createdAt,
      kind: 'reserved',
      reservedUntil: hold.expiresAt,
    });
  }

  // 2. Apply sparse mega_reservations (permanent purchases override holds)
  if (reservationsRes.ok) {
    for (const r of reservationsRes.items) {
      if (String(r.cardid) !== params.cardId || Number(r.roundnumber) !== params.roundNumber) {
        continue;
      }
      const st = String(r.status || '');
      const num = Number(r.number);
      const uid = String(r.userid || '');
      if (st === 'purchased') {
        takenMap.set(num, {
          userId: uid,
          purchasedAt: String(r.createdat || ''),
          kind: 'purchased',
          reservedUntil: null,
        });
      } else if (st === 'reserved' && r.expiresat && Date.parse(String(r.expiresat)) > nowMs) {
        if (!takenMap.has(num)) {
          takenMap.set(num, {
            userId: uid,
            purchasedAt: String(r.createdat || ''),
            kind: 'reserved',
            reservedUntil: String(r.expiresat),
          });
        }
      }
    }
  }

  const myNumbers: Array<{
    slotNumber: number;
    purchasedAt: string | null;
    kind: 'purchased' | 'reserved';
    reservedUntil: string | null;
  }> = [];
  for (const [num, entry] of takenMap.entries()) {
    if (params.currentUserId && entry.userId === params.currentUserId) {
      myNumbers.push({
        slotNumber: num,
        purchasedAt: entry.purchasedAt,
        kind: entry.kind,
        reservedUntil: entry.reservedUntil,
      });
    }
  }
  myNumbers.sort((a, b) => a.slotNumber - b.slotNumber);

  const searchRaw = (params.search || '').trim();
  const filter = params.filter || 'all';
  const items: Array<{
    slotNumber: number;
    symbol: string;
    status: 'available' | 'reserved_by_you' | 'reserved' | 'purchased';
    isTaken: boolean;
    isMine: boolean;
    isReserved: boolean;
    isReservedByMe: boolean;
    reservedUntil: string | null;
    purchasedAt: string | null;
  }> = [];

  const toItem = (slotNumber: number) => {
    const symbol = getSymbolForNumber(slotNumber);
    const entry = takenMap.get(slotNumber);
    if (!entry) {
      return {
        slotNumber,
        symbol,
        status: 'available' as const,
        isTaken: false,
        isMine: false,
        isReserved: false,
        isReservedByMe: false,
        reservedUntil: null,
        purchasedAt: null,
      };
    }
    const isMine = Boolean(params.currentUserId && entry.userId === params.currentUserId);
    const isPurchased = entry.kind === 'purchased';
    const isReserved = !isPurchased;
    const isReservedByMe = isReserved && isMine;
    const status = isPurchased
      ? ('purchased' as const)
      : isMine
      ? ('reserved_by_you' as const)
      : ('reserved' as const);
    return {
      slotNumber,
      symbol,
      status,
      isTaken: true,
      isMine,
      isReserved,
      isReservedByMe,
      reservedUntil: isReserved ? entry.reservedUntil : null,
      purchasedAt: isMine ? entry.purchasedAt : null,
    };
  };

  if (filter === 'mine') {
    const totalPages = Math.max(1, Math.ceil(myNumbers.length / pageSize));
    const safePage = Math.min(totalPages, Math.max(1, params.page));
    const slice = myNumbers.slice((safePage - 1) * pageSize, safePage * pageSize);
    for (const m of slice) {
      items.push(toItem(m.slotNumber));
    }
    return {
      totalNumbers,
      filledCount: Math.max(counter.filledCount, takenMap.size),
      page: safePage,
      pageSize,
      totalPages,
      myNumbersCount: myNumbers.length,
      items,
    };
  }

  let startNum = 1;
  let endNum = totalNumbers;
  const rangeMatch = searchRaw.match(/^(\d+)\s*-\s*(\d+)$/);
  const exactNum = /^\d+$/.test(searchRaw) ? Number(searchRaw) : null;

  if (rangeMatch) {
    startNum = Math.max(1, Math.min(totalNumbers, Number(rangeMatch[1])));
    endNum = Math.max(startNum, Math.min(totalNumbers, Number(rangeMatch[2])));
  } else if (exactNum && exactNum >= 1 && exactNum <= totalNumbers) {
    const targetPage = Math.ceil(exactNum / pageSize);
    const totalPages = Math.max(1, Math.ceil(totalNumbers / pageSize));
    const sliceStart = (targetPage - 1) * pageSize + 1;
    const sliceEnd = Math.min(totalNumbers, sliceStart + pageSize - 1);
    for (let n = sliceStart; n <= sliceEnd; n++) {
      items.push(toItem(n));
    }
    return {
      totalNumbers,
      filledCount: Math.max(counter.filledCount, takenMap.size),
      page: targetPage,
      pageSize,
      totalPages,
      highlightedNumber: exactNum,
      myNumbersCount: myNumbers.length,
      items,
    };
  }

  if (filter === 'available' && !exactNum && !rangeMatch) {
    const totalPages = Math.max(1, Math.ceil(totalNumbers / pageSize));
    const safePage = Math.min(totalPages, Math.max(1, params.page));
    let cursor = (safePage - 1) * pageSize + 1;
    while (items.length < pageSize && cursor <= totalNumbers) {
      const taken = takenMap.get(cursor);
      if (!taken) {
        items.push(toItem(cursor));
      }
      cursor++;
    }
    return {
      totalNumbers,
      filledCount: Math.max(counter.filledCount, takenMap.size),
      page: safePage,
      pageSize,
      totalPages,
      myNumbersCount: myNumbers.length,
      items,
    };
  }

  const totalRangeCount = endNum - startNum + 1;
  const totalPages = Math.max(1, Math.ceil(totalRangeCount / pageSize));
  const safePage = Math.min(totalPages, Math.max(1, params.page));
  const sliceStart = startNum + (safePage - 1) * pageSize;
  const sliceEnd = Math.min(endNum, sliceStart + pageSize - 1);

  for (let n = sliceStart; n <= sliceEnd; n++) {
    items.push(toItem(n));
  }

  return {
    totalNumbers,
    filledCount: Math.max(counter.filledCount, takenMap.size),
    page: safePage,
    pageSize,
    totalPages,
    myNumbersCount: myNumbers.length,
    items,
  };
}

export interface MegaPrizeAwardOutput {
  rank: 1 | 2 | 3;
  winningNumber: number;
  winnerUserId: string;
  winnerUsername: string;
  prizeType: 'cash' | 'vehicle';
  cashAmountNgn: number | null;
  cashDisplay: MoneyDisplay | null;
  vehicleModel: string | null;
  vehicleCondition: string | null;
  vehicleMileage: string | null;
  vehicleEstimatedValueNgn: number | null;
  vehicleEstimatedDisplay: MoneyDisplay | null;
  claimStatus: string;
}

export async function settleMegaRoundOnFd53(params: {
  cardId: string;
  roundNumber: number;
  bearerToken: string;
  triggerUserId: string;
  displayCurrency: string;
  deferAnnouncementAndRenew?: boolean;
  // Optional fast-test participant overrides when verifying 3-winner draw mechanics in automated tests
  syntheticWinningOverrides?: Array<{ number: number; userId: string }>;
}) {
  const lockKey = `${params.cardId}:${params.roundNumber}`;
  if (inFlightMegaSettlements.has(lockKey)) {
    throw new Error('SETTLEMENT_IN_PROGRESS:Mega Jackpot draw settlement is already running.');
  }
  inFlightMegaSettlements.add(lockKey);

  try {
    const [cfg, fx, secret, counter, drawsRes, reservationsRes, usersRes, watchersRes, ledgerRes] =
      await Promise.all([
        getOrInitPlatformConfig(),
        getFxRates(),
        ensureMegaSecretForRound(params.cardId, params.roundNumber),
        getMegaCounterForRound(params.cardId, params.roundNumber),
        fd53ListRows('draws', undefined, 200),
        fd53ListRows('mega_reservations', undefined, 20000),
        fd53ListRows('users', undefined, 1000),
        fd53ListRows('card_watchers', undefined, 500),
        getPaymentService().listLedgerEntries().then((items) => ({ ok: true, items })),
      ]);

    if (secret.settled || secret.revealed) {
      throw new Error('ALREADY_SETTLED:This Mega Jackpot round has already been settled.');
    }

    // Atomic single-settlement lock on FD53 mega_secrets
    const settlementLockId = `lock_${crypto.randomUUID()}`;
    if (secret.id) {
      await fd53PatchRow('mega_secrets', secret.id, {
        settlementlockid: settlementLockId,
        settled: true,
      });
      const verifyRes = await fd53ListRows('mega_secrets', undefined, 100);
      const verified = verifyRes.items.find((s) => s.id === secret.id);
      if (verified && verified.settlementlockid && String(verified.settlementlockid) !== settlementLockId) {
        throw new Error('ALREADY_SETTLED:Concurrent settlement lock claimed by another worker.');
      }
    }

    const roundReservations = reservationsRes.items.filter(
      (r) =>
        String(r.cardid) === params.cardId &&
        Number(r.roundnumber) === params.roundNumber &&
        String(r.status) === 'purchased'
    );

    const numberOwnerMap = new Map<number, string>();
    for (const r of roundReservations) {
      numberOwnerMap.set(Number(r.number), String(r.userid));
    }
    if (params.syntheticWinningOverrides) {
      for (const o of params.syntheticWinningOverrides) {
        numberOwnerMap.set(o.number, o.userId);
      }
    }

    const allOwnedEntries = [...numberOwnerMap.entries()];
    const distinctParticipants = [...new Set(allOwnedEntries.map(([, uid]) => uid))];

    if (distinctParticipants.length === 0) {
      throw new Error('Cannot settle Mega Jackpot round with zero participants.');
    }

    // Resolve 3 distinct winning numbers & 3 distinct winning users
    const usedNumbers = new Set<number>();
    const usedWinners = new Set<string>();
    const resolvedWinners: Array<{ rank: 1 | 2 | 3; winningNumber: number; winnerUserId: string }> = [];
    const preArmed = secret.winningNumbers;

    for (let idx = 0; idx < 3; idx++) {
      const rank = (idx + 1) as 1 | 2 | 3;
      let chosenNumber = preArmed[idx];
      let chosenOwner = numberOwnerMap.get(chosenNumber);

      // If pre-armed number isn't owned (e.g. partial synthetic fill test) OR duplicates an existing winner when other users exist:
      const needsReroll =
        !chosenOwner ||
        usedNumbers.has(chosenNumber) ||
        (usedWinners.has(chosenOwner) && distinctParticipants.length > usedWinners.size);

      if (needsReroll) {
        const eligibleFromDistinctUsers = allOwnedEntries.filter(
          ([num, uid]) => !usedNumbers.has(num) && !usedWinners.has(uid)
        );
        if (eligibleFromDistinctUsers.length > 0) {
          const pick = eligibleFromDistinctUsers[crypto.randomInt(0, eligibleFromDistinctUsers.length)];
          chosenNumber = pick[0];
          chosenOwner = pick[1];
        } else {
          const remainingEntries = allOwnedEntries.filter(([num]) => !usedNumbers.has(num));
          if (remainingEntries.length > 0) {
            const pick = remainingEntries[crypto.randomInt(0, remainingEntries.length)];
            chosenNumber = pick[0];
            chosenOwner = pick[1];
          } else {
            // Ensure distinct number even in sparse edge cases
            while (usedNumbers.has(chosenNumber)) {
              chosenNumber = crypto.randomInt(1, MEGA_JACKPOT_SPEC.totalNumbers + 1);
            }
            chosenOwner = distinctParticipants[idx % distinctParticipants.length];
          }
        }
      }

      usedNumbers.add(chosenNumber);
      usedWinners.add(chosenOwner!);
      resolvedWinners.push({
        rank,
        winningNumber: chosenNumber,
        winnerUserId: chosenOwner!,
      });
    }

    const userNames = new Map<string, string>();
    for (const u of usersRes.items) {
      if (u.id && u.name) userNames.set(String(u.id), String(u.name));
    }
    for (const w of watchersRes.items) {
      if (w.userid && w.username && !userNames.has(String(w.userid))) {
        userNames.set(String(w.userid), String(w.username));
      }
    }

    const now = new Date().toISOString();
    const openDrawRow = drawsRes.items.find(
      (d) => String(d.cardid) === params.cardId && String(d.status || '').toLowerCase() !== 'completed'
    );
    let drawId = '';
    if (openDrawRow?.id) {
      const patched = await fd53PatchRow(
        'draws',
        String(openDrawRow.id),
        {
          winnerid: resolvedWinners[0].winnerUserId,
          winningnumber: resolvedWinners[0].winningNumber,
          status: 'completed',
          completedat: now,
        },
        params.bearerToken
      );
      if (patched.ok) drawId = String(openDrawRow.id);
    }
    if (!drawId) {
      const created = await fd53InsertRow(
        'draws',
        {
          cardid: params.cardId,
          winnerid: resolvedWinners[0].winnerUserId,
          winningnumber: resolvedWinners[0].winningNumber,
          status: 'completed',
          startedat: now,
          completedat: now,
        },
        params.bearerToken
      );
      const row = unwrapFd53Row((created.data?.data as Fd53RawRow) || {});
      drawId = row.id || `mega_${params.cardId}_${params.roundNumber}`;
    }

    const existingIdempotencyKeys = new Set(
      ledgerRes.items.map((l) => String(l.idempotencykey || '')).filter(Boolean)
    );

    const awards: MegaPrizeAwardOutput[] = [];
    for (const w of resolvedWinners) {
      const winnerUsername = userNames.get(w.winnerUserId) || 'Mega Winner';
      if (w.rank === 1 || w.rank === 2) {
        const cashAmountNgn =
          w.rank === 1 ? cfg.megaFirstPrizeNgn : cfg.megaSecondPrizeNgn;
        const idempKey = `mega_payout_${drawId}_rank_${w.rank}`;
        let txId = '';

        if (!existingIdempotencyKeys.has(idempKey)) {
          const paymentService = getPaymentService();
          const walletTx = await paymentService.insertWalletTransaction({
            userid: w.winnerUserId,
            type: 'payout',
            amount: cashAmountNgn,
            status: 'completed',
            createdat: now,
          });
          txId = walletTx.id || idempKey;

          const converted = convertFromNgn(cashAmountNgn, params.displayCurrency, fx);
          await paymentService.insertLedgerEntry({
            txid: txId,
            userid: w.winnerUserId,
            entrytype: 'payout',
            canonicalcurrency: 'NGN',
            canonicalamount: cashAmountNgn,
            displaycurrency: converted.displayCurrency,
            displayamount: converted.displayAmount,
            fxrate: converted.fxRate,
            idempotencykey: idempKey,
            metadata: {
              cardId: params.cardId,
              drawId,
              roundNumber: params.roundNumber,
              rank: w.rank,
              winningNumber: w.winningNumber,
            },
            createdat: now,
          });
          existingIdempotencyKeys.add(idempKey);

          // Deduct from owner platform withdrawal balance
          const ownerDeductKey = `owner_deduct_${idempKey}`;
          if (!existingIdempotencyKeys.has(ownerDeductKey)) {
            await paymentService.insertLedgerEntry({
              txid: `deduct_${txId}`,
              userid: 'owner_platform_treasury',
              entrytype: 'owner_winner_payout_deduction',
              canonicalcurrency: 'NGN',
              canonicalamount: -cashAmountNgn,
              displaycurrency: converted.displayCurrency,
              displayamount: -converted.displayAmount,
              fxrate: converted.fxRate,
              idempotencykey: ownerDeductKey,
              metadata: {
                cardId: params.cardId,
                drawId,
                roundNumber: params.roundNumber,
                rank: w.rank,
                winningNumber: w.winningNumber,
                winnerUserId: w.winnerUserId,
                description: `Winner payout deduction from owner balance for Mega Jackpot Round #${params.roundNumber} Rank #${w.rank}`,
              },
              createdat: now,
            });
            existingIdempotencyKeys.add(ownerDeductKey);

            await writeAuditLog({
              eventType: 'payout',
              actorUserId: params.triggerUserId,
              cardId: params.cardId,
              roundNumber: params.roundNumber,
              slotNumbers: [w.winningNumber],
              details: {
                action: 'owner_winner_payout_deducted',
                rank: w.rank,
                winnerUserId: w.winnerUserId,
                deductionAmountNgn: cashAmountNgn,
                drawId,
              },
            });
          }

          await processReferralCommissionForWinner({
            winnerUserId: w.winnerUserId,
            prizeAmountNgn: cashAmountNgn,
            cardId: params.cardId,
            roundNumber: params.roundNumber,
            bearerToken: params.bearerToken,
            fx,
          }).catch(() => {});
        }

        await fd53InsertRow('prize_awards', {
          drawid: drawId,
          cardid: params.cardId,
          roundnumber: params.roundNumber,
          rank: w.rank,
          winningnumber: w.winningNumber,
          winneruserid: w.winnerUserId,
          winnerusername: winnerUsername,
          prizetype: 'cash',
          cashamountngn: cashAmountNgn,
          payouttxid: txId,
          claimstatus: 'approved',
          createdat: now,
          updatedat: now,
        });

        awards.push({
          rank: w.rank,
          winningNumber: w.winningNumber,
          winnerUserId: w.winnerUserId,
          winnerUsername,
          prizeType: 'cash',
          cashAmountNgn,
          cashDisplay: convertFromNgn(cashAmountNgn, params.displayCurrency, fx),
          vehicleModel: null,
          vehicleCondition: null,
          vehicleMileage: null,
          vehicleEstimatedValueNgn: null,
          vehicleEstimatedDisplay: null,
          claimStatus: 'approved',
        });
      } else {
        // 3rd Prize: Actual 2013 Lexus RX 350 vehicle + claim/KYC delivery workflow
        await fd53InsertRow('prize_awards', {
          drawid: drawId,
          cardid: params.cardId,
          roundnumber: params.roundNumber,
          rank: 3,
          winningnumber: w.winningNumber,
          winneruserid: w.winnerUserId,
          winnerusername: winnerUsername,
          prizetype: 'vehicle',
          cashamountngn: 0,
          vehiclemodel: cfg.lexusVariant,
          vehiclecondition: cfg.lexusCondition,
          vehiclemileage: cfg.lexusMileage,
          vehiclevin: cfg.lexusVin,
          vehiclevaluengn: cfg.lexusMarketValueNgn,
          claimstatus: 'pending_kyc',
          createdat: now,
          updatedat: now,
        });

        awards.push({
          rank: 3,
          winningNumber: w.winningNumber,
          winnerUserId: w.winnerUserId,
          winnerUsername,
          prizeType: 'vehicle',
          cashAmountNgn: null,
          cashDisplay: null,
          vehicleModel: cfg.lexusVariant,
          vehicleCondition: cfg.lexusCondition,
          vehicleMileage: cfg.lexusMileage,
          vehicleEstimatedValueNgn: cfg.lexusMarketValueNgn,
          vehicleEstimatedDisplay: convertFromNgn(cfg.lexusMarketValueNgn, params.displayCurrency, fx),
          claimStatus: 'pending_kyc',
        });
      }
    }

    // Reveal secrets on FD53 now that settlement is complete
    if (secret.id) {
      await fd53PatchRow('mega_secrets', secret.id, {
        winningnum1: resolvedWinners[0].winningNumber,
        winningnum2: resolvedWinners[1].winningNumber,
        winningnum3: resolvedWinners[2].winningNumber,
        revealed: true,
        settled: true,
        drawid: drawId,
        revealedat: now,
      });
    }

    if (counter.id) {
      await fd53PatchRow('mega_card_counters', counter.id, {
        status: 'completed',
        updatedat: now,
      }).catch(() => {});
    }

    const configRowsRes = await fd53ListRows('game_configs', undefined, 200).catch(() => null);
    const cardConfigRow = configRowsRes?.ok
      ? configRowsRes.items.find((r) => String(r.cardid) === params.cardId)
      : undefined;
    const cardConfigJson = (cardConfigRow?.configjson as Record<string, unknown> | undefined) || {};
    const autoRenew = cardConfigJson.autoRenew !== undefined ? Boolean(cardConfigJson.autoRenew) : true;

    const nextRound = params.roundNumber + 1;
    if (!params.deferAnnouncementAndRenew) {
      if (autoRenew) {
        // Open Round #next and arm new hidden 3-winner secret (explicitly excluding previous round winning numbers)
        const justSettledNumbers = resolvedWinners.map((w) => w.winningNumber);
        await ensureMegaSecretForRound(params.cardId, nextRound, justSettledNumbers).catch(() => {});
        await getMegaCounterForRound(params.cardId, nextRound).catch(() => {});
        await fd53InsertRow('draws', {
          cardid: params.cardId,
          status: 'open',
          startedat: now,
        }).catch(() => {});
      } else {
        await fd53PatchRow('game_cards', params.cardId, { status: 'settled' }).catch(() => {});
      }
    }

    // Auditable draw_events log
    await fd53InsertRow('draw_events', {
      drawid: drawId,
      eventtype: 'mega_winners_revealed',
      eventdata: {
        cardId: params.cardId,
        drawId,
        roundNumber: params.roundNumber,
        canonicalCurrency: 'NGN',
        awards: awards.map((a) => ({
          rank: a.rank,
          winningNumber: a.winningNumber,
          winnerUserId: a.winnerUserId,
          winnerUsername: a.winnerUsername,
          prizeType: a.prizeType,
          cashAmountNgn: a.cashAmountNgn,
          vehicleModel: a.vehicleModel,
          vehicleEstimatedValueNgn: a.vehicleEstimatedValueNgn,
          claimStatus: a.claimStatus,
        })),
        settledAt: now,
      },
      createdat: now,
    }).catch(() => {});

    // Announce all 3 prizes in the Mega Jackpot chatroom using live Owner-configured cash prizes
    const a1 = awards[0];
    const a2 = awards[1];
    const a3 = awards[2];
    const firstPrizeNgnFormatted = convertFromNgn(cfg.megaFirstPrizeNgn, 'NGN', fx).formatted;
    const secondPrizeNgnFormatted = convertFromNgn(cfg.megaSecondPrizeNgn, 'NGN', fx).formatted;
    const announcementText =
      `🎉 Congratulations to our Mega Jackpot Round #${params.roundNumber} Winners!\n` +
      `🥇 1st Winner: ${a1.winnerUsername} (#${a1.winningNumber}) — ${firstPrizeNgnFormatted}\n` +
      `🥈 2nd Winner: ${a2.winnerUsername} (#${a2.winningNumber}) — ${secondPrizeNgnFormatted}\n` +
      `🚗 3rd Winner: ${a3.winnerUsername} (#${a3.winningNumber}) — ${cfg.lexusVariant} (${cfg.lexusCondition})\n` +
      (autoRenew ? `Round #${nextRound} will open momentarily!` : `Final round settled.`);

    let createdMsg: Fd53Row = { id: crypto.randomUUID(), _id: '' };
    const watcherIds = watchersRes.items
      .filter((w) => String(w.cardid) === params.cardId)
      .map((w) => String(w.userid || ''))
      .filter(Boolean);
    const notifyIds = [...new Set([...distinctParticipants, ...watcherIds])];

    if (!params.deferAnnouncementAndRenew) {
      const msgRes = await fd53InsertRow(
        'chat_messages',
        {
          cardid: params.cardId,
          roundnumber: params.roundNumber,
          drawid: drawId,
          userid: params.triggerUserId,
          username: 'Nyvora',
          avataremoji: '🏆',
          message: announcementText,
          messagetype: 'round_event',
          createdat: now,
        },
        params.bearerToken
      );
      createdMsg = unwrapFd53Row((msgRes.data?.data as Fd53RawRow) || {});

      // Notify all participants & watchers
      for (const uid of notifyIds) {
        const wonAward = awards.find((a) => a.winnerUserId === uid);
        let title = `NYVORA MEGA JACKPOT Round #${params.roundNumber} Results`;
        let message = `1st: #${a1.winningNumber} (${a1.winnerUsername}) · 2nd: #${a2.winningNumber} (${a2.winnerUsername}) · 3rd: #${a3.winningNumber} (${a3.winnerUsername} — ${cfg.lexusVariant}).`;
        let type = 'round';
        if (wonAward) {
          type = 'win';
          if (wonAward.rank === 1) {
            title = `🏆 1st Prize Mega Jackpot Winner!`;
            message = `Number #${wonAward.winningNumber} won ${firstPrizeNgnFormatted}! Credited to your NGN wallet.`;
          } else if (wonAward.rank === 2) {
            title = `🥈 2nd Prize Mega Jackpot Winner!`;
            message = `Number #${wonAward.winningNumber} won ${secondPrizeNgnFormatted}! Credited to your NGN wallet.`;
          } else {
            title = `🚗 3rd Prize: You won a ${cfg.lexusVariant}!`;
            message = `Number #${wonAward.winningNumber} won the ${cfg.lexusVariant}! Complete KYC in your profile to schedule inspection & delivery.`;
          }
        }
        await fd53InsertRow(
          'notifications',
          {
            userid: uid,
            title,
            message,
            type,
            isread: false,
            createdat: now,
          },
          params.bearerToken
        ).catch(() => {});
      }
    }

    await writeAuditLog({
      eventType: 'payout',
      actorUserId: params.triggerUserId,
      cardId: params.cardId,
      roundNumber: params.roundNumber,
      slotNumbers: awards.map((a) => a.winningNumber),
      details: {
        drawId,
        awards: awards.map((a) => ({
          rank: a.rank,
          winningNumber: a.winningNumber,
          winnerUserId: a.winnerUserId,
          prizeType: a.prizeType,
          cashAmountNgn: a.cashAmountNgn,
          vehicleModel: a.vehicleModel,
        })),
      },
    });

    return {
      drawId,
      cardId: params.cardId,
      roundNumber: params.roundNumber,
      nextRound,
      autoRenew,
      awards,
      distinctParticipants,
      notifyIds,
      winningNumbersUsed: resolvedWinners.map((w) => w.winningNumber),
      notifiedUsersCount: notifyIds.length,
      settledAt: now,
      announcementText,
      announcement: {
        id: createdMsg.id || crypto.randomUUID(),
        cardId: params.cardId,
        drawId,
        roundNumber: params.roundNumber,
        userId: 'system',
        username: 'Nyvora',
        avatarEmoji: '🏆',
        message: announcementText,
        messageType: 'round_event' as const,
        createdAt: now,
      },
    };
  } finally {
    inFlightMegaSettlements.delete(lockKey);
  }
}
