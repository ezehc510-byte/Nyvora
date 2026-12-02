export type PaymentBackendId = 'aistudio' | 'fd53';

export interface LedgerEntryRecord {
  id: string;
  txid: string;
  userid: string;
  entrytype: string;
  canonicalcurrency: string;
  canonicalamount: number;
  displaycurrency: string;
  displayamount: number;
  fxrate: number;
  idempotencykey: string | null;
  provider?: string | null;
  providerreference?: string | null;
  status?: string | null;
  description?: string | null;
  quoteid?: string | null;
  metadata?: Record<string, unknown>;
  createdat: string;
}

export interface WalletTransactionRecord {
  id: string;
  userid: string;
  type: string;
  amount: number;
  status: string;
  createdat: string;
}

export interface PaymentIntentRecord {
  id: string;
  intentid: string;
  idempotencykey: string;
  userid: string;
  purpose: 'checkout' | 'deposit' | 'withdraw';
  provider: string;
  status: 'pending' | 'confirmed' | 'settled' | 'failed' | 'cancelled' | 'reversed';
  canonicalcurrency: 'NGN';
  canonicalamountngn: number;
  displaycurrency: string;
  displayamount: number;
  fxrate: number;
  cardid?: string | null;
  roundnumber?: number | null;
  slotnumbersjson?: number[];
  quoteid?: string | null;
  reference: string;
  checkouturl?: string | null;
  metadatajson?: Record<string, unknown>;
  receiptjson?: Record<string, unknown> | null;
  createdat: string;
  updatedat: string;
}

export interface OwnerWithdrawalRecord {
  id: string;
  withdrawalid: string;
  userid: string;
  amountngn: number;
  status: 'pending' | 'processing' | 'paid' | 'failed';
  bankcode?: string | null;
  accountnumber?: string | null;
  accountname?: string | null;
  reference?: string | null;
  destination?: string | null;
  afriexreference?: string | null;
  recipientdetails?: string | null;
  providerresponse?: string | null;
  processingstatus?: string | null;
  finalsettlementstatus?: string | null;
  createdat: string;
  updatedat: string;
}

export interface PaymentAuditLogRecord {
  id: string;
  eventtype: string;
  actoruserid: string;
  cardid?: string | null;
  roundnumber?: number | null;
  slotnumbersjson?: number[] | null;
  quoteid?: string | null;
  intentid?: string | null;
  idempotencykey?: string | null;
  detailsjson?: Record<string, unknown>;
  createdat: string;
}

export interface AtomicWithdrawDebitInput {
  userId: string;
  profileId?: string;
  amountNgn: number;
  idempotencyKey: string;
  destination: string;
  withdrawalId: string;
  provider?: string;
}

export interface AtomicWithdrawDebitResult {
  ok: boolean;
  idempotentReplay: boolean;
  insufficientBalance: boolean;
  availableBalanceNgn: number;
  txId?: string;
}

export interface PaymentDataSnapshot {
  exportedAt: string;
  sourceBackend: PaymentBackendId;
  walletTransactions: WalletTransactionRecord[];
  ledgerEntries: LedgerEntryRecord[];
  paymentIntents: PaymentIntentRecord[];
  ownerWithdrawals: OwnerWithdrawalRecord[];
}

export interface PaymentProvider {
  readonly backendId: PaymentBackendId;
  readonly label: string;

  checkHealth(): Promise<{ ok: boolean; detail: string }>;

  listLedgerEntries(userId?: string): Promise<LedgerEntryRecord[]>;
  insertLedgerEntry(
    entry: Omit<LedgerEntryRecord, 'id'> & { id?: string }
  ): Promise<{ ok: boolean; duplicate?: boolean; row: LedgerEntryRecord }>;

  listWalletTransactions(userId?: string): Promise<WalletTransactionRecord[]>;
  insertWalletTransaction(
    tx: Omit<WalletTransactionRecord, 'id'> & { id?: string }
  ): Promise<WalletTransactionRecord>;
  patchWalletTransaction(id: string, patch: Partial<WalletTransactionRecord>): Promise<void>;

  listPaymentIntents(filter?: { userId?: string; purpose?: string }): Promise<PaymentIntentRecord[]>;
  findPaymentIntentByIdOrRef(idOrRef: string): Promise<PaymentIntentRecord | null>;
  findPaymentIntentByIdempotencyKey(
    idempotencyKey: string,
    userId: string,
    purpose?: string
  ): Promise<PaymentIntentRecord | null>;
  insertPaymentIntent(
    intent: Omit<PaymentIntentRecord, 'id'> & { id?: string }
  ): Promise<PaymentIntentRecord>;
  updatePaymentIntent(idOrIntentId: string, patch: Partial<PaymentIntentRecord>): Promise<void>;

  listOwnerWithdrawals(): Promise<OwnerWithdrawalRecord[]>;
  findOwnerWithdrawal(idOrWithdrawalId: string): Promise<OwnerWithdrawalRecord | null>;
  insertOwnerWithdrawal(
    wd: Omit<OwnerWithdrawalRecord, 'id'> & { id?: string }
  ): Promise<OwnerWithdrawalRecord>;
  updateOwnerWithdrawal(
    idOrWithdrawalId: string,
    patch: Partial<OwnerWithdrawalRecord>
  ): Promise<void>;

  hasProcessedWebhookEvent(eventKey: string): Promise<boolean>;
  markWebhookEventProcessed(
    eventKey: string,
    provider: string,
    reference: string,
    updatedAtMs?: number
  ): Promise<void>;
  getLatestReferenceTimestamp(reference: string): Promise<number>;

  atomicDebitForWithdraw(input: AtomicWithdrawDebitInput): Promise<AtomicWithdrawDebitResult>;

  writePaymentAuditLog(entry: Omit<PaymentAuditLogRecord, 'id' | 'createdat'>): Promise<void>;
  listPaymentAuditLogs(filter?: {
    limit?: number;
    eventType?: string;
    actorUserId?: string;
    cardId?: string;
  }): Promise<PaymentAuditLogRecord[]>;

  exportSnapshotForMigration(): Promise<PaymentDataSnapshot>;
}
