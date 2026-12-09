import crypto from 'crypto';
import {
  fd53InsertRow,
  fd53ListRows,
  fd53PatchRow,
  unwrapFd53Row,
  type Fd53RawRow,
} from './fd53Client.ts';
import { getOrInitPlatformConfig } from './migrations/optionAMigration.ts';
import { getPaymentService } from './payments/paymentService.ts';
import type { PaymentIntentRecord } from './payments/types.ts';

export type AuditEventType =
  | 'reserve'
  | 'release'
  | 'expire'
  | 'confirm'
  | 'purchase'
  | 'payout'
  | 'deposit'
  | 'withdraw'
  | 'refund'
  | 'cancellation'
  | 'payment_pending'
  | 'payment_failed'
  | 'webhook_processed'
  | 'webhook_rejected'
  | 'rate_limit_blocked'
  | 'idempotent_replay'
  | 'conflict_released'
  | 'admin_action'
  | 'user_banned'
  | 'user_unbanned'
  | 'owner_message'
  | 'payment_reversed'
  | 'afriex_deposit'
  | 'afriex_withdraw'
  | 'paystack_withdraw'
  | 'work_module_action'
  | 'game_type_added'
  | 'staff_login'
  | 'ai_chat'
  | 'winner_choice'
  | 'daily_post';

export async function writeAuditLog(params: {
  eventType: AuditEventType;
  actorUserId: string;
  cardId?: string | null;
  roundNumber?: number | null;
  slotNumbers?: number[] | null;
  quoteId?: string | null;
  intentId?: string | null;
  idempotencyKey?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await getPaymentService().writePaymentAuditLog({
      eventtype: params.eventType,
      actoruserid: params.actorUserId || 'system',
      cardid: params.cardId ?? null,
      roundnumber: typeof params.roundNumber === 'number' ? params.roundNumber : null,
      slotnumbersjson: params.slotNumbers ?? null,
      quoteid: params.quoteId ?? null,
      intentid: params.intentId ?? null,
      idempotencykey: params.idempotencyKey ?? null,
      detailsjson: params.details || {},
    });
  } catch (err) {
    console.warn('[Audit Log Write Warning]', err instanceof Error ? err.message : err);
  }
}

export async function listAuditLogs(params?: {
  limit?: number;
  eventType?: string;
  actorUserId?: string;
  cardId?: string;
}) {
  const rows = await getPaymentService().listPaymentAuditLogs(params);
  return rows.map((r) => ({
    id: r.id,
    eventType: String(r.eventtype || ''),
    actorUserId: String(r.actoruserid || ''),
    cardId: r.cardid ? String(r.cardid) : null,
    roundNumber: r.roundnumber !== undefined ? r.roundnumber : null,
    slotNumbers: Array.isArray(r.slotnumbersjson) ? r.slotnumbersjson.map(Number) : [],
    quoteId: r.quoteid ? String(r.quoteid) : null,
    intentId: r.intentid ? String(r.intentid) : null,
    idempotencyKey: r.idempotencykey ? String(r.idempotencykey) : null,
    details: r.detailsjson || {},
    createdAt: String(r.createdat || ''),
  }));
}

// Sliding-window rate limiter to protect reservation, checkout, wallet, and admin routes
const rateWindows = new Map<string, number[]>();

export function checkRateLimit(params: {
  key: string;
  limit: number;
  windowMs: number;
  actorUserId: string;
  cardId?: string;
}): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const existing = rateWindows.get(params.key) || [];
  const valid = existing.filter((ts) => now - ts < params.windowMs);
  if (valid.length >= params.limit) {
    const oldest = valid[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((params.windowMs - (now - oldest)) / 1000));
    rateWindows.set(params.key, valid);
    void writeAuditLog({
      eventType: 'rate_limit_blocked',
      actorUserId: params.actorUserId,
      cardId: params.cardId,
      details: { key: params.key, limit: params.limit, windowMs: params.windowMs, retryAfterSec },
    });
    return { allowed: false, retryAfterSec };
  }
  valid.push(now);
  rateWindows.set(params.key, valid);
  return { allowed: true, retryAfterSec: 0 };
}

// In-process serialized slot queue (per card+round+slot) paired with FD53 locktoken verification
const activeSlotLockTokens = new Map<string, string>();
let expireInFlight: Promise<{ expiredCount: number; affectedCards: Array<{ cardId: string; roundNumber: number }> }> | null = null;

export function acquireProcessSlotLocks(
  cardId: string,
  roundNumber: number,
  slotNumbers: number[]
): { lockToken: string; release: () => void } {
  const uniqueSlots = [...new Set(slotNumbers)].sort((a, b) => a - b);
  const keys = uniqueSlots.map((n) => `${cardId}:${roundNumber}:${n}`);
  for (const k of keys) {
    if (activeSlotLockTokens.has(k)) {
      const slot = k.split(':').pop();
      throw new Error(`SLOT_LOCKED:Number #${slot} is currently being reserved by another player.`);
    }
  }
  const lockToken = `lck_${crypto.randomUUID()}`;
  for (const k of keys) {
    activeSlotLockTokens.set(k, lockToken);
  }
  return {
    lockToken,
    release: () => {
      for (const k of keys) {
        if (activeSlotLockTokens.get(k) === lockToken) {
          activeSlotLockTokens.delete(k);
        }
      }
    },
  };
}

export interface ActiveReservationRecord {
  id: string;
  reservationId: string;
  quoteId: string;
  paymentIntentId: string | null;
  cardId: string;
  roundNumber: number;
  slotNumber: number;
  userId: string;
  status: 'reserved' | 'pending_payment' | 'confirmed' | 'released' | 'expired';
  lockToken: string;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

function mapReservationRow(r: Fd53RawRow): ActiveReservationRecord {
  return {
    id: String(r.id || r._id || ''),
    reservationId: String(r.reservationid || r.id || ''),
    quoteId: String(r.quoteid || ''),
    paymentIntentId: r.paymentintentid ? String(r.paymentintentid) : null,
    cardId: String(r.cardid || ''),
    roundNumber: Number(r.roundnumber ?? 1),
    slotNumber: Number(r.slotnumber ?? 0),
    userId: String(r.userid || ''),
    status: String(r.status || 'reserved') as ActiveReservationRecord['status'],
    lockToken: String(r.locktoken || ''),
    expiresAt: String(r.expiresat || ''),
    createdAt: String(r.createdat || ''),
    updatedAt: String(r.updatedat || ''),
  };
}

export function isReservationCurrentlyActive(r: ActiveReservationRecord, nowMs = Date.now()): boolean {
  if (r.status !== 'reserved' && r.status !== 'pending_payment') return false;
  if (!r.expiresAt) return false;
  return Date.parse(r.expiresAt) > nowMs;
}

export async function expireStaleReservations(params?: {
  cardId?: string;
  roundNumber?: number;
}): Promise<{ expiredCount: number; affectedCards: Array<{ cardId: string; roundNumber: number }> }> {
  if (expireInFlight && !params?.cardId) {
    return expireInFlight;
  }

  const run = async () => {
    const paymentService = getPaymentService();
    const [resRows, megaRows, quoteRows, paymentIntentsList] = await Promise.all([
      fd53ListRows('slot_reservations', undefined, 5000),
      fd53ListRows('mega_reservations', undefined, 5000),
      fd53ListRows('checkout_quotes', undefined, 1000),
      paymentService.listPaymentIntents().catch(() => []),
    ]);

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let expiredCount = 0;
    const affectedMap = new Map<string, { cardId: string; roundNumber: number }>();
    const expiredQuoteIds = new Set<string>();
    const byUserAndQuote = new Map<string, { userId: string; cardId: string; roundNumber: number; slots: number[]; quoteId: string }>();

    if (resRows.ok) {
      for (const raw of resRows.items) {
        const r = mapReservationRow(raw);
        if (params?.cardId && r.cardId !== params.cardId) continue;
        if (typeof params?.roundNumber === 'number' && r.roundNumber !== params.roundNumber) continue;
        if ((r.status === 'reserved' || r.status === 'pending_payment') && r.expiresAt && Date.parse(r.expiresAt) <= nowMs) {
          await fd53PatchRow('slot_reservations', r.id, {
            status: 'expired',
            updatedat: nowIso,
          }).catch(() => {});
          expiredCount++;
          affectedMap.set(`${r.cardId}:${r.roundNumber}`, { cardId: r.cardId, roundNumber: r.roundNumber });
          if (r.quoteId) expiredQuoteIds.add(r.quoteId);
          const groupKey = `${r.userId}:${r.quoteId}`;
          const cur = byUserAndQuote.get(groupKey) || {
            userId: r.userId,
            cardId: r.cardId,
            roundNumber: r.roundNumber,
            slots: [],
            quoteId: r.quoteId,
          };
          cur.slots.push(r.slotNumber);
          byUserAndQuote.set(groupKey, cur);
        }
      }
    }

    if (megaRows.ok) {
      for (const m of megaRows.items) {
        const cardId = String(m.cardid || '');
        const roundNumber = Number(m.roundnumber || 1);
        if (params?.cardId && cardId !== params.cardId) continue;
        if (typeof params?.roundNumber === 'number' && roundNumber !== params.roundNumber) continue;
        if (String(m.status) === 'reserved' && m.expiresat && Date.parse(String(m.expiresat)) <= nowMs) {
          await fd53PatchRow('mega_reservations', m.id, { status: 'expired' }).catch(() => {});
          affectedMap.set(`${cardId}:${roundNumber}`, { cardId, roundNumber });
        }
      }
    }

    if (quoteRows.ok) {
      for (const q of quoteRows.items) {
        const qid = String(q.quoteid || '');
        if (
          (String(q.status) === 'open' || String(q.status) === 'locked') &&
          ((q.expiresat && Date.parse(String(q.expiresat)) <= nowMs) || expiredQuoteIds.has(qid))
        ) {
          await fd53PatchRow('checkout_quotes', q.id, { status: 'expired' }).catch(() => {});
        }
      }
    }

    for (const p of paymentIntentsList) {
      if (p.status === 'pending' && p.quoteid && expiredQuoteIds.has(String(p.quoteid))) {
        await paymentService
          .updatePaymentIntent(p.id, {
            status: 'failed',
            updatedat: nowIso,
          })
          .catch(() => {});
      }
    }

    for (const grp of byUserAndQuote.values()) {
      await writeAuditLog({
        eventType: 'expire',
        actorUserId: grp.userId,
        cardId: grp.cardId,
        roundNumber: grp.roundNumber,
        slotNumbers: grp.slots.sort((a, b) => a - b),
        quoteId: grp.quoteId,
        details: { reason: 'ttl_expired', expiredCount: grp.slots.length },
      });
    }

    return { expiredCount, affectedCards: [...affectedMap.values()] };
  };

  if (!params?.cardId) {
    expireInFlight = run();
    try {
      return await expireInFlight;
    } finally {
      expireInFlight = null;
    }
  }
  return run();
}

export function parseActiveReservationsFromRows(rows: Fd53RawRow[], cardId?: string, roundNumber?: number): ActiveReservationRecord[] {
  const nowMs = Date.now();
  return rows
    .map(mapReservationRow)
    .filter((r) => {
      if (!isReservationCurrentlyActive(r, nowMs)) return false;
      if (cardId && r.cardId !== cardId) return false;
      if (typeof roundNumber === 'number' && r.roundNumber !== roundNumber) return false;
      return true;
    });
}

export async function listActiveReservationsForCard(
  cardId: string,
  roundNumber: number
): Promise<ActiveReservationRecord[]> {
  const res = await fd53ListRows('slot_reservations', undefined, 5000);
  if (!res.ok) return [];
  return parseActiveReservationsFromRows(res.items, cardId, roundNumber);
}

export async function reserveSlotsAtomically(params: {
  userId: string;
  cardId: string;
  roundNumber: number;
  slotNumbers: number[];
  totalSlots: number;
  quoteId: string;
  isMega: boolean;
  entryPriceNgn: number;
  purchasedSlotsSet: Set<number>;
  timeoutSec?: number;
  maxReservationsPerUser?: number;
}): Promise<{
  reservationIds: string[];
  lockToken: string;
  expiresAt: string;
  timeoutSec: number;
  slotNumbers: number[];
}> {
  const slots = [...new Set(params.slotNumbers)].sort((a, b) => a - b);
  if (slots.length === 0) {
    throw new Error('VALIDATION_ERROR:Select at least one number to reserve.');
  }
  for (const n of slots) {
    if (!Number.isInteger(n) || n < 1 || n > params.totalSlots) {
      throw new Error(`VALIDATION_ERROR:Number #${n} is out of range (1-${params.totalSlots}).`);
    }
  }

  const cfg = await getOrInitPlatformConfig();
  const timeoutSec = params.timeoutSec || cfg.reservationTimeoutSec;
  const maxPerUser = params.maxReservationsPerUser || cfg.maxReservationsPerUser;

  const lock = acquireProcessSlotLocks(params.cardId, params.roundNumber, slots);
  try {
    // Expire stale reservations first so abandoned locks never block live players
    await expireStaleReservations({ cardId: params.cardId, roundNumber: params.roundNumber });

    const [allRes, megaRes] = await Promise.all([
      fd53ListRows('slot_reservations', undefined, 5000),
      params.isMega ? fd53ListRows('mega_reservations', undefined, 5000) : Promise.resolve({ ok: true, items: [] as Fd53RawRow[] }),
    ]);

    const nowMs = Date.now();
    const mappedAll = allRes.ok ? allRes.items.map(mapReservationRow) : [];

    // Count active reservations currently held by this user across cards (for non-chosen slots)
    const userActiveElsewhere = new Set<string>();
    const activeByOther = new Map<number, ActiveReservationRecord>();
    const activeByMeOnRequested: ActiveReservationRecord[] = [];

    for (const r of mappedAll) {
      if (!isReservationCurrentlyActive(r, nowMs)) continue;
      if (r.userId === params.userId) {
        if (!(r.cardId === params.cardId && r.roundNumber === params.roundNumber && slots.includes(r.slotNumber))) {
          userActiveElsewhere.add(`${r.cardId}:${r.roundNumber}:${r.slotNumber}`);
        } else {
          activeByMeOnRequested.push(r);
        }
      } else if (r.cardId === params.cardId && r.roundNumber === params.roundNumber) {
        activeByOther.set(r.slotNumber, r);
      }
    }

    if (userActiveElsewhere.size + slots.length > maxPerUser) {
      throw new Error(
        `RESERVATION_LIMIT:You can reserve at most ${maxPerUser} numbers at once. Complete or cancel an existing checkout first.`
      );
    }

    // Check permanent purchases & active other-user holds
    for (const n of slots) {
      if (params.purchasedSlotsSet.has(n)) {
        throw new Error(`SLOT_PURCHASED:Number #${n} has already been purchased.`);
      }
      if (activeByOther.has(n)) {
        throw new Error(`SLOT_RESERVED:Number #${n} is currently reserved by another player.`);
      }
      if (params.isMega && megaRes.ok) {
        const conflictMega = megaRes.items.find(
          (m) =>
            String(m.cardid) === params.cardId &&
            Number(m.roundnumber) === params.roundNumber &&
            Number(m.number) === n &&
            (String(m.status) === 'purchased' ||
              (String(m.status) === 'reserved' && m.expiresat && Date.parse(String(m.expiresat)) > nowMs)) &&
            String(m.userid) !== params.userId
        );
        if (conflictMega) {
          throw new Error(
            String(conflictMega.status) === 'purchased'
              ? `SLOT_PURCHASED:Number #${n} has already been purchased.`
              : `SLOT_RESERVED:Number #${n} is currently reserved by another player.`
          );
        }
      }
    }

    const nowIso = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + timeoutSec * 1000).toISOString();

    // Release any stale/prior hold owned by this exact user on this card/round that is being replaced
    const myPriorOnCard = mappedAll.filter(
      (r) =>
        r.userId === params.userId &&
        r.cardId === params.cardId &&
        r.roundNumber === params.roundNumber &&
        isReservationCurrentlyActive(r, nowMs)
    );
    for (const prev of myPriorOnCard) {
      if (!slots.includes(prev.slotNumber)) {
        await fd53PatchRow('slot_reservations', prev.id, {
          status: 'released',
          updatedat: nowIso,
        }).catch(() => {});
      }
    }

    const reservationIds: string[] = [];
    const insertedRowIds: string[] = [];

    for (const n of slots) {
      const existingMine = activeByMeOnRequested.find((r) => r.slotNumber === n);
      if (existingMine) {
        // Refresh TTL & lockToken atomically for the same owner
        await fd53PatchRow('slot_reservations', existingMine.id, {
          quoteid: params.quoteId,
          locktoken: lock.lockToken,
          expiresat: expiresAt,
          updatedat: nowIso,
        });
        reservationIds.push(existingMine.reservationId);
      } else {
        const reservationId = `res_${crypto.randomUUID()}`;
        const ins = await fd53InsertRow('slot_reservations', {
          reservationid: reservationId,
          quoteid: params.quoteId,
          cardid: params.cardId,
          roundnumber: params.roundNumber,
          slotnumber: n,
          userid: params.userId,
          status: 'reserved',
          locktoken: lock.lockToken,
          expiresat: expiresAt,
          createdat: nowIso,
          updatedat: nowIso,
        });
        if (!ins.ok) {
          // Roll back any newly inserted holds in this batch
          for (const rid of insertedRowIds) {
            await fd53PatchRow('slot_reservations', rid, { status: 'released', updatedat: nowIso }).catch(() => {});
          }
          throw new Error('RESERVATION_FAILED:Could not persist number reservation on FD53.');
        }
        const row = unwrapFd53Row((ins.data?.data as Fd53RawRow) || {});
        if (row.id) insertedRowIds.push(row.id);
        reservationIds.push(reservationId);
      }
    }

    // Distributed verification barrier across multiple server instances:
    // Re-read slot_reservations after inserting and confirm no earlier row holds any requested slot
    const verifyRes = await fd53ListRows('slot_reservations', undefined, 5000);
    if (verifyRes.ok) {
      const verifyNow = Date.now();
      const activeVerify = verifyRes.items
        .map(mapReservationRow)
        .filter(
          (r) =>
            r.cardId === params.cardId &&
            r.roundNumber === params.roundNumber &&
            slots.includes(r.slotNumber) &&
            isReservationCurrentlyActive(r, verifyNow)
        );
      for (const n of slots) {
        const contenders = activeVerify
          .filter((r) => r.slotNumber === n)
          .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
        const winner = contenders[0];
        if (winner && winner.userId !== params.userId) {
          // Lost distributed tie-break across servers: release all our newly created holds cleanly
          for (const rid of insertedRowIds) {
            await fd53PatchRow('slot_reservations', rid, { status: 'released', updatedat: nowIso }).catch(() => {});
          }
          await writeAuditLog({
            eventType: 'conflict_released',
            actorUserId: params.userId,
            cardId: params.cardId,
            roundNumber: params.roundNumber,
            slotNumbers: [n],
            quoteId: params.quoteId,
            details: { winnerUserId: winner.userId, winnerLockToken: winner.lockToken },
          });
          throw new Error(`SLOT_RESERVED:Number #${n} was just reserved by another player.`);
        }
      }
    }

    // Keep mega_reservations sparse hold synced when Mega Jackpot
    if (params.isMega) {
      const latestMega = await fd53ListRows('mega_reservations', undefined, 5000);
      for (const n of slots) {
        const existingMineMega = latestMega.ok
          ? latestMega.items.find(
              (m) =>
                String(m.cardid) === params.cardId &&
                Number(m.roundnumber) === params.roundNumber &&
                Number(m.number) === n &&
                String(m.userid) === params.userId &&
                String(m.status) === 'reserved'
            )
          : undefined;
        if (existingMineMega?.id) {
          await fd53PatchRow('mega_reservations', existingMineMega.id, {
            quoteid: params.quoteId,
            expiresat: expiresAt,
          }).catch(() => {});
        } else {
          await fd53InsertRow('mega_reservations', {
            cardid: params.cardId,
            roundnumber: params.roundNumber,
            number: n,
            userid: params.userId,
            quoteid: params.quoteId,
            amountpaidngn: params.entryPriceNgn,
            status: 'reserved',
            expiresat: expiresAt,
            createdat: nowIso,
          }).catch(() => {});
        }
      }
    }

    await writeAuditLog({
      eventType: 'reserve',
      actorUserId: params.userId,
      cardId: params.cardId,
      roundNumber: params.roundNumber,
      slotNumbers: slots,
      quoteId: params.quoteId,
      details: { lockToken: lock.lockToken, expiresAt, timeoutSec },
    });

    return {
      reservationIds,
      lockToken: lock.lockToken,
      expiresAt,
      timeoutSec,
      slotNumbers: slots,
    };
  } finally {
    lock.release();
  }
}

export async function attachPaymentIntentToReservations(params: {
  userId: string;
  cardId: string;
  roundNumber: number;
  quoteId?: string | null;
  slotNumbers: number[];
  paymentIntentId: string;
}): Promise<void> {
  const res = await fd53ListRows('slot_reservations', undefined, 5000);
  if (!res.ok) return;
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  for (const raw of res.items) {
    const r = mapReservationRow(raw);
    if (
      r.userId === params.userId &&
      r.cardId === params.cardId &&
      r.roundNumber === params.roundNumber &&
      params.slotNumbers.includes(r.slotNumber) &&
      isReservationCurrentlyActive(r, nowMs)
    ) {
      await fd53PatchRow('slot_reservations', r.id, {
        status: 'pending_payment',
        paymentintentid: params.paymentIntentId,
        updatedat: nowIso,
      }).catch(() => {});
    }
  }
}

export async function releaseUserReservations(params: {
  userId: string;
  cardId?: string;
  roundNumber?: number;
  quoteId?: string;
  slotNumbers?: number[];
  reason?: string;
}): Promise<{ releasedCount: number; releasedSlots: number[]; cardId: string | null; roundNumber: number | null }> {
  const [resRows, megaRows, quoteRows] = await Promise.all([
    fd53ListRows('slot_reservations', undefined, 5000),
    fd53ListRows('mega_reservations', undefined, 5000),
    fd53ListRows('checkout_quotes', undefined, 1000),
  ]);

  const nowIso = new Date().toISOString();
  const releasedSlots: number[] = [];
  let affectedCardId: string | null = params.cardId || null;
  let affectedRound: number | null = typeof params.roundNumber === 'number' ? params.roundNumber : null;
  const releasedQuotes = new Set<string>();
  if (params.quoteId) releasedQuotes.add(params.quoteId);

  if (resRows.ok) {
    for (const raw of resRows.items) {
      const r = mapReservationRow(raw);
      if (r.userId !== params.userId) continue;
      if (r.status !== 'reserved' && r.status !== 'pending_payment') continue;
      if (params.quoteId && r.quoteId !== params.quoteId) continue;
      if (params.cardId && r.cardId !== params.cardId) continue;
      if (typeof params.roundNumber === 'number' && r.roundNumber !== params.roundNumber) continue;
      if (params.slotNumbers && params.slotNumbers.length > 0 && !params.slotNumbers.includes(r.slotNumber)) continue;

      await fd53PatchRow('slot_reservations', r.id, {
        status: 'released',
        updatedat: nowIso,
      }).catch(() => {});
      releasedSlots.push(r.slotNumber);
      affectedCardId = affectedCardId || r.cardId;
      affectedRound = affectedRound ?? r.roundNumber;
      if (r.quoteId) releasedQuotes.add(r.quoteId);
    }
  }

  if (megaRows.ok) {
    for (const m of megaRows.items) {
      if (String(m.userid) !== params.userId) continue;
      if (String(m.status) !== 'reserved') continue;
      if (params.quoteId && String(m.quoteid || '') !== params.quoteId) continue;
      if (params.cardId && String(m.cardid) !== params.cardId) continue;
      if (params.slotNumbers && params.slotNumbers.length > 0 && !params.slotNumbers.includes(Number(m.number))) continue;
      await fd53PatchRow('mega_reservations', m.id, { status: 'released' }).catch(() => {});
    }
  }

  if (quoteRows.ok) {
    for (const q of quoteRows.items) {
      if (
        String(q.userid) === params.userId &&
        (String(q.status) === 'open' || String(q.status) === 'locked') &&
        releasedQuotes.has(String(q.quoteid || ''))
      ) {
        await fd53PatchRow('checkout_quotes', q.id, { status: 'cancelled' }).catch(() => {});
      }
    }
  }

  if (releasedSlots.length > 0) {
    await writeAuditLog({
      eventType: 'release',
      actorUserId: params.userId,
      cardId: affectedCardId,
      roundNumber: affectedRound,
      slotNumbers: [...new Set(releasedSlots)].sort((a, b) => a - b),
      quoteId: params.quoteId || null,
      details: { reason: params.reason || 'user_cancelled' },
    });
    if (params.reason === 'user_cancelled' || params.reason === 'payment_cancelled') {
      await writeAuditLog({
        eventType: 'cancellation',
        actorUserId: params.userId,
        cardId: affectedCardId,
        roundNumber: affectedRound,
        slotNumbers: [...new Set(releasedSlots)].sort((a, b) => a - b),
        quoteId: params.quoteId || null,
        details: { reason: params.reason },
      });
    }
  }

  return {
    releasedCount: releasedSlots.length,
    releasedSlots: [...new Set(releasedSlots)].sort((a, b) => a - b),
    cardId: affectedCardId,
    roundNumber: affectedRound,
  };
}

export async function confirmAndConsumeReservations(params: {
  userId: string;
  cardId: string;
  roundNumber: number;
  slotNumbers: number[];
  quoteId?: string | null;
  paymentIntentId?: string | null;
}): Promise<void> {
  const res = await fd53ListRows('slot_reservations', undefined, 5000);
  if (!res.ok) return;
  const nowIso = new Date().toISOString();
  const confirmed: number[] = [];

  for (const raw of res.items) {
    const r = mapReservationRow(raw);
    if (
      r.userId === params.userId &&
      r.cardId === params.cardId &&
      r.roundNumber === params.roundNumber &&
      params.slotNumbers.includes(r.slotNumber) &&
      (r.status === 'reserved' || r.status === 'pending_payment')
    ) {
      await fd53PatchRow('slot_reservations', r.id, {
        status: 'confirmed',
        ...(params.paymentIntentId ? { paymentintentid: params.paymentIntentId } : {}),
        updatedat: nowIso,
      }).catch(() => {});
      confirmed.push(r.slotNumber);
    }
  }

  await writeAuditLog({
    eventType: 'confirm',
    actorUserId: params.userId,
    cardId: params.cardId,
    roundNumber: params.roundNumber,
    slotNumbers: confirmed.length > 0 ? confirmed.sort((a, b) => a - b) : params.slotNumbers,
    quoteId: params.quoteId || null,
    intentId: params.paymentIntentId || null,
  });
}

export interface StoredPaymentIntent {
  id: string;
  intentId: string;
  idempotencyKey: string;
  userId: string;
  purpose: 'checkout' | 'deposit' | 'withdraw';
  provider: string;
  status: 'pending' | 'confirmed' | 'settled' | 'failed' | 'cancelled' | 'reversed';
  canonicalCurrency: 'NGN';
  canonicalAmountNgn: number;
  displayCurrency: string;
  displayAmount: number;
  fxRate: number;
  cardId: string | null;
  roundNumber: number | null;
  slotNumbers: number[];
  quoteId: string | null;
  reference: string;
  metadata: Record<string, unknown>;
  receipt: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

function mapProviderIntentToStored(r: PaymentIntentRecord): StoredPaymentIntent {
  return {
    id: r.id,
    intentId: r.intentid,
    idempotencyKey: r.idempotencykey,
    userId: r.userid,
    purpose: r.purpose,
    provider: r.provider,
    status: r.status,
    canonicalCurrency: 'NGN',
    canonicalAmountNgn: r.canonicalamountngn,
    displayCurrency: r.displaycurrency,
    displayAmount: r.displayamount,
    fxRate: r.fxrate,
    cardId: r.cardid ?? null,
    roundNumber: r.roundnumber ?? null,
    slotNumbers: Array.isArray(r.slotnumbersjson) ? r.slotnumbersjson.map(Number) : [],
    quoteId: r.quoteid ?? null,
    reference: r.reference,
    metadata: r.metadatajson || {},
    receipt: r.receiptjson ?? null,
    createdAt: r.createdat,
    updatedAt: r.updatedat,
  };
}

export async function findPaymentIntentByIdempotencyKey(
  idempotencyKey: string,
  userId: string,
  purpose?: StoredPaymentIntent['purpose']
): Promise<StoredPaymentIntent | null> {
  if (!idempotencyKey) return null;
  const match = await getPaymentService().findPaymentIntentByIdempotencyKey(
    idempotencyKey,
    userId,
    purpose
  );
  return match ? mapProviderIntentToStored(match) : null;
}

export async function findPaymentIntentByIdOrRef(intentIdOrRef: string): Promise<StoredPaymentIntent | null> {
  const match = await getPaymentService().findPaymentIntentByIdOrRef(intentIdOrRef);
  return match ? mapProviderIntentToStored(match) : null;
}

export async function recordPaymentIntent(params: {
  intentId: string;
  idempotencyKey: string;
  userId: string;
  purpose: 'checkout' | 'deposit' | 'withdraw';
  provider: string;
  status: 'pending' | 'confirmed' | 'settled' | 'failed' | 'cancelled' | 'reversed';
  canonicalAmountNgn: number;
  displayCurrency: string;
  displayAmount: number;
  fxRate: number;
  cardId?: string | null;
  roundNumber?: number | null;
  slotNumbers?: number[];
  quoteId?: string | null;
  reference: string;
  metadata?: Record<string, unknown>;
  receipt?: Record<string, unknown> | null;
}): Promise<StoredPaymentIntent> {
  const now = new Date().toISOString();
  const inserted = await getPaymentService().insertPaymentIntent({
    intentid: params.intentId,
    idempotencykey: params.idempotencyKey,
    userid: params.userId,
    purpose: params.purpose,
    provider: params.provider,
    status: params.status,
    canonicalcurrency: 'NGN',
    canonicalamountngn: params.canonicalAmountNgn,
    displaycurrency: params.displayCurrency,
    displayamount: params.displayAmount,
    fxrate: params.fxRate,
    cardid: params.cardId ?? null,
    roundnumber: typeof params.roundNumber === 'number' ? params.roundNumber : null,
    slotnumbersjson: params.slotNumbers || [],
    quoteid: params.quoteId ?? null,
    reference: params.reference,
    metadatajson: params.metadata || {},
    receiptjson: params.receipt ?? null,
    createdat: now,
    updatedat: now,
  });
  return mapProviderIntentToStored(inserted);
}

export async function updatePaymentIntentStatus(params: {
  rowId: string;
  status: StoredPaymentIntent['status'];
  receipt?: Record<string, unknown> | null;
  metadataPatch?: Record<string, unknown>;
}): Promise<void> {
  await getPaymentService().updatePaymentIntent(params.rowId, {
    status: params.status,
    updatedat: new Date().toISOString(),
    ...(params.receipt !== undefined ? { receiptjson: params.receipt } : {}),
    ...(params.metadataPatch ? { metadatajson: params.metadataPatch } : {}),
  });
}
