import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  callFd53,
  fd53DeleteRow,
  fd53InsertRow,
  fd53ListRows,
  fd53PatchRow,
  unwrapFd53Row,
  type Fd53RawRow,
} from '../fd53Client.ts';
import {
  buildDefaultRuleForCountry,
  DEFAULT_KYC_THRESHOLD_NGN,
  getDefaultCountryRules,
  getFxRates,
  isValidIsoCountryCode,
  normalizeComplianceStatus,
  normalizeCountryComplianceRule,
  type CountryComplianceRule,
} from '../currencyAndFx.ts';
import { getSymbolForNumber } from '../../src/lib/numberSymbols.ts';

export const STANDARD_NGN_CARDS = [
  { cardNumber: 1, emoji: getSymbolForNumber(1), title: 'Standard ₦1,000 Card', entryPriceNgn: 1000, prizePoolNgn: 80000 },
  { cardNumber: 2, emoji: getSymbolForNumber(2), title: 'Standard ₦500 Card', entryPriceNgn: 500, prizePoolNgn: 30000 },
  { cardNumber: 3, emoji: getSymbolForNumber(3), title: 'Standard ₦200 Card', entryPriceNgn: 200, prizePoolNgn: 10000 },
  { cardNumber: 4, emoji: getSymbolForNumber(4), title: 'Standard ₦100 Card', entryPriceNgn: 100, prizePoolNgn: 5000 },
] as const;

export const MEGA_JACKPOT_SPEC = {
  cardNumber: 88,
  emoji: '🏆',
  title: 'NYVORA MEGA JACKPOT',
  totalNumbers: 600000,
  entryPriceNgn: 2500,
  firstPrizeNgn: 1000000000, // ₦1,000,000,000
  secondPrizeNgn: 30000000, // ₦30,000,000
  thirdPrizeType: 'vehicle' as const,
};

export const DEFAULT_RESERVATION_TIMEOUT_SEC = 300;
export const DEFAULT_MAX_RESERVATIONS_PER_USER = 20;

export interface PlatformConfigData {
  id: string;
  configKey: string;
  baseCurrency: 'NGN' | 'USD';
  commissionBps: number; // e.g., 1000 = 10%
  reservationTimeoutSec: number;
  maxReservationsPerUser: number;
  defaultKycThresholdNgn: number;
  megaFirstPrizeNgn: number;
  megaSecondPrizeNgn: number;
  lexusVariant: string;
  lexusCondition: string;
  lexusMileage: string;
  lexusInspection: string;
  lexusVin: string;
  lexusMarketValueNgn: number;
  countryRules: Record<string, CountryComplianceRule>;
  migrationCompleted: boolean;
  migratedAt: string | null;
  updatedAt: string;
}

let globalSchemaDone = false;
let globalSchemaPromise: Promise<void> | null = null;
let lastSchemaAttemptMs = 0;
let migrationInFlight: Promise<MigrationReport | null> | null = null;
let platformConfigCache: { expiresAtMs: number; data: PlatformConfigData } | null = null;
let platformConfigInFlight: Promise<PlatformConfigData> | null = null;

async function ensureTable(
  existing: Set<string>,
  name: string,
  description: string,
  access: 'owner' | 'public',
  fields: Array<{ name: string; type: string; required?: boolean }>
): Promise<{ ok: boolean; transient: boolean }> {
  if (existing.has(name)) {
    // A table can already exist with fewer columns than this code expects
    // (it was created by an older version). FD53 rejects any row write that
    // names a missing column with `Unknown column "..."`, so add every
    // expected column that is absent before returning.
    const existingRes = await callFd53<{
      data?: { table?: { fields?: Array<{ name: string; type: string; required?: boolean }> } };
    }>('/db/tables/' + encodeURIComponent(name), { method: 'GET' });
    const liveFields = existingRes.data?.data?.table?.fields || [];
    if (!existingRes.ok || liveFields.length === 0) return { ok: true, transient: false };
    const liveNames = new Set(liveFields.map((f) => String(f.name)));
    const missing = fields.filter((f) => !liveNames.has(f.name));
    if (missing.length === 0) return { ok: true, transient: false };
    const mergedFields = [
      ...liveFields.map((f) => ({ name: f.name, type: f.type, required: f.required })),
      ...missing,
    ];
    const patchRes = await callFd53('/db/tables/' + encodeURIComponent(name), {
      method: 'PATCH',
      body: { fields: mergedFields },
    });
    if (patchRes.ok) {
      console.log(`[FD53 Schema] Added missing column(s) ${missing.map((f) => f.name).join(', ')} to table ${name}`);
      return { ok: true, transient: false };
    }
    const transient = patchRes.status === 429 || patchRes.status >= 500 || patchRes.status === 0;
    console.warn(`[FD53 Schema] Could not add missing column(s) to table ${name} (status=${patchRes.status})`);
    return { ok: true, transient };
  }
  const res = await callFd53('/db/tables', {
    method: 'POST',
    body: { name, description, access, fields },
  });
  if (res.ok) {
    existing.add(name);
    console.log(`[FD53 Schema] Created table ${name} (access=${access})`);
    return { ok: true, transient: false };
  }
  const transient = res.status === 429 || res.status >= 500 || res.status === 0;
  console.warn(`[FD53 Schema] Deferred table ${name} (status=${res.status}, transient=${transient})`);
  return { ok: false, transient };
}

export async function ensureGlobalSchemaOnFd53(): Promise<void> {
  if (globalSchemaDone) return;
  if (globalSchemaPromise) return globalSchemaPromise;
  if (lastSchemaAttemptMs > 0 && Date.now() - lastSchemaAttemptMs < 60_000) return;

  lastSchemaAttemptMs = Date.now();
  globalSchemaPromise = (async () => {
    try {
      const tablesRes = await callFd53<{ data?: { tables?: Array<{ name?: string }> } }>('/db/tables', {
        method: 'GET',
      });
      if (!tablesRes.ok) return;
      const existing = new Set(
        ((tablesRes.data?.data as { tables?: Array<{ name?: string }> } | undefined)?.tables || [])
          .map((t) => String(t.name || ''))
          .filter(Boolean)
      );
      let hadTransientFailure = false;

      await ensureTable(
        existing,
        'platform_config',
        'Canonical base currency, configurable platform commission, reservation limits, Lexus RX 350 verified appraisal & global country eligibility rules.',
        'owner',
        [
          { name: 'configkey', type: 'string', required: true },
          { name: 'basecurrency', type: 'string', required: true },
          { name: 'commissionbps', type: 'number', required: true },
          { name: 'lexusvariant', type: 'string' },
          { name: 'lexuscondition', type: 'string' },
          { name: 'lexusmileage', type: 'string' },
          { name: 'lexusinspection', type: 'string' },
          { name: 'lexusvin', type: 'string' },
          { name: 'lexusmarketvaluengn', type: 'number' },
          { name: 'countryrules', type: 'json' },
          { name: 'migrationcompleted', type: 'boolean', required: true },
          { name: 'migratedat', type: 'datetime' },
          { name: 'updatedat', type: 'datetime' },
        ]
      );

      await ensureTable(
        existing,
        'fx_rates',
        'Backend-cached live foreign-exchange rates anchored to NGN.',
        'owner',
        [
          { name: 'basecurrency', type: 'string', required: true },
          { name: 'quotecurrency', type: 'string', required: true },
          { name: 'rate', type: 'number', required: true },
          { name: 'provider', type: 'string', required: true },
          { name: 'fetchedat', type: 'datetime', required: true },
          { name: 'expiresat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'fx_rate_history',
        'Auditable historical FX snapshots across all ISO 4217 currencies anchored to NGN.',
        'owner',
        [
          { name: 'basecurrency', type: 'string', required: true },
          { name: 'provider', type: 'string', required: true },
          { name: 'currencycount', type: 'number', required: true },
          { name: 'ratesjson', type: 'json', required: true },
          { name: 'fetchedat', type: 'datetime', required: true },
          { name: 'expiresat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'user_preferences',
        'User country/currency preferences, age gate, and KYC compliance status.',
        'owner',
        [
          { name: 'userid', type: 'string', required: true },
          { name: 'countrycode', type: 'string', required: true },
          { name: 'currencycode', type: 'string', required: true },
          { name: 'ageverified', type: 'boolean', required: true },
          { name: 'ageconfirmedat', type: 'datetime' },
          { name: 'kycstatus', type: 'string' },
          { name: 'kycfullname', type: 'string' },
          { name: 'complianceaccepted', type: 'boolean' },
          { name: 'updatedat', type: 'datetime' },
        ]
      );

      await ensureTable(
        existing,
        'checkout_quotes',
        'Locked FX and canonical NGN checkout quotes to prevent mid-checkout rate drift and double conversion.',
        'owner',
        [
          { name: 'quoteid', type: 'string', required: true },
          { name: 'userid', type: 'string', required: true },
          { name: 'cardid', type: 'string', required: true },
          { name: 'roundnumber', type: 'number', required: true },
          { name: 'slotnumbersjson', type: 'json', required: true },
          { name: 'canonicalcurrency', type: 'string', required: true },
          { name: 'canonicalgrossngn', type: 'number', required: true },
          { name: 'commissionbps', type: 'number', required: true },
          { name: 'commissionngn', type: 'number', required: true },
          { name: 'netpoolngn', type: 'number', required: true },
          { name: 'displaycurrency', type: 'string', required: true },
          { name: 'fxrate', type: 'number', required: true },
          { name: 'fxfetchedat', type: 'datetime', required: true },
          { name: 'lockeddisplaytotal', type: 'number', required: true },
          { name: 'paymentprovider', type: 'string' },
          { name: 'status', type: 'string', required: true },
          { name: 'expiresat', type: 'datetime', required: true },
          { name: 'createdat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'slot_reservations',
        'Distributed atomic slot reservations & lock tokens preventing double-buying across cards and server instances.',
        'owner',
        [
          { name: 'reservationid', type: 'string', required: true },
          { name: 'quoteid', type: 'string', required: true },
          { name: 'paymentintentid', type: 'string' },
          { name: 'cardid', type: 'string', required: true },
          { name: 'roundnumber', type: 'number', required: true },
          { name: 'slotnumber', type: 'number', required: true },
          { name: 'userid', type: 'string', required: true },
          { name: 'status', type: 'string', required: true },
          { name: 'locktoken', type: 'string', required: true },
          { name: 'expiresat', type: 'datetime', required: true },
          { name: 'createdat', type: 'datetime', required: true },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'payment_intents',
        'Idempotent payment intent state machine (pending -> confirmed -> settled/purchased | failed | cancelled).',
        'owner',
        [
          { name: 'intentid', type: 'string', required: true },
          { name: 'idempotencykey', type: 'string', required: true },
          { name: 'userid', type: 'string', required: true },
          { name: 'purpose', type: 'string', required: true },
          { name: 'provider', type: 'string', required: true },
          { name: 'status', type: 'string', required: true },
          { name: 'canonicalcurrency', type: 'string', required: true },
          { name: 'canonicalamountngn', type: 'number', required: true },
          { name: 'displaycurrency', type: 'string', required: true },
          { name: 'displayamount', type: 'number', required: true },
          { name: 'fxrate', type: 'number', required: true },
          { name: 'cardid', type: 'string' },
          { name: 'roundnumber', type: 'number' },
          { name: 'slotnumbersjson', type: 'json' },
          { name: 'quoteid', type: 'string' },
          { name: 'reference', type: 'string', required: true },
          { name: 'metadatajson', type: 'json' },
          { name: 'receiptjson', type: 'json' },
          { name: 'createdat', type: 'datetime', required: true },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'audit_logs',
        'Immutable security & financial audit log for reserves, releases, expiries, confirmations, purchases, payouts, deposits, withdrawals, refunds, and admin actions.',
        'owner',
        [
          { name: 'eventtype', type: 'string', required: true },
          { name: 'actoruserid', type: 'string', required: true },
          { name: 'cardid', type: 'string' },
          { name: 'roundnumber', type: 'number' },
          { name: 'slotnumbersjson', type: 'json' },
          { name: 'quoteid', type: 'string' },
          { name: 'intentid', type: 'string' },
          { name: 'idempotencykey', type: 'string' },
          { name: 'detailsjson', type: 'json' },
          { name: 'createdat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'ledger_entries',
        'Immutable canonical NGN & tagged legacy USD financial ledger with idempotency keys.',
        'owner',
        [
          { name: 'txid', type: 'string', required: true },
          { name: 'userid', type: 'string', required: true },
          { name: 'entrytype', type: 'string', required: true },
          { name: 'canonicalcurrency', type: 'string', required: true },
          { name: 'canonicalamount', type: 'number', required: true },
          { name: 'displaycurrency', type: 'string' },
          { name: 'displayamount', type: 'number' },
          { name: 'fxrate', type: 'number' },
          { name: 'quoteid', type: 'string' },
          { name: 'idempotencykey', type: 'string', required: true },
          { name: 'metadata', type: 'json' },
          { name: 'createdat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'mega_card_counters',
        'Scalable O(1) slot fill counter for 600,000-number Mega Jackpot rounds.',
        'public',
        [
          { name: 'cardid', type: 'string', required: true },
          { name: 'roundnumber', type: 'number', required: true },
          { name: 'totalnumbers', type: 'number', required: true },
          { name: 'filledcount', type: 'number', required: true },
          { name: 'status', type: 'string', required: true },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'mega_reservations',
        'Sparse claimed & reserved numbers for 600,000-number Mega Jackpot without storing 600k empty rows.',
        'owner',
        [
          { name: 'cardid', type: 'string', required: true },
          { name: 'roundnumber', type: 'number', required: true },
          { name: 'number', type: 'number', required: true },
          { name: 'userid', type: 'string', required: true },
          { name: 'quoteid', type: 'string' },
          { name: 'amountpaidngn', type: 'number', required: true },
          { name: 'status', type: 'string', required: true },
          { name: 'expiresat', type: 'datetime' },
          { name: 'createdat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'mega_secrets',
        'Server-only 3 distinct hidden winning numbers (1-600,000) & single-settlement lock for Mega Jackpot.',
        'owner',
        [
          { name: 'cardid', type: 'string', required: true },
          { name: 'roundnumber', type: 'number', required: true },
          { name: 'winningnum1', type: 'number', required: true },
          { name: 'winningnum2', type: 'number', required: true },
          { name: 'winningnum3', type: 'number', required: true },
          { name: 'revealed', type: 'boolean', required: true },
          { name: 'settled', type: 'boolean', required: true },
          { name: 'settlementlockid', type: 'string' },
          { name: 'drawid', type: 'string' },
          { name: 'createdat', type: 'datetime', required: true },
          { name: 'revealedat', type: 'datetime' },
        ]
      );

      await ensureTable(
        existing,
        'support_tickets',
        'Customer support tickets created by players for help, disputes, and inquiries.',
        'owner',
        [
          { name: 'userid', type: 'string', required: true },
          { name: 'subject', type: 'string', required: true },
          { name: 'message', type: 'string', required: true },
          { name: 'status', type: 'string', required: true },
          { name: 'createdat', type: 'datetime', required: true },
          { name: 'updatedat', type: 'datetime' },
        ]
      );

      await ensureTable(
        existing,
        'support_messages',
        'Messages and replies exchanged within support tickets between users and the support team/owner.',
        'owner',
        [
          { name: 'messageid', type: 'string', required: true },
          { name: 'ticketid', type: 'string', required: true },
          { name: 'senderuserid', type: 'string', required: true },
          { name: 'senderrole', type: 'string', required: true },
          { name: 'sendername', type: 'string' },
          { name: 'body', type: 'string', required: true },
          { name: 'attachmenturl', type: 'string' },
          { name: 'attachmentname', type: 'string' },
          { name: 'isreadbyuser', type: 'boolean' },
          { name: 'isreadbyowner', type: 'boolean' },
          { name: 'createdat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'support_attachments',
        'Uploaded screenshots and image attachments for support tickets and chat messages.',
        'owner',
        [
          { name: 'attachmentid', type: 'string', required: true },
          { name: 'ticketid', type: 'string' },
          { name: 'filename', type: 'string', required: true },
          { name: 'mimetype', type: 'string', required: true },
          { name: 'dataurl', type: 'string', required: true },
          { name: 'createdat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'prize_awards',
        '1st, 2nd, and 3rd prize awards including cash payouts and 2013 Lexus RX 350 delivery/KYC workflow.',
        'owner',
        [
          { name: 'drawid', type: 'string', required: true },
          { name: 'cardid', type: 'string', required: true },
          { name: 'roundnumber', type: 'number', required: true },
          { name: 'rank', type: 'number', required: true },
          { name: 'winningnumber', type: 'number', required: true },
          { name: 'winneruserid', type: 'string', required: true },
          { name: 'winnerusername', type: 'string', required: true },
          { name: 'prizetype', type: 'string', required: true },
          { name: 'cashamountngn', type: 'number' },
          { name: 'vehiclemodel', type: 'string' },
          { name: 'vehiclecondition', type: 'string' },
          { name: 'vehiclemileage', type: 'string' },
          { name: 'vehiclevin', type: 'string' },
          { name: 'vehiclevaluengn', type: 'number' },
          { name: 'payouttxid', type: 'string' },
          { name: 'claimstatus', type: 'string', required: true },
          { name: 'createdat', type: 'datetime', required: true },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'player_profiles',
        'Player sub-accounts / profiles owned by a single authenticated email identity.',
        'owner',
        [
          { name: 'profileid', type: 'string', required: true },
          { name: 'userid', type: 'string', required: true },
          { name: 'displayname', type: 'string', required: true },
          { name: 'avataremoji', type: 'string' },
          { name: 'isprimary', type: 'boolean', required: true },
          { name: 'isactive', type: 'boolean', required: true },
          { name: 'countrycode', type: 'string' },
          { name: 'currencycode', type: 'string' },
          { name: 'createdat', type: 'datetime', required: true },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'google_identities',
        'Verified Google OAuth identities mapped to canonical Nyvora/FD53 accounts.',
        'owner',
        [
          { name: 'googlesub', type: 'string', required: true },
          { name: 'email', type: 'string', required: true },
          { name: 'userid', type: 'string', required: true },
          { name: 'displayname', type: 'string' },
          { name: 'pictureurl', type: 'string' },
          { name: 'createdat', type: 'datetime', required: true },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'user_sessions',
        'FD53-backed refresh tokens and session metadata for silent session restore.',
        'owner',
        [
          { name: 'sessionid', type: 'string', required: true },
          { name: 'userid', type: 'string', required: true },
          { name: 'refreshtokenhash', type: 'string', required: true },
          { name: 'email', type: 'string', required: true },
          { name: 'provider', type: 'string', required: true },
          { name: 'activeprofileid', type: 'string' },
          { name: 'revoked', type: 'boolean', required: true },
          { name: 'expiresat', type: 'datetime', required: true },
          { name: 'createdat', type: 'datetime', required: true },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'user_bans',
        'Server-enforced user suspension & ban status records.',
        'owner',
        [
          { name: 'userid', type: 'string', required: true },
          { name: 'email', type: 'string' },
          { name: 'banned', type: 'boolean', required: true },
          { name: 'reason', type: 'string' },
          { name: 'bannedby', type: 'string' },
          { name: 'bannedat', type: 'datetime' },
          { name: 'unbannedat', type: 'datetime' },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'user_roles',
        'Authoritative server-side role assignments (owner | player) stored exclusively on FD53.',
        'owner',
        [
          { name: 'userid', type: 'string', required: true },
          { name: 'email', type: 'string' },
          { name: 'role', type: 'string', required: true },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'owner_messages',
        'Direct administrative messages sent from the Owner Control Center to players.',
        'owner',
        [
          { name: 'messageid', type: 'string', required: true },
          { name: 'userid', type: 'string', required: true },
          { name: 'recipientemail', type: 'string' },
          { name: 'senderuserid', type: 'string', required: true },
          { name: 'subject', type: 'string', required: true },
          { name: 'body', type: 'string', required: true },
          { name: 'category', type: 'string' },
          { name: 'isread', type: 'boolean', required: true },
          { name: 'createdat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'work_modules',
        'Dynamic Owner work modules registry (Help Centre, Attendance, Tasks, Support, Announcements, Moderation, and custom modules).',
        'owner',
        [
          { name: 'modulekey', type: 'string', required: true },
          { name: 'title', type: 'string', required: true },
          { name: 'description', type: 'string' },
          { name: 'category', type: 'string', required: true },
          { name: 'icon', type: 'string' },
          { name: 'enabled', type: 'boolean', required: true },
          { name: 'fieldsjson', type: 'json' },
          { name: 'createdby', type: 'string' },
          { name: 'createdat', type: 'datetime', required: true },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'work_module_records',
        'Operational records inside Owner work modules (Help articles, Attendance logs, Tasks, Announcements, Moderation notes, custom records).',
        'owner',
        [
          { name: 'recordid', type: 'string', required: true },
          { name: 'modulekey', type: 'string', required: true },
          { name: 'userid', type: 'string' },
          { name: 'assignedto', type: 'string' },
          { name: 'title', type: 'string', required: true },
          { name: 'status', type: 'string', required: true },
          { name: 'priority', type: 'string' },
          { name: 'payloadjson', type: 'json' },
          { name: 'createdby', type: 'string', required: true },
          { name: 'createdat', type: 'datetime', required: true },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'game_types',
        'Extensible registry of Nyvora game formats configurable from the Owner Control Center.',
        'owner',
        [
          { name: 'typekey', type: 'string', required: true },
          { name: 'name', type: 'string', required: true },
          { name: 'description', type: 'string' },
          { name: 'minslots', type: 'number', required: true },
          { name: 'maxslots', type: 'number', required: true },
          { name: 'supportsmultiwinner', type: 'boolean', required: true },
          { name: 'supportsvehicleprize', type: 'boolean', required: true },
          { name: 'configschemajson', type: 'json' },
          { name: 'enabled', type: 'boolean', required: true },
          { name: 'createdat', type: 'datetime', required: true },
        ]
      );

      await ensureTable(
        existing,
        'game_configs',
        'Zero-code Future Game Builder configurations (prizeType, car/non-cash prizeSpec, drawRules, reservationTimeoutSec, autoRenew, visibility, allowedCountries).',
        'owner',
        [
          { name: 'cardid', type: 'string', required: true },
          { name: 'configjson', type: 'json', required: true },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );

      const prizeImgRes = await ensureTable(
        existing,
        'prize_images',
        'Server-persisted prize images (manual uploads, AI-generated assets, and styled fallbacks).',
        'owner',
        [
          { name: 'imageid', type: 'string', required: true },
          { name: 'cardid', type: 'string' },
          { name: 'prizetype', type: 'string', required: true },
          { name: 'mimetype', type: 'string', required: true },
          { name: 'dataurl', type: 'string' },
          { name: 'prompt', type: 'string' },
          { name: 'source', type: 'string', required: true },
          { name: 'fallbackplaceholder', type: 'boolean' },
          { name: 'createdby', type: 'string' },
          { name: 'createdat', type: 'datetime', required: true },
        ]
      );
      if (prizeImgRes.transient) hadTransientFailure = true;

      const adsRes = await ensureTable(
        existing,
        'ads',
        'Platform and third-party ads (Google, Facebook, custom) for card chatrooms.',
        'owner',
        [
          { name: 'adkey', type: 'string', required: true },
          { name: 'title', type: 'string', required: true },
          { name: 'mediatype', type: 'string', required: true },
          { name: 'mediaurl', type: 'string', required: true },
          { name: 'destinationurl', type: 'string', required: true },
          { name: 'networktype', type: 'string', required: true },
          { name: 'startdate', type: 'datetime', required: true },
          { name: 'enddate', type: 'datetime', required: true },
          { name: 'status', type: 'string', required: true },
          { name: 'impressions', type: 'number', required: true },
          { name: 'clicks', type: 'number', required: true },
          { name: 'revenuengn', type: 'number', required: true },
          { name: 'createdby', type: 'string' },
          { name: 'createdat', type: 'datetime', required: true },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );
      if (adsRes.transient) hadTransientFailure = true;

      const adSubRes = await ensureTable(
        existing,
        'ad_submissions',
        'User/advertiser ad submissions awaiting owner moderation.',
        'owner',
        [
          { name: 'userid', type: 'string', required: true },
          { name: 'username', type: 'string', required: true },
          { name: 'title', type: 'string', required: true },
          { name: 'mediatype', type: 'string', required: true },
          { name: 'mediaurl', type: 'string', required: true },
          { name: 'destinationurl', type: 'string', required: true },
          { name: 'status', type: 'string', required: true },
          { name: 'rejectionreason', type: 'string' },
          { name: 'impressions', type: 'number', required: true },
          { name: 'clicks', type: 'number', required: true },
          { name: 'createdat', type: 'datetime', required: true },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );
      if (adSubRes.transient) hadTransientFailure = true;

      const wdRes = await ensureTable(
        existing,
        'owner_withdrawals',
        'Owner and platform earnings withdrawal history & status.',
        'owner',
        [
          { name: 'withdrawalid', type: 'string', required: true },
          { name: 'idempotencykey', type: 'string' },
          { name: 'payoutrail', type: 'string' },
          { name: 'userid', type: 'string', required: true },
          { name: 'amountngn', type: 'number', required: true },
          { name: 'status', type: 'string', required: true },
          { name: 'bankcode', type: 'string', required: true },
          { name: 'accountnumber', type: 'string', required: true },
          { name: 'accountname', type: 'string', required: true },
          { name: 'reference', type: 'string', required: true },
          { name: 'failurereason', type: 'string' },
          { name: 'createdat', type: 'datetime', required: true },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );
      if (wdRes.transient) hadTransientFailure = true;

      const splitsRes = await ensureTable(
        existing,
        'card_revenue_splits',
        'Configurable per-card revenue split and platform commission percentage.',
        'owner',
        [
          { name: 'cardid', type: 'string', required: true },
          { name: 'platformcommissionbps', type: 'number', required: true },
          { name: 'ownerbps', type: 'number', required: true },
          { name: 'adrevenuebps', type: 'number', required: true },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );
      if (splitsRes.transient) hadTransientFailure = true;

      const supportMsgRes = await ensureTable(
        existing,
        'support_messages',
        'Threaded Help Center support conversation messages with optional screenshot attachments.',
        'owner',
        [
          { name: 'messageid', type: 'string', required: true },
          { name: 'ticketid', type: 'string', required: true },
          { name: 'senderuserid', type: 'string', required: true },
          { name: 'senderrole', type: 'string', required: true },
          { name: 'sendername', type: 'string' },
          { name: 'body', type: 'string', required: true },
          { name: 'attachmenturl', type: 'string' },
          { name: 'attachmentname', type: 'string' },
          { name: 'isreadbyuser', type: 'boolean', required: true },
          { name: 'isreadbyowner', type: 'boolean', required: true },
          { name: 'createdat', type: 'datetime', required: true },
        ]
      );
      if (supportMsgRes.transient) hadTransientFailure = true;

      const supportAttRes = await ensureTable(
        existing,
        'support_attachments',
        'Help Center screenshot image attachments persisted for tickets and replies.',
        'owner',
        [
          { name: 'attachmentid', type: 'string', required: true },
          { name: 'ticketid', type: 'string' },
          { name: 'userid', type: 'string', required: true },
          { name: 'filename', type: 'string' },
          { name: 'mimetype', type: 'string', required: true },
          { name: 'sizebytes', type: 'number', required: true },
          { name: 'dataurl', type: 'string' },
          { name: 'createdat', type: 'datetime', required: true },
        ]
      );
      if (supportAttRes.transient) hadTransientFailure = true;

      const announcementsRes = await ensureTable(
        existing,
        'announcements',
        'Owner Dashboard platform announcements with audience targeting, scheduling, publish/archive controls.',
        'owner',
        [
          { name: 'announcementid', type: 'string', required: true },
          { name: 'title', type: 'string', required: true },
          { name: 'body', type: 'string', required: true },
          { name: 'audience', type: 'string', required: true },
          { name: 'targetcountry', type: 'string' },
          { name: 'targetuseridsjson', type: 'json' },
          { name: 'priority', type: 'string', required: true },
          { name: 'status', type: 'string', required: true },
          { name: 'sendpush', type: 'boolean' },
          { name: 'pushdispatched', type: 'boolean' },
          { name: 'scheduledat', type: 'datetime' },
          { name: 'publishedat', type: 'datetime' },
          { name: 'createdby', type: 'string', required: true },
          { name: 'createdat', type: 'datetime', required: true },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );
      if (announcementsRes.transient) hadTransientFailure = true;

      const adMediaRes = await ensureTable(
        existing,
        'ad_media',
        'Uploaded ad banner/image/video creatives for card chatrooms.',
        'owner',
        [
          { name: 'mediaid', type: 'string', required: true },
          { name: 'userid', type: 'string', required: true },
          { name: 'filename', type: 'string' },
          { name: 'mimetype', type: 'string', required: true },
          { name: 'sizebytes', type: 'number', required: true },
          { name: 'dataurl', type: 'string' },
          { name: 'createdat', type: 'datetime', required: true },
        ]
      );
      if (adMediaRes.transient) hadTransientFailure = true;

      const annReadsRes = await ensureTable(
        existing,
        'announcement_reads',
        'Per-user read receipt tracking for platform announcements.',
        'owner',
        [
          { name: 'announcementid', type: 'string', required: true },
          { name: 'userid', type: 'string', required: true },
          { name: 'readat', type: 'datetime', required: true },
        ]
      );
      if (annReadsRes.transient) hadTransientFailure = true;

      const staffRes = await ensureTable(
        existing,
        'staff_members',
        'Role-based staff/worker credentials, permission scopes, and status managed by platform owner.',
        'owner',
        [
          { name: 'staffid', type: 'string', required: true },
          { name: 'userid', type: 'string' },
          { name: 'email', type: 'string', required: true },
          { name: 'username', type: 'string', required: true },
          { name: 'role', type: 'string', required: true },
          { name: 'permissionsjson', type: 'json' },
          { name: 'status', type: 'string', required: true },
          { name: 'passwordhash', type: 'string', required: true },
          { name: 'invitedby', type: 'string' },
          { name: 'createdat', type: 'datetime', required: true },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );
      if (staffRes.transient) hadTransientFailure = true;

      const staffInvitationsRes = await ensureTable(
        existing,
        'staff_invitations',
        'Private one-time staff invitation links, payroll terms, and acceptance audit trail on FD53.',
        'owner',
        [
          { name: 'invitationid', type: 'string', required: true },
          { name: 'email', type: 'string', required: true },
          { name: 'name', type: 'string', required: true },
          { name: 'role', type: 'string', required: true },
          { name: 'permissionsjson', type: 'json' },
          { name: 'teamconditions', type: 'string' },
          { name: 'jobdescription', type: 'string' },
          { name: 'workdutiesjson', type: 'json' },
          { name: 'workschedule', type: 'string' },
          { name: 'salaryngn', type: 'number' },
          { name: 'salarycurrency', type: 'string' },
          { name: 'paydayrule', type: 'string' },
          { name: 'firstmonthrule', type: 'string' },
          { name: 'initialstatus', type: 'string' },
          { name: 'requiretermsapproval', type: 'boolean' },
          { name: 'credentialmode', type: 'string' },
          { name: 'hastemppassword', type: 'boolean' },
          { name: 'tokenhash', type: 'string', required: true },
          { name: 'temppasswordhash', type: 'string' },
          { name: 'linkedstaffid', type: 'string' },
          { name: 'linkeduserid', type: 'string' },
          { name: 'status', type: 'string', required: true },
          { name: 'acceptedat', type: 'datetime' },
          { name: 'acceptedchecksjson', type: 'json' },
          { name: 'accepteddevicehint', type: 'string' },
          { name: 'activatedat', type: 'datetime' },
          { name: 'roleassignedat', type: 'datetime' },
          { name: 'expiresat', type: 'datetime', required: true },
          { name: 'invitedby', type: 'string' },
          { name: 'createdat', type: 'datetime', required: true },
          { name: 'updatedat', type: 'datetime', required: true },
        ]
      );
      if (staffInvitationsRes.transient) hadTransientFailure = true;

      await seedDefaultOwnerModulesAndGameTypes();

      if (!hadTransientFailure) {
        globalSchemaDone = true;
      }
    } catch (err) {
      console.warn('[FD53 Global Schema Ensure Warning]', err);
    } finally {
      globalSchemaPromise = null;
    }
  })();

  return globalSchemaPromise;
}

async function seedDefaultOwnerModulesAndGameTypes(): Promise<void> {
  try {
    const [modRes, gtRes] = await Promise.all([
      fd53ListRows('work_modules', undefined, 50),
      fd53ListRows('game_types', undefined, 50),
    ]);
    const now = new Date().toISOString();

    if (modRes.ok) {
      const existingKeys = new Set(modRes.items.map((m) => String(m.modulekey || '')));
      const defaultModules = [
        {
          modulekey: 'help_centre',
          title: 'Help Centre',
          description: 'Manage player help articles, payout FAQs, and Afriex settlement guides.',
          category: 'support',
          icon: 'book',
          fieldsjson: ['summary', 'audience', 'articleUrl'],
        },
        {
          modulekey: 'attendance',
          title: 'Attendance',
          description: 'Track operator shifts, check-ins, and compliance review coverage.',
          category: 'operations',
          icon: 'clock',
          fieldsjson: ['staffName', 'shift', 'checkInNote'],
        },
        {
          modulekey: 'tasks',
          title: 'Tasks',
          description: 'Assign & track operational tasks, KYC checks, and Lexus dispatch steps.',
          category: 'operations',
          icon: 'check-square',
          fieldsjson: ['dueDate', 'notes', 'relatedUserId'],
        },
        {
          modulekey: 'support_tickets',
          title: 'Support Tickets',
          description: 'Review and resolve player support requests and escalations.',
          category: 'support',
          icon: 'life-buoy',
          fieldsjson: ['ticketId', 'reply'],
        },
        {
          modulekey: 'announcements',
          title: 'Announcements',
          description: 'Publish platform-wide notices and jackpot schedule updates.',
          category: 'comms',
          icon: 'megaphone',
          fieldsjson: ['audience', 'message'],
        },
        {
          modulekey: 'moderation_tools',
          title: 'Moderation Tools',
          description: 'Document fraud investigations, account holds, and chat moderation actions.',
          category: 'trust_safety',
          icon: 'shield',
          fieldsjson: ['targetUserId', 'actionTaken', 'evidence'],
        },
      ];
      for (const m of defaultModules) {
        if (!existingKeys.has(m.modulekey)) {
          await fd53InsertRow('work_modules', {
            ...m,
            enabled: true,
            createdby: 'system',
            createdat: now,
            updatedat: now,
          }).catch(() => {});
        }
      }
    }

    if (gtRes.ok) {
      const existingTypes = new Set(gtRes.items.map((g) => String(g.typekey || '')));
      const existingCustom = gtRes.items.find((g) => String(g.typekey) === 'custom_raffle');
      if (existingCustom?.id && Number(existingCustom.maxslots || 0) < 600000) {
        await fd53PatchRow('game_types', String(existingCustom.id), {
          maxslots: 600000,
          supportsvehicleprize: true,
        }).catch(() => {});
      }
      const defaultGameTypes = [
        {
          typekey: 'standard_100',
          name: 'Standard 1–100 Symbol Card',
          description: 'Classic 100-slot card with unique number symbols and automatic draw at full fill.',
          minslots: 10,
          maxslots: 1000,
          supportsmultiwinner: true,
          supportsvehicleprize: false,
        },
        {
          typekey: 'mega_jackpot_600k',
          name: 'Mega Jackpot 600K',
          description: '600,000-number paginated mega round with 3 winners and 2013 Lexus RX 350 3rd prize.',
          minslots: 600000,
          maxslots: 600000,
          supportsmultiwinner: true,
          supportsvehicleprize: true,
        },
        {
          typekey: 'custom_raffle',
          name: 'Configurable N-Slot Raffle',
          description: 'Flexible 10–600,000 slot card with custom cash or non-cash prizes and visibility controls.',
          minslots: 10,
          maxslots: 600000,
          supportsmultiwinner: true,
          supportsvehicleprize: true,
        },
        {
          typekey: 'car_prize_raffle',
          name: 'Vehicle & Luxury Car Draw',
          description: 'Configurable car prize raffle with brand/model/year/trim inspection & KYC delivery workflow.',
          minslots: 10,
          maxslots: 600000,
          supportsmultiwinner: true,
          supportsvehicleprize: true,
        },
        {
          typekey: 'gadget_drop',
          name: 'Phone & Gadget Drop',
          description: 'Flagship phone, console, or custom physical asset draw with verified appraisal & KYC delivery.',
          minslots: 10,
          maxslots: 100000,
          supportsmultiwinner: true,
          supportsvehicleprize: true,
        },
      ];
      for (const gt of defaultGameTypes) {
        if (!existingTypes.has(gt.typekey)) {
          await fd53InsertRow('game_types', {
            ...gt,
            configschemajson: {},
            enabled: true,
            createdat: now,
          }).catch(() => {});
        }
      }
    }
  } catch (err) {
    console.warn('[Seed Default Modules/GameTypes Warning]', err);
  }
}

const PLATFORM_META_KEY = '__PLATFORM_META__';

interface StoredPlatformMeta {
  reservationTimeoutSec?: number;
  maxReservationsPerUser?: number;
  defaultKycThresholdNgn?: number;
  megaFirstPrizeNgn?: number;
  megaSecondPrizeNgn?: number;
}

function buildInMemoryDefaultPlatformConfig(now = new Date().toISOString()): PlatformConfigData {
  return {
    id: 'global_v2',
    configKey: 'global_v2',
    baseCurrency: 'NGN',
    commissionBps: 1000,
    reservationTimeoutSec: DEFAULT_RESERVATION_TIMEOUT_SEC,
    maxReservationsPerUser: DEFAULT_MAX_RESERVATIONS_PER_USER,
    defaultKycThresholdNgn: DEFAULT_KYC_THRESHOLD_NGN,
    megaFirstPrizeNgn: MEGA_JACKPOT_SPEC.firstPrizeNgn,
    megaSecondPrizeNgn: MEGA_JACKPOT_SPEC.secondPrizeNgn,
    lexusVariant: '2013 Lexus RX 350',
    lexusCondition: 'Foreign-used (Tokunbo), professionally inspected before delivery',
    lexusMileage: 'Est. 68,000 – 85,000 mi (verified pre-delivery)',
    lexusInspection:
      'Multi-point mechanical, OBD diagnostic, chassis & title inspection prior to dispatch',
    lexusVin: 'Assigned upon unit allocation (pre-delivery verification)',
    lexusMarketValueNgn: 28500000,
    countryRules: getDefaultCountryRules(DEFAULT_KYC_THRESHOLD_NGN),
    migrationCompleted: false,
    migratedAt: null,
    updatedAt: now,
  };
}

export async function getOrInitPlatformConfig(): Promise<PlatformConfigData> {
  const nowMs = Date.now();
  if (platformConfigCache && platformConfigCache.expiresAtMs > nowMs) {
    return platformConfigCache.data;
  }
  if (platformConfigInFlight) {
    return platformConfigInFlight;
  }

  platformConfigInFlight = (async (): Promise<PlatformConfigData> => {
    await ensureGlobalSchemaOnFd53().catch(() => {});
    const res = await fd53ListRows('platform_config', undefined, 20);
    if (!res.ok) {
      if (platformConfigCache?.data) {
        return platformConfigCache.data;
      }
      return buildInMemoryDefaultPlatformConfig();
    }

    const matchingRows = res.items.filter((r) => String(r.configkey) === 'global_v2');
    const row = matchingRows.sort((a, b) =>
      String(b.updatedat || '').localeCompare(String(a.updatedat || ''))
    )[0];

    if (row) {
      const rawRules = ((row.countryrules as Record<string, unknown> | undefined) || {});
      const meta = (rawRules[PLATFORM_META_KEY] as StoredPlatformMeta | undefined) || {};
      const defaultKycThresholdNgn =
        typeof meta.defaultKycThresholdNgn === 'number' && meta.defaultKycThresholdNgn > 0
          ? meta.defaultKycThresholdNgn
          : DEFAULT_KYC_THRESHOLD_NGN;
      const megaFirstPrizeNgn =
        typeof meta.megaFirstPrizeNgn === 'number' &&
        Number.isFinite(meta.megaFirstPrizeNgn) &&
        meta.megaFirstPrizeNgn >= 1000
          ? Math.round(meta.megaFirstPrizeNgn)
          : MEGA_JACKPOT_SPEC.firstPrizeNgn;
      const megaSecondPrizeNgn =
        typeof meta.megaSecondPrizeNgn === 'number' &&
        Number.isFinite(meta.megaSecondPrizeNgn) &&
        meta.megaSecondPrizeNgn >= 1000
          ? Math.round(meta.megaSecondPrizeNgn)
          : MEGA_JACKPOT_SPEC.secondPrizeNgn;
      const defaultRules = getDefaultCountryRules(defaultKycThresholdNgn);

      const cleanedStoredRules: Record<string, CountryComplianceRule> = {};
      for (const [k, v] of Object.entries(rawRules)) {
        if (k === PLATFORM_META_KEY) continue;
        if (v && typeof v === 'object' && isValidIsoCountryCode(k)) {
          cleanedStoredRules[k.toUpperCase()] = normalizeCountryComplianceRule({
            ...(v as Partial<CountryComplianceRule>),
            countryCode: k.toUpperCase(),
          });
        }
      }

      const mergedRules: Record<string, CountryComplianceRule> = {
        ...defaultRules,
        ...cleanedStoredRules,
      };

      const cfg: PlatformConfigData = {
        id: row.id,
        configKey: 'global_v2',
        baseCurrency: (String(row.basecurrency || 'NGN').toUpperCase() === 'USD' ? 'USD' : 'NGN'),
        commissionBps: Number(row.commissionbps ?? 1000),
        reservationTimeoutSec: Math.min(
          3600,
          Math.max(60, Number(meta.reservationTimeoutSec ?? DEFAULT_RESERVATION_TIMEOUT_SEC))
        ),
        maxReservationsPerUser: Math.min(
          100,
          Math.max(1, Number(meta.maxReservationsPerUser ?? DEFAULT_MAX_RESERVATIONS_PER_USER))
        ),
        defaultKycThresholdNgn,
        megaFirstPrizeNgn,
        megaSecondPrizeNgn,
        lexusVariant: String(row.lexusvariant || '2013 Lexus RX 350'),
        lexusCondition: String(
          row.lexuscondition || 'Foreign-used (Tokunbo), professionally inspected before delivery'
        ),
        lexusMileage: String(row.lexusmileage || 'Est. 68,000 – 85,000 mi (verified pre-delivery)'),
        lexusInspection: String(
          row.lexusinspection ||
            'Multi-point mechanical, OBD diagnostic, chassis & title inspection prior to dispatch'
        ),
        lexusVin: String(row.lexusvin || 'Assigned upon unit allocation (pre-delivery verification)'),
        lexusMarketValueNgn: Number(row.lexusmarketvaluengn ?? 28500000),
        countryRules: mergedRules,
        migrationCompleted: Boolean(row.migrationcompleted),
        migratedAt: row.migratedat ? String(row.migratedat) : null,
        updatedAt: String(row.updatedat || new Date().toISOString()),
      };
      platformConfigCache = { expiresAtMs: Date.now() + 10_000, data: cfg };
      return cfg;
    }

    const defaultRules = getDefaultCountryRules(DEFAULT_KYC_THRESHOLD_NGN);
    const now = new Date().toISOString();
    const inserted = await fd53InsertRow('platform_config', {
      configkey: 'global_v2',
      basecurrency: 'NGN',
      commissionbps: 1000,
      lexusvariant: '2013 Lexus RX 350',
      lexuscondition: 'Foreign-used (Tokunbo), professionally inspected before delivery',
      lexusmileage: 'Est. 68,000 – 85,000 mi (verified pre-delivery)',
      lexusinspection:
        'Multi-point mechanical, OBD diagnostic, chassis & title inspection prior to dispatch',
      lexusvin: 'Assigned upon unit allocation (pre-delivery verification)',
      lexusmarketvaluengn: 28500000,
      countryrules: {
        ...defaultRules,
        [PLATFORM_META_KEY]: {
          reservationTimeoutSec: DEFAULT_RESERVATION_TIMEOUT_SEC,
          maxReservationsPerUser: DEFAULT_MAX_RESERVATIONS_PER_USER,
          defaultKycThresholdNgn: DEFAULT_KYC_THRESHOLD_NGN,
          megaFirstPrizeNgn: MEGA_JACKPOT_SPEC.firstPrizeNgn,
          megaSecondPrizeNgn: MEGA_JACKPOT_SPEC.secondPrizeNgn,
        },
      },
      migrationcompleted: false,
      updatedat: now,
    });

    const created = unwrapFd53Row((inserted.data?.data as Fd53RawRow) || {});
    const cfg: PlatformConfigData = {
      ...buildInMemoryDefaultPlatformConfig(now),
      id: created.id || 'global_v2',
    };
    if (inserted.ok) {
      platformConfigCache = { expiresAtMs: Date.now() + 10_000, data: cfg };
    }
    return cfg;
  })();

  try {
    return await platformConfigInFlight;
  } finally {
    platformConfigInFlight = null;
  }
}

export async function updatePlatformConfig(patch: {
  commissionBps?: number;
  reservationTimeoutSec?: number;
  maxReservationsPerUser?: number;
  defaultKycThresholdNgn?: number;
  megaFirstPrizeNgn?: number;
  megaSecondPrizeNgn?: number;
  lexusMarketValueNgn?: number;
  lexusCondition?: string;
  lexusMileage?: string;
  lexusInspection?: string;
  lexusVin?: string;
  countryRules?: Record<string, Partial<CountryComplianceRule>>;
}): Promise<PlatformConfigData> {
  const current = await getOrInitPlatformConfig();
  const nextDefaultKyc =
    typeof patch.defaultKycThresholdNgn === 'number' &&
    Number.isFinite(patch.defaultKycThresholdNgn) &&
    patch.defaultKycThresholdNgn >= 1000
      ? Math.round(patch.defaultKycThresholdNgn)
      : current.defaultKycThresholdNgn;

  const nextMegaFirstPrizeNgn =
    typeof patch.megaFirstPrizeNgn === 'number' &&
    Number.isFinite(patch.megaFirstPrizeNgn) &&
    patch.megaFirstPrizeNgn >= 1000
      ? Math.round(patch.megaFirstPrizeNgn)
      : current.megaFirstPrizeNgn;

  const nextMegaSecondPrizeNgn =
    typeof patch.megaSecondPrizeNgn === 'number' &&
    Number.isFinite(patch.megaSecondPrizeNgn) &&
    patch.megaSecondPrizeNgn >= 1000
      ? Math.round(patch.megaSecondPrizeNgn)
      : current.megaSecondPrizeNgn;

  const nextRules: Record<string, CountryComplianceRule> = { ...current.countryRules };
  if (patch.countryRules) {
    for (const [code, rulePatch] of Object.entries(patch.countryRules)) {
      const upper = code.trim().toUpperCase();
      if (!isValidIsoCountryCode(upper)) continue;
      const base = nextRules[upper] || buildDefaultRuleForCountry(upper, nextDefaultKyc);
      const normalizedStatus = rulePatch.complianceStatus
        ? normalizeComplianceStatus(rulePatch.complianceStatus, rulePatch.realMoneyEnabled)
        : typeof rulePatch.realMoneyEnabled === 'boolean'
          ? rulePatch.realMoneyEnabled
            ? 'real_money_enabled'
            : base.complianceStatus === 'blocked'
              ? 'blocked'
              : 'watch_only'
          : normalizeComplianceStatus(base.complianceStatus, base.realMoneyEnabled);
      const nextEnabled = normalizedStatus === 'real_money_enabled';
      nextRules[upper] = {
        ...base,
        ...rulePatch,
        countryCode: upper,
        realMoneyEnabled: nextEnabled,
        complianceStatus: normalizedStatus,
        updatedAt: new Date().toISOString(),
      };
    }
  }

  const nextTimeoutSec =
    typeof patch.reservationTimeoutSec === 'number' &&
    Number.isFinite(patch.reservationTimeoutSec)
      ? Math.min(3600, Math.max(60, Math.round(patch.reservationTimeoutSec)))
      : current.reservationTimeoutSec;

  const nextMaxRes =
    typeof patch.maxReservationsPerUser === 'number' &&
    Number.isFinite(patch.maxReservationsPerUser)
      ? Math.min(100, Math.max(1, Math.round(patch.maxReservationsPerUser)))
      : current.maxReservationsPerUser;

  const now = new Date().toISOString();
  const body: Record<string, unknown> = {
    commissionbps:
      typeof patch.commissionBps === 'number' &&
      Number.isFinite(patch.commissionBps) &&
      patch.commissionBps >= 0 &&
      patch.commissionBps <= 5000
        ? Math.round(patch.commissionBps)
        : current.commissionBps,
    lexusmarketvaluengn:
      typeof patch.lexusMarketValueNgn === 'number' &&
      Number.isFinite(patch.lexusMarketValueNgn) &&
      patch.lexusMarketValueNgn > 0
        ? Math.round(patch.lexusMarketValueNgn)
        : current.lexusMarketValueNgn,
    lexuscondition: patch.lexusCondition ?? current.lexusCondition,
    lexusmileage: patch.lexusMileage ?? current.lexusMileage,
    lexusinspection: patch.lexusInspection ?? current.lexusInspection,
    lexusvin: patch.lexusVin ?? current.lexusVin,
    countryrules: {
      ...nextRules,
      [PLATFORM_META_KEY]: {
        reservationTimeoutSec: nextTimeoutSec,
        maxReservationsPerUser: nextMaxRes,
        defaultKycThresholdNgn: nextDefaultKyc,
        megaFirstPrizeNgn: nextMegaFirstPrizeNgn,
        megaSecondPrizeNgn: nextMegaSecondPrizeNgn,
      },
    },
    updatedat: now,
  };

  if (current.id && current.id !== 'global_v2') {
    await fd53PatchRow('platform_config', current.id, body);
  }
  platformConfigCache = null;
  return getOrInitPlatformConfig();
}

export function generateThreeDistinctWinningNumbers(
  maxNumber = MEGA_JACKPOT_SPEC.totalNumbers,
  excludeNumbers?: Iterable<number>
): [number, number, number] {
  const excluded = new Set<number>(excludeNumbers || []);
  const chosen = new Set<number>();
  let guard = 0;
  while (chosen.size < 3 && guard < 1000) {
    guard++;
    const candidate = crypto.randomInt(1, maxNumber + 1);
    if (!excluded.has(candidate) || guard > 500) {
      chosen.add(candidate);
    }
  }
  const arr = [...chosen];
  return [arr[0], arr[1], arr[2]];
}

export interface BackupSnapshotResult {
  backupFile: string;
  sha256: string;
  rowCounts: Record<string, number>;
  createdAt: string;
}

export async function backupFd53State(): Promise<BackupSnapshotResult> {
  const tables = [
    'users',
    'game_cards',
    'wallet_transactions',
    'draws',
    'purchases',
    'draw_events',
    'chat_messages',
    'notifications',
    'round_secrets',
    'card_watchers',
  ];

  const snapshot: Record<string, unknown[]> = {};
  const rowCounts: Record<string, number> = {};

  for (const t of tables) {
    const res = await fd53ListRows(t, undefined, 2000);
    if (!res.ok) {
      throw new Error(
        `FD53 unavailable while backing up table "${t}" (HTTP ${res.status}): ${JSON.stringify(res.raw)}`
      );
    }
    snapshot[t] = res.items;
    rowCounts[t] = snapshot[t].length;
  }

  const createdAt = new Date().toISOString();
  const payload = JSON.stringify({ createdAt, rowCounts, tables: snapshot }, null, 2);
  const sha256 = crypto.createHash('sha256').update(payload).digest('hex');

  const backupsDir = path.resolve(process.cwd(), 'backups');
  if (!fs.existsSync(backupsDir)) fs.mkdirSync(backupsDir, { recursive: true });
  const filename = `fd53_pre_ngn_migration_${Date.now()}.json`;
  const fullPath = path.join(backupsDir, filename);
  fs.writeFileSync(fullPath, payload, 'utf8');

  return {
    backupFile: `backups/${filename}`,
    sha256,
    rowCounts,
    createdAt,
  };
}

export interface MigrationReport {
  alreadyCompleted: boolean;
  backup: BackupSnapshotResult | null;
  taggedLegacyTxCount: number;
  taggedLegacyCardCount: number;
  migratedUserBalances: Array<{
    userId: string;
    legacyUsdBalance: number;
    fxRateUsdToNgn: number;
    creditedNgn: number;
  }>;
  seededStandardCards: number;
  seededMegaJackpot: boolean;
  completedAt: string;
}

export async function runOptionAMigrationIfNeeded(): Promise<MigrationReport | null> {
  const provider = (process.env.PAYMENT_BACKEND_PROVIDER || 'aistudio').trim().toLowerCase();
  if (provider === 'aistudio' && !process.env.FD53_BASE_URL) {
    return null;
  }
  const cfg = await getOrInitPlatformConfig();
  if (cfg.migrationCompleted) {
    return null;
  }
  if (migrationInFlight) return migrationInFlight;

  migrationInFlight = (async (): Promise<MigrationReport> => {
    const probe = await callFd53('/db/tables', { method: 'GET' });
    if (!probe.ok) {
      if (provider === 'aistudio') {
        return {
          alreadyCompleted: true,
          backup: null,
          taggedLegacyTxCount: 0,
          taggedLegacyCardCount: 0,
          migratedUserBalances: [],
          seededStandardCards: 0,
          seededMegaJackpot: false,
          completedAt: new Date().toISOString(),
        };
      }
      throw new Error(`FD53 backend is unavailable (HTTP ${probe.status}); deferring Option A migration.`);
    }

    const freshCfg = await getOrInitPlatformConfig();
    if (freshCfg.migrationCompleted) {
      return {
        alreadyCompleted: true,
        backup: null,
        taggedLegacyTxCount: 0,
        taggedLegacyCardCount: 0,
        migratedUserBalances: [],
        seededStandardCards: 0,
        seededMegaJackpot: false,
        completedAt: freshCfg.migratedAt || new Date().toISOString(),
      };
    }

    // Step 1: Mandatory pre-migration backup snapshot
    const backup = await backupFd53State();
    console.log(`[Migration Option A] Backup saved: ${backup.backupFile} (sha256=${backup.sha256.slice(0, 12)})`);

    // Step 2: Fetch live USD->NGN rate from backend FX provider (1 NGN -> X USD, so 1 USD = 1 / rate NGN)
    const fx = await getFxRates(true);
    const ngnToUsd = fx.rates.USD;
    if (!ngnToUsd || !Number.isFinite(ngnToUsd) || ngnToUsd <= 0) {
      throw new Error('Cannot migrate USD balances to NGN without a live USD/NGN FX rate');
    }
    const usdToNgn = Number((1 / ngnToUsd).toFixed(4));

    const [txRes, cardsRes, drawsRes, eventsRes, ledgerRes, usersRes, countersRes, megaSecretsRes] =
      await Promise.all([
        fd53ListRows('wallet_transactions', undefined, 2000),
        fd53ListRows('game_cards', undefined, 200),
        fd53ListRows('draws', undefined, 500),
        fd53ListRows('draw_events', undefined, 1000),
        fd53ListRows('ledger_entries', undefined, 2000),
        fd53ListRows('users', undefined, 500),
        fd53ListRows('mega_card_counters', undefined, 100),
        fd53ListRows('mega_secrets', undefined, 100),
      ]);

    const existingIdempotencyKeys = new Set(
      ledgerRes.items.map((l) => String(l.idempotencykey || '')).filter(Boolean)
    );
    const now = new Date().toISOString();

    // Step 3: Tag every existing wallet_transaction as legacy USD without altering the original rows
    let taggedLegacyTxCount = 0;
    const usdBalancesByUser = new Map<string, number>();

    for (const tx of txRes.items) {
      const uid = String(tx.userid || tx.userId || '');
      const amount = Number(tx.amount || 0);
      const type = String(tx.type || '').toLowerCase();
      if (uid && Number.isFinite(amount)) {
        const cur = usdBalancesByUser.get(uid) || 0;
        if (type === 'deposit' || type === 'payout' || type === 'credit') {
          usdBalancesByUser.set(uid, cur + amount);
        } else if (type === 'purchase' || type === 'withdraw' || type === 'debit') {
          usdBalancesByUser.set(uid, cur - amount);
        }
      }

      const key = `legacy_usd_${tx.id}`;
      if (!existingIdempotencyKeys.has(key)) {
        await fd53InsertRow('ledger_entries', {
          txid: tx.id,
          userid: uid || 'system',
          entrytype: 'legacy_usd_tag',
          canonicalcurrency: 'USD',
          canonicalamount: amount,
          displaycurrency: 'USD',
          displayamount: amount,
          fxrate: 1,
          idempotencykey: key,
          metadata: { originalType: type, status: tx.status || 'completed', originalCreatedAt: tx.createdat },
          createdat: String(tx.createdat || now),
        }).catch(() => {});
        existingIdempotencyKeys.add(key);
        taggedLegacyTxCount++;
      }
    }

    // Step 4: Tag existing USD game_cards in draw_events (so their draws/chatrooms remain intact & tagged USD)
    let taggedLegacyCardCount = 0;
    const alreadyTaggedCardIds = new Set<string>();
    const existingNgnStandardCardPrices = new Set<number>();
    let existingMegaCardId: string | null = null;

    for (const ev of eventsRes.items) {
      const meta = (ev.eventdata as Record<string, unknown> | undefined) || {};
      if (String(ev.eventtype) === 'legacy_card_usd_tag' && meta.cardId) {
        alreadyTaggedCardIds.add(String(meta.cardId));
      }
      if (String(ev.eventtype) === 'card_created' && meta.canonicalCurrency === 'NGN') {
        if (meta.cardType === 'mega_jackpot' && meta.cardId) {
          existingMegaCardId = String(meta.cardId);
        } else if (meta.entryPriceNgn) {
          existingNgnStandardCardPrices.add(Number(meta.entryPriceNgn));
        }
      }
    }

    for (const c of cardsRes.items) {
      if (String(c.title || '').toUpperCase().includes('MEGA JACKPOT')) {
        existingMegaCardId = c.id;
        continue;
      }
      if (alreadyTaggedCardIds.has(c.id)) continue;
      // Only tag cards that weren't created as canonical NGN
      const isAlreadyNgn = eventsRes.items.some((e) => {
        const meta = (e.eventdata as Record<string, unknown> | undefined) || {};
        return String(meta.cardId) === c.id && meta.canonicalCurrency === 'NGN';
      });
      if (isAlreadyNgn) continue;

      let drawForTag = drawsRes.items.find((d) => String(d.cardid) === c.id);
      if (!drawForTag) {
        const dRes = await fd53InsertRow('draws', {
          cardid: c.id,
          status: 'open',
          startedat: now,
        });
        drawForTag = unwrapFd53Row((dRes.data?.data as Fd53RawRow) || {});
      }
      if (drawForTag?.id) {
        await fd53InsertRow('draw_events', {
          drawid: drawForTag.id,
          eventtype: 'legacy_card_usd_tag',
          eventdata: {
            cardId: c.id,
            legacyCurrency: 'USD',
            originalPriceUsd: Number(c.price || 0),
            originalPrizeUsd: Number(c.prizeamount || 0),
            backupSha256: backup.sha256,
          },
          createdat: now,
        }).catch(() => {});
        taggedLegacyCardCount++;
      }
    }

    // Step 5: Auditable FX migration of active positive USD balances into canonical NGN
    const migratedUserBalances: MigrationReport['migratedUserBalances'] = [];
    const validUserIds = new Set(usersRes.items.map((u) => u.id));

    for (const [uid, rawUsdBalance] of usdBalancesByUser.entries()) {
      const balanceUsd = Number(Math.max(0, rawUsdBalance).toFixed(2));
      if (balanceUsd <= 0) continue;
      const migKey = `fx_mig_${uid}`;
      if (existingIdempotencyKeys.has(migKey)) continue;

      const creditedNgn = Number((balanceUsd * usdToNgn).toFixed(2));
      await fd53InsertRow('ledger_entries', {
        txid: `mig_${uid}`,
        userid: uid,
        entrytype: 'fx_migration_credit',
        canonicalcurrency: 'NGN',
        canonicalamount: creditedNgn,
        displaycurrency: 'USD',
        displayamount: balanceUsd,
        fxrate: usdToNgn,
        idempotencykey: migKey,
        metadata: {
          fxProvider: fx.provider,
          fxFetchedAt: fx.fetchedAt,
          legacyBalanceUsd: balanceUsd,
          backupFile: backup.backupFile,
        },
        createdat: now,
      });
      existingIdempotencyKeys.add(migKey);

      if (validUserIds.has(uid)) {
        await fd53InsertRow('notifications', {
          userid: uid,
          title: 'Wallet Migrated to Canonical NGN',
          message: `Your active $${balanceUsd.toFixed(2)} USD balance was audited and converted to ₦${creditedNgn.toLocaleString('en-US', { minimumFractionDigits: 2 })} at 1 USD = ₦${usdToNgn.toFixed(2)} (${fx.provider}).`,
          type: 'wallet',
          isread: false,
          createdat: now,
        }).catch(() => {});
      }

      migratedUserBalances.push({
        userId: uid,
        legacyUsdBalance: balanceUsd,
        fxRateUsdToNgn: usdToNgn,
        creditedNgn,
      });
    }

    // Step 6: Seed the 4 Canonical NGN Standard 1-100 Cards
    let seededStandardCards = 0;
    for (const spec of STANDARD_NGN_CARDS) {
      if (existingNgnStandardCardPrices.has(spec.entryPriceNgn)) continue;
      const cardRes = await fd53InsertRow('game_cards', {
        title: spec.title,
        price: spec.entryPriceNgn,
        prizeamount: spec.prizePoolNgn,
        totalnumbers: 100,
        status: 'active',
        createdat: Date.now(),
      });
      if (!cardRes.ok) continue;
      const cardRow = unwrapFd53Row((cardRes.data?.data as Fd53RawRow) || {});
      const drawRes = await fd53InsertRow('draws', {
        cardid: cardRow.id,
        status: 'open',
        startedat: now,
      });
      const drawRow = unwrapFd53Row((drawRes.data?.data as Fd53RawRow) || {});
      if (drawRow.id) {
        await fd53InsertRow('draw_events', {
          drawid: drawRow.id,
          eventtype: 'card_created',
          eventdata: {
            cardId: cardRow.id,
            cardNumber: spec.cardNumber,
            emoji: spec.emoji,
            title: spec.title,
            cardType: 'standard',
            canonicalCurrency: 'NGN',
            entryPriceNgn: spec.entryPriceNgn,
            prizePoolNgn: spec.prizePoolNgn,
            totalSlots: 100,
          },
          createdat: now,
        }).catch(() => {});
      }
      const winNum = crypto.randomInt(1, 101);
      await fd53InsertRow('round_secrets', {
        cardid: cardRow.id,
        roundnumber: 1,
        winningnumber: winNum,
        winningsymbol: getSymbolForNumber(winNum),
        revealed: false,
        ...(drawRow.id ? { drawid: drawRow.id } : {}),
        createdat: now,
      }).catch(() => {});
      seededStandardCards++;
    }

    // Step 7: Seed NYVORA MEGA JACKPOT (600,000 numbers, ₦2,500 entry, 3 distinct winners)
    let seededMegaJackpot = false;
    if (!existingMegaCardId) {
      const megaCardRes = await fd53InsertRow('game_cards', {
        title: MEGA_JACKPOT_SPEC.title,
        price: MEGA_JACKPOT_SPEC.entryPriceNgn,
        prizeamount: MEGA_JACKPOT_SPEC.firstPrizeNgn + MEGA_JACKPOT_SPEC.secondPrizeNgn,
        totalnumbers: MEGA_JACKPOT_SPEC.totalNumbers,
        status: 'active',
        createdat: Date.now(),
      });
      if (megaCardRes.ok) {
        const megaRow = unwrapFd53Row((megaCardRes.data?.data as Fd53RawRow) || {});
        existingMegaCardId = megaRow.id;
        const megaDrawRes = await fd53InsertRow('draws', {
          cardid: megaRow.id,
          status: 'open',
          startedat: now,
        });
        const megaDraw = unwrapFd53Row((megaDrawRes.data?.data as Fd53RawRow) || {});
        if (megaDraw.id) {
          await fd53InsertRow('draw_events', {
            drawid: megaDraw.id,
            eventtype: 'card_created',
            eventdata: {
              cardId: megaRow.id,
              cardNumber: MEGA_JACKPOT_SPEC.cardNumber,
              emoji: MEGA_JACKPOT_SPEC.emoji,
              title: MEGA_JACKPOT_SPEC.title,
              cardType: 'mega_jackpot',
              canonicalCurrency: 'NGN',
              entryPriceNgn: MEGA_JACKPOT_SPEC.entryPriceNgn,
              totalSlots: MEGA_JACKPOT_SPEC.totalNumbers,
              firstPrizeNgn: MEGA_JACKPOT_SPEC.firstPrizeNgn,
              secondPrizeNgn: MEGA_JACKPOT_SPEC.secondPrizeNgn,
              thirdPrizeModel: freshCfg.lexusVariant,
            },
            createdat: now,
          }).catch(() => {});
        }
        seededMegaJackpot = true;
      }
    }

    if (existingMegaCardId) {
      const hasCounter = countersRes.items.some(
        (c) => String(c.cardid) === existingMegaCardId && Number(c.roundnumber) === 1
      );
      if (!hasCounter) {
        await fd53InsertRow('mega_card_counters', {
          cardid: existingMegaCardId,
          roundnumber: 1,
          totalnumbers: MEGA_JACKPOT_SPEC.totalNumbers,
          filledcount: 0,
          status: 'open',
          updatedat: now,
        }).catch(() => {});
      }

      const hasSecret = megaSecretsRes.items.some(
        (s) => String(s.cardid) === existingMegaCardId && Number(s.roundnumber) === 1
      );
      if (!hasSecret) {
        const [w1, w2, w3] = generateThreeDistinctWinningNumbers(MEGA_JACKPOT_SPEC.totalNumbers);
        await fd53InsertRow('mega_secrets', {
          cardid: existingMegaCardId,
          roundnumber: 1,
          winningnum1: w1,
          winningnum2: w2,
          winningnum3: w3,
          revealed: false,
          settled: false,
          createdat: now,
        }).catch(() => {});
      }
    }

    // Step 8: Mark migration completed on FD53 platform_config
    if (freshCfg.id && freshCfg.id !== 'global_v2') {
      await fd53PatchRow('platform_config', freshCfg.id, {
        basecurrency: 'NGN',
        migrationcompleted: true,
        migratedat: now,
        updatedat: now,
      });
    }

    const report: MigrationReport = {
      alreadyCompleted: false,
      backup,
      taggedLegacyTxCount,
      taggedLegacyCardCount,
      migratedUserBalances,
      seededStandardCards,
      seededMegaJackpot,
      completedAt: now,
    };
    console.log('[Migration Option A] Completed cleanly:', JSON.stringify({
      taggedLegacyTxCount,
      taggedLegacyCardCount,
      migratedUsers: migratedUserBalances.length,
      seededStandardCards,
      seededMegaJackpot,
    }));
    return report;
  })();

  try {
    return await migrationInFlight;
  } finally {
    migrationInFlight = null;
  }
}

export async function rollbackOptionAMigration(): Promise<{
  rolledBackLedgerCount: number;
  pausedCardsCount: number;
}> {
  const [cfg, ledgerRes, cardsRes, eventsRes] = await Promise.all([
    getOrInitPlatformConfig(),
    fd53ListRows('ledger_entries', undefined, 2000),
    fd53ListRows('game_cards', undefined, 200),
    fd53ListRows('draw_events', undefined, 1000),
  ]);

  let rolledBackLedgerCount = 0;
  for (const row of ledgerRes.items) {
    const et = String(row.entrytype || '');
    if (et === 'fx_migration_credit' || et === 'legacy_usd_tag') {
      const del = await fd53DeleteRow('ledger_entries', row.id);
      if (del.ok) rolledBackLedgerCount++;
    }
  }

  let pausedCardsCount = 0;
  for (const ev of eventsRes.items) {
    const meta = (ev.eventdata as Record<string, unknown> | undefined) || {};
    if (String(ev.eventtype) === 'card_created' && meta.canonicalCurrency === 'NGN' && meta.cardId) {
      const card = cardsRes.items.find((c) => c.id === String(meta.cardId));
      if (card) {
        const patched = await fd53PatchRow('game_cards', card.id, { status: 'paused' });
        if (patched.ok) pausedCardsCount++;
      }
    }
  }

  if (cfg.id && cfg.id !== 'global_v2') {
    await fd53PatchRow('platform_config', cfg.id, {
      basecurrency: 'USD',
      migrationcompleted: false,
      updatedat: new Date().toISOString(),
    });
  }

  return { rolledBackLedgerCount, pausedCardsCount };
}
