import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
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

function resolveSqliteFilePath(): string {
  const configured = (process.env.PAYMENT_SQLITE_PATH || '').trim();
  if (configured === ':memory:') return ':memory:';
  if (configured) {
    return path.resolve(configured);
  }
  return path.resolve(process.cwd(), 'data', 'nyvora-payments.db');
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (raw == null) return fallback;
  if (typeof raw === 'object') return raw as T;
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class AiStudioSqlitePaymentProvider implements PaymentProvider {
  public readonly backendId = 'aistudio' as const;
  public readonly label = 'Google AI Studio Server Backend (SQLite Ledger)';

  private readonly dbPath: string;
  private readonly db: Database.Database;

  constructor(customDbPath?: string) {
    this.dbPath = customDbPath || resolveSqliteFilePath();
    if (this.dbPath !== ':memory:') {
      const dir = path.dirname(this.dbPath);
      fs.mkdirSync(dir, { recursive: true });
    }
    this.db = new Database(this.dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = FULL');
    this.initializeSchema();
  }

  private initializeSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS wallet_transactions (
        id TEXT PRIMARY KEY,
        userid TEXT NOT NULL,
        type TEXT NOT NULL,
        amount REAL NOT NULL,
        status TEXT NOT NULL,
        createdat TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_wallet_tx_user ON wallet_transactions(userid, createdat);

      CREATE TABLE IF NOT EXISTS ledger_entries (
        id TEXT PRIMARY KEY,
        txid TEXT NOT NULL,
        userid TEXT NOT NULL,
        entrytype TEXT NOT NULL,
        canonicalcurrency TEXT NOT NULL DEFAULT 'NGN',
        canonicalamount REAL NOT NULL,
        displaycurrency TEXT NOT NULL DEFAULT 'NGN',
        displayamount REAL NOT NULL,
        fxrate REAL NOT NULL DEFAULT 1,
        idempotencykey TEXT UNIQUE,
        provider TEXT,
        providerreference TEXT,
        status TEXT,
        description TEXT,
        quoteid TEXT,
        metadatajson TEXT,
        createdat TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ledger_user ON ledger_entries(userid, createdat);
      CREATE INDEX IF NOT EXISTS idx_ledger_provider_ref ON ledger_entries(providerreference);

      CREATE TABLE IF NOT EXISTS payment_intents (
        id TEXT PRIMARY KEY,
        intentid TEXT UNIQUE NOT NULL,
        idempotencykey TEXT NOT NULL,
        userid TEXT NOT NULL,
        purpose TEXT NOT NULL,
        provider TEXT NOT NULL,
        status TEXT NOT NULL,
        canonicalcurrency TEXT NOT NULL DEFAULT 'NGN',
        canonicalamountngn REAL NOT NULL,
        displaycurrency TEXT NOT NULL DEFAULT 'NGN',
        displayamount REAL NOT NULL,
        fxrate REAL NOT NULL DEFAULT 1,
        cardid TEXT,
        roundnumber INTEGER,
        slotnumbersjson TEXT,
        quoteid TEXT,
        reference TEXT NOT NULL,
        checkouturl TEXT,
        metadatajson TEXT,
        receiptjson TEXT,
        createdat TEXT NOT NULL,
        updatedat TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_pi_user_idemp ON payment_intents(userid, idempotencykey, purpose);
      CREATE INDEX IF NOT EXISTS idx_pi_reference ON payment_intents(reference);

      CREATE TABLE IF NOT EXISTS owner_withdrawals (
        id TEXT PRIMARY KEY,
        withdrawalid TEXT UNIQUE NOT NULL,
        userid TEXT NOT NULL,
        amountngn REAL NOT NULL,
        status TEXT NOT NULL,
        bankcode TEXT,
        accountnumber TEXT,
        accountname TEXT,
        reference TEXT,
        destination TEXT,
        afriexreference TEXT,
        recipientdetails TEXT,
        providerresponse TEXT,
        processingstatus TEXT,
        finalsettlementstatus TEXT,
        createdat TEXT NOT NULL,
        updatedat TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ow_status ON owner_withdrawals(status, createdat);

      CREATE TABLE IF NOT EXISTS processed_webhook_events (
        event_key TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        reference TEXT,
        processed_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS webhook_ref_timestamps (
        reference TEXT PRIMARY KEY,
        latest_updated_at_ms INTEGER NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS payment_audit_logs (
        id TEXT PRIMARY KEY,
        eventtype TEXT NOT NULL,
        actoruserid TEXT NOT NULL,
        cardid TEXT,
        roundnumber INTEGER,
        slotnumbersjson TEXT,
        quoteid TEXT,
        intentid TEXT,
        idempotencykey TEXT,
        detailsjson TEXT,
        createdat TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_created ON payment_audit_logs(createdat);
    `);
  }

  public async checkHealth(): Promise<{ ok: boolean; detail: string }> {
    try {
      this.db.prepare('SELECT 1 AS ok').get();
      return { ok: true, detail: 'Google AI Studio SQLite payment ledger healthy' };
    } catch (err) {
      return {
        ok: false,
        detail: err instanceof Error ? err.message : 'SQLite health check failed',
      };
    }
  }

  private mapLedgerRow(r: Record<string, unknown>): LedgerEntryRecord {
    return {
      id: String(r.id),
      txid: String(r.txid),
      userid: String(r.userid),
      entrytype: String(r.entrytype),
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
      metadata: safeJsonParse<Record<string, unknown>>(r.metadatajson, {}),
      createdat: String(r.createdat || ''),
    };
  }

  public async listLedgerEntries(userId?: string): Promise<LedgerEntryRecord[]> {
    const rows = userId
      ? (this.db
          .prepare('SELECT * FROM ledger_entries WHERE userid = ? ORDER BY createdat DESC')
          .all(userId) as Record<string, unknown>[])
      : (this.db
          .prepare('SELECT * FROM ledger_entries ORDER BY createdat DESC LIMIT 10000')
          .all() as Record<string, unknown>[]);
    return rows.map((r) => this.mapLedgerRow(r));
  }

  public async insertLedgerEntry(
    entry: Omit<LedgerEntryRecord, 'id'> & { id?: string }
  ): Promise<{ ok: boolean; duplicate?: boolean; row: LedgerEntryRecord }> {
    const id = entry.id || `le_${crypto.randomUUID()}`;
    const createdat = entry.createdat || new Date().toISOString();
    const idemp = entry.idempotencykey || null;

    if (idemp) {
      const existing = this.db
        .prepare('SELECT * FROM ledger_entries WHERE idempotencykey = ? LIMIT 1')
        .get(idemp) as Record<string, unknown> | undefined;
      if (existing) {
        return { ok: true, duplicate: true, row: this.mapLedgerRow(existing) };
      }
    }

    const row: LedgerEntryRecord = {
      id,
      txid: entry.txid,
      userid: entry.userid,
      entrytype: entry.entrytype,
      canonicalcurrency: entry.canonicalcurrency || 'NGN',
      canonicalamount: Number(entry.canonicalamount || 0),
      displaycurrency: entry.displaycurrency || 'NGN',
      displayamount: Number(entry.displayamount ?? entry.canonicalamount ?? 0),
      fxrate: Number(entry.fxrate || 1),
      idempotencykey: idemp,
      provider: entry.provider ?? null,
      providerreference: entry.providerreference ?? null,
      status: entry.status ?? null,
      description: entry.description ?? null,
      quoteid: entry.quoteid ?? null,
      metadata: entry.metadata || {},
      createdat,
    };

    try {
      this.db
        .prepare(
          `INSERT INTO ledger_entries (
            id, txid, userid, entrytype, canonicalcurrency, canonicalamount,
            displaycurrency, displayamount, fxrate, idempotencykey, provider,
            providerreference, status, description, quoteid, metadatajson, createdat
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          row.id,
          row.txid,
          row.userid,
          row.entrytype,
          row.canonicalcurrency,
          row.canonicalamount,
          row.displaycurrency,
          row.displayamount,
          row.fxrate,
          row.idempotencykey,
          row.provider,
          row.providerreference,
          row.status,
          row.description,
          row.quoteid,
          JSON.stringify(row.metadata || {}),
          row.createdat
        );
      return { ok: true, duplicate: false, row };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (idemp && msg.includes('UNIQUE')) {
        const existing = this.db
          .prepare('SELECT * FROM ledger_entries WHERE idempotencykey = ? LIMIT 1')
          .get(idemp) as Record<string, unknown> | undefined;
        if (existing) {
          return { ok: true, duplicate: true, row: this.mapLedgerRow(existing) };
        }
      }
      throw err;
    }
  }

  public async listWalletTransactions(userId?: string): Promise<WalletTransactionRecord[]> {
    const rows = userId
      ? (this.db
          .prepare('SELECT * FROM wallet_transactions WHERE userid = ? ORDER BY createdat DESC')
          .all(userId) as Record<string, unknown>[])
      : (this.db
          .prepare('SELECT * FROM wallet_transactions ORDER BY createdat DESC LIMIT 5000')
          .all() as Record<string, unknown>[]);
    return rows.map((r) => ({
      id: String(r.id),
      userid: String(r.userid),
      type: String(r.type),
      amount: Number(r.amount || 0),
      status: String(r.status || 'completed'),
      createdat: String(r.createdat || ''),
    }));
  }

  public async insertWalletTransaction(
    tx: Omit<WalletTransactionRecord, 'id'> & { id?: string }
  ): Promise<WalletTransactionRecord> {
    const row: WalletTransactionRecord = {
      id: tx.id || `wtx_${crypto.randomUUID()}`,
      userid: tx.userid,
      type: tx.type,
      amount: Number(tx.amount || 0),
      status: tx.status || 'completed',
      createdat: tx.createdat || new Date().toISOString(),
    };
    this.db
      .prepare(
        `INSERT INTO wallet_transactions (id, userid, type, amount, status, createdat)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(row.id, row.userid, row.type, row.amount, row.status, row.createdat);
    return row;
  }

  public async patchWalletTransaction(
    id: string,
    patch: Partial<WalletTransactionRecord>
  ): Promise<void> {
    if (patch.status !== undefined) {
      this.db
        .prepare('UPDATE wallet_transactions SET status = ? WHERE id = ?')
        .run(String(patch.status), id);
    }
  }

  private mapPaymentIntentRow(r: Record<string, unknown>): PaymentIntentRecord {
    return {
      id: String(r.id),
      intentid: String(r.intentid),
      idempotencykey: String(r.idempotencykey),
      userid: String(r.userid),
      purpose: String(r.purpose) as PaymentIntentRecord['purpose'],
      provider: String(r.provider),
      status: String(r.status) as PaymentIntentRecord['status'],
      canonicalcurrency: 'NGN',
      canonicalamountngn: Number(r.canonicalamountngn || 0),
      displaycurrency: String(r.displaycurrency || 'NGN'),
      displayamount: Number(r.displayamount || 0),
      fxrate: Number(r.fxrate || 1),
      cardid: r.cardid ? String(r.cardid) : null,
      roundnumber: r.roundnumber != null ? Number(r.roundnumber) : null,
      slotnumbersjson: safeJsonParse<number[]>(r.slotnumbersjson, []),
      quoteid: r.quoteid ? String(r.quoteid) : null,
      reference: String(r.reference || ''),
      checkouturl: r.checkouturl ? String(r.checkouturl) : null,
      metadatajson: safeJsonParse<Record<string, unknown>>(r.metadatajson, {}),
      receiptjson: safeJsonParse<Record<string, unknown> | null>(r.receiptjson, null),
      createdat: String(r.createdat || ''),
      updatedat: String(r.updatedat || ''),
    };
  }

  public async listPaymentIntents(filter?: {
    userId?: string;
    purpose?: string;
  }): Promise<PaymentIntentRecord[]> {
    let sql = 'SELECT * FROM payment_intents WHERE 1=1';
    const args: unknown[] = [];
    if (filter?.userId) {
      sql += ' AND userid = ?';
      args.push(filter.userId);
    }
    if (filter?.purpose) {
      sql += ' AND purpose = ?';
      args.push(filter.purpose);
    }
    sql += ' ORDER BY createdat DESC LIMIT 1000';
    const rows = this.db.prepare(sql).all(...args) as Record<string, unknown>[];
    return rows.map((r) => this.mapPaymentIntentRow(r));
  }

  public async findPaymentIntentByIdOrRef(
    idOrRef: string
  ): Promise<PaymentIntentRecord | null> {
    const clean = idOrRef.trim();
    if (!clean) return null;
    const row = this.db
      .prepare(
        `SELECT * FROM payment_intents
         WHERE intentid = ? OR reference = ? OR id = ?
         LIMIT 1`
      )
      .get(clean, clean, clean) as Record<string, unknown> | undefined;
    if (row) return this.mapPaymentIntentRow(row);

    const all = this.db
      .prepare('SELECT * FROM payment_intents ORDER BY createdat DESC LIMIT 500')
      .all() as Record<string, unknown>[];
    for (const candidate of all) {
      const meta = safeJsonParse<Record<string, unknown>>(candidate.metadatajson, {});
      if (meta.remoteId && String(meta.remoteId) === clean) {
        return this.mapPaymentIntentRow(candidate);
      }
    }
    return null;
  }

  public async findPaymentIntentByIdempotencyKey(
    idempotencyKey: string,
    userId: string,
    purpose?: string
  ): Promise<PaymentIntentRecord | null> {
    if (!idempotencyKey) return null;
    const row = purpose
      ? (this.db
          .prepare(
            `SELECT * FROM payment_intents
             WHERE idempotencykey = ? AND userid = ? AND purpose = ?
             LIMIT 1`
          )
          .get(idempotencyKey, userId, purpose) as Record<string, unknown> | undefined)
      : (this.db
          .prepare(
            `SELECT * FROM payment_intents
             WHERE idempotencykey = ? AND userid = ?
             LIMIT 1`
          )
          .get(idempotencyKey, userId) as Record<string, unknown> | undefined);
    return row ? this.mapPaymentIntentRow(row) : null;
  }

  public async insertPaymentIntent(
    intent: Omit<PaymentIntentRecord, 'id'> & { id?: string }
  ): Promise<PaymentIntentRecord> {
    const now = new Date().toISOString();
    const row: PaymentIntentRecord = {
      ...intent,
      id: intent.id || intent.intentid || `pi_${crypto.randomUUID()}`,
      canonicalcurrency: 'NGN',
      createdat: intent.createdat || now,
      updatedat: intent.updatedat || now,
    };
    this.db
      .prepare(
        `INSERT INTO payment_intents (
          id, intentid, idempotencykey, userid, purpose, provider, status,
          canonicalcurrency, canonicalamountngn, displaycurrency, displayamount,
          fxrate, cardid, roundnumber, slotnumbersjson, quoteid, reference,
          checkouturl, metadatajson, receiptjson, createdat, updatedat
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        row.id,
        row.intentid,
        row.idempotencykey,
        row.userid,
        row.purpose,
        row.provider,
        row.status,
        row.canonicalcurrency,
        row.canonicalamountngn,
        row.displaycurrency,
        row.displayamount,
        row.fxrate,
        row.cardid ?? null,
        row.roundnumber ?? null,
        row.slotnumbersjson ? JSON.stringify(row.slotnumbersjson) : null,
        row.quoteid ?? null,
        row.reference,
        row.checkouturl ?? null,
        JSON.stringify(row.metadatajson || {}),
        row.receiptjson ? JSON.stringify(row.receiptjson) : null,
        row.createdat,
        row.updatedat
      );
    return row;
  }

  public async updatePaymentIntent(
    idOrIntentId: string,
    patch: Partial<PaymentIntentRecord>
  ): Promise<void> {
    const sets: string[] = ['updatedat = ?'];
    const args: unknown[] = [patch.updatedat || new Date().toISOString()];
    if (patch.status !== undefined) {
      sets.push('status = ?');
      args.push(patch.status);
    }
    if (patch.receiptjson !== undefined) {
      sets.push('receiptjson = ?');
      args.push(patch.receiptjson ? JSON.stringify(patch.receiptjson) : null);
    }
    if (patch.metadatajson !== undefined) {
      sets.push('metadatajson = ?');
      args.push(JSON.stringify(patch.metadatajson));
    }
    if (patch.checkouturl !== undefined) {
      sets.push('checkouturl = ?');
      args.push(patch.checkouturl);
    }
    args.push(idOrIntentId, idOrIntentId);
    this.db
      .prepare(`UPDATE payment_intents SET ${sets.join(', ')} WHERE id = ? OR intentid = ?`)
      .run(...args);
  }

  private mapOwnerWithdrawalRow(r: Record<string, unknown>): OwnerWithdrawalRecord {
    return {
      id: String(r.id),
      withdrawalid: String(r.withdrawalid),
      userid: String(r.userid),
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
    const rows = this.db
      .prepare('SELECT * FROM owner_withdrawals ORDER BY createdat DESC LIMIT 500')
      .all() as Record<string, unknown>[];
    return rows.map((r) => this.mapOwnerWithdrawalRow(r));
  }

  public async findOwnerWithdrawal(
    idOrWithdrawalId: string
  ): Promise<OwnerWithdrawalRecord | null> {
    const clean = idOrWithdrawalId.trim();
    if (!clean) return null;
    const row = this.db
      .prepare(
        `SELECT * FROM owner_withdrawals
         WHERE id = ? OR withdrawalid = ? OR reference = ? OR afriexreference = ?
         LIMIT 1`
      )
      .get(clean, clean, clean, clean) as Record<string, unknown> | undefined;
    return row ? this.mapOwnerWithdrawalRow(row) : null;
  }

  public async insertOwnerWithdrawal(
    wd: Omit<OwnerWithdrawalRecord, 'id'> & { id?: string }
  ): Promise<OwnerWithdrawalRecord> {
    const now = new Date().toISOString();
    const row: OwnerWithdrawalRecord = {
      ...wd,
      id: wd.id || wd.withdrawalid || `wd_${crypto.randomUUID()}`,
      createdat: wd.createdat || now,
      updatedat: wd.updatedat || now,
    };
    this.db
      .prepare(
        `INSERT INTO owner_withdrawals (
          id, withdrawalid, userid, amountngn, status, bankcode, accountnumber,
          accountname, reference, destination, afriexreference, recipientdetails,
          providerresponse, processingstatus, finalsettlementstatus, createdat, updatedat
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        row.id,
        row.withdrawalid,
        row.userid,
        row.amountngn,
        row.status,
        row.bankcode ?? null,
        row.accountnumber ?? null,
        row.accountname ?? null,
        row.reference ?? null,
        row.destination ?? null,
        row.afriexreference ?? null,
        row.recipientdetails ?? null,
        row.providerresponse ?? null,
        row.processingstatus ?? null,
        row.finalsettlementstatus ?? null,
        row.createdat,
        row.updatedat
      );
    return row;
  }

  public async updateOwnerWithdrawal(
    idOrWithdrawalId: string,
    patch: Partial<OwnerWithdrawalRecord>
  ): Promise<void> {
    const sets: string[] = ['updatedat = ?'];
    const args: unknown[] = [patch.updatedat || new Date().toISOString()];
    if (patch.status !== undefined) {
      sets.push('status = ?');
      args.push(patch.status);
    }
    if (patch.afriexreference !== undefined) {
      sets.push('afriexreference = ?');
      args.push(patch.afriexreference);
    }
    if (patch.recipientdetails !== undefined) {
      sets.push('recipientdetails = ?');
      args.push(patch.recipientdetails);
    }
    if (patch.providerresponse !== undefined) {
      sets.push('providerresponse = ?');
      args.push(patch.providerresponse);
    }
    if (patch.processingstatus !== undefined) {
      sets.push('processingstatus = ?');
      args.push(patch.processingstatus);
    }
    if (patch.finalsettlementstatus !== undefined) {
      sets.push('finalsettlementstatus = ?');
      args.push(patch.finalsettlementstatus);
    }
    args.push(idOrWithdrawalId, idOrWithdrawalId);
    this.db
      .prepare(`UPDATE owner_withdrawals SET ${sets.join(', ')} WHERE id = ? OR withdrawalid = ?`)
      .run(...args);
  }

  public async hasProcessedWebhookEvent(eventKey: string): Promise<boolean> {
    if (!eventKey) return false;
    const row = this.db
      .prepare('SELECT 1 FROM processed_webhook_events WHERE event_key = ? LIMIT 1')
      .get(eventKey);
    return Boolean(row);
  }

  public async markWebhookEventProcessed(
    eventKey: string,
    provider: string,
    reference: string,
    updatedAtMs?: number
  ): Promise<void> {
    const now = new Date().toISOString();
    if (eventKey) {
      this.db
        .prepare(
          `INSERT OR IGNORE INTO processed_webhook_events (event_key, provider, reference, processed_at)
           VALUES (?, ?, ?, ?)`
        )
        .run(eventKey, provider, reference, now);
    }
    if (reference && updatedAtMs && updatedAtMs > 0) {
      this.db
        .prepare(
          `INSERT INTO webhook_ref_timestamps (reference, latest_updated_at_ms, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(reference) DO UPDATE SET
             latest_updated_at_ms = MAX(webhook_ref_timestamps.latest_updated_at_ms, excluded.latest_updated_at_ms),
             updated_at = excluded.updated_at`
        )
        .run(reference, updatedAtMs, now);
    }
  }

  public async getLatestReferenceTimestamp(reference: string): Promise<number> {
    if (!reference) return 0;
    const row = this.db
      .prepare('SELECT latest_updated_at_ms FROM webhook_ref_timestamps WHERE reference = ? LIMIT 1')
      .get(reference) as { latest_updated_at_ms?: number } | undefined;
    return Number(row?.latest_updated_at_ms || 0);
  }

  private computeSettledBalanceSync(userId: string, profileId?: string): number {
    const rows = this.db
      .prepare(
        `SELECT entrytype, canonicalcurrency, canonicalamount, metadatajson
         FROM ledger_entries WHERE userid = ?`
      )
      .all(userId) as Array<{
      entrytype: string;
      canonicalcurrency: string;
      canonicalamount: number;
      metadatajson?: string | null;
    }>;

    const primaryProfileId = `prof_${userId}`;
    const targetProfileId = (profileId || '').trim();
    const isPrimaryProfile = !targetProfileId || targetProfileId === primaryProfileId;

    let balance = 0;
    for (const r of rows) {
      if (String(r.canonicalcurrency || 'NGN').toUpperCase() !== 'NGN') continue;
      const meta = safeJsonParse<Record<string, unknown>>(r.metadatajson, {});
      const rowProf = meta.profileId ? String(meta.profileId) : '';
      const matchesProfile = isPrimaryProfile
        ? !rowProf || rowProf === primaryProfileId
        : rowProf === targetProfileId;
      if (!matchesProfile) continue;

      const et = String(r.entrytype || '').toLowerCase();
      const amt = Math.abs(Number(r.canonicalamount || 0));
      if (
        et === 'fx_migration_credit' ||
        et === 'deposit' ||
        et === 'payout' ||
        et === 'credit' ||
        et === 'withdraw_reversal' ||
        et === 'refund' ||
        et === 'referral_commission' ||
        et === 'referral_bonus'
      ) {
        balance += amt;
      } else if (
        et === 'purchase' ||
        et === 'withdraw' ||
        et === 'debit' ||
        et === 'deposit_reversal' ||
        et === 'reversal'
      ) {
        balance -= amt;
      }
    }
    return Number(Math.max(0, balance).toFixed(2));
  }

  public async atomicDebitForWithdraw(
    input: AtomicWithdrawDebitInput
  ): Promise<AtomicWithdrawDebitResult> {
    const ledgerIdempKey = `wd_${input.idempotencyKey}`;
    const txn = this.db.transaction((): AtomicWithdrawDebitResult => {
      const existing = this.db
        .prepare('SELECT txid FROM ledger_entries WHERE idempotencykey = ? LIMIT 1')
        .get(ledgerIdempKey) as { txid?: string } | undefined;
      if (existing) {
        return {
          ok: true,
          idempotentReplay: true,
          insufficientBalance: false,
          availableBalanceNgn: this.computeSettledBalanceSync(input.userId, input.profileId),
          txId: existing.txid,
        };
      }

      const available = this.computeSettledBalanceSync(input.userId, input.profileId);
      if (available < input.amountNgn) {
        return {
          ok: false,
          idempotentReplay: false,
          insufficientBalance: true,
          availableBalanceNgn: available,
        };
      }

      const now = new Date().toISOString();
      const txId = `wtx_${crypto.randomUUID()}`;
      this.db
        .prepare(
          `INSERT INTO wallet_transactions (id, userid, type, amount, status, createdat)
           VALUES (?, ?, 'withdraw', ?, 'processing', ?)`
        )
        .run(txId, input.userId, input.amountNgn, now);

      this.db
        .prepare(
          `INSERT INTO ledger_entries (
            id, txid, userid, entrytype, canonicalcurrency, canonicalamount,
            displaycurrency, displayamount, fxrate, idempotencykey, provider,
            status, description, metadatajson, createdat
          ) VALUES (?, ?, ?, 'withdraw', 'NGN', ?, 'NGN', ?, 1, ?, ?, 'processing', ?, ?, ?)`
        )
        .run(
          `le_${crypto.randomUUID()}`,
          txId,
          input.userId,
          input.amountNgn,
          input.amountNgn,
          ledgerIdempKey,
          input.provider || 'afriex',
          `Withdrawal of ₦${input.amountNgn.toLocaleString()} to ${input.destination}`,
          JSON.stringify({
            withdrawalId: input.withdrawalId,
            destination: input.destination,
            provider: input.provider || 'afriex',
            profileId: input.profileId || null,
          }),
          now
        );

      return {
        ok: true,
        idempotentReplay: false,
        insufficientBalance: false,
        availableBalanceNgn: Number((available - input.amountNgn).toFixed(2)),
        txId,
      };
    });

    return txn.immediate();
  }

  public async writePaymentAuditLog(
    entry: Omit<PaymentAuditLogRecord, 'id' | 'createdat'>
  ): Promise<void> {
    const id = `aud_${crypto.randomUUID()}`;
    const createdat = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO payment_audit_logs (
          id, eventtype, actoruserid, cardid, roundnumber, slotnumbersjson,
          quoteid, intentid, idempotencykey, detailsjson, createdat
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        entry.eventtype,
        entry.actoruserid || 'system',
        entry.cardid ?? null,
        entry.roundnumber ?? null,
        entry.slotnumbersjson ? JSON.stringify(entry.slotnumbersjson) : null,
        entry.quoteid ?? null,
        entry.intentid ?? null,
        entry.idempotencykey ?? null,
        JSON.stringify(entry.detailsjson || {}),
        createdat
      );
  }

  public async listPaymentAuditLogs(filter?: {
    limit?: number;
    eventType?: string;
    actorUserId?: string;
    cardId?: string;
  }): Promise<PaymentAuditLogRecord[]> {
    const lim = Math.min(200, Math.max(1, filter?.limit || 80));
    let sql = 'SELECT * FROM payment_audit_logs WHERE 1=1';
    const args: unknown[] = [];
    if (filter?.eventType) {
      sql += ' AND eventtype = ?';
      args.push(filter.eventType);
    }
    if (filter?.actorUserId) {
      sql += ' AND actoruserid = ?';
      args.push(filter.actorUserId);
    }
    if (filter?.cardId) {
      sql += ' AND cardid = ?';
      args.push(filter.cardId);
    }
    sql += ' ORDER BY createdat DESC LIMIT ?';
    args.push(lim);
    const rows = this.db.prepare(sql).all(...args) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      eventtype: String(r.eventtype),
      actoruserid: String(r.actoruserid),
      cardid: r.cardid ? String(r.cardid) : null,
      roundnumber: r.roundnumber != null ? Number(r.roundnumber) : null,
      slotnumbersjson: safeJsonParse<number[] | null>(r.slotnumbersjson, null),
      quoteid: r.quoteid ? String(r.quoteid) : null,
      intentid: r.intentid ? String(r.intentid) : null,
      idempotencykey: r.idempotencykey ? String(r.idempotencykey) : null,
      detailsjson: safeJsonParse<Record<string, unknown>>(r.detailsjson, {}),
      createdat: String(r.createdat || ''),
    }));
  }

  public async exportSnapshotForMigration(): Promise<PaymentDataSnapshot> {
    return {
      exportedAt: new Date().toISOString(),
      sourceBackend: 'aistudio',
      walletTransactions: await this.listWalletTransactions(),
      ledgerEntries: await this.listLedgerEntries(),
      paymentIntents: await this.listPaymentIntents(),
      ownerWithdrawals: await this.listOwnerWithdrawals(),
    };
  }
}
