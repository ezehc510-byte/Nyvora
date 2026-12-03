import crypto from 'crypto';
import {
  callFd53,
  fd53InsertRow,
  fd53ListRows,
  fd53PatchRow,
  invalidateFd53TableCache,
  unwrapFd53Row,
  type Fd53RawRow,
} from '../fd53Client.ts';
import { getActiveFd53Config } from '../fd53SystemCheck.ts';
import type {
  AtomicWithdrawDebitInput,
  AtomicWithdrawDebitResult,
  LedgerEntryRecord,
  OwnerWithdrawalRecord,
  PaymentAuditLogRecord,
  PaymentDataSnapshot,
  PaymentIntentRecord,
  PaymentProvider,
  WalletTransactionRecord,
} from './types.ts';

const processedEventsFallback = new Set<string>();
const refTimestampsFallback = new Map<string, number>();

export class Fd53PaymentProvider implements PaymentProvider {
  public readonly backendId = 'fd53' as const;
  public readonly label = 'FD53 Payment Backend';

  public async checkHealth(): Promise<{ ok: boolean; detail: string }> {
    const paymentServiceUrl = (process.env.FD53_PAYMENT_SERVICE_URL || '').trim().replace(/\/+$/, '');
    const { baseUrl, apiKey } = getActiveFd53Config();
    if (!apiKey && !paymentServiceUrl) {
      return { ok: false, detail: 'FD53_API_KEY / FD53_PAYMENT_SERVICE_URL is not configured' };
    }
    const targetUrl = paymentServiceUrl ? `${paymentServiceUrl}/health` : `${baseUrl}/health`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(targetUrl, {
        method: 'GET',
        headers: apiKey ? { 'X-API-Key': apiKey } : undefined,
        signal: controller.signal,
      });
      return res.ok
        ? { ok: true, detail: 'FD53 payment backend healthy' }
        : { ok: false, detail: `FD53 /health returned HTTP ${res.status}` };
    } catch (err) {
      return {
        ok: false,
        detail: err instanceof Error ? err.message : 'FD53 /health unreachable',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private mapLedgerRow(r: Fd53RawRow): LedgerEntryRecord {
    return {
      id: String(r.id || r._id || ''),
      txid: String(r.txid || ''),
      userid: String(r.userid || ''),
      entrytype: String(r.entrytype || ''),
      canonicalcurrency: String(r.canonicalcurrency || 'NGN'),
      canonicalamount: Number(r.canonicalamount || 0),
      displaycurrency: String(r.displaycurrency || 'NGN'),
      displayamount: Number(r.displayamount || 0),
      fxrate: Number(r.fxrate || 1),
      idempotencykey: r.idempotencykey ? String(r.idempotencykey) : null,
      provider: r.provider ? String(r.provider) : null,
      providerreference: r.providerreference ? String(r.providerreference) : null,
      status: r.status ? String(r.status) : null,
      description: r.description ? String(r.description) : null,
      quoteid: r.quoteid ? String(r.quoteid) : null,
      metadata: (r.metadatajson as Record<string, unknown> | undefined) || {},
      createdat: String(r.createdat || ''),
    };
  }

  public async listLedgerEntries(userId?: string): Promise<LedgerEntryRecord[]> {
    const res = await fd53ListRows('ledger_entries', undefined, 10000);
    if (!res.ok) return [];
    const mapped = res.items.map((r) => this.mapLedgerRow(r));
    return userId ? mapped.filter((l) => l.userid === userId) : mapped;
  }

  public async insertLedgerEntry(
    entry: Omit<LedgerEntryRecord, 'id'> & { id?: string }
  ): Promise<{ ok: boolean; duplicate?: boolean; row: LedgerEntryRecord }> {
    const idemp = entry.idempotencykey || null;
    if (idemp) {
      const existing = (await this.listLedgerEntries(entry.userid)).find(
        (l) => l.idempotencykey === idemp
      );
      if (existing) return { ok: true, duplicate: true, row: existing };
    }
    const createdat = entry.createdat || new Date().toISOString();
    const res = await fd53InsertRow('ledger_entries', {
      txid: entry.txid,
      userid: entry.userid,
      entrytype: entry.entrytype,
      canonicalcurrency: entry.canonicalcurrency || 'NGN',
      canonicalamount: entry.canonicalamount,
      displaycurrency: entry.displaycurrency || 'NGN',
      displayamount: entry.displayamount,
      fxrate: entry.fxrate || 1,
      ...(idemp ? { idempotencykey: idemp } : {}),
      ...(entry.provider ? { provider: entry.provider } : {}),
      ...(entry.providerreference ? { providerreference: entry.providerreference } : {}),
      ...(entry.status ? { status: entry.status } : {}),
      ...(entry.description ? { description: entry.description } : {}),
      ...(entry.quoteid ? { quoteid: entry.quoteid } : {}),
      ...(entry.metadata ? { metadatajson: entry.metadata } : {}),
      createdat,
    });
    invalidateFd53TableCache('ledger_entries');
    const row = unwrapFd53Row((res.data?.data as Fd53RawRow) || {});
    return {
      ok: res.ok,
      duplicate: false,
      row: {
        ...entry,
        id: row.id || entry.id || `le_${crypto.randomUUID()}`,
        createdat,
      },
    };
  }

  public async listWalletTransactions(userId?: string): Promise<WalletTransactionRecord[]> {
    const res = await fd53ListRows('wallet_transactions', undefined, 2000);
    if (!res.ok) return [];
    const mapped = res.items.map((t) => ({
      id: String(t.id),
      userid: String(t.userid || t.userId || ''),
      type: String(t.type || 'deposit'),
      amount: Number(t.amount || 0),
      status: String(t.status || 'completed'),
      createdat: String(t.createdat || t.createdAt || ''),
    }));
    return userId ? mapped.filter((t) => t.userid === userId) : mapped;
  }

  public async insertWalletTransaction(
    tx: Omit<WalletTransactionRecord, 'id'> & { id?: string }
  ): Promise<WalletTransactionRecord> {
    const createdat = tx.createdat || new Date().toISOString();
    const res = await fd53InsertRow('wallet_transactions', {
      userid: tx.userid,
      type: tx.type,
      amount: tx.amount,
      status: tx.status,
      createdat,
    });
    invalidateFd53TableCache('wallet_transactions');
    const row = unwrapFd53Row((res.data?.data as Fd53RawRow) || {});
    return {
      id: row.id || tx.id || `wtx_${crypto.randomUUID()}`,
      userid: tx.userid,
      type: tx.type,
      amount: tx.amount,
      status: tx.status,
      createdat,
    };
  }

  public async patchWalletTransaction(
    id: string,
    patch: Partial<WalletTransactionRecord>
  ): Promise<void> {
    await fd53PatchRow('wallet_transactions', id, patch).catch(() => {});
    invalidateFd53TableCache('wallet_transactions');
  }

  private mapPaymentIntent(r: Fd53RawRow): PaymentIntentRecord {
    return {
      id: String(r.id || r._id || ''),
      intentid: String(r.intentid || r.id || ''),
      idempotencykey: String(r.idempotencykey || ''),
      userid: String(r.userid || ''),
      purpose: String(r.purpose || 'checkout') as PaymentIntentRecord['purpose'],
      provider: String(r.provider || 'wallet'),
      status: String(r.status || 'pending') as PaymentIntentRecord['status'],
      canonicalcurrency: 'NGN',
      canonicalamountngn: Number(r.canonicalamountngn || 0),
      displaycurrency: String(r.displaycurrency || 'NGN'),
      displayamount: Number(r.displayamount || 0),
      fxrate: Number(r.fxrate || 1),
      cardid: r.cardid ? String(r.cardid) : null,
      roundnumber: r.roundnumber !== undefined ? Number(r.roundnumber) : null,
      slotnumbersjson: Array.isArray(r.slotnumbersjson) ? r.slotnumbersjson.map(Number) : [],
      quoteid: r.quoteid ? String(r.quoteid) : null,
      reference: String(r.reference || ''),
      checkouturl: r.checkouturl ? String(r.checkouturl) : null,
      metadatajson: (r.metadatajson as Record<string, unknown> | undefined) || {},
      receiptjson: (r.receiptjson as Record<string, unknown> | undefined) || null,
      createdat: String(r.createdat || ''),
      updatedat: String(r.updatedat || ''),
    };
  }

  public async listPaymentIntents(filter?: {
    userId?: string;
    purpose?: string;
  }): Promise<PaymentIntentRecord[]> {
    const res = await fd53ListRows('payment_intents', undefined, 1000);
    if (!res.ok) return [];
    return res.items
      .map((r) => this.mapPaymentIntent(r))
      .filter((r) => (!filter?.userId || r.userid === filter.userId) && (!filter?.purpose || r.purpose === filter.purpose));
  }

  public async findPaymentIntentByIdOrRef(
    idOrRef: string
  ): Promise<PaymentIntentRecord | null> {
    const res = await fd53ListRows('payment_intents', undefined, 1000);
    if (!res.ok) return null;
    const match = res.items.find((r) => {
      const meta = (r.metadatajson as Record<string, unknown> | undefined) || {};
      return (
        String(r.intentid) === idOrRef ||
        String(r.reference) === idOrRef ||
        String(r.id) === idOrRef ||
        (meta.remoteId ? String(meta.remoteId) === idOrRef : false)
      );
    });
    return match ? this.mapPaymentIntent(match) : null;
  }

  public async findPaymentIntentByIdempotencyKey(
    idempotencyKey: string,
    userId: string,
    purpose?: string
  ): Promise<PaymentIntentRecord | null> {
    if (!idempotencyKey) return null;
    const list = await this.listPaymentIntents({ userId, purpose });
    return list.find((i) => i.idempotencykey === idempotencyKey) || null;
  }

  public async insertPaymentIntent(
    intent: Omit<PaymentIntentRecord, 'id'> & { id?: string }
  ): Promise<PaymentIntentRecord> {
    const now = new Date().toISOString();
    const ins = await fd53InsertRow('payment_intents', {
      intentid: intent.intentid,
      idempotencykey: intent.idempotencykey,
      userid: intent.userid,
      purpose: intent.purpose,
      provider: intent.provider,
      status: intent.status,
      canonicalcurrency: 'NGN',
      canonicalamountngn: intent.canonicalamountngn,
      displaycurrency: intent.displaycurrency,
      displayamount: intent.displayamount,
      fxrate: intent.fxrate,
      ...(intent.cardid ? { cardid: intent.cardid } : {}),
      ...(typeof intent.roundnumber === 'number' ? { roundnumber: intent.roundnumber } : {}),
      ...(intent.slotnumbersjson ? { slotnumbersjson: intent.slotnumbersjson } : {}),
      ...(intent.quoteid ? { quoteid: intent.quoteid } : {}),
      reference: intent.reference,
      ...(intent.checkouturl ? { checkouturl: intent.checkouturl } : {}),
      metadatajson: intent.metadatajson || {},
      ...(intent.receiptjson ? { receiptjson: intent.receiptjson } : {}),
      createdat: intent.createdat || now,
      updatedat: intent.updatedat || now,
    });
    invalidateFd53TableCache('payment_intents');
    const row = unwrapFd53Row((ins.data?.data as Fd53RawRow) || {});
    return {
      ...intent,
      id: row.id || intent.id || intent.intentid,
      createdat: intent.createdat || now,
      updatedat: intent.updatedat || now,
    };
  }

  public async updatePaymentIntent(
    idOrIntentId: string,
    patch: Partial<PaymentIntentRecord>
  ): Promise<void> {
    const existing = await this.findPaymentIntentByIdOrRef(idOrIntentId);
    const targetId = existing?.id || idOrIntentId;
    await fd53PatchRow('payment_intents', targetId, {
      ...patch,
      updatedat: patch.updatedat || new Date().toISOString(),
    }).catch(() => {});
    invalidateFd53TableCache('payment_intents');
  }

  private mapOwnerWithdrawal(r: Fd53RawRow): OwnerWithdrawalRecord {
    return {
      id: String(r.id || r._id || ''),
      withdrawalid: String(r.withdrawalid || r.id || ''),
      userid: String(r.userid || ''),
      amountngn: Number(r.amountngn || 0),
      status: String(r.status || 'pending') as OwnerWithdrawalRecord['status'],
      bankcode: r.bankcode ? String(r.bankcode) : null,
      accountnumber: r.accountnumber ? String(r.accountnumber) : null,
      accountname: r.accountname ? String(r.accountname) : null,
      reference: r.reference ? String(r.reference) : null,
      destination: r.destination ? String(r.destination) : null,
      afriexreference: r.afriexreference ? String(r.afriexreference) : null,
      recipientdetails: r.recipientdetails ? String(r.recipientdetails) : null,
      providerresponse: r.providerresponse ? String(r.providerresponse) : null,
      processingstatus: r.processingstatus ? String(r.processingstatus) : null,
      finalsettlementstatus: r.finalsettlementstatus ? String(r.finalsettlementstatus) : null,
      createdat: String(r.createdat || ''),
      updatedat: String(r.updatedat || ''),
    };
  }

  public async listOwnerWithdrawals(): Promise<OwnerWithdrawalRecord[]> {
    const res = await fd53ListRows('owner_withdrawals', undefined, 200);
    return res.ok ? res.items.map((w) => this.mapOwnerWithdrawal(w)) : [];
  }

  public async findOwnerWithdrawal(
    idOrWithdrawalId: string
  ): Promise<OwnerWithdrawalRecord | null> {
    const list = await this.listOwnerWithdrawals();
    return (
      list.find(
        (w) =>
          w.id === idOrWithdrawalId ||
          w.withdrawalid === idOrWithdrawalId ||
          w.reference === idOrWithdrawalId ||
          w.afriexreference === idOrWithdrawalId
      ) || null
    );
  }

  public async insertOwnerWithdrawal(
    wd: Omit<OwnerWithdrawalRecord, 'id'> & { id?: string }
  ): Promise<OwnerWithdrawalRecord> {
    const now = new Date().toISOString();
    const res = await fd53InsertRow('owner_withdrawals', {
      withdrawalid: wd.withdrawalid,
      userid: wd.userid,
      amountngn: wd.amountngn,
      status: wd.status,
      bankcode: wd.bankcode,
      accountnumber: wd.accountnumber,
      accountname: wd.accountname,
      reference: wd.reference,
      createdat: wd.createdat || now,
      updatedat: wd.updatedat || now,
    });
    invalidateFd53TableCache('owner_withdrawals');
    const row = unwrapFd53Row((res.data?.data as Fd53RawRow) || {});
    return {
      ...wd,
      id: row.id || wd.id || wd.withdrawalid,
      createdat: wd.createdat || now,
      updatedat: wd.updatedat || now,
    };
  }

  public async updateOwnerWithdrawal(
    idOrWithdrawalId: string,
    patch: Partial<OwnerWithdrawalRecord>
  ): Promise<void> {
    const existing = await this.findOwnerWithdrawal(idOrWithdrawalId);
    const targetId = existing?.id || idOrWithdrawalId;
    await fd53PatchRow('owner_withdrawals', targetId, {
      ...patch,
      updatedat: patch.updatedat || new Date().toISOString(),
    }).catch(() => {});
    invalidateFd53TableCache('owner_withdrawals');
  }

  public async hasProcessedWebhookEvent(eventKey: string): Promise<boolean> {
    if (!eventKey) return false;
    return processedEventsFallback.has(eventKey);
  }

  public async markWebhookEventProcessed(
    eventKey: string,
    _provider: string,
    reference: string,
    updatedAtMs?: number
  ): Promise<void> {
    if (eventKey) processedEventsFallback.add(eventKey);
    if (reference && updatedAtMs && updatedAtMs > 0) {
      const prev = refTimestampsFallback.get(reference) || 0;
      if (updatedAtMs > prev) refTimestampsFallback.set(reference, updatedAtMs);
    }
  }

  public async getLatestReferenceTimestamp(reference: string): Promise<number> {
    return refTimestampsFallback.get(reference) || 0;
  }

  public async atomicDebitForWithdraw(
    input: AtomicWithdrawDebitInput
  ): Promise<AtomicWithdrawDebitResult> {
    const ledgerIdempKey = `wd_${input.idempotencyKey}`;
    const ledger = await this.listLedgerEntries(input.userId);
    const existing = ledger.find((l) => l.idempotencykey === ledgerIdempKey);

    let balance = 0;
    for (const l of ledger) {
      if (String(l.canonicalcurrency || 'NGN').toUpperCase() !== 'NGN') continue;
      const et = String(l.entrytype || '').toLowerCase();
      const amt = Math.abs(Number(l.canonicalamount || 0));
      if (
        ['fx_migration_credit', 'deposit', 'payout', 'credit', 'withdraw_reversal', 'refund', 'referral_commission', 'referral_bonus'].includes(et)
      ) {
        balance += amt;
      } else if (['purchase', 'withdraw', 'debit', 'deposit_reversal', 'reversal'].includes(et)) {
        balance -= amt;
      }
    }
    balance = Number(Math.max(0, balance).toFixed(2));

    if (existing) {
      return {
        ok: true,
        idempotentReplay: true,
        insufficientBalance: false,
        availableBalanceNgn: balance,
        txId: existing.txid,
      };
    }

    if (balance < input.amountNgn) {
      return {
        ok: false,
        idempotentReplay: false,
        insufficientBalance: true,
        availableBalanceNgn: balance,
      };
    }

    const now = new Date().toISOString();
    const tx = await this.insertWalletTransaction({
      userid: input.userId,
      type: 'withdraw',
      amount: input.amountNgn,
      status: 'processing',
      createdat: now,
    });

    await this.insertLedgerEntry({
      txid: tx.id,
      userid: input.userId,
      entrytype: 'withdraw',
      canonicalcurrency: 'NGN',
      canonicalamount: input.amountNgn,
      displaycurrency: 'NGN',
      displayamount: input.amountNgn,
      fxrate: 1,
      idempotencykey: ledgerIdempKey,
      provider: input.provider || 'afriex',
      status: 'processing',
      metadata: {
        withdrawalId: input.withdrawalId,
        destination: input.destination,
        provider: input.provider || 'afriex',
        profileId: input.profileId,
      },
      createdat: now,
    });

    return {
      ok: true,
      idempotentReplay: false,
      insufficientBalance: false,
      availableBalanceNgn: Number((balance - input.amountNgn).toFixed(2)),
      txId: tx.id,
    };
  }

  public async writePaymentAuditLog(
    entry: Omit<PaymentAuditLogRecord, 'id' | 'createdat'>
  ): Promise<void> {
    await fd53InsertRow('audit_logs', {
      eventtype: entry.eventtype,
      actoruserid: entry.actoruserid || 'system',
      ...(entry.cardid ? { cardid: entry.cardid } : {}),
      ...(typeof entry.roundnumber === 'number' ? { roundnumber: entry.roundnumber } : {}),
      ...(entry.slotnumbersjson ? { slotnumbersjson: entry.slotnumbersjson } : {}),
      ...(entry.quoteid ? { quoteid: entry.quoteid } : {}),
      ...(entry.intentid ? { intentid: entry.intentid } : {}),
      ...(entry.idempotencykey ? { idempotencykey: entry.idempotencykey } : {}),
      detailsjson: entry.detailsjson || {},
      createdat: new Date().toISOString(),
    }).catch(() => {});
  }

  public async listPaymentAuditLogs(filter?: {
    limit?: number;
    eventType?: string;
    actorUserId?: string;
    cardId?: string;
  }): Promise<PaymentAuditLogRecord[]> {
    const limit = Math.min(200, Math.max(1, filter?.limit || 80));
    const res = await fd53ListRows('audit_logs', undefined, limit * 2);
    if (!res.ok) return [];
    return res.items
      .filter((r) => {
        if (filter?.eventType && String(r.eventtype) !== filter.eventType) return false;
        if (filter?.actorUserId && String(r.actoruserid) !== filter.actorUserId) return false;
        if (filter?.cardId && String(r.cardid) !== filter.cardId) return false;
        return true;
      })
      .map((r) => ({
        id: String(r.id),
        eventtype: String(r.eventtype || ''),
        actoruserid: String(r.actoruserid || ''),
        cardid: r.cardid ? String(r.cardid) : null,
        roundnumber: r.roundnumber !== undefined ? Number(r.roundnumber) : null,
        slotnumbersjson: Array.isArray(r.slotnumbersjson) ? r.slotnumbersjson.map(Number) : [],
        quoteid: r.quoteid ? String(r.quoteid) : null,
        intentid: r.intentid ? String(r.intentid) : null,
        idempotencykey: r.idempotencykey ? String(r.idempotencykey) : null,
        detailsjson: (r.detailsjson as Record<string, unknown> | undefined) || {},
        createdat: String(r.createdat || r.createdAt || ''),
      }))
      .slice(0, limit);
  }

  public async exportSnapshotForMigration(): Promise<PaymentDataSnapshot> {
    await callFd53('/health', { method: 'GET' }).catch(() => null);
    return {
      exportedAt: new Date().toISOString(),
      sourceBackend: 'fd53',
      walletTransactions: await this.listWalletTransactions(),
      ledgerEntries: await this.listLedgerEntries(),
      paymentIntents: await this.listPaymentIntents(),
      ownerWithdrawals: await this.listOwnerWithdrawals(),
    };
  }
}
