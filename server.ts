import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { createRequire } from 'module';
import type { Archiver, ArchiverError } from 'archiver';
import { WebSocketServer, WebSocket } from 'ws';

process.on('unhandledRejection', (err) => {
  console.error('[Nyvora UnhandledRejection]', err);
});
process.on('uncaughtException', (err) => {
  console.error('[Nyvora UncaughtException]', err);
});

import {
  callFd53,
  clearRevokedKeyHash,
  FD53_BASE_URL,
  fd53DeleteRow,
  fd53InsertRow,
  fd53ListRows,
  fd53PatchRow,
  getFd53ApiKey,
  invalidateFd53TableCache,
  isFd53SleepingError,
  maskKey,
  unwrapFd53Row,
  type Fd53RawRow,
  type Fd53Response,
  type Fd53Row,
} from './server/fd53Client.ts';
import { runFd53SystemCheck } from './server/fd53SystemCheck.ts';
import { listPaystackBanks } from './server/paystackBanks.ts';
import {
  checkPaystackPayoutCapability,
  PAYSTACK_WITHDRAWALS_UPGRADE_MESSAGE,
} from './server/paystackPayoutGuard.ts';
import {
  getMailFromHeader,
  isEmailServiceConfigured,
  sendPasswordResetEmail,
  sendStaffInvitationEmail,
} from './server/emailService.ts';
import {
  callPaystackTransferApi,
  processAfriexWebhookEvent,
  processPaystackWebhookEvent,
  resolveAfriexBaseUrl,
  verifyAfriexSignature,
  verifyPaystackSignature,
} from './server/paymentWebhooks.ts';
import {
  ALL_ISO_COUNTRIES,
  CANONICAL_BASE_CURRENCY,
  convertDisplayToNgn,
  convertFromNgn,
  detectCountryFromRequest,
  detectGeoCountryFromRequest,
  getAllSupportedCurrencies,
  getCountrySpec,
  getCurrencySpec,
  getFxHistory,
  getFxRates,
  resolveCountryRule,
  type CountryComplianceRule,
  type FxRateBundle,
  type MoneyDisplay,
} from './server/currencyAndFx.ts';
import { verifyFirebaseIdToken } from './server/firebaseAuthVerifier.ts';
import {
  DEFAULT_LANGUAGE,
  languageFromAcceptHeader,
  normalizeLanguage,
  resolveLanguage,
  supportedLanguagePayload,
} from './src/i18n/index.ts';
import {
  buildDynamicPaymentProviders,
  evaluatePaymentRailReadiness,
} from './server/paymentReadiness.ts';
import { getPaymentService, resolvePaymentBackendId } from './server/payments/paymentService.ts';

async function listFd53PaymentProviders() {
  const { providers } = await buildDynamicPaymentProviders();
  return providers;
}
import {
  backupFd53State,
  ensureGlobalSchemaOnFd53,
  getOrInitPlatformConfig,
  MEGA_JACKPOT_SPEC,
  rollbackOptionAMigration,
  runOptionAMigrationIfNeeded,
  updatePlatformConfig,
  type PlatformConfigData,
} from './server/migrations/optionAMigration.ts';
import { askNyvoraAiHelpCentre, generateDailyPostAiContent } from './server/nyvoraAiService.ts';
import {
  ensureMegaSecretForRound,
  getMegaCounterForRound,
  getMegaNumberPage,
  settleMegaRoundOnFd53,
} from './server/megaJackpotService.ts';
import {
  attachPaymentIntentToReservations,
  checkRateLimit,
  confirmAndConsumeReservations,
  expireStaleReservations,
  findPaymentIntentByIdempotencyKey,
  findPaymentIntentByIdOrRef,
  listActiveReservationsForCard,
  listAuditLogs,
  parseActiveReservationsFromRows,
  recordPaymentIntent,
  releaseUserReservations,
  reserveSlotsAtomically,
  updatePaymentIntentStatus,
  writeAuditLog,
  type ActiveReservationRecord,
} from './server/reservationService.ts';
import { CARD_TOTAL_SLOTS, getSymbolForNumber } from './src/lib/numberSymbols.ts';
import { getStaffRoleTemplate } from './src/lib/staffRoleTemplates.ts';
import {
  extractBackendErrorInfo,
  parseAuthSuccessPayload,
} from './src/lib/authContract.ts';
import {
  buildDefaultDrawRules,
  buildDefaultPrizeSpec,
  extractRawPrizeSpec,
  normalizeAllowedCountries,
  normalizeCardVisibility,
  normalizeDrawRuleMode,
  normalizePrizeImages,
  normalizePrizeType,
  normalizeShowcaseStyle,
  validateAndNormalizeNewGameConfig,
  validatePrizeSpec,
  type CardShowcaseStyle,
  type CardVisibility,
  type DrawRulesSpec,
  type FutureGameConfigInput,
  type PrizeImageSource,
  type PrizeSpec,
  type PrizeType,
} from './server/gameBuilderSchema.ts';
import {
  collectBrokenPrizeImageIds,
  createPlaceholderPngBuffer,
  extractImageIdFromUrl,
  generatePrizeImageFromDetails,
  linkPrizeImagesToCard,
  resolvePrizeImageBytes,
  uploadManualPrizeImage,
} from './server/prizeImageService.ts';
import {
  saveSupportAttachment,
  loadSupportAttachment,
  saveAdMedia,
  loadAdMedia,
} from './server/mediaAssetService.ts';
import {
  computeOwnerAccountingLedger,
  fetchAndComputeOwnerAccountingLedger,
} from './server/ownerAccountingService.ts';
import {
  processReferralCommissionForWinner,
  parseAndRecordMentions,
} from './server/referralAndSocialService.ts';
import {
  attachDisplayToCardFinancials,
  calculateCardFinancials,
  normalizePayoutMode,
  type PayoutMode,
} from './server/cardFinancials.ts';
import {
  ALL_STAFF_PERMISSIONS,
  buildStaffOnboardingProgress,
  DELEGATABLE_STAFF_PERMISSIONS,
  findMatchingStaffRow,
  hashStaffPassword,
  normalizeAssignableStaffRole,
  normalizeDelegatablePermissions,
  normalizeStaffStatus,
  OWNER_ONLY_PERMISSIONS,
  parseStaffPermissionsFromRow,
  ROLE_DEFAULT_PERMISSIONS,
  sanitizeStaffMemberRow,
  verifyStaffPassword,
  type StaffPermission,
  type StaffRole,
  type UserRole,
} from './server/staffService.ts';

const require = createRequire(import.meta.url);
const archiverMod = require('archiver') as
  | ((format: 'zip', options?: { zlib?: { level?: number } }) => Archiver)
  | { ZipArchive?: new (options?: { zlib?: { level?: number } }) => Archiver };

function createZipArchiver(options?: { zlib?: { level?: number } }): Archiver {
  if (typeof archiverMod === 'function') {
    return archiverMod('zip', options);
  }
  if (archiverMod && typeof archiverMod.ZipArchive === 'function') {
    return new archiverMod.ZipArchive(options);
  }
  throw new Error('Zip archive builder is unavailable');
}

const PORT = Number(process.env.PORT || 3000);
const FLUTTER_ROOT = path.resolve(process.cwd(), 'flutter_app');
const LEXUS_EXTERIOR_IMAGE = '/src/assets/images/lexus-rx350-exterior.jpg';
const LEXUS_INTERIOR_IMAGE = '/src/assets/images/lexus-rx350-interior.jpg';

let schemaInitialized = false;
let schemaPromise: Promise<void> | null = null;

async function ensureNyvoraTablesOnFd53(): Promise<void> {
  if (schemaInitialized) return;
  if (schemaPromise) return schemaPromise;

  schemaPromise = (async () => {
    try {
      const tablesRes = await callFd53<{ data?: { tables?: Array<{ name?: string }> } }>('/db/tables', {
        method: 'GET',
      });
      if (!tablesRes.ok) return;
      const existingNames = new Set(
        ((tablesRes.data?.data as { tables?: Array<{ name?: string }> } | undefined)?.tables || [])
          .map((t) => String(t.name || ''))
          .filter(Boolean)
      );

      if (!existingNames.has('round_secrets')) {
        await callFd53('/db/tables', {
          method: 'POST',
          body: {
            name: 'round_secrets',
            description:
              'Server-only hidden winning number (1-100) per card round on FD53. Never exposed before draw completion.',
            access: 'owner',
            fields: [
              { name: 'cardid', type: 'string', required: true },
              { name: 'roundnumber', type: 'number', required: true },
              { name: 'winningnumber', type: 'number', required: true },
              { name: 'winningsymbol', type: 'string', required: true },
              { name: 'revealed', type: 'boolean', required: true },
              { name: 'drawid', type: 'string' },
              { name: 'createdat', type: 'datetime' },
              { name: 'revealedat', type: 'datetime' },
            ],
          },
        });
      }

      if (!existingNames.has('prize_library')) {
        await callFd53('/db/tables', {
          method: 'POST',
          body: {
            name: 'prize_library',
            description: 'Reusable prize library items for game creation on FD53.',
            access: 'owner',
            fields: [
              { name: 'prizekey', type: 'string', required: true },
              { name: 'prizename', type: 'string', required: true },
              { name: 'prizecategory', type: 'string' },
              { name: 'prizetype', type: 'string', required: true },
              { name: 'description', type: 'string' },
              { name: 'estimatedvalue', type: 'number', required: true },
              { name: 'currency', type: 'string' },
              { name: 'status', type: 'string' },
              { name: 'imageurl', type: 'string' },
              { name: 'imagesource', type: 'string' },
              { name: 'carattrs', type: 'string' },
              { name: 'createdat', type: 'datetime' },
              { name: 'updatedat', type: 'datetime' },
            ],
          },
        });
      }

      if (!existingNames.has('prize_images')) {
        await callFd53('/db/tables', {
          method: 'POST',
          body: {
            name: 'prize_images',
            description: 'Server-persisted prize images (manual uploads, AI-generated assets, and styled fallbacks).',
            access: 'owner',
            fields: [
              { name: 'imageid', type: 'string', required: true },
              { name: 'cardid', type: 'string' },
              { name: 'prizetype', type: 'string', required: true },
              { name: 'mimetype', type: 'string', required: true },
              { name: 'dataurl', type: 'string' },
              { name: 'prompt', type: 'string' },
              { name: 'source', type: 'string', required: true },
              { name: 'fallbackplaceholder', type: 'boolean' },
              { name: 'createdby', type: 'string' },
              { name: 'createdat', type: 'datetime' },
            ],
          },
        });
      }

      if (!existingNames.has('user_mentions')) {
        await callFd53('/db/tables', {
          method: 'POST',
          body: {
            name: 'user_mentions',
            description: 'User mentions via @username in chatrooms and messages on FD53.',
            access: 'owner',
            fields: [
              { name: 'mentionid', type: 'string', required: true },
              { name: 'senderuserid', type: 'string', required: true },
              { name: 'senderusername', type: 'string', required: true },
              { name: 'recipientuserid', type: 'string', required: true },
              { name: 'cardid', type: 'string', required: true },
              { name: 'messageid', type: 'string', required: true },
              { name: 'body', type: 'string', required: true },
              { name: 'isread', type: 'boolean', required: true },
              { name: 'createdat', type: 'datetime' },
            ],
          },
        });
      }

      if (!existingNames.has('direct_messages')) {
        await callFd53('/db/tables', {
          method: 'POST',
          body: {
            name: 'direct_messages',
            description: 'Direct messages between users on FD53.',
            access: 'owner',
            fields: [
              { name: 'messageid', type: 'string', required: true },
              { name: 'senderuserid', type: 'string', required: true },
              { name: 'senderusername', type: 'string', required: true },
              { name: 'recipientuserid', type: 'string', required: true },
              { name: 'recipientusername', type: 'string' },
              { name: 'body', type: 'string', required: true },
              { name: 'isread', type: 'boolean', required: true },
              { name: 'createdat', type: 'datetime' },
            ],
          },
        });
      }

      if (!existingNames.has('user_referrals')) {
        await callFd53('/db/tables', {
          method: 'POST',
          body: {
            name: 'user_referrals',
            description: 'Inviter and invitee referral tracking and commission locks on FD53.',
            access: 'owner',
            fields: [
              { name: 'referralid', type: 'string', required: true },
              { name: 'inviteruserid', type: 'string', required: true },
              { name: 'inviteeuserid', type: 'string', required: true },
              { name: 'code', type: 'string', required: true },
              { name: 'commissionpaid', type: 'boolean', required: true },
              { name: 'commissionamountngn', type: 'number' },
              { name: 'createdat', type: 'datetime' },
              { name: 'updatedat', type: 'datetime' },
            ],
          },
        });
      }

      if (!existingNames.has('user_notifications')) {
        await callFd53('/db/tables', {
          method: 'POST',
          body: {
            name: 'user_notifications',
            description: 'In-app notifications and mention alerts for users on FD53.',
            access: 'owner',
            fields: [
              { name: 'notificationid', type: 'string', required: true },
              { name: 'userid', type: 'string', required: true },
              { name: 'title', type: 'string', required: true },
              { name: 'body', type: 'string', required: true },
              { name: 'type', type: 'string', required: true },
              { name: 'isread', type: 'boolean', required: true },
              { name: 'createdat', type: 'datetime' },
            ],
          },
        });
      }

      if (!existingNames.has('winner_payout_choices')) {
        await callFd53('/db/tables', {
          method: 'POST',
          body: {
            name: 'winner_payout_choices',
            description: 'Winner payout choice (money or physical item) and appointment fulfillment tracking on FD53.',
            access: 'owner',
            fields: [
              { name: 'choiceid', type: 'string', required: true },
              { name: 'userid', type: 'string', required: true },
              { name: 'drawid', type: 'string' },
              { name: 'cardid', type: 'string' },
              { name: 'prizetitle', type: 'string', required: true },
              { name: 'prizetype', type: 'string', required: true },
              { name: 'prizevaluengn', type: 'number', required: true },
              { name: 'choice', type: 'string' },
              { name: 'status', type: 'string', required: true },
              { name: 'appointmentdate', type: 'string' },
              { name: 'deliverynotes', type: 'string' },
              { name: 'adminnotes', type: 'string' },
              { name: 'winnercontactjson', type: 'string' },
              { name: 'createdat', type: 'datetime' },
              { name: 'updatedat', type: 'datetime' },
            ],
          },
        });
      }

      if (!existingNames.has('help_centre_chats')) {
        await callFd53('/db/tables', {
          method: 'POST',
          body: {
            name: 'help_centre_chats',
            description: 'Persistent Help Centre AI chat conversations on FD53.',
            access: 'owner',
            fields: [
              { name: 'chatid', type: 'string', required: true },
              { name: 'userid', type: 'string', required: true },
              { name: 'messagesjson', type: 'string', required: true },
              { name: 'createdat', type: 'datetime' },
              { name: 'updatedat', type: 'datetime' },
            ],
          },
        });
      }

      if (!existingNames.has('daily_posts')) {
        await callFd53('/db/tables', {
          method: 'POST',
          body: {
            name: 'daily_posts',
            description: 'Automated and owner-managed daily posts for Nyvora feed on FD53.',
            access: 'owner',
            fields: [
              { name: 'postid', type: 'string', required: true },
              { name: 'title', type: 'string', required: true },
              { name: 'content', type: 'string', required: true },
              { name: 'posttype', type: 'string', required: true },
              { name: 'status', type: 'string', required: true },
              { name: 'authoruserid', type: 'string' },
              { name: 'scheduleddate', type: 'string' },
              { name: 'createdat', type: 'datetime' },
              { name: 'updatedat', type: 'datetime' },
            ],
          },
        });
      }

      if (!existingNames.has('ai_activity_logs')) {
        await callFd53('/db/tables', {
          method: 'POST',
          body: {
            name: 'ai_activity_logs',
            description: 'AI activity audit logs for Nyvora AI requests on FD53.',
            access: 'owner',
            fields: [
              { name: 'logid', type: 'string', required: true },
              { name: 'action', type: 'string', required: true },
              { name: 'prompt', type: 'string' },
              { name: 'response', type: 'string' },
              { name: 'userid', type: 'string' },
              { name: 'status', type: 'string', required: true },
              { name: 'createdat', type: 'datetime' },
            ],
          },
        });
      }

      await ensureGlobalSchemaOnFd53();
      schemaInitialized = true;
    } catch (err) {
      console.warn('[FD53 Schema Ensure Warning]', err);
    } finally {
      schemaPromise = null;
    }
  })();

  return schemaPromise;
}

interface RoundSecretRecord {
  id: string;
  cardId: string;
  roundNumber: number;
  winningNumber: number;
  winningSymbol: string;
  revealed: boolean;
  drawId?: string | null;
}

const pendingSecretArms = new Map<string, Promise<RoundSecretRecord | null>>();
const pendingOpenDraws = new Map<string, Promise<string | null>>();
const emailToDbUserCache = new Map<string, { id: string; name: string; row?: any }>();
const pendingUserSync = new Map<string, Promise<string>>();
const inFlightStandardSettlements = new Set<string>();

function getConfiguredOwnerEmails(): Set<string> {
  const raw = (process.env.OWNER_EMAILS || 'ezehc510@gmail.com').trim();
  const emails = raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!emails.includes('ezehc510@gmail.com')) {
    emails.push('ezehc510@gmail.com');
  }
  return new Set(emails);
}

function isConfiguredOwnerEmail(email: string | null | undefined): boolean {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean) return false;
  return getConfiguredOwnerEmails().has(clean);
}

async function upsertOwnerRoleOnFd53(userId: string, email: string): Promise<void> {
  const emailLower = email.trim().toLowerCase();
  const rolesRes = await fd53ListRows('user_roles', undefined, 500);
  const existing = rolesRes.ok
    ? rolesRes.items.find(
        (r) =>
          String(r.userid) === userId ||
          (emailLower && String(r.email || '').trim().toLowerCase() === emailLower)
      )
    : undefined;
  const now = new Date().toISOString();
  if (existing?.id) {
    if (String(existing.role || '').toLowerCase() !== 'owner') {
      await fd53PatchRow('user_roles', existing.id, { role: 'owner', updatedat: now }).catch(() => {});
    }
    return;
  }
  await fd53InsertRow('user_roles', {
    userid: userId,
    email: emailLower,
    role: 'owner',
    updatedat: now,
  }).catch(() => {});
}

async function resolveAuthoritativeUserState(
  userId: string,
  email: string,
  knownUserRow?: Fd53Row
): Promise<{
  role: UserRole;
  permissions: StaffPermission[];
  staffStatus: 'active' | 'pending' | 'suspended' | 'disabled' | null;
  staffDisabled: boolean;
  staffRow?: Fd53Row;
  banned: boolean;
  banReason: string | null;
  dbUserRow?: Fd53Row;
}> {
  const emailLower = email.trim().toLowerCase();
  let uRow = knownUserRow;
  const [usersRes, bansRes, rolesRes, staffRes] = await Promise.all([
    uRow ? Promise.resolve(null) : fd53ListRows('users', undefined, 2000),
    fd53ListRows('user_bans', undefined, 500),
    fd53ListRows('user_roles', undefined, 500),
    fd53ListRows('staff_members', undefined, 500),
  ]);
  if (!uRow && usersRes?.ok) {
    uRow = usersRes.items.find(
      (u) =>
        String(u.id) === userId ||
        (emailLower && String(u.email || '').trim().toLowerCase() === emailLower)
    );
  }
  const roleRow = rolesRes.ok
    ? rolesRes.items.find(
        (r) =>
          String(r.userid) === userId ||
          (uRow?.id && String(r.userid) === String(uRow.id)) ||
          (emailLower && String(r.email || '').trim().toLowerCase() === emailLower)
      )
    : undefined;

  const dbRole = String(roleRow?.role || uRow?.role || '').trim().toLowerCase();
  const isOwner = dbRole === 'owner' || isConfiguredOwnerEmail(emailLower);
  if (isOwner && (uRow?.id || userId)) {
    const targetId = String(uRow?.id || userId);
    if (String(roleRow?.role || '').toLowerCase() !== 'owner') {
      await upsertOwnerRoleOnFd53(targetId, emailLower);
    }
  }

  const activeBan = bansRes.ok
    ? bansRes.items.find(
        (b) =>
          Boolean(b.banned) &&
          (String(b.userid) === userId ||
            (uRow?.id && String(b.userid) === String(uRow.id)) ||
            (emailLower && String(b.email || '').trim().toLowerCase() === emailLower))
      )
    : undefined;

  const staffRow = !isOwner && staffRes.ok
    ? findMatchingStaffRow(staffRes.items, String(uRow?.id || userId), emailLower)
    : undefined;

  let resolvedRole: UserRole = isOwner ? 'owner' : 'player';
  let permissions: StaffPermission[] = isOwner ? [...ALL_STAFF_PERMISSIONS] : [];
  let staffStatus: 'active' | 'pending' | 'suspended' | 'disabled' | null = null;
  let staffDisabled = false;

  if (!isOwner && staffRow) {
    staffStatus = normalizeStaffStatus(staffRow.status);
    if (staffStatus === 'active') {
      resolvedRole = normalizeAssignableStaffRole(staffRow.role);
      permissions = parseStaffPermissionsFromRow(staffRow);
    } else {
      resolvedRole = 'player';
      permissions = [];
      staffDisabled = true;
    }
  }

  return {
    role: resolvedRole,
    permissions,
    staffStatus,
    staffDisabled,
    staffRow,
    banned: Boolean(activeBan),
    banReason: activeBan?.reason ? String(activeBan.reason) : null,
    dbUserRow: uRow,
  };
}

async function ensureDbUserOnFd53(
  user: { id: string; username: string; email: string; phone?: string | null },
  bearerToken?: string
): Promise<string> {
  const emailKey = user.email.trim().toLowerCase();
  if (!emailKey) return user.id;

  const isOwnerEmail = isConfiguredOwnerEmail(emailKey);
  const cached = emailToDbUserCache.get(emailKey);
  if (cached) {
    if (isOwnerEmail) {
      await upsertOwnerRoleOnFd53(cached.id, emailKey);
    }
    return cached.id;
  }

  const inflight = pendingUserSync.get(emailKey);
  if (inflight) return inflight;

  const task = (async (): Promise<string> => {
    const usersRes = await fd53ListRows('users', undefined, 2000);
    if (usersRes.ok) {
      const match = usersRes.items.find(
        (u) => String(u.email || '').trim().toLowerCase() === emailKey
      );
      if (match && match.id) {
        if (isOwnerEmail) {
          await upsertOwnerRoleOnFd53(String(match.id), emailKey);
        }
        const name = String(match.name || user.username || emailKey.split('@')[0]);
        emailToDbUserCache.set(emailKey, { id: match.id, name, row: match });
        return match.id;
      }
    }

    const userPayload = {
      name: user.username || emailKey.split('@')[0],
      email: user.email.trim(),
      phone: user.phone || '',
      createat: new Date().toISOString(),
    };
    let inserted = await fd53InsertRow('users', userPayload, bearerToken);
    if (!inserted.ok && bearerToken) {
      inserted = await fd53InsertRow('users', userPayload);
    }
    if (inserted.ok) {
      const row = unwrapFd53Row((inserted.data?.data as Fd53RawRow) || {});
      if (row.id) {
        if (isOwnerEmail) {
          await upsertOwnerRoleOnFd53(String(row.id), emailKey);
        }
        const name = String(row.name || user.username || emailKey.split('@')[0]);
        emailToDbUserCache.set(emailKey, { id: row.id, name, row });
        return row.id;
      }
    }

    return user.id;
  })();

  pendingUserSync.set(emailKey, task);
  try {
    return await task;
  } finally {
    pendingUserSync.delete(emailKey);
  }
}

async function ensureOpenDrawOnFd53(
  cardId: string,
  existingDraws?: Fd53Row[],
  bearerToken?: string
): Promise<string | null> {
  if (Array.isArray(existingDraws)) {
    const existingOpen = existingDraws.find(
      (d) =>
        String(d.cardid || d.cardId) === cardId &&
        String(d.status || '').toLowerCase() !== 'completed'
    );
    if (existingOpen?.id) return String(existingOpen.id);
  }

  const inflight = pendingOpenDraws.get(cardId);
  if (inflight) return inflight;

  const task = (async (): Promise<string | null> => {
    const drawsRes = await fd53ListRows('draws', bearerToken, 200);
    if (drawsRes.ok) {
      const existingOpen = drawsRes.items.find(
        (d) =>
          String(d.cardid || d.cardId) === cardId &&
          String(d.status || '').toLowerCase() !== 'completed'
      );
      if (existingOpen?.id) return String(existingOpen.id);
    }

    const inserted = await fd53InsertRow(
      'draws',
      {
        cardid: cardId,
        status: 'open',
        startedat: new Date().toISOString(),
      },
      bearerToken
    );
    if (!inserted.ok) return null;
    const row = unwrapFd53Row((inserted.data?.data as Fd53RawRow) || {});
    return row.id || null;
  })();

  pendingOpenDraws.set(cardId, task);
  try {
    return await task;
  } finally {
    pendingOpenDraws.delete(cardId);
  }
}

async function ensureRoundSecretOnFd53(
  cardId: string,
  roundNumber: number,
  drawIdForAudit?: string | null,
  totalSlots: number = CARD_TOTAL_SLOTS
): Promise<RoundSecretRecord | null> {
  const safeMax = Math.max(10, Math.min(600000, Math.trunc(totalSlots || CARD_TOTAL_SLOTS)));
  const key = `${cardId}:${roundNumber}`;
  const existingPromise = pendingSecretArms.get(key);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<RoundSecretRecord | null> => {
    await ensureNyvoraTablesOnFd53();
    const listRes = await fd53ListRows('round_secrets', undefined, 500);
    if (!listRes.ok) return null;

    const existing = listRes.items.find(
      (r) => String(r.cardid) === cardId && Number(r.roundnumber) === roundNumber
    );
    if (existing) {
      const num = Math.min(safeMax, Math.max(1, Number(existing.winningnumber || 1)));
      return {
        id: String(existing.id),
        cardId,
        roundNumber,
        winningNumber: num,
        winningSymbol: String(existing.winningsymbol || getSymbolForNumber(num)),
        revealed: Boolean(existing.revealed),
        drawId: existing.drawid ? String(existing.drawid) : null,
      };
    }

    const winningNumber = crypto.randomInt(1, safeMax + 1);
    const winningSymbol = getSymbolForNumber(winningNumber);
    const now = new Date().toISOString();

    const insertRes = await fd53InsertRow('round_secrets', {
      cardid: cardId,
      roundnumber: roundNumber,
      winningnumber: winningNumber,
      winningsymbol: winningSymbol,
      revealed: false,
      ...(drawIdForAudit ? { drawid: drawIdForAudit } : {}),
      createdat: now,
    });
    if (!insertRes.ok) return null;

    const inserted = unwrapFd53Row((insertRes.data?.data as Fd53RawRow) || {});

    if (drawIdForAudit) {
      await fd53InsertRow('draw_events', {
        drawid: drawIdForAudit,
        eventtype: 'round_secret_armed',
        eventdata: {
          cardId,
          roundNumber,
          totalSlots: safeMax,
          winnerHidden: true,
        },
        createdat: now,
      }).catch(() => {});
    }

    return {
      id: String(inserted.id || ''),
      cardId,
      roundNumber,
      winningNumber,
      winningSymbol,
      revealed: false,
      drawId: drawIdForAudit || null,
    };
  })();

  pendingSecretArms.set(key, task);
  try {
    return await task;
  } finally {
    pendingSecretArms.delete(key);
  }
}

interface UserPreferenceRecord {
  id?: string;
  userId: string;
  /** Preferred language shared by every FD53 app. */
  language: string;
  countryCode: string;
  currencyCode: string;
  ageVerified: boolean;
  ageConfirmedAt: string | null;
  kycStatus: 'unverified' | 'pending' | 'verified';
  kycFullName: string | null;
  complianceAccepted: boolean;
  updatedAt: string;
}

/**
 * Preferred language lives in its own FD53 table so every FD53 app can read
 * and write it without touching Nyvora's country/currency preference schema.
 */
async function getUserLanguageOnFd53(userId: string): Promise<string> {
  const res = await fd53ListRows('user_languages', undefined, 5, { userid: userId });
  const row = res.ok ? res.items.find((r) => String(r.userid) === userId) : undefined;
  return row ? resolveLanguage(String(row.language || '')) : DEFAULT_LANGUAGE;
}

async function saveUserLanguageOnFd53(userId: string, language: string): Promise<void> {
  const normalized = normalizeLanguage(language);
  if (!normalized) return;
  const res = await fd53ListRows('user_languages', undefined, 5, { userid: userId });
  const row = res.ok ? res.items.find((r) => String(r.userid) === userId) : undefined;
  const payload = { userid: userId, language: normalized, updatedat: new Date().toISOString() };
  if (row?.id) {
    await fd53PatchRow('user_languages', row.id, payload);
  } else {
    await fd53InsertRow('user_languages', payload);
  }
}

async function getUserPreferenceOnFd53(
  userId: string,
  fallbackCountryCode: string
): Promise<UserPreferenceRecord> {
  // Filter on the server: the table can hold more preferences than one page,
  // and scanning a fixed page would silently miss users later in the table.
  const [res, language] = await Promise.all([
    fd53ListRows('user_preferences', undefined, 5, { userid: userId }),
    getUserLanguageOnFd53(userId),
  ]);
  const existing = res.ok ? res.items.find((r) => String(r.userid) === userId) : undefined;
  if (existing) {
    const spec = getCountrySpec(String(existing.countrycode || fallbackCountryCode));
    const curSpec = getCurrencySpec(String(existing.currencycode || spec.currencyCode));
    return {
      id: existing.id,
      userId,
      language,
      countryCode: spec.countryCode,
      currencyCode: curSpec.currencyCode,
      ageVerified: Boolean(existing.ageverified),
      ageConfirmedAt: existing.ageconfirmedat ? String(existing.ageconfirmedat) : null,
      kycStatus: (String(existing.kycstatus || 'unverified') as UserPreferenceRecord['kycStatus']),
      kycFullName: existing.kycfullname ? String(existing.kycfullname) : null,
      complianceAccepted: Boolean(existing.complianceaccepted),
      updatedAt: String(existing.updatedat || new Date().toISOString()),
    };
  }
  const spec = getCountrySpec(fallbackCountryCode);
  return {
    userId,
    language,
    countryCode: spec.countryCode,
    currencyCode: spec.currencyCode,
    ageVerified: false,
    ageConfirmedAt: null,
    kycStatus: 'unverified',
    kycFullName: null,
    complianceAccepted: false,
    updatedAt: new Date().toISOString(),
  };
}

async function upsertUserPreferenceOnFd53(
  userId: string,
  patch: Partial<Omit<UserPreferenceRecord, 'id' | 'userId'>>
): Promise<UserPreferenceRecord> {
  const current = await getUserPreferenceOnFd53(userId, patch.countryCode || 'NG');
  const nextCountry = patch.countryCode ? getCountrySpec(patch.countryCode) : getCountrySpec(current.countryCode);
  const nextCurrency = patch.currencyCode
    ? getCurrencySpec(patch.currencyCode).currencyCode
    : patch.countryCode
      ? nextCountry.currencyCode
      : current.currencyCode;
  const now = new Date().toISOString();
  const ageVerified = patch.ageVerified ?? current.ageVerified;

  const payload = {
    userid: userId,
    countrycode: nextCountry.countryCode,
    currencycode: nextCurrency,
    ageverified: ageVerified,
    ageconfirmedat:
      ageVerified && !current.ageConfirmedAt
        ? now
        : patch.ageConfirmedAt ?? current.ageConfirmedAt ?? null,
    kycstatus: patch.kycStatus ?? current.kycStatus,
    kycfullname: patch.kycFullName ?? current.kycFullName ?? '',
    complianceaccepted: patch.complianceAccepted ?? current.complianceAccepted,
    updatedat: now,
  };

  if (current.id) {
    await fd53PatchRow('user_preferences', current.id, payload);
  } else {
    await fd53InsertRow('user_preferences', payload);
  }
  if (patch.language !== undefined) {
    await saveUserLanguageOnFd53(userId, patch.language);
  }
  return getUserPreferenceOnFd53(userId, nextCountry.countryCode);
}

export interface PlayerProfileRecord {
  id?: string;
  profileId: string;
  userId: string;
  displayName: string;
  avatarEmoji: string;
  isPrimary: boolean;
  isActive: boolean;
  countryCode: string;
  currencyCode: string;
  createdAt: string;
  updatedAt: string;
}

interface AuthedRequest extends Request {
  user?: {
    id: string;
    authId: string;
    username: string;
    email: string;
    role: UserRole;
    permissions: StaffPermission[];
    staffDisabled?: boolean;
    staffStatus?: 'active' | 'pending' | 'suspended' | 'disabled' | null;
    avatarEmoji: string;
    activeProfileId?: string;
    raw: Record<string, unknown>;
  };
  bearerToken?: string;
  activeProfileId?: string;
  isSessionJwt?: boolean;
}

function getSessionSigningSecret(): string {
  const explicit = process.env.NYVORA_SESSION_SECRET || process.env.SESSION_SECRET || '';
  if (explicit) return explicit;
  const seed = `${getFd53ApiKey()}:${process.env.GOOGLE_CLIENT_SECRET || 'nyvora_v2'}`;
  return crypto.createHash('sha256').update(seed).digest('hex');
}

function signNyvoraSessionJwt(payload: {
  sessionId: string;
  userId: string;
  email: string;
  username: string;
  role: string;
  provider: string;
  ttlSec?: number;
}): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const nowSec = Math.floor(Date.now() / 1000);
  const body = Buffer.from(
    JSON.stringify({
      typ: 'nyvora_session',
      sid: payload.sessionId,
      sub: payload.userId,
      email: payload.email,
      username: payload.username,
      role: payload.role,
      provider: payload.provider,
      iat: nowSec,
      exp: nowSec + (payload.ttlSec ?? 86400),
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSigningSecret())
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyNyvoraSessionJwt(token: string): {
  sessionId: string;
  userId: string;
  email: string;
  username: string;
  role: string;
  provider: string;
} | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = crypto
      .createHmac('sha256', getSessionSigningSecret())
      .update(`${header}.${body}`)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<
      string,
      unknown
    >;
    if (decoded.typ !== 'nyvora_session') return null;
    if (typeof decoded.exp !== 'number' || decoded.exp * 1000 <= Date.now()) return null;
    return {
      sessionId: String(decoded.sid || ''),
      userId: String(decoded.sub || ''),
      email: String(decoded.email || ''),
      username: String(decoded.username || ''),
      role: String(decoded.role || 'player'),
      provider: String(decoded.provider || 'fd53'),
    };
  } catch {
    return null;
  }
}

async function listUserProfilesOnFd53(
  user: { id: string; username: string; avatarEmoji?: string },
  countryCode = 'NG',
  currencyCode = 'NGN'
): Promise<PlayerProfileRecord[]> {
  await ensureNyvoraTablesOnFd53();
  const res = await fd53ListRows('player_profiles', undefined, 500);
  const rows = res.ok
    ? res.items.filter((r) => String(r.userid || '') === user.id)
    : [];

  if (rows.length === 0) {
    const now = new Date().toISOString();
    const profileId = `prof_${user.id}`;
    const inserted = await fd53InsertRow('player_profiles', {
      profileid: profileId,
      userid: user.id,
      displayname: `${user.username} (Main)`,
      avataremoji: user.avatarEmoji || '✨',
      isprimary: true,
      isactive: true,
      countrycode: countryCode,
      currencycode: currencyCode,
      createdat: now,
      updatedat: now,
    }).catch(() => null);
    const createdRow = inserted?.ok
      ? unwrapFd53Row((inserted.data?.data as Fd53RawRow) || {})
      : null;
    return [
      {
        id: createdRow?.id || profileId,
        profileId,
        userId: user.id,
        displayName: `${user.username} (Main)`,
        avatarEmoji: user.avatarEmoji || '✨',
        isPrimary: true,
        isActive: true,
        countryCode,
        currencyCode,
        createdAt: now,
        updatedAt: now,
      },
    ];
  }

  const mapped: PlayerProfileRecord[] = rows.map((r) => ({
    id: r.id,
    profileId: String(r.profileid || r.id),
    userId: String(r.userid || user.id),
    displayName: String(r.displayname || user.username),
    avatarEmoji: String(r.avataremoji || '✨'),
    isPrimary: Boolean(r.isprimary),
    isActive: Boolean(r.isactive),
    countryCode: String(r.countrycode || countryCode),
    currencyCode: String(r.currencycode || currencyCode),
    createdAt: String(r.createdat || r.createdAt || ''),
    updatedAt: String(r.updatedat || r.createdAt || ''),
  }));
  mapped.sort((a, b) => {
    if (a.isPrimary && !b.isPrimary) return -1;
    if (!a.isPrimary && b.isPrimary) return 1;
    return a.createdAt.localeCompare(b.createdAt);
  });
  return mapped;
}

async function resolveActiveProfileForRequest(
  req: Request,
  user: { id: string; username: string; avatarEmoji?: string }
): Promise<PlayerProfileRecord> {
  const headerProfile = String(req.headers['x-nyvora-profile'] || '').trim();
  const profiles = await listUserProfilesOnFd53(user);
  if (headerProfile) {
    const match = profiles.find((p) => p.profileId === headerProfile || p.id === headerProfile);
    if (match) return match;
  }
  return profiles.find((p) => p.isActive) || profiles.find((p) => p.isPrimary) || profiles[0];
}

async function issueUserSessionOnFd53(params: {
  userId: string;
  email: string;
  username: string;
  role: string;
  provider: 'fd53' | 'google' | 'refresh';
  activeProfileId?: string;
}): Promise<{ sessionToken: string; refreshToken: string; sessionId: string }> {
  await ensureNyvoraTablesOnFd53();
  const sessionId = `ses_${crypto.randomUUID()}`;
  const refreshToken = `nyv_rt_${crypto.randomBytes(32).toString('hex')}`;
  const refreshHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  await fd53InsertRow('user_sessions', {
    sessionid: sessionId,
    userid: params.userId,
    refreshtokenhash: refreshHash,
    email: params.email.trim().toLowerCase(),
    provider: params.provider,
    activeprofileid: params.activeProfileId || '',
    revoked: false,
    expiresat: expiresAt,
    createdat: now,
    updatedat: now,
  }).catch((err) => console.warn('[FD53 Session Persist Warning]', err));

  const sessionToken = signNyvoraSessionJwt({
    sessionId,
    userId: params.userId,
    email: params.email,
    username: params.username,
    role: params.role,
    provider: params.provider,
  });

  return { sessionToken, refreshToken, sessionId };
}

function normalizeUser(u: Record<string, unknown>) {
  const email = String(u.email || '');
  const username = String(u.username || u.name || (email ? email.split('@')[0] : 'Player'));
  return {
    id: String(u.id || ''),
    authId: String(u.id || ''),
    username,
    email,
    role: String(u.role || 'player'),
    phone: u.phone ? String(u.phone) : null,
    avatarEmoji: String(
      (u.profile as Record<string, unknown> | undefined)?.avatarEmoji || u.avatarEmoji || '✨'
    ),
    pushEnabled: Boolean(
      (u.profile as Record<string, unknown> | undefined)?.pushEnabled ?? u.pushEnabled ?? true
    ),
    language: normalizeLanguage(String(u.language || '')) ?? undefined,
    createdAt: u.createdAt,
  };
}

async function resolveOptionalUser(req: Request): Promise<{
  user: AuthedRequest['user'] | null;
  bearerToken?: string;
  activeProfileId?: string;
  isSessionJwt?: boolean;
}> {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return { user: null };
  try {
    const jwtClaims = verifyNyvoraSessionJwt(token);
    if (jwtClaims) {
      const [sessionsRes, usersRes] = await Promise.all([
        fd53ListRows('user_sessions', undefined, 500),
        fd53ListRows('users', undefined, 500),
      ]);
      const sesRow = sessionsRes.items.find((s) => String(s.sessionid) === jwtClaims.sessionId);
      if (sesRow && sesRow.revoked) return { user: null };
      const uRow = usersRes.items.find(
        (u) =>
          String(u.id) === jwtClaims.userId ||
          String(u.email || '').trim().toLowerCase() === jwtClaims.email.trim().toLowerCase()
      );
      const userId = String(uRow?.id || jwtClaims.userId);
      const email = String(uRow?.email || jwtClaims.email);
      const authState = await resolveAuthoritativeUserState(userId, email, uRow);
      if (authState.banned) return { user: null };
      const username = String(uRow?.name || jwtClaims.username || 'Player');
      const headerProfile = String(req.headers['x-nyvora-profile'] || '').trim();
      const activeProfileId = headerProfile || `prof_${userId}`;
      return {
        user: {
          id: userId,
          authId: userId,
          username,
          email,
          role: authState.role,
          permissions: authState.permissions,
          staffDisabled: authState.staffDisabled,
          staffStatus: authState.staffStatus,
          avatarEmoji: '✨',
          activeProfileId,
          raw: uRow || { id: userId, email, name: username, role: authState.role },
        },
        activeProfileId,
        isSessionJwt: true,
      };
    }

    const fbUser = await verifyFirebaseIdToken(token);
    if (fbUser) {
      let dbUserId = fbUser.uid;
      try {
        const synced = await ensureDbUserOnFd53({
          id: fbUser.uid,
          username: fbUser.name,
          email: fbUser.email,
        });
        if (synced) dbUserId = synced;
      } catch {
        // FD53 user sync unavailable; keep verified Firebase UID
      }
      let role: UserRole = isConfiguredOwnerEmail(fbUser.email) ? 'owner' : 'player';
      let permissions: StaffPermission[] = role === 'owner' ? [...ALL_STAFF_PERMISSIONS] : [];
      let staffDisabled = false;
      let staffStatus = null as AuthedRequest['user'] extends { staffStatus?: infer S } ? S : null;
      try {
        const authState = await resolveAuthoritativeUserState(dbUserId, fbUser.email);
        if (authState.banned) return { user: null };
        role = authState.role;
        permissions = authState.permissions;
        staffDisabled = authState.staffDisabled;
        staffStatus = authState.staffStatus;
      } catch {
        // Fallback cleanly to Firebase identity + owner bootstrap email check
      }
      const headerProfile = String(req.headers['x-nyvora-profile'] || '').trim();
      const activeProfileId = headerProfile || `prof_${dbUserId}`;
      return {
        user: {
          id: dbUserId,
          authId: fbUser.uid,
          username: fbUser.name,
          email: fbUser.email,
          role,
          permissions,
          staffDisabled,
          staffStatus,
          avatarEmoji: role === 'owner' ? '👑' : '✨',
          activeProfileId,
          raw: { id: dbUserId, authId: fbUser.uid, email: fbUser.email, name: fbUser.name, role },
        },
        activeProfileId,
        isSessionJwt: true,
      };
    }

    const screenSource = String(req.headers['x-nyvora-screen'] || 'api');
    const fd53 = await callFd53('/auth/me', {
      method: 'GET',
      bearerToken: token,
      screenSource,
    });
    if (!fd53.ok) return { user: null };
    const parsed = parseAuthSuccessPayload(fd53.data, {
      status: fd53.status,
      rawText: fd53.rawText,
      requireToken: false,
      endpointLabel: 'FD53 Auth Me',
    });
    if (!parsed.ok) return { user: null };
    const normalized = normalizeUser(parsed.user.raw || (parsed.user as unknown as Record<string, unknown>));
    const dbUserId = await ensureDbUserOnFd53(normalized, token);
    const authState = await resolveAuthoritativeUserState(dbUserId, normalized.email);
    if (authState.banned) return { user: null };
    const headerProfile = String(req.headers['x-nyvora-profile'] || '').trim();
    const activeProfileId = headerProfile || `prof_${dbUserId}`;
    return {
      user: {
        ...normalized,
        id: dbUserId,
        role: authState.role,
        permissions: authState.permissions,
        staffDisabled: authState.staffDisabled,
        staffStatus: authState.staffStatus,
        activeProfileId,
        raw: parsed.user.raw || (parsed.user as unknown as Record<string, unknown>),
      },
      bearerToken: token,
      activeProfileId,
      isSessionJwt: false,
    };
  } catch {
    return { user: null };
  }
}

function getRoundNumberForCard(
  cardRow: Fd53Row,
  completedCardDraws: Fd53Row[],
  hasOpenDraw?: boolean,
  runtimeRoundNumber?: number | null
): number {
  if (typeof runtimeRoundNumber === 'number' && runtimeRoundNumber >= 1) {
    return runtimeRoundNumber;
  }
  const status = String(cardRow.status || '').toLowerCase();
  if (status === 'settled' && completedCardDraws.length > 0) {
    return completedCardDraws.length;
  }
  if (status === 'opening' && hasOpenDraw === false && completedCardDraws.length > 0) {
    return completedCardDraws.length;
  }
  return completedCardDraws.length + 1;
}

function buildGameConfigMap(rows: Fd53Row[]): Map<string, Record<string, unknown>> {
  const map = new Map<string, Record<string, unknown>>();
  const sorted = [...rows].sort((a, b) =>
    String(a.updatedat || '').localeCompare(String(b.updatedat || ''))
  );
  for (const r of sorted) {
    const cid = String(r.cardid || '');
    if (!cid) continue;
    const json = (r.configjson && typeof r.configjson === 'object' ? r.configjson : {}) as Record<
      string,
      unknown
    >;
    map.set(cid, { ...(map.get(cid) || {}), ...json });
  }
  return map;
}

function formatFd53Failure(
  upstream: { status?: number; ok?: boolean; data?: Record<string, unknown>; raw?: Record<string, unknown> } | null | undefined,
  context: string
): { status: number; payload: Record<string, unknown> } {
  const rawStatus = upstream?.status || 502;
  const errData = (upstream?.data || upstream?.raw || {}) as Record<string, unknown>;
  const errObj = (errData.error && typeof errData.error === 'object'
    ? errData.error
    : null) as { code?: unknown; message?: unknown } | null;
  const code = String(errObj?.code || errData.code || `fd53_http_${rawStatus}`);
  const msg = String(errObj?.message || errData.message || `FD53 request failed (HTTP ${rawStatus})`);
  if (isFd53SleepingError(upstream)) {
    const isSandboxStopped =
      code.toUpperCase() === 'SANDBOX_NOT_RUNNING' ||
      msg.toLowerCase().includes('sandbox is not running') ||
      msg.toLowerCase().includes('state: stopped');
    return {
      status: 503,
      payload: {
        ok: false,
        error: {
          code: isSandboxStopped ? 'SANDBOX_NOT_RUNNING' : 'fd53_starting',
          message: `Nyvora backend services are starting up (while ${context}).`,
          retryable: true,
          upstreamStatus: rawStatus,
          upstreamCode: code,
        },
      },
    };
  }
  if (code === 'ENOSPC' || msg.toLowerCase().includes('enospc')) {
    return {
      status: 507,
      payload: {
        ok: false,
        error: {
          code: 'fd53_storage_full',
          message: `FD53 database/storage is out of disk space (ENOSPC) while ${context}.`,
          upstreamStatus: rawStatus,
          upstreamCode: code,
        },
      },
    };
  }
  const safeStatus = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 502;
  return {
    status: safeStatus,
    payload: {
      ok: false,
      error: {
        code,
        message: `${msg} (while ${context})`,
        upstreamStatus: rawStatus,
      },
    },
  };
}

async function upsertCardConfigOnFd53(
  cardId: string,
  configJson: Record<string, unknown>
): Promise<{ ok: true } | { ok: false; status: number; payload: Record<string, unknown> }> {
  await ensureGlobalSchemaOnFd53();
  const listRes = await fd53ListRows('game_configs', undefined, 500).catch(() => null);
  const existing = listRes?.ok
    ? listRes.items.find((r) => String(r.cardid) === cardId)
    : undefined;
  const now = new Date().toISOString();
  if (existing?.id) {
    const prevJson =
      (existing.configjson && typeof existing.configjson === 'object'
        ? existing.configjson
        : {}) as Record<string, unknown>;
    const res = await fd53PatchRow('game_configs', String(existing.id), {
      configjson: { ...prevJson, ...configJson },
      updatedat: now,
    }).catch((err) => ({
      ok: false,
      status: 502,
      data: { error: { code: 'fd53_unreachable', message: err instanceof Error ? err.message : String(err) } },
    }));
    if (!res.ok) {
      return { ok: false, ...formatFd53Failure(res, 'updating game card configuration') };
    }
    return { ok: true };
  }
  const ins = await fd53InsertRow('game_configs', {
    cardid: cardId,
    configjson: configJson,
    updatedat: now,
  }).catch((err) => ({
    ok: false,
    status: 502,
    data: { error: { code: 'fd53_unreachable', message: err instanceof Error ? err.message : String(err) } },
  }));
  if (!ins.ok) {
    return { ok: false, ...formatFd53Failure(ins, 'saving game card configuration') };
  }
  return { ok: true };
}

function getLastCompletedDrawTimestampMs(completedCardDraws: Fd53Row[]): number {
  let maxMs = 0;
  for (const d of completedCardDraws) {
    const ms = Date.parse(String(d.completedat || d.startedat || d.createdAt || ''));
    if (Number.isFinite(ms) && ms > maxMs) maxMs = ms;
  }
  return maxMs;
}

async function resolveVisitorLocaleAndCurrency(
  req: Request,
  userId?: string | null
): Promise<{
  detectedCountry: string;
  countryCode: string;
  currencyCode: string;
  preference: UserPreferenceRecord | null;
}> {
  const detectedGeo = detectGeoCountryFromRequest(req);
  const queryCountry = typeof req.query.country === 'string' ? req.query.country.trim().toUpperCase() : '';
  const queryCurrency = typeof req.query.currency === 'string' ? req.query.currency.trim().toUpperCase() : '';
  const headerCountry = String(req.headers['x-nyvora-country'] || '').trim().toUpperCase();
  const headerCurrency = String(req.headers['x-nyvora-currency'] || '').trim().toUpperCase();

  let pref: UserPreferenceRecord | null = null;
  if (userId) {
    pref = await getUserPreferenceOnFd53(userId, detectedGeo.countryCode);
  }

  // Resolution order: 1) explicit query country, 2) explicit header selection,
  // 3) stored user preference, 4) GeoIP/Accept-Language auto-detection
  const rawCountry =
    (queryCountry && queryCountry !== 'XX' ? queryCountry : '') ||
    (headerCountry && headerCountry !== 'XX' ? headerCountry : '') ||
    pref?.countryCode ||
    detectedGeo.countryCode;

  const chosenCountry = getCountrySpec(rawCountry);
  const chosenCurrency = getCurrencySpec(
    queryCurrency || headerCurrency || pref?.currencyCode || chosenCountry.currencyCode
  );

  return {
    detectedCountry: detectedGeo.countryCode,
    countryCode: chosenCountry.countryCode,
    currencyCode: chosenCurrency.currencyCode,
    preference: pref,
  };
}

function buildLexusPrizeInfo(cfg: PlatformConfigData, displayCurrency: string, fx: FxRateBundle) {
  return {
    variant: cfg.lexusVariant,
    condition: cfg.lexusCondition,
    estimatedMileage: cfg.lexusMileage,
    inspectionStatus: cfg.lexusInspection,
    vin: cfg.lexusVin,
    marketValueNgn: cfg.lexusMarketValueNgn,
    estimatedLocalValue: convertFromNgn(cfg.lexusMarketValueNgn, displayCurrency, fx),
    exteriorImageUrl: LEXUS_EXTERIOR_IMAGE,
    interiorImageUrl: LEXUS_INTERIOR_IMAGE,
    informationalNotice:
      'Estimated local-currency value is provided for informational guidance only. The 3rd prize awarded is the actual 2013 Lexus RX 350 vehicle after inspection.',
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(
    express.json({
      limit: '20mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );
  // Request source / burst diagnostic tracking to pinpoint rate-limit traffic by screen + endpoint
  const endpointTrafficCounter = new Map<string, { count: number; windowStartMs: number }>();
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    const screen = String(req.headers['x-nyvora-screen'] || 'unknown');
    const routeKey = `${req.method} ${req.path} [${screen}]`;
    const nowMs = Date.now();
    const bucket = endpointTrafficCounter.get(routeKey);
    if (!bucket || nowMs - bucket.windowStartMs > 60_000) {
      endpointTrafficCounter.set(routeKey, { count: 1, windowStartMs: nowMs });
    } else {
      bucket.count++;
      if (bucket.count === 40 || bucket.count === 80) {
        console.warn(`[Traffic Burst] ${bucket.count} req/min on ${routeKey}`);
      }
    }

    res.on('finish', () => {
      if (res.statusCode === 429) {
        console.warn(`[RateLimit 429] Returned 429 on ${routeKey}`);
      }
    });
    next();
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const roomSockets = new Map<string, Set<WebSocket>>();
  const allSockets = new Set<WebSocket>();

  function getRoomOnlineCount(cardId: string) {
    return roomSockets.get(cardId)?.size || 0;
  }

  function broadcastAll(type: string, payload: Record<string, unknown>) {
    const msg = JSON.stringify({ type, payload });
    for (const client of allSockets) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msg);
      }
    }
  }

  function broadcastRoom(cardId: string, type: string, payload: Record<string, unknown>) {
    const msg = JSON.stringify({ type, payload });
    const members = roomSockets.get(cardId);
    if (members) {
      for (const client of members) {
        if (client.readyState === WebSocket.OPEN) {
          client.send(msg);
        }
      }
    }
    const rn = payload.roundNumber;
    if (rn !== undefined && rn !== null && rn !== '') {
      const roundRoom = `${cardId}:round:${rn}`;
      const roundMembers = roomSockets.get(roundRoom);
      if (roundMembers) {
        for (const client of roundMembers) {
          if (client.readyState === WebSocket.OPEN && (!members || !members.has(client))) {
            client.send(msg);
          }
        }
      }
    }
  }

  type OpeningPhase = 'idle' | 'full_scheduled' | 'ai_opening' | 'revealing' | 'revealed';
  interface OpeningAwardPublic {
    rank: number;
    winningNumber: number;
    winningSymbol: string;
    winnerUserId: string;
    winnerUsername: string;
    prizeType: string;
    prizeTitle?: string;
    cashAmountNgn?: number | null;
    payoutDisplay?: MoneyDisplay | null;
    vehicleModel?: string | null;
    vehicleCondition?: string | null;
    isPhysicalPrize?: boolean;
  }
  interface OpeningRuntimeState {
    cardId: string;
    cardTitle: string;
    cardNumber: number;
    emoji: string;
    roundNumber: number;
    drawId: string;
    phase: OpeningPhase;
    isFull: boolean;
    openAt: string | null;
    openAtFormatted: string | null;
    totalWinners: number;
    revealOrder: number[];
    revealedRanks: number[];
    revealedAwards: OpeningAwardPublic[];
    fullAwardsServerOnly: OpeningAwardPublic[];
    autoRenew: boolean;
    totalSlots: number;
    isMega: boolean;
    bearerToken: string;
    triggerUserId: string;
    displayCurrency: string;
    timer?: ReturnType<typeof setTimeout>;
    inProgress: boolean;
  }

  const openingRuntime = new Map<string, OpeningRuntimeState>();

  function getOpeningStatePublic(cardId: string) {
    const st = openingRuntime.get(cardId);
    if (!st) return null;
    return {
      phase: st.phase,
      roundNumber: st.roundNumber,
      drawId: st.drawId,
      isFull: st.isFull,
      openAt: st.openAt,
      openAtFormatted: st.openAtFormatted,
      totalWinners: st.totalWinners,
      revealOrder: [...st.revealOrder],
      revealedRanks: [...st.revealedRanks],
      revealedAwards: [...st.revealedAwards],
    };
  }

  function formatOpeningUtcTime(date: Date): string {
    const timeStr = date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
      timeZone: 'UTC',
    });
    return `${timeStr} UTC`;
  }

  async function insertChatMessageSafe(params: {
    cardId: string;
    cardName?: string;
    drawId: string;
    roundNumber: number;
    userId: string;
    username: string;
    avatarEmoji: string;
    message: string;
    messageType: 'text' | 'round_event';
    createdAt: string;
    bearerToken?: string;
  }): Promise<string> {
    const fullRow = {
      cardid: params.cardId,
      cardname: params.cardName || '',
      roundnumber: params.roundNumber,
      drawid: params.drawId,
      userid: params.userId,
      username: params.username,
      avataremoji: params.avatarEmoji,
      message: params.message,
      messagetype: params.messageType,
      createdat: params.createdAt,
    };
    let ins = await fd53InsertRow('chat_messages', fullRow, params.bearerToken);
    if (!ins.ok && ins.status === 400) {
      ins = await fd53InsertRow(
        'chat_messages',
        {
          drawid: params.drawId,
          userid: params.userId,
          message: params.message,
          createdat: params.createdAt,
        },
        params.bearerToken
      );
    }
    const row: Record<string, unknown> = ins.ok ? unwrapFd53Row((ins.data?.data as Fd53RawRow) || {}) : {};
    return String(row.id || crypto.randomUUID());
  }

  async function postNyvoraRoundChatMessage(params: {
    cardId: string;
    cardTitle: string;
    drawId: string;
    roundNumber: number;
    avatarEmoji: string;
    message: string;
    actorUserId: string;
    bearerToken?: string;
  }) {
    const now = new Date().toISOString();
    const msgId = await insertChatMessageSafe({
      cardId: params.cardId,
      cardName: params.cardTitle,
      drawId: params.drawId,
      roundNumber: params.roundNumber,
      userId: params.actorUserId || 'system',
      username: 'Nyvora',
      avatarEmoji: params.avatarEmoji,
      message: params.message,
      messageType: 'round_event',
      createdAt: now,
      bearerToken: params.bearerToken,
    }).catch(() => crypto.randomUUID());

    const payload = {
      id: msgId,
      cardId: params.cardId,
      cardName: params.cardTitle,
      drawId: params.drawId,
      roundNumber: params.roundNumber,
      userId: 'system',
      username: 'Nyvora',
      avatarEmoji: params.avatarEmoji,
      message: params.message,
      messageType: 'round_event' as const,
      createdAt: now,
    };
    broadcastRoom(params.cardId, 'chat:message', payload);
    await callFd53('/realtime/publish', {
      method: 'POST',
      body: { channel: `card:${params.cardId}`, event: 'chat:message', payload },
      bearerToken: params.bearerToken,
    }).catch(() => {});
    return payload;
  }

  async function sendBatchNotifications(
    userIds: string[],
    buildForUser: (uid: string) => { title: string; message: string; type: string },
    bearerToken?: string
  ) {
    const unique = [...new Set(userIds.filter(Boolean))];
    const now = new Date().toISOString();
    for (let i = 0; i < unique.length; i += 15) {
      const batch = unique.slice(i, i + 15);
      await Promise.all(
        batch.map((uid) => {
          const item = buildForUser(uid);
          return fd53InsertRow(
            'notifications',
            {
              userid: uid,
              title: item.title,
              message: item.message,
              type: item.type,
              isread: false,
              createdat: now,
            },
            bearerToken
          ).catch(() => {});
        })
      );
    }
  }

  const sleepMs = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  wss.on('connection', (ws, req) => {
    allSockets.add(ws);
    let currentCardId: string | null = null;
    const url = new URL(req.url || '/ws', `http://${req.headers.host}`);
    const initialCard = url.searchParams.get('cardId');
    if (initialCard) {
      currentCardId = initialCard;
      if (!roomSockets.has(initialCard)) roomSockets.set(initialCard, new Set());
      roomSockets.get(initialCard)!.add(ws);
    }

    ws.on('message', (raw) => {
      try {
        const data = JSON.parse(raw.toString()) as { type?: string; payload?: Record<string, unknown> };
        // Application heartbeat: keeps NAT/proxy paths warm and lets the client
        // detect a half-open socket even when the room is quiet.
        if (data.type === 'ping' || data.type === 'realtime:ping') {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'pong', payload: { at: Date.now() } }));
          }
          return;
        }
        if (data.type === 'room:join' && data.payload?.cardId) {
          const nextRoom = String(data.payload.cardId);
          if (currentCardId && roomSockets.has(currentCardId)) {
            roomSockets.get(currentCardId)!.delete(ws);
          }
          currentCardId = nextRoom;
          if (!roomSockets.has(nextRoom)) roomSockets.set(nextRoom, new Set());
          roomSockets.get(nextRoom)!.add(ws);
        }
      } catch {
        // ignore malformed frames
      }
    });

    ws.on('close', () => {
      allSockets.delete(ws);
      if (currentCardId && roomSockets.has(currentCardId)) {
        roomSockets.get(currentCardId)!.delete(ws);
      }
    });
  });

  // Boot-time additive schema & Option A migration check (non-blocking if FD53 is booting)
  ensureNyvoraTablesOnFd53()
    .then(() => runOptionAMigrationIfNeeded())
    .catch((err) => console.warn('[Startup Option A Migration Warning]', err));

  // Periodic automatic expiration sweep for stale checkout reservations (every 90s to minimize upstream pressure)
  const reservationExpirySweepTimer = setInterval(() => {
    void expireStaleReservations()
      .then((res) => {
        if (res.expiredCount > 0) {
          for (const card of res.affectedCards) {
            broadcastAll('card:updated', { cardId: card.cardId, reason: 'reservation_expired' });
          }
        }
      })
      .catch(() => {});
  }, 90_000);
  if (typeof reservationExpirySweepTimer.unref === 'function') {
    reservationExpirySweepTimer.unref();
  }

  // Scheduled backend service: Automatic daily post generation
  async function runDailyPostJob() {
    try {
      const todayDate = new Date().toISOString().slice(0, 10);
      const postsRes = await fd53ListRows('daily_posts', undefined, 50).catch(() => null);
      if (postsRes && postsRes.ok) {
        const hasTodayPost = postsRes.items.some(
          (p) => String(p.scheduleddate || p.createdat || '').startsWith(todayDate)
        );
        if (!hasTodayPost) {
          const generated = await generateDailyPostAiContent({ postType: 'daily_update' });
          const postId = `post_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          await fd53InsertRow('daily_posts', {
            postid: postId,
            title: generated.title,
            content: generated.content,
            posttype: generated.postType,
            status: 'published',
            authoruserid: 'system_nyvora_ai',
            scheduleddate: todayDate,
            createdat: new Date().toISOString(),
            updatedat: new Date().toISOString(),
          }).catch(() => {});
          console.log(`[Nyvora Daily Post Scheduler] Published automatic daily post for ${todayDate}: "${generated.title}"`);
        }
      }
    } catch (err) {
      console.warn('[Nyvora Daily Post Scheduler Notice]', (err as Error)?.message || err);
    }
  }

  const dailyPostTimer = setInterval(() => {
    void runDailyPostJob();
  }, 4 * 60 * 60 * 1000);
  setTimeout(() => void runDailyPostJob(), 15_000);
  if (typeof dailyPostTimer.unref === 'function') {
    dailyPostTimer.unref();
  }


  async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return res.status(401).json({
        ok: false,
        error: { code: 'unauthorized', message: 'Authentication required' },
      });
    }

    try {
      const jwtClaims = verifyNyvoraSessionJwt(token);
      if (jwtClaims) {
        const [sessionsRes, usersRes] = await Promise.all([
          fd53ListRows('user_sessions', undefined, 500),
          fd53ListRows('users', undefined, 500),
        ]);
        if (
          (!sessionsRes.ok && isFd53SleepingError(sessionsRes)) ||
          (!usersRes.ok && isFd53SleepingError(usersRes))
        ) {
          return res.status(503).json({
            ok: false,
            error: {
              code: 'SANDBOX_NOT_RUNNING',
              message: 'Nyvora backend services are starting up.',
              retryable: true,
            },
          });
        }
        const sesRow = sessionsRes.items.find((s) => String(s.sessionid) === jwtClaims.sessionId);
        if (sesRow && sesRow.revoked) {
          return res.status(401).json({
            ok: false,
            error: { code: 'session_revoked', message: 'Session has been logged out' },
          });
        }
        const uRow = usersRes.items.find(
          (u) =>
            String(u.id) === jwtClaims.userId ||
            String(u.email || '').trim().toLowerCase() === jwtClaims.email.trim().toLowerCase()
        );
        const userId = String(uRow?.id || jwtClaims.userId);
        const email = String(uRow?.email || jwtClaims.email);
        const authState = await resolveAuthoritativeUserState(userId, email, uRow);
        if (authState.banned) {
          return res.status(403).json({
            ok: false,
            error: {
              code: 'account_banned',
              message: authState.banReason || 'Account suspended by platform owner.',
            },
          });
        }
        const username = String(uRow?.name || jwtClaims.username || 'Player');
        const activeProfile = await resolveActiveProfileForRequest(req, {
          id: userId,
          username,
          avatarEmoji: '✨',
        }).catch(() => null);
        const activeProfileId = activeProfile?.profileId || `prof_${userId}`;
        req.user = {
          id: userId,
          authId: userId,
          username,
          email,
          role: authState.role,
          permissions: authState.permissions,
          staffDisabled: authState.staffDisabled,
          staffStatus: authState.staffStatus,
          avatarEmoji: activeProfile?.avatarEmoji || '✨',
          activeProfileId,
          raw: uRow || { id: userId, email, name: username, role: authState.role },
        };
        req.activeProfileId = activeProfileId;
        req.isSessionJwt = true;
        return next();
      }

      const fbUser = await verifyFirebaseIdToken(token);
      if (fbUser) {
        let dbUserId = fbUser.uid;
        try {
          const synced = await ensureDbUserOnFd53({
            id: fbUser.uid,
            username: fbUser.name,
            email: fbUser.email,
          });
          if (synced) dbUserId = synced;
        } catch {
          // Keep verified Firebase UID if FD53 is unreachable
        }
        let role: UserRole = isConfiguredOwnerEmail(fbUser.email) ? 'owner' : 'player';
        let permissions: StaffPermission[] = role === 'owner' ? [...ALL_STAFF_PERMISSIONS] : [];
        let staffDisabled = false;
        let staffStatus = null as AuthedRequest['user'] extends { staffStatus?: infer S } ? S : null;
        try {
          const authState = await resolveAuthoritativeUserState(dbUserId, fbUser.email);
          if (authState.banned) {
            return res.status(403).json({
              ok: false,
              error: {
                code: 'account_banned',
                message: authState.banReason || 'Account suspended by platform owner.',
              },
            });
          }
          role = authState.role;
          permissions = authState.permissions;
          staffDisabled = authState.staffDisabled;
          staffStatus = authState.staffStatus;
        } catch {
          // Non-fatal fallback when FD53 role lookup is temporarily offline
        }
        const headerProfile = String(req.headers['x-nyvora-profile'] || '').trim();
        const activeProfileId = headerProfile || `prof_${dbUserId}`;
        req.user = {
          id: dbUserId,
          authId: fbUser.uid,
          username: fbUser.name,
          email: fbUser.email,
          role,
          permissions,
          staffDisabled,
          staffStatus,
          avatarEmoji: role === 'owner' ? '👑' : '✨',
          activeProfileId,
          raw: { id: dbUserId, authId: fbUser.uid, email: fbUser.email, name: fbUser.name, role },
        };
        req.activeProfileId = activeProfileId;
        req.isSessionJwt = true;
        return next();
      }

      const screenSource = String(req.headers['x-nyvora-screen'] || 'api');
      const fd53 = await callFd53('/auth/me', {
        method: 'GET',
        bearerToken: token,
        screenSource,
      });
      if (!fd53.ok) {
        const errInfo = extractBackendErrorInfo(fd53.data, fd53.status, fd53.rawText);
        return res.status(fd53.status >= 400 ? fd53.status : 401).json({
          ok: false,
          error: { code: errInfo.code, message: errInfo.message },
        });
      }
      const parsed = parseAuthSuccessPayload(fd53.data, {
        status: fd53.status,
        rawText: fd53.rawText,
        requireToken: false,
        endpointLabel: 'FD53 Auth Me',
      });
      if (!parsed.ok) {
        return res.status(401).json({
          ok: false,
          error: { code: parsed.code, message: parsed.message },
        });
      }
      const rawUser = parsed.user.raw || (parsed.user as unknown as Record<string, unknown>);
      const normalized = normalizeUser(rawUser);
      const dbUserId = await ensureDbUserOnFd53(normalized, token);
      const authState = await resolveAuthoritativeUserState(dbUserId, normalized.email);
      if (authState.banned) {
        return res.status(403).json({
          ok: false,
          error: {
            code: 'account_banned',
            message: authState.banReason || 'Account suspended by platform owner.',
          },
        });
      }
      const activeProfile = await resolveActiveProfileForRequest(req, {
        id: dbUserId,
        username: normalized.username,
        avatarEmoji: normalized.avatarEmoji,
      }).catch(() => null);
      const activeProfileId = activeProfile?.profileId || `prof_${dbUserId}`;
      req.user = {
        ...normalized,
        id: dbUserId,
        role: authState.role,
        permissions: authState.permissions,
        staffDisabled: authState.staffDisabled,
        staffStatus: authState.staffStatus,
        activeProfileId,
        raw: rawUser,
      };
      req.bearerToken = token;
      req.activeProfileId = activeProfileId;
      return next();
    } catch (err) {
      return res.status(500).json({
        ok: false,
        error: {
          code: 'fd53_unreachable',
          message: err instanceof Error ? err.message : 'Unable to reach FD53 backend',
        },
      });
    }
  }

  function requireOwner(req: AuthedRequest, res: Response, next: NextFunction) {
    if (!req.user || req.user.role !== 'owner') {
      return res.status(403).json({
        ok: false,
        error: { code: 'forbidden', message: 'Owner privileges required' },
      });
    }
    return next();
  }

  function requireStaffPermission(...required: StaffPermission[]) {
    return (req: AuthedRequest, res: Response, next: NextFunction) => {
      if (!req.user) {
        return res.status(401).json({
          ok: false,
          error: { code: 'unauthorized', message: 'Authentication required' },
        });
      }
      if (req.user.role === 'owner') {
        return next();
      }
      if (req.user.staffDisabled) {
        return res.status(403).json({
          ok: false,
          error: {
            code: 'staff_disabled',
            message: 'Your staff account has been disabled by the platform owner.',
          },
        });
      }
      if (req.user.role === 'player') {
        return res.status(403).json({
          ok: false,
          error: { code: 'forbidden', message: 'Staff or owner privileges required' },
        });
      }
      if (
        required.length > 0 &&
        !required.some((perm) => req.user!.permissions.includes(perm))
      ) {
        return res.status(403).json({
          ok: false,
          error: {
            code: 'insufficient_permissions',
            message: `Required staff permission missing (${required.join(' or ')})`,
          },
        });
      }
      return next();
    };
  }

  function resolveCardCreatedMeta(
    allEvents: Fd53Row[],
    cardId: string,
    cardAllDrawIds: Set<string>,
    gameConfigMap?: Map<string, Record<string, unknown>>
  ): Record<string, unknown> {
    const createdEvents = allEvents
      .filter((e) => {
        const et = String(e.eventtype || '');
        if (et !== 'card_created' && et !== 'card_config_updated') return false;
        const metaCardId = String((e.eventdata as Record<string, unknown> | undefined)?.cardId || '');
        return metaCardId === cardId || cardAllDrawIds.has(String(e.drawid || ''));
      })
      .sort((a, b) =>
        String(a.createdat || a.createdAt || '').localeCompare(String(b.createdat || b.createdAt || ''))
      );
    let merged: Record<string, unknown> = {};
    for (const ev of createdEvents) {
      merged = { ...merged, ...((ev.eventdata as Record<string, unknown> | undefined) || {}) };
    }
    const persistedConfig = gameConfigMap?.get(cardId);
    if (persistedConfig) {
      merged = { ...merged, ...persistedConfig };
    }
    return merged;
  }

  function hydrateMetaFromPrizeMedia(
    cardId: string,
    cardRow: Fd53Row,
    createdMeta: Record<string, unknown>,
    prizeLibraryItems?: Fd53Row[],
    prizeImagesItems?: Fd53Row[]
  ): Record<string, unknown> {
    const out: Record<string, unknown> = { ...createdMeta };
    const existingSpec = (out.prizeSpec && typeof out.prizeSpec === 'object'
      ? { ...(out.prizeSpec as Record<string, unknown>) }
      : {}) as Record<string, unknown>;

    const brokenImageIds = Array.isArray(prizeImagesItems)
      ? collectBrokenPrizeImageIds(prizeImagesItems)
      : new Set<string>();
    const isUsableImageUrl = (url?: string | null) => {
      const id = extractImageIdFromUrl(url);
      return !id || !brokenImageIds.has(id);
    };

    const baseMedia = normalizePrizeImages({
      rawImages: out.prizeImages ?? existingSpec.images,
      primaryImageId: existingSpec.imageId
        ? String(existingSpec.imageId)
        : out.prizeImageId
          ? String(out.prizeImageId)
          : null,
      primaryImageUrl: existingSpec.imageUrl
        ? String(existingSpec.imageUrl)
        : out.prizeImageUrl
          ? String(out.prizeImageUrl)
          : null,
      primaryImageSource:
        (existingSpec.imageSource as PrizeImageSource | undefined) ||
        (out.prizeImageSource as PrizeImageSource | undefined) ||
        null,
    });

    const mergedImages = baseMedia.images.filter((img) => isUsableImageUrl(img.imageUrl));
    const seenUrls = new Set(mergedImages.map((i) => i.imageUrl));
    const hasOnlyPlaceholderOrNone = () =>
      mergedImages.length === 0 || mergedImages.every((i) => i.source === 'fallback_placeholder');

    // 1. Attach any prize_images directly tagged with this cardId
    const attachedPrizeTypes: PrizeType[] = [];
    if (Array.isArray(prizeImagesItems)) {
      for (const img of prizeImagesItems) {
        if (String(img.cardid || '') !== cardId) continue;
        if (String(img.source || '') === 'upload_chunk') continue;
        const imgId = String(img.imageid || img.id || '').trim();
        if (!imgId || imgId.includes('__chunk_') || brokenImageIds.has(imgId)) continue;
        const imgType = normalizePrizeType(img.prizetype || 'cash');
        if (imgType !== 'cash') attachedPrizeTypes.push(imgType);
        const url = `/api/v1/prizes/images/${imgId}`;
        if (seenUrls.has(url)) continue;
        seenUrls.add(url);
        const imgSource = (String(img.source || 'upload') as PrizeImageSource);
        mergedImages.push({
          imageId: imgId,
          imageUrl: url,
          source: imgSource,
          isPrimary: imgSource !== 'fallback_placeholder' && hasOnlyPlaceholderOrNone(),
        });
      }
    }

    // 2. Hydrate from prize_library if linked via prizeLibraryId OR if card lacks a real image and shares title tokens with a physical prize
    const cardTitle = String(out.title || cardRow.title || '').trim();
    const cardGameType = String(out.gameType || '').trim();
    let currentPrizeType = normalizePrizeType(out.prizeType || existingSpec.prizeType || 'cash');
    if (currentPrizeType === 'cash') {
      if (cardGameType === 'car_prize_raffle' || Boolean(existingSpec.brand && existingSpec.model && existingSpec.year)) {
        currentPrizeType = 'car';
        out.prizeType = 'car';
        existingSpec.prizeType = 'car';
      } else if (attachedPrizeTypes.length > 0) {
        currentPrizeType = attachedPrizeTypes[0];
        out.prizeType = currentPrizeType;
        existingSpec.prizeType = currentPrizeType;
      }
    }
    const GENERIC_TOKENS = new Set([
      'card', 'prize', 'raffle', 'draw', 'standard', 'nyvora', 'mega', 'jackpot',
      'billion', 'luxury', 'cash', 'pool', 'game', 'round', 'edition', 'special',
    ]);
    const titleTokens = cardTitle
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 4 && !GENERIC_TOKENS.has(t));

    if (Array.isArray(prizeLibraryItems) && prizeLibraryItems.length > 0) {
      const explicitLibId = out.prizeLibraryId ? String(out.prizeLibraryId).trim() : '';
      let matchedLib = explicitLibId
        ? prizeLibraryItems.find((p) => String(p.id) === explicitLibId || String(p.prizekey) === explicitLibId)
        : undefined;

      const needsAutoLibMatch =
        hasOnlyPlaceholderOrNone() &&
        (cardGameType === 'car_prize_raffle' ||
          cardGameType === 'gadget_drop' ||
          currentPrizeType !== 'cash' ||
          titleTokens.length > 0);

      if (!matchedLib && needsAutoLibMatch) {
        matchedLib = prizeLibraryItems.find((p) => {
          if (String(p.status || 'active').toLowerCase() === 'archived') return false;
          const haystack = `${String(p.prizename || '')} ${String(p.prizecategory || '')} ${String(p.carattrs || '')}`.toLowerCase();
          return titleTokens.some((tok) => haystack.includes(tok));
        });
      }

      if (matchedLib) {
        let parsedAttrs: Record<string, unknown> = {};
        if (typeof matchedLib.carattrs === 'string' && matchedLib.carattrs.trim()) {
          try {
            parsedAttrs = JSON.parse(matchedLib.carattrs) as Record<string, unknown>;
          } catch {
            parsedAttrs = {};
          }
        } else if (matchedLib.carattrs && typeof matchedLib.carattrs === 'object') {
          parsedAttrs = matchedLib.carattrs as Record<string, unknown>;
        }
        const libMedia = normalizePrizeImages({
          rawImages: parsedAttrs.images,
          primaryImageUrl: matchedLib.imageurl ? String(matchedLib.imageurl) : null,
          primaryImageSource: (matchedLib.imagesource as PrizeImageSource | undefined) || 'upload',
        });
        for (const img of libMedia.images) {
          if (!isUsableImageUrl(img.imageUrl)) continue;
          if (!seenUrls.has(img.imageUrl)) {
            seenUrls.add(img.imageUrl);
            mergedImages.push({
              ...img,
              imageId: img.imageId || extractImageIdFromUrl(img.imageUrl),
              isPrimary: img.source !== 'fallback_placeholder' && hasOnlyPlaceholderOrNone(),
            });
          }
        }
        const libPrizeType = normalizePrizeType(matchedLib.prizetype || currentPrizeType);
        if (currentPrizeType === 'cash' && libPrizeType !== 'cash') {
          currentPrizeType = libPrizeType;
          out.prizeType = libPrizeType;
          existingSpec.prizeType = libPrizeType;
        }
        if (!existingSpec.title || String(existingSpec.title) === 'Cash Prize Pool') {
          existingSpec.title = String(matchedLib.prizename || cardTitle);
        }
        if (!existingSpec.brand && parsedAttrs.brand) existingSpec.brand = String(parsedAttrs.brand);
        if (!existingSpec.model && parsedAttrs.model) existingSpec.model = String(parsedAttrs.model);
        if (!existingSpec.year && parsedAttrs.year) existingSpec.year = Number(parsedAttrs.year);
        if (!existingSpec.trim && parsedAttrs.trim) existingSpec.trim = String(parsedAttrs.trim);
        if (!existingSpec.condition && parsedAttrs.condition) existingSpec.condition = String(parsedAttrs.condition);
        if (!existingSpec.color && parsedAttrs.color) existingSpec.color = String(parsedAttrs.color);
        if (!existingSpec.mileage && parsedAttrs.mileage) existingSpec.mileage = String(parsedAttrs.mileage);
        if (!existingSpec.vin && parsedAttrs.vin) existingSpec.vin = String(parsedAttrs.vin);
        if ((!existingSpec.estimatedValueNgn || Number(existingSpec.estimatedValueNgn) <= 0) && Number(matchedLib.estimatedvalue) > 0) {
          existingSpec.estimatedValueNgn = Number(matchedLib.estimatedvalue);
        }
        if (
          (!existingSpec.description || String(existingSpec.description).startsWith('Direct canonical NGN wallet')) &&
          matchedLib.description
        ) {
          existingSpec.description = String(matchedLib.description);
        }
      }
    }

    // 3. Fallback for car/physical cards whose image was uploaded without cardId attached
    if (
      hasOnlyPlaceholderOrNone() &&
      (cardGameType === 'car_prize_raffle' || currentPrizeType !== 'cash') &&
      Array.isArray(prizeImagesItems)
    ) {
      const cardCreatedMs = Date.parse(String(cardRow.createdat || cardRow.createdAt || ''));
      const targetUploadType = cardGameType === 'car_prize_raffle' ? 'car' : currentPrizeType;
      const unattachedUploads = prizeImagesItems.filter((img) => {
        if (String(img.cardid || '').trim()) return false;
        if (String(img.source || 'upload') !== 'upload') return false;
        const rawImgId = String(img.imageid || img.id || '');
        if (!rawImgId || rawImgId.includes('__chunk_') || brokenImageIds.has(rawImgId)) return false;
        const imgType = normalizePrizeType(img.prizetype || 'cash');
        if (targetUploadType === 'car') {
          if (imgType !== 'car') return false;
        } else if (imgType !== targetUploadType && imgType !== 'custom') {
          return false;
        }
        if (Number.isFinite(cardCreatedMs)) {
          const imgMs = Date.parse(String(img.createdat || img.createdAt || ''));
          if (Number.isFinite(imgMs) && Math.abs(imgMs - cardCreatedMs) > 24 * 60 * 60 * 1000) {
            return false;
          }
        }
        return true;
      });
      for (const img of unattachedUploads.slice(0, 8)) {
        const imgId = String(img.imageid || img.id || '').trim();
        if (!imgId) continue;
        const url = `/api/v1/prizes/images/${imgId}`;
        if (!seenUrls.has(url)) {
          seenUrls.add(url);
          mergedImages.push({
            imageId: imgId,
            imageUrl: url,
            source: 'upload',
            isPrimary: hasOnlyPlaceholderOrNone(),
          });
        }
      }
      if (currentPrizeType === 'cash' && mergedImages.length > 0 && cardGameType === 'car_prize_raffle') {
        out.prizeType = 'car';
        existingSpec.prizeType = 'car';
        if (!existingSpec.title || String(existingSpec.title) === 'Cash Prize Pool') {
          existingSpec.title = cardTitle;
        }
        if (!existingSpec.estimatedValueNgn && Number(cardRow.prizeamount) > 0) {
          existingSpec.estimatedValueNgn = Number(cardRow.prizeamount);
        }
        if (!existingSpec.description || String(existingSpec.description).startsWith('Direct canonical NGN wallet')) {
          existingSpec.description = `${cardTitle} — verified vehicle prize draw.`;
        }
      }
    }

    if (currentPrizeType !== 'cash') {
      out.prizeType = currentPrizeType;
      existingSpec.prizeType = currentPrizeType;
      const genericTitle =
        !existingSpec.title ||
        String(existingSpec.title).trim() === '' ||
        String(existingSpec.title).trim().toLowerCase() === 'cash prize pool';
      if (genericTitle) {
        const composedCar = [existingSpec.year, existingSpec.brand, existingSpec.model, existingSpec.trim]
          .filter(Boolean)
          .join(' ')
          .trim();
        existingSpec.title =
          composedCar || cardTitle || (currentPrizeType === 'car' ? 'Car Prize' : 'Physical Prize');
      }
      if (
        (!existingSpec.estimatedValueNgn || Number(existingSpec.estimatedValueNgn) <= 0) &&
        Number(cardRow.prizeamount) > 0
      ) {
        existingSpec.estimatedValueNgn = Number(cardRow.prizeamount);
      }
      if (
        !existingSpec.description ||
        String(existingSpec.description).startsWith('Direct canonical NGN wallet') ||
        String(existingSpec.description).startsWith('Canonical NGN cash payout')
      ) {
        existingSpec.description =
          currentPrizeType === 'car'
            ? `${String(existingSpec.title)} — verified vehicle prize draw.`
            : `${String(existingSpec.title)} — verified prize draw.`;
      }
    }

    // Prioritize real uploaded/AI-generated photos over fallback_placeholder so real photos are never hidden
    const realImages = mergedImages.filter((i) => i.source !== 'fallback_placeholder');
    const prioritizedImages = realImages.length > 0 ? realImages : mergedImages;

    if (prioritizedImages.length > 0) {
      const finalMedia = normalizePrizeImages({ rawImages: prioritizedImages });
      out.prizeImages = finalMedia.images;
      existingSpec.images = finalMedia.images;
      existingSpec.imageUrl = finalMedia.primaryImageUrl;
      existingSpec.imageId = finalMedia.primaryImageId || extractImageIdFromUrl(finalMedia.primaryImageUrl);
      existingSpec.imageSource = finalMedia.primaryImageSource;
    }
    if (Object.keys(existingSpec).length > 0) {
      out.prizeSpec = existingSpec;
    }
    return out;
  }

  // Card revenue splits (platformShare / ownerShare / platformDeduction) are private financial data.
  // They must never reach anonymous users, regular players, or staff without financial permissions.
  const CARD_SHARE_FIELD_RE = /(platformShare|ownerShare|platformDeduction)/i;

  function stripCardShareFields<T>(card: T): T {
    if (!card || typeof card !== 'object' || Array.isArray(card)) return card;
    const out: Record<string, unknown> = { ...(card as Record<string, unknown>) };
    for (const key of Object.keys(out)) {
      if (CARD_SHARE_FIELD_RE.test(key)) delete out[key];
    }
    const breakdown = out.financialBreakdown;
    if (breakdown && typeof breakdown === 'object' && !Array.isArray(breakdown)) {
      const clean: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(breakdown as Record<string, unknown>)) {
        if (CARD_SHARE_FIELD_RE.test(key)) continue;
        clean[key] = value;
      }
      out.financialBreakdown = clean;
    }
    return out as T;
  }

  function canViewCardFinancialShares(
    viewer: { role?: string | null; permissions?: string[] | null; staffDisabled?: boolean | null } | null | undefined
  ): boolean {
    if (!viewer) return false;
    if (viewer.role === 'owner') return true;
    if (!viewer.role || viewer.role === 'player' || viewer.staffDisabled) return false;
    const permissions = Array.isArray(viewer.permissions) ? viewer.permissions : [];
    return ['view_financials', 'manage_pricing', 'manage_cards'].some((perm) => permissions.includes(perm));
  }

  function finalizeCardForViewer<T>(card: T, includeOwnerSecrets: boolean): T {
    return includeOwnerSecrets ? card : stripCardShareFields(card);
  }

  async function buildCardPayload(
    cardRow: Fd53Row,
    index: number,
    allPurchases: Fd53Row[],
    allDraws: Fd53Row[],
    allWatchers: Fd53Row[],
    allEvents: Fd53Row[],
    allCounters: Fd53Row[],
    allMegaReservations: Fd53Row[],
    cfg: PlatformConfigData,
    fx: FxRateBundle,
    displayCurrency: string,
    currentUserId: string | null = null,
    allActiveReservations: ActiveReservationRecord[] = [],
    gameConfigMap?: Map<string, Record<string, unknown>>,
    viewerCountryCode?: string,
    includeOwnerSecrets = false,
    options: {
      omitSlots?: boolean;
      skipSecretEnsure?: boolean;
      prizeLibrary?: Fd53Row[];
      prizeImages?: Fd53Row[];
    } = {}
  ) {
    const cardId = String(cardRow.id || cardRow._id);
    const cardAllDrawIds = new Set(
      allDraws.filter((d) => String(d.cardid || d.cardId) === cardId).map((d) => String(d.id))
    );
    const legacyTagEvent = allEvents.find((e) => {
      if (String(e.eventtype || '') !== 'legacy_card_usd_tag') return false;
      const metaCardId = String((e.eventdata as Record<string, unknown> | undefined)?.cardId || '');
      return metaCardId === cardId || cardAllDrawIds.has(String(e.drawid || ''));
    });

    const rawCreatedMeta = resolveCardCreatedMeta(allEvents, cardId, cardAllDrawIds, gameConfigMap);
    const createdMeta = hydrateMetaFromPrizeMedia(
      cardId,
      cardRow,
      rawCreatedMeta,
      options.prizeLibrary,
      options.prizeImages
    );
    const isMega =
      String(createdMeta.cardType || '') === 'mega_jackpot' ||
      Number(cardRow.totalnumbers ?? 0) === MEGA_JACKPOT_SPEC.totalNumbers ||
      String(cardRow.title || '').toUpperCase().includes('MEGA JACKPOT');
    const isLegacyUsd = Boolean(legacyTagEvent && createdMeta.canonicalCurrency !== 'NGN');

    const cardNumber = Number(
      createdMeta.cardNumber ??
        cardRow.cardnumber ??
        cardRow.cardNumber ??
        (isMega ? MEGA_JACKPOT_SPEC.cardNumber : index + 1)
    );
    const emoji = String(
      createdMeta.emoji ||
        cardRow.emoji ||
        (isMega ? MEGA_JACKPOT_SPEC.emoji : getSymbolForNumber(cardNumber))
    );

    const cardDraws = allDraws.filter(
      (d) =>
        String(d.cardid || d.cardId) === cardId &&
        String(d.status || '').toLowerCase() === 'completed'
    );
    const openCardDraw = allDraws.find(
      (d) =>
        String(d.cardid || d.cardId) === cardId &&
        String(d.status || '').toLowerCase() !== 'completed'
    );
    const runtimeOpening = openingRuntime.get(cardId);
    const roundNumber = getRoundNumberForCard(
      cardRow,
      cardDraws,
      Boolean(openCardDraw),
      runtimeOpening?.roundNumber
    );
    const visibleCompletedDraws =
      runtimeOpening && runtimeOpening.inProgress && runtimeOpening.phase !== 'revealed'
        ? cardDraws.filter((d) => String(d.id) !== runtimeOpening.drawId)
        : cardDraws;
    const lastCompletedMs = getLastCompletedDrawTimestampMs(cardDraws);

    const cardWatchers = allWatchers.filter((w) => String(w.cardid || w.cardId) === cardId);
    const uniqueWatcherIds = new Set(
      cardWatchers.map((w) => String(w.userid || w.userId || '')).filter(Boolean)
    );

    const rawStatus = String(cardRow.status || 'open').toLowerCase();
    const normalizedStatus =
      runtimeOpening?.inProgress || rawStatus === 'opening'
        ? 'opening'
        : rawStatus === 'active'
          ? 'open'
          : rawStatus === 'archived'
            ? 'archived'
            : rawStatus === 'paused'
              ? 'paused'
              : rawStatus === 'settled'
                ? 'settled'
                : rawStatus;

    const showcaseStyle: CardShowcaseStyle = isMega
      ? 'mega_showcase'
      : normalizeShowcaseStyle(createdMeta.showcaseStyle);

    const visibility = normalizeCardVisibility(createdMeta.visibility);
    const allowedCountries = normalizeAllowedCountries(createdMeta.allowedCountries);
    const upperViewerCountry = viewerCountryCode ? viewerCountryCode.trim().toUpperCase() : '';
    const countryEligible =
      visibility === 'compliance_limited' && allowedCountries.length > 0 && upperViewerCountry
        ? allowedCountries.includes(upperViewerCountry)
        : true;
    const eligibilityReason = countryEligible
      ? null
      : `Restricted to players in ${allowedCountries.join(', ')}`;
    const hasInviteCode = Boolean(createdMeta.inviteCode && String(createdMeta.inviteCode).trim());
    const reservationTimeoutSec = Math.min(
      3600,
      Math.max(
        60,
        Math.round(Number(createdMeta.reservationTimeoutSec ?? cfg.reservationTimeoutSec) || cfg.reservationTimeoutSec)
      )
    );
    const autoRenew = createdMeta.autoRenew !== undefined ? Boolean(createdMeta.autoRenew) : true;
    const drawRules = buildDefaultDrawRules(createdMeta);

    const roundActiveHolds = allActiveReservations.filter(
      (r) => r.cardId === cardId && r.roundNumber === roundNumber
    );
    const holdBySlot = new Map<number, ActiveReservationRecord>();
    for (const h of roundActiveHolds) {
      holdBySlot.set(h.slotNumber, h);
    }

    if (isMega) {
      const entryPriceNgn = Number(createdMeta.entryPriceNgn ?? cardRow.price ?? MEGA_JACKPOT_SPEC.entryPriceNgn);
      const totalSlots = MEGA_JACKPOT_SPEC.totalNumbers;
      const counter = allCounters.find(
        (c) => String(c.cardid) === cardId && Number(c.roundnumber) === roundNumber
      );
      const roundRes = allMegaReservations.filter(
        (r) =>
          String(r.cardid) === cardId &&
          Number(r.roundnumber) === roundNumber &&
          String(r.status) === 'purchased'
      );
      const reservedCount = holdBySlot.size;
      const filledSlots = Math.max(Number(counter?.filledcount ?? 0), roundRes.length);
      const myPurchasedSet = new Set(
        currentUserId
          ? roundRes.filter((r) => String(r.userid) === currentUserId).map((r) => Number(r.number))
          : []
      );
      const myNumbers = currentUserId
        ? roundRes
            .filter((r) => String(r.userid) === currentUserId)
            .sort((a, b) => Number(a.number) - Number(b.number))
            .map((r) => ({
              slotNumber: Number(r.number),
              symbol: '🎟️',
              purchasedAt: r.createdat ? String(r.createdat) : null,
            }))
        : [];
      const myReservedNumbers = currentUserId
        ? roundActiveHolds
            .filter((h) => h.userId === currentUserId && !myPurchasedSet.has(h.slotNumber))
            .sort((a, b) => a.slotNumber - b.slotNumber)
            .map((h) => ({
              slotNumber: h.slotNumber,
              reservedUntil: h.expiresAt,
              quoteId: h.quoteId,
            }))
        : [];

      if (!options.skipSecretEnsure) {
        await ensureMegaSecretForRound(cardId, roundNumber).catch(() => null);
      }

      const grossPoolNgn = entryPriceNgn * totalSlots;
      const megaFirstPrizeNgn = cfg.megaFirstPrizeNgn;
      const megaSecondPrizeNgn = cfg.megaSecondPrizeNgn;
      const prizePoolNgn = megaFirstPrizeNgn + megaSecondPrizeNgn;
      const firstPrizeDisplay = convertFromNgn(megaFirstPrizeNgn, displayCurrency, fx);
      const secondPrizeDisplay = convertFromNgn(megaSecondPrizeNgn, displayCurrency, fx);
      const entryPriceDisplay = convertFromNgn(entryPriceNgn, displayCurrency, fx);
      const prizePoolDisplay = convertFromNgn(prizePoolNgn, displayCurrency, fx);
      const lexusPrize = buildLexusPrizeInfo(cfg, displayCurrency, fx);
      const megaBaseSpec = buildDefaultPrizeSpec({
        prizeType: 'cash',
        title: String(cardRow.title || MEGA_JACKPOT_SPEC.title),
        prizePoolNgn: prizePoolNgn + cfg.lexusMarketValueNgn,
        createdMeta,
      });
      const megaFinancials = calculateCardFinancials({
        numberCount: totalSlots,
        pricePerNumberNgn: entryPriceNgn,
        winnerPayoutNgn: prizePoolNgn + cfg.lexusMarketValueNgn,
        payoutMode: normalizePayoutMode(createdMeta.payoutMode || 'fixed_payout'),
        commissionBps: cfg.commissionBps,
      });
      const megaFinancialBreakdown = attachDisplayToCardFinancials(
        megaFinancials,
        displayCurrency,
        fx
      );

      const lastDraw = [...visibleCompletedDraws].sort((a, b) =>
        String(b.completedat || '').localeCompare(String(a.completedat || ''))
      )[0];
      const activeDrawId =
        runtimeOpening?.drawId ||
        (openCardDraw ? String(openCardDraw.id) : lastDraw ? String(lastDraw.id) : `${cardId}:mega:round:${roundNumber}`);
      const lastMegaEvent = lastDraw
        ? allEvents.find(
            (e) =>
              String(e.drawid || '') === String(lastDraw.id) &&
              String(e.eventtype || '') === 'mega_winners_revealed'
          )
        : undefined;
      const megaMeta = (lastMegaEvent?.eventdata as Record<string, unknown> | undefined) || {};

      return finalizeCardForViewer({
        id: cardId,
        cardType: 'mega_jackpot' as const,
        showcaseStyle,
        gameType: String(createdMeta.gameType || 'mega_jackpot'),
        canonicalCurrency: 'NGN' as const,
        isLegacyUsd: false,
        cardNumber,
        emoji,
        title: String(cardRow.title || MEGA_JACKPOT_SPEC.title),
        entryPrice: entryPriceDisplay.displayAmount,
        entryPriceNgn,
        entryPriceDisplay,
        prizePool: prizePoolDisplay.displayAmount,
        prizePoolNgn,
        prizePoolDisplay,
        prizeType: 'cash' as const,
        imageUrl: megaBaseSpec.imageUrl || null,
        coverImage: megaBaseSpec.imageUrl || null,
        thumbnail: megaBaseSpec.imageUrl || null,
        prizeImages: megaBaseSpec.images || [],
        prizeSpec: {
          ...megaBaseSpec,
          estimatedLocalValue: convertFromNgn(megaBaseSpec.estimatedValueNgn, displayCurrency, fx),
        },
        drawRules,
        reservationTimeoutSec,
        autoRenew,
        visibility,
        allowedCountries,
        countryEligible,
        eligibilityReason,
        hasInviteCode,
        ...(includeOwnerSecrets ? { inviteCode: hasInviteCode ? String(createdMeta.inviteCode) : null } : {}),
        ...(includeOwnerSecrets
          ? {
              platformShare: Number(createdMeta.platformShare ?? megaFinancials.platformShareNgn ?? 0),
              ownerShare: Number(createdMeta.ownerShare ?? 0),
            }
          : {}),
        winnersCount: 3,
        prizeAmountsNgn: [megaFirstPrizeNgn, megaSecondPrizeNgn, cfg.lexusMarketValueNgn],
        prizeAmountsDisplay: [firstPrizeDisplay, secondPrizeDisplay, lexusPrize.estimatedLocalValue],
        payoutMode: megaFinancials.payoutMode,
        grossPoolNgn: megaFinancials.totalCollectedNgn,
        commissionBps: megaFinancials.effectiveCommissionBps,
        commissionPercent: megaFinancials.platformSharePercent,
        platformDeductionNgn: megaFinancials.platformShareNgn,
        platformDeductionDisplay: convertFromNgn(
          megaFinancials.platformShareNgn,
          displayCurrency,
          fx
        ),
        financialBreakdown: megaFinancialBreakdown,
        // Server-authoritative flag: the public card page must only render the
        // owner revenue-share panel when the API actually granted access.
        viewerCanViewFinancials: includeOwnerSecrets,
        totalSlots,
        isPaginated: true,
        filledSlots,
        reservedCount,
        status: normalizedStatus,
        roundNumber,
        activeDrawId,
        activeDrawKey: `${cardId}:mega:round:${roundNumber}`,
        openingState: getOpeningStatePublic(cardId),
        // Scalability: never send 600,000 slots inside card list/detail payload; fetch via /cards/:id/numbers
        slots: [],
        myNumbers,
        myNumbersCount: myNumbers.length,
        myReservedNumbers,
        winnerHidden: true,
        winnerUsername: null,
        winningSlot: null,
        winningNumber: null,
        winningSymbol: null,
        megaPrizes: {
          firstPrizeNgn: megaFirstPrizeNgn,
          firstPrizeDisplay,
          secondPrizeNgn: megaSecondPrizeNgn,
          secondPrizeDisplay,
          thirdPrizeVehicle: lexusPrize,
        },
        lastCompletedDraw: lastDraw
          ? {
              drawId: String(lastDraw.id),
              cardId,
              roundNumber: Number(megaMeta.roundNumber ?? Math.max(1, roundNumber - 1)),
              winningNumber: Number(lastDraw.winningnumber ?? 1),
              winningSymbol: '🏆',
              winnerUsername: String(
                (Array.isArray(megaMeta.awards) && (megaMeta.awards[0] as Record<string, unknown>)?.winnerUsername) ||
                  'Mega Winner'
              ),
              payoutAmount: firstPrizeDisplay.displayAmount,
              payoutNgn: megaFirstPrizeNgn,
              payoutDisplay: firstPrizeDisplay,
              awards: Array.isArray(megaMeta.awards) ? megaMeta.awards : [],
              settledAt: String(lastDraw.completedat || ''),
            }
          : null,
        watchersCount: uniqueWatcherIds.size,
        isWatching: Boolean(currentUserId && uniqueWatcherIds.has(currentUserId)),
        onlineCount: getRoomOnlineCount(cardId),
      }, includeOwnerSecrets);
    }

    // Standard / Configurable N-slot card (10..600,000 slots, customizable prizes & rules)
    const configuredTotal = Number(createdMeta.totalSlots ?? cardRow.totalnumbers ?? cardRow.totalSlots ?? CARD_TOTAL_SLOTS);
    const totalSlots =
      Number.isFinite(configuredTotal) && configuredTotal >= 10 && configuredTotal <= 600000
        ? Math.trunc(configuredTotal)
        : CARD_TOTAL_SLOTS;
    const isPaginated = totalSlots > 100;
    const rawEntry = Number(createdMeta.entryPriceNgn ?? cardRow.price ?? 100);
    const configuredWinners = Number(createdMeta.winnersCount ?? 1);
    const winnersCount =
      Number.isFinite(configuredWinners) && configuredWinners >= 1 && configuredWinners <= 10
        ? Math.trunc(configuredWinners)
        : 1;

    const prizeType = normalizePrizeType(createdMeta.prizeType || 'cash');
    const rawPrizeAmounts = Array.isArray(createdMeta.prizeAmountsNgn)
      ? (createdMeta.prizeAmountsNgn as unknown[]).map(Number).filter((v) => Number.isFinite(v) && v >= 0)
      : [];

    const rawPrizeOverride =
      createdMeta.winnerPayoutNgn ??
      createdMeta.prizePoolNgn ??
      (rawPrizeAmounts.length > 0 ? rawPrizeAmounts.reduce((a, b) => a + b, 0) : null) ??
      (cardRow.prizeamount != null && Number(cardRow.prizeamount) > 0 ? Number(cardRow.prizeamount) : null);

    const rawCommissionBps =
      typeof createdMeta.commissionBps === 'number' && Number.isFinite(createdMeta.commissionBps)
        ? Math.max(0, Math.min(9500, Number(createdMeta.commissionBps)))
        : typeof createdMeta.commissionPercent === 'number' && Number.isFinite(createdMeta.commissionPercent)
          ? Math.max(0, Math.min(9500, Math.round(Number(createdMeta.commissionPercent) * 100)))
          : cfg.commissionBps;

    const payoutMode: PayoutMode = normalizePayoutMode(
      createdMeta.payoutMode ||
        (createdMeta.commissionBps != null || createdMeta.commissionPercent != null
          ? 'commission_percent'
          : rawPrizeOverride != null
            ? 'fixed_payout'
            : 'commission_percent')
    );

    const preliminaryFinancials = calculateCardFinancials({
      numberCount: totalSlots,
      pricePerNumberNgn: rawEntry,
      winnerPayoutNgn: rawPrizeOverride != null ? Number(rawPrizeOverride) : undefined,
      payoutMode,
      commissionBps: rawCommissionBps,
      prizeAmountsNgn: rawPrizeAmounts.length > 0 ? rawPrizeAmounts : undefined,
    });
    const rawPrize = preliminaryFinancials.winnerPayoutNgn;

    const prizeSpecBase = buildDefaultPrizeSpec({
      prizeType,
      title: String(createdMeta.title || cardRow.title || `Card #${cardNumber}`),
      prizePoolNgn: rawPrize,
      createdMeta,
    });
    const prizeValueForDisplayNgn =
      prizeType === 'cash' ? rawPrize : prizeSpecBase.estimatedValueNgn || rawPrize;

    const cardFinancials = calculateCardFinancials({
      numberCount: totalSlots,
      pricePerNumberNgn: rawEntry,
      winnerPayoutNgn: prizeValueForDisplayNgn,
      payoutMode,
      commissionBps: rawCommissionBps,
      prizeAmountsNgn: rawPrizeAmounts.length > 0 ? rawPrizeAmounts : undefined,
    });

    const prizeAmountsNgn =
      rawPrizeAmounts.length > 0
        ? rawPrizeAmounts
        : winnersCount === 1
          ? [prizeValueForDisplayNgn]
          : prizeType === 'cash'
            ? Array.from({ length: winnersCount }, (_, i) => {
                const weight = winnersCount - i;
                const totalWeight = (winnersCount * (winnersCount + 1)) / 2;
                return Number(((prizeValueForDisplayNgn * weight) / totalWeight).toFixed(2));
              })
            : [prizeValueForDisplayNgn, ...Array.from({ length: winnersCount - 1 }, () => 0)];

    if (!options.skipSecretEnsure) {
      await ensureRoundSecretOnFd53(cardId, roundNumber, null, totalSlots).catch(() => null);
    }

    const cardPurchases = allPurchases.filter((p) => {
      if (String(p.cardid || p.cardId) !== cardId) return false;
      if (lastCompletedMs > 0) {
        const pMs = Date.parse(String(p.createdat || p.createdAt || ''));
        return Number.isFinite(pMs) && pMs > lastCompletedMs;
      }
      return true;
    });

    const takenMap = new Map<number, Fd53Row>();
    for (const p of cardPurchases) {
      const slotNum = Number(p.number ?? p.slotNumber);
      if (Number.isInteger(slotNum) && slotNum >= 1 && slotNum <= totalSlots) {
        takenMap.set(slotNum, p);
      }
    }

    const myNumbers: Array<{ slotNumber: number; symbol: string; purchasedAt: string | null }> = [];
    const myReservedNumbers: Array<{ slotNumber: number; reservedUntil: string; quoteId: string }> = [];

    for (const [slotNum, purchased] of takenMap.entries()) {
      const ownerId = String(purchased.userid || purchased.ownerUserId || '');
      if (currentUserId && ownerId === currentUserId) {
        myNumbers.push({
          slotNumber: slotNum,
          symbol: getSymbolForNumber(slotNum),
          purchasedAt: String(purchased.createdat || purchased.purchasedAt || '') || null,
        });
      }
    }
    myNumbers.sort((a, b) => a.slotNumber - b.slotNumber);

    let reservedCount = 0;
    for (const [slotNum, hold] of holdBySlot.entries()) {
      if (takenMap.has(slotNum)) continue;
      reservedCount++;
      if (currentUserId && hold.userId === currentUserId) {
        myReservedNumbers.push({
          slotNumber: slotNum,
          reservedUntil: hold.expiresAt,
          quoteId: hold.quoteId,
        });
      }
    }
    myReservedNumbers.sort((a, b) => a.slotNumber - b.slotNumber);

    const slots = [];
    if (totalSlots <= 200 && !options.omitSlots) {
      for (let i = 1; i <= totalSlots; i++) {
        const symbol = getSymbolForNumber(i);
        const purchased = takenMap.get(i);
        const hold = !purchased ? holdBySlot.get(i) : undefined;

        if (purchased) {
          const ownerId = String(purchased.userid || purchased.ownerUserId || '');
          const isMine = Boolean(currentUserId && ownerId === currentUserId);
          const purchasedAt = String(purchased.createdat || purchased.purchasedAt || '');
          slots.push({
            slotNumber: i,
            symbol,
            status: 'purchased' as const,
            isTaken: true,
            isMine,
            isReserved: false,
            isReservedByMe: false,
            reservedUntil: null,
            ownerUserId: isMine ? ownerId : null,
            ownerUsername: isMine ? 'You' : null,
            purchasedAt: isMine ? purchasedAt : null,
          });
        } else if (hold) {
          const isReservedByMe = Boolean(currentUserId && hold.userId === currentUserId);
          slots.push({
            slotNumber: i,
            symbol,
            status: isReservedByMe ? ('reserved_by_you' as const) : ('reserved' as const),
            isTaken: true,
            isMine: isReservedByMe,
            isReserved: true,
            isReservedByMe,
            reservedUntil: hold.expiresAt,
            ownerUserId: isReservedByMe ? hold.userId : null,
            ownerUsername: isReservedByMe ? 'Reserved by you' : null,
            purchasedAt: null,
          });
        } else {
          slots.push({
            slotNumber: i,
            symbol,
            status: 'available' as const,
            isTaken: false,
            isMine: false,
            isReserved: false,
            isReservedByMe: false,
            reservedUntil: null,
            ownerUserId: null,
            ownerUsername: null,
            purchasedAt: null,
          });
        }
      }
    }

    const grossPoolNgn = cardFinancials.totalCollectedNgn;
    const platformDeductionNgn = cardFinancials.platformShareNgn;

    const entryPriceDisplay: MoneyDisplay = isLegacyUsd
      ? {
          canonicalCurrency: 'NGN',
          canonicalAmount: rawEntry,
          displayCurrency: 'USD',
          displayAmount: rawEntry,
          currencySymbol: '$',
          formatted: `$${rawEntry.toFixed(2)} USD (Legacy)`,
          formattedCanonical: `$${rawEntry.toFixed(2)} USD`,
          fxRate: 1,
          fxProvider: 'legacy_usd',
          fxFetchedAt: String(cardRow.createdat || new Date().toISOString()),
        }
      : convertFromNgn(rawEntry, displayCurrency, fx);

    const prizePoolDisplay: MoneyDisplay = isLegacyUsd
      ? {
          canonicalCurrency: 'NGN',
          canonicalAmount: prizeValueForDisplayNgn,
          displayCurrency: 'USD',
          displayAmount: prizeValueForDisplayNgn,
          currencySymbol: '$',
          formatted: `$${prizeValueForDisplayNgn.toFixed(2)} USD (Legacy)`,
          formattedCanonical: `$${prizeValueForDisplayNgn.toFixed(2)} USD`,
          fxRate: 1,
          fxProvider: 'legacy_usd',
          fxFetchedAt: String(cardRow.createdat || new Date().toISOString()),
        }
      : convertFromNgn(prizeValueForDisplayNgn, displayCurrency, fx);

    const prizeAmountsDisplay = isLegacyUsd
      ? [prizePoolDisplay]
      : prizeAmountsNgn.map((amt) => convertFromNgn(amt, displayCurrency, fx));

    const platformDeductionDisplay = isLegacyUsd
      ? prizePoolDisplay
      : convertFromNgn(platformDeductionNgn, displayCurrency, fx);

    const financialBreakdown = attachDisplayToCardFinancials(
      cardFinancials,
      displayCurrency,
      fx,
      isLegacyUsd
        ? {
            entryPriceUsd: rawEntry,
            prizePoolUsd: prizeValueForDisplayNgn,
            createdAt: String(cardRow.createdat || new Date().toISOString()),
          }
        : undefined
    );

    const lastDraw = [...visibleCompletedDraws].sort((a, b) =>
      String(b.completedat || b.settledAt || '').localeCompare(
        String(a.completedat || a.settledAt || '')
      )
    )[0];
    const activeDrawId =
      runtimeOpening?.drawId ||
      (openCardDraw ? String(openCardDraw.id) : lastDraw ? String(lastDraw.id) : `${cardId}:round:${roundNumber}`);

    const lastDrawEvent = lastDraw
      ? allEvents.find(
          (e) =>
            String(e.drawid || '') === String(lastDraw.id) &&
            String(e.eventtype || '') === 'winner_revealed'
        )
      : undefined;
    const lastDrawMeta = (lastDrawEvent?.eventdata as Record<string, unknown> | undefined) || {};

    const lastCompletedDraw = lastDraw
      ? (() => {
          const winNum = Number(lastDraw.winningnumber ?? lastDraw.winningSlot ?? 1);
          const winPayoutRaw = Number(lastDrawMeta.payoutAmount ?? prizeValueForDisplayNgn);
          const payoutDisp = isLegacyUsd
            ? prizePoolDisplay
            : convertFromNgn(winPayoutRaw, displayCurrency, fx);
          return {
            drawId: String(lastDraw.id),
            cardId,
            roundNumber: Number(lastDrawMeta.roundNumber ?? Math.max(1, roundNumber - 1)),
            winningNumber: winNum,
            winningSymbol: String(lastDrawMeta.winningSymbol || getSymbolForNumber(winNum)),
            winnerUsername: String(
              lastDrawMeta.winnerUsername || lastDraw.winnerusername || lastDraw.winnerid || 'Winner'
            ),
            payoutAmount: payoutDisp.displayAmount,
            payoutNgn: winPayoutRaw,
            payoutDisplay: payoutDisp,
            awards: Array.isArray(lastDrawMeta.awards) ? lastDrawMeta.awards : undefined,
            settledAt: String(lastDraw.completedat || lastDraw.startedat || lastDraw.createdAt || ''),
          };
        })()
      : null;

    return finalizeCardForViewer({
      id: cardId,
      cardType: 'standard' as const,
      showcaseStyle,
      gameType: String(createdMeta.gameType || 'standard_100'),
      canonicalCurrency: isLegacyUsd ? ('USD' as const) : ('NGN' as const),
      isLegacyUsd,
      cardNumber,
      emoji,
      title: String(createdMeta.title || cardRow.title || `Card #${cardNumber}`),
      entryPrice: entryPriceDisplay.displayAmount,
      entryPriceNgn: rawEntry,
      entryPriceDisplay,
      prizePool: prizePoolDisplay.displayAmount,
      prizePoolNgn: prizeValueForDisplayNgn,
      prizePoolDisplay,
      prizeType,
      imageUrl: prizeSpecBase.imageUrl || prizeSpecBase.images?.[0]?.imageUrl || null,
      coverImage: prizeSpecBase.imageUrl || prizeSpecBase.images?.[0]?.imageUrl || null,
      thumbnail: prizeSpecBase.imageUrl || prizeSpecBase.images?.[0]?.imageUrl || null,
      prizeImages: prizeSpecBase.images || [],
      prizeSpec: {
        ...prizeSpecBase,
        estimatedLocalValue: prizePoolDisplay,
      },
      drawRules,
      reservationTimeoutSec,
      autoRenew,
      visibility,
      allowedCountries,
      countryEligible,
      eligibilityReason,
      hasInviteCode,
      ...(includeOwnerSecrets ? { inviteCode: hasInviteCode ? String(createdMeta.inviteCode) : null } : {}),
      ...(includeOwnerSecrets
        ? {
            platformShare: Number(createdMeta.platformShare ?? cardFinancials.platformShareNgn ?? 0),
            ownerShare: Number(createdMeta.ownerShare ?? 0),
          }
        : {}),
      winnersCount,
      prizeAmountsNgn,
      prizeAmountsDisplay,
      payoutMode: cardFinancials.payoutMode,
      grossPoolNgn,
      commissionBps: cardFinancials.effectiveCommissionBps,
      commissionPercent: cardFinancials.platformSharePercent,
      platformDeductionNgn,
      platformDeductionDisplay,
      financialBreakdown,
      viewerCanViewFinancials: includeOwnerSecrets,
      totalSlots,
      isPaginated,
      filledSlots: takenMap.size,
      reservedCount,
      status: normalizedStatus,
      roundNumber,
      activeDrawId,
      activeDrawKey: `${cardId}:round:${roundNumber}`,
      openingState: getOpeningStatePublic(cardId),
      slots,
      myNumbers,
      myNumbersCount: myNumbers.length,
      myReservedNumbers,
      winnerHidden: true,
      winnerUsername: null,
      winningSlot: null,
      winningNumber: null,
      winningSymbol: null,
      lastCompletedDraw,
      watchersCount: uniqueWatcherIds.size,
      isWatching: Boolean(currentUserId && uniqueWatcherIds.has(currentUserId)),
      onlineCount: getRoomOnlineCount(cardId),
    }, includeOwnerSecrets);
  }

  async function buildWalletSummary(
    userId: string,
    displayCurrency: string,
    fx: FxRateBundle,
    _bearerToken?: string,
    profileId?: string
  ) {
    await runOptionAMigrationIfNeeded().catch(() => null);
    const paymentService = getPaymentService();
    const [cfg, txItems, ledgerItems] = await Promise.all([
      getOrInitPlatformConfig(),
      paymentService.listWalletTransactions(userId),
      paymentService.listLedgerEntries(userId),
    ]);
    const txRes = { items: txItems };
    const ledgerRes = { items: ledgerItems };

    const primaryProfileId = `prof_${userId}`;
    const targetProfileId = (profileId || '').trim();
    const isPrimaryProfile = !targetProfileId || targetProfileId === primaryProfileId;
    const matchesProfile = (l: { metadata?: Record<string, unknown> }) => {
      const meta = (l.metadata as Record<string, unknown> | undefined) || {};
      const rowProf = meta.profileId ? String(meta.profileId) : '';
      if (isPrimaryProfile) return !rowProf || rowProf === primaryProfileId;
      return rowProf === targetProfileId;
    };

    const userLedgerNgn = ledgerRes.items.filter(
      (l) =>
        String(l.userid) === userId &&
        String(l.canonicalcurrency).toUpperCase() === 'NGN' &&
        matchesProfile(l)
    );
    const userLedgerLegacyUsd = isPrimaryProfile
      ? ledgerRes.items.filter(
          (l) => String(l.userid) === userId && String(l.entrytype) === 'legacy_usd_tag'
        )
      : [];
    const taggedLegacyTxIds = new Set(userLedgerLegacyUsd.map((l) => String(l.txid)));
    const ledgerTxIds = new Set(
      ledgerRes.items.filter((l) => String(l.userid) === userId).map((l) => String(l.txid))
    );

    // Compute canonical NGN balance from NGN ledger_entries (and only post-migration NGN wallet_transactions lacking ledger rows on primary profile)
    let canonicalBalanceNgn = 0;
    for (const l of userLedgerNgn) {
      const et = String(l.entrytype || '').toLowerCase();
      const amt = Number(l.canonicalamount || 0);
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
        canonicalBalanceNgn += amt;
      } else if (
        et === 'purchase' ||
        et === 'withdraw' ||
        et === 'debit' ||
        et === 'deposit_reversal' ||
        et === 'reversal'
      ) {
        canonicalBalanceNgn -= amt;
      }
    }

    const migratedAtMs = cfg.migratedAt ? Date.parse(cfg.migratedAt) : 0;
    const userWalletRows = isPrimaryProfile
      ? txRes.items.filter((t) => String(t.userid || '') === userId)
      : [];
    for (const t of userWalletRows) {
      if (taggedLegacyTxIds.has(t.id) || ledgerTxIds.has(t.id)) continue;
      if (!cfg.migrationCompleted || !migratedAtMs) continue;
      const createdMs = Date.parse(String(t.createdat || ''));
      if (!Number.isFinite(createdMs) || createdMs < migratedAtMs) continue;
      const type = String(t.type || '').toLowerCase();
      const amt = Number(t.amount || 0);
      if (
        type === 'deposit' ||
        type === 'payout' ||
        type === 'credit' ||
        type === 'withdraw_reversal' ||
        type === 'refund' ||
        type === 'referral_commission' ||
        type === 'referral_bonus'
      ) {
        canonicalBalanceNgn += amt;
      } else if (
        type === 'purchase' ||
        type === 'withdraw' ||
        type === 'debit' ||
        type === 'deposit_reversal' ||
        type === 'reversal'
      ) {
        canonicalBalanceNgn -= amt;
      }
    }

    canonicalBalanceNgn = Number(Math.max(0, canonicalBalanceNgn).toFixed(2));
    const balanceDisplay = convertFromNgn(canonicalBalanceNgn, displayCurrency, fx);

    const ngnTxs = userLedgerNgn.map((l) => {
      const canonicalAmountNgn = Number(l.canonicalamount || 0);
      const disp = convertFromNgn(canonicalAmountNgn, displayCurrency, fx);
      const et = String(l.entrytype || 'deposit');
      const meta = (l.metadata as Record<string, unknown> | undefined) || {};
      return {
        id: String(l.id),
        type: et === 'fx_migration_credit' ? 'deposit' : et,
        entryType: et,
        amount: disp.displayAmount,
        canonicalCurrency: 'NGN' as const,
        canonicalAmountNgn,
        displayCurrency: disp.displayCurrency,
        formattedAmount: disp.formatted,
        originalCurrency: l.displaycurrency ? String(l.displaycurrency) : 'NGN',
        originalAmount: l.displayamount !== undefined ? Number(l.displayamount) : canonicalAmountNgn,
        fxRate: l.fxrate ? Number(l.fxrate) : 1,
        status: 'completed',
        isLegacyUsd: false,
        description:
          et === 'fx_migration_credit'
            ? `USD → NGN Migration Credit (1 USD = ₦${Number(l.fxrate || 0).toFixed(2)})`
            : String(meta.description || `${et} · ₦${canonicalAmountNgn.toLocaleString('en-US')}`),
        createdAt: String(l.createdat || new Date().toISOString()),
      };
    });

    const legacyTxs = userLedgerLegacyUsd.map((l) => {
      const amtUsd = Number(l.canonicalamount || 0);
      const meta = (l.metadata as Record<string, unknown> | undefined) || {};
      const origType = String(meta.originalType || 'deposit');
      return {
        id: String(l.id),
        type: origType,
        entryType: 'legacy_usd_tag',
        amount: amtUsd,
        canonicalCurrency: 'USD' as const,
        canonicalAmountNgn: 0,
        displayCurrency: 'USD',
        formattedAmount: `$${amtUsd.toFixed(2)} USD (Legacy)`,
        originalCurrency: 'USD',
        originalAmount: amtUsd,
        fxRate: 1,
        status: String(meta.status || 'completed'),
        isLegacyUsd: true,
        description: `Historical USD ${origType} (preserved)`,
        createdAt: String(l.createdat || new Date().toISOString()),
      };
    });

    const fallbackWalletTxs = userWalletRows
      .filter((t) => {
        if (taggedLegacyTxIds.has(t.id) || ledgerTxIds.has(t.id)) return false;
        if (!cfg.migrationCompleted || !migratedAtMs) return false;
        const createdMs = Date.parse(String(t.createdat || ''));
        return Number.isFinite(createdMs) && createdMs >= migratedAtMs;
      })
      .map((t) => {
        const canonicalAmountNgn = Number(t.amount || 0);
        const disp = convertFromNgn(canonicalAmountNgn, displayCurrency, fx);
        const type = String(t.type || 'deposit').toLowerCase();
        return {
          id: String(t.id),
          type,
          entryType: type,
          amount: disp.displayAmount,
          canonicalCurrency: 'NGN' as const,
          canonicalAmountNgn,
          displayCurrency: disp.displayCurrency,
          formattedAmount: disp.formatted,
          originalCurrency: 'NGN',
          originalAmount: canonicalAmountNgn,
          fxRate: 1,
          status: String(t.status || 'completed'),
          isLegacyUsd: false,
          description: `${type.replace(/_/g, ' ')} · ₦${canonicalAmountNgn.toLocaleString('en-US')}`,
          createdAt: String(t.createdat || new Date().toISOString()),
        };
      });

    const combinedTxs = [...ngnTxs, ...fallbackWalletTxs, ...legacyTxs]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 50);

    return {
      balance: balanceDisplay.displayAmount,
      currency: balanceDisplay.displayCurrency,
      currencySymbol: balanceDisplay.currencySymbol,
      formattedBalance: balanceDisplay.formatted,
      canonicalCurrency: 'NGN' as const,
      canonicalBalanceNgn,
      balanceDisplay,
      fxRate: fx.rates[displayCurrency] || 1,
      fxProvider: fx.provider,
      fxFetchedAt: fx.fetchedAt,
      transactions: combinedTxs,
    };
  }

  async function recordWatcherOnFd53(
    cardId: string,
    userId: string,
    username: string,
    roundNumber: number
  ) {
    await ensureNyvoraTablesOnFd53();
    const watchersRes = await fd53ListRows('card_watchers', undefined, 500);
    const alreadyWatching = watchersRes.items.some(
      (w) => String(w.cardid) === cardId && String(w.userid) === userId
    );
    if (!alreadyWatching) {
      await fd53InsertRow('card_watchers', {
        cardid: cardId,
        userid: userId,
        username,
        roundnumber: roundNumber,
        createdat: new Date().toISOString(),
      });
    }
  }

  async function settleRoundOnFd53(
    cardRow: Fd53Row,
    cardIndex: number,
    roundNumber: number,
    bearerToken: string,
    triggerUserId: string,
    displayCurrency: string,
    options?: { deferAnnouncementAndRenew?: boolean }
  ) {
    const cardId = String(cardRow.id);
    const stdLockKey = `${cardId}:${roundNumber}`;
    if (inFlightStandardSettlements.has(stdLockKey)) {
      throw new Error('Round settlement already in progress');
    }
    inFlightStandardSettlements.add(stdLockKey);

    try {
      const [cfg, fx, purchasesRes, drawsRes, watchersRes, usersRes, eventsRes, ledgerRes, configsRes] =
        await Promise.all([
          getOrInitPlatformConfig(),
          getFxRates(),
          fd53ListRows('purchases', undefined, 20000),
          fd53ListRows('draws', undefined, 200),
          fd53ListRows('card_watchers', undefined, 500),
          fd53ListRows('users', undefined, 1000),
          fd53ListRows('draw_events', undefined, 400),
          getPaymentService().listLedgerEntries().then((items) => ({ ok: true, items })),
          fd53ListRows('game_configs', undefined, 300),
        ]);

      const configMap = buildGameConfigMap(configsRes.items);
      const cardAllDrawIds = new Set(
        drawsRes.items.filter((d) => String(d.cardid || d.cardId) === cardId).map((d) => String(d.id))
      );
      const createdMeta = resolveCardCreatedMeta(eventsRes.items, cardId, cardAllDrawIds, configMap);
      const configuredTotal = Number(createdMeta.totalSlots ?? cardRow.totalnumbers ?? CARD_TOTAL_SLOTS);
      const totalSlots =
        Number.isFinite(configuredTotal) && configuredTotal >= 10 && configuredTotal <= 600000
          ? Math.trunc(configuredTotal)
          : CARD_TOTAL_SLOTS;
      const secret = await ensureRoundSecretOnFd53(cardId, roundNumber, null, totalSlots);

      const entryPriceNgn = Number(createdMeta.entryPriceNgn ?? cardRow.price ?? 100);
      const winnersCount = Math.min(10, Math.max(1, Number(createdMeta.winnersCount ?? 1)));
      const prizeType = normalizePrizeType(createdMeta.prizeType || 'cash');
      const autoRenew = createdMeta.autoRenew !== undefined ? Boolean(createdMeta.autoRenew) : true;
      const rawPrizeAmounts = Array.isArray(createdMeta.prizeAmountsNgn)
        ? (createdMeta.prizeAmountsNgn as unknown[]).map(Number).filter((v) => Number.isFinite(v) && v >= 0)
        : [];
      const configuredPrizeNgn = Number(
        createdMeta.prizePoolNgn ??
          (rawPrizeAmounts.length > 0 ? rawPrizeAmounts.reduce((a, b) => a + b, 0) : null) ??
          cardRow.prizeamount ??
          Number((entryPriceNgn * totalSlots * (1 - cfg.commissionBps / 10000)).toFixed(2))
      );
      const prizeSpec = buildDefaultPrizeSpec({
        prizeType,
        title: String(createdMeta.title || cardRow.title || 'Game Prize'),
        prizePoolNgn: configuredPrizeNgn,
        createdMeta,
      });
      const basePrizeSplits =
        rawPrizeAmounts.length > 0
          ? rawPrizeAmounts
          : winnersCount === 1
            ? [configuredPrizeNgn]
            : prizeType === 'cash'
              ? Array.from({ length: winnersCount }, (_, i) => {
                  const w = winnersCount - i;
                  const tw = (winnersCount * (winnersCount + 1)) / 2;
                  return Number(((configuredPrizeNgn * w) / tw).toFixed(2));
                })
              : [configuredPrizeNgn, ...Array.from({ length: winnersCount - 1 }, () => 0)];
      const cardNumber = Number(createdMeta.cardNumber ?? cardIndex + 1);
      const emoji = String(createdMeta.emoji || getSymbolForNumber(cardNumber));

      const completedDraws = drawsRes.items.filter(
        (d) =>
          String(d.cardid || d.cardId) === cardId &&
          String(d.status || '').toLowerCase() === 'completed'
      );
      const lastCompletedMs = getLastCompletedDrawTimestampMs(completedDraws);

      const roundSlots = purchasesRes.items.filter((s) => {
        if (String(s.cardid || s.cardId) !== cardId) return false;
        if (lastCompletedMs > 0) {
          const sMs = Date.parse(String(s.createdat || s.createdAt || ''));
          return Number.isFinite(sMs) && sMs > lastCompletedMs;
        }
        return true;
      });
      if (roundSlots.length === 0) {
        throw new Error('Cannot draw a round with zero purchased slots');
      }

      if (secret?.revealed) {
        throw new Error('Round secret already revealed and settled');
      }

      const grossRoundNgn = Number((entryPriceNgn * roundSlots.length).toFixed(2));
      const fullRoundCompleted = roundSlots.length >= totalSlots;
      const targetPayoutRatio =
        totalSlots > 0 && entryPriceNgn > 0 && configuredPrizeNgn > 0
          ? Math.min(1, configuredPrizeNgn / (entryPriceNgn * totalSlots))
          : 1 - cfg.commissionBps / 10000;
      const totalDistributableNgn =
        prizeType === 'cash'
          ? fullRoundCompleted
            ? configuredPrizeNgn
            : Number((grossRoundNgn * targetPayoutRatio).toFixed(2))
          : 0;
      const scaleFactor =
        prizeType === 'cash' && configuredPrizeNgn > 0 && !fullRoundCompleted
          ? totalDistributableNgn / configuredPrizeNgn
          : 1;

      // Pick up to winnersCount winners (1st winner anchored to pre-armed secret when owned)
      const effectiveWinnersCount = Math.min(winnersCount, roundSlots.length);
      const chosenRows: Fd53Row[] = [];
      const chosenSlotNums = new Set<number>();
      const chosenUsers = new Set<string>();

      const secretOwnedRow = secret
        ? roundSlots.find((s) => Number(s.number ?? s.slotNumber) === secret.winningNumber)
        : undefined;

      for (let i = 0; i < effectiveWinnersCount; i++) {
        let pick: Fd53Row | undefined;
        if (i === 0 && secretOwnedRow) {
          pick = secretOwnedRow;
        } else {
          const distinctUserCandidates = roundSlots.filter((s) => {
            const sn = Number(s.number ?? s.slotNumber);
            const uid = String(s.userid || s.ownerUserId || '');
            return !chosenSlotNums.has(sn) && !chosenUsers.has(uid);
          });
          const pool =
            distinctUserCandidates.length > 0
              ? distinctUserCandidates
              : roundSlots.filter((s) => !chosenSlotNums.has(Number(s.number ?? s.slotNumber)));
          if (pool.length > 0) {
            pick = pool[crypto.randomInt(0, pool.length)];
          }
        }
        if (pick) {
          const sn = Number(pick.number ?? pick.slotNumber);
          const uid = String(pick.userid || pick.ownerUserId || '');
          chosenSlotNums.add(sn);
          if (uid) chosenUsers.add(uid);
          chosenRows.push(pick);
        }
      }

      const primaryRow = chosenRows[0];
      const winningNumber = Number(
        primaryRow.number ?? primaryRow.slotNumber ?? secret?.winningNumber ?? 1
      );
      const winningSymbol = getSymbolForNumber(winningNumber);
      const winnerUserId = String(primaryRow.userid || primaryRow.ownerUserId);

      const resolveUsername = (uid: string) => {
        const userRowMatch = usersRes.items.find((u) => String(u.id) === uid);
        const watcherMatch = watchersRes.items.find((w) => String(w.userid || w.userId || '') === uid);
        return String(userRowMatch?.name || watcherMatch?.username || uid || 'Winner');
      };
      const winnerUsername = resolveUsername(winnerUserId);
      const payoutAmountNgn = totalDistributableNgn;
      const now = new Date().toISOString();

      const openDrawRow = drawsRes.items.find(
        (d) => String(d.cardid || d.cardId) === cardId && String(d.status || '').toLowerCase() !== 'completed'
      );

      let drawId = '';
      if (openDrawRow?.id) {
        const patchedDraw = await fd53PatchRow(
          'draws',
          String(openDrawRow.id),
          {
            winnerid: winnerUserId,
            winningnumber: winningNumber,
            status: 'completed',
            completedat: now,
          },
          bearerToken
        );
        if (patchedDraw.ok) drawId = String(openDrawRow.id);
      }

      if (!drawId) {
        const drawInsert = await fd53InsertRow(
          'draws',
          {
            cardid: cardId,
            winnerid: winnerUserId,
            winningnumber: winningNumber,
            status: 'completed',
            startedat: now,
            completedat: now,
          },
          bearerToken
        );
        const insertedDrawRow = unwrapFd53Row((drawInsert.data?.data as Fd53RawRow) || {});
        drawId = insertedDrawRow.id || `${cardId}_round_${roundNumber}`;
      }

      const existingIdemp = new Set(ledgerRes.items.map((l) => String(l.idempotencykey || '')));
      const awardsSummary: Array<{
        rank: number;
        winningNumber: number;
        winningSymbol: string;
        winnerUserId: string;
        winnerUsername: string;
        payoutAmountNgn: number;
        payoutDisplay: MoneyDisplay;
        isPhysicalPrize?: boolean;
        prizeType?: string;
        prizeTitle?: string;
      }> = [];

      const splitSum = basePrizeSplits.slice(0, chosenRows.length).reduce((a, b) => a + b, 0) || 1;
      for (let i = 0; i < chosenRows.length; i++) {
        const row = chosenRows[i];
        const rank = i + 1;
        const wNum = Number(row.number ?? row.slotNumber);
        const wSym = getSymbolForNumber(wNum);
        const wUid = String(row.userid || row.ownerUserId);
        const wName = resolveUsername(wUid);
        const isPhysicalRank1 = i === 0 && prizeType !== 'cash';

        if (isPhysicalRank1) {
          await fd53InsertRow('prize_awards', {
            drawid: drawId,
            cardid: cardId,
            roundnumber: roundNumber,
            rank,
            winningnumber: wNum,
            winneruserid: wUid,
            winnerusername: wName,
            prizetype: prizeType === 'car' ? 'vehicle' : prizeType,
            vehiclemodel: prizeSpec.title,
            vehiclecondition: prizeSpec.condition || '',
            vehiclemileage: prizeSpec.mileage || '',
            vehiclevin: prizeSpec.vin || '',
            vehiclevaluengn: prizeSpec.estimatedValueNgn || configuredPrizeNgn,
            cashamountngn: 0,
            payouttxid: `phys_${drawId}_rank_${rank}`,
            claimstatus: 'pending_kyc',
            createdat: now,
            updatedat: now,
          }).catch(() => {});

          awardsSummary.push({
            rank,
            winningNumber: wNum,
            winningSymbol: wSym,
            winnerUserId: wUid,
            winnerUsername: wName,
            payoutAmountNgn: 0,
            payoutDisplay: convertFromNgn(0, displayCurrency, fx),
            isPhysicalPrize: true,
            prizeType,
            prizeTitle: prizeSpec.title,
          });
          continue;
        }

        const rankPrizeNgn =
          prizeType === 'cash'
            ? chosenRows.length === 1
              ? payoutAmountNgn
              : Number(((basePrizeSplits[i] / splitSum) * payoutAmountNgn).toFixed(2))
            : Number(basePrizeSplits[i] || 0);
        const payoutIdempKey = i === 0 ? `std_payout_${drawId}` : `std_payout_${drawId}_rank_${rank}`;

        let payoutTxId = payoutIdempKey;
        if (rankPrizeNgn > 0 && !existingIdemp.has(payoutIdempKey)) {
          const paymentService = getPaymentService();
          const walletTx = await paymentService.insertWalletTransaction({
            userid: wUid,
            type: 'payout',
            amount: rankPrizeNgn,
            status: 'completed',
            createdat: now,
          });
          payoutTxId = walletTx.id || payoutIdempKey;

          const payoutDisp = convertFromNgn(rankPrizeNgn, displayCurrency, fx);
          await paymentService.insertLedgerEntry({
            txid: payoutTxId,
            userid: wUid,
            entrytype: 'payout',
            canonicalcurrency: 'NGN',
            canonicalamount: rankPrizeNgn,
            displaycurrency: payoutDisp.displayCurrency,
            displayamount: payoutDisp.displayAmount,
            fxrate: payoutDisp.fxRate,
            idempotencykey: payoutIdempKey,
            metadata: {
              cardId,
              drawId,
              roundNumber,
              rank,
              winningNumber: wNum,
              grossRoundNgn,
              commissionDeductionNgn: Math.max(0, grossRoundNgn - payoutAmountNgn),
            },
            createdat: now,
          });
          existingIdemp.add(payoutIdempKey);

          // Deduct from owner platform withdrawal balance
          const ownerDeductKey = `owner_deduct_${payoutIdempKey}`;
          if (!existingIdemp.has(ownerDeductKey)) {
            await paymentService.insertLedgerEntry({
              txid: `deduct_${payoutTxId}`,
              userid: 'owner_platform_treasury',
              entrytype: 'owner_winner_payout_deduction',
              canonicalcurrency: 'NGN',
              canonicalamount: -rankPrizeNgn,
              displaycurrency: payoutDisp.displayCurrency,
              displayamount: -payoutDisp.displayAmount,
              fxrate: payoutDisp.fxRate,
              idempotencykey: ownerDeductKey,
              metadata: {
                cardId,
                drawId,
                roundNumber,
                rank,
                winningNumber: wNum,
                winnerUserId: wUid,
                description: `Winner payout deduction from owner balance for ${String(cardRow.title || 'Card')} Round #${roundNumber} Rank #${rank}`,
              },
              createdat: now,
            });
            existingIdemp.add(ownerDeductKey);

            await writeAuditLog({
              eventType: 'payout',
              actorUserId: triggerUserId,
              cardId,
              roundNumber,
              slotNumbers: [wNum],
              details: {
                action: 'owner_winner_payout_deducted',
                rank,
                winnerUserId: wUid,
                deductionAmountNgn: rankPrizeNgn,
                drawId,
              },
            });
          }

          await processReferralCommissionForWinner({
            winnerUserId: wUid,
            prizeAmountNgn: rankPrizeNgn,
            cardId,
            roundNumber,
            bearerToken,
            fx,
          }).catch(() => {});
        }

        if (winnersCount > 1 || prizeType !== 'cash') {
          await fd53InsertRow('prize_awards', {
            drawid: drawId,
            cardid: cardId,
            roundnumber: roundNumber,
            rank,
            winningnumber: wNum,
            winneruserid: wUid,
            winnerusername: wName,
            prizetype: rankPrizeNgn > 0 ? 'cash' : prizeType,
            cashamountngn: rankPrizeNgn,
            payouttxid: payoutTxId,
            claimstatus: rankPrizeNgn > 0 ? 'approved' : 'pending_kyc',
            createdat: now,
            updatedat: now,
          }).catch(() => {});
        }

        awardsSummary.push({
          rank,
          winningNumber: wNum,
          winningSymbol: wSym,
          winnerUserId: wUid,
          winnerUsername: wName,
          payoutAmountNgn: rankPrizeNgn,
          payoutDisplay: convertFromNgn(rankPrizeNgn, displayCurrency, fx),
          isPhysicalPrize: false,
          prizeType: 'cash',
        });
      }

      if (secret?.id) {
        await fd53PatchRow('round_secrets', secret.id, {
          revealed: true,
          drawid: drawId,
          winningnumber: winningNumber,
          winningsymbol: winningSymbol,
          revealedat: now,
        }).catch(() => {});
      }

      const nextRound = roundNumber + 1;
      const totalCashDisbursedNgn = awardsSummary.reduce((acc, a) => acc + (a.isPhysicalPrize ? 0 : a.payoutAmountNgn), 0);

      await fd53InsertRow('draw_events', {
        drawid: drawId,
        eventtype: 'winner_revealed',
        eventdata: {
          cardId,
          drawId,
          cardNumber,
          emoji,
          roundNumber,
          winningNumber,
          winningSymbol,
          winnerUserId,
          winnerUsername,
          prizeType,
          prizeTitle: prizeSpec.title,
          payoutAmount: prizeType === 'cash' ? totalCashDisbursedNgn : prizeSpec.estimatedValueNgn,
          awards: awardsSummary.map((a) => ({
            rank: a.rank,
            winningNumber: a.winningNumber,
            winnerUserId: a.winnerUserId,
            winnerUsername: a.winnerUsername,
            cashAmountNgn: a.payoutAmountNgn,
            isPhysicalPrize: Boolean(a.isPhysicalPrize),
            prizeTitle: a.prizeTitle,
          })),
          canonicalCurrency: 'NGN',
          scaleFactor,
          settledAt: now,
        },
        createdat: now,
      }).catch(() => {});

      const participantIds = [
        ...new Set(roundSlots.map((s) => String(s.userid || s.ownerUserId || '')).filter(Boolean)),
      ];
      const watcherIds = [
        ...new Set(
          watchersRes.items
            .filter((w) => String(w.cardid || w.cardId) === cardId)
            .map((w) => String(w.userid || w.userId || ''))
            .filter(Boolean)
        ),
      ];
      const notifyRecipientIds = [...new Set([...participantIds, ...watcherIds])];
      const displayPrizeValueNgn = prizeType === 'cash' ? totalCashDisbursedNgn : prizeSpec.estimatedValueNgn;
      const payoutNgnFormatted = convertFromNgn(displayPrizeValueNgn, 'NGN', fx).formatted;
      const isMegaCard = Number(cardRow.totalnumbers ?? 0) === MEGA_JACKPOT_SPEC.totalNumbers || String(cardRow.title || '').includes('Mega Jackpot');
      const cardTitle = String(
        createdMeta.title || cardRow.title || (isMegaCard ? MEGA_JACKPOT_SPEC.title : `Card #${cardIndex + 1}`)
      );
      const roundSuffix = autoRenew ? `Round #${nextRound} will open shortly.` : 'Final round settled (auto-renew disabled).';
      const announcementText =
        prizeType !== 'cash'
          ? `🎉 Congratulations to our ${cardTitle} (Round #${roundNumber}) Winner: ${winnerUsername} on #${winningNumber} ${winningSymbol} — won ${prizeSpec.title} (est. ${payoutNgnFormatted})! ${roundSuffix}`
          : awardsSummary.length > 1
            ? `🎉 Congratulations to our ${cardTitle} (Round #${roundNumber}) Winners — ${awardsSummary
                .map(
                  (a) =>
                    `#${a.rank}: ${a.winnerUsername} (#${a.winningNumber} ${a.winningSymbol}, ${convertFromNgn(a.payoutAmountNgn, 'NGN', fx).formatted})`
                )
                .join(' · ')}! ${roundSuffix}`
            : `🎉 Congratulations to ${winnerUsername} (#${winningNumber} ${winningSymbol}) on winning ${cardTitle} Round #${roundNumber} (+${payoutNgnFormatted})! ${roundSuffix}`;

      let createdAnnouncementId: string = crypto.randomUUID();
      if (!options?.deferAnnouncementAndRenew) {
        let nextOpenDrawId: string | null = null;
        if (autoRenew) {
          await fd53PatchRow('game_cards', cardId, { status: 'active' }).catch(() => {});
          nextOpenDrawId = await ensureOpenDrawOnFd53(cardId, [], bearerToken).catch(() => null);
          await ensureRoundSecretOnFd53(cardId, nextRound, nextOpenDrawId, totalSlots).catch(() => null);
        } else {
          await fd53PatchRow('game_cards', cardId, { status: 'settled' }).catch(() => {});
        }

        for (const uid of notifyRecipientIds) {
          const myAward = awardsSummary.find((a) => a.winnerUserId === uid);
          const isWinner = Boolean(myAward);
          const isParticipant = participantIds.includes(uid);
          const myWinMsg = myAward?.isPhysicalPrize
            ? `Winning number #${myAward.winningNumber} ${myAward.winningSymbol} hit! You won ${prizeSpec.title} (est. ${payoutNgnFormatted}). Complete KYC & delivery verification.`
            : `Winning number #${myAward?.winningNumber ?? winningNumber} ${myAward?.winningSymbol ?? winningSymbol} hit! ${convertFromNgn(myAward?.payoutAmountNgn ?? 0, 'NGN', fx).formatted} credited to your NGN wallet.`;
          await fd53InsertRow(
            'notifications',
            {
              userid: uid,
              title: isWinner
                ? `🏆 You won Card ${cardNumber} ${emoji}!`
                : isParticipant
                  ? `Card ${cardNumber} ${emoji} Round #${roundNumber} Draw Result`
                  : `👀 Watched Card ${cardNumber} ${emoji} Draw Result`,
              message: isWinner
                ? myWinMsg
                : `Winning number #${winningNumber} ${winningSymbol} won by ${winnerUsername} (${prizeType === 'cash' ? payoutNgnFormatted : `${prizeSpec.title} · est. ${payoutNgnFormatted}`}).`,
              type: isWinner ? 'win' : isParticipant ? 'round' : 'watch_result',
              isread: false,
              createdat: now,
            },
            bearerToken
          ).catch(() => {});
        }

        createdAnnouncementId = await insertChatMessageSafe({
          cardId,
          cardName: cardTitle,
          drawId,
          roundNumber,
          userId: triggerUserId,
          username: 'Nyvora',
          avatarEmoji: winningSymbol,
          message: announcementText,
          messageType: 'round_event',
          createdAt: now,
          bearerToken,
        }).catch(() => createdAnnouncementId);

        if (autoRenew && nextOpenDrawId) {
          const welcomeText = `✨ Round #${nextRound} of ${cardTitle} is now live! Numbers 1–${totalSlots} are open. Winning number is secured and hidden.`;
          const welcomeAt = new Date().toISOString();
          const welcomeId = await insertChatMessageSafe({
            cardId,
            cardName: cardTitle,
            drawId: nextOpenDrawId,
            roundNumber: nextRound,
            userId: triggerUserId,
            username: 'Nyvora',
            avatarEmoji: '✨',
            message: welcomeText,
            messageType: 'round_event',
            createdAt: welcomeAt,
            bearerToken,
          }).catch(() => crypto.randomUUID());
          const welcomePayload = {
            id: welcomeId,
            cardId,
            cardName: cardTitle,
            drawId: nextOpenDrawId,
            roundNumber: nextRound,
            userId: 'system',
            username: 'Nyvora',
            avatarEmoji: '✨',
            message: welcomeText,
            messageType: 'round_event' as const,
            createdAt: welcomeAt,
          };
          broadcastRoom(cardId, 'chat:message', welcomePayload);
        }

        await callFd53('/realtime/publish', {
          method: 'POST',
          body: { channel: `card:${cardId}`, event: 'draw:revealed', payload: { drawId, cardId, roundNumber } },
          bearerToken,
        }).catch(() => {});
      }

      const payoutDisp = convertFromNgn(displayPrizeValueNgn, displayCurrency, fx);
      const drawResult = {
        drawId,
        cardId,
        cardNumber,
        emoji,
        cardName: cardTitle,
        roundNumber,
        nextRound,
        totalSlots,
        winningNumber,
        winningSymbol,
        winnerUsername,
        prizeType,
        prizeTitle: prizeSpec.title,
        prizeSpec,
        payoutAmount: payoutDisp.displayAmount,
        payoutNgn: displayPrizeValueNgn,
        payoutNgnFormatted,
        payoutDisplay: payoutDisp,
        awards: awardsSummary,
        autoRenew,
        participantIds,
        watcherIds,
        notifyRecipientIds,
        settledAt: now,
      };

      const announcement = {
        id: createdAnnouncementId,
        cardId,
        cardName: cardTitle,
        drawId,
        roundNumber,
        userId: 'system',
        username: 'Nyvora',
        avatarEmoji: winningSymbol,
        message: announcementText,
        messageType: 'round_event' as const,
        createdAt: now,
      };

      await writeAuditLog({
        eventType: 'payout',
        actorUserId: triggerUserId,
        cardId,
        roundNumber,
        slotNumbers: awardsSummary.map((a) => a.winningNumber),
        details: {
          drawId,
          prizeType,
          prizeTitle: prizeSpec.title,
          winnersCount: awardsSummary.length,
          totalCashDisbursedNgn,
          autoRenew,
          awards: awardsSummary.map((a) => ({
            rank: a.rank,
            winnerUserId: a.winnerUserId,
            winningNumber: a.winningNumber,
            payoutAmountNgn: a.payoutAmountNgn,
            isPhysicalPrize: Boolean(a.isPhysicalPrize),
          })),
        },
      });

      return {
        ...drawResult,
        winningSlot: winningNumber,
        notifiedUsersCount: options?.deferAnnouncementAndRenew ? 0 : notifyRecipientIds.length,
        announcementText,
        announcement,
      };
    } finally {
      inFlightStandardSettlements.delete(stdLockKey);
    }
  }

  async function rebuildSingleCardPayload(cardId: string, displayCurrency: string, userId: string | null = null) {
    const [cfg, fx, cardsRes, purchasesRes, drawsRes, watchersRes, eventsRes, countersRes, megaRes, reservationsRes, configsRes, prizeLibRes, prizeImgRes] =
      await Promise.all([
        getOrInitPlatformConfig(),
        getFxRates(),
        fd53ListRows('game_cards', undefined, 200),
        fd53ListRows('purchases', undefined, 20000),
        fd53ListRows('draws', undefined, 200),
        fd53ListRows('card_watchers', undefined, 500),
        fd53ListRows('draw_events', undefined, 400),
        fd53ListRows('mega_card_counters', undefined, 100),
        fd53ListRows('mega_reservations', undefined, 20000),
        fd53ListRows('slot_reservations', undefined, 5000),
        fd53ListRows('game_configs', undefined, 300),
        fd53ListRows('prize_library', undefined, 500),
        fd53ListRows('prize_images', undefined, 20000),
      ]);
    const idx = cardsRes.items.findIndex((c) => c.id === cardId);
    if (idx === -1) return null;
    const configMap = buildGameConfigMap(configsRes.items);
    const activeReservations = reservationsRes.ok
      ? parseActiveReservationsFromRows(reservationsRes.items, cardId)
      : [];
    return buildCardPayload(
      cardsRes.items[idx],
      idx,
      purchasesRes.items,
      drawsRes.items,
      watchersRes.items,
      eventsRes.items,
      countersRes.items,
      megaRes.items,
      cfg,
      fx,
      displayCurrency,
      userId,
      activeReservations,
      configMap,
      undefined,
      false,
      { prizeLibrary: prizeLibRes.items, prizeImages: prizeImgRes.items }
    );
  }

  async function executeAnimatedOpeningCycle(cardId: string) {
    const state = openingRuntime.get(cardId);
    if (!state) return;

    try {
      state.phase = 'ai_opening';
      const totalWinnersText = state.totalWinners > 1 ? `${state.totalWinners} winners` : 'the winner';

      await postNyvoraRoundChatMessage({
        cardId,
        cardTitle: state.cardTitle,
        drawId: state.drawId,
        roundNumber: state.roundNumber,
        avatarEmoji: '✨',
        message: `✨ Good luck to every player in ${state.cardTitle} (Round #${state.roundNumber})! Nyvora AI Opener is verifying the round seal and preparing to reveal ${totalWinnersText}...`,
        actorUserId: state.triggerUserId,
        bearerToken: state.bearerToken,
      });

      broadcastRoom(cardId, 'draw:opening_started', {
        cardId,
        roundNumber: state.roundNumber,
        drawId: state.drawId,
        phase: 'ai_opening',
        openingState: getOpeningStatePublic(cardId),
      });
      const aiCard = await rebuildSingleCardPayload(cardId, state.displayCurrency, state.triggerUserId).catch(() => null);
      if (aiCard) broadcastAll('card:updated', { cardId, card: aiCard });

      // Settle atomically on server while keeping full award identities hidden until each step
      const [cfg, fx, cardsRes] = await Promise.all([
        getOrInitPlatformConfig(),
        getFxRates(),
        fd53ListRows('game_cards', undefined, 200),
      ]);
      const cardIndex = cardsRes.items.findIndex((c) => c.id === cardId);
      const cardRow = cardIndex >= 0 ? cardsRes.items[cardIndex] : null;
      if (!cardRow) {
        openingRuntime.delete(cardId);
        return;
      }

      let awardsDesc: OpeningAwardPublic[] = [];
      let allWinnerNums: number[] = [];
      let notifyIds: string[] = [];
      let participantIds: string[] = [];
      let congratsText = '';
      let drawIdResolved = state.drawId;
      let nextRound = state.roundNumber + 1;
      let autoRenew = state.autoRenew;
      let settledBundle: Record<string, unknown> = {};

      if (state.isMega) {
        const megaSettled = await settleMegaRoundOnFd53({
          cardId,
          roundNumber: state.roundNumber,
          bearerToken: state.bearerToken,
          triggerUserId: state.triggerUserId,
          displayCurrency: state.displayCurrency,
          deferAnnouncementAndRenew: true,
        });
        drawIdResolved = megaSettled.drawId;
        state.drawId = drawIdResolved;
        nextRound = megaSettled.nextRound;
        autoRenew = megaSettled.autoRenew;
        allWinnerNums = megaSettled.winningNumbersUsed;
        notifyIds = megaSettled.notifyIds;
        participantIds = megaSettled.distinctParticipants;
        congratsText = megaSettled.announcementText;
        awardsDesc = megaSettled.awards
          .map((a) => ({
            rank: a.rank,
            winningNumber: a.winningNumber,
            winningSymbol: '🏆',
            winnerUserId: a.winnerUserId,
            winnerUsername: a.winnerUsername,
            prizeType: a.prizeType,
            cashAmountNgn: a.cashAmountNgn,
            payoutDisplay: a.cashDisplay || a.vehicleEstimatedDisplay,
            vehicleModel: a.vehicleModel,
            vehicleCondition: a.vehicleCondition,
            isPhysicalPrize: a.prizeType === 'vehicle',
          }))
          .sort((a, b) => b.rank - a.rank);
        settledBundle = {
          drawId: megaSettled.drawId,
          cardId,
          cardType: 'mega_jackpot',
          roundNumber: megaSettled.roundNumber,
          awards: megaSettled.awards,
          settledAt: megaSettled.settledAt,
        };
      } else {
        const stdSettled = await settleRoundOnFd53(
          cardRow,
          Math.max(0, cardIndex),
          state.roundNumber,
          state.bearerToken,
          state.triggerUserId,
          state.displayCurrency,
          { deferAnnouncementAndRenew: true }
        );
        drawIdResolved = stdSettled.drawId;
        state.drawId = drawIdResolved;
        nextRound = stdSettled.nextRound;
        autoRenew = stdSettled.autoRenew;
        allWinnerNums = stdSettled.awards.map((a) => a.winningNumber);
        notifyIds = stdSettled.notifyRecipientIds;
        participantIds = stdSettled.participantIds;
        congratsText = stdSettled.announcementText;
        awardsDesc = stdSettled.awards
          .map((a) => ({
            rank: a.rank,
            winningNumber: a.winningNumber,
            winningSymbol: a.winningSymbol,
            winnerUserId: a.winnerUserId,
            winnerUsername: a.winnerUsername,
            prizeType: a.prizeType || stdSettled.prizeType,
            prizeTitle: a.prizeTitle || stdSettled.prizeTitle,
            cashAmountNgn: a.payoutAmountNgn,
            payoutDisplay: a.payoutDisplay,
            isPhysicalPrize: a.isPhysicalPrize,
          }))
          .sort((a, b) => b.rank - a.rank);
        settledBundle = {
          drawId: stdSettled.drawId,
          cardId,
          roundNumber: stdSettled.roundNumber,
          winningNumber: stdSettled.winningNumber,
          winningSymbol: stdSettled.winningSymbol,
          winnerUsername: stdSettled.winnerUsername,
          payoutAmount: stdSettled.payoutAmount,
          payoutNgn: stdSettled.payoutNgn,
          payoutDisplay: stdSettled.payoutDisplay,
          awards: stdSettled.awards,
          settledAt: stdSettled.settledAt,
        };
      }

      state.fullAwardsServerOnly = awardsDesc;
      state.totalWinners = awardsDesc.length;
      state.revealOrder = awardsDesc.map((a) => a.rank); // e.g., [3, 2, 1] or [2, 1] or [1]

      // AI-style suspense animation pause before revealing first rank (e.g. 3rd)
      await sleepMs(3500);

      state.phase = 'revealing';
      for (let i = 0; i < awardsDesc.length; i++) {
        const award = awardsDesc[i];
        if (!state.revealedRanks.includes(award.rank)) {
          state.revealedRanks.push(award.rank);
          state.revealedAwards.push(award);
        }
        const stepPublic = getOpeningStatePublic(cardId);
        broadcastRoom(cardId, 'draw:winner_step', {
          cardId,
          drawId: drawIdResolved,
          roundNumber: state.roundNumber,
          rank: award.rank,
          totalWinners: awardsDesc.length,
          award,
          openingState: stepPublic,
        });
        const stepCard = await rebuildSingleCardPayload(cardId, state.displayCurrency, state.triggerUserId).catch(() => null);
        if (stepCard) broadcastAll('card:updated', { cardId, card: stepCard });

        if (i < awardsDesc.length - 1) {
          await sleepMs(3500);
        }
      }

      state.phase = 'revealed';
      await sleepMs(1200);

      // Post congratulations message from Nyvora into THIS round's chatroom
      await postNyvoraRoundChatMessage({
        cardId,
        cardTitle: state.cardTitle,
        drawId: drawIdResolved,
        roundNumber: state.roundNumber,
        avatarEmoji: state.emoji,
        message: congratsText,
        actorUserId: state.triggerUserId,
        bearerToken: state.bearerToken,
      });

      // Notify participants & watchers of official winners
      const firstAward = [...awardsDesc].sort((a, b) => a.rank - b.rank)[0];
      await sendBatchNotifications(
        notifyIds,
        (uid) => {
          const won = awardsDesc.find((a) => a.winnerUserId === uid);
          const isParticipant = participantIds.includes(uid);
          if (won) {
            if (won.isPhysicalPrize) {
              return {
                title: `🏆 Rank #${won.rank}: You won ${won.vehicleModel || won.prizeTitle || state.cardTitle}!`,
                message: `Number #${won.winningNumber} ${won.winningSymbol} hit in Round #${state.roundNumber}! Complete KYC verification to schedule delivery.`,
                type: 'win',
              };
            }
            const cashFmt = won.cashAmountNgn
              ? convertFromNgn(won.cashAmountNgn, 'NGN', fx).formatted
              : 'your prize';
            return {
              title: `🏆 ${won.rank === 1 ? '1st' : won.rank === 2 ? '2nd' : `#${won.rank}`} Prize Winner — Card ${state.cardNumber} ${state.emoji}!`,
              message: `Number #${won.winningNumber} ${won.winningSymbol} won ${cashFmt} in Round #${state.roundNumber}! Credited to your NGN wallet.`,
              type: 'win',
            };
          }
          return {
            title: isParticipant
              ? `Card ${state.cardNumber} ${state.emoji} Round #${state.roundNumber} Draw Result`
              : `👀 Watched Card ${state.cardNumber} ${state.emoji} Draw Result`,
            message: firstAward
              ? `Winning number #${firstAward.winningNumber} ${firstAward.winningSymbol} won by ${firstAward.winnerUsername}.`
              : `${state.cardTitle} Round #${state.roundNumber} completed.`,
            type: isParticipant ? 'round' : 'watch_result',
          };
        },
        state.bearerToken
      );

      broadcastAll('draw:revealed', settledBundle);
      await callFd53('/realtime/publish', {
        method: 'POST',
        body: { channel: `card:${cardId}`, event: 'draw:revealed', payload: settledBundle },
        bearerToken: state.bearerToken,
      }).catch(() => {});

      const revealedCard = await rebuildSingleCardPayload(cardId, state.displayCurrency, state.triggerUserId).catch(() => null);
      if (revealedCard) broadcastAll('card:updated', { cardId, card: revealedCard });

      // Hold the revealed podium visible before creating the fresh round + fresh chatroom
      await sleepMs(4500);

      if (autoRenew) {
        const renewAt = new Date().toISOString();
        await fd53PatchRow('game_cards', cardId, { status: 'active' }).catch(() => {});
        if (state.isMega) {
          await ensureMegaSecretForRound(cardId, nextRound, allWinnerNums).catch(() => {});
          await getMegaCounterForRound(cardId, nextRound).catch(() => {});
        }
        const newDrawRes = await fd53InsertRow(
          'draws',
          {
            cardid: cardId,
            status: 'open',
            startedat: renewAt,
          },
          state.bearerToken
        ).catch(() => null);
        const newDrawRow = newDrawRes?.ok ? unwrapFd53Row((newDrawRes.data?.data as Fd53RawRow) || {}) : { id: '' };
        const newOpenDrawId = newDrawRow.id || (await ensureOpenDrawOnFd53(cardId, [], state.bearerToken).catch(() => null));

        if (!state.isMega) {
          await ensureRoundSecretOnFd53(cardId, nextRound, newOpenDrawId, state.totalSlots).catch(() => {});
        }

        if (newOpenDrawId) {
          await postNyvoraRoundChatMessage({
            cardId,
            cardTitle: state.cardTitle,
            drawId: newOpenDrawId,
            roundNumber: nextRound,
            avatarEmoji: '✨',
            message: `✨ Round #${nextRound} of ${state.cardTitle} is now open! Numbers 1–${state.totalSlots.toLocaleString()} are ready in this fresh round chatroom.`,
            actorUserId: state.triggerUserId,
            bearerToken: state.bearerToken,
          });
        }

        openingRuntime.delete(cardId);
        broadcastAll('round:renewed', {
          cardId,
          cardTitle: state.cardTitle,
          previousRoundNumber: state.roundNumber,
          nextRoundNumber: nextRound,
          previousDrawId: drawIdResolved,
          newDrawId: newOpenDrawId,
        });
        broadcastAll('round:opened', {
          cardId,
          roundNumber: nextRound,
          drawId: newOpenDrawId,
          ...settledBundle,
        });
      } else {
        await fd53PatchRow('game_cards', cardId, { status: 'settled' }).catch(() => {});
        openingRuntime.delete(cardId);
      }

      const finalCard = await rebuildSingleCardPayload(cardId, state.displayCurrency, state.triggerUserId).catch(() => null);
      if (finalCard) broadcastAll('card:updated', { cardId, card: finalCard });
    } catch (err) {
      console.error(`[AnimatedOpening Error cardId=${cardId}]`, err);
      await fd53PatchRow('game_cards', cardId, { status: 'active' }).catch(() => {});
      openingRuntime.delete(cardId);
      const recovered = await rebuildSingleCardPayload(cardId, state.displayCurrency, state.triggerUserId).catch(() => null);
      if (recovered) broadcastAll('card:updated', { cardId, card: recovered });
    }
  }

  async function scheduleOrStartRoundOpening(params: {
    cardId: string;
    immediate: boolean;
    triggerUserId: string;
    bearerToken: string;
    displayCurrency: string;
    delayMs?: number;
  }) {
    const existing = openingRuntime.get(params.cardId);
    if (existing?.inProgress) {
      return {
        alreadyInProgress: true,
        openingState: getOpeningStatePublic(params.cardId),
      };
    }

    const [cardsRes, drawsRes, eventsRes, configsRes, watchersRes, usersRes] = await Promise.all([
      fd53ListRows('game_cards', undefined, 200),
      fd53ListRows('draws', undefined, 200),
      fd53ListRows('draw_events', undefined, 400),
      fd53ListRows('game_configs', undefined, 300),
      fd53ListRows('card_watchers', undefined, 500),
      fd53ListRows('users', undefined, 1000),
    ]);

    const cardIdx = cardsRes.items.findIndex((c) => c.id === params.cardId);
    const cardRow = cardIdx >= 0 ? cardsRes.items[cardIdx] : null;
    if (!cardRow) {
      throw new Error('Card not found');
    }

    const configMap = buildGameConfigMap(configsRes.items);
    const cardAllDrawIds = new Set(
      drawsRes.items.filter((d) => String(d.cardid || d.cardId) === params.cardId).map((d) => String(d.id))
    );
    const createdMeta = resolveCardCreatedMeta(eventsRes.items, params.cardId, cardAllDrawIds, configMap);
    const isMega =
      String(createdMeta.cardType || '') === 'mega_jackpot' ||
      Number(cardRow.totalnumbers ?? 0) === MEGA_JACKPOT_SPEC.totalNumbers ||
      String(cardRow.title || '').toUpperCase().includes('MEGA JACKPOT');
    const cardDraws = drawsRes.items.filter(
      (d) => String(d.cardid || d.cardId) === params.cardId && String(d.status || '').toLowerCase() === 'completed'
    );
    const openDraw = drawsRes.items.find(
      (d) => String(d.cardid || d.cardId) === params.cardId && String(d.status || '').toLowerCase() !== 'completed'
    );
    const roundNumber = getRoundNumberForCard(cardRow, cardDraws, Boolean(openDraw));
    const drawId =
      (openDraw?.id ? String(openDraw.id) : await ensureOpenDrawOnFd53(params.cardId, drawsRes.items, params.bearerToken)) ||
      `${params.cardId}_round_${roundNumber}`;

    const totalSlots = isMega
      ? MEGA_JACKPOT_SPEC.totalNumbers
      : Number(createdMeta.totalSlots ?? cardRow.totalnumbers ?? CARD_TOTAL_SLOTS);
    const winnersCount = isMega ? 3 : Math.min(10, Math.max(1, Number(createdMeta.winnersCount ?? 1)));
    const autoRenew = createdMeta.autoRenew !== undefined ? Boolean(createdMeta.autoRenew) : true;
    const cardNumber = Number(createdMeta.cardNumber ?? (isMega ? MEGA_JACKPOT_SPEC.cardNumber : cardIdx + 1));
    const emoji = String(createdMeta.emoji || (isMega ? MEGA_JACKPOT_SPEC.emoji : getSymbolForNumber(cardNumber)));
    const cardTitle = String(
      createdMeta.title || cardRow.title || (isMega ? MEGA_JACKPOT_SPEC.title : `Card #${cardNumber}`)
    );

    const delayMs = params.immediate ? 0 : (params.delayMs ?? 12000);
    const openAtDate = new Date(Date.now() + delayMs);
    const openAtIso = openAtDate.toISOString();
    const openAtFormatted = formatOpeningUtcTime(openAtDate);
    const revealOrder = Array.from({ length: winnersCount }, (_, i) => winnersCount - i);

    const runtimeState: OpeningRuntimeState = {
      cardId: params.cardId,
      cardTitle,
      cardNumber,
      emoji,
      roundNumber,
      drawId,
      phase: params.immediate ? 'ai_opening' : 'full_scheduled',
      isFull: !params.immediate,
      openAt: openAtIso,
      openAtFormatted,
      totalWinners: winnersCount,
      revealOrder,
      revealedRanks: [],
      revealedAwards: [],
      fullAwardsServerOnly: [],
      autoRenew,
      totalSlots,
      isMega,
      bearerToken: params.bearerToken,
      triggerUserId: params.triggerUserId,
      displayCurrency: params.displayCurrency,
      inProgress: true,
    };
    openingRuntime.set(params.cardId, runtimeState);
    await fd53PatchRow('game_cards', params.cardId, { status: 'opening' }).catch(() => {});

    if (!params.immediate) {
      // 1) Post card full + open time notice into THIS round's chatroom
      await postNyvoraRoundChatMessage({
        cardId: params.cardId,
        cardTitle,
        drawId,
        roundNumber,
        avatarEmoji: '🔔',
        message: `🔔 This card is full! We will open it at ${openAtFormatted}.`,
        actorUserId: params.triggerUserId,
        bearerToken: params.bearerToken,
      });

      // 2) Notify all users ("This card is full" / "We will open it at [time]")
      const watcherIds = watchersRes.items
        .filter((w) => String(w.cardid || w.cardId) === params.cardId)
        .map((w) => String(w.userid || w.userId || ''));
      const allUserIds = usersRes.items.map((u) => String(u.id || ''));
      const recipientIds = [...new Set([...allUserIds, ...watcherIds].filter(Boolean))];

      await sendBatchNotifications(
        recipientIds,
        () => ({
          title: 'This card is full',
          message: `We will open it at ${openAtFormatted} — ${cardTitle} (Card ${cardNumber} Round #${roundNumber}).`,
          type: 'card_full',
        }),
        params.bearerToken
      );

      broadcastAll('card:full_scheduled', {
        cardId: params.cardId,
        cardTitle,
        roundNumber,
        drawId,
        openAt: openAtIso,
        openAtFormatted,
        openingState: getOpeningStatePublic(params.cardId),
      });

      const scheduledCard = await rebuildSingleCardPayload(params.cardId, params.displayCurrency, params.triggerUserId).catch(() => null);
      if (scheduledCard) broadcastAll('card:updated', { cardId: params.cardId, card: scheduledCard });

      runtimeState.timer = setTimeout(() => {
        void executeAnimatedOpeningCycle(params.cardId);
      }, delayMs);

      return {
        alreadyInProgress: false,
        openingState: getOpeningStatePublic(params.cardId),
      };
    }

    // Immediate manual owner draw -> start async AI opening cycle right away
    void executeAnimatedOpeningCycle(params.cardId);
    return {
      alreadyInProgress: false,
      openingState: getOpeningStatePublic(params.cardId),
    };
  }

  async function createCardOnFd53(
    params: FutureGameConfigInput,
    creatorUserId: string,
    displayCurrency: string,
    bearerToken?: string,
    includeFinancialShares = false
  ) {
    await ensureNyvoraTablesOnFd53();
    const [cfg, fx, existingCards] = await Promise.all([
      getOrInitPlatformConfig(),
      getFxRates(),
      fd53ListRows('game_cards', bearerToken, 200),
    ]);

    const normalizedInputParams: FutureGameConfigInput = { ...params };
    if (
      normalizedInputParams.prizeLibraryId &&
      (!Array.isArray(normalizedInputParams.prizeImages) || normalizedInputParams.prizeImages.length === 0) &&
      !normalizedInputParams.prizeImageUrl
    ) {
      const libRes = await fd53ListRows('prize_library', undefined, 500).catch(() => null);
      const libMatch = libRes?.ok
        ? libRes.items.find(
            (p) =>
              String(p.id) === String(normalizedInputParams.prizeLibraryId) ||
              String(p.prizekey) === String(normalizedInputParams.prizeLibraryId)
          )
        : undefined;
      if (libMatch) {
        let parsedAttrs: Record<string, unknown> = {};
        if (typeof libMatch.carattrs === 'string' && libMatch.carattrs.trim()) {
          try {
            parsedAttrs = JSON.parse(libMatch.carattrs) as Record<string, unknown>;
          } catch {
            parsedAttrs = {};
          }
        } else if (libMatch.carattrs && typeof libMatch.carattrs === 'object') {
          parsedAttrs = libMatch.carattrs as Record<string, unknown>;
        }
        const libMedia = normalizePrizeImages({
          rawImages: parsedAttrs.images,
          primaryImageUrl: libMatch.imageurl ? String(libMatch.imageurl) : null,
          primaryImageSource: (libMatch.imagesource as PrizeImageSource | undefined) || 'upload',
        });
        if (libMedia.images.length > 0) {
          normalizedInputParams.prizeImages = libMedia.images;
          normalizedInputParams.prizeImageUrl = libMedia.primaryImageUrl;
          normalizedInputParams.prizeImageId =
            libMedia.primaryImageId || extractImageIdFromUrl(libMedia.primaryImageUrl);
          normalizedInputParams.prizeImageSource = libMedia.primaryImageSource || 'upload';
        }
      }
    }

    const normalized = validateAndNormalizeNewGameConfig(normalizedInputParams, {
      nextCardNumber: existingCards.items.length + 1,
      commissionBps: cfg.commissionBps,
      defaultReservationTimeoutSec: cfg.reservationTimeoutSec,
    });
    if (!normalized.ok) {
      return {
        ok: false as const,
        status: 400,
        data: {
          ok: false,
          error: {
            code: 'validation_error',
            message: normalized.message,
            errors: normalized.errors,
          },
        },
      };
    }

    const gc = normalized.config;
    const now = new Date().toISOString();

    const inserted = await fd53InsertRow(
      'game_cards',
      {
        title: gc.title,
        price: gc.entryPriceNgn,
        prizeamount: gc.prizePoolNgn,
        totalnumbers: gc.totalSlots,
        status: 'active',
        createdat: Date.now(),
      },
      bearerToken
    );
    if (!inserted.ok) {
      const formatted = formatFd53Failure(inserted, 'creating game card');
      return { ok: false as const, status: formatted.status, data: formatted.payload };
    }
    const row = unwrapFd53Row((inserted.data.data as Fd53RawRow) || {});
    const cardId = String(row.id || '').trim();
    if (!cardId) {
      return {
        ok: false as const,
        status: 500,
        data: {
          ok: false,
          error: {
            code: 'card_create_id_missing',
            message: 'Database did not return an ID for the created card.',
          },
        },
      };
    }

    const openDrawId = await ensureOpenDrawOnFd53(cardId, [], bearerToken);
    // Server-authoritative timestamp: ignore any client-supplied createdAt.
    const metaPayload: Record<string, unknown> = {
      cardId,
      createdAt: Date.now(),
      cardNumber: gc.cardNumber,
      emoji: gc.emoji,
      title: gc.title,
      cardType: 'standard',
      showcaseStyle: gc.showcaseStyle,
      gameType: gc.gameType,
      canonicalCurrency: 'NGN',
      entryPriceNgn: gc.entryPriceNgn,
      prizePoolNgn: gc.prizePoolNgn,
      winnerPayoutNgn: gc.prizePoolNgn,
      payoutMode: gc.payoutMode,
      commissionBps: gc.commissionBps,
      commissionPercent: Number((gc.commissionBps / 100).toFixed(2)),
      totalCollectedNgn: gc.totalCollectedNgn,
      platformShareNgn: gc.platformShareNgn,
      platformShare: gc.platformShareNgn,
      ownerShareNgn: 0,
      ownerShare: 0,
      totalSlots: gc.totalSlots,
      winnersCount: gc.winnersCount,
      prizeAmountsNgn: gc.prizeAmountsNgn,
      prizeType: gc.prizeType,
      prizeSpec: gc.prizeSpec,
      prizeImages: gc.prizeSpec.images,
      prizeLibraryId: gc.prizeLibraryId || null,
      drawRules: gc.drawRules,
      reservationTimeoutSec: gc.reservationTimeoutSec,
      autoRenew: gc.autoRenew,
      visibility: gc.visibility,
      allowedCountries: gc.allowedCountries,
      inviteCode: gc.inviteCode,
    };

    const configSaved = await upsertCardConfigOnFd53(cardId, metaPayload);
    if (!configSaved.ok) {
      return { ok: false as const, status: configSaved.status, data: configSaved.payload };
    }

    const prizeRefsToLink =
      Array.isArray(gc.prizeSpec.images) && gc.prizeSpec.images.length > 0
        ? gc.prizeSpec.images
        : gc.prizeSpec.imageUrl || gc.prizeSpec.imageId
          ? [{ imageId: gc.prizeSpec.imageId, imageUrl: gc.prizeSpec.imageUrl }]
          : [];
    if (prizeRefsToLink.length > 0) {
      await linkPrizeImagesToCard(cardId, prizeRefsToLink, bearerToken).catch(() => {});
    }

    if (openDrawId) {
      await fd53InsertRow(
        'draw_events',
        {
          drawid: openDrawId,
          eventtype: 'card_created',
          eventdata: metaPayload,
          createdat: now,
        },
        bearerToken
      ).catch(() => {});
    }

    await ensureRoundSecretOnFd53(cardId, 1, openDrawId, gc.totalSlots);

    if (openDrawId) {
      const priceStr = convertFromNgn(gc.entryPriceNgn, 'NGN', fx).formatted;
      const prizeStr =
        gc.prizeType === 'cash'
          ? convertFromNgn(gc.prizePoolNgn, 'NGN', fx).formatted
          : `${gc.prizeSpec.title} (est. ${convertFromNgn(gc.prizeSpec.estimatedValueNgn, 'NGN', fx).formatted})`;
      await insertChatMessageSafe({
        cardId,
        cardName: gc.title,
        drawId: openDrawId,
        roundNumber: 1,
        userId: creatorUserId,
        username: 'Nyvora',
        avatarEmoji: gc.emoji,
        message: `Card ${gc.cardNumber} ${gc.emoji} (${gc.title}) is live with numbers 1–${gc.totalSlots.toLocaleString()} (${priceStr}/slot · Prize: ${prizeStr} · ${gc.winnersCount} winner${gc.winnersCount > 1 ? 's' : ''})! Winning number is locked & hidden until draw.`,
        messageType: 'round_event',
        createdAt: now,
        bearerToken,
      }).catch(() => {});
    }

    invalidateFd53TableCache('game_cards');
    invalidateFd53TableCache('game_configs');
    invalidateFd53TableCache('draws');
    invalidateFd53TableCache('draw_events');
    invalidateFd53TableCache('prize_images');

    const [prizeLibRes, prizeImgRes] = await Promise.all([
      gc.prizeLibraryId ? fd53ListRows('prize_library', undefined, 500).catch(() => null) : Promise.resolve(null),
      fd53ListRows('prize_images', undefined, 20000).catch(() => null),
    ]);

    const tempConfigMap = new Map<string, Record<string, unknown>>([[cardId, metaPayload]]);
    const card = await buildCardPayload(
      row,
      gc.cardNumber - 1,
      [],
      openDrawId ? [{ id: openDrawId, _id: openDrawId, cardid: cardId, status: 'open' }] : [],
      [],
      [
        {
          id: 'created_meta',
          _id: 'created_meta',
          drawid: openDrawId || cardId,
          eventtype: 'card_created',
          eventdata: metaPayload,
        },
      ],
      [],
      [],
      cfg,
      fx,
      displayCurrency,
      creatorUserId,
      [],
      tempConfigMap,
      undefined,
      includeFinancialShares,
      {
        prizeLibrary: prizeLibRes?.ok ? prizeLibRes.items : undefined,
        prizeImages: prizeImgRes?.ok ? prizeImgRes.items : undefined,
      }
    );
    broadcastAll('card:updated', { cardId, card: stripCardShareFields(card) });
    return { ok: true as const, status: 201, card };
  }

  // Health & Readiness Endpoints (Root & /api/v1)
  const handleHealthz = (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/json');
    return res.status(200).json({
      ok: true,
      ready: true,
      status: 'healthy',
      service: 'Nyvora Backend API',
      uptimeSec: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  };

  const handleReadyz = async (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/json');
    const startedAt = Date.now();
    const backendMode = (process.env.BACKEND_MODE || process.env.VITE_BACKEND_MODE || 'firebase').toLowerCase();
    if (backendMode === 'firebase') {
      return res.status(200).json({
        ok: true,
        ready: true,
        status: 'ready',
        backendMode: 'firebase',
        fd53Sleeping: false,
        latencyMs: Date.now() - startedAt,
        checks: {
          nodeProcess: { ok: true, pid: process.pid, uptime: Math.floor(process.uptime()) },
          expressServer: { ok: true, listening: true, port: PORT },
          firebaseBackend: { ok: true, active: true },
        },
        timestamp: new Date().toISOString(),
      });
    }
    try {
      const apiKey = getFd53ApiKey();
      const healthRes = await callFd53('/health', {
        method: 'GET',
        allowHealthNoKey: true,
        timeoutMs: 15000,
      });
      const fd53Operational = Boolean(healthRes.ok);
      const fd53Sleeping = !fd53Operational && isFd53SleepingError(healthRes);
      if (!fd53Operational) {
        return res.status(200).json({
          ok: false,
          status: fd53Sleeping ? 'starting' : 'degraded',
          fd53Sleeping,
          latencyMs: Date.now() - startedAt,
          checks: {
            nodeProcess: { ok: true, pid: process.pid, uptime: Math.floor(process.uptime()) },
            expressServer: { ok: true, listening: true, port: 3000 },
            fd53Api: { ok: false, status: healthRes.status, sleeping: fd53Sleeping },
            fd53Key: { ok: false, configured: Boolean(apiKey) },
          },
          timestamp: new Date().toISOString(),
        });
      }
      const tablesRes = await callFd53('/db/tables', { method: 'GET', timeoutMs: 15000 });
      const tablesSleeping = !tablesRes.ok && isFd53SleepingError(tablesRes);
      return res.status(200).json({
        ok: true,
        status: 'ready',
        fd53Sleeping: tablesSleeping,
        latencyMs: Date.now() - startedAt,
        checks: {
          nodeProcess: { ok: true, pid: process.pid, uptime: Math.floor(process.uptime()) },
          expressServer: { ok: true, listening: true, port: 3000 },
          fd53Api: { ok: true, status: healthRes.status, sleeping: false },
          fd53Key: { ok: tablesRes.ok, configured: Boolean(apiKey) },
        },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return res.status(200).json({
        ok: false,
        status: 'starting',
        fd53Sleeping: true,
        error: err instanceof Error ? err.message : 'Readiness check error',
        checks: {
          nodeProcess: { ok: true, pid: process.pid, uptime: Math.floor(process.uptime()) },
          expressServer: { ok: true, listening: true, port: 3000 },
          fd53Api: { ok: false, sleeping: true },
        },
        timestamp: new Date().toISOString(),
      });
    }
  };

  app.get('/healthz', handleHealthz);
  app.get('/api/v1/healthz', handleHealthz);
  app.get('/readyz', handleReadyz);
  app.get('/api/v1/readyz', handleReadyz);

  // Mobile App Deep Link Endpoints (Android App Links & iOS Universal Links)
  app.get(['/.well-known/assetlinks.json', '/api/v1/.well-known/assetlinks.json'], (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.status(200).json([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'app.nyvora.mobile',
          sha256_cert_fingerprints: [
            '14:6D:E9:7D:0F:52:AB:E6:36:1F:B7:33:6F:0A:7D:6F:93:B7:33:6F:0A:7D:6F:93:B7:33:6F:0A:7D:6F:93:B7',
          ],
        },
      },
    ]);
  });

  app.get(
    [
      '/.well-known/apple-app-site-association',
      '/apple-app-site-association',
      '/api/v1/.well-known/apple-app-site-association',
    ],
    (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.status(200).json({
        applinks: {
          apps: [],
          details: [
            {
              appID: 'TEAMID.app.nyvora.mobile',
              paths: ['/invite/*', '/ref/*', '/cards/*', '/wallet/*'],
            },
          ],
        },
        webcredentials: {
          apps: ['TEAMID.app.nyvora.mobile'],
        },
      });
    }
  );

  // User Invite / Referral Short Links (e.g., https://nyvora.com.ng/invite/username)
  app.get(['/invite/:code', '/ref/:code'], (req: Request, res: Response) => {
    const rawCode = String(req.params.code || '').trim();
    const targetUrl = rawCode ? `/?ref=${encodeURIComponent(rawCode)}` : '/';
    return res.redirect(302, targetUrl);
  });

  // 0. Health & Active Backend Verification
  app.post('/api/v1/ai/help-centre', async (req, res) => {
    try {
      const userQuery = String(req.body?.userQuery || '').trim();
      const chatHistory = Array.isArray(req.body?.chatHistory) ? req.body.chatHistory : [];
      if (!userQuery) {
        return res.status(400).json({ ok: false, error: 'userQuery is required' });
      }
      const reply = await askNyvoraAiHelpCentre({
        userQuery,
        chatHistory,
      });
      return res.json({ ok: true, reply });
    } catch (err) {
      return res.status(200).json({
        ok: true,
        reply:
          'Welcome to Nyvora Help Centre! You can browse cards on Home, deposit or withdraw in Wallet, claim money or physical item prizes in Winners, or switch accounts from Profile.',
        fallback: err instanceof Error ? err.message : 'fallback',
      });
    }
  });

  app.post('/api/v1/ai/daily-post', async (req, res) => {
    try {
      const postType = typeof req.body?.postType === 'string' ? req.body.postType : 'daily_update';
      const featuredCardTitle =
        typeof req.body?.featuredCardTitle === 'string' ? req.body.featuredCardTitle : undefined;
      const recentWinnerNames = Array.isArray(req.body?.recentWinnerNames)
        ? req.body.recentWinnerNames.map((n: unknown) => String(n)).slice(0, 5)
        : [];
      const generated = await generateDailyPostAiContent({
        postType,
        featuredCardTitle,
        recentWinnerNames,
      });
      return res.json({ ok: true, ...generated });
    } catch (err) {
      return res.status(200).json({
        ok: true,
        title: 'Daily Nyvora Update',
        content: 'New verified prize cards are open now. Pick your lucky numbers on NyvoraFD53!',
        postType: 'daily_update',
        fallback: err instanceof Error ? err.message : 'fallback',
      });
    }
  });

  app.post('/api/v1/emails/send-staff-invite', async (req, res) => {
    try {
      const payload = req.body;
      if (!payload || !payload.recipientEmail || !payload.oneTimeSetupLink) {
        return res.status(400).json({ ok: false, error: 'recipientEmail and oneTimeSetupLink are required' });
      }
      if (!isEmailServiceConfigured()) {
        return res.status(200).json({
          ok: false,
          configured: false,
          warning: 'Gmail SMTP credentials (SMTP_PASS or GMAIL_APP_PASSWORD) are not set in environment variables. Email invitation was stored in Firestore and generated a secure setup link, but real email was not sent.',
        });
      }
      payload.oneTimeSetupLink = forcePublicInviteLink(String(payload.oneTimeSetupLink));
      const result = await sendStaffInvitationEmail(payload);
      if (result.ok) {
        return res.json({ ok: true, messageId: result.messageId, configured: true });
      }
      return res.status(500).json({ ok: false, error: result.error, configured: true });
    } catch (err) {
      return res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.get('/api/v1/health', async (req, res) => {
    const backendMode = (process.env.BACKEND_MODE || process.env.VITE_BACKEND_MODE || 'firebase').toLowerCase();
    if (backendMode === 'firebase') {
      return res.json({
        ok: true,
        ready: true,
        backendMode: 'firebase',
        backendStatus: 'ready',
        fd53Awake: false,
        fd53Sleeping: false,
        canonicalBaseCurrency: CANONICAL_BASE_CURRENCY,
        timestamp: new Date().toISOString(),
      });
    }
    const apiKey = getFd53ApiKey();
    if (req.query.probe === '1' && apiKey) {
      clearRevokedKeyHash(apiKey);
    }
    try {
      const [healthRes, keyCheckRes] = await Promise.all([
        callFd53('/health', { method: 'GET', allowHealthNoKey: true, timeoutMs: 4000 }),
        callFd53('/db/tables', { method: 'GET', timeoutMs: 4000 }),
      ]);
      const fd53Awake = Boolean(healthRes.ok);
      const fd53Sleeping = !fd53Awake && isFd53SleepingError(healthRes);
      const keyStatus = !apiKey
        ? 'missing'
        : keyCheckRes.ok
          ? 'active'
          : keyCheckRes.data?.error?.code || `http_${keyCheckRes.status}`;

      return res.json({
        ok: true,
        ready: true,
        fd53BaseUrl: FD53_BASE_URL,
        fd53ApiKeyConfigured: Boolean(apiKey),
        fd53KeyMasked: maskKey(apiKey),
        fd53KeyStatus: keyStatus,
        fd53Awake,
        fd53Sleeping,
        backendStatus: fd53Awake ? 'ready' : fd53Sleeping ? 'starting' : 'degraded',
        fd53KeyCheck: keyCheckRes.data,
        fd53Health: healthRes.data,
        paymentsManagedBy: resolvePaymentBackendId(),
        canonicalBaseCurrency: CANONICAL_BASE_CURRENCY,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return res.status(503).json({
        ok: false,
        fd53Awake: false,
        fd53Sleeping: true,
        backendStatus: 'starting',
        fd53BaseUrl: FD53_BASE_URL,
        fd53ApiKeyConfigured: Boolean(apiKey),
        fd53KeyMasked: maskKey(apiKey),
        error: {
          code: 'fd53_unreachable',
          message: err instanceof Error ? err.message : 'Unable to reach FD53 backend',
        },
      });
    }
  });

  const handleSystemCheck = async (req: Request, res: Response) => {
    const includeExtended = req.query.extended !== '0';
    const haltOnFailure = req.query.full !== '1';
    const includePaymentAudit = req.query.paymentAudit === '1';
    const report = await runFd53SystemCheck({
      includeExtendedEndpoints: includeExtended,
      haltOnFailure,
      includePaymentAudit,
    });
    return res.status(report.ok ? 200 : report.fd53KeyStatus === 'key_revoked' ? 401 : 500).json(report);
  };
  app.get('/api/v1/system/check', handleSystemCheck);
  app.post('/api/v1/system/check', handleSystemCheck);

  // Global Config, Auto-Detected Country, Live FX Rates & Compliance Status (All ISO 3166-1 Countries & ISO 4217 Currencies)
  app.get('/api/v1/config', async (req, res) => {
    try {
      if (resolvePaymentBackendId() === 'fd53') {
        await ensureNyvoraTablesOnFd53();
      }
      const { user } = await resolveOptionalUser(req);
      const [cfg, fx, loc, providerResult] = await Promise.all([
        getOrInitPlatformConfig(),
        getFxRates(req.query.refreshFx === '1'),
        resolveVisitorLocaleAndCurrency(req, user?.id),
        buildDynamicPaymentProviders(),
      ]);

      const activeSampleDisp = convertFromNgn(100, loc.currencyCode, fx);
      const activeRate = activeSampleDisp.displayCurrency === 'NGN' ? 1 : fx.rates[activeSampleDisp.displayCurrency];
      const countryRule = resolveCountryRule(loc.countryCode, cfg.countryRules, cfg.defaultKycThresholdNgn);
      const supportedCurrencies = getAllSupportedCurrencies(fx);

      return res.json({
        ok: true,
        canonicalBaseCurrency: CANONICAL_BASE_CURRENCY,
        migrationCompleted: cfg.migrationCompleted,
        migratedAt: cfg.migratedAt,
        commissionBps: cfg.commissionBps,
        commissionPercent: Number((cfg.commissionBps / 100).toFixed(2)),
        reservationTimeoutSec: cfg.reservationTimeoutSec,
        maxReservationsPerUser: cfg.maxReservationsPerUser,
        defaultKycThresholdNgn: cfg.defaultKycThresholdNgn,
        megaFirstPrizeNgn: cfg.megaFirstPrizeNgn,
        megaSecondPrizeNgn: cfg.megaSecondPrizeNgn,
        detectedCountry: loc.detectedCountry,
        activeCountry: loc.countryCode,
        activeCurrency: activeSampleDisp.displayCurrency,
        requestedCurrency: loc.currencyCode,
        countryRule,
        supportedCountries: ALL_ISO_COUNTRIES.map((c) => {
          const rule = resolveCountryRule(c.countryCode, cfg.countryRules, cfg.defaultKycThresholdNgn);
          const rawRate = c.currencyCode === 'NGN' ? 1 : fx.rates[c.currencyCode] || null;
          return {
            ...c,
            fxRateFromNgn: rawRate,
            fxAvailable: c.currencyCode === 'NGN' || Boolean(rawRate),
            realMoneyEnabled: rule.realMoneyEnabled,
            complianceStatus: rule.complianceStatus,
            minAge: rule.minAge,
            kycThresholdNgn: rule.kycThresholdNgn,
            regulatoryBody: rule.regulatoryBody,
            complianceNote: rule.complianceNote,
          };
        }),
        supportedCurrencies,
        countriesCount: ALL_ISO_COUNTRIES.length,
        currenciesCount: supportedCurrencies.length,
        fx: {
          baseCurrency: fx.baseCurrency,
          activeCurrency: activeSampleDisp.displayCurrency,
          requestedCurrency: loc.currencyCode,
          fallbackApplied: Boolean(activeSampleDisp.fxFallbackApplied),
          fallbackReason: activeSampleDisp.fallbackReason || null,
          rateFromNgn: activeRate || null,
          provider: fx.provider,
          fetchedAt: fx.fetchedAt,
          expiresAt: fx.expiresAt,
          stale: fx.stale,
        },
        lexusPrize: buildLexusPrizeInfo(cfg, loc.currencyCode, fx),
        paymentProviders: providerResult.providers,
        paymentsManagedBy: providerResult.readiness.paymentBackendProvider,
        paymentsWithdrawalsEnabled: providerResult.readiness.withdrawalsEnabled,
        paymentsWithdrawalsMessage: providerResult.readiness.withdrawalsMessage,
        userCompliance: loc.preference
          ? {
              ageVerified: loc.preference.ageVerified,
              ageConfirmedAt: loc.preference.ageConfirmedAt,
              kycStatus: loc.preference.kycStatus,
              kycFullName: loc.preference.kycFullName,
              complianceAccepted: loc.preference.complianceAccepted,
            }
          : null,
      });
    } catch (err) {
      return res.status(500).json({
        ok: false,
        error: {
          code: 'fx_or_config_unavailable',
          message: err instanceof Error ? err.message : 'Unable to load platform configuration and live FX rates',
        },
      });
    }
  });

  // Payment Providers Registry (Dynamic Active Backend + Public HTTPS Webhook Readiness)
  app.get('/api/v1/payments/providers', async (_req, res) => {
    const { providers, readiness } = await buildDynamicPaymentProviders();
    return res.json({
      ok: true,
      providers,
      managedBy: readiness.paymentBackendProvider,
      readiness,
    });
  });

  // User Country, Currency, Age Verification & KYC Preferences
  app.get('/api/v1/preferences', requireAuth, async (req: AuthedRequest, res) => {
    const detected = detectCountryFromRequest(req);
    const pref = await getUserPreferenceOnFd53(req.user!.id, detected.countryCode);
    return res.json({ ok: true, preferences: pref });
  });

  // Shared FD53 language registry — every app reads this instead of hard-coding.
  app.get('/api/v1/i18n/languages', (_req, res) => {
    return res.json({
      ok: true,
      languages: supportedLanguagePayload(),
      defaultLanguage: DEFAULT_LANGUAGE,
    });
  });

  app.patch('/api/v1/preferences', requireAuth, async (req: AuthedRequest, res) => {
    const { countryCode, currencyCode, ageVerified, kycFullName, complianceAccepted, language } =
      req.body as Record<string, unknown>;
    const current = await getUserPreferenceOnFd53(req.user!.id, detectCountryFromRequest(req).countryCode);

    const updated = await upsertUserPreferenceOnFd53(req.user!.id, {
      ...(typeof language === 'string' && normalizeLanguage(language)
        ? { language: normalizeLanguage(language)! }
        : {}),
      ...(typeof countryCode === 'string' && countryCode.trim() ? { countryCode: countryCode.trim() } : {}),
      ...(typeof currencyCode === 'string' && currencyCode.trim() ? { currencyCode: currencyCode.trim() } : {}),
      ...(typeof ageVerified === 'boolean' ? { ageVerified } : {}),
      ...(typeof complianceAccepted === 'boolean' ? { complianceAccepted } : {}),
      ...(typeof kycFullName === 'string' && kycFullName.trim().length >= 3
        ? {
            kycFullName: kycFullName.trim(),
            kycStatus: current.kycStatus === 'verified' ? 'verified' : 'pending',
          }
        : {}),
    });
    return res.json({ ok: true, preferences: updated });
  });

  // Ephemeral CSRF state + one-time handoff store for Google OAuth popup flow
  const googleOAuthStateMap = new Map<string, { createdAtMs: number; mode: string }>();
  const googleOAuthHandoffMap = new Map<
    string,
    {
      token: string;
      refreshToken: string;
      user: Record<string, unknown>;
      activeProfile: PlayerProfileRecord;
      expiresAtMs: number;
    }
  >();

  function getGoogleRedirectUri(): string {
    const base = (process.env.APP_URL || 'https://nyvora.com.ng').trim().replace(/\/+$/, '');
    return `${base}/auth/google/callback`;
  }

  function escapeHtmlText(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async function findOrCreateGoogleUserOnFd53(profile: {
    googleSub: string;
    email: string;
    name: string;
    picture?: string;
    countryCode?: string;
  }) {
    await ensureNyvoraTablesOnFd53();
    const emailLower = profile.email.trim().toLowerCase();
    const now = new Date().toISOString();

    const [identitiesRes, usersRes] = await Promise.all([
      fd53ListRows('google_identities', undefined, 500),
      fd53ListRows('users', undefined, 500),
    ]);

    const existingIdentity = identitiesRes.ok
      ? identitiesRes.items.find(
          (g) =>
            String(g.googlesub || '') === profile.googleSub ||
            String(g.email || '').trim().toLowerCase() === emailLower
        )
      : undefined;

    let userRow = usersRes.ok
      ? usersRes.items.find(
          (u) =>
            (existingIdentity?.userid && String(u.id) === String(existingIdentity.userid)) ||
            String(u.email || '').trim().toLowerCase() === emailLower
        )
      : undefined;

    if (!userRow) {
      const inserted = await fd53InsertRow('users', {
        name: profile.name.trim() || emailLower.split('@')[0],
        email: profile.email.trim(),
        phone: '',
        createat: now,
      });
      if (!inserted.ok) {
        throw new Error(`Unable to create Google user profile on FD53 (HTTP ${inserted.status})`);
      }
      const created = unwrapFd53Row((inserted.data?.data as Fd53RawRow) || {});
      const fallbackId = `gusr_${crypto.randomUUID()}`;
      userRow = {
        id: created.id || fallbackId,
        _id: created._id || created.id || fallbackId,
        name: created.name || profile.name,
        email: profile.email.trim(),
      };
      if (isConfiguredOwnerEmail(emailLower) && userRow.id) {
        await upsertOwnerRoleOnFd53(String(userRow.id), emailLower);
      }
    }

    const userId = String(userRow!.id);
    const username = String(userRow!.name || profile.name || emailLower.split('@')[0]);
    const authState = await resolveAuthoritativeUserState(userId, emailLower, userRow);
    if (authState.banned) {
      throw new Error(`ACCOUNT_BANNED:${authState.banReason || 'Account suspended by platform owner.'}`);
    }
    const role = authState.role;

    if (existingIdentity?.id) {
      await fd53PatchRow('google_identities', existingIdentity.id, {
        lastloginat: now,
        ...(profile.picture ? { picture: profile.picture } : {}),
      }).catch(() => {});
    } else {
      await fd53InsertRow('google_identities', {
        googlesub: profile.googleSub,
        userid: userId,
        email: emailLower,
        name: username,
        picture: profile.picture || '',
        createdat: now,
        lastloginat: now,
      }).catch(() => {});
    }

    const chosenCountry = getCountrySpec(profile.countryCode || 'NG');
    await upsertUserPreferenceOnFd53(userId, {
      countryCode: chosenCountry.countryCode,
      currencyCode: chosenCountry.currencyCode,
    }).catch(() => {});

    const profiles = await listUserProfilesOnFd53(
      { id: userId, username, avatarEmoji: '✨' },
      chosenCountry.countryCode,
      chosenCountry.currencyCode
    );
    const activeProfile = profiles.find((p) => p.isActive) || profiles[0];

    const session = await issueUserSessionOnFd53({
      userId,
      email: emailLower,
      username,
      role,
      provider: 'google',
      activeProfileId: activeProfile.profileId,
    });

    const canonicalUser = {
      id: userId,
      authId: userId,
      username,
      email: profile.email.trim(),
      role,
      permissions: authState.permissions,
      staffStatus: authState.staffStatus,
      phone: userRow!.phone ? String(userRow!.phone) : null,
      avatarEmoji: activeProfile.avatarEmoji || '✨',
      pushEnabled: true,
      authProvider: 'google',
      activeProfileId: activeProfile.profileId,
    };

    return {
      token: session.sessionToken,
      refreshToken: session.refreshToken,
      user: canonicalUser,
      activeProfile,
      profiles,
    };
  }

  // 1. Register (FD53 POST /v1/auth/register) with strict one-account-per-email check
  const handleSignup = async (req: Request, res: Response) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const { username, name, email, password, phone, countryCode, ageVerified, language } =
        req.body as Record<string, unknown>;
      const requestedLanguage =
        normalizeLanguage(typeof language === 'string' ? language : null) ??
        languageFromAcceptHeader(String(req.headers['accept-language'] || '')) ??
        DEFAULT_LANGUAGE;
      const normalizedEmail = String(email || '').trim().toLowerCase();
      if (!normalizedEmail || !String(password || '')) {
        return res.status(400).json({
          ok: false,
          error: { code: 'validation_error', message: 'Email and password are required' },
        });
      }

      // Enforce single login identity per email before hitting FD53 auth register
      const [usersRes, googleRes] = await Promise.all([
        fd53ListRows('users', undefined, 500),
        fd53ListRows('google_identities', undefined, 500),
      ]);
      const existsInUsers =
        usersRes.ok &&
        usersRes.items.some((u) => String(u.email || '').trim().toLowerCase() === normalizedEmail);
      const existsInGoogle =
        googleRes.ok &&
        googleRes.items.some((g) => String(g.email || '').trim().toLowerCase() === normalizedEmail);
      if (existsInUsers || existsInGoogle) {
        return res.status(409).json({
          ok: false,
          error: {
            code: 'email_already_exists',
            message:
              'An account already exists with this email. Sign in to access your account or create a player profile under Profile -> Sub-Accounts.',
          },
        });
      }

      const payload: Record<string, unknown> = {
        email: String(email || '').trim(),
        password: String(password || ''),
        // Persist the sign-up language on the FD53 identity so it follows the
        // user into every FD53 app, not just Nyvora.
        data: { language: requestedLanguage },
      };
      if (typeof username === 'string' && username.trim()) {
        payload.username = username.trim();
        payload.name = (typeof name === 'string' && name.trim() ? name : username).trim();
      } else if (typeof name === 'string' && name.trim()) {
        payload.name = name.trim();
      }
      if (typeof phone === 'string' && phone.trim()) {
        payload.phone = phone.trim();
      }

      const fd53 = await callFd53('/auth/register', { method: 'POST', body: payload });
      if (!fd53.ok) {
        const errInfo = extractBackendErrorInfo(fd53.data, fd53.status, fd53.rawText);
        const isDuplicate =
          fd53.status === 409 ||
          /already|exists|duplicate|taken/i.test(`${errInfo.code} ${errInfo.message}`);
        return res.status(isDuplicate ? 409 : fd53.status >= 400 ? fd53.status : 400).json({
          ok: false,
          error: {
            code: isDuplicate ? 'email_already_exists' : errInfo.code,
            message: isDuplicate
              ? 'An account already exists with this email. Sign in to access your account or create a player profile under Profile -> Sub-Accounts.'
              : errInfo.message,
          },
        });
      }

      const parsed = parseAuthSuccessPayload(fd53.data, {
        status: fd53.status,
        rawText: fd53.rawText,
        requireToken: true,
        endpointLabel: 'FD53 Signup',
      });
      if (!parsed.ok) {
        return res.status(parsed.isFormatError ? 502 : 400).json({
          ok: false,
          error: { code: parsed.code, message: parsed.message },
        });
      }

      const dbUserId = await ensureDbUserOnFd53(parsed.user, parsed.token).catch(() => parsed.user.id);
      const inviteCodeParam = String((req.body as Record<string, unknown>).inviteCode || req.query.ref || (req.body as Record<string, unknown>).ref || '').trim();
      if (inviteCodeParam) {
        const usersRes = await fd53ListRows('users', undefined, 2000).catch(() => ({ ok: false, items: [] as Fd53Row[] }));
        const inviter = usersRes.ok ? usersRes.items.find((u) => {
          const uCode = String(u.invitecode || u.username || '').trim().toLowerCase();
          return uCode === inviteCodeParam.toLowerCase();
        }) : undefined;
        if (inviter && String(inviter.id) !== dbUserId) {
          const inviterUserId = String(inviter.id);
          const existingRef = await fd53ListRows('user_referrals', undefined, 5000).catch(() => ({ ok: false, items: [] as Fd53Row[] }));
          const alreadyLinked = existingRef.ok && existingRef.items.some((r) => String(r.inviteeuserid) === dbUserId);
          if (!alreadyLinked) {
            await fd53InsertRow('user_referrals', {
              referralid: `ref_${crypto.randomUUID()}`,
              inviteruserid: inviterUserId,
              inviteeuserid: dbUserId,
              code: inviteCodeParam,
              commissionpaid: false,
              commissionamountngn: 0,
              createdat: new Date().toISOString(),
              updatedat: new Date().toISOString(),
            }).catch(() => {});
          }
        }
      }
      const authState = await resolveAuthoritativeUserState(dbUserId, parsed.user.email);
      const detected = detectCountryFromRequest(req);
      const chosenCountry =
        typeof countryCode === 'string' && countryCode.trim()
          ? getCountrySpec(countryCode)
          : detected;
      try {
        await upsertUserPreferenceOnFd53(dbUserId, {
          language: requestedLanguage,
          countryCode: chosenCountry.countryCode,
          currencyCode: chosenCountry.currencyCode,
          ageVerified: Boolean(ageVerified),
          complianceAccepted: Boolean(ageVerified),
        });
      } catch (err) {
        console.error('[Nyvora] Could not save signup language preference', err);
      }

      const profiles = await listUserProfilesOnFd53(
        { id: dbUserId, username: parsed.user.username, avatarEmoji: parsed.user.avatarEmoji },
        chosenCountry.countryCode,
        chosenCountry.currencyCode
      );
      const activeProfile = profiles.find((p) => p.isActive) || profiles[0];
      const session = await issueUserSessionOnFd53({
        userId: dbUserId,
        email: parsed.user.email,
        username: parsed.user.username,
        role: authState.role,
        provider: 'fd53',
        activeProfileId: activeProfile.profileId,
      });

      const canonicalUser = {
        ...parsed.user,
        id: dbUserId,
        authId: parsed.user.authId,
        role: authState.role,
        staffStatus: authState.staffStatus,
        language: requestedLanguage,
        activeProfileId: activeProfile.profileId,
      };
      return res.status(fd53.status >= 200 && fd53.status < 300 ? fd53.status : 201).json({
        ok: true,
        data: {
          ...parsed.extra,
          token: parsed.token,
          refreshToken: session.refreshToken,
          user: canonicalUser,
          activeProfile,
        },
        token: parsed.token,
        refreshToken: session.refreshToken,
        user: canonicalUser,
        activeProfile,
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: {
          code: 'fd53_unreachable',
          message: err instanceof Error ? err.message : 'Unable to reach FD53 backend',
        },
      });
    }
  };
  app.post('/api/v1/auth/signup', handleSignup);
  app.post('/api/v1/auth/register', handleSignup);

  // 2. Login (FD53 POST /v1/auth/login)
  app.post('/api/v1/auth/login', async (req, res) => {
    try {
      const { email, password } = req.body as Record<string, string>;
      const fd53 = await callFd53('/auth/login', {
        method: 'POST',
        body: { email: (email || '').trim(), password: password || '' },
      });
      if (!fd53.ok) {
        const errInfo = extractBackendErrorInfo(fd53.data, fd53.status, fd53.rawText);
        return res.status(fd53.status >= 400 ? fd53.status : 401).json({
          ok: false,
          error: { code: errInfo.code, message: errInfo.message },
        });
      }

      const parsed = parseAuthSuccessPayload(fd53.data, {
        status: fd53.status,
        rawText: fd53.rawText,
        requireToken: true,
        endpointLabel: 'FD53 Login',
      });
      if (!parsed.ok) {
        return res.status(parsed.isFormatError ? 502 : 401).json({
          ok: false,
          error: { code: parsed.code, message: parsed.message },
        });
      }

      const dbUserId = await ensureDbUserOnFd53(parsed.user, parsed.token).catch(() => parsed.user.id);
      const cachedEntry = emailToDbUserCache.get(parsed.user.email.trim().toLowerCase());
      const authState = await resolveAuthoritativeUserState(dbUserId, parsed.user.email, cachedEntry?.row);
      if (authState.banned) {
        return res.status(403).json({
          ok: false,
          error: {
            code: 'account_banned',
            message: authState.banReason || 'Account suspended by platform owner.',
          },
        });
      }
      const [profiles, language] = await Promise.all([
        listUserProfilesOnFd53({
          id: dbUserId,
          username: parsed.user.username,
          avatarEmoji: parsed.user.avatarEmoji,
        }),
        getUserLanguageOnFd53(dbUserId),
      ]);
      const activeProfile = profiles.find((p) => p.isActive) || profiles[0];
      const session = await issueUserSessionOnFd53({
        userId: dbUserId,
        email: parsed.user.email,
        username: parsed.user.username,
        role: authState.role,
        provider: 'fd53',
        activeProfileId: activeProfile.profileId,
      });
      const canonicalUser = {
        ...parsed.user,
        id: dbUserId,
        authId: parsed.user.authId,
        role: authState.role,
        permissions: authState.permissions,
        staffStatus: authState.staffStatus,
        language,
        activeProfileId: activeProfile.profileId,
      };
      return res.status(fd53.status >= 200 && fd53.status < 300 ? fd53.status : 200).json({
        ok: true,
        data: {
          ...parsed.extra,
          token: parsed.token,
          refreshToken: session.refreshToken,
          user: canonicalUser,
          activeProfile,
        },
        token: parsed.token,
        refreshToken: session.refreshToken,
        user: canonicalUser,
        activeProfile,
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: {
          code: 'fd53_unreachable',
          message: err instanceof Error ? err.message : 'Unable to reach FD53 backend',
        },
      });
    }
  });

  // 2a. Staff / Worker Portal Login (verifies salted scrypt credential on FD53 staff_members)
  app.post('/api/v1/staff/login', async (req, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const identifier = String(req.body?.email || req.body?.identifier || req.body?.username || '').trim();
      const password = String(req.body?.password || '');
      if (!identifier || !password) {
        return res.status(400).json({
          ok: false,
          error: { code: 'validation_error', message: 'Staff email/username and password are required.' },
        });
      }

      const [staffRes, usersRes, bansRes] = await Promise.all([
        fd53ListRows('staff_members', undefined, 500),
        fd53ListRows('users', undefined, 2000),
        fd53ListRows('user_bans', undefined, 500),
      ]);
      if (!staffRes.ok) {
        const formatted = formatFd53Failure(staffRes, 'verifying staff credentials');
        return res.status(formatted.status).json(formatted.payload);
      }

      const identLower = identifier.toLowerCase();
      const staffRow = staffRes.items.find((s) => {
        const em = String(s.email || '').trim().toLowerCase();
        const un = String(s.username || '').trim().toLowerCase();
        return em === identLower || (un && un === identLower);
      });

      if (!staffRow || !verifyStaffPassword(password, String(staffRow.passwordhash || ''))) {
        return res.status(401).json({
          ok: false,
          error: { code: 'invalid_credentials', message: 'Invalid staff email/username or password.' },
        });
      }

      if (normalizeStaffStatus(staffRow.status) === 'disabled') {
        return res.status(403).json({
          ok: false,
          error: { code: 'staff_disabled', message: 'This staff account is disabled. Contact the platform owner.' },
        });
      }

      const staffEmail = String(staffRow.email || identLower).trim().toLowerCase();
      const staffUsername = String(staffRow.username || staffEmail.split('@')[0] || 'Staff');
      const dbUserId = await ensureDbUserOnFd53({
        id: String(staffRow.userid || ''),
        username: staffUsername,
        email: staffEmail,
      });

      const activeBan = bansRes.ok
        ? bansRes.items.find(
            (b) =>
              Boolean(b.banned) &&
              (String(b.userid) === dbUserId ||
                String(b.email || '').trim().toLowerCase() === staffEmail)
          )
        : undefined;
      if (activeBan) {
        return res.status(403).json({
          ok: false,
          error: {
            code: 'account_banned',
            message: activeBan.reason ? String(activeBan.reason) : 'Account suspended by platform owner.',
          },
        });
      }

      if (String(staffRow.userid || '') !== dbUserId && staffRow.id) {
        await fd53PatchRow('staff_members', String(staffRow.id), {
          userid: dbUserId,
          updatedat: new Date().toISOString(),
        }).catch(() => {});
      }

      const staffStatus = normalizeStaffStatus(staffRow.status);
      const staffRole = staffStatus === 'active' ? normalizeAssignableStaffRole(staffRow.role) : ('player' as const);
      const permissions = parseStaffPermissionsFromRow(staffRow);
      const profiles = await listUserProfilesOnFd53({
        id: dbUserId,
        username: staffUsername,
        avatarEmoji: '🛡️',
      });
      const activeProfile = profiles.find((p) => p.isActive) || profiles[0];

      const session = await issueUserSessionOnFd53({
        userId: dbUserId,
        email: staffEmail,
        username: staffUsername,
        role: staffRole,
        provider: 'fd53',
        activeProfileId: activeProfile.profileId,
      });

      await writeAuditLog({
        eventType: 'staff_login',
        actorUserId: dbUserId,
        details: { staffId: String(staffRow.staffid || staffRow.id), role: staffRole, permissions },
      }).catch(() => {});

      const canonicalUser = {
        id: dbUserId,
        authId: dbUserId,
        username: staffUsername,
        email: staffEmail,
        role: staffRole,
        permissions,
        staffStatus,
        avatarEmoji: activeProfile.avatarEmoji || '🛡️',
        pushEnabled: true,
        activeProfileId: activeProfile.profileId,
      };

      return res.json({
        ok: true,
        token: session.sessionToken,
        refreshToken: session.refreshToken,
        user: canonicalUser,
        activeProfile,
        profiles,
      });
    } catch (err) {
      console.error('[POST /api/v1/staff/login]', err);
      return res.status(502).json({
        ok: false,
        error: {
          code: 'staff_login_failed',
          message: err instanceof Error ? err.message : 'Unable to complete staff sign-in',
        },
      });
    }
  });

  // 2b. Session Refresh (restores session cleanly without forcing re-login on transient expirations)
  app.post('/api/v1/auth/refresh', async (req, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const bodyToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken.trim() : '';
      const headerToken = typeof req.headers['x-refresh-token'] === 'string' ? req.headers['x-refresh-token'].trim() : '';
      const refreshToken = bodyToken || headerToken;
      if (!refreshToken) {
        return res.status(400).json({
          ok: false,
          error: { code: 'missing_refresh_token', message: 'Refresh token is required' },
        });
      }

      const hash = crypto.createHash('sha256').update(refreshToken).digest('hex');
      const sessionsRes = await fd53ListRows('user_sessions', undefined, 500);
      const nowMs = Date.now();
      const sesRow = sessionsRes.ok
        ? sessionsRes.items.find((s) => String(s.refreshtokenhash || '') === hash)
        : undefined;

      if (sesRow) {
        const expMs = Date.parse(String(sesRow.expiresat || ''));
        if (Boolean(sesRow.revoked) || !Number.isFinite(expMs) || expMs <= nowMs) {
          return res.status(401).json({
            ok: false,
            error: { code: 'session_expired', message: 'Refresh token expired or revoked. Please log in again.' },
          });
        }
        const usersRes = await fd53ListRows('users', undefined, 500);
        const uRow = usersRes.ok
          ? usersRes.items.find(
              (u) =>
                String(u.id) === String(sesRow.userid) ||
                String(u.email || '').trim().toLowerCase() === String(sesRow.email || '').trim().toLowerCase()
            )
          : undefined;

        const userId = String(uRow?.id || sesRow.userid);
        const email = String(uRow?.email || sesRow.email || '');
        const username = String(uRow?.name || (email ? email.split('@')[0] : 'Player'));
        const authState = await resolveAuthoritativeUserState(userId, email, uRow);
        if (authState.banned) {
          return res.status(403).json({
            ok: false,
            error: {
              code: 'account_banned',
              message: authState.banReason || 'Account suspended by platform owner.',
            },
          });
        }
        const role = authState.role;

        const profiles = await listUserProfilesOnFd53({ id: userId, username, avatarEmoji: '✨' });
        const preferredProfile = String(sesRow.activeprofileid || '');
        const activeProfile =
          profiles.find((p) => p.profileId === preferredProfile) ||
          profiles.find((p) => p.isActive) ||
          profiles[0];

        const nextSession = await issueUserSessionOnFd53({
          userId,
          email,
          username,
          role,
          provider: 'refresh',
          activeProfileId: activeProfile.profileId,
        });
        await fd53PatchRow('user_sessions', sesRow.id, {
          revoked: true,
          updatedat: new Date().toISOString(),
        }).catch(() => {});

        const canonicalUser = {
          id: userId,
          authId: userId,
          username,
          email,
          role,
          permissions: authState.permissions,
          staffStatus: authState.staffStatus,
          phone: uRow?.phone ? String(uRow.phone) : null,
          avatarEmoji: activeProfile.avatarEmoji || '✨',
          pushEnabled: true,
          activeProfileId: activeProfile.profileId,
        };
        return res.json({
          ok: true,
          token: nextSession.sessionToken,
          refreshToken: nextSession.refreshToken,
          user: canonicalUser,
          activeProfile,
          profiles,
        });
      }

      // Fallback: check upstream FD53 /auth/refresh if token originated directly from FD53
      const fd53 = await callFd53('/auth/refresh', {
        method: 'POST',
        body: { refreshToken },
      });
      if (!fd53.ok) {
        return res.status(401).json({
          ok: false,
          error: { code: 'session_expired', message: 'Session expired. Please sign in again.' },
        });
      }
      const parsed = parseAuthSuccessPayload(fd53.data, {
        status: fd53.status,
        rawText: fd53.rawText,
        requireToken: true,
        endpointLabel: 'FD53 Refresh',
      });
      if (!parsed.ok) {
        return res.status(401).json({
          ok: false,
          error: { code: 'session_expired', message: 'Session expired. Please sign in again.' },
        });
      }
      const dbUserId = await ensureDbUserOnFd53(parsed.user, parsed.token).catch(() => parsed.user.id);
      const authState = await resolveAuthoritativeUserState(dbUserId, parsed.user.email);
      if (authState.banned) {
        return res.status(403).json({
          ok: false,
          error: {
            code: 'account_banned',
            message: authState.banReason || 'Account suspended by platform owner.',
          },
        });
      }
      const profiles = await listUserProfilesOnFd53({
        id: dbUserId,
        username: parsed.user.username,
        avatarEmoji: parsed.user.avatarEmoji,
      });
      const activeProfile = profiles.find((p) => p.isActive) || profiles[0];
      return res.json({
        ok: true,
        token: parsed.token,
        refreshToken: parsed.refreshToken || refreshToken,
        user: {
          ...parsed.user,
          id: dbUserId,
          role: authState.role,
          permissions: authState.permissions,
          activeProfileId: activeProfile.profileId,
        },
        activeProfile,
        profiles,
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: {
          code: 'refresh_failed',
          message: err instanceof Error ? err.message : 'Unable to refresh session',
        },
      });
    }
  });

  // 2c. Google OAuth (Web Popup + Native ID Token)
  app.get('/api/v1/auth/google/url', async (req, res) => {
    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) {
      return res.status(503).json({
        ok: false,
        error: {
          code: 'google_oauth_not_configured',
          message:
            'Google Sign-In requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET environment variables on the server.',
        },
      });
    }

    const mode = String(req.query.mode || 'login');
    const state = crypto.randomBytes(24).toString('hex');
    googleOAuthStateMap.set(state, { createdAtMs: Date.now(), mode });
    // Prune stale states
    const cutoff = Date.now() - 10 * 60_000;
    for (const [k, v] of googleOAuthStateMap.entries()) {
      if (v.createdAtMs < cutoff) googleOAuthStateMap.delete(k);
    }

    const redirectUri = getGoogleRedirectUri();
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      access_type: 'offline',
      prompt: 'select_account',
      state,
    });
    const url = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
    return res.json({ ok: true, url, redirectUri });
  });

  const handleGoogleCallback = async (req: Request, res: Response) => {
    const renderCallbackHtml = (payload: { ok: boolean; handoffCode?: string; error?: string }) => {
      const safeJson = JSON.stringify({
        type: 'nyvora-google-auth',
        ok: payload.ok,
        ...(payload.handoffCode ? { handoffCode: payload.handoffCode } : {}),
        ...(payload.error ? { error: payload.error } : {}),
      });
      const safeStatusText = payload.ok
        ? 'Google sign-in successful. Returning to Nyvora...'
        : `Google sign-in failed: ${escapeHtmlText(payload.error || 'Authentication failed')}`;
      return res.setHeader('Content-Type', 'text/html; charset=utf-8').send(`<!doctype html>
<html>
  <head><title>Nyvora Google Sign-In</title></head>
  <body style="font-family:system-ui,-apple-system,sans-serif;background:#090b10;color:#fff;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
    <div>
      <p style="font-size:15px;margin-bottom:8px;">${safeStatusText}</p>
      <p style="font-size:12px;color:#9ca3af;">You can close this window if it does not close automatically.</p>
    </div>
    <script>
      try {
        if (window.opener) {
          window.opener.postMessage(${safeJson}, '*');
          window.close();
        }
      } catch (e) {}
    </script>
  </body>
</html>`);
    };

    try {
      const code = typeof req.query.code === 'string' ? req.query.code : '';
      const state = typeof req.query.state === 'string' ? req.query.state : '';
      const errorParam = typeof req.query.error === 'string' ? req.query.error : '';

      if (errorParam) {
        return renderCallbackHtml({ ok: false, error: errorParam });
      }
      if (!code || !state || !googleOAuthStateMap.has(state)) {
        return renderCallbackHtml({ ok: false, error: 'Invalid or expired Google OAuth state' });
      }
      googleOAuthStateMap.delete(state);

      const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
      const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
      if (!clientId || !clientSecret) {
        return renderCallbackHtml({ ok: false, error: 'Google OAuth server credentials missing' });
      }

      const redirectUri = getGoogleRedirectUri();
      const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }).toString(),
      });
      const tokenJson = (await tokenResp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!tokenResp.ok || !tokenJson.access_token) {
        return renderCallbackHtml({
          ok: false,
          error: String(tokenJson.error_description || tokenJson.error || 'Token exchange failed'),
        });
      }

      const userInfoResp = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${String(tokenJson.access_token)}` },
      });
      const userInfo = (await userInfoResp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!userInfoResp.ok || !userInfo.sub || !userInfo.email || userInfo.email_verified !== true) {
        return renderCallbackHtml({
          ok: false,
          error: 'Google account email must be verified',
        });
      }

      const detected = detectCountryFromRequest(req);
      const authResult = await findOrCreateGoogleUserOnFd53({
        googleSub: String(userInfo.sub),
        email: String(userInfo.email),
        name: String(userInfo.name || String(userInfo.email).split('@')[0]),
        picture: typeof userInfo.picture === 'string' ? userInfo.picture : undefined,
        countryCode: detected.countryCode,
      });

      const handoffCode = `gho_${crypto.randomBytes(24).toString('hex')}`;
      googleOAuthHandoffMap.set(handoffCode, {
        token: authResult.token,
        refreshToken: authResult.refreshToken,
        user: authResult.user,
        activeProfile: authResult.activeProfile,
        expiresAtMs: Date.now() + 2 * 60_000,
      });

      return renderCallbackHtml({ ok: true, handoffCode });
    } catch (err) {
      return renderCallbackHtml({
        ok: false,
        error: err instanceof Error ? err.message : 'Google sign-in failed',
      });
    }
  };
  app.get(['/auth/google/callback', '/auth/google/callback/'], handleGoogleCallback);

  app.post('/api/v1/auth/google/exchange', async (req, res) => {
    const handoffCode = typeof req.body?.handoffCode === 'string' ? req.body.handoffCode.trim() : '';
    const record = handoffCode ? googleOAuthHandoffMap.get(handoffCode) : undefined;
    if (handoffCode) googleOAuthHandoffMap.delete(handoffCode);
    if (!record || record.expiresAtMs <= Date.now()) {
      return res.status(401).json({
        ok: false,
        error: { code: 'invalid_handoff_code', message: 'Google sign-in session expired. Please try again.' },
      });
    }
    return res.json({
      ok: true,
      token: record.token,
      refreshToken: record.refreshToken,
      user: record.user,
      activeProfile: record.activeProfile,
    });
  });

  app.post('/api/v1/auth/google/native', async (req, res) => {
    try {
      const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
      if (!idToken) {
        return res.status(400).json({
          ok: false,
          error: { code: 'missing_id_token', message: 'Google idToken is required' },
        });
      }
      const infoResp = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
      );
      const info = (await infoResp.json().catch(() => ({}))) as Record<string, unknown>;
      const configuredClientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
      const emailVerified = info.email_verified === true || info.email_verified === 'true';
      if (
        !infoResp.ok ||
        !info.sub ||
        !info.email ||
        !emailVerified ||
        (configuredClientId && String(info.aud || '') !== configuredClientId)
      ) {
        return res.status(401).json({
          ok: false,
          error: { code: 'invalid_google_token', message: 'Unable to verify Google ID token' },
        });
      }
      const detected = detectCountryFromRequest(req);
      const authResult = await findOrCreateGoogleUserOnFd53({
        googleSub: String(info.sub),
        email: String(info.email),
        name: String(info.name || String(info.email).split('@')[0]),
        picture: typeof info.picture === 'string' ? info.picture : undefined,
        countryCode: detected.countryCode,
      });
      return res.json({
        ok: true,
        token: authResult.token,
        refreshToken: authResult.refreshToken,
        user: authResult.user,
        activeProfile: authResult.activeProfile,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to verify Google account';
      if (msg.startsWith('ACCOUNT_BANNED:')) {
        return res.status(403).json({
          ok: false,
          error: { code: 'account_banned', message: msg.replace('ACCOUNT_BANNED:', '') },
        });
      }
      return res.status(502).json({
        ok: false,
        error: {
          code: 'google_auth_failed',
          message: msg,
        },
      });
    }
  });

  // 3. GET /auth/me (includes activeProfile + player profiles)
  app.get('/api/v1/auth/me', requireAuth, async (req: AuthedRequest, res) => {
    const [loc, profiles] = await Promise.all([
      resolveVisitorLocaleAndCurrency(req, req.user!.id),
      listUserProfilesOnFd53({
        id: req.user!.id,
        username: req.user!.username,
        avatarEmoji: req.user!.avatarEmoji,
      }),
    ]);
    // The FD53 identity is the shared source of truth across apps; the local
    // preference row mirrors it for fast startup reads.
    let language = loc.preference?.language ?? DEFAULT_LANGUAGE;
    if (req.bearerToken) {
      const core = await callFd53('/users/me/language', {
        bearerToken: req.bearerToken,
      }).catch(() => null);
      const coreData = (core?.data ?? {}) as Record<string, unknown>;
      const coreLanguage = normalizeLanguage(
        String((coreData.data as Record<string, unknown> | undefined)?.language ?? coreData.language ?? '')
      );
      if (core?.ok && coreLanguage) language = coreLanguage;
    }
    const activeProfile =
      profiles.find((p) => p.profileId === req.activeProfileId) ||
      profiles.find((p) => p.isActive) ||
      profiles[0];
    res.json({
      ok: true,
      data: {
        user: {
          ...req.user,
          language,
          activeProfileId: activeProfile.profileId,
        },
        preferences: loc.preference,
        activeProfile,
        profiles,
      },
    });
  });

  // 4. Profile (supports both FD53 Bearer tokens and Nyvora session JWTs from Google/Refresh)
  const handleProfileGet = async (req: AuthedRequest, res: Response) => {
    if (req.isSessionJwt || !req.bearerToken) {
      const profiles = await listUserProfilesOnFd53({
        id: req.user!.id,
        username: req.user!.username,
        avatarEmoji: req.user!.avatarEmoji,
      });
      const activeProfile =
        profiles.find((p) => p.profileId === req.activeProfileId) ||
        profiles.find((p) => p.isActive) ||
        profiles[0];
      return res.json({
        ok: true,
        data: { ...req.user, activeProfileId: activeProfile.profileId, activeProfile, profiles },
      });
    }
    const fd53 = await callFd53('/users/me', { method: 'GET', bearerToken: req.bearerToken });
    return res.status(fd53.status).json(fd53.data);
  };
  app.get('/api/v1/profile', requireAuth, handleProfileGet);
  app.get('/api/v1/users/me', requireAuth, handleProfileGet);

  const handleProfilePatch = async (req: AuthedRequest, res: Response) => {
    const { username, phone, avatarEmoji, pushEnabled, language } = req.body as Record<string, unknown>;
    const normalizedLanguage =
      typeof language === 'string' ? normalizeLanguage(language) : undefined;
    if (typeof language === 'string' && !normalizedLanguage) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'invalid_language',
          message: `"${language}" is not a valid BCP 47 language tag.`,
        },
      });
    }
    if (normalizedLanguage) {
      await upsertUserPreferenceOnFd53(req.user!.id, { language: normalizedLanguage });
      // Mirror onto the FD53 identity so the language follows this account
      // into every other FD53 app, not just Nyvora.
      if (req.bearerToken) {
        const core = await callFd53('/users/me/language', {
          method: 'PUT',
          body: { language: normalizedLanguage },
          bearerToken: req.bearerToken,
        }).catch(() => null);
        if (!core?.ok) {
          console.error('[Nyvora] Could not mirror language to FD53 identity', core?.status);
        }
      }
    }
    const body: Record<string, unknown> = {};
    if (normalizedLanguage) body.language = normalizedLanguage;
    if (typeof username === 'string' && username.trim()) {
      body.name = username.trim();
      body.username = username.trim();
    }
    if (typeof phone === 'string') body.phone = phone.trim();
    if (avatarEmoji !== undefined || pushEnabled !== undefined) {
      body.profile = {
        ...(avatarEmoji !== undefined ? { avatarEmoji } : {}),
        ...(pushEnabled !== undefined ? { pushEnabled } : {}),
      };
    }

    if (req.isSessionJwt || !req.bearerToken) {
      const usersRes = await fd53ListRows('users', undefined, 500);
      const uRow = usersRes.items.find((u) => String(u.id) === req.user!.id);
      if (uRow?.id) {
        const patch: Record<string, unknown> = {};
        if (typeof username === 'string' && username.trim()) patch.name = username.trim();
        if (typeof phone === 'string') patch.phone = phone.trim();
        if (Object.keys(patch).length > 0) {
          await fd53PatchRow('users', uRow.id, patch).catch(() => {});
        }
      }
      const profiles = await listUserProfilesOnFd53({
        id: req.user!.id,
        username: typeof username === 'string' && username.trim() ? username.trim() : req.user!.username,
        avatarEmoji: typeof avatarEmoji === 'string' ? avatarEmoji : req.user!.avatarEmoji,
      });
      const activeProf = profiles.find((p) => p.profileId === req.activeProfileId) || profiles[0];
      if (activeProf?.id && (typeof avatarEmoji === 'string' || (typeof username === 'string' && username.trim()))) {
        await fd53PatchRow('player_profiles', activeProf.id, {
          ...(typeof avatarEmoji === 'string' ? { avataremoji: avatarEmoji } : {}),
          updatedat: new Date().toISOString(),
        }).catch(() => {});
      }
      const updatedUser = normalizeUser({
        ...req.user!.raw,
        ...(typeof username === 'string' && username.trim()
          ? { name: username.trim(), username: username.trim() }
          : {}),
        ...(typeof phone === 'string' ? { phone: phone.trim() } : {}),
        ...(avatarEmoji !== undefined ? { avatarEmoji } : {}),
        ...(pushEnabled !== undefined ? { pushEnabled } : {}),
        ...(normalizedLanguage ? { language: normalizedLanguage } : {}),
      });
      return res.json({
        ok: true,
        data: { user: { ...updatedUser, id: req.user!.id, activeProfileId: req.activeProfileId } },
      });
    }

    const fd53 = await callFd53('/users/me', {
      method: 'PATCH',
      body,
      bearerToken: req.bearerToken,
    });
    if (!fd53.ok) return res.status(fd53.status).json(fd53.data);
    const updatedUser = normalizeUser({
      ...req.user!.raw,
      ...(typeof username === 'string' && username.trim()
        ? { name: username.trim(), username: username.trim() }
        : {}),
      ...(typeof phone === 'string' ? { phone: phone.trim() } : {}),
      ...(avatarEmoji !== undefined ? { avatarEmoji } : {}),
      ...(pushEnabled !== undefined ? { pushEnabled } : {}),
      ...(normalizedLanguage ? { language: normalizedLanguage } : {}),
    });
    return res.json({
      ok: true,
      data: {
        user: { ...updatedUser, id: req.user!.id, activeProfileId: req.activeProfileId },
        fd53Profile: fd53.data?.data,
      },
    });
  };
  app.patch('/api/v1/auth/me', requireAuth, handleProfilePatch);
  app.patch('/api/v1/users/me', requireAuth, handleProfilePatch);

  // 4b. Multi-Profile / Sub-Accounts per User Identity (each sub-profile keeps an isolated wallet & ledger)
  async function decorateProfilesWithBalances(
    userId: string,
    profiles: PlayerProfileRecord[],
    displayCurrency: string,
    fx: FxRateBundle,
    bearerToken?: string
  ) {
    return Promise.all(
      profiles.map(async (p) => {
        const w = await buildWalletSummary(userId, displayCurrency, fx, bearerToken, p.profileId);
        return {
          ...p,
          canonicalBalanceNgn: w.canonicalBalanceNgn,
          displayBalance: w.balance,
          displayCurrency: w.currency,
          formattedBalance: w.formattedBalance,
        };
      })
    );
  }

  app.get('/api/v1/profiles', requireAuth, async (req: AuthedRequest, res) => {
    const [fx, loc, profiles] = await Promise.all([
      getFxRates(),
      resolveVisitorLocaleAndCurrency(req, req.user!.id),
      listUserProfilesOnFd53({
        id: req.user!.id,
        username: req.user!.username,
        avatarEmoji: req.user!.avatarEmoji,
      }),
    ]);
    const decorated = await decorateProfilesWithBalances(
      req.user!.id,
      profiles,
      loc.currencyCode,
      fx,
      req.bearerToken
    );
    const activeProfile =
      decorated.find((p) => p.profileId === req.activeProfileId) ||
      decorated.find((p) => p.isActive) ||
      decorated[0];
    return res.json({ ok: true, activeProfile, profiles: decorated });
  });

  app.post('/api/v1/profiles', requireAuth, async (req: AuthedRequest, res) => {
    const displayName = String(req.body?.displayName || '').trim();
    const avatarEmoji = String(req.body?.avatarEmoji || '🎮').trim() || '🎮';
    if (displayName.length < 2 || displayName.length > 40) {
      return res.status(400).json({
        ok: false,
        error: { code: 'validation_error', message: 'Profile name must be 2–40 characters' },
      });
    }
    const existing = await listUserProfilesOnFd53({
      id: req.user!.id,
      username: req.user!.username,
      avatarEmoji: req.user!.avatarEmoji,
    });
    if (existing.length >= 8) {
      return res.status(400).json({
        ok: false,
        error: { code: 'profile_limit_reached', message: 'Maximum 8 player profiles allowed per account' },
      });
    }
    const [fx, loc] = await Promise.all([
      getFxRates(),
      resolveVisitorLocaleAndCurrency(req, req.user!.id),
    ]);
    const now = new Date().toISOString();
    const profileId = `prof_${crypto.randomUUID().slice(0, 12)}`;
    const countrySpec = getCountrySpec(
      typeof req.body?.countryCode === 'string' && req.body.countryCode ? req.body.countryCode : loc.countryCode
    );
    const currencySpec = getCurrencySpec(
      typeof req.body?.currencyCode === 'string' && req.body.currencyCode
        ? req.body.currencyCode
        : loc.currencyCode
    );
    await fd53InsertRow('player_profiles', {
      profileid: profileId,
      userid: req.user!.id,
      displayname: displayName,
      avataremoji: avatarEmoji,
      isprimary: false,
      isactive: false,
      countrycode: countrySpec.countryCode,
      currencycode: currencySpec.currencyCode,
      createdat: now,
      updatedat: now,
    });
    invalidateFd53TableCache('player_profiles');
    const updatedProfiles = await listUserProfilesOnFd53({
      id: req.user!.id,
      username: req.user!.username,
      avatarEmoji: req.user!.avatarEmoji,
    });
    const decorated = await decorateProfilesWithBalances(
      req.user!.id,
      updatedProfiles,
      loc.currencyCode,
      fx,
      req.bearerToken
    );
    const created = decorated.find((p) => p.profileId === profileId) || decorated[decorated.length - 1];
    return res.status(201).json({ ok: true, profile: created, profiles: decorated });
  });

  app.post('/api/v1/profiles/:profileId/switch', requireAuth, async (req: AuthedRequest, res) => {
    const targetId = String(req.params.profileId);
    const [fx, loc, profiles] = await Promise.all([
      getFxRates(),
      resolveVisitorLocaleAndCurrency(req, req.user!.id),
      listUserProfilesOnFd53({
        id: req.user!.id,
        username: req.user!.username,
        avatarEmoji: req.user!.avatarEmoji,
      }),
    ]);
    const target = profiles.find((p) => p.profileId === targetId || p.id === targetId);
    if (!target) {
      return res.status(404).json({
        ok: false,
        error: { code: 'profile_not_found', message: 'Player profile not found' },
      });
    }
    const now = new Date().toISOString();
    await Promise.all(
      profiles
        .filter((p) => Boolean(p.id))
        .map((p) =>
          fd53PatchRow('player_profiles', String(p.id), {
            isactive: p.profileId === target.profileId,
            updatedat: now,
          }).catch(() => null)
        )
    );
    invalidateFd53TableCache('player_profiles');
    const refreshed = await listUserProfilesOnFd53({
      id: req.user!.id,
      username: req.user!.username,
      avatarEmoji: req.user!.avatarEmoji,
    });
    const decorated = await decorateProfilesWithBalances(
      req.user!.id,
      refreshed,
      loc.currencyCode,
      fx,
      req.bearerToken
    );
    const activeProfile = decorated.find((p) => p.profileId === target.profileId) || decorated[0];
    const wallet = await buildWalletSummary(
      req.user!.id,
      loc.currencyCode,
      fx,
      req.bearerToken,
      activeProfile.profileId
    );
    return res.json({ ok: true, activeProfile, profiles: decorated, wallet });
  });

  app.patch('/api/v1/profiles/:profileId', requireAuth, async (req: AuthedRequest, res) => {
    const targetId = String(req.params.profileId);
    const profiles = await listUserProfilesOnFd53({
      id: req.user!.id,
      username: req.user!.username,
      avatarEmoji: req.user!.avatarEmoji,
    });
    const target = profiles.find((p) => p.profileId === targetId || p.id === targetId);
    if (!target) {
      return res.status(404).json({
        ok: false,
        error: { code: 'profile_not_found', message: 'Player profile not found' },
      });
    }
    const patch: Record<string, unknown> = { updatedat: new Date().toISOString() };
    if (typeof req.body?.displayName === 'string' && req.body.displayName.trim().length >= 2) {
      patch.displayname = req.body.displayName.trim();
    }
    if (typeof req.body?.avatarEmoji === 'string' && req.body.avatarEmoji.trim()) {
      patch.avataremoji = req.body.avatarEmoji.trim();
    }
    if (target.id) {
      await fd53PatchRow('player_profiles', String(target.id), patch);
    }
    invalidateFd53TableCache('player_profiles');
    const refreshed = await listUserProfilesOnFd53({
      id: req.user!.id,
      username: req.user!.username,
      avatarEmoji: req.user!.avatarEmoji,
    });
    return res.json({ ok: true, profiles: refreshed });
  });

  // 8. Logout (revokes persisted user_sessions + forwards FD53 logout if bearer token is FD53-issued)
  app.post('/api/v1/auth/logout', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const refreshToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken.trim() : '';

    if (token || refreshToken) {
      const jwtClaims = token ? verifyNyvoraSessionJwt(token) : null;
      const refreshHash = refreshToken
        ? crypto.createHash('sha256').update(refreshToken).digest('hex')
        : '';
      const sessionsRes = await fd53ListRows('user_sessions', undefined, 500).catch(() => null);
      if (sessionsRes?.ok) {
        const matches = sessionsRes.items.filter(
          (s) =>
            !s.revoked &&
            ((jwtClaims && String(s.sessionid) === jwtClaims.sessionId) ||
              (refreshHash && String(s.refreshtokenhash) === refreshHash))
        );
        await Promise.all(
          matches.map((s) =>
            fd53PatchRow('user_sessions', s.id, {
              revoked: true,
              updatedat: new Date().toISOString(),
            }).catch(() => null)
          )
        );
      }
      if (jwtClaims) {
        return res.json({ ok: true, message: 'Logged out successfully' });
      }
    }

    const fd53 = await callFd53('/auth/logout', { method: 'POST', bearerToken: token || undefined });
    return res.status(fd53.status).json(fd53.data);
  });

  console.log('NYVORA_PATCHED_MARKER_LOADED', process.cwd());
  // Password reset (FD53-issued token, Nyvora-branded delivery).
  // The token is created and later validated by FD53; Nyvora builds the
  // https://nyvora.com.ng/reset-password link and sends the branded email.
  app.post('/api/v1/auth/forgot-password', async (req, res) => {
    const genericMessage =
      'If that email address has a Nyvora account, a reset link is on its way. Check your inbox and spam folder.';
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      if (!email || !email.includes('@')) {
        return res.status(400).json({
          ok: false,
          error: { code: 'invalid_email', message: 'Enter the email address on your Nyvora account.' },
        });
      }

      const fd53 = await callFd53('/auth/password/reset', {
        method: 'POST',
        body: { email, delivery: 'app' },
      });
      if (!fd53.ok) {
        const data = (fd53.data || {}) as Record<string, unknown>;
        const errObj = (data.error && typeof data.error === 'object' ? data.error : {}) as Record<
          string,
          unknown
        >;
        return res.status(fd53.status || 502).json({
          ok: false,
          error: {
            code: String(errObj.code || 'reset_request_failed'),
            message: String(
              errObj.message || 'Unable to request a password reset right now. Please try again.'
            ),
          },
        });
      }

      const data = (fd53.data || {}) as Record<string, unknown>;
      const token = typeof data.resetToken === 'string' ? data.resetToken.trim() : '';
      if (token) {
        const base = (process.env.APP_URL || 'https://nyvora.com.ng').trim().replace(/\/+$/, '');
        const resetLink = base + '/reset-password?token=' + encodeURIComponent(token);
        const mail = await sendPasswordResetEmail({ recipientEmail: email, resetLink });
        if (mail.ok) {
          // Never log the link itself (it carries the token) — only the host.
          console.log(
            '[Nyvora Password Reset] email accepted:',
            mail.messageId || 'no-message-id',
            'linkHost=' + new URL(base).host
          );
          return res.json({
            ok: true,
            message: genericMessage,
            expiresIn: typeof data.expiresIn === 'number' ? data.expiresIn : 1800,
            delivery: 'accepted',
            messageId: mail.messageId || null,
          });
        }
        console.error('[Nyvora Password Reset] email not delivered:', mail.error);
        return res.status(502).json({
          ok: false,
          error: {
            code: 'email_not_delivered',
            message: String(mail.error || 'Unable to send the password reset email. Please try again.'),
          },
          delivery: 'failed',
        });
      } else {
        // No token: the address has no account, or FD53 refused the request.
        // Logged without the address so the trail stays useful but not personal.
        console.warn(
          '[Nyvora Password Reset] no token issued:',
          'fd53Status=' + String(fd53.status),
          'status=' + String(data.status || ''),
          'delivery=' + String(data.delivery || '')
        );
      }

      return res.json({
        ok: true,
        message: genericMessage,
        expiresIn: typeof data.expiresIn === 'number' ? data.expiresIn : 1800,
      });
    } catch (err) {
      console.error('[Nyvora Password Reset] request failed:', err);
      return res.status(502).json({
        ok: false,
        error: {
          code: 'fd53_unreachable',
          message: 'Unable to reach the Nyvora account service. Please try again in a moment.',
        },
      });
    }
  });

  app.post('/api/v1/auth/reset-password', async (req, res) => {
    try {
      const token = String(req.body?.token || req.body?.resetToken || '').trim();
      const password = String(req.body?.password || req.body?.newPassword || '').trim();
      if (!token) {
        return res.status(400).json({
          ok: false,
          error: {
            code: 'invalid_token',
            message: 'This reset link is incomplete. Request a new one from the Nyvora sign-in screen.',
          },
        });
      }
      if (password.length < 8) {
        return res.status(400).json({
          ok: false,
          error: { code: 'weak_password', message: 'Choose a password with at least 8 characters.' },
        });
      }
      const fd53 = await callFd53('/auth/password/reset/confirm', {
        method: 'POST',
        // FD53's confirm endpoint reads the password field; newPassword is
        // kept for callers that use the documented name.
        body: { token, password, newPassword: password },
      });
      const data = (fd53.data || {}) as Record<string, unknown>;
      if (fd53.ok) {
        return res.json({
          ok: true,
          status: 'password_reset',
          message:
            typeof data.message === 'string' && data.message.trim()
              ? data.message
              : 'Your password was updated. Sign in with your new password.',
        });
      }
      const errObj = (data.error && typeof data.error === 'object' ? data.error : {}) as Record<
        string,
        unknown
      >;
      return res.status(fd53.status || 400).json({
        ok: false,
        error: {
          code: String(errObj.code || 'reset_failed'),
          message: String(
            errObj.message || 'We could not reset your password. Request a new link and try again.'
          ),
        },
      });
    } catch (err) {
      console.error('[Nyvora Password Reset] confirm failed:', err);
      return res.status(502).json({
        ok: false,
        error: {
          code: 'fd53_unreachable',
          message: 'Unable to reach the Nyvora account service. Please try again in a moment.',
        },
      });
    }
  });

  // Prize Image/Media Serving Endpoints (Public binary image/video proxy backed by memory/disk/FD53)
  app.get('/api/v1/prizes/images/:imageId', async (req, res) => {
    try {
      const resolved = await resolvePrizeImageBytes(String(req.params.imageId));
      if (!resolved) {
        return res.status(404).json({
          ok: false,
          error: { code: 'image_not_found', message: 'Prize media not found or missing stored bytes' },
        });
      }
      const buffer = resolved.buffer;
      const mimeType = resolved.mimeType;
      const total = buffer.length;
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=3600');

      const range = String(req.headers.range || '').trim();
      if (range) {
        const m = range.match(/^bytes=(\d*)-(\d*)$/);
        if (m) {
          const start = m[1] ? Number(m[1]) : 0;
          const end = m[2] ? Number(m[2]) : total - 1;
          if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end >= start && end < total) {
            const chunk = buffer.subarray(start, end + 1);
            res.status(206);
            res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
            res.setHeader('Content-Length', String(chunk.length));
            return res.send(chunk);
          }
        }
        res.status(416);
        res.setHeader('Content-Range', `bytes */${total}`);
        return res.end();
      }

      res.setHeader('Content-Length', String(total));
      return res.status(200).send(buffer);
    } catch (err) {
      console.error('[GET /api/v1/prizes/images/:imageId]', err);
      return res.status(500).json({
        ok: false,
        error: {
          code: 'image_read_failed',
          message: err instanceof Error ? err.message : 'Unable to read prize media',
        },
      });
    }
  });

  app.get('/api/v1/prizes/placeholder/:prizeType', (req, res) => {
    const prizeType = normalizePrizeType(req.params.prizeType);
    const label = typeof req.query.label === 'string' ? req.query.label : '';
    const buf = createPlaceholderPngBuffer(prizeType, label);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(buf);
  });

  // 5. Game Cards (Canonical NGN cards + Mega Jackpot + Preserved Legacy USD cards + Live Reservations)
  app.get('/api/v1/cards', async (req, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      await runOptionAMigrationIfNeeded().catch(() => null);
      await expireStaleReservations().catch(() => null);

      const { user, bearerToken } = await resolveOptionalUser(req);
      const [cfg, fx, loc] = await Promise.all([
        getOrInitPlatformConfig(),
        getFxRates(),
        resolveVisitorLocaleAndCurrency(req, user?.id),
      ]);

      const statusFilter = req.query.status ? String(req.query.status) : '';
      const includeLegacy = req.query.includeLegacy === '1';
      const inviteCodeParam = typeof req.query.inviteCode === 'string' ? req.query.inviteCode.trim() : '';
      const isOwnerViewer = user?.role === 'owner';

      const [cardsRes, purchasesRes, drawsRes, watchersRes, eventsRes, countersRes, megaRes, reservationsRes, configsRes, prizeLibRes, prizeImgRes] =
        await Promise.all([
          fd53ListRows('game_cards', bearerToken, 200),
          fd53ListRows('purchases', bearerToken, 20000),
          fd53ListRows('draws', bearerToken, 200),
          fd53ListRows('card_watchers', bearerToken, 500),
          fd53ListRows('draw_events', bearerToken, 400),
          fd53ListRows('mega_card_counters', undefined, 100),
          fd53ListRows('mega_reservations', undefined, 20000),
          fd53ListRows('slot_reservations', undefined, 5000),
          fd53ListRows('game_configs', undefined, 500),
          fd53ListRows('prize_library', undefined, 500),
          fd53ListRows('prize_images', undefined, 20000),
        ]);
      if (!cardsRes.ok) {
        const formatted = formatFd53Failure(cardsRes, 'loading game cards');
        return res.status(formatted.status).json(formatted.payload);
      }

      const configMap = buildGameConfigMap(configsRes.items);
      const activeReservations = reservationsRes.ok
        ? parseActiveReservationsFromRows(reservationsRes.items)
        : [];

      const built = await Promise.all(
        cardsRes.items
          .filter((c) => {
            const st = String(c.status || '').toLowerCase();
            return st !== 'paused' && st !== 'archived';
          })
          .map((c, idx) =>
            buildCardPayload(
              c,
              idx,
              purchasesRes.items,
              drawsRes.items,
              watchersRes.items,
              eventsRes.items,
              countersRes.items,
              megaRes.items,
              cfg,
              fx,
              loc.currencyCode,
              user?.id || null,
              activeReservations,
              configMap,
              loc.countryCode,
              canViewCardFinancialShares(user),
              { prizeLibrary: prizeLibRes.items, prizeImages: prizeImgRes.items }
            )
          )
      );

      const visibilityFiltered = built.filter((c) => {
        if (isOwnerViewer) return true;
        if (c.visibility === 'private') {
          if (!inviteCodeParam) return false;
          const meta = configMap.get(c.id);
          return Boolean(meta?.inviteCode && String(meta.inviteCode).trim() === inviteCodeParam);
        }
        return true;
      });

      const activeCards = includeLegacy ? visibilityFiltered : visibilityFiltered.filter((c) => !c.isLegacyUsd);
      // Order: Mega Jackpot first or standard cards sorted by entryPriceNgn desc
      const sorted = [...activeCards].sort((a, b) => {
        if (a.cardType === 'mega_jackpot' && b.cardType !== 'mega_jackpot') return -1;
        if (b.cardType === 'mega_jackpot' && a.cardType !== 'mega_jackpot') return 1;
        return b.entryPriceNgn - a.entryPriceNgn;
      });
      const filtered = statusFilter ? sorted.filter((c) => c.status === statusFilter) : sorted;

      return res.json({
        ok: true,
        displayCurrency: loc.currencyCode,
        fxFetchedAt: fx.fetchedAt,
        cards: filtered,
      });
    } catch (err) {
      console.error('[GET /api/v1/cards]', err);
      return res.status(500).json({
        ok: false,
        error: {
          code: 'cards_load_failed',
          message: err instanceof Error ? err.message : 'Unable to load game cards',
        },
      });
    }
  });

  app.post('/api/v1/cards', requireAuth, requireStaffPermission('manage_cards'), async (req: AuthedRequest, res) => {
    try {
      const loc = await resolveVisitorLocaleAndCurrency(req, req.user!.id);
      const result = await createCardOnFd53(
        req.body as FutureGameConfigInput,
        req.user!.id,
        loc.currencyCode,
        req.bearerToken,
        canViewCardFinancialShares(req.user)
      );
      if (!result.ok) return res.status(result.status).json(result.data);
      await writeAuditLog({
        eventType: 'admin_action',
        actorUserId: req.user!.id,
        cardId: result.card.id,
        details: {
          action: 'create_card',
          title: result.card.title,
          entryPriceNgn: result.card.entryPriceNgn,
          totalSlots: result.card.totalSlots,
          winnersCount: result.card.winnersCount,
          gameType: result.card.gameType,
          prizeType: result.card.prizeType,
        },
      });
      return res.status(201).json({ ok: true, card: result.card });
    } catch (err) {
      console.error('[POST /api/v1/cards]', err);
      return res.status(500).json({
        ok: false,
        error: {
          code: 'card_create_failed',
          message: err instanceof Error ? err.message : 'Failed to create game card',
        },
      });
    }
  });

  app.get('/api/v1/cards/:cardId', async (req, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      await runOptionAMigrationIfNeeded().catch(() => null);
      await expireStaleReservations({ cardId: String(req.params.cardId) }).catch(() => null);
      const { user, bearerToken } = await resolveOptionalUser(req);
      const [cfg, fx, loc] = await Promise.all([
        getOrInitPlatformConfig(),
        getFxRates(),
        resolveVisitorLocaleAndCurrency(req, user?.id),
      ]);

      const [cardsRes, purchasesRes, drawsRes, watchersRes, eventsRes, countersRes, megaRes, reservationsRes, configsRes, prizeLibRes, prizeImgRes] =
        await Promise.all([
          fd53ListRows('game_cards', bearerToken, 200),
          fd53ListRows('purchases', bearerToken, 20000),
          fd53ListRows('draws', bearerToken, 200),
          fd53ListRows('card_watchers', bearerToken, 500),
          fd53ListRows('draw_events', bearerToken, 400),
          fd53ListRows('mega_card_counters', undefined, 100),
          fd53ListRows('mega_reservations', undefined, 20000),
          fd53ListRows('slot_reservations', undefined, 5000),
          fd53ListRows('game_configs', undefined, 500),
          fd53ListRows('prize_library', undefined, 500),
          fd53ListRows('prize_images', undefined, 20000),
        ]);
      if (!cardsRes.ok) {
        const formatted = formatFd53Failure(cardsRes, 'loading card details');
        return res.status(formatted.status).json(formatted.payload);
      }
      const idx = cardsRes.items.findIndex((c) => c.id === req.params.cardId);
      if (idx === -1) {
        return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Card not found' } });
      }
      const configMap = buildGameConfigMap(configsRes.items);
      const activeReservations = reservationsRes.ok
        ? parseActiveReservationsFromRows(reservationsRes.items, String(req.params.cardId))
        : [];
      const card = await buildCardPayload(
        cardsRes.items[idx],
        idx,
        purchasesRes.items,
        drawsRes.items,
        watchersRes.items,
        eventsRes.items,
        countersRes.items,
        megaRes.items,
        cfg,
        fx,
        loc.currencyCode,
        user?.id || null,
        activeReservations,
        configMap,
        loc.countryCode,
        canViewCardFinancialShares(user),
        { prizeLibrary: prizeLibRes.items, prizeImages: prizeImgRes.items }
      );
      const inviteCodeParam = typeof req.query.inviteCode === 'string' ? req.query.inviteCode.trim() : '';
      if (card.visibility === 'private' && user?.role !== 'owner') {
        const meta = configMap.get(card.id);
        if (!meta?.inviteCode || String(meta.inviteCode).trim() !== inviteCodeParam) {
          return res.status(403).json({
            ok: false,
            error: {
              code: 'private_game_invite_required',
              message: 'This game is private. A valid invite code is required to access it.',
            },
          });
        }
      }
      return res.json({ ok: true, card });
    } catch (err) {
      console.error('[GET /api/v1/cards/:cardId]', err);
      return res.status(500).json({
        ok: false,
        error: {
          code: 'card_detail_failed',
          message: err instanceof Error ? err.message : 'Unable to load card details',
        },
      });
    }
  });

  // Scalable Paginated & Searchable Number Picker (supports 600k Mega Jackpot + Configurable Slots up to 600,000 + 4 Reservation States)
  app.get('/api/v1/cards/:cardId/numbers', async (req, res) => {
    const { user, bearerToken } = await resolveOptionalUser(req);
    const cardId = String(req.params.cardId);
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(1000, Math.max(10, Number(req.query.pageSize || 100)));
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const filter = (['all', 'available', 'mine'].includes(String(req.query.filter))
      ? String(req.query.filter)
      : 'all') as 'all' | 'available' | 'mine';

    const [cardsRes, drawsRes, eventsRes, configsRes] = await Promise.all([
      fd53ListRows('game_cards', bearerToken, 200),
      fd53ListRows('draws', bearerToken, 200),
      fd53ListRows('draw_events', bearerToken, 400),
      fd53ListRows('game_configs', undefined, 300),
    ]);
    const cardRow = cardsRes.items.find((c) => c.id === cardId);
    if (!cardRow) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Card not found' } });
    }
    const configMap = buildGameConfigMap(configsRes.items);
    const completedDraws = drawsRes.items.filter(
      (d) => String(d.cardid) === cardId && String(d.status || '').toLowerCase() === 'completed'
    );
    const hasOpenDraw = drawsRes.items.some(
      (d) => String(d.cardid || d.cardId) === cardId && String(d.status || '').toLowerCase() !== 'completed'
    );
    const cardAllDrawIds = new Set(
      drawsRes.items.filter((d) => String(d.cardid || d.cardId) === cardId).map((d) => String(d.id))
    );
    const createdMeta = resolveCardCreatedMeta(eventsRes.items, cardId, cardAllDrawIds, configMap);
    const roundNumber = getRoundNumberForCard(
      cardRow,
      completedDraws,
      hasOpenDraw,
      openingRuntime.get(cardId)?.roundNumber
    );
    const isMega =
      String(createdMeta.cardType || '') === 'mega_jackpot' ||
      Number(cardRow.totalnumbers ?? 0) === MEGA_JACKPOT_SPEC.totalNumbers ||
      String(cardRow.title || '').toUpperCase().includes('MEGA JACKPOT');

    await expireStaleReservations({ cardId, roundNumber }).catch(() => null);

    if (isMega) {
      const result = await getMegaNumberPage({
        cardId,
        roundNumber,
        page,
        pageSize: Math.min(100, pageSize),
        search,
        filter,
        currentUserId: user?.id || null,
      });
      return res.json({ ok: true, cardType: 'mega_jackpot', ...result });
    }

    const configuredTotal = Number(createdMeta.totalSlots ?? cardRow.totalnumbers ?? CARD_TOTAL_SLOTS);
    const totalNumbers =
      Number.isFinite(configuredTotal) && configuredTotal >= 10 && configuredTotal <= 600000
        ? Math.trunc(configuredTotal)
        : CARD_TOTAL_SLOTS;

    const [purchasesRes, activeHolds] = await Promise.all([
      fd53ListRows('purchases', bearerToken, 20000),
      listActiveReservationsForCard(cardId, roundNumber),
    ]);
    const lastCompletedMs = getLastCompletedDrawTimestampMs(completedDraws);
    const roundPurchases = purchasesRes.items.filter((p) => {
      if (String(p.cardid) !== cardId) return false;
      if (lastCompletedMs > 0) {
        const ms = Date.parse(String(p.createdat || ''));
        return Number.isFinite(ms) && ms > lastCompletedMs;
      }
      return true;
    });
    const takenMap = new Map<number, { userId: string; purchasedAt: string }>();
    for (const p of roundPurchases) {
      takenMap.set(Number(p.number), { userId: String(p.userid), purchasedAt: String(p.createdat || '') });
    }
    const holdMap = new Map<number, ActiveReservationRecord>();
    for (const h of activeHolds) {
      if (!takenMap.has(h.slotNumber)) holdMap.set(h.slotNumber, h);
    }

    const hasExplicitPage = req.query.page !== undefined || totalNumbers > 100;
    const effectivePageSize = hasExplicitPage ? Math.min(100, pageSize) : totalNumbers;
    const cleanedSearch = search.trim();
    const numericSearch = cleanedSearch && /^\d+$/.test(cleanedSearch) ? Number(cleanedSearch) : null;
    const rangeMatch = cleanedSearch ? cleanedSearch.match(/^(\d+)\s*[-–]\s*(\d+)$/) : null;

    let slicedNums: number[] = [];
    let totalPages = 1;
    let safePage = page;
    let highlightedNumber: number | null = null;

    if (numericSearch !== null) {
      if (numericSearch >= 1 && numericSearch <= totalNumbers) {
        highlightedNumber = numericSearch;
        if (filter === 'mine') {
          const t = takenMap.get(numericSearch);
          const h = holdMap.get(numericSearch);
          const isMine = Boolean(
            (t && user?.id && t.userId === user.id) || (h && user?.id && h.userId === user.id)
          );
          if (isMine) slicedNums = [numericSearch];
          totalPages = 1;
          safePage = 1;
        } else {
          const targetPage = Math.ceil(numericSearch / effectivePageSize);
          totalPages = Math.max(1, Math.ceil(totalNumbers / effectivePageSize));
          safePage = targetPage;
          const sliceStart = (targetPage - 1) * effectivePageSize + 1;
          const sliceEnd = Math.min(totalNumbers, sliceStart + effectivePageSize - 1);
          for (let n = sliceStart; n <= sliceEnd; n++) {
            const t = takenMap.get(n);
            const h = holdMap.get(n);
            if (filter === 'available' && (t || h) && n !== numericSearch) continue;
            slicedNums.push(n);
          }
        }
      } else {
        totalPages = 1;
        safePage = 1;
      }
    } else if (rangeMatch) {
      const rStart = Math.max(1, Math.min(totalNumbers, Number(rangeMatch[1])));
      const rEnd = Math.max(rStart, Math.min(totalNumbers, Number(rangeMatch[2])));
      const matched: number[] = [];
      for (let n = rStart; n <= rEnd && matched.length < 1000; n++) {
        const t = takenMap.get(n);
        const h = holdMap.get(n);
        const matchesFilter =
          filter === 'all' ||
          (filter === 'available' && !t && !h) ||
          (filter === 'mine' &&
            Boolean((t && user?.id && t.userId === user.id) || (h && user?.id && h.userId === user.id)));
        if (matchesFilter) matched.push(n);
      }
      totalPages = Math.max(1, Math.ceil(matched.length / effectivePageSize));
      safePage = Math.min(totalPages, page);
      slicedNums = matched.slice((safePage - 1) * effectivePageSize, safePage * effectivePageSize);
    } else if (filter === 'mine') {
      const mineSet = new Set<number>();
      for (const [n, t] of takenMap.entries()) {
        if (user?.id && t.userId === user.id) mineSet.add(n);
      }
      for (const [n, h] of holdMap.entries()) {
        if (user?.id && h.userId === user.id) mineSet.add(n);
      }
      const mineSorted = [...mineSet].sort((a, b) => a - b);
      totalPages = Math.max(1, Math.ceil(mineSorted.length / effectivePageSize));
      safePage = Math.min(totalPages, page);
      slicedNums = mineSorted.slice((safePage - 1) * effectivePageSize, safePage * effectivePageSize);
    } else if (filter === 'all') {
      totalPages = Math.max(1, Math.ceil(totalNumbers / effectivePageSize));
      safePage = Math.min(totalPages, page);
      const start = (safePage - 1) * effectivePageSize + 1;
      const end = Math.min(totalNumbers, start + effectivePageSize - 1);
      for (let n = start; n <= end; n++) slicedNums.push(n);
    } else {
      // filter === 'available' without preallocating up to 600,000 items
      const totalUnavailable = takenMap.size + holdMap.size;
      const approxTotalAvail = Math.max(0, totalNumbers - totalUnavailable);
      totalPages = Math.max(1, Math.ceil(approxTotalAvail / effectivePageSize));
      safePage = Math.min(totalPages, page);
      const skipCount = (safePage - 1) * effectivePageSize;
      let skipped = 0;
      for (let n = 1; n <= totalNumbers && slicedNums.length < effectivePageSize; n++) {
        if (takenMap.has(n) || holdMap.has(n)) continue;
        if (skipped < skipCount) {
          skipped++;
          continue;
        }
        slicedNums.push(n);
      }
    }

    const items = slicedNums.map((n) => {
      const t = takenMap.get(n);
      const h = !t ? holdMap.get(n) : undefined;
      if (t) {
        const isMine = Boolean(user?.id && t.userId === user.id);
        return {
          slotNumber: n,
          symbol: getSymbolForNumber(n),
          status: 'purchased' as const,
          isTaken: true,
          isMine,
          isReserved: false,
          isReservedByMe: false,
          reservedUntil: null,
          purchasedAt: isMine ? t.purchasedAt || null : null,
        };
      }
      if (h) {
        const isReservedByMe = Boolean(user?.id && h.userId === user.id);
        return {
          slotNumber: n,
          symbol: getSymbolForNumber(n),
          status: isReservedByMe ? ('reserved_by_you' as const) : ('reserved' as const),
          isTaken: true,
          isMine: isReservedByMe,
          isReserved: true,
          isReservedByMe,
          reservedUntil: h.expiresAt,
          purchasedAt: null,
        };
      }
      return {
        slotNumber: n,
        symbol: getSymbolForNumber(n),
        status: 'available' as const,
        isTaken: false,
        isMine: false,
        isReserved: false,
        isReservedByMe: false,
        reservedUntil: null,
        purchasedAt: null,
      };
    });
    return res.json({
      ok: true,
      cardType: 'standard',
      totalNumbers,
      filledCount: takenMap.size,
      reservedCount: holdMap.size,
      page: safePage,
      pageSize: effectivePageSize,
      totalPages,
      ...(highlightedNumber !== null ? { highlightedNumber } : {}),
      items,
    });
  });

  // Watch Card
  app.post('/api/v1/cards/:cardId/watch', requireAuth, async (req: AuthedRequest, res) => {
    const cardId = String(req.params.cardId);
    const [cardsRes, drawsRes] = await Promise.all([
      fd53ListRows('game_cards', req.bearerToken, 200),
      fd53ListRows('draws', req.bearerToken, 200),
    ]);
    const cardRow = cardsRes.items.find((c) => c.id === cardId);
    if (!cardRow) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Card not found' } });
    }
    const cardDraws = drawsRes.items.filter(
      (d) => String(d.cardid || d.cardId) === cardId && String(d.status || '').toLowerCase() === 'completed'
    );
    const roundNumber = getRoundNumberForCard(cardRow, cardDraws);

    await recordWatcherOnFd53(cardId, req.user!.id, req.user!.username, roundNumber);
    const watchersRes = await fd53ListRows('card_watchers', req.bearerToken, 500);
    const uniqueWatcherIds = new Set(
      watchersRes.items
        .filter((w) => String(w.cardid || w.cardId) === cardId)
        .map((w) => String(w.userid || w.userId || ''))
        .filter(Boolean)
    );
    return res.json({
      ok: true,
      cardId,
      isWatching: true,
      watchersCount: uniqueWatcherIds.size,
    });
  });

  function parseReservationErrorResponse(err: unknown) {
    const raw = err instanceof Error ? err.message : 'Unable to reserve slots';
    const colonIdx = raw.indexOf(':');
    const prefix = colonIdx > 0 ? raw.slice(0, colonIdx) : '';
    const message = colonIdx > 0 ? raw.slice(colonIdx + 1) : raw;
    if (prefix === 'VALIDATION_ERROR') return { status: 400, code: 'validation_error', message };
    if (prefix === 'RESERVATION_LIMIT') return { status: 409, code: 'reservation_limit_exceeded', message };
    if (prefix === 'SLOT_LOCKED') return { status: 409, code: 'slot_locked', message };
    if (prefix === 'SLOT_RESERVED') return { status: 409, code: 'slot_reserved', message };
    if (prefix === 'SLOT_PURCHASED') return { status: 409, code: 'slot_taken', message };
    if (prefix === 'RESERVATION_FAILED') return { status: 502, code: 'reservation_failed', message };
    return { status: 409, code: 'slot_unavailable', message };
  }

  async function resolveCardRuntimeContext(
    cardId: string,
    bearerToken?: string
  ): Promise<{
    cardRow: Fd53Row;
    cardIndex: number;
    isMega: boolean;
    totalSlots: number;
    entryPriceNgn: number;
    cardNumber: number;
    emoji: string;
    roundNumber: number;
    lastCompletedMs: number;
    completedDraws: Fd53Row[];
    drawsItems: Fd53Row[];
    purchasedSlotsSet: Set<number>;
    status: string;
    autoDrawWhenFull: boolean;
    reservationTimeoutSec: number;
    visibility: CardVisibility;
    allowedCountries: string[];
    inviteCode: string | null;
  } | null> {
    const [cfg, cardsRes, drawsRes, eventsRes, configsRes] = await Promise.all([
      getOrInitPlatformConfig(),
      fd53ListRows('game_cards', bearerToken, 200),
      fd53ListRows('draws', bearerToken, 200),
      fd53ListRows('draw_events', bearerToken, 400),
      fd53ListRows('game_configs', undefined, 300),
    ]);
    const cardIndex = cardsRes.items.findIndex((c) => c.id === cardId);
    if (cardIndex === -1) return null;

    const configMap = buildGameConfigMap(configsRes.items);
    const cardRow = cardsRes.items[cardIndex];
    const cardAllDrawIds = new Set(
      drawsRes.items.filter((d) => String(d.cardid || d.cardId) === cardId).map((d) => String(d.id))
    );
    const createdMeta = resolveCardCreatedMeta(eventsRes.items, cardId, cardAllDrawIds, configMap);
    const isMega =
      String(createdMeta.cardType || '') === 'mega_jackpot' ||
      Number(cardRow.totalnumbers ?? 0) === MEGA_JACKPOT_SPEC.totalNumbers ||
      String(cardRow.title || '').toUpperCase().includes('MEGA JACKPOT');
    const configuredTotal = Number(createdMeta.totalSlots ?? cardRow.totalnumbers ?? CARD_TOTAL_SLOTS);
    const totalSlots = isMega
      ? MEGA_JACKPOT_SPEC.totalNumbers
      : Number.isFinite(configuredTotal) && configuredTotal >= 10 && configuredTotal <= 600000
        ? Math.trunc(configuredTotal)
        : CARD_TOTAL_SLOTS;
    const entryPriceNgn = Number(
      createdMeta.entryPriceNgn ?? cardRow.price ?? (isMega ? MEGA_JACKPOT_SPEC.entryPriceNgn : 100)
    );
    const cardNumber = Number(
      createdMeta.cardNumber ?? (isMega ? MEGA_JACKPOT_SPEC.cardNumber : cardIndex + 1)
    );
    const emoji = String(
      createdMeta.emoji || (isMega ? MEGA_JACKPOT_SPEC.emoji : getSymbolForNumber(cardNumber))
    );

    const drawRules = buildDefaultDrawRules(createdMeta);
    const reservationTimeoutSec = Math.min(
      3600,
      Math.max(
        60,
        Math.round(Number(createdMeta.reservationTimeoutSec ?? cfg.reservationTimeoutSec) || cfg.reservationTimeoutSec)
      )
    );
    const visibility = normalizeCardVisibility(createdMeta.visibility);
    const allowedCountries = normalizeAllowedCountries(createdMeta.allowedCountries);
    const inviteCode = createdMeta.inviteCode ? String(createdMeta.inviteCode).trim() : null;
    const status = String(cardRow.status || 'active').toLowerCase();

    const completedDraws = drawsRes.items.filter(
      (d) => String(d.cardid || d.cardId) === cardId && String(d.status || '').toLowerCase() === 'completed'
    );
    const hasOpenDraw = drawsRes.items.some(
      (d) => String(d.cardid || d.cardId) === cardId && String(d.status || '').toLowerCase() !== 'completed'
    );
    const roundNumber = getRoundNumberForCard(
      cardRow,
      completedDraws,
      hasOpenDraw,
      openingRuntime.get(cardId)?.roundNumber
    );
    const lastCompletedMs = getLastCompletedDrawTimestampMs(completedDraws);

    const purchasedSlotsSet = new Set<number>();
    if (isMega) {
      const megaRes = await fd53ListRows('mega_reservations', undefined, 20000);
      for (const r of megaRes.items) {
        if (
          String(r.cardid) === cardId &&
          Number(r.roundnumber) === roundNumber &&
          String(r.status) === 'purchased'
        ) {
          purchasedSlotsSet.add(Number(r.number));
        }
      }
    } else {
      const purchasesRes = await fd53ListRows('purchases', bearerToken, 20000);
      for (const p of purchasesRes.items) {
        if (String(p.cardid || p.cardId) !== cardId) continue;
        if (lastCompletedMs > 0) {
          const pMs = Date.parse(String(p.createdat || p.createdAt || ''));
          if (!Number.isFinite(pMs) || pMs <= lastCompletedMs) continue;
        }
        purchasedSlotsSet.add(Number(p.number ?? p.slotNumber));
      }
    }

    return {
      cardRow,
      cardIndex,
      isMega,
      totalSlots,
      entryPriceNgn,
      cardNumber,
      emoji,
      roundNumber,
      lastCompletedMs,
      completedDraws,
      drawsItems: drawsRes.items,
      purchasedSlotsSet,
      status,
      autoDrawWhenFull: drawRules.autoDrawWhenFull,
      reservationTimeoutSec,
      visibility,
      allowedCountries,
      inviteCode,
    };
  }

  async function finalizeConfirmedCardPurchase(params: {
    userId: string;
    profileId?: string;
    username: string;
    bearerToken?: string;
    cardId: string;
    uniqueSlots: number[];
    quoteId: string;
    quoteRowId: string | null;
    paymentProvider: string;
    intentId: string;
    reference: string;
    idempotencyKey: string;
    lockedCostNgn: number;
    lockedDisplayCurrency: string;
    lockedDisplayAmount: number;
    lockedFxRate: number;
  }) {
    const [cfg, fx, ctx] = await Promise.all([
      getOrInitPlatformConfig(),
      getFxRates(),
      resolveCardRuntimeContext(params.cardId, params.bearerToken),
    ]);
    if (!ctx) {
      throw new Error('NOT_FOUND:Card no longer exists.');
    }

    // Re-verify none of the requested slots were permanently purchased while payment was in flight
    for (const s of params.uniqueSlots) {
      if (ctx.purchasedSlotsSet.has(s)) {
        throw new Error(`SLOT_PURCHASED:Number #${s} is already purchased.`);
      }
    }

    const activeProfileId = params.profileId || `prof_${params.userId}`;
    if (params.paymentProvider === 'wallet') {
      const wallet = await buildWalletSummary(
        params.userId,
        params.lockedDisplayCurrency,
        fx,
        params.bearerToken,
        activeProfileId
      );
      if (wallet.canonicalBalanceNgn < params.lockedCostNgn) {
        throw new Error('INSUFFICIENT_BALANCE:Insufficient wallet balance. Deposit funds to continue.');
      }
    }

    const now = new Date().toISOString();
    const paymentService = getPaymentService();
    const txRow = await paymentService.insertWalletTransaction({
      userid: params.userId,
      type: params.paymentProvider === 'wallet' ? 'purchase' : 'deposit',
      amount: params.lockedCostNgn,
      status: 'completed',
      createdat: now,
    });
    const txId = txRow.id || params.intentId;

    if (params.paymentProvider !== 'wallet') {
      await paymentService.insertLedgerEntry({
        txid: `${txId}_rail`,
        userid: params.userId,
        entrytype: 'deposit',
        canonicalcurrency: 'NGN',
        canonicalamount: params.lockedCostNgn,
        displaycurrency: params.lockedDisplayCurrency,
        displayamount: params.lockedDisplayAmount,
        fxrate: params.lockedFxRate,
        quoteid: params.quoteId,
        idempotencykey: `rail_${params.idempotencyKey}`,
        metadata: {
          profileId: activeProfileId,
          provider: params.paymentProvider,
          reference: params.reference,
          intentId: params.intentId,
        },
        createdat: now,
      });
    }

    await paymentService.insertLedgerEntry({
      txid: txId,
      userid: params.userId,
      entrytype: 'purchase',
      canonicalcurrency: 'NGN',
      canonicalamount: params.lockedCostNgn,
      displaycurrency: params.lockedDisplayCurrency,
      displayamount: params.lockedDisplayAmount,
      fxrate: params.lockedFxRate,
      quoteid: params.quoteId,
      idempotencykey: `purchase_${params.idempotencyKey}`,
      metadata: {
        profileId: activeProfileId,
        cardId: params.cardId,
        roundNumber: ctx.roundNumber,
        slots: params.uniqueSlots,
        provider: params.paymentProvider,
        intentId: params.intentId,
        description: ctx.isMega
          ? `Mega Jackpot (${params.uniqueSlots.length} #s)`
          : `Card #${ctx.cardNumber} (${params.uniqueSlots.length} #s)`,
      },
      createdat: now,
    });

    // Record platform revenue entry for owner withdrawal balance accounting
    const ownerRevKey = `owner_rev_${params.idempotencyKey}`;
    await paymentService.insertLedgerEntry({
      txid: `rev_${txId}`,
      userid: 'owner_platform_treasury',
      entrytype: 'platform_purchase_revenue',
      canonicalcurrency: 'NGN',
      canonicalamount: params.lockedCostNgn,
      displaycurrency: params.lockedDisplayCurrency,
      displayamount: params.lockedDisplayAmount,
      fxrate: params.lockedFxRate,
      quoteid: params.quoteId,
      idempotencykey: ownerRevKey,
      metadata: {
        cardId: params.cardId,
        roundNumber: ctx.roundNumber,
        slots: params.uniqueSlots,
        provider: params.paymentProvider,
        intentId: params.intentId,
        buyerUserId: params.userId,
        description: `Platform revenue from ${params.uniqueSlots.length} numbers on ${ctx.isMega ? 'Mega Jackpot' : `Card #${ctx.cardNumber}`}`,
      },
      createdat: now,
    }).catch(() => {});

    const issueCompensatingRefund = async (reason: string) => {
      await paymentService.insertLedgerEntry({
        txid: `${txId}_refund`,
        userid: params.userId,
        entrytype: 'refund',
        canonicalcurrency: 'NGN',
        canonicalamount: params.lockedCostNgn,
        displaycurrency: params.lockedDisplayCurrency,
        displayamount: params.lockedDisplayAmount,
        fxrate: params.lockedFxRate,
        quoteid: params.quoteId,
        idempotencykey: `refund_${params.idempotencyKey}`,
        metadata: { reason, cardId: params.cardId, intentId: params.intentId, slots: params.uniqueSlots },
        createdat: new Date().toISOString(),
      }).catch(() => {});
      await writeAuditLog({
        eventType: 'refund',
        actorUserId: params.userId,
        cardId: params.cardId,
        roundNumber: ctx.roundNumber,
        slotNumbers: params.uniqueSlots,
        quoteId: params.quoteId,
        intentId: params.intentId,
        idempotencyKey: params.idempotencyKey,
        details: { reason, refundNgn: params.lockedCostNgn },
      });
    };

    if (ctx.isMega) {
      await ensureMegaSecretForRound(params.cardId, ctx.roundNumber);
      const [counter, megaRows] = await Promise.all([
        getMegaCounterForRound(params.cardId, ctx.roundNumber),
        fd53ListRows('mega_reservations', undefined, 20000),
      ]);

      try {
        for (const s of params.uniqueSlots) {
          const existingHeldRow = megaRows.ok
            ? megaRows.items.find(
                (m) =>
                  String(m.cardid) === params.cardId &&
                  Number(m.roundnumber) === ctx.roundNumber &&
                  Number(m.number) === s &&
                  String(m.userid) === params.userId &&
                  String(m.status) === 'reserved'
              )
            : undefined;
          if (existingHeldRow?.id) {
            const p = await fd53PatchRow('mega_reservations', existingHeldRow.id, {
              status: 'purchased',
              quoteid: params.quoteId,
              amountpaidngn: ctx.entryPriceNgn,
            });
            if (!p.ok) throw new Error('Mega ticket patch failed');
          } else {
            const ins = await fd53InsertRow('mega_reservations', {
              cardid: params.cardId,
              roundnumber: ctx.roundNumber,
              number: s,
              userid: params.userId,
              quoteid: params.quoteId,
              amountpaidngn: ctx.entryPriceNgn,
              status: 'purchased',
              createdat: now,
            });
            if (!ins.ok) throw new Error('Mega ticket insert failed');
          }
        }
      } catch (err) {
        await issueCompensatingRefund(err instanceof Error ? err.message : 'ticket_insert_failed');
        throw err;
      }

      const newFilledCount = counter.filledCount + params.uniqueSlots.length;
      if (counter.id) {
        await fd53PatchRow('mega_card_counters', counter.id, {
          filledcount: newFilledCount,
          updatedat: now,
        });
      }

      if (params.quoteRowId) {
        await fd53PatchRow('checkout_quotes', params.quoteRowId, { status: 'consumed' }).catch(() => {});
      }
      await confirmAndConsumeReservations({
        userId: params.userId,
        cardId: params.cardId,
        roundNumber: ctx.roundNumber,
        slotNumbers: params.uniqueSlots,
        quoteId: params.quoteId,
        paymentIntentId: params.intentId,
      });

      await recordWatcherOnFd53(params.cardId, params.userId, params.username, ctx.roundNumber).catch(() => {});
      const openDrawId = await ensureOpenDrawOnFd53(params.cardId, ctx.drawsItems, params.bearerToken);
      const slotsSummary =
        params.uniqueSlots.length <= 5
          ? params.uniqueSlots.map((s) => `#${s}`).join(', ')
          : `${params.uniqueSlots.length} numbers (#${params.uniqueSlots[0]}–#${params.uniqueSlots[params.uniqueSlots.length - 1]})`;
      const eventText = `🎟️ ${params.username} claimed Mega Jackpot ${slotsSummary} (${newFilledCount.toLocaleString()}/${MEGA_JACKPOT_SPEC.totalNumbers.toLocaleString()} filled)`;

      let purchaseMsgId: string = crypto.randomUUID();
      if (openDrawId) {
        purchaseMsgId = await insertChatMessageSafe({
          cardId: params.cardId,
          cardName: String(ctx.cardRow.title || MEGA_JACKPOT_SPEC.title),
          drawId: openDrawId,
          roundNumber: ctx.roundNumber,
          userId: params.userId,
          username: 'Nyvora',
          avatarEmoji: ctx.emoji,
          message: eventText,
          messageType: 'round_event',
          createdAt: now,
          bearerToken: params.bearerToken,
        }).catch(() => purchaseMsgId);
      }
      broadcastRoom(params.cardId, 'chat:message', {
        id: purchaseMsgId,
        cardId: params.cardId,
        drawId: openDrawId || params.cardId,
        roundNumber: ctx.roundNumber,
        userId: 'system',
        username: 'Nyvora',
        avatarEmoji: ctx.emoji,
        message: eventText,
        messageType: 'round_event' as const,
        createdAt: now,
      });

      await writeAuditLog({
        eventType: 'purchase',
        actorUserId: params.userId,
        cardId: params.cardId,
        roundNumber: ctx.roundNumber,
        slotNumbers: params.uniqueSlots,
        quoteId: params.quoteId,
        intentId: params.intentId,
        idempotencyKey: params.idempotencyKey,
        details: {
          cardType: 'mega_jackpot',
          provider: params.paymentProvider,
          canonicalAmountNgn: params.lockedCostNgn,
          displayCurrency: params.lockedDisplayCurrency,
          displayAmount: params.lockedDisplayAmount,
        },
      });

      let openingScheduled = false;
      if (newFilledCount >= MEGA_JACKPOT_SPEC.totalNumbers && ctx.autoDrawWhenFull !== false) {
        openingScheduled = true;
        await scheduleOrStartRoundOpening({
          cardId: params.cardId,
          immediate: false,
          triggerUserId: params.userId,
          bearerToken: params.bearerToken || '',
          displayCurrency: params.lockedDisplayCurrency,
          delayMs: 12000,
        }).catch((err) => {
          console.error('[Mega Card Full Schedule Error]', err);
          openingScheduled = false;
        });
      }

      const [freshCards, freshDraws, freshWatchers, freshEvents, freshCounters, freshMega, freshReservations, freshConfigs] =
        await Promise.all([
          fd53ListRows('game_cards', params.bearerToken, 200),
          fd53ListRows('draws', params.bearerToken, 200),
          fd53ListRows('card_watchers', params.bearerToken, 500),
          fd53ListRows('draw_events', params.bearerToken, 400),
          fd53ListRows('mega_card_counters', undefined, 100),
          fd53ListRows('mega_reservations', undefined, 20000),
          fd53ListRows('slot_reservations', undefined, 5000),
          fd53ListRows('game_configs', undefined, 300),
        ]);
      const freshConfigMap = buildGameConfigMap(freshConfigs.items);
      const activeHolds = freshReservations.ok
        ? parseActiveReservationsFromRows(freshReservations.items, params.cardId)
        : [];
      const updatedCard = await buildCardPayload(
        freshCards.items[ctx.cardIndex] || ctx.cardRow,
        ctx.cardIndex,
        [],
        freshDraws.items,
        freshWatchers.items,
        freshEvents.items,
        freshCounters.items,
        freshMega.items,
        cfg,
        fx,
        params.lockedDisplayCurrency,
        params.userId,
        activeHolds,
        freshConfigMap
      );
      broadcastAll('card:updated', { cardId: params.cardId, card: updatedCard });

      return {
        ok: true,
        status: 'purchased' as const,
        card: updatedCard,
        roundTriggered: openingScheduled,
        openingScheduled,
        openingState: getOpeningStatePublic(params.cardId),
        drawResult: null,
        winnerUsername: null,
        winningSlot: null,
        winningNumber: null,
        winningSymbol: null,
        quoteId: params.quoteId,
      };
    }

    // Standard / Configurable N-slot card
    await ensureRoundSecretOnFd53(params.cardId, ctx.roundNumber, null, ctx.totalSlots);

    try {
      for (let idx = 0; idx < params.uniqueSlots.length; idx += 10) {
        const chunk = params.uniqueSlots.slice(idx, idx + 10);
        const results = await Promise.all(
          chunk.map((s) =>
            fd53InsertRow(
              'purchases',
              {
                userid: params.userId,
                cardid: params.cardId,
                number: s,
                amountpaid: ctx.entryPriceNgn,
                createdat: now,
              },
              params.bearerToken
            )
          )
        );
        const failed = results.find((r) => !r.ok);
        if (failed) {
          throw new Error(`FD53 purchase insert failed (HTTP ${failed.status})`);
        }
      }
    } catch (err) {
      await issueCompensatingRefund(err instanceof Error ? err.message : 'ticket_insert_failed');
      throw err;
    }

    if (params.quoteRowId) {
      await fd53PatchRow('checkout_quotes', params.quoteRowId, { status: 'consumed' }).catch(() => {});
    }
    await confirmAndConsumeReservations({
      userId: params.userId,
      cardId: params.cardId,
      roundNumber: ctx.roundNumber,
      slotNumbers: params.uniqueSlots,
      quoteId: params.quoteId,
      paymentIntentId: params.intentId,
    });

    await recordWatcherOnFd53(params.cardId, params.userId, params.username, ctx.roundNumber).catch(() => {});

    const slotsSummary =
      params.uniqueSlots.length <= 5
        ? params.uniqueSlots.map((s) => `#${s} ${getSymbolForNumber(s)}`).join(', ')
        : `${params.uniqueSlots.length} numbers (#${params.uniqueSlots[0]}–#${params.uniqueSlots[params.uniqueSlots.length - 1]})`;
    const newFilledCount = ctx.purchasedSlotsSet.size + params.uniqueSlots.length;
    const eventText = `🎟️ ${params.username} claimed ${slotsSummary} (${newFilledCount}/${ctx.totalSlots} filled)`;

    const openDrawId = await ensureOpenDrawOnFd53(params.cardId, ctx.drawsItems, params.bearerToken);
    let purchaseMsgId: string = crypto.randomUUID();
    if (openDrawId) {
      purchaseMsgId = await insertChatMessageSafe({
        cardId: params.cardId,
        cardName: String(ctx.cardRow.title || `Card #${ctx.cardNumber}`),
        drawId: openDrawId,
        roundNumber: ctx.roundNumber,
        userId: params.userId,
        username: 'Nyvora',
        avatarEmoji: ctx.emoji,
        message: eventText,
        messageType: 'round_event',
        createdAt: now,
        bearerToken: params.bearerToken,
      }).catch(() => purchaseMsgId);
    }
    broadcastRoom(params.cardId, 'chat:message', {
      id: purchaseMsgId,
      cardId: params.cardId,
      drawId: openDrawId || params.cardId,
      roundNumber: ctx.roundNumber,
      userId: 'system',
      username: 'Nyvora',
      avatarEmoji: ctx.emoji,
      message: eventText,
      messageType: 'round_event' as const,
      createdAt: now,
    });

    await writeAuditLog({
      eventType: 'purchase',
      actorUserId: params.userId,
      cardId: params.cardId,
      roundNumber: ctx.roundNumber,
      slotNumbers: params.uniqueSlots,
      quoteId: params.quoteId,
      intentId: params.intentId,
      idempotencyKey: params.idempotencyKey,
      details: {
        cardType: 'standard',
        provider: params.paymentProvider,
        canonicalAmountNgn: params.lockedCostNgn,
        displayCurrency: params.lockedDisplayCurrency,
        displayAmount: params.lockedDisplayAmount,
      },
    });

    let openingScheduled = false;
    if (newFilledCount >= ctx.totalSlots && ctx.autoDrawWhenFull !== false) {
      openingScheduled = true;
      await scheduleOrStartRoundOpening({
        cardId: params.cardId,
        immediate: false,
        triggerUserId: params.userId,
        bearerToken: params.bearerToken || '',
        displayCurrency: params.lockedDisplayCurrency,
        delayMs: 12000,
      }).catch((err) => {
        console.error('[Standard Card Full Schedule Error]', err);
        openingScheduled = false;
      });
    }

    const [freshCards, freshPurchases, freshDraws, freshWatchers, freshEvents, freshReservations, freshConfigs] =
      await Promise.all([
        fd53ListRows('game_cards', params.bearerToken, 200),
        fd53ListRows('purchases', params.bearerToken, 20000),
        fd53ListRows('draws', params.bearerToken, 200),
        fd53ListRows('card_watchers', params.bearerToken, 500),
        fd53ListRows('draw_events', params.bearerToken, 400),
        fd53ListRows('slot_reservations', undefined, 5000),
        fd53ListRows('game_configs', undefined, 300),
      ]);
    const freshConfigMap = buildGameConfigMap(freshConfigs.items);
    const activeHolds = freshReservations.ok
      ? parseActiveReservationsFromRows(freshReservations.items, params.cardId)
      : [];
    const freshCardRow = freshCards.items[ctx.cardIndex] || ctx.cardRow;
    const updatedCard = await buildCardPayload(
      freshCardRow,
      ctx.cardIndex,
      freshPurchases.items,
      freshDraws.items,
      freshWatchers.items,
      freshEvents.items,
      [],
      [],
      cfg,
      fx,
      params.lockedDisplayCurrency,
      params.userId,
      activeHolds,
      freshConfigMap
    );
    broadcastAll('card:updated', { cardId: params.cardId, card: updatedCard });

    return {
      ok: true,
      status: 'purchased' as const,
      card: updatedCard,
      roundTriggered: openingScheduled,
      openingScheduled,
      openingState: getOpeningStatePublic(params.cardId),
      drawResult: null,
      winnerUsername: null,
      winningSlot: null,
      winningNumber: null,
      winningSymbol: null,
      quoteId: params.quoteId,
    };
  }


  // Immediate Atomic Slot Reservation + Quote Lock (locks selected numbers immediately when user taps Buy / enters checkout)
  const handleReserveAndQuote = async (req: AuthedRequest, res: Response) => {
    await ensureNyvoraTablesOnFd53();
    const cardId = String(req.params.cardId);
    const rl = checkRateLimit({
      key: `reserve:${req.user!.id}`,
      limit: 30,
      windowMs: 60_000,
      actorUserId: req.user!.id,
      cardId,
    });
    if (!rl.allowed) {
      return res.status(429).json({
        ok: false,
        error: {
          code: 'rate_limit_exceeded',
          message: `Too many reservation attempts. Wait ${rl.retryAfterSec}s before trying again.`,
          retryAfterSec: rl.retryAfterSec,
        },
      });
    }

    const { slotNumbers, paymentProvider = 'wallet', countryCode, currencyCode } = req.body as {
      slotNumbers?: number[];
      paymentProvider?: string;
      countryCode?: string;
      currencyCode?: string;
    };

    if (!Array.isArray(slotNumbers) || slotNumbers.length === 0) {
      return res.status(400).json({
        ok: false,
        error: { code: 'validation_error', message: 'Select at least one number before locking a quote' },
      });
    }

    const [cfg, fx, loc, ctx] = await Promise.all([
      getOrInitPlatformConfig(),
      getFxRates(),
      resolveVisitorLocaleAndCurrency(req, req.user!.id),
      resolveCardRuntimeContext(cardId, req.bearerToken),
    ]);

    if (slotNumbers.length > cfg.maxReservationsPerUser) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'reservation_limit_exceeded',
          message: `Maximum ${cfg.maxReservationsPerUser} reserved numbers allowed per player at once.`,
        },
      });
    }
    const uniqueSlots = [...new Set(slotNumbers.map((n) => Number(n)))].sort((a, b) => a - b);

    const activeCountry = countryCode ? getCountrySpec(countryCode, cfg.defaultKycThresholdNgn).countryCode : loc.countryCode;
    const activeCurrency = currencyCode ? getCurrencySpec(currencyCode).currencyCode : loc.currencyCode;
    const countryRule = resolveCountryRule(activeCountry, cfg.countryRules, cfg.defaultKycThresholdNgn);

    if (!countryRule.realMoneyEnabled) {
      const countryName = getCountrySpec(activeCountry).countryName;
      const isUnsupported = countryRule.complianceStatus === 'unsupported';
      return res.status(403).json({
        ok: false,
        error: {
          code: isUnsupported ? 'unsupported_country' : 'compliance_required',
          message: isUnsupported
            ? `${countryName} (${activeCountry}) is not configured for real-money play. Change country in header or browse in watch-only mode.`
            : `Real-money entries are disabled in ${countryName} (${countryRule.regulatoryBody} clearance pending). You can still browse local prices and watch draws.`,
        },
      });
    }

    const pref = loc.preference || (await getUserPreferenceOnFd53(req.user!.id, activeCountry));
    if (!pref.ageVerified) {
      return res.status(403).json({
        ok: false,
        error: {
          code: 'age_verification_required',
          message: `Confirm you meet the minimum age (${countryRule.minAge}+) in country/compliance settings before purchasing entries.`,
        },
      });
    }

    if (!ctx) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Card not found' } });
    }
    if (
      ['paused', 'archived', 'settled', 'opening'].includes(ctx.status) ||
      ctx.purchasedSlotsSet.size >= ctx.totalSlots ||
      openingRuntime.get(cardId)?.inProgress
    ) {
      return res.status(409).json({
        ok: false,
        error: {
          code: 'card_unavailable',
          message:
            ctx.status === 'opening' || ctx.purchasedSlotsSet.size >= ctx.totalSlots || openingRuntime.get(cardId)?.inProgress
              ? 'This card is full and scheduled for opening. Wait for the next round.'
              : `This game is currently ${ctx.status} and is not accepting new entries.`,
        },
      });
    }
    const reqInviteCode =
      typeof req.body?.inviteCode === 'string'
        ? req.body.inviteCode.trim()
        : typeof req.query.inviteCode === 'string'
          ? req.query.inviteCode.trim()
          : '';
    if (ctx.visibility === 'private' && req.user?.role !== 'owner') {
      if (!ctx.inviteCode || reqInviteCode !== ctx.inviteCode) {
        return res.status(403).json({
          ok: false,
          error: {
            code: 'private_game_invite_required',
            message: 'This game is private. Enter a valid invite code to reserve numbers.',
          },
        });
      }
    }
    if (ctx.visibility === 'compliance_limited' && ctx.allowedCountries.length > 0 && !ctx.allowedCountries.includes(activeCountry)) {
      return res.status(403).json({
        ok: false,
        error: {
          code: 'game_country_restricted',
          message: `This game is restricted to players in ${ctx.allowedCountries.join(', ')}. You are browsing in watch-only mode for ${getCountrySpec(activeCountry).countryName}.`,
        },
      });
    }

    for (const s of uniqueSlots) {
      if (!Number.isInteger(s) || s < 1 || s > ctx.totalSlots) {
        return res.status(400).json({
          ok: false,
          error: { code: 'invalid_slot', message: `Invalid number #${s}. Must be 1–${ctx.totalSlots}.` },
        });
      }
    }

    const quoteId = `qt_${crypto.randomUUID()}`;
    let reservationResult;
    try {
      reservationResult = await reserveSlotsAtomically({
        userId: req.user!.id,
        cardId,
        roundNumber: ctx.roundNumber,
        slotNumbers: uniqueSlots,
        totalSlots: ctx.totalSlots,
        quoteId,
        isMega: ctx.isMega,
        entryPriceNgn: ctx.entryPriceNgn,
        purchasedSlotsSet: ctx.purchasedSlotsSet,
        timeoutSec: ctx.reservationTimeoutSec,
        maxReservationsPerUser: cfg.maxReservationsPerUser,
      });
    } catch (err) {
      const parsed = parseReservationErrorResponse(err);
      return res.status(parsed.status).json({ ok: false, error: { code: parsed.code, message: parsed.message } });
    }

    const canonicalGrossNgn = Number((ctx.entryPriceNgn * uniqueSlots.length).toFixed(2));
    const commissionNgn = Number(((canonicalGrossNgn * cfg.commissionBps) / 10000).toFixed(2));
    const netPoolNgn = Number((canonicalGrossNgn - commissionNgn).toFixed(2));
    const subtotalDisplay = convertFromNgn(canonicalGrossNgn, activeCurrency, fx);
    const ticketDisplay = convertFromNgn(ctx.entryPriceNgn, activeCurrency, fx);
    const deductionDisplay = convertFromNgn(commissionNgn, activeCurrency, fx);
    const nowIso = new Date().toISOString();

    await fd53InsertRow('checkout_quotes', {
      quoteid: quoteId,
      userid: req.user!.id,
      cardid: cardId,
      roundnumber: ctx.roundNumber,
      slotnumbersjson: uniqueSlots,
      canonicalcurrency: 'NGN',
      canonicalgrossngn: canonicalGrossNgn,
      commissionbps: cfg.commissionBps,
      commissionngn: commissionNgn,
      netpoolngn: netPoolNgn,
      displaycurrency: subtotalDisplay.displayCurrency,
      fxrate: subtotalDisplay.fxRate,
      fxfetchedat: fx.fetchedAt,
      lockeddisplaytotal: subtotalDisplay.displayAmount,
      paymentprovider: paymentProvider,
      status: 'locked',
      expiresat: reservationResult.expiresAt,
      createdat: nowIso,
    });

    broadcastAll('card:updated', { cardId, reason: 'slots_reserved' });

    return res.status(201).json({
      ok: true,
      reservation: {
        reservationIds: reservationResult.reservationIds,
        lockToken: reservationResult.lockToken,
        slotNumbers: reservationResult.slotNumbers,
        timeoutSec: reservationResult.timeoutSec,
        expiresAt: reservationResult.expiresAt,
        status: 'reserved_by_you',
      },
      quote: {
        quoteId,
        cardId,
        roundNumber: ctx.roundNumber,
        slotNumbers: uniqueSlots,
        canonicalCurrency: 'NGN',
        canonicalGrossNgn,
        commissionBps: cfg.commissionBps,
        commissionPercent: Number((cfg.commissionBps / 100).toFixed(2)),
        commissionNgn,
        netPoolNgn,
        displayCurrency: subtotalDisplay.displayCurrency,
        fxRate: subtotalDisplay.fxRate,
        fxProvider: fx.provider,
        fxFetchedAt: fx.fetchedAt,
        lockedDisplayTotal: subtotalDisplay.displayAmount,
        formattedLockedTotal: subtotalDisplay.formatted,
        ticketPriceDisplay: ticketDisplay,
        subtotalDisplay,
        platformDeductionDisplay: deductionDisplay,
        paymentProvider,
        reservationIds: reservationResult.reservationIds,
        timeoutSec: reservationResult.timeoutSec,
        expiresAt: reservationResult.expiresAt,
      },
    });
  };

  app.post('/api/v1/cards/:cardId/reserve', requireAuth, handleReserveAndQuote);
  app.post('/api/v1/cards/:cardId/quote', requireAuth, handleReserveAndQuote);

  // Release reserved slots immediately on cancel/deselect
  app.post('/api/v1/cards/:cardId/reservations/release', requireAuth, async (req: AuthedRequest, res) => {
    const cardId = String(req.params.cardId);
    const { quoteId, slotNumbers, reason = 'user_cancelled' } = req.body as {
      quoteId?: string;
      slotNumbers?: number[];
      reason?: string;
    };
    const released = await releaseUserReservations({
      userId: req.user!.id,
      cardId,
      quoteId,
      slotNumbers: Array.isArray(slotNumbers) ? slotNumbers.map(Number) : undefined,
      reason,
    });
    if (released.releasedCount > 0) {
      broadcastAll('card:updated', { cardId, reason: 'reservation_released' });
    }
    return res.json({ ok: true, ...released });
  });

  app.post('/api/v1/quotes/:quoteId/release', requireAuth, async (req: AuthedRequest, res) => {
    const quoteId = String(req.params.quoteId);
    const released = await releaseUserReservations({
      userId: req.user!.id,
      quoteId,
      reason: String(req.body?.reason || 'user_cancelled'),
    });
    if (released.cardId && released.releasedCount > 0) {
      broadcastAll('card:updated', { cardId: released.cardId, reason: 'reservation_released' });
    }
    return res.json({ ok: true, ...released });
  });

  // Purchase Slots (Idempotent + Atomic Locks + Pending -> Confirmed -> Purchased State Machine for External Rails)
  app.post('/api/v1/cards/:cardId/purchase', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const cardId = String(req.params.cardId);
    const rl = checkRateLimit({
      key: `purchase:${req.user!.id}`,
      limit: 20,
      windowMs: 60_000,
      actorUserId: req.user!.id,
      cardId,
    });
    if (!rl.allowed) {
      return res.status(429).json({
        ok: false,
        error: {
          code: 'rate_limit_exceeded',
          message: `Too many checkout requests. Wait ${rl.retryAfterSec}s before retrying.`,
          retryAfterSec: rl.retryAfterSec,
        },
      });
    }

    const {
      slotNumbers,
      quoteId,
      paymentProvider = 'wallet',
      countryCode,
      currencyCode,
      idempotencyKey: bodyIdemp,
    } = req.body as {
      slotNumbers?: number[];
      quoteId?: string;
      paymentProvider?: string;
      countryCode?: string;
      currencyCode?: string;
      idempotencyKey?: string;
    };

    const headerIdemp = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'].trim() : '';
    const effectiveIdempotencyKey =
      (typeof bodyIdemp === 'string' && bodyIdemp.trim()) ||
      headerIdemp ||
      (quoteId ? `quote_${quoteId}` : `chk_${crypto.randomUUID()}`);

    // Idempotency Replay Guard: prevent duplicate charges or double ticket creation on retry
    const existingIntent = await findPaymentIntentByIdempotencyKey(
      effectiveIdempotencyKey,
      req.user!.id,
      'checkout'
    );
    if (existingIntent) {
      await writeAuditLog({
        eventType: 'idempotent_replay',
        actorUserId: req.user!.id,
        cardId: existingIntent.cardId || cardId,
        roundNumber: existingIntent.roundNumber,
        slotNumbers: existingIntent.slotNumbers,
        quoteId: existingIntent.quoteId,
        intentId: existingIntent.intentId,
        idempotencyKey: effectiveIdempotencyKey,
        details: { status: existingIntent.status, provider: existingIntent.provider },
      });
      if (existingIntent.status === 'settled' && existingIntent.receipt) {
        return res.json({ ...existingIntent.receipt, idempotentReplay: true });
      }
      if (existingIntent.status === 'pending' || existingIntent.status === 'confirmed') {
        return res.status(202).json({
          ok: true,
          requiresConfirmation: true,
          status: existingIntent.status,
          paymentIntent: existingIntent,
          idempotentReplay: true,
        });
      }
      return res.status(409).json({
        ok: false,
        error: {
          code: 'payment_already_failed',
          message: 'This payment request already failed or was cancelled. Start a fresh checkout.',
        },
      });
    }

    if (!Array.isArray(slotNumbers) || slotNumbers.length === 0) {
      return res.status(400).json({
        ok: false,
        error: { code: 'validation_error', message: 'Select at least one number' },
      });
    }
    const uniqueSlots = [...new Set(slotNumbers.map((n) => Number(n)))].sort((a, b) => a - b);

    const [cfg, fx, loc, ctx] = await Promise.all([
      getOrInitPlatformConfig(),
      getFxRates(),
      resolveVisitorLocaleAndCurrency(req, req.user!.id),
      resolveCardRuntimeContext(cardId, req.bearerToken),
    ]);

    if (uniqueSlots.length > cfg.maxReservationsPerUser) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'reservation_limit_exceeded',
          message: `Maximum ${cfg.maxReservationsPerUser} numbers allowed per checkout transaction.`,
        },
      });
    }

    const activeCountry = countryCode ? getCountrySpec(countryCode, cfg.defaultKycThresholdNgn).countryCode : loc.countryCode;
    const activeCurrency = currencyCode ? getCurrencySpec(currencyCode).currencyCode : loc.currencyCode;
    const countryRule = resolveCountryRule(activeCountry, cfg.countryRules, cfg.defaultKycThresholdNgn);

    if (!countryRule.realMoneyEnabled) {
      const countryName = getCountrySpec(activeCountry).countryName;
      const isUnsupported = countryRule.complianceStatus === 'unsupported';
      return res.status(403).json({
        ok: false,
        error: {
          code: isUnsupported ? 'unsupported_country' : 'compliance_required',
          message: isUnsupported
            ? `${countryName} (${activeCountry}) is not configured for real-money play. Change country in header or browse in watch-only mode.`
            : `Real-money entries are disabled in ${countryName} until local regulatory compliance is confirmed.`,
        },
      });
    }

    const pref = loc.preference || (await getUserPreferenceOnFd53(req.user!.id, activeCountry));
    if (!pref.ageVerified) {
      return res.status(403).json({
        ok: false,
        error: {
          code: 'age_verification_required',
          message: `Please confirm your age (${countryRule.minAge}+) in country/compliance settings before purchasing.`,
        },
      });
    }

    if (!ctx) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Card not found' } });
    }
    if (
      ['paused', 'archived', 'settled', 'opening'].includes(ctx.status) ||
      ctx.purchasedSlotsSet.size >= ctx.totalSlots ||
      openingRuntime.get(cardId)?.inProgress
    ) {
      return res.status(409).json({
        ok: false,
        error: {
          code: 'card_unavailable',
          message:
            ctx.status === 'opening' || ctx.purchasedSlotsSet.size >= ctx.totalSlots || openingRuntime.get(cardId)?.inProgress
              ? 'This card is full and scheduled for opening. Wait for the next round.'
              : `This game is currently ${ctx.status} and is not accepting entries.`,
        },
      });
    }
    const purchaseInviteCode =
      typeof req.body?.inviteCode === 'string'
        ? req.body.inviteCode.trim()
        : typeof req.query.inviteCode === 'string'
          ? req.query.inviteCode.trim()
          : '';
    if (ctx.visibility === 'private' && req.user?.role !== 'owner') {
      if (!ctx.inviteCode || purchaseInviteCode !== ctx.inviteCode) {
        return res.status(403).json({
          ok: false,
          error: {
            code: 'private_game_invite_required',
            message: 'This game is private. Enter a valid invite code to purchase entries.',
          },
        });
      }
    }
    if (ctx.visibility === 'compliance_limited' && ctx.allowedCountries.length > 0 && !ctx.allowedCountries.includes(activeCountry)) {
      return res.status(403).json({
        ok: false,
        error: {
          code: 'game_country_restricted',
          message: `This game is restricted to players in ${ctx.allowedCountries.join(', ')}.`,
        },
      });
    }
    for (const s of uniqueSlots) {
      if (!Number.isInteger(s) || s < 1 || s > ctx.totalSlots) {
        return res.status(400).json({
          ok: false,
          error: { code: 'invalid_slot', message: `Invalid number #${s}. Must be 1–${ctx.totalSlots}.` },
        });
      }
    }

    // Validate locked quote if quoteId supplied
    let lockedCostNgn = Number((uniqueSlots.length * ctx.entryPriceNgn).toFixed(2));
    let lockedDisplayCurrency = activeCurrency;
    let lockedDisplayAmount = convertFromNgn(lockedCostNgn, activeCurrency, fx).displayAmount;
    let lockedFxRate = activeCurrency === 'NGN' ? 1 : fx.rates[activeCurrency] || 1;
    let quoteRowId: string | null = null;
    const effectiveQuoteId = quoteId || `auto_${crypto.randomUUID()}`;

    if (quoteId) {
      const quotesRes = await fd53ListRows('checkout_quotes', undefined, 500);
      const qRow = quotesRes.items.find((q) => String(q.quoteid) === quoteId);
      if (!qRow) {
        return res.status(404).json({ ok: false, error: { code: 'quote_not_found', message: 'Checkout quote not found' } });
      }
      if (String(qRow.userid) !== req.user!.id || String(qRow.cardid) !== cardId) {
        return res.status(403).json({ ok: false, error: { code: 'quote_mismatch', message: 'Quote does not match user or card' } });
      }
      if (String(qRow.status) !== 'locked' && String(qRow.status) !== 'open') {
        return res.status(409).json({ ok: false, error: { code: 'quote_consumed', message: 'This checkout quote has already been used or expired' } });
      }
      if (Date.parse(String(qRow.expiresat)) <= Date.now()) {
        await fd53PatchRow('checkout_quotes', qRow.id, { status: 'expired' }).catch(() => {});
        await releaseUserReservations({ userId: req.user!.id, cardId, quoteId, reason: 'ttl_expired' }).catch(() => {});
        return res.status(410).json({ ok: false, error: { code: 'quote_expired', message: 'Checkout reservation & FX quote expired. Lock a fresh checkout.' } });
      }
      const qSlots = Array.isArray(qRow.slotnumbersjson)
        ? (qRow.slotnumbersjson as number[]).map(Number).sort((a, b) => a - b)
        : [];
      if (JSON.stringify(qSlots) !== JSON.stringify(uniqueSlots)) {
        return res.status(400).json({ ok: false, error: { code: 'quote_slots_mismatch', message: 'Selected numbers changed since quote lock. Please refresh quote.' } });
      }
      quoteRowId = qRow.id;
      lockedCostNgn = Number(qRow.canonicalgrossngn);
      lockedDisplayCurrency = String(qRow.displaycurrency);
      lockedDisplayAmount = Number(qRow.lockeddisplaytotal);
      lockedFxRate = Number(qRow.fxrate);
    }

    const normalizedProvider = String(paymentProvider || 'wallet').trim().toLowerCase();
    if (normalizedProvider !== 'wallet') {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'unsupported_payment_provider',
          message: 'Card number checkout uses your settled wallet balance. Fund your wallet via Deposit first.',
        },
      });
    }

    // Reserve or validate exclusive slot hold atomically BEFORE checking wallet or creating checkout intent
    try {
      await reserveSlotsAtomically({
        userId: req.user!.id,
        cardId,
        roundNumber: ctx.roundNumber,
        slotNumbers: uniqueSlots,
        totalSlots: ctx.totalSlots,
        quoteId: effectiveQuoteId,
        isMega: ctx.isMega,
        entryPriceNgn: ctx.entryPriceNgn,
        purchasedSlotsSet: ctx.purchasedSlotsSet,
        timeoutSec: ctx.reservationTimeoutSec,
        maxReservationsPerUser: cfg.maxReservationsPerUser,
      });
    } catch (err) {
      const parsed = parseReservationErrorResponse(err);
      return res.status(parsed.status).json({ ok: false, error: { code: parsed.code, message: parsed.message } });
    }

    const wallet = await buildWalletSummary(
      req.user!.id,
      lockedDisplayCurrency,
      fx,
      req.bearerToken,
      req.activeProfileId
    );
    if (wallet.canonicalBalanceNgn < lockedCostNgn) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'insufficient_balance',
          message: 'Insufficient wallet balance. Deposit funds to continue (your numbers remain briefly reserved).',
        },
      });
    }

    const intent = {
      intentId: `wal_${crypto.randomUUID()}`,
      providerId: 'wallet',
      providerName: 'Nyvora Wallet',
      reference: effectiveQuoteId || `NYV-WAL-${Date.now()}`,
    };

    // Wallet instant internal settlement after balance verification
    const storedIntent = await recordPaymentIntent({
      intentId: intent.intentId,
      idempotencyKey: effectiveIdempotencyKey,
      userId: req.user!.id,
      purpose: 'checkout',
      provider: paymentProvider,
      status: 'confirmed',
      canonicalAmountNgn: lockedCostNgn,
      displayCurrency: lockedDisplayCurrency,
      displayAmount: lockedDisplayAmount,
      fxRate: lockedFxRate,
      cardId,
      roundNumber: ctx.roundNumber,
      slotNumbers: uniqueSlots,
      quoteId: effectiveQuoteId,
      reference: intent.reference,
      metadata: {
        profileId: req.activeProfileId || `prof_${req.user!.id}`,
        providerName: intent.providerName,
        quoteRowId,
      },
    });

    try {
      const receipt = await finalizeConfirmedCardPurchase({
        userId: req.user!.id,
        profileId: req.activeProfileId,
        username: req.user!.username,
        bearerToken: req.bearerToken,
        cardId,
        uniqueSlots,
        quoteId: effectiveQuoteId,
        quoteRowId,
        paymentProvider,
        intentId: intent.intentId,
        reference: intent.reference,
        idempotencyKey: effectiveIdempotencyKey,
        lockedCostNgn,
        lockedDisplayCurrency,
        lockedDisplayAmount,
        lockedFxRate,
      });
      await updatePaymentIntentStatus({
        rowId: storedIntent.id,
        status: 'settled',
        receipt: { ...receipt, paymentIntent: { ...storedIntent, status: 'settled' } },
      });
      return res.json({
        ...receipt,
        paymentIntent: { ...storedIntent, status: 'settled' },
      });
    } catch (err) {
      await updatePaymentIntentStatus({ rowId: storedIntent.id, status: 'failed' });
      await releaseUserReservations({
        userId: req.user!.id,
        cardId,
        roundNumber: ctx.roundNumber,
        quoteId: effectiveQuoteId,
        reason: 'payment_failed',
      }).catch(() => {});
      const msg = err instanceof Error ? err.message : 'Purchase failed';
      return res.status(409).json({
        ok: false,
        error: { code: 'purchase_failed', message: msg.replace(/^[A-Z_]+:/, '') },
      });
    }
  });

  // Payment intent status polling via active PaymentService (or optional external FD53 Payment Service)
  app.get('/api/v1/payments/intents/:intentId', requireAuth, async (req: AuthedRequest, res) => {
    const intentId = String(req.params.intentId);
    const readiness = await evaluatePaymentRailReadiness();

    if (readiness.paymentBackendProvider === 'fd53' && readiness.fd53PaymentServiceUrl) {
      try {
        const svcRes = await fetch(
          `${readiness.fd53PaymentServiceUrl}/v1/payments/intents/${encodeURIComponent(intentId)}`,
          {
            method: 'GET',
            headers: {
              Accept: 'application/json',
              ...(req.bearerToken ? { Authorization: `Bearer ${req.bearerToken}` } : {}),
              'X-Nyvora-User-Id': req.user!.id,
            },
          }
        );
        const svcJson = (await svcRes.json().catch(() => ({}))) as Record<string, unknown>;
        if (svcRes.ok) {
          const status = String(svcJson.status || '');
          if (status === 'settled') {
            invalidateFd53TableCache('wallet_transactions');
            invalidateFd53TableCache('ledger_entries');
          }
          return res.status(svcRes.status).json(svcJson);
        }
      } catch {
        // Fallback cleanly to configured payment_intents store lookup
      }
    }

    const stored = await findPaymentIntentByIdOrRef(intentId);
    if (!stored) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Payment intent not found' } });
    }
    if (stored.userId !== req.user!.id && req.user!.role !== 'owner') {
      return res.status(403).json({ ok: false, error: { code: 'forbidden', message: 'Not authorized for this payment intent' } });
    }
    return res.json({
      ok: true,
      status: stored.status,
      paymentIntent: stored,
    });
  });

  // Reconcile/confirm deposit or withdrawal intents via PaymentService + verified provider APIs (never settles deposits without provider proof)
  app.post('/api/v1/payments/intents/:intentId/confirm', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const intentId = String(req.params.intentId);
      const outcome = String(req.body?.outcome || 'confirm').toLowerCase();
      const stored = await findPaymentIntentByIdOrRef(intentId);

      if (!stored || stored.purpose !== 'checkout') {
        const readiness = await evaluatePaymentRailReadiness();
        if (readiness.paymentBackendProvider === 'fd53' && readiness.fd53PaymentServiceUrl) {
          const svcRes = await fetch(
            `${readiness.fd53PaymentServiceUrl}/v1/payments/intents/${encodeURIComponent(intentId)}/confirm`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                ...(req.bearerToken ? { Authorization: `Bearer ${req.bearerToken}` } : {}),
                'X-Nyvora-User-Id': req.user!.id,
                'X-Nyvora-User-Email': req.user!.email,
              },
              body: JSON.stringify(req.body || {}),
            }
          );
          const svcJson = (await svcRes.json().catch(() => ({}))) as Record<string, unknown>;
          if (svcRes.ok) {
            invalidateFd53TableCache('wallet_transactions');
            invalidateFd53TableCache('ledger_entries');
            invalidateFd53TableCache('payment_intents');
          }
          return res.status(svcRes.status).json(svcJson);
        }

        if (!stored) {
          return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Payment intent not found' } });
        }
        if (stored.userId !== req.user!.id && req.user!.role !== 'owner') {
          return res.status(403).json({ ok: false, error: { code: 'forbidden', message: 'Not authorized for this payment intent' } });
        }
        if (stored.status === 'settled') {
          return res.json({ ok: true, status: 'settled', idempotentReplay: true, paymentIntent: stored });
        }
        if (outcome === 'cancel' && stored.status === 'pending') {
          await updatePaymentIntentStatus({ rowId: stored.id, status: 'cancelled' });
          return res.json({
            ok: false,
            status: 'cancelled',
            paymentIntent: { ...stored, status: 'cancelled' },
          });
        }

        if (stored.purpose === 'deposit' && stored.provider === 'paystack' && readiness.paystackReady) {
          const paystackKey = (process.env.PAYSTACK_SECRET_KEY || '').trim();
          const verifyRes = await fetch(
            `https://api.paystack.co/transaction/verify/${encodeURIComponent(stored.reference)}`,
            { headers: { Authorization: `Bearer ${paystackKey}`, Accept: 'application/json' } }
          ).catch(() => null);
          if (verifyRes?.ok) {
            const verifyJson = (await verifyRes.json().catch(() => ({}))) as Record<string, unknown>;
            const vData = (verifyJson.data && typeof verifyJson.data === 'object' ? verifyJson.data : {}) as Record<string, unknown>;
            if (String(vData.status || '').toLowerCase() === 'success') {
              const settledRes = await processPaystackWebhookEvent({
                event: 'charge.success',
                data: {
                  reference: stored.reference,
                  status: 'success',
                  amount: Math.round(stored.canonicalAmountNgn * 100),
                  currency: 'NGN',
                  customer: { email: req.user!.email },
                  metadata: {
                    userId: stored.userId,
                    intentId: stored.intentId,
                    profileId: stored.metadata?.profileId || req.activeProfileId,
                  },
                },
              });
              return res.json({
                ok: settledRes.ok,
                status: 'settled',
                credited: settledRes.credited,
                paymentIntent: { ...stored, status: 'settled' },
                message: settledRes.message,
              });
            }
          }
        }

        if (stored.purpose === 'deposit' && stored.provider === 'afriex' && readiness.afriexReady) {
          const afriexKey = (process.env.AFRIEX_API_KEY || '').trim();
          const afriexBase = resolveAfriexBaseUrl();
          const verifyRes = await fetch(
            `${afriexBase}/api/v1/transaction/${encodeURIComponent(stored.reference)}`,
            {
              headers: {
                'x-api-key': afriexKey,
                Authorization: `Bearer ${afriexKey}`,
                Accept: 'application/json',
              },
            }
          ).catch(() => null);
          if (verifyRes?.ok) {
            const verifyJson = (await verifyRes.json().catch(() => ({}))) as Record<string, unknown>;
            const vData = (verifyJson.data && typeof verifyJson.data === 'object' ? verifyJson.data : verifyJson) as Record<string, unknown>;
            const txStatus = String(vData.status || '').trim().toLowerCase();
            if (['success', 'completed', 'settled', 'paid', 'succeeded'].includes(txStatus)) {
              const settledRes = await processAfriexWebhookEvent({
                event: 'TRANSACTION.UPDATED',
                id: `poll_${stored.reference}_${txStatus}`,
                data: {
                  reference: stored.reference,
                  status: String(vData.status || 'SUCCESS'),
                  amount: stored.canonicalAmountNgn,
                  updatedAt: String(vData.updatedAt || new Date().toISOString()),
                },
              });
              return res.json({
                ok: settledRes.ok,
                status: 'settled',
                credited: settledRes.settled,
                paymentIntent: { ...stored, status: 'settled' },
                message: settledRes.message,
              });
            }
          }
        }

        return res.status(202).json({
          ok: true,
          status: stored.status,
          pendingWebhook: true,
          paymentIntent: stored,
          message: 'Awaiting verified payment webhook confirmation from provider.',
        });
      }

      const isOwner = req.user!.role === 'owner';
      if (stored.userId !== req.user!.id && !isOwner) {
        return res.status(403).json({ ok: false, error: { code: 'forbidden', message: 'Not authorized for this payment intent' } });
      }
      if (stored.status === 'settled' && stored.receipt) {
        return res.json({ ...stored.receipt, idempotentReplay: true });
      }
      if (stored.status === 'failed' || stored.status === 'cancelled' || stored.status === 'reversed') {
        return res.status(409).json({
          ok: false,
          error: { code: `intent_${stored.status}`, message: `Payment intent is already ${stored.status}.` },
        });
      }

      if (outcome === 'fail' || outcome === 'cancel') {
        const nextStatus = outcome === 'cancel' ? 'cancelled' : 'failed';
        await updatePaymentIntentStatus({ rowId: stored.id, status: nextStatus });
        if (stored.cardId) {
          await releaseUserReservations({
            userId: stored.userId,
            cardId: stored.cardId,
            roundNumber: stored.roundNumber ?? undefined,
            quoteId: stored.quoteId ?? undefined,
            slotNumbers: stored.slotNumbers,
            reason: outcome === 'cancel' ? 'payment_cancelled' : 'payment_failed',
          });
          broadcastAll('card:updated', { cardId: stored.cardId, reason: `payment_${nextStatus}` });
        }
        return res.json({
          ok: false,
          status: nextStatus,
          released: true,
          paymentIntent: { ...stored, status: nextStatus },
        });
      }

      if (stored.provider !== 'wallet') {
        return res.status(400).json({
          ok: false,
          error: { code: 'unsupported_payment_provider', message: 'External payment intents are managed by FD53.' },
        });
      }
      if (!stored.cardId || stored.slotNumbers.length === 0) {
        return res.status(400).json({ ok: false, error: { code: 'invalid_intent', message: 'Checkout intent is missing card or slot numbers' } });
      }

      const receipt = await finalizeConfirmedCardPurchase({
        userId: stored.userId,
        profileId: stored.metadata.profileId ? String(stored.metadata.profileId) : req.activeProfileId,
        username: req.user!.username,
        bearerToken: req.bearerToken,
        cardId: stored.cardId,
        uniqueSlots: stored.slotNumbers,
        quoteId: stored.quoteId || `qt_${stored.intentId}`,
        quoteRowId: stored.metadata.quoteRowId ? String(stored.metadata.quoteRowId) : null,
        paymentProvider: stored.provider,
        intentId: stored.intentId,
        reference: stored.reference,
        idempotencyKey: stored.idempotencyKey,
        lockedCostNgn: stored.canonicalAmountNgn,
        lockedDisplayCurrency: stored.displayCurrency,
        lockedDisplayAmount: stored.displayAmount,
        lockedFxRate: stored.fxRate,
      });
      await updatePaymentIntentStatus({
        rowId: stored.id,
        status: 'settled',
        receipt: { ...receipt, paymentIntent: { ...stored, status: 'settled' } },
      });
      return res.json({ ...receipt, paymentIntent: { ...stored, status: 'settled' } });
    } catch (err) {
      console.error('[PaymentIntentConfirmError]', err);
      return res.status(500).json({
        ok: false,
        error: {
          code: 'intent_confirm_failed',
          message: err instanceof Error ? err.message : 'Unable to confirm payment intent',
        },
      });
    }
  });

  // 6. Wallet (Canonical NGN Storage via FD53 + Live Currency Conversion)
  app.get('/api/v1/wallet', requireAuth, async (req: AuthedRequest, res) => {
    await runOptionAMigrationIfNeeded().catch(() => null);
    const [fx, loc, readiness] = await Promise.all([
      getFxRates(),
      resolveVisitorLocaleAndCurrency(req, req.user!.id),
      evaluatePaymentRailReadiness(),
    ]);
    const summary = await buildWalletSummary(
      req.user!.id,
      loc.currencyCode,
      fx,
      req.bearerToken,
      req.activeProfileId
    );
    return res.json({
      ok: true,
      ...summary,
      activeProfileId: req.activeProfileId,
      paymentsManagedBy: readiness.paymentBackendProvider,
      paymentRailReady: readiness.depositsEnabled,
      fd53Connected: readiness.fd53Reachable,
    });
  });

  // Deposits are handled server-side via PaymentService (FD53) + Paystack checkout + signed webhooks
  const handleInitiateDeposit = async (req: AuthedRequest, res: Response) => {
    res.setHeader('Content-Type', 'application/json');
    try {
      const rl = checkRateLimit({
        key: `deposit:${req.user!.id}`,
        limit: 15,
        windowMs: 60_000,
        actorUserId: req.user!.id,
      });
      if (!rl.allowed) {
        return res.status(429).json({
          ok: false,
          error: { code: 'rate_limit_exceeded', message: `Too many deposit attempts. Retry in ${rl.retryAfterSec}s.` },
        });
      }

      const readiness = await evaluatePaymentRailReadiness();
      if (!readiness.depositsEnabled) {
        return res.status(503).json({
          ok: false,
          error: {
            code: 'payment_integration_disabled',
            message:
              readiness.readinessIssues[0] ||
              'Real-money deposits are disabled until live payment provider keys and server ledger are active.',
            readinessIssues: readiness.readinessIssues,
          },
        });
      }

      const amountRaw = Number(req.body?.amount ?? req.body?.amountNgn ?? 0);
      if (!Number.isFinite(amountRaw) || amountRaw <= 0) {
        return res.status(400).json({
          ok: false,
          error: { code: 'invalid_amount', message: 'Valid positive deposit amount is required.' },
        });
      }

      const currency = String(req.body?.currency || req.body?.currencyCode || 'NGN').toUpperCase();
      const fx = await getFxRates();
      const amountNgn =
        currency === 'NGN'
          ? Math.round(amountRaw * 100) / 100
          : Math.round((convertDisplayToNgn(amountRaw, currency, fx).canonicalAmountNgn || amountRaw) * 100) / 100;
      // Paystack is the only supported deposit rail. Afriex is disabled.
      const provider = 'paystack';
      const idempotencyKey = String(
        req.headers['idempotency-key'] || req.body?.idempotencyKey || `dep_${crypto.randomUUID()}`
      ).trim();

      if (readiness.paymentBackendProvider === 'fd53' && readiness.fd53PaymentServiceUrl) {
        const svcRes = await fetch(`${readiness.fd53PaymentServiceUrl}/v1/wallet/deposit`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'Idempotency-Key': idempotencyKey,
            ...(req.bearerToken ? { Authorization: `Bearer ${req.bearerToken}` } : {}),
            'X-Nyvora-User-Id': req.user!.id,
            'X-Nyvora-User-Email': req.user!.email,
          },
          body: JSON.stringify({
            amount: amountNgn,
            currency: 'NGN',
            provider,
            idempotencyKey,
            userId: req.user!.id,
            email: req.user!.email,
            profileId: req.activeProfileId,
          }),
        });
        const svcJson = (await svcRes.json().catch(() => ({}))) as Record<string, unknown>;
        return res.status(svcRes.status).json(svcJson);
      }

      const paymentService = getPaymentService();
      const replay = await paymentService.findPaymentIntentByIdempotencyKey(
        idempotencyKey,
        req.user!.id,
        'deposit'
      );
      if (replay) {
        return res.json({
          ok: true,
          idempotentReplay: true,
          intentId: replay.intentid || replay.id,
          reference: replay.reference,
          provider: replay.provider,
          checkoutUrl: replay.checkouturl || null,
          status: replay.status || 'pending',
          requiresConfirmation: true,
          depositIntent: {
            id: replay.id,
            intentId: replay.intentid,
            idempotencyKey: replay.idempotencykey,
            userId: replay.userid,
            purpose: replay.purpose,
            provider: replay.provider,
            providerName: 'Paystack Checkout',
            status: replay.status,
            canonicalCurrency: 'NGN' as const,
            canonicalAmountNgn: replay.canonicalamountngn,
            displayCurrency: replay.displaycurrency,
            displayAmount: replay.displayamount,
            fxRate: replay.fxrate,
            reference: replay.reference,
            checkoutUrl: replay.checkouturl || null,
            createdAt: replay.createdat,
          },
        });
      }

      const intentId = `dep_${crypto.randomUUID()}`;
      const reference = `NYV-DEP-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      let checkoutUrl = '';

      if (provider === 'paystack' && readiness.paystackReady) {
        const paystackKey = (process.env.PAYSTACK_SECRET_KEY || '').trim();
        const callbackUrl =
          readiness.publicWebhookBaseUrl ||
          ((process.env.APP_URL || '').trim().replace(/\/+$/, '') || undefined);
        const psRes = await fetch('https://api.paystack.co/transaction/initialize', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${paystackKey}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            email: req.user!.email,
            amount: Math.round(amountNgn * 100),
            currency: 'NGN',
            reference,
            callback_url: callbackUrl,
            metadata: {
              intentId,
              userId: req.user!.id,
              profileId: req.activeProfileId,
            },
          }),
        });
        const psJson = (await psRes.json().catch(() => ({}))) as Record<string, unknown>;
        const psData = (psJson.data && typeof psJson.data === 'object' ? psJson.data : {}) as Record<string, unknown>;
        checkoutUrl = String(psData.authorization_url || '');
        if (!psRes.ok || !checkoutUrl) {
          return res.status(502).json({
            ok: false,
            error: {
              code: 'paystack_init_failed',
              message: String(psJson.message || 'Unable to initialize Paystack checkout session.'),
            },
          });
        }
      } else {
        return res.status(503).json({
          ok: false,
          error: {
            code: 'paystack_not_ready',
            message:
              'Paystack is not ready for deposits. Check PAYSTACK_SECRET_KEY and the signed webhook configuration.',
          },
        });
      }

      const now = new Date().toISOString();
      const fxRate = currency === 'NGN' ? 1 : Number((amountRaw / Math.max(0.01, amountNgn)).toFixed(6));
      await paymentService.insertPaymentIntent({
        intentid: intentId,
        idempotencykey: idempotencyKey,
        userid: req.user!.id,
        purpose: 'deposit',
        provider,
        status: 'pending',
        canonicalcurrency: 'NGN',
        canonicalamountngn: amountNgn,
        displaycurrency: currency,
        displayamount: amountRaw,
        fxrate: fxRate,
        reference,
        checkouturl: checkoutUrl,
        metadatajson: {
          profileId: req.activeProfileId || `prof_${req.user!.id}`,
        },
        createdat: now,
        updatedat: now,
      });

      const providerName = 'Paystack Checkout';

      return res.status(201).json({
        ok: true,
        intentId,
        reference,
        provider,
        providerName,
        checkoutUrl,
        status: 'pending',
        requiresConfirmation: true,
        depositIntent: {
          id: intentId,
          intentId,
          idempotencyKey,
          userId: req.user!.id,
          purpose: 'deposit' as const,
          provider,
          providerName,
          status: 'pending' as const,
          canonicalCurrency: 'NGN' as const,
          canonicalAmountNgn: amountNgn,
          displayCurrency: currency,
          displayAmount: amountRaw,
          fxRate,
          reference,
          checkoutUrl,
          createdAt: now,
        },
      });
    } catch (err) {
      console.error('[WalletDepositError]', err);
      return res.status(502).json({
        ok: false,
        error: {
          code: 'deposit_initiation_failed',
          message: err instanceof Error ? err.message : 'Unable to initiate deposit checkout',
        },
      });
    }
  };

  app.post('/api/v1/wallet/deposit', requireAuth, handleInitiateDeposit);
  app.post('/api/v1/payments/deposits/initiate', requireAuth, handleInitiateDeposit);

  // Withdrawals are handled server-side via PaymentService (atomic balance debit) + Paystack Transfers + signed webhook reconciliation
  const handleInitiateWithdraw = async (req: AuthedRequest, res: Response) => {
    res.setHeader('Content-Type', 'application/json');
    try {
      const rl = checkRateLimit({
        key: `withdraw:${req.user!.id}`,
        limit: 10,
        windowMs: 60_000,
        actorUserId: req.user!.id,
      });
      if (!rl.allowed) {
        return res.status(429).json({
          ok: false,
          error: { code: 'rate_limit_exceeded', message: `Too many withdrawal attempts. Retry in ${rl.retryAfterSec}s.` },
        });
      }

      const readiness = await evaluatePaymentRailReadiness();
      if (!readiness.withdrawalsEnabled) {
        return res.status(503).json({
          ok: false,
          error: {
            code: readiness.withdrawalsBlocked ? 'withdrawals_unavailable' : 'payment_integration_disabled',
            message:
              (readiness.withdrawalsBlocked ? readiness.withdrawalsMessage : null) ||
              readiness.readinessIssues[0] ||
              'Real-money withdrawals are disabled until Paystack keys, transfers and the server ledger are active.',
            readinessIssues: readiness.readinessIssues,
          },
        });
      }

      const amountRaw = Number(req.body?.amount ?? req.body?.amountNgn ?? 0);
      const destination = String(
        req.body?.destination || req.body?.destinationAccount || req.body?.accountNumber || ''
      ).trim();
      const idempotencyKey = String(
        req.headers['idempotency-key'] || req.body?.idempotencyKey || `wd_${crypto.randomUUID()}`
      ).trim();

      if (!Number.isFinite(amountRaw) || amountRaw <= 0 || !destination) {
        return res.status(400).json({
          ok: false,
          error: { code: 'validation_error', message: 'Valid positive withdrawal amount and destination are required.' },
        });
      }

      if (readiness.paymentBackendProvider === 'fd53' && readiness.fd53PaymentServiceUrl) {
        const svcRes = await fetch(`${readiness.fd53PaymentServiceUrl}/v1/wallet/withdraw`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'Idempotency-Key': idempotencyKey,
            ...(req.bearerToken ? { Authorization: `Bearer ${req.bearerToken}` } : {}),
            'X-Nyvora-User-Id': req.user!.id,
            'X-Nyvora-User-Email': req.user!.email,
          },
          body: JSON.stringify({
            amount: amountRaw,
            destination,
            idempotencyKey,
            userId: req.user!.id,
            profileId: req.activeProfileId,
          }),
        });
        const svcJson = (await svcRes.json().catch(() => ({}))) as Record<string, unknown>;
        return res.status(svcRes.status).json(svcJson);
      }

      const paymentService = getPaymentService();
      const fx = await getFxRates();
      const withdrawalId = `wd_${crypto.randomUUID()}`;
      const debit = await paymentService.atomicDebitForWithdraw({
        userId: req.user!.id,
        profileId: req.activeProfileId,
        amountNgn: amountRaw,
        idempotencyKey,
        destination,
        withdrawalId,
        provider: 'paystack',
      });

      if (debit.idempotentReplay) {
        const summary = await buildWalletSummary(req.user!.id, 'NGN', fx, undefined, req.activeProfileId);
        return res.json({ ok: true, idempotentReplay: true, ...summary });
      }

      if (debit.insufficientBalance || !debit.ok || !debit.txId) {
        return res.status(400).json({
          ok: false,
          error: {
            code: 'insufficient_balance',
            message: `Insufficient wallet balance. Available ₦${debit.availableBalanceNgn.toLocaleString()}.`,
          },
        });
      }

      const now = new Date().toISOString();
      const txId = debit.txId;
      const ledgerIdempKey = `wd_${idempotencyKey}`;

      const payoutRes = await callPaystackTransferApi({
        withdrawalId,
        amountNgn: amountRaw,
        destinationAccount: destination,
        bankCode: typeof req.body?.bankCode === 'string' ? req.body.bankCode : '',
        accountName: typeof req.body?.accountName === 'string' ? req.body.accountName : req.user!.username,
        idempotencyKey,
        userId: req.user!.id,
      });

      if (!payoutRes.success) {
        await paymentService.insertLedgerEntry({
          txid: `rev_${txId}`,
          userid: req.user!.id,
          entrytype: 'withdraw_reversal',
          canonicalcurrency: 'NGN',
          canonicalamount: amountRaw,
          displaycurrency: 'NGN',
          displayamount: amountRaw,
          fxrate: 1,
          idempotencykey: `rev_${ledgerIdempKey}`,
          description: `Reversal of failed Paystack transfer ${withdrawalId}`,
          metadata: {
            withdrawalId,
            profileId: req.activeProfileId || `prof_${req.user!.id}`,
          },
          createdat: new Date().toISOString(),
        });
        await paymentService.patchWalletTransaction(txId, { status: 'failed' });
        if (payoutRes.errorCode === 'withdrawals_unavailable') {
          return res.status(503).json({
            ok: false,
            error: {
              code: 'withdrawals_unavailable',
              message: PAYSTACK_WITHDRAWALS_UPGRADE_MESSAGE,
            },
          });
        }
        return res.status(502).json({
          ok: false,
          error: {
            code: 'paystack_transfer_failed',
            message: payoutRes.errorMessage || 'Live Paystack transfer failed; wallet debit reversed.',
          },
        });
      }

      const intentId = withdrawalId;
      const reference = payoutRes.reference || payoutRes.transferCode || withdrawalId;
      await paymentService.insertPaymentIntent({
        intentid: intentId,
        idempotencykey: idempotencyKey,
        userid: req.user!.id,
        purpose: 'withdraw',
        provider: 'paystack',
        status: 'pending',
        canonicalcurrency: 'NGN',
        canonicalamountngn: amountRaw,
        displaycurrency: 'NGN',
        displayamount: amountRaw,
        fxrate: 1,
        reference,
        metadatajson: {
          profileId: req.activeProfileId || `prof_${req.user!.id}`,
          processingStatus: 'processing',
        },
        createdat: now,
        updatedat: now,
      }).catch(() => {});

      const updatedSummary = await buildWalletSummary(req.user!.id, 'NGN', fx, undefined, req.activeProfileId);
      const providerName = 'Paystack Transfer';

      return res.status(202).json({
        ok: true,
        ...updatedSummary,
        status: 'processing',
        requiresConfirmation: true,
        withdrawIntent: {
          id: intentId,
          intentId,
          idempotencyKey,
          userId: req.user!.id,
          purpose: 'withdraw',
          provider: 'paystack',
          providerName,
          status: 'processing',
          canonicalAmountNgn: amountRaw,
          displayCurrency: 'NGN',
          displayAmount: amountRaw,
          fxRate: 1,
          reference,
          instructions: 'Paystack transfer submitted and awaiting signed webhook settlement.',
          createdAt: now,
        },
      });
    } catch (err) {
      console.error('[WalletWithdrawError]', err);
      return res.status(502).json({
        ok: false,
        error: {
          code: 'withdraw_initiation_failed',
          message: err instanceof Error ? err.message : 'Unable to process withdrawal request',
        },
      });
    }
  };

  app.post('/api/v1/wallet/withdraw', requireAuth, handleInitiateWithdraw);
  app.post('/api/v1/payments/withdrawals/initiate', requireAuth, handleInitiateWithdraw);

  // Account name resolution (uses Paystack resolve endpoint) - for withdrawal UI
  app.get('/api/v1/bank/resolve-account', requireAuth, async (req: AuthedRequest, res: Response) => {
    const accountNumber = String(req.query?.accountNumber || '').trim();
    const bankCode = String(req.query?.bankCode || '').trim();
    if (!accountNumber || !bankCode || !/^\d{10}$/.test(accountNumber)) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'validation_error',
          message: 'Enter a valid 10-digit account number and select a bank.',
        },
      });
    }
    const paystackKey = (process.env.PAYSTACK_SECRET_KEY || '').trim();
    if (!paystackKey) {
      return res.status(503).json({
        ok: false,
        error: { code: 'paystack_not_configured', message: 'Account verification is temporarily unavailable.' },
      });
    }
    try {
      const psRes = await fetch(
        `https://api.paystack.co/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${paystackKey}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
        }
      );
      const psJson = (await psRes.json().catch(() => ({}))) as Record<string, unknown>;
      if (!psRes.ok) {
        return res.status(400).json({
          ok: false,
          error: {
            code: 'resolve_failed',
            message: 'We could not verify this account. Check the account number and selected bank.',
          },
        });
      }
      const data = (psJson.data && typeof psJson.data === 'object' ? psJson.data : {}) as Record<string, unknown>;
      const accountName = String(data.account_name || '').trim();
      if (!accountName) {
        return res.status(400).json({
          ok: false,
          error: {
            code: 'resolve_failed',
            message: 'We could not verify this account. Check the account number and selected bank.',
          },
        });
      }
      return res.json({ ok: true, accountName });
    } catch (err) {
      console.error('[BankResolveError]', err);
      return res.status(502).json({
        ok: false,
        error: {
          code: 'resolve_error',
          message: 'Account verification is unavailable right now. Please try again.',
        },
      });
    }
  });

  // Supported Nigerian banks for the withdrawal bank picker (cached for 12 hours)
  app.get('/api/v1/bank/banks', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const result = await listPaystackBanks({ forceRefresh: req.query?.refresh === '1' });
      return res.json({
        ok: true,
        banks: result.banks,
        fetchedAt: result.fetchedAt,
        stale: result.stale,
      });
    } catch (err) {
      console.error('[BankListError]', err);
      return res.status(502).json({
        ok: false,
        error: {
          code: 'bank_list_unavailable',
          message: 'Could not load the supported bank list. Please try again.',
        },
      });
    }
  });

  // Paystack payout capability: Starter Business accounts cannot use Transfers
  app.get('/api/v1/payments/payout-capability', requireAuth, async (_req: AuthedRequest, res: Response) => {
    const capability = await checkPaystackPayoutCapability();
    return res.json({ ok: true, ...capability });
  });

  // Public HTTPS Webhook Health Check (returns non-secret verification readiness status)
  app.get('/api/v1/webhooks/health', async (_req, res) => {
    const readiness = await evaluatePaymentRailReadiness();
    return res.json({
      ok: true,
      service: 'nyvora-webhooks',
      afriexConfigured: readiness.afriexWebhookKeyConfigured,
      paystackConfigured: readiness.paystackWebhookConfigured,
      fd53Reachable: readiness.fd53Reachable,
      publicWebhookHttpsReady: readiness.publicWebhookHttpsReady,
      depositsEnabled: readiness.depositsEnabled,
      withdrawalsEnabled: readiness.withdrawalsEnabled,
    });
  });

  // 1. Afriex Webhook Endpoint with ECDSA (P-384 / secp384r1) SHA-256 Base64-DER Verification
  app.post('/api/v1/webhooks/afriex', async (req: Request, res: Response) => {
    try {
      const capturedRaw = (req as Request & { rawBody?: Buffer }).rawBody;
      const rawBody =
        capturedRaw && Buffer.isBuffer(capturedRaw)
          ? capturedRaw
          : Buffer.isBuffer(req.body)
            ? req.body
            : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));

      // Signature verification using AFRIEX_WEBHOOK_PUBLIC_KEY
      const verification = verifyAfriexSignature(rawBody, req.headers as Record<string, string | string[] | undefined>);
      if (!verification.valid) {
        console.warn('[AfriexWebhookUnauthorized]', verification.reason);
        return res.status(401).json({
          ok: false,
          error: 'Invalid Afriex webhook signature',
          reason: verification.reason,
        });
      }

      const payload = JSON.parse(rawBody.toString('utf8') || '{}') as Record<string, unknown>;
      console.log('[AfriexWebhookReceived]', payload?.event || payload?.type || 'unknown');

      const result = await processAfriexWebhookEvent(payload);
      return res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      console.error('[AfriexWebhookError]', err);
      return res.status(400).json({ ok: false, error: 'Webhook processing error', details: err instanceof Error ? err.message : String(err) });
    }
  });

  // 2. Paystack Webhook Endpoint with HMAC-SHA512 (300s tolerance, v1 secret rotation, exact raw body)
  app.post('/api/v1/webhooks/paystack', async (req: Request, res: Response) => {
    try {
      const capturedRaw = (req as Request & { rawBody?: Buffer }).rawBody;
      const rawBody =
        capturedRaw && Buffer.isBuffer(capturedRaw)
          ? capturedRaw
          : Buffer.isBuffer(req.body)
            ? req.body
            : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));

      // Signature verification using PAYSTACK_WEBHOOK_SECRET (HMAC-SHA512)
      const verification = verifyPaystackSignature(rawBody, req.headers as Record<string, string | string[] | undefined>);
      if (!verification.valid) {
        console.warn('[PaystackWebhookUnauthorized]', verification.reason);
        return res.status(401).json({
          ok: false,
          error: 'Invalid Paystack webhook signature',
          reason: verification.reason,
        });
      }

      const payload = JSON.parse(rawBody.toString('utf8') || '{}') as Record<string, unknown>;
      console.log('[PaystackWebhookReceived]', payload?.event || 'unknown');

      const result = await processPaystackWebhookEvent(payload);
      return res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      console.error('[PaystackWebhookError]', err);
      return res.status(400).json({ ok: false, error: 'Webhook processing error', details: err instanceof Error ? err.message : String(err) });
    }
  });

  // Card Chatroom (Strictly Round-Isolated per Draw/Round)
  app.get('/api/v1/cards/:cardId/chat', async (req, res) => {
    const { user, bearerToken } = await resolveOptionalUser(req);
    const cardId = String(req.params.cardId);
    const requestedDrawId = typeof req.query.drawId === 'string' ? req.query.drawId.trim() : '';

    const [chatRes, drawsRes, cardsRes, watchersRes, usersRes] = await Promise.all([
      fd53ListRows('chat_messages', bearerToken, 600),
      fd53ListRows('draws', bearerToken, 300),
      fd53ListRows('game_cards', bearerToken, 200),
      fd53ListRows('card_watchers', bearerToken, 500),
      fd53ListRows('users', bearerToken, 1000),
    ]);
    if (!chatRes.ok) return res.status(chatRes.status).json(chatRes.raw);

    const cardRow = cardsRes.items.find((c) => c.id === cardId);
    const cardDrawsAll = drawsRes.items
      .filter((d) => String(d.cardid || d.cardId) === cardId)
      .sort((a, b) =>
        String(a.startedat || a.createdat || a.completedat || '').localeCompare(
          String(b.startedat || b.createdat || b.completedat || '')
        )
      );
    const cardCompletedDraws = cardDrawsAll.filter(
      (d) => String(d.status || '').toLowerCase() === 'completed'
    );
    const openDraw = cardDrawsAll.find(
      (d) => String(d.status || '').toLowerCase() !== 'completed'
    );
    const runtimeOpening = openingRuntime.get(cardId);
    const activeRoundNumber = cardRow
      ? getRoundNumberForCard(cardRow, cardCompletedDraws, Boolean(openDraw), runtimeOpening?.roundNumber)
      : 1;

    if (user && cardRow) {
      recordWatcherOnFd53(cardId, user.id, user.username, activeRoundNumber).catch(() => {});
    }

    const latestCompletedDraw =
      cardCompletedDraws.length > 0 ? cardCompletedDraws[cardCompletedDraws.length - 1] : undefined;
    const activeDrawId =
      runtimeOpening?.drawId ||
      (openDraw?.id ? String(openDraw.id) : latestCompletedDraw?.id ? String(latestCompletedDraw.id) : cardId);

    const cardDrawIds = new Set(cardDrawsAll.map((d) => String(d.id)));
    const targetDrawId =
      requestedDrawId && cardDrawIds.has(requestedDrawId) ? requestedDrawId : activeDrawId;

    const userMap = new Map<string, string>();
    for (const u of usersRes.items) {
      if (u.id && u.name) userMap.set(String(u.id), String(u.name));
    }
    for (const w of watchersRes.items) {
      if (w.userid && w.username) userMap.set(String(w.userid), String(w.username));
    }

    const messages = chatRes.items
      .filter((m) => String(m.drawid || '') === targetDrawId)
      .sort((a, b) =>
        String(a.createdat || a.createdAt || '').localeCompare(String(b.createdat || b.createdAt || ''))
      )
      .map((m) => {
        const text = String(m.message || '');
        const explicitRoundEvent = String(m.messagetype || '') === 'round_event';
        const isRoundEvent =
          explicitRoundEvent ||
          text.startsWith('🔔 ') ||
          text.startsWith('✨ ') ||
          text.startsWith('🎉 ') ||
          text.startsWith('🏆 ') ||
          text.startsWith('🎟️ ') ||
          text.includes('DRAW COMPLETE') ||
          text.includes('We will open it at') ||
          (text.startsWith('Card ') && (text.includes('1–') || text.includes('is live with numbers')));
        const uid = String(m.userid || 'player');
        return {
          id: String(m.id),
          cardId,
          drawId: m.drawid ? String(m.drawid) : targetDrawId,
          roundNumber:
            m.roundnumber !== undefined && m.roundnumber !== null
              ? Number(m.roundnumber)
              : targetDrawId === activeDrawId
                ? activeRoundNumber
                : null,
          userId: isRoundEvent ? 'system' : uid,
          username: isRoundEvent ? 'Nyvora' : String(m.username || userMap.get(uid) || 'Player'),
          avatarEmoji: String(m.avataremoji || (isRoundEvent ? '✨' : '✨')),
          message: text,
          messageType: isRoundEvent ? 'round_event' : 'text',
          createdAt: String(m.createdat || m.createdAt || ''),
        };
      });

    const archivedRounds = cardCompletedDraws
      .map((d, idx) => ({
        drawId: String(d.id),
        roundNumber: idx + 1,
        winningNumber: d.winningnumber ? Number(d.winningnumber) : null,
        settledAt: String(d.completedat || d.startedat || ''),
      }))
      .reverse();

    return res.json({
      ok: true,
      cardId,
      activeDrawId,
      activeRoundNumber,
      viewingDrawId: targetDrawId,
      openingState: getOpeningStatePublic(cardId),
      archivedRounds,
      messages,
    });
  });

  app.post('/api/v1/cards/:cardId/chat', requireAuth, async (req: AuthedRequest, res) => {
    const cardId = String(req.params.cardId);
    const text = String(req.body.message || '').trim();
    if (!text) {
      return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Message cannot be empty' } });
    }

    const [cardsRes, drawsRes] = await Promise.all([
      fd53ListRows('game_cards', req.bearerToken, 200),
      fd53ListRows('draws', req.bearerToken, 200),
    ]);
    const cardRow = cardsRes.items.find((c) => c.id === cardId);
    const completedDraws = drawsRes.items.filter(
      (d) => String(d.cardid || d.cardId) === cardId && String(d.status || '').toLowerCase() === 'completed'
    );
    const hasOpenDraw = drawsRes.items.some(
      (d) => String(d.cardid || d.cardId) === cardId && String(d.status || '').toLowerCase() !== 'completed'
    );
    const runtimeOpening = openingRuntime.get(cardId);
    const roundNumber = cardRow
      ? getRoundNumberForCard(cardRow, completedDraws, hasOpenDraw, runtimeOpening?.roundNumber)
      : 1;

    await recordWatcherOnFd53(cardId, req.user!.id, req.user!.username, roundNumber).catch(() => {});

    const openDrawId =
      runtimeOpening?.drawId || (await ensureOpenDrawOnFd53(cardId, drawsRes.items, req.bearerToken));
    if (!openDrawId) {
      return res.status(500).json({ ok: false, error: { code: 'draw_unavailable', message: 'Could not resolve active draw for card chatroom' } });
    }

    const now = new Date().toISOString();
    const msgId = await insertChatMessageSafe({
      cardId,
      cardName: cardRow ? String(cardRow.title || '') : '',
      drawId: openDrawId,
      roundNumber,
      userId: req.user!.id,
      username: req.user!.username,
      avatarEmoji: req.user!.avatarEmoji,
      message: text,
      messageType: 'text',
      createdAt: now,
      bearerToken: req.bearerToken,
    });
    await parseAndRecordMentions({
      senderUserId: req.user!.id,
      senderUsername: req.user!.username,
      cardId,
      messageId: msgId,
      body: text,
      bearerToken: req.bearerToken,
    }).catch(() => {});
    const payload = {
      id: msgId,
      cardId,
      drawId: openDrawId,
      roundNumber,
      userId: req.user!.id,
      username: req.user!.username,
      avatarEmoji: req.user!.avatarEmoji,
      message: text,
      messageType: 'text' as const,
      createdAt: now,
    };
    await callFd53('/realtime/publish', {
      method: 'POST',
      body: { channel: `card:${cardId}`, event: 'chat:message', payload },
      bearerToken: req.bearerToken,
    }).catch(() => {});
    broadcastRoom(cardId, 'chat:message', payload);
    return res.status(201).json({ ok: true, message: payload });
  });

  // Winners (Includes Standard Cash Winners + 3-Winner Mega Jackpot Awards + Vehicle Claim Status)
  app.get('/api/v1/winners', async (req, res) => {
    const { user, bearerToken } = await resolveOptionalUser(req);
    const emptyRows = { ok: false, status: 200, items: [] as Fd53Row[], raw: {} };
    const [fx, loc, drawsRes, cardsRes, eventsRes, usersRes, awardsRes, configsRes, prizeLibRes, prizeImgRes] = await Promise.all([
      getFxRates(),
      resolveVisitorLocaleAndCurrency(req, user?.id),
      fd53ListRows('draws', bearerToken, 200),
      fd53ListRows('game_cards', bearerToken, 200),
      fd53ListRows('draw_events', bearerToken, 400),
      fd53ListRows('users', bearerToken, 500),
      fd53ListRows('prize_awards', undefined, 200),
      fd53ListRows('game_configs', undefined, 300).catch(() => emptyRows),
      fd53ListRows('prize_library', undefined, 500).catch(() => emptyRows),
      fd53ListRows('prize_images', undefined, 20000).catch(() => emptyRows),
    ]);
    if (!drawsRes.ok) {
      const formatted = formatFd53Failure(drawsRes, 'loading winners');
      return res.status(formatted.status).json(formatted.payload);
    }

    const cardIdxMap = new Map<string, { card: Fd53Row; idx: number }>();
    cardsRes.items.forEach((c, idx) => cardIdxMap.set(c.id, { card: c, idx }));
    const configMap = buildGameConfigMap(configsRes.items);

    const userNamesMap = new Map<string, string>();
    for (const u of usersRes.items) {
      if (u.id && u.name) userNamesMap.set(String(u.id), String(u.name));
    }

    const cardMetaMap = new Map<string, Record<string, unknown>>();
    const drawMetaMap = new Map<string, Record<string, unknown>>();
    for (const ev of eventsRes.items) {
      const meta = (ev.eventdata as Record<string, unknown>) || {};
      if (String(ev.eventtype) === 'card_created' && (meta.cardId || ev.drawid)) {
        cardMetaMap.set(String(meta.cardId || ev.drawid), meta);
      }
      if ((String(ev.eventtype) === 'winner_revealed' || String(ev.eventtype) === 'mega_winners_revealed') && ev.drawid) {
        drawMetaMap.set(String(ev.drawid), meta);
      }
    }

    const awardsByDraw = new Map<string, Fd53Row[]>();
    for (const a of awardsRes.items) {
      const did = String(a.drawid || '');
      if (!did) continue;
      if (!awardsByDraw.has(did)) awardsByDraw.set(did, []);
      awardsByDraw.get(did)!.push(a);
    }

    const winners = drawsRes.items
      .filter((d) => String(d.status || '').toLowerCase() === 'completed')
      .sort((a, b) =>
        String(b.completedat || b.createdAt || '').localeCompare(String(a.completedat || a.createdAt || ''))
      )
      .map((w, i) => {
        const drawId = String(w.id);
        const cid = String(w.cardid || w.cardId || '');
        const entry = cardIdxMap.get(cid);
        const cardAllDrawIds = new Set(
          drawsRes.items.filter((d) => String(d.cardid || d.cardId) === cid).map((d) => String(d.id))
        );
        const baseMeta = resolveCardCreatedMeta(eventsRes.items, cid, cardAllDrawIds, configMap);
        const cMeta = cid
          ? hydrateMetaFromPrizeMedia(
              cid,
              entry?.card || ({ id: cid, _id: cid } as Fd53Row),
              baseMeta,
              prizeLibRes.items,
              prizeImgRes.items
            )
          : cardMetaMap.get(cid) || {};
        const dMeta = drawMetaMap.get(drawId) || {};
        const isMega = String(cMeta.cardType || '') === 'mega_jackpot';
        const isLegacyUsd = cMeta.canonicalCurrency !== 'NGN' && !isMega && dMeta.canonicalCurrency !== 'NGN';
        const cardIndex = entry ? entry.idx : i;
        const cardNumber = Number(dMeta.cardNumber ?? cMeta.cardNumber ?? cardIndex + 1);
        const winningNumber = Number(w.winningnumber ?? w.winningSlot ?? 1);
        const winningSymbol = isMega ? '🏆' : String(dMeta.winningSymbol || getSymbolForNumber(winningNumber));
        const winnerIdStr = w.winnerid ? String(w.winnerid) : '';
        const payoutRaw = Number(dMeta.payoutAmount ?? entry?.card.prizeamount ?? 0);
        const payoutDisp = isLegacyUsd ? null : convertFromNgn(payoutRaw, loc.currencyCode, fx);
        const prizeType = normalizePrizeType(dMeta.prizeType || cMeta.prizeType || 'cash');
        const prizeSpec = buildDefaultPrizeSpec({
          prizeType,
          title: String(cMeta.title || entry?.card.title || `Card #${cardNumber}`),
          prizePoolNgn: payoutRaw,
          createdMeta: cMeta,
        });

        const drawAwards = (awardsByDraw.get(drawId) || [])
          .sort((a, b) => Number(a.rank || 1) - Number(b.rank || 1))
          .map((a) => ({
            id: a.id,
            rank: Number(a.rank),
            winningNumber: Number(a.winningnumber),
            winnerUsername: String(a.winnerusername || 'Winner'),
            prizeType: String(a.prizetype || 'cash'),
            cashAmountNgn: a.cashamountngn ? Number(a.cashamountngn) : null,
            cashDisplay: a.cashamountngn ? convertFromNgn(Number(a.cashamountngn), loc.currencyCode, fx) : null,
            vehicleModel: a.vehiclemodel ? String(a.vehiclemodel) : null,
            vehicleCondition: a.vehiclecondition ? String(a.vehiclecondition) : null,
            vehicleEstimatedDisplay: a.vehiclevaluengn
              ? convertFromNgn(Number(a.vehiclevaluengn), loc.currencyCode, fx)
              : null,
            claimStatus: String(a.claimstatus || 'approved'),
          }));

        return {
          id: drawId,
          drawId,
          cardId: cid,
          cardTitle: String(cMeta.title || entry?.card.title || `Card #${cardNumber}`),
          cardType: isMega ? ('mega_jackpot' as const) : ('standard' as const),
          canonicalCurrency: isLegacyUsd ? ('USD' as const) : ('NGN' as const),
          isLegacyUsd,
          cardNumber,
          emoji: String(dMeta.emoji || cMeta.emoji || (isMega ? '🏆' : getSymbolForNumber(cardNumber))),
          roundNumber: Number(dMeta.roundNumber ?? 1),
          winnerUsername: String(
            dMeta.winnerUsername || (winnerIdStr ? userNamesMap.get(winnerIdStr) : '') || winnerIdStr || 'Winner'
          ),
          winningSlot: winningNumber,
          winningNumber,
          winningSymbol,
          payoutAmount: payoutDisp ? payoutDisp.displayAmount : payoutRaw,
          payoutNgn: isLegacyUsd ? 0 : payoutRaw,
          payoutDisplay: payoutDisp,
          prizeType,
          prizeTitle: prizeSpec.title,
          prizeImageUrl: prizeSpec.imageUrl || null,
          prizeSpec,
          awards: drawAwards,
          settledAt: String(w.completedat || w.startedat || w.createdAt || new Date().toISOString()),
        };
      });
    return res.json({ ok: true, displayCurrency: loc.currencyCode, winners });
  });

  app.get('/api/v1/user/referral-profile', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const userId = req.user!.id;
    const [refsRes, usersRes, _ledgerItems] = await Promise.all([
      fd53ListRows('user_referrals', req.bearerToken, 2000),
      fd53ListRows('users', req.bearerToken, 2000),
      getPaymentService().listLedgerEntries(userId).catch(() => []),
    ]);
    const myCode = req.user!.username || userId.slice(0, 8);
    const myRefs = refsRes.ok ? refsRes.items.filter((r) => String(r.inviteruserid) === userId) : [];
    const usersMap = usersRes.ok ? new Map(usersRes.items.map((u) => [String(u.id), u])) : new Map();
    
    let totalEarnings = 0;
    const invitedUsers = myRefs.map((r) => {
      const inviteeId = String(r.inviteeuserid);
      const invitee = usersMap.get(inviteeId);
      const comm = Number(r.commissionamountngn || 0);
      if (r.commissionpaid) totalEarnings += comm;
      return {
        userId: inviteeId,
        username: invitee ? String(invitee.username || invitee.name || 'Player') : 'Player',
        joinedAt: String(r.createdat || ''),
        commissionPaid: Boolean(r.commissionpaid),
        commissionAmountNgn: comm,
      };
    });

    // Never build a share link from the internal Host header (loopback
    // behind FD53/Fly). Referral links always use the public domain.
    const domainBase = resolvePublicOrigin(req);
    const referralLink = `${domainBase}/invite/${encodeURIComponent(myCode)}`;

    return res.json({
      ok: true,
      inviteCode: myCode,
      referralCode: myCode,
      inviteLink: referralLink,
      referralLink,
      invitedCount: myRefs.length,
      referralEarningsNgn: totalEarnings,
      invitedUsers,
    });
  });

  app.post('/api/v1/messages/direct', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const { recipientUserId, body } = req.body as { recipientUserId?: string; body?: string };
    const text = String(body || '').trim();
    if (!recipientUserId || !text) {
      return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Recipient and message body are required' } });
    }
    const messageId = `dm_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const inserted = await fd53InsertRow('direct_messages', {
      messageid: messageId,
      senderuserid: req.user!.id,
      senderusername: req.user!.username,
      recipientuserid: recipientUserId,
      body: text,
      isread: false,
      createdat: now,
    }, req.bearerToken);

    if (!inserted.ok) {
      return res.status(inserted.status).json(inserted.data);
    }

    await fd53InsertRow('user_notifications', {
      notificationid: `notif_${crypto.randomUUID()}`,
      userid: recipientUserId,
      title: `New message from @${req.user!.username}`,
      body: text.slice(0, 100),
      type: 'direct_message',
      isread: false,
      createdat: now,
    }, req.bearerToken).catch(() => {});

    return res.status(201).json({
      ok: true,
      message: {
        messageId,
        senderUserId: req.user!.id,
        senderUsername: req.user!.username,
        recipientUserId,
        body: text,
        isRead: false,
        createdAt: now,
      },
    });
  });

  app.get('/api/v1/messages/direct', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const userId = req.user!.id;
    const dmRes = await fd53ListRows('direct_messages', req.bearerToken, 2000);
    const items = dmRes.ok ? dmRes.items : [];
    const messages = items
      .filter((m) => String(m.senderuserid) === userId || String(m.recipientuserid) === userId)
      .map((m) => unwrapFd53Row(m))
      .sort((a, b) => String(a.createdat || '').localeCompare(String(b.createdat || '')));
    return res.json({ ok: true, messages });
  });

  app.patch('/api/v1/notifications/:notificationId/read', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const notifId = String(req.params.notificationId);
    const listRes = await fd53ListRows('notifications', req.bearerToken, 500);
    const customRes = await fd53ListRows('user_notifications', req.bearerToken, 500);
    const found = (listRes.ok ? listRes.items : []).find((n) => String(n.id || n.notificationid) === notifId) ||
                  (customRes.ok ? customRes.items : []).find((n) => String(n.id || n.notificationid) === notifId);
    if (!found) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Notification not found' } });
    }
    const targetTable = found.notificationid !== undefined ? 'user_notifications' : 'notifications';
    await fd53PatchRow(targetTable, String(found.id), { isread: true }, req.bearerToken).catch(() => {});
    return res.json({ ok: true });
  });

  // 7. Notifications
  app.get('/api/v1/notifications', requireAuth, async (req: AuthedRequest, res) => {
    const [nativeRes, customRes, userNotifsRes, cardsRes, eventsRes] = await Promise.all([
      callFd53('/notifications', { method: 'GET', bearerToken: req.bearerToken }),
      fd53ListRows('notifications', req.bearerToken, 200),
      fd53ListRows('user_notifications', req.bearerToken, 500),
      fd53ListRows('game_cards', req.bearerToken, 200),
      fd53ListRows('draw_events', req.bearerToken, 400),
    ]);
    if (!nativeRes.ok && !customRes.ok && !userNotifsRes.ok) {
      return res.status(nativeRes.status).json(nativeRes.data);
    }

    const cardNumberToId = new Map<number, string>();
    const canonicalNgnNumbers = new Set<number>();
    cardsRes.items.forEach((c, idx) => cardNumberToId.set(idx + 1, String(c.id)));
    let megaCardId: string | null = null;
    const winnerEvents: Array<{ cardId: string; drawId: string; cardNumber: number; roundNumber: number }> = [];

    for (const ev of eventsRes.items) {
      const meta = (ev.eventdata as Record<string, unknown>) || {};
      if (String(ev.eventtype) === 'card_created' && meta.cardId) {
        const cn = Number(meta.cardNumber || 0);
        if (cn > 0) {
          if (meta.canonicalCurrency === 'NGN') {
            cardNumberToId.set(cn, String(meta.cardId));
            canonicalNgnNumbers.add(cn);
          } else if (!canonicalNgnNumbers.has(cn)) {
            cardNumberToId.set(cn, String(meta.cardId));
          }
        }
        if (meta.cardType === 'mega_jackpot') megaCardId = String(meta.cardId);
      }
      if ((String(ev.eventtype) === 'winner_revealed' || String(ev.eventtype) === 'mega_winners_revealed') && meta.cardId && meta.drawId) {
        winnerEvents.push({
          cardId: String(meta.cardId),
          drawId: String(meta.drawId),
          cardNumber: Number(meta.cardNumber || 0),
          roundNumber: Number(meta.roundNumber || 0),
        });
      }
    }

    const nativeItems =
      ((nativeRes.data?.data as { items?: Array<Record<string, unknown>>; notifications?: Array<Record<string, unknown>> } | undefined)
        ?.items ||
        (nativeRes.data?.data as { notifications?: Array<Record<string, unknown>> } | undefined)?.notifications ||
        []) as Array<Record<string, unknown>>;

    const customItems = customRes.items
      .filter((n) => String(n.userid || n.userId || '') === req.user!.id)
      .map((n) => {
        const title = String(n.title || 'Notification');
        const body = String(n.message || n.body || '');
        const combined = `${title} ${body}`;
        const cardMatch = combined.match(/Card\s+(\d+)\b/);
        const roundMatch = combined.match(/Round\s+#(\d+)\b/);
        const cardNum = cardMatch ? Number(cardMatch[1]) : null;
        const roundNum = roundMatch ? Number(roundMatch[1]) : null;
        const resolvedCardId =
          combined.includes('Mega Jackpot') || combined.includes('MEGA JACKPOT') || combined.includes('Lexus')
            ? megaCardId
            : cardNum
              ? cardNumberToId.get(cardNum) || null
              : null;
        const matchedWinnerEvent = resolvedCardId
          ? winnerEvents.find(
              (ev) => ev.cardId === resolvedCardId && (roundNum === null || ev.roundNumber === roundNum)
            )
          : undefined;
        return {
          id: String(n.id),
          title,
          body,
          category: String(n.type || n.category || 'system'),
          cardId: resolvedCardId,
          drawId: matchedWinnerEvent?.drawId || null,
          isRead: Boolean(n.isread ?? n.isRead),
          createdAt: String(n.createdat || n.createdAt || ''),
        };
      });

    const userNotifItems = userNotifsRes.items
      .filter((n) => String(n.userid || n.userId || '') === req.user!.id)
      .map((n) => ({
        id: String(n.id || n.notificationid || crypto.randomUUID()),
        title: String(n.title || 'Notification'),
        body: String(n.body || n.message || ''),
        category: String(n.type || 'social'),
        cardId: null,
        drawId: null,
        isRead: Boolean(n.isread ?? n.isRead),
        createdAt: String(n.createdat || n.createdAt || new Date().toISOString()),
      }));

    const merged = [
      ...customItems,
      ...userNotifItems,
      ...nativeItems.map((n) => ({
        id: String(n._id || n.id || crypto.randomUUID()),
        title: String(n.title || 'Notification'),
        body: String(n.body || n.message || ''),
        category: String(n.category || n.type || 'system'),
        cardId: n.cardId ? String(n.cardId) : null,
        drawId: n.drawId ? String(n.drawId) : null,
        isRead: Boolean(n.isRead ?? n.readAt),
        createdAt: String(n.createdAt || new Date().toISOString()),
      })),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return res.json({ ok: true, notifications: merged });
  });

  app.post('/api/v1/notifications/read-all', requireAuth, async (req: AuthedRequest, res) => {
    await callFd53('/notifications/read-all', { method: 'POST', body: {}, bearerToken: req.bearerToken }).catch(() => {});
    const [customRes, userNotifsRes] = await Promise.all([
      fd53ListRows('notifications', req.bearerToken, 200),
      fd53ListRows('user_notifications', req.bearerToken, 500),
    ]);
    for (const n of customRes.items) {
      if (String(n.userid || n.userId) === req.user!.id && !(n.isread ?? n.isRead)) {
        await fd53PatchRow('notifications', String(n.id), { isread: true }, req.bearerToken).catch(() => {});
      }
    }
    for (const n of userNotifsRes.items) {
      if (String(n.userid || n.userId) === req.user!.id && !(n.isread ?? n.isRead)) {
        await fd53PatchRow('user_notifications', String(n.id), { isread: true }, req.bearerToken).catch(() => {});
      }
    }
    return res.json({ ok: true });
  });

  app.post('/api/v1/notifications/device-token', requireAuth, async (req: AuthedRequest, res) => {
    const fd53 = await callFd53('/notifications/push-tokens', {
      method: 'POST',
      body: req.body,
      bearerToken: req.bearerToken,
    });
    return res.status(fd53.status).json(fd53.data);
  });

  // Support Tickets & Threaded Messages with Screenshot Attachments
  app.post('/api/v1/support/attachments', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const { mimeType, dataBase64, filename, ticketId } = req.body || {};
      if (!dataBase64) {
        return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Missing base64 media payload' } });
      }
      const saved = await saveSupportAttachment({
        userId: req.user!.id,
        ticketId: ticketId ? String(ticketId) : null,
        mimeType: String(mimeType || 'image/png'),
        dataBase64: String(dataBase64),
        filename: filename ? String(filename) : undefined,
      });
      return res.status(201).json({ ok: true, attachment: { ...saved, attachmentUrl: saved.url } });
    } catch (err) {
      return res.status(400).json({ ok: false, error: { code: 'attachment_failed', message: err instanceof Error ? err.message : 'Failed to save screenshot' } });
    }
  });

  app.get('/api/v1/support/attachments/:attachmentId', async (req, res) => {
    const asset = await loadSupportAttachment(String(req.params.attachmentId));
    if (!asset) {
      return res.status(404).send('Attachment not found');
    }
    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(asset.buffer);
  });

  app.get('/api/v1/support/tickets', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const [ticketsRes, msgsRes] = await Promise.all([
      fd53ListRows('support_tickets', undefined, 200),
      fd53ListRows('support_messages', undefined, 500),
    ]);
    const ticketsRaw = ticketsRes.ok ? ticketsRes.items : [];
    const msgsRaw = msgsRes.ok ? msgsRes.items : [];

    const isOwner = req.user!.role === 'owner';
    const myTickets = ticketsRaw.filter((t) => isOwner || String(t.userid || t.userId) === req.user!.id);

    const tickets = myTickets
      .sort((a, b) => String(b.updatedat || b.createdat || b.createdAt || '').localeCompare(String(a.updatedat || a.createdat || a.createdAt || '')))
      .map((t) => {
        const tid = String(t.id);
        const ticketMsgs = msgsRaw
          .filter((m) => String(m.ticketid || '') === tid)
          .sort((a, b) => String(a.createdat || '').localeCompare(String(b.createdat || '')));
        const unreadCount = ticketMsgs.filter((m) => {
          if (isOwner) return !Boolean(m.isreadbyowner);
          return !Boolean(m.isreadbyuser) && String(m.senderrole) === 'owner';
        }).length;
        const firstAttachment = ticketMsgs.find((m) => Boolean(m.attachmenturl))?.attachmenturl;

        return {
          id: tid,
          userId: String(t.userid || ''),
          subject: String(t.subject || ''),
          message: String(t.message || ''),
          status: String(t.status || 'open'),
          unreadCount,
          messagesCount: ticketMsgs.length,
          attachmentUrl: firstAttachment ? String(firstAttachment) : null,
          updatedAt: String(t.updatedat || t.createdat || t.createdAt || ''),
          createdAt: String(t.createdat || t.createdAt || ''),
        };
      });

    const totalUnreadCount = tickets.reduce((acc, t) => acc + t.unreadCount, 0);
    return res.json({ ok: true, tickets, unreadSupportCount: totalUnreadCount });
  });

  app.post('/api/v1/support/tickets', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const subject = String(req.body.subject || '').trim();
    const message = String(req.body.message || '').trim();
    const attachmentUrl = req.body.attachmentUrl ? String(req.body.attachmentUrl).trim() : null;
    const attachmentName = req.body.attachmentName ? String(req.body.attachmentName).trim() : null;

    if (subject.length < 3 || message.length < 5) {
      return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Subject and message are required' } });
    }

    const now = new Date().toISOString();
    const insertedTicket = await fd53InsertRow(
      'support_tickets',
      {
        userid: req.user!.id,
        subject,
        message,
        status: 'open',
        createdat: now,
        updatedat: now,
      }
    );
    if (!insertedTicket.ok) {
      return res.status(insertedTicket.status).json(insertedTicket.data);
    }
    const ticketRow = unwrapFd53Row((insertedTicket.data.data as Fd53RawRow) || {});
    const resolvedTicketId = String(ticketRow.id || '').trim();
    if (!resolvedTicketId) {
      return res.status(500).json({ ok: false, error: { code: 'ticket_id_missing', message: 'Support ticket was created without a valid row ID.' } });
    }

    await fd53InsertRow(
      'support_messages',
      {
        messageid: `msg_${crypto.randomUUID()}`,
        ticketid: resolvedTicketId,
        senderuserid: req.user!.id,
        senderrole: 'player',
        sendername: req.user!.username,
        body: message,
        attachmenturl: attachmentUrl || '',
        attachmentname: attachmentName || '',
        isreadbyuser: true,
        isreadbyowner: false,
        createdat: now,
      }
    ).catch(() => {});

    ownerDashboardCache = null;

    await writeAuditLog({
      eventType: 'admin_action',
      actorUserId: req.user!.id,
      details: { action: 'support_ticket_created', ticketId: resolvedTicketId, subject },
    });

    return res.status(201).json({
      ok: true,
      ticket: {
        id: resolvedTicketId,
        userId: req.user!.id,
        subject,
        message,
        status: 'open',
        unreadCount: 0,
        messagesCount: 1,
        attachmentUrl,
        updatedAt: now,
        createdAt: now,
      },
    });
  });

  app.get('/api/v1/support/tickets/:ticketId', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const ticketId = String(req.params.ticketId);
    const [ticketsRes, msgsRes] = await Promise.all([
      fd53ListRows('support_tickets', undefined, 200),
      fd53ListRows('support_messages', undefined, 500),
    ]);
    const tickets = ticketsRes.ok ? ticketsRes.items : [];
    const ticket = tickets.find((t) => String(t.id) === ticketId);
    if (!ticket) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Support ticket not found' } });
    }
    const isOwner = req.user!.role === 'owner';
    if (!isOwner && String(ticket.userid) !== req.user!.id) {
      return res.status(403).json({ ok: false, error: { code: 'forbidden', message: 'Not authorized for this support ticket' } });
    }

    const messages = (msgsRes.ok ? msgsRes.items : [])
      .filter((m) => String(m.ticketid || '') === ticketId)
      .sort((a, b) => String(a.createdat || '').localeCompare(String(b.createdat || '')))
      .map((m) => ({
        id: String(m.id),
        messageId: String(m.messageid || m.id),
        ticketId,
        senderUserId: String(m.senderuserid || ''),
        senderRole: String(m.senderrole || 'player'),
        senderName: String(m.sendername || 'User'),
        body: String(m.body || ''),
        attachmentUrl: m.attachmenturl ? String(m.attachmenturl) : null,
        attachmentName: m.attachmentname ? String(m.attachmentname) : null,
        isReadByUser: Boolean(m.isreadbyuser),
        isReadByOwner: Boolean(m.isreadbyowner),
        createdAt: String(m.createdat || ''),
      }));

    for (const m of (msgsRes.ok ? msgsRes.items : []).filter((item) => String(item.ticketid || '') === ticketId)) {
      if (isOwner && !Boolean(m.isreadbyowner)) {
        await fd53PatchRow('support_messages', String(m.id), { isreadbyowner: true }).catch(() => {});
      } else if (!isOwner && String(m.senderrole) === 'owner' && !Boolean(m.isreadbyuser)) {
        await fd53PatchRow('support_messages', String(m.id), { isreadbyuser: true }).catch(() => {});
      }
    }

    const firstAttachment = messages.find((m) => Boolean(m.attachmentUrl))?.attachmentUrl || null;
    const unreadCount = messages.filter((m) =>
      isOwner ? !m.isReadByOwner && m.senderRole !== 'owner' : !m.isReadByUser && m.senderRole === 'owner'
    ).length;

    return res.json({
      ok: true,
      ticket: {
        id: String(ticket.id),
        userId: String(ticket.userid || ''),
        subject: String(ticket.subject || ''),
        message: String(ticket.message || ''),
        status: String(ticket.status || 'open'),
        unreadCount,
        messagesCount: messages.length,
        attachmentUrl: firstAttachment,
        updatedAt: String(ticket.updatedat || ticket.createdat || ticket.createdAt || ''),
        createdAt: String(ticket.createdat || ticket.createdAt || ''),
      },
      messages,
    });
  });

  app.post('/api/v1/support/tickets/:ticketId/messages', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const ticketId = String(req.params.ticketId);
    const body = String(req.body.message || req.body.body || '').trim();
    const attachmentUrl = req.body.attachmentUrl ? String(req.body.attachmentUrl).trim() : null;
    const attachmentName = req.body.attachmentName ? String(req.body.attachmentName).trim() : null;

    if (!body && !attachmentUrl) {
      return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Message or attachment cannot be empty' } });
    }

    const ticketsRes = await fd53ListRows('support_tickets', undefined, 200);
    const ticket = (ticketsRes.ok ? ticketsRes.items : []).find((t) => String(t.id) === ticketId);
    if (!ticket) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Support ticket not found' } });
    }

    const isOwner = req.user!.role === 'owner';
    if (!isOwner && String(ticket.userid) !== req.user!.id) {
      return res.status(403).json({ ok: false, error: { code: 'forbidden', message: 'Not authorized for this ticket' } });
    }

    const now = new Date().toISOString();
    const senderRole = isOwner ? 'owner' : 'player';
    const messageText = body || (attachmentName ? `Attached screenshot: ${attachmentName}` : 'Screenshot attached');
    const inserted = await fd53InsertRow('support_messages', {
      messageid: `msg_${crypto.randomUUID()}`,
      ticketid: ticketId,
      senderuserid: req.user!.id,
      senderrole: senderRole,
      sendername: req.user!.username,
      body: messageText,
      attachmenturl: attachmentUrl || '',
      attachmentname: attachmentName || '',
      isreadbyuser: senderRole === 'player',
      isreadbyowner: senderRole === 'owner',
      createdat: now,
    });
    if (!inserted.ok) {
      return res.status(inserted.status).json(inserted.data);
    }

    const msgRow = unwrapFd53Row((inserted.data?.data as Fd53RawRow) || {});
    const nextStatus = isOwner ? 'pending' : 'open';
    await fd53PatchRow('support_tickets', ticketId, { status: nextStatus, updatedat: now }).catch(() => {});
    ownerDashboardCache = null;

    return res.status(201).json({
      ok: true,
      message: {
        id: String(msgRow.id || ''),
        messageId: String(msgRow.messageid || msgRow.id || ''),
        ticketId,
        senderUserId: req.user!.id,
        senderRole,
        senderName: req.user!.username,
        body: messageText,
        attachmentUrl,
        attachmentName,
        isReadByUser: senderRole === 'player',
        isReadByOwner: senderRole === 'owner',
        createdAt: now,
      },
    });
  });

  app.patch('/api/v1/support/tickets/:ticketId', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const ticketId = String(req.params.ticketId);
    const isOwner = req.user!.role === 'owner';
    const requestedStatus = String(req.body?.status || '').trim().toLowerCase();
    const allowedStatuses = isOwner ? ['open', 'pending', 'resolved', 'closed'] : ['open', 'closed'];
    if (!allowedStatuses.includes(requestedStatus)) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'validation_error',
          message: `Status must be one of: ${allowedStatuses.join(', ')}`,
        },
      });
    }

    const ticketsRes = await fd53ListRows('support_tickets', undefined, 200);
    const ticket = (ticketsRes.ok ? ticketsRes.items : []).find((t) => String(t.id) === ticketId);
    if (!ticket) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Support ticket not found' } });
    }
    if (!isOwner && String(ticket.userid) !== req.user!.id) {
      return res.status(403).json({ ok: false, error: { code: 'forbidden', message: 'Not authorized for this ticket' } });
    }

    const now = new Date().toISOString();
    const patch = await fd53PatchRow('support_tickets', ticketId, { status: requestedStatus, updatedat: now });
    if (!patch.ok) {
      return res.status(patch.status).json(patch.data);
    }
    invalidateFd53TableCache('support_tickets');
    ownerDashboardCache = null;

    await writeAuditLog({
      eventType: 'admin_action',
      actorUserId: req.user!.id,
      details: { action: 'support_ticket_status_updated', ticketId, status: requestedStatus },
    });

    return res.json({
      ok: true,
      ticket: {
        id: ticketId,
        userId: String(ticket.userid || ''),
        subject: String(ticket.subject || ''),
        message: String(ticket.message || ''),
        status: requestedStatus,
        updatedAt: now,
        createdAt: String(ticket.createdat || ''),
      },
    });
  });

  // Ads Media Upload & Serve Endpoints
  app.post('/api/v1/owner/ads/media', requireAuth, requireStaffPermission('manage_ads'), async (req: AuthedRequest, res) => {
    try {
      const { mimeType, dataBase64, filename } = req.body || {};
      if (!dataBase64) {
        return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Missing base64 media payload' } });
      }
      const saved = await saveAdMedia({
        userId: req.user!.id,
        mimeType: String(mimeType || 'image/png'),
        dataBase64: String(dataBase64),
        filename: filename ? String(filename) : undefined,
      });
      return res.status(201).json({ ok: true, media: saved });
    } catch (err) {
      return res.status(400).json({ ok: false, error: { code: 'ad_media_failed', message: err instanceof Error ? err.message : 'Failed to save ad creative' } });
    }
  });

  app.get('/api/v1/ads/media/:mediaId', async (req, res) => {
    const asset = await loadAdMedia(String(req.params.mediaId));
    if (!asset) {
      return res.status(404).send('Ad media not found');
    }
    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(asset.buffer);
  });

  function parseAnnouncementRow(a: Fd53Row, readAt?: string | null) {
    const targetMetaRaw = a.targetuseridsjson;
    const targetMetaObj =
      targetMetaRaw && typeof targetMetaRaw === 'object' && !Array.isArray(targetMetaRaw)
        ? (targetMetaRaw as Record<string, unknown>)
        : null;
    const pinned = Boolean(a.pinned ?? targetMetaObj?.pinned ?? false);
    const pinnedAt =
      (typeof a.pinnedat === 'string' && a.pinnedat) ||
      (typeof targetMetaObj?.pinnedAt === 'string' ? targetMetaObj.pinnedAt : null);
    const targetUserIds = Array.isArray(targetMetaRaw)
      ? (targetMetaRaw as string[]).map(String)
      : Array.isArray(targetMetaObj?.targetUserIds)
        ? (targetMetaObj!.targetUserIds as unknown[]).map(String)
        : [];
    const rawPriority = String(a.priority || 'normal').trim().toLowerCase();
    const priority: 'normal' | 'important' | 'urgent' =
      rawPriority === 'urgent'
        ? 'urgent'
        : rawPriority === 'important' || rawPriority === 'high'
          ? 'important'
          : 'normal';
    return {
      id: String(a.id),
      announcementId: String(a.announcementid || a.id),
      title: String(a.title || ''),
      body: String(a.body || ''),
      audience: String(a.audience || 'all'),
      priority,
      status: String(a.status || 'published').toLowerCase(),
      pinned,
      pinnedAt,
      sendPush: Boolean(a.sendpush ?? true),
      scheduledAt: a.scheduledat ? String(a.scheduledat) : null,
      publishedAt: String(a.publishedat || a.createdat || ''),
      createdBy: String(a.createdby || ''),
      createdAt: String(a.createdat || ''),
      updatedAt: String(a.updatedat || a.createdat || ''),
      targetUserIds,
      isRead: Boolean(readAt),
      readAt: readAt || null,
    };
  }

  async function broadcastAnnouncementRealtime(
    action: string,
    announcement: ReturnType<typeof parseAnnouncementRow>
  ) {
    broadcastAll('announcement:updated', { action, announcement });
    if (announcement.status === 'published' && announcement.priority === 'urgent') {
      broadcastAll('announcement:urgent', { action, announcement });
    }
    await callFd53('/realtime/publish', {
      method: 'POST',
      body: {
        channel: 'announcements',
        event:
          announcement.status === 'published' && announcement.priority === 'urgent'
            ? 'announcement:urgent'
            : 'announcement:updated',
        payload: { action, announcement },
      },
    }).catch(() => {});
  }

  // Announcements CRUD & Public Real-Time Feed
  app.get('/api/v1/announcements', async (req, res) => {
    await ensureNyvoraTablesOnFd53();
    const { user } = await resolveOptionalUser(req);
    const [annRes, readsRes] = await Promise.all([
      fd53ListRows('announcements', undefined, 150),
      user ? fd53ListRows('announcement_reads', undefined, 2000).catch(() => null) : Promise.resolve(null),
    ]);
    if (!annRes.ok) return res.json({ ok: true, announcements: [], unreadCount: 0 });

    const readMap = new Map<string, string>();
    if (user && readsRes?.ok) {
      for (const r of readsRes.items) {
        if (String(r.userid) === user.id) {
          readMap.set(String(r.announcementid || ''), String(r.readat || ''));
        }
      }
    }

    const nowMs = Date.now();
    const priorityWeight: Record<string, number> = { urgent: 3, important: 2, normal: 1 };
    const announcements = annRes.items
      .filter((a) => {
        const st = String(a.status || '').toLowerCase();
        if (st !== 'published') return false;
        if (a.scheduledat) {
          const sMs = Date.parse(String(a.scheduledat));
          if (Number.isFinite(sMs) && sMs > nowMs) return false;
        }
        const aud = String(a.audience || 'all').toLowerCase();
        if (aud === 'verified_players' && (!user || String(user.role) === 'guest')) return false;
        if (aud === 'staff' && (!user || user.role === 'player')) return false;
        return true;
      })
      .map((a) => {
        const annId = String(a.announcementid || a.id);
        const readAt = readMap.get(annId) || readMap.get(String(a.id)) || null;
        return parseAnnouncementRow(a, readAt);
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        const pDiff = (priorityWeight[b.priority] || 1) - (priorityWeight[a.priority] || 1);
        if (pDiff !== 0) return pDiff;
        return String(b.publishedAt || b.createdAt).localeCompare(String(a.publishedAt || a.createdAt));
      });

    const unreadCount = user ? announcements.filter((a) => !a.isRead).length : 0;
    return res.json({ ok: true, announcements, unreadCount });
  });

  app.post('/api/v1/announcements/:id/read', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const id = String(req.params.id);
    const [annRes, readsRes] = await Promise.all([
      fd53ListRows('announcements', undefined, 200),
      fd53ListRows('announcement_reads', undefined, 2000),
    ]);
    const existing = annRes.items.find((a) => String(a.id) === id || String(a.announcementid) === id);
    const annId = existing ? String(existing.announcementid || existing.id) : id;
    const alreadyRead = readsRes.items.find(
      (r) => String(r.userid) === req.user!.id && (String(r.announcementid) === annId || String(r.announcementid) === id)
    );
    const now = new Date().toISOString();
    if (!alreadyRead) {
      await fd53InsertRow('announcement_reads', {
        announcementid: annId,
        userid: req.user!.id,
        readat: now,
      });
    }
    invalidateFd53TableCache('announcement_reads');
    return res.json({ ok: true, announcementId: annId, readAt: alreadyRead?.readat || now });
  });

  app.post('/api/v1/announcements/read-all', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const [annRes, readsRes] = await Promise.all([
      fd53ListRows('announcements', undefined, 200),
      fd53ListRows('announcement_reads', undefined, 2000),
    ]);
    const readSet = new Set(
      readsRes.items
        .filter((r) => String(r.userid) === req.user!.id)
        .map((r) => String(r.announcementid || ''))
    );
    const now = new Date().toISOString();
    const published = annRes.items.filter((a) => String(a.status || '').toLowerCase() === 'published');
    for (const a of published) {
      const annId = String(a.announcementid || a.id);
      if (!readSet.has(annId) && !readSet.has(String(a.id))) {
        await fd53InsertRow('announcement_reads', {
          announcementid: annId,
          userid: req.user!.id,
          readat: now,
        }).catch(() => {});
      }
    }
    invalidateFd53TableCache('announcement_reads');
    return res.json({ ok: true, markedCount: published.length });
  });

  app.get('/api/v1/owner/announcements', requireAuth, requireStaffPermission('manage_announcements'), async (_req, res) => {
    await ensureNyvoraTablesOnFd53();
    const annRes = await fd53ListRows('announcements', undefined, 200);
    const announcements = (annRes.ok ? annRes.items : [])
      .map((a) => parseAnnouncementRow(a))
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt));
      });
    return res.json({ ok: true, announcements });
  });

  app.post('/api/v1/owner/announcements', requireAuth, requireStaffPermission('manage_announcements'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const title = String(req.body.title || '').trim();
    const body = String(req.body.body || '').trim();
    const audience = String(req.body.audience || 'all').trim().toLowerCase();
    const rawPriority = String(req.body.priority || 'normal').trim().toLowerCase();
    const priority = rawPriority === 'urgent' ? 'urgent' : rawPriority === 'important' || rawPriority === 'high' ? 'important' : 'normal';
    const status = String(req.body.status || 'published').trim().toLowerCase();
    const scheduledAt = req.body.scheduledAt ? String(req.body.scheduledAt) : null;
    const sendPush = Boolean(req.body.sendPush ?? true);
    const pinned = Boolean(req.body.pinned ?? false);

    if (!title || !body) {
      return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Title and body are required' } });
    }

    const now = new Date().toISOString();
    const announcementId = `ann_${crypto.randomUUID()}`;
    const effectiveStatus = scheduledAt && Date.parse(scheduledAt) > Date.now() ? 'scheduled' : status;
    const publishedAt = effectiveStatus === 'published' ? now : null;
    const targetMeta = {
      targetUserIds: Array.isArray(req.body.targetUserIds) ? req.body.targetUserIds.map(String) : [],
      pinned,
      pinnedAt: pinned ? now : null,
    };

    const inserted = await fd53InsertRow('announcements', {
      announcementid: announcementId,
      title,
      body,
      audience,
      priority,
      status: effectiveStatus,
      sendpush: sendPush,
      pushdispatched: false,
      targetuseridsjson: targetMeta,
      scheduledat: scheduledAt,
      publishedat: publishedAt,
      createdby: req.user!.id,
      createdat: now,
      updatedat: now,
    });
    if (!inserted.ok) return res.status(inserted.status).json(inserted.data);

    const row = unwrapFd53Row((inserted.data?.data as Fd53RawRow) || {});
    const parsedAnnouncement = parseAnnouncementRow({
      ...row,
      announcementid: announcementId,
      title,
      body,
      audience,
      priority,
      status: effectiveStatus,
      sendpush: sendPush,
      targetuseridsjson: targetMeta,
      scheduledat: scheduledAt,
      publishedat: publishedAt,
      createdby: req.user!.id,
      createdat: now,
      updatedat: now,
    });

    await writeAuditLog({
      eventType: 'admin_action',
      actorUserId: req.user!.id,
      details: { action: 'create_announcement', announcementId, title, audience, priority, pinned, status: effectiveStatus },
    });
    invalidateFd53TableCache('announcements');
    ownerDashboardCache = null;

    if (effectiveStatus === 'published') {
      await broadcastAnnouncementRealtime('created', parsedAnnouncement);
    }

    return res.status(201).json({
      ok: true,
      announcement: parsedAnnouncement,
    });
  });

  app.patch('/api/v1/owner/announcements/:id', requireAuth, requireStaffPermission('manage_announcements'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const id = String(req.params.id);
    const annRes = await fd53ListRows('announcements', undefined, 200);
    const existing = (annRes.ok ? annRes.items : []).find((a) => String(a.id) === id || String(a.announcementid) === id);
    if (!existing?.id) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Announcement not found' } });
    }

    const now = new Date().toISOString();
    const prevParsed = parseAnnouncementRow(existing);
    const patch: Record<string, unknown> = { updatedat: now };
    if (req.body.title !== undefined) patch.title = String(req.body.title).trim();
    if (req.body.body !== undefined) patch.body = String(req.body.body).trim();
    if (req.body.audience !== undefined) patch.audience = String(req.body.audience).trim().toLowerCase();
    if (req.body.priority !== undefined) {
      const rp = String(req.body.priority).trim().toLowerCase();
      patch.priority = rp === 'urgent' ? 'urgent' : rp === 'important' || rp === 'high' ? 'important' : 'normal';
    }
    if (req.body.sendPush !== undefined) patch.sendpush = Boolean(req.body.sendPush);
    if (req.body.status !== undefined) {
      patch.status = String(req.body.status).trim().toLowerCase();
      if (patch.status === 'published' && !existing.publishedat) {
        patch.publishedat = now;
      }
    }
    if (req.body.scheduledAt !== undefined) {
      patch.scheduledat = req.body.scheduledAt;
      if (req.body.scheduledAt && Date.parse(String(req.body.scheduledAt)) > Date.now()) {
        patch.status = 'scheduled';
      }
    }
    if (req.body.pinned !== undefined) {
      const nextPinned = Boolean(req.body.pinned);
      patch.targetuseridsjson = {
        targetUserIds: prevParsed.targetUserIds,
        pinned: nextPinned,
        pinnedAt: nextPinned ? (prevParsed.pinnedAt || now) : null,
      };
    }

    await fd53PatchRow('announcements', String(existing.id), patch);
    invalidateFd53TableCache('announcements');
    ownerDashboardCache = null;

    const updatedAnnouncement = parseAnnouncementRow({ ...existing, ...patch });
    await broadcastAnnouncementRealtime('updated', updatedAnnouncement);

    return res.json({ ok: true, announcementId: existing.id, announcement: updatedAnnouncement, updates: patch });
  });

  app.post('/api/v1/owner/announcements/:id/publish', requireAuth, requireStaffPermission('manage_announcements'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const id = String(req.params.id);
    const annRes = await fd53ListRows('announcements', undefined, 200);
    const existing = (annRes.ok ? annRes.items : []).find((a) => String(a.id) === id || String(a.announcementid) === id);
    if (!existing?.id) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Announcement not found' } });
    }
    const now = new Date().toISOString();
    await fd53PatchRow('announcements', String(existing.id), {
      status: 'published',
      publishedat: now,
      scheduledat: null,
      updatedat: now,
    });
    invalidateFd53TableCache('announcements');
    ownerDashboardCache = null;

    const publishedAnnouncement = parseAnnouncementRow({
      ...existing,
      status: 'published',
      publishedat: now,
      scheduledat: null,
      updatedat: now,
    });
    await broadcastAnnouncementRealtime('published', publishedAnnouncement);

    return res.json({ ok: true, announcementId: existing.id, status: 'published', announcement: publishedAnnouncement });
  });

  app.post('/api/v1/owner/announcements/:id/pin', requireAuth, requireStaffPermission('manage_announcements'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const id = String(req.params.id);
    const annRes = await fd53ListRows('announcements', undefined, 200);
    const existing = (annRes.ok ? annRes.items : []).find((a) => String(a.id) === id || String(a.announcementid) === id);
    if (!existing?.id) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Announcement not found' } });
    }
    const prevParsed = parseAnnouncementRow(existing);
    const nextPinned = req.body?.pinned !== undefined ? Boolean(req.body.pinned) : !prevParsed.pinned;
    const now = new Date().toISOString();
    const targetuseridsjson = {
      targetUserIds: prevParsed.targetUserIds,
      pinned: nextPinned,
      pinnedAt: nextPinned ? now : null,
    };
    await fd53PatchRow('announcements', String(existing.id), {
      targetuseridsjson,
      updatedat: now,
    });
    invalidateFd53TableCache('announcements');
    ownerDashboardCache = null;

    const updatedAnnouncement = parseAnnouncementRow({ ...existing, targetuseridsjson, updatedat: now });
    await broadcastAnnouncementRealtime(nextPinned ? 'pinned' : 'unpinned', updatedAnnouncement);

    return res.json({ ok: true, announcementId: existing.id, pinned: nextPinned, announcement: updatedAnnouncement });
  });

  app.post('/api/v1/owner/announcements/:id/archive', requireAuth, requireStaffPermission('manage_announcements'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const id = String(req.params.id);
    const annRes = await fd53ListRows('announcements', undefined, 200);
    const existing = (annRes.ok ? annRes.items : []).find((a) => String(a.id) === id || String(a.announcementid) === id);
    if (!existing?.id) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Announcement not found' } });
    }
    const current = String(existing.status || '').toLowerCase();
    const nextStatus = current === 'archived' ? 'published' : 'archived';
    const now = new Date().toISOString();
    await fd53PatchRow('announcements', String(existing.id), { status: nextStatus, updatedat: now });
    invalidateFd53TableCache('announcements');
    ownerDashboardCache = null;

    const updatedAnnouncement = parseAnnouncementRow({ ...existing, status: nextStatus, updatedat: now });
    await broadcastAnnouncementRealtime(nextStatus === 'archived' ? 'archived' : 'published', updatedAnnouncement);

    return res.json({ ok: true, announcementId: existing.id, status: nextStatus, announcement: updatedAnnouncement });
  });

  app.delete('/api/v1/owner/announcements/:id', requireAuth, requireStaffPermission('manage_announcements'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const id = String(req.params.id);
    const annRes = await fd53ListRows('announcements', undefined, 200);
    const existing = (annRes.ok ? annRes.items : []).find((a) => String(a.id) === id || String(a.announcementid) === id);
    if (!existing?.id) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Announcement not found' } });
    }
    const delRes = await fd53DeleteRow('announcements', String(existing.id));
    if (!delRes.ok) {
      await fd53PatchRow('announcements', String(existing.id), {
        status: 'archived',
        updatedat: new Date().toISOString(),
      });
    }
    invalidateFd53TableCache('announcements');
    ownerDashboardCache = null;
    await writeAuditLog({
      eventType: 'admin_action',
      actorUserId: req.user!.id,
      details: { action: 'delete_announcement', announcementId: existing.announcementid || existing.id },
    }).catch(() => {});
    broadcastAll('announcement:updated', { action: 'deleted', announcementId: String(existing.announcementid || existing.id) });
    return res.json({ ok: true, deletedId: existing.id });
  });

  // --- WINNER PAYOUT CHOICES & FULFILLMENT ---
  app.get('/api/v1/winners/payouts', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const userId = req.user!.id;
    const resList = await fd53ListRows('winner_payout_choices', undefined, 200);
    const items = (resList.ok ? resList.items : [])
      .filter((i) => String(i.userid) === userId)
      .map((i) => ({
        id: String(i.id),
        choiceId: String(i.choiceid || i.id),
        userId: String(i.userid || ''),
        drawId: i.drawid ? String(i.drawid) : undefined,
        cardId: i.cardid ? String(i.cardid) : undefined,
        prizeTitle: String(i.prizetitle || 'Prize Win'),
        prizeType: String(i.prizetype || 'cash'),
        prizeValueNgn: Number(i.prizevaluengn || 0),
        choice: i.choice ? String(i.choice) : null,
        status: String(i.status || 'pending_confirmation'),
        appointmentDate: i.appointmentdate ? String(i.appointmentdate) : null,
        deliveryNotes: i.deliverynotes ? String(i.deliverynotes) : null,
        adminNotes: i.adminnotes ? String(i.adminnotes) : null,
        winnerContactJson: i.winnercontactjson ? String(i.winnercontactjson) : null,
        createdAt: String(i.createdat || ''),
        updatedAt: i.updatedat ? String(i.updatedat) : undefined,
      }));
    return res.json({ ok: true, payouts: items });
  });

  app.post('/api/v1/winners/payouts/:choiceId/choice', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const choiceId = String(req.params.choiceId);
    const { choice, contactDetails, deliveryNotes } = req.body as {
      choice: 'money' | 'item';
      contactDetails?: string;
      deliveryNotes?: string;
    };
    if (choice !== 'money' && choice !== 'item') {
      return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Choice must be either money or item.' } });
    }

    const resList = await fd53ListRows('winner_payout_choices', undefined, 500);
    const existing = (resList.ok ? resList.items : []).find(
      (i) => (String(i.id) === choiceId || String(i.choiceid) === choiceId) && String(i.userid) === req.user!.id
    );
    if (!existing?.id) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Winner prize record not found.' } });
    }

    const now = new Date().toISOString();
    const prizeValueNgn = Number(existing.prizevaluengn || 0);
    const prizeTitle = String(existing.prizetitle || 'Prize');

    if (choice === 'money') {
      const idempKey = `win_payout_${existing.id}_${Date.now()}`;
      await getPaymentService().insertLedgerEntry({
        txid: `payout_${crypto.randomUUID()}`,
        userid: req.user!.id,
        entrytype: 'payout',
        canonicalcurrency: 'NGN',
        canonicalamount: prizeValueNgn,
        displaycurrency: 'NGN',
        displayamount: prizeValueNgn,
        fxrate: 1,
        idempotencykey: idempKey,
        metadata: {
          choiceId: existing.choiceid || existing.id,
          prizeTitle,
          payoutMode: 'money_chosen',
        },
        createdat: now,
      }).catch((err) => console.warn('[Money Payout Ledger Warning]', err));

      await fd53PatchRow('winner_payout_choices', String(existing.id), {
        choice: 'money',
        status: 'money_credited',
        winnercontactjson: contactDetails ? JSON.stringify({ contactDetails }) : existing.winnercontactjson,
        updatedat: now,
      });

      await fd53InsertRow('user_notifications', {
        notificationid: `notif_${crypto.randomUUID()}`,
        userid: req.user!.id,
        title: 'Money Payout Credited! ₦',
        body: `Your prize "${prizeTitle}" (₦${prizeValueNgn.toLocaleString()}) has been credited directly to your NGN wallet balance.`,
        type: 'money_payout_completed',
        isread: false,
        createdat: now,
      }).catch(() => {});

      await writeAuditLog({
        eventType: 'payout',
        actorUserId: req.user!.id,
        details: { action: 'winner_chose_money', prizeTitle, prizeValueNgn },
      }).catch(() => {});

      return res.json({ ok: true, status: 'money_credited', message: 'Money credited to your wallet successfully.' });
    } else {
      await fd53PatchRow('winner_payout_choices', String(existing.id), {
        choice: 'item',
        status: 'appointment_needed',
        winnercontactjson: JSON.stringify({ contactDetails: contactDetails || '', deliveryNotes: deliveryNotes || '' }),
        deliverynotes: deliveryNotes || '',
        updatedat: now,
      });

      await fd53InsertRow('user_notifications', {
        notificationid: `notif_${crypto.randomUUID()}`,
        userid: 'owner_platform_treasury',
        title: 'Item Payout Appointment Needed',
        body: `Winner ${req.user!.username} (${req.user!.email}) chose physical item "${prizeTitle}". Contact: ${contactDetails || 'None provided'}. Notes: ${deliveryNotes || 'None'}.`,
        type: 'item_appointment_needed',
        isread: false,
        createdat: now,
      }).catch(() => {});

      await writeAuditLog({
        eventType: 'winner_choice',
        actorUserId: req.user!.id,
        details: { action: 'winner_chose_item', prizeTitle, prizeValueNgn, contactDetails, deliveryNotes },
      }).catch(() => {});

      return res.json({ ok: true, status: 'appointment_needed', message: 'Item fulfillment request submitted. Our team will contact you for your collection appointment.' });
    }
  });

  app.get('/api/v1/owner/winner-payouts', requireAuth, requireStaffPermission('manage_cards'), async (_req, res) => {
    await ensureNyvoraTablesOnFd53();
    const resList = await fd53ListRows('winner_payout_choices', undefined, 500);
    const items = (resList.ok ? resList.items : []).map((i) => ({
      id: String(i.id),
      choiceId: String(i.choiceid || i.id),
      userId: String(i.userid || ''),
      prizeTitle: String(i.prizetitle || ''),
      prizeType: String(i.prizetype || ''),
      prizeValueNgn: Number(i.prizevaluengn || 0),
      choice: i.choice ? String(i.choice) : null,
      status: String(i.status || ''),
      appointmentDate: i.appointmentdate ? String(i.appointmentdate) : null,
      deliveryNotes: i.deliverynotes ? String(i.deliverynotes) : null,
      adminNotes: i.adminnotes ? String(i.adminnotes) : null,
      winnerContactJson: i.winnercontactjson ? String(i.winnercontactjson) : null,
      createdAt: String(i.createdat || ''),
      updatedAt: i.updatedat ? String(i.updatedat) : undefined,
    }));
    return res.json({ ok: true, winnerPayouts: items });
  });

  app.patch('/api/v1/owner/winner-payouts/:choiceId', requireAuth, requireStaffPermission('manage_cards'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const choiceId = String(req.params.choiceId);
    const { status, appointmentDate, adminNotes, deliveryNotes } = req.body as {
      status?: string;
      appointmentDate?: string;
      adminNotes?: string;
      deliveryNotes?: string;
    };

    const resList = await fd53ListRows('winner_payout_choices', undefined, 500);
    const existing = (resList.ok ? resList.items : []).find((i) => String(i.id) === choiceId || String(i.choiceid) === choiceId);
    if (!existing?.id) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Winner payout record not found.' } });
    }

    const patch: Record<string, unknown> = { updatedat: new Date().toISOString() };
    if (status) patch.status = status;
    if (appointmentDate !== undefined) patch.appointmentdate = appointmentDate;
    if (adminNotes !== undefined) patch.adminnotes = adminNotes;
    if (deliveryNotes !== undefined) patch.deliverynotes = deliveryNotes;

    await fd53PatchRow('winner_payout_choices', String(existing.id), patch);

    const winnerUserId = String(existing.userid || '');
    if (winnerUserId) {
      await fd53InsertRow('user_notifications', {
        notificationid: `notif_${crypto.randomUUID()}`,
        userid: winnerUserId,
        title: `Prize Fulfillment Update: ${status || 'Updated'}`,
        body: `Your prize "${existing.prizetitle || 'Item'}" status has been updated to "${status || 'updated'}". ${adminNotes ? `Admin notes: ${adminNotes}` : ''}`,
        type: 'item_status_updated',
        isread: false,
        createdat: new Date().toISOString(),
      }).catch(() => {});
    }

    await writeAuditLog({
      eventType: 'admin_action',
      actorUserId: req.user!.id,
      details: { action: 'update_winner_fulfillment', choiceId, status, appointmentDate },
    }).catch(() => {});

    return res.json({ ok: true, message: 'Winner fulfillment updated successfully.' });
  });

  // --- HELP CENTRE AI CHAT ---
  app.get('/api/v1/help-centre/chat', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const userId = req.user!.id;
    const chatRes = await fd53ListRows('help_centre_chats', undefined, 200);
    const existingChat = (chatRes.ok ? chatRes.items : []).find((c) => String(c.userid) === userId);
    let messages: Array<{ role: 'user' | 'assistant'; content: string; timestamp: string }> = [];
    if (existingChat?.messagesjson) {
      try {
        messages = JSON.parse(String(existingChat.messagesjson));
      } catch {
        messages = [];
      }
    }
    return res.json({ ok: true, messages });
  });

  app.post('/api/v1/help-centre/chat', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const userId = req.user!.id;
    const { message } = req.body as { message?: string };
    const query = String(message || '').trim();
    if (!query) {
      return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Message cannot be empty.' } });
    }

    const chatRes = await fd53ListRows('help_centre_chats', undefined, 200);
    const existingChat = (chatRes.ok ? chatRes.items : []).find((c) => String(c.userid) === userId);
    let messages: Array<{ role: 'user' | 'assistant'; content: string; timestamp: string }> = [];
    if (existingChat?.messagesjson) {
      try {
        messages = JSON.parse(String(existingChat.messagesjson));
      } catch {
        messages = [];
      }
    }

    const now = new Date().toISOString();
    messages.push({ role: 'user', content: query, timestamp: now });

    let aiReply = 'I am here to assist you with your account, wallet deposits, withdrawals, and prize fulfillment!';
    let aiStatus = 'success';
    try {
      aiReply = await askNyvoraAiHelpCentre({
        userQuery: query,
        chatHistory: messages.map((m) => ({ role: m.role, content: m.content })),
      });
    } catch (err) {
      aiStatus = 'error';
      aiReply = 'Nyvora AI is temporarily reconnecting. Please try your question again in a moment.';
    }

    messages.push({ role: 'assistant', content: aiReply, timestamp: new Date().toISOString() });

    if (existingChat?.id) {
      await fd53PatchRow('help_centre_chats', String(existingChat.id), {
        messagesjson: JSON.stringify(messages),
        updatedat: now,
      });
    } else {
      await fd53InsertRow('help_centre_chats', {
        chatid: `chat_${crypto.randomUUID()}`,
        userid: userId,
        messagesjson: JSON.stringify(messages),
        createdat: now,
        updatedat: now,
      });
    }

    await fd53InsertRow('ai_activity_logs', {
      logid: `log_${crypto.randomUUID()}`,
      action: 'help_centre_chat',
      prompt: query,
      response: aiReply,
      userid: userId,
      status: aiStatus,
      createdat: now,
    }).catch(() => {});

    await writeAuditLog({
      eventType: 'ai_chat',
      actorUserId: userId,
      details: { queryLength: query.length, status: aiStatus },
    }).catch(() => {});

    return res.json({ ok: true, reply: aiReply, messages });
  });

  // --- DAILY NYVORA POSTS ---
  app.get('/api/v1/daily-posts', async (_req, res) => {
    await ensureNyvoraTablesOnFd53();
    const postsRes = await fd53ListRows('daily_posts', undefined, 100);
    const items = (postsRes.ok ? postsRes.items : [])
      .filter((p) => String(p.status || '').toLowerCase() === 'published')
      .sort((a, b) => String(b.createdat || '').localeCompare(String(a.createdat || '')))
      .map((p) => ({
        id: String(p.id),
        postId: String(p.postid || p.id),
        title: String(p.title || ''),
        content: String(p.content || ''),
        postType: String(p.posttype || 'daily_update'),
        status: String(p.status || 'published'),
        authorUserId: p.authoruserid ? String(p.authoruserid) : undefined,
        scheduledDate: p.scheduleddate ? String(p.scheduleddate) : null,
        createdAt: String(p.createdat || ''),
        updatedAt: p.updatedat ? String(p.updatedat) : undefined,
      }));
    return res.json({ ok: true, dailyPosts: items });
  });

  app.get('/api/v1/owner/daily-posts', requireAuth, requireStaffPermission('manage_announcements'), async (_req, res) => {
    await ensureNyvoraTablesOnFd53();
    const postsRes = await fd53ListRows('daily_posts', undefined, 200);
    const items = (postsRes.ok ? postsRes.items : [])
      .sort((a, b) => String(b.createdat || '').localeCompare(String(a.createdat || '')))
      .map((p) => ({
        id: String(p.id),
        postId: String(p.postid || p.id),
        title: String(p.title || ''),
        content: String(p.content || ''),
        postType: String(p.posttype || 'daily_update'),
        status: String(p.status || 'published'),
        authorUserId: p.authoruserid ? String(p.authoruserid) : undefined,
        scheduledDate: p.scheduleddate ? String(p.scheduleddate) : null,
        createdAt: String(p.createdat || ''),
        updatedAt: p.updatedat ? String(p.updatedat) : undefined,
      }));
    return res.json({ ok: true, dailyPosts: items });
  });

  app.post('/api/v1/owner/daily-posts', requireAuth, requireStaffPermission('manage_announcements'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const { title, content, postType, autoAi, scheduledDate } = req.body as {
      title?: string;
      content?: string;
      postType?: string;
      autoAi?: boolean;
      scheduledDate?: string;
    };

    let resolvedTitle = String(title || '').trim();
    let resolvedContent = String(content || '').trim();
    let resolvedType = String(postType || 'daily_update').trim();

    if (autoAi || !resolvedTitle || !resolvedContent) {
      const aiGenerated = await generateDailyPostAiContent({ postType: resolvedType });
      resolvedTitle = resolvedTitle || aiGenerated.title;
      resolvedContent = resolvedContent || aiGenerated.content;
      resolvedType = aiGenerated.postType;
    }

    const now = new Date().toISOString();
    const postRes = await fd53InsertRow('daily_posts', {
      postid: `post_${crypto.randomUUID()}`,
      title: resolvedTitle,
      content: resolvedContent,
      posttype: resolvedType,
      status: 'published',
      authoruserid: req.user!.id,
      scheduleddate: scheduledDate || null,
      createdat: now,
      updatedat: now,
    });

    if (!postRes.ok) {
      return res.status(500).json({ ok: false, error: { code: 'insert_failed', message: 'Failed to create daily post.' } });
    }

    const newPost = unwrapFd53Row((postRes.data?.data as Fd53RawRow) || {});
    const formattedPost = {
      id: String(newPost.id),
      postId: String(newPost.postid || newPost.id),
      title: resolvedTitle,
      content: resolvedContent,
      postType: resolvedType,
      status: 'published',
      createdAt: now,
    };

    broadcastAll('daily_post:published', { post: formattedPost });
    await writeAuditLog({
      eventType: 'daily_post',
      actorUserId: req.user!.id,
      details: { title: resolvedTitle, postType: resolvedType },
    }).catch(() => {});

    return res.json({ ok: true, dailyPost: formattedPost });
  });

  app.patch('/api/v1/owner/daily-posts/:postId', requireAuth, requireStaffPermission('manage_announcements'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const postId = String(req.params.postId);
    const { title, content, postType, status, scheduledDate } = req.body as Record<string, unknown>;

    const postsRes = await fd53ListRows('daily_posts', undefined, 200);
    const existing = (postsRes.ok ? postsRes.items : []).find((p) => String(p.id) === postId || String(p.postid) === postId);
    if (!existing?.id) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Daily post not found.' } });
    }

    const patch: Record<string, unknown> = { updatedat: new Date().toISOString() };
    if (title !== undefined) patch.title = String(title).trim();
    if (content !== undefined) patch.content = String(content).trim();
    if (postType !== undefined) patch.posttype = String(postType).trim();
    if (status !== undefined) patch.status = String(status).trim();
    if (scheduledDate !== undefined) patch.scheduleddate = scheduledDate;

    await fd53PatchRow('daily_posts', String(existing.id), patch);
    return res.json({ ok: true, message: 'Daily post updated successfully.' });
  });

  app.delete('/api/v1/owner/daily-posts/:postId', requireAuth, requireStaffPermission('manage_announcements'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const postId = String(req.params.postId);
    const postsRes = await fd53ListRows('daily_posts', undefined, 200);
    const existing = (postsRes.ok ? postsRes.items : []).find((p) => String(p.id) === postId || String(p.postid) === postId);
    if (!existing?.id) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Daily post not found.' } });
    }
    const del = await fd53DeleteRow('daily_posts', String(existing.id)).catch(() => ({ ok: false }));
    if (!del.ok) {
      await fd53PatchRow('daily_posts', String(existing.id), { status: 'archived', updatedat: new Date().toISOString() });
    }
    return res.json({ ok: true, deletedId: existing.id });
  });

  // --- AI ACTIVITY LOGS ---
  app.get('/api/v1/owner/ai-logs', requireAuth, requireStaffPermission('view_audit'), async (_req, res) => {
    await ensureNyvoraTablesOnFd53();
    const logsRes = await fd53ListRows('ai_activity_logs', undefined, 200);
    const items = (logsRes.ok ? logsRes.items : [])
      .sort((a, b) => String(b.createdat || '').localeCompare(String(a.createdat || '')))
      .map((l) => ({
        id: String(l.id),
        logId: String(l.logid || l.id),
        action: String(l.action || ''),
        prompt: l.prompt ? String(l.prompt) : undefined,
        response: l.response ? String(l.response) : undefined,
        userId: l.userid ? String(l.userid) : undefined,
        status: String(l.status || 'success'),
        createdAt: String(l.createdat || ''),
      }));
    return res.json({ ok: true, aiLogs: items });
  });

  // Direct Messages from Owner Control Center
  app.get('/api/v1/messages', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const msgRes = await fd53ListRows('owner_messages', undefined, 500);
    if (!msgRes.ok) return res.json({ ok: true, messages: [] });
    const emailLower = req.user!.email.trim().toLowerCase();
    const messages = msgRes.items
      .filter(
        (m) =>
          String(m.userid) === req.user!.id ||
          (emailLower && String(m.recipientemail || '').trim().toLowerCase() === emailLower)
      )
      .sort((a, b) => String(b.createdat || '').localeCompare(String(a.createdat || '')))
      .map((m) => ({
        id: String(m.id),
        messageId: String(m.messageid || m.id),
        subject: String(m.subject || 'Owner Message'),
        body: String(m.body || ''),
        category: String(m.category || 'owner_notice'),
        isRead: Boolean(m.isread),
        createdAt: String(m.createdat || ''),
      }));
    return res.json({ ok: true, messages });
  });

  app.post('/api/v1/messages/:messageId/read', requireAuth, async (req: AuthedRequest, res) => {
    const id = String(req.params.messageId);
    const msgRes = await fd53ListRows('owner_messages', undefined, 500);
    const match = msgRes.ok
      ? msgRes.items.find(
          (m) => (String(m.id) === id || String(m.messageid) === id) && String(m.userid) === req.user!.id
        )
      : undefined;
    if (!match) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Message not found' } });
    }
    await fd53PatchRow('owner_messages', String(match.id), { isread: true }).catch(() => {});
    return res.json({ ok: true });
  });

  // Owner & Delegated Staff Control Center Endpoints
  app.get('/api/v1/admin/overview', requireAuth, requireStaffPermission('view_overview'), async (req: AuthedRequest, res) => {
    const [cfg, fx, loc, drawsRes, ledgerRes, usersRes, awardsRes, auditLogs, fxHistory] = await Promise.all([
      getOrInitPlatformConfig(),
      getFxRates(),
      resolveVisitorLocaleAndCurrency(req, req.user!.id),
      fd53ListRows('draws', req.bearerToken, 200),
      getPaymentService().listLedgerEntries().then((items) => ({ ok: true, items })),
      fd53ListRows('users', req.bearerToken, 500),
      fd53ListRows('prize_awards', undefined, 200),
      listAuditLogs({ limit: 50 }),
      getFxHistory(15),
    ]);
    const totalVolumeNgn = ledgerRes.items
      .filter((t) => String(t.entrytype) === 'purchase' && String(t.canonicalcurrency) === 'NGN')
      .reduce((acc, t) => acc + Number(t.canonicalamount || 0), 0);
    const volDisplay = convertFromNgn(totalVolumeNgn, loc.currencyCode, fx);

    return res.json({
      ok: true,
      totalUsers: usersRes.items.length,
      totalRounds: drawsRes.items.length,
      totalVolume: volDisplay.displayAmount,
      totalVolumeNgn: Number(totalVolumeNgn.toFixed(2)),
      totalVolumeFormatted: volDisplay.formatted,
      canonicalBaseCurrency: cfg.baseCurrency,
      commissionBps: cfg.commissionBps,
      commissionPercent: Number((cfg.commissionBps / 100).toFixed(2)),
      reservationTimeoutSec: cfg.reservationTimeoutSec,
      maxReservationsPerUser: cfg.maxReservationsPerUser,
      defaultKycThresholdNgn: cfg.defaultKycThresholdNgn,
      megaFirstPrizeNgn: cfg.megaFirstPrizeNgn,
      megaSecondPrizeNgn: cfg.megaSecondPrizeNgn,
      lexusMarketValueNgn: cfg.lexusMarketValueNgn,
      countryRules: cfg.countryRules,
      awardsCount: awardsRes.items.length,
      auditLogsCount: auditLogs.length,
      fxHistoryCount: fxHistory.length,
    });
  });

  app.get('/api/v1/admin/config', requireAuth, requireOwner, async (_req, res) => {
    const cfg = await getOrInitPlatformConfig();
    return res.json({ ok: true, config: cfg });
  });

  app.patch('/api/v1/admin/config', requireAuth, requireOwner, async (req: AuthedRequest, res) => {
    const rl = checkRateLimit({
      key: `admin:${req.user!.id}`,
      limit: 60,
      windowMs: 60_000,
      actorUserId: req.user!.id,
    });
    if (!rl.allowed) {
      return res.status(429).json({
        ok: false,
        error: { code: 'rate_limit_exceeded', message: `Admin rate limit hit. Retry in ${rl.retryAfterSec}s.` },
      });
    }

    const {
      commissionBps,
      commissionPercent,
      reservationTimeoutSec,
      maxReservationsPerUser,
      defaultKycThresholdNgn,
      megaFirstPrizeNgn,
      megaSecondPrizeNgn,
      lexusMarketValueNgn,
      lexusCondition,
      lexusMileage,
      lexusInspection,
      lexusVin,
      countryRules,
    } = req.body as {
      commissionBps?: number;
      commissionPercent?: number;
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
    };

    const resolvedBps =
      typeof commissionBps === 'number'
        ? commissionBps
        : typeof commissionPercent === 'number'
          ? Math.round(commissionPercent * 100)
          : undefined;

    const updated = await updatePlatformConfig({
      commissionBps: resolvedBps,
      reservationTimeoutSec,
      maxReservationsPerUser,
      defaultKycThresholdNgn,
      megaFirstPrizeNgn,
      megaSecondPrizeNgn,
      lexusMarketValueNgn,
      lexusCondition,
      lexusMileage,
      lexusInspection,
      lexusVin,
      countryRules,
    });

    await writeAuditLog({
      eventType: 'admin_action',
      actorUserId: req.user!.id,
      details: {
        action: 'update_platform_config',
        commissionBps: resolvedBps,
        reservationTimeoutSec,
        maxReservationsPerUser,
        defaultKycThresholdNgn,
        megaFirstPrizeNgn,
        megaSecondPrizeNgn,
        countryCodesUpdated: countryRules ? Object.keys(countryRules) : [],
      },
    });
    broadcastAll('config:updated', { updatedAt: updated.updatedAt });
    return res.json({ ok: true, config: updated });
  });

  app.get('/api/v1/admin/audit-logs', requireAuth, requireStaffPermission('view_audit'), async (req, res) => {
    const logs = await listAuditLogs({
      limit: req.query.limit ? Number(req.query.limit) : 80,
      eventType: typeof req.query.eventType === 'string' && req.query.eventType ? req.query.eventType : undefined,
      actorUserId: typeof req.query.userId === 'string' && req.query.userId ? req.query.userId : undefined,
      cardId: typeof req.query.cardId === 'string' && req.query.cardId ? req.query.cardId : undefined,
    });
    return res.json({ ok: true, logs });
  });

  app.get('/api/v1/admin/fx-history', requireAuth, requireStaffPermission('view_audit'), async (req, res) => {
    const history = await getFxHistory(req.query.limit ? Number(req.query.limit) : 30);
    return res.json({ ok: true, history });
  });

  app.get('/api/v1/admin/awards', requireAuth, requireStaffPermission('view_audit', 'manage_draws'), async (_req, res) => {
    const awardsRes = await fd53ListRows('prize_awards', undefined, 200);
    return res.json({ ok: true, awards: awardsRes.items });
  });

  app.patch('/api/v1/admin/awards/:awardId', requireAuth, requireStaffPermission('manage_draws'), async (req: AuthedRequest, res) => {
    const awardId = String(req.params.awardId);
    const { claimStatus, vehicleVin } = req.body as { claimStatus?: string; vehicleVin?: string };
    const patch: Record<string, unknown> = { updatedat: new Date().toISOString() };
    if (claimStatus) patch.claimstatus = claimStatus;
    if (vehicleVin) patch.vehiclevin = vehicleVin;
    const result = await fd53PatchRow('prize_awards', awardId, patch);
    if (!result.ok) return res.status(result.status).json(result.data);
    await writeAuditLog({
      eventType: 'admin_action',
      actorUserId: req.user!.id,
      details: { action: 'update_award', awardId, claimStatus, vehicleVin },
    });
    return res.json({ ok: true, awardId, ...patch });
  });

  app.post('/api/v1/admin/migration/backup', requireAuth, requireOwner, async (_req, res) => {
    const backup = await backupFd53State();
    return res.json({ ok: true, backup });
  });

  app.post('/api/v1/admin/migration/rollback', requireAuth, requireOwner, async (_req, res) => {
    const rolledBack = await rollbackOptionAMigration();
    return res.json({ ok: true, rolledBack });
  });

  // Owner/Staff Prize Image Upload & AI/Fallback Generation (Strictly server-side; zero keys exposed)
  app.post('/api/v1/owner/prize-images/upload', requireAuth, requireStaffPermission('manage_cards'), async (req: AuthedRequest, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const result = await uploadManualPrizeImage({
        dataUrl: typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : undefined,
        remoteUrl: typeof req.body?.remoteUrl === 'string' ? req.body.remoteUrl : undefined,
        cardId: typeof req.body?.cardId === 'string' ? req.body.cardId : null,
        prizeType: normalizePrizeType(req.body?.prizeType || 'car'),
        actorUserId: req.user!.id,
      });
      if (!result.ok) {
        return res.status(result.status || 400).json({ ok: false, error: { code: result.code, message: result.message } });
      }
      await writeAuditLog({
        eventType: 'admin_action',
        actorUserId: req.user!.id,
        cardId: typeof req.body?.cardId === 'string' ? req.body.cardId : undefined,
        details: { action: 'upload_prize_image', imageId: result.imageId, mimeType: result.mimeType },
      }).catch(() => {});
      return res.status(201).json(result);
    } catch (err) {
      console.error('[POST /api/v1/owner/prize-images/upload]', err);
      return res.status(500).json({
        ok: false,
        error: {
          code: 'prize_image_upload_failed',
          message: err instanceof Error ? err.message : 'Unexpected failure uploading prize image',
        },
      });
    }
  });

  app.post('/api/v1/owner/prize-images/generate', requireAuth, requireStaffPermission('manage_cards'), async (req: AuthedRequest, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const prizeType = normalizePrizeType(req.body?.prizeType || 'car');
      const extracted = extractRawPrizeSpec(req.body as FutureGameConfigInput);
      const result = await generatePrizeImageFromDetails({
        prizeType,
        prizeSpec: extracted,
        title: typeof req.body?.title === 'string' ? req.body.title : undefined,
        cardId: typeof req.body?.cardId === 'string' ? req.body.cardId : null,
        actorUserId: req.user!.id,
      });
      if (!result.ok) {
        return res.status(result.status || 500).json({
          ok: false,
          error: { code: result.code, message: result.message },
        });
      }
      await writeAuditLog({
        eventType: 'admin_action',
        actorUserId: req.user!.id,
        cardId: typeof req.body?.cardId === 'string' ? req.body.cardId : undefined,
        details: {
          action: 'generate_prize_image',
          imageId: result.imageId,
          source: result.source,
          fallbackPlaceholder: result.fallbackPlaceholder,
        },
      }).catch(() => {});
      return res.status(201).json(result);
    } catch (err) {
      console.error('[POST /api/v1/owner/prize-images/generate]', err);
      return res.status(500).json({
        ok: false,
        error: {
          code: 'prize_image_generate_failed',
          message: err instanceof Error ? err.message : 'Unexpected failure generating prize image',
        },
      });
    }
  });

  app.get('/api/v1/owner/cards', requireAuth, requireStaffPermission('manage_cards', 'view_overview'), async (req: AuthedRequest, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const [cfg, fx, loc, cardsRes, purchasesRes, drawsRes, watchersRes, eventsRes, countersRes, megaRes, reservationsRes, configsRes, prizeLibRes, prizeImgRes] =
        await Promise.all([
          getOrInitPlatformConfig(),
          getFxRates(),
          resolveVisitorLocaleAndCurrency(req, req.user!.id),
          fd53ListRows('game_cards', undefined, 200),
          fd53ListRows('purchases', undefined, 20000),
          fd53ListRows('draws', undefined, 300),
          fd53ListRows('card_watchers', undefined, 500),
          fd53ListRows('draw_events', undefined, 500),
          fd53ListRows('mega_card_counters', undefined, 100),
          fd53ListRows('mega_reservations', undefined, 20000),
          fd53ListRows('slot_reservations', undefined, 5000),
          fd53ListRows('game_configs', undefined, 500),
          fd53ListRows('prize_library', undefined, 500),
          fd53ListRows('prize_images', undefined, 20000),
        ]);
      if (!cardsRes.ok) {
        const formatted = formatFd53Failure(cardsRes, 'listing owner cards');
        return res.status(formatted.status).json(formatted.payload);
      }
      const configMap = buildGameConfigMap(configsRes.items);
      const activeReservations = reservationsRes.ok
        ? parseActiveReservationsFromRows(reservationsRes.items)
        : [];
      const cards = await Promise.all(
        cardsRes.items.map((c, idx) =>
          buildCardPayload(
            c,
            idx,
            purchasesRes.items,
            drawsRes.items,
            watchersRes.items,
            eventsRes.items,
            countersRes.items,
            megaRes.items,
            cfg,
            fx,
            loc.currencyCode,
            req.user!.id,
            activeReservations,
            configMap,
            loc.countryCode,
            canViewCardFinancialShares(req.user),
            { prizeLibrary: prizeLibRes.items, prizeImages: prizeImgRes.items }
          )
        )
      );
      return res.json({ ok: true, cards });
    } catch (err) {
      console.error('[GET /api/v1/owner/cards]', err);
      return res.status(500).json({
        ok: false,
        error: {
          code: 'owner_cards_failed',
          message: err instanceof Error ? err.message : 'Unable to load owner cards',
        },
      });
    }
  });

  const handleOwnerCreateCard = async (req: AuthedRequest, res: Response) => {
    try {
      const loc = await resolveVisitorLocaleAndCurrency(req, req.user!.id);
      const result = await createCardOnFd53(
        req.body as FutureGameConfigInput,
        req.user!.id,
        loc.currencyCode,
        req.bearerToken,
        canViewCardFinancialShares(req.user)
      );
      if (!result.ok) return res.status(result.status).json(result.data);
      await writeAuditLog({
        eventType: 'admin_action',
        actorUserId: req.user!.id,
        cardId: result.card.id,
        details: {
          action: 'create_card',
          title: result.card.title,
          entryPriceNgn: result.card.entryPriceNgn,
          totalSlots: result.card.totalSlots,
          winnersCount: result.card.winnersCount,
          gameType: result.card.gameType,
          prizeType: result.card.prizeType,
          visibility: result.card.visibility,
        },
      }).catch(() => {});
      return res.status(201).json({ ok: true, card: result.card });
    } catch (err) {
      console.error('[POST /api/v1/owner/cards]', err);
      return res.status(500).json({
        ok: false,
        error: {
          code: 'owner_card_create_failed',
          message: err instanceof Error ? err.message : 'Failed to create game card',
        },
      });
    }
  };
  app.post('/api/v1/admin/cards', requireAuth, requireStaffPermission('manage_cards'), handleOwnerCreateCard);
  app.post('/api/v1/owner/cards', requireAuth, requireStaffPermission('manage_cards'), handleOwnerCreateCard);

  const handleOwnerUpdateCard = async (req: AuthedRequest, res: Response) => {
    try {
      const cardId = String(req.params.cardId);
      const [cfg, fx, loc, cardsRes, drawsRes, eventsRes, purchasesRes, watchersRes, configsRes] = await Promise.all([
        getOrInitPlatformConfig(),
        getFxRates(),
        resolveVisitorLocaleAndCurrency(req, req.user!.id),
        fd53ListRows('game_cards', req.bearerToken, 200),
        fd53ListRows('draws', req.bearerToken, 200),
        fd53ListRows('draw_events', req.bearerToken, 400),
        fd53ListRows('purchases', req.bearerToken, 20000),
        fd53ListRows('card_watchers', req.bearerToken, 500),
        fd53ListRows('game_configs', undefined, 500),
      ]);
      if (!cardsRes.ok) {
        const formatted = formatFd53Failure(cardsRes, 'loading game card for update');
        return res.status(formatted.status).json(formatted.payload);
      }
      const cardIndex = cardsRes.items.findIndex((c) => c.id === cardId);
      if (cardIndex === -1) {
        return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Card not found' } });
      }
      const configMap = buildGameConfigMap(configsRes.items);
      const cardRow = cardsRes.items[cardIndex];
      const cardAllDrawIds = new Set(
        drawsRes.items.filter((d) => String(d.cardid || d.cardId) === cardId).map((d) => String(d.id))
      );
      const existingMeta = resolveCardCreatedMeta(eventsRes.items, cardId, cardAllDrawIds, configMap);
      const body = req.body as FutureGameConfigInput;

      const rowPatch: Record<string, unknown> = {};
      const metaPatch: Record<string, unknown> = { ...existingMeta, cardId };

      if (typeof body.title === 'string' && body.title.trim()) {
        rowPatch.title = body.title.trim();
        metaPatch.title = body.title.trim();
      }
      if (typeof body.emoji === 'string' && body.emoji.trim()) {
        metaPatch.emoji = body.emoji.trim();
      }
      if (typeof body.cardNumber === 'number' && Number.isFinite(body.cardNumber) && body.cardNumber >= 1) {
        metaPatch.cardNumber = Math.trunc(body.cardNumber);
      }
      if (typeof body.status === 'string' && ['active', 'open', 'paused', 'archived', 'settled'].includes(body.status)) {
        rowPatch.status = body.status === 'open' ? 'active' : body.status;
      }
      const incomingEntry = body.entryPriceNgn ?? body.entryPrice;
      if (typeof incomingEntry === 'number' && Number.isFinite(incomingEntry) && incomingEntry >= 50) {
        rowPatch.price = incomingEntry;
        metaPatch.entryPriceNgn = incomingEntry;
      }
      if (typeof body.totalSlots === 'number' && Number.isFinite(body.totalSlots)) {
        if (!Number.isInteger(body.totalSlots) || body.totalSlots < 10 || body.totalSlots > 600000) {
          return res.status(400).json({
            ok: false,
            error: { code: 'validation_error', message: 'totalSlots must be an integer between 10 and 600,000.' },
          });
        }
        rowPatch.totalnumbers = Math.trunc(body.totalSlots);
        metaPatch.totalSlots = Math.trunc(body.totalSlots);
      }
      if (typeof body.winnersCount === 'number' && Number.isFinite(body.winnersCount) && body.winnersCount >= 1 && body.winnersCount <= 10) {
        metaPatch.winnersCount = Math.trunc(body.winnersCount);
      }
      if (typeof body.gameType === 'string' && body.gameType.trim()) {
        metaPatch.gameType = body.gameType.trim();
      }
      if (body.showcaseStyle !== undefined) {
        metaPatch.showcaseStyle = normalizeShowcaseStyle(body.showcaseStyle);
      }
      if (body.reservationTimeoutSec !== undefined) {
        const t = Number(body.reservationTimeoutSec);
        if (!Number.isFinite(t) || t < 60 || t > 3600) {
          return res.status(400).json({
            ok: false,
            error: { code: 'validation_error', message: 'reservationTimeoutSec must be between 60 and 3600 seconds.' },
          });
        }
        metaPatch.reservationTimeoutSec = Math.round(t);
      }
      if (typeof body.autoRenew === 'boolean') {
        metaPatch.autoRenew = body.autoRenew;
      }
      if (body.visibility !== undefined) {
        metaPatch.visibility = normalizeCardVisibility(body.visibility);
      }
      if (body.allowedCountries !== undefined) {
        metaPatch.allowedCountries = normalizeAllowedCountries(body.allowedCountries);
      }
      if (body.inviteCode !== undefined) {
        metaPatch.inviteCode = body.inviteCode ? String(body.inviteCode).trim() : null;
      }
      if (body.drawRules !== undefined || body.drawRuleMode !== undefined || body.drawRulesText !== undefined) {
        metaPatch.drawRules = buildDefaultDrawRules({
          ...existingMeta,
          drawRules: body.drawRules,
          drawRuleMode: body.drawRuleMode,
          drawRulesText: body.drawRulesText,
        });
      }

      const hasPrizeChanges =
        body.prizeType !== undefined ||
        body.prizeSpec !== undefined ||
        body.prizeImages !== undefined ||
        body.carBrand !== undefined ||
        body.carModel !== undefined ||
        body.carYear !== undefined ||
        body.carTrim !== undefined ||
        body.carCondition !== undefined ||
        body.carColor !== undefined ||
        body.carMileage !== undefined ||
        body.carInspectionStatus !== undefined ||
        body.carVin !== undefined ||
        body.carEstimatedValueNgn !== undefined ||
        body.carDescription !== undefined ||
        body.prizeTitle !== undefined ||
        body.prizeBrand !== undefined ||
        body.prizeModel !== undefined ||
        body.prizeCondition !== undefined ||
        body.prizeSpecs !== undefined ||
        body.prizeColor !== undefined ||
        body.prizeEstimatedValueNgn !== undefined ||
        body.prizeDescription !== undefined ||
        body.prizeImageId !== undefined ||
        body.prizeImageUrl !== undefined ||
        body.prizeImageSource !== undefined ||
        body.prizeLibraryId !== undefined;

      if (body.prizeLibraryId !== undefined) {
        metaPatch.prizeLibraryId = body.prizeLibraryId ? String(body.prizeLibraryId).trim() : null;
      }

      if (hasPrizeChanges) {
        const existingSpec = (existingMeta.prizeSpec && typeof existingMeta.prizeSpec === 'object'
          ? existingMeta.prizeSpec
          : {}) as Partial<PrizeSpec>;
        const mergedRawSpec = extractRawPrizeSpec(body, {
          ...existingSpec,
          prizeType: normalizePrizeType(body.prizeType ?? existingMeta.prizeType ?? existingSpec.prizeType ?? 'cash'),
        });
        if (Array.isArray(mergedRawSpec.images)) {
          metaPatch.prizeImages = mergedRawSpec.images;
        }
        const specErrors = validatePrizeSpec(mergedRawSpec);
        if (specErrors.length > 0) {
          return res.status(400).json({
            ok: false,
            error: { code: 'validation_error', message: specErrors[0], errors: specErrors },
          });
        }
        const nextPrizeType = normalizePrizeType(mergedRawSpec.prizeType);
        metaPatch.prizeType = nextPrizeType;
        metaPatch.prizeSpec = mergedRawSpec;
        if (nextPrizeType !== 'cash' && typeof mergedRawSpec.estimatedValueNgn === 'number' && mergedRawSpec.estimatedValueNgn > 0) {
          metaPatch.prizePoolNgn = mergedRawSpec.estimatedValueNgn;
          rowPatch.prizeamount = mergedRawSpec.estimatedValueNgn;
        }
      }

      if (Array.isArray(body.prizeAmountsNgn) && body.prizeAmountsNgn.length > 0) {
        const cleaned = body.prizeAmountsNgn.map(Number).filter((v) => Number.isFinite(v) && v >= 0);
        if (cleaned.length > 0) {
          metaPatch.prizeAmountsNgn = cleaned;
          const sum = Number(cleaned.reduce((a, b) => a + b, 0).toFixed(2));
          if (sum > 0) {
            metaPatch.prizePoolNgn = sum;
            metaPatch.winnerPayoutNgn = sum;
            rowPatch.prizeamount = sum;
          }
        }
      } else if (typeof body.winnerPayoutNgn === 'number' && Number.isFinite(body.winnerPayoutNgn) && body.winnerPayoutNgn >= 0) {
        metaPatch.prizePoolNgn = body.winnerPayoutNgn;
        metaPatch.winnerPayoutNgn = body.winnerPayoutNgn;
        rowPatch.prizeamount = body.winnerPayoutNgn;
      } else if (typeof body.prizePoolNgn === 'number' && Number.isFinite(body.prizePoolNgn) && body.prizePoolNgn > 0) {
        metaPatch.prizePoolNgn = body.prizePoolNgn;
        metaPatch.winnerPayoutNgn = body.prizePoolNgn;
        rowPatch.prizeamount = body.prizePoolNgn;
      }

      if (body.payoutMode !== undefined) {
        metaPatch.payoutMode = normalizePayoutMode(body.payoutMode);
      } else if (typeof body.winnerPayoutNgn === 'number' || typeof body.prizePoolNgn === 'number') {
        metaPatch.payoutMode = 'fixed_payout';
      } else if (typeof body.commissionBps === 'number' || typeof body.commissionPercent === 'number') {
        metaPatch.payoutMode = 'commission_percent';
      }

      const nextEntryNgn = Number(metaPatch.entryPriceNgn ?? cardRow.price ?? 100);
      const nextSlots = Number(metaPatch.totalSlots ?? cardRow.totalnumbers ?? 100);
      const nextMode = normalizePayoutMode(metaPatch.payoutMode || 'commission_percent');
      const nextCommBps =
        typeof body.commissionBps === 'number' && Number.isFinite(body.commissionBps)
          ? Math.max(0, Math.min(9500, Math.round(body.commissionBps)))
          : typeof body.commissionPercent === 'number' && Number.isFinite(body.commissionPercent)
            ? Math.max(0, Math.min(9500, Math.round(body.commissionPercent * 100)))
            : Number(metaPatch.commissionBps ?? cfg.commissionBps);
      const nextFin = calculateCardFinancials({
        numberCount: nextSlots,
        pricePerNumberNgn: nextEntryNgn,
        winnerPayoutNgn:
          nextMode === 'fixed_payout'
            ? Number(metaPatch.winnerPayoutNgn ?? metaPatch.prizePoolNgn ?? cardRow.prizeamount ?? 0)
            : undefined,
        payoutMode: nextMode,
        commissionBps: nextCommBps,
        prizeAmountsNgn: Array.isArray(metaPatch.prizeAmountsNgn) ? (metaPatch.prizeAmountsNgn as number[]) : undefined,
      });
      metaPatch.payoutMode = nextFin.payoutMode;
      metaPatch.commissionBps = nextFin.effectiveCommissionBps;
      metaPatch.commissionPercent = nextFin.platformSharePercent;
      metaPatch.totalCollectedNgn = nextFin.totalCollectedNgn;
      metaPatch.platformShareNgn = nextFin.platformShareNgn;
      if (nextMode === 'commission_percent' || (!rowPatch.prizeamount && nextFin.winnerPayoutNgn > 0)) {
        metaPatch.prizePoolNgn = nextFin.winnerPayoutNgn;
        metaPatch.winnerPayoutNgn = nextFin.winnerPayoutNgn;
        rowPatch.prizeamount = nextFin.winnerPayoutNgn;
      }

      if (Object.keys(rowPatch).length > 0) {
        const cardPatchRes = await fd53PatchRow('game_cards', cardId, rowPatch, req.bearerToken);
        if (!cardPatchRes.ok) {
          const formatted = formatFd53Failure(cardPatchRes, 'updating game_cards record');
          return res.status(formatted.status).json(formatted.payload);
        }
      }
      const cfgSave = await upsertCardConfigOnFd53(cardId, metaPatch);
      if (!cfgSave.ok) {
        return res.status(cfgSave.status).json(cfgSave.payload);
      }

      const updatedPrizeImages = Array.isArray(metaPatch.prizeImages)
        ? (metaPatch.prizeImages as Array<{ imageId?: string | null; imageUrl?: string | null }>)
        : [];
      const updatedPrimaryUrl = (metaPatch.prizeSpec as Partial<PrizeSpec> | undefined)?.imageUrl;
      const updatedPrimaryId = (metaPatch.prizeSpec as Partial<PrizeSpec> | undefined)?.imageId;
      const refsToLink =
        updatedPrizeImages.length > 0
          ? updatedPrizeImages
          : updatedPrimaryUrl || updatedPrimaryId
            ? [{ imageId: updatedPrimaryId, imageUrl: updatedPrimaryUrl }]
            : [];
      if (refsToLink.length > 0) {
        await linkPrizeImagesToCard(cardId, refsToLink, req.bearerToken).catch(() => {});
      }

      const openDrawId = await ensureOpenDrawOnFd53(cardId, drawsRes.items, req.bearerToken);
      const now = new Date().toISOString();
      const newEventRow = {
        drawid: openDrawId || cardId,
        eventtype: 'card_config_updated',
        eventdata: metaPatch,
        createdat: now,
      };
      await fd53InsertRow('draw_events', newEventRow, req.bearerToken).catch(() => {});

      invalidateFd53TableCache('game_cards');
      invalidateFd53TableCache('game_configs');
      invalidateFd53TableCache('draw_events');
      invalidateFd53TableCache('prize_images');
      const [prizeLibRes, prizeImgRes] = await Promise.all([
        fd53ListRows('prize_library', undefined, 500).catch(() => null),
        fd53ListRows('prize_images', undefined, 20000).catch(() => null),
      ]);

      await writeAuditLog({
        eventType: 'admin_action',
        actorUserId: req.user!.id,
        cardId,
        details: { action: 'update_card', cardId, title: metaPatch.title, status: rowPatch.status, prizeType: metaPatch.prizeType },
      }).catch(() => {});

      configMap.set(cardId, metaPatch);
      const refreshedCardRow = { ...cardRow, ...rowPatch };
      const card = await buildCardPayload(
        refreshedCardRow,
        cardIndex,
        purchasesRes.items,
        drawsRes.items,
        watchersRes.items,
        [...eventsRes.items, { id: 'upd', _id: 'upd', ...newEventRow }],
        [],
        [],
        cfg,
        fx,
        loc.currencyCode,
        req.user!.id,
        [],
        configMap,
        loc.countryCode,
        canViewCardFinancialShares(req.user),
        {
          prizeLibrary: prizeLibRes?.ok ? prizeLibRes.items : undefined,
          prizeImages: prizeImgRes?.ok ? prizeImgRes.items : undefined,
        }
      );
      broadcastAll('card:updated', { cardId, card: stripCardShareFields(card) });
      return res.json({ ok: true, card });
    } catch (err) {
      console.error('[PATCH /api/v1/owner/cards/:cardId]', err);
      return res.status(500).json({
        ok: false,
        error: {
          code: 'owner_card_update_failed',
          message: err instanceof Error ? err.message : 'Failed to update game card',
        },
      });
    }
  };
  app.patch('/api/v1/admin/cards/:cardId', requireAuth, requireStaffPermission('manage_cards', 'manage_pricing'), handleOwnerUpdateCard);
  app.patch('/api/v1/owner/cards/:cardId', requireAuth, requireStaffPermission('manage_cards', 'manage_pricing'), handleOwnerUpdateCard);

  app.post('/api/v1/owner/cards/:cardId/duplicate', requireAuth, requireStaffPermission('manage_cards'), async (req: AuthedRequest, res) => {
    try {
      const sourceCardId = String(req.params.cardId);
      const [loc, cardsRes, drawsRes, eventsRes, configsRes] = await Promise.all([
        resolveVisitorLocaleAndCurrency(req, req.user!.id),
        fd53ListRows('game_cards', req.bearerToken, 200),
        fd53ListRows('draws', req.bearerToken, 200),
        fd53ListRows('draw_events', req.bearerToken, 400),
        fd53ListRows('game_configs', undefined, 500),
      ]);
      const sourceRow = cardsRes.items.find((c) => c.id === sourceCardId);
      if (!sourceRow) {
        return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Source game not found' } });
      }
      const configMap = buildGameConfigMap(configsRes.items);
      const cardAllDrawIds = new Set(
        drawsRes.items.filter((d) => String(d.cardid || d.cardId) === sourceCardId).map((d) => String(d.id))
      );
      const meta = resolveCardCreatedMeta(eventsRes.items, sourceCardId, cardAllDrawIds, configMap);
      const baseTitle = String(meta.title || sourceRow.title || 'Game');
      const copyTitle = typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title.trim() : `${baseTitle} (Copy)`;
      const dupResult = await createCardOnFd53(
        {
          title: copyTitle,
          emoji: meta.emoji ? String(meta.emoji) : undefined,
          gameType: meta.gameType ? String(meta.gameType) : 'standard_100',
          showcaseStyle: normalizeShowcaseStyle(meta.showcaseStyle),
          entryPriceNgn: Number(meta.entryPriceNgn ?? sourceRow.price ?? 100),
          prizePoolNgn: Number(meta.prizePoolNgn ?? sourceRow.prizeamount ?? 0),
          winnerPayoutNgn: Number(meta.winnerPayoutNgn ?? meta.prizePoolNgn ?? sourceRow.prizeamount ?? 0),
          payoutMode: normalizePayoutMode(meta.payoutMode || 'commission_percent'),
          commissionBps: meta.commissionBps != null ? Number(meta.commissionBps) : undefined,
          totalSlots: Number(meta.totalSlots ?? sourceRow.totalnumbers ?? 100),
          winnersCount: Number(meta.winnersCount ?? 1),
          prizeAmountsNgn: Array.isArray(meta.prizeAmountsNgn) ? (meta.prizeAmountsNgn as number[]) : undefined,
          prizeType: normalizePrizeType(meta.prizeType || 'cash'),
          prizeSpec: (meta.prizeSpec as Partial<PrizeSpec> | undefined) || undefined,
          prizeImages: Array.isArray(meta.prizeImages) ? normalizePrizeImages({ rawImages: meta.prizeImages }).images : undefined,
          prizeLibraryId: meta.prizeLibraryId ? String(meta.prizeLibraryId) : null,
          drawRules: (meta.drawRules as Partial<DrawRulesSpec> | undefined) || undefined,
          reservationTimeoutSec: Number(meta.reservationTimeoutSec || 300),
          autoRenew: meta.autoRenew !== undefined ? Boolean(meta.autoRenew) : true,
          visibility: normalizeCardVisibility(meta.visibility),
          allowedCountries: normalizeAllowedCountries(meta.allowedCountries),
          inviteCode: meta.inviteCode ? String(meta.inviteCode) : null,
        },
        req.user!.id,
        loc.currencyCode,
        req.bearerToken,
        canViewCardFinancialShares(req.user)
      );
      if (!dupResult.ok) return res.status(dupResult.status).json(dupResult.data);
      await writeAuditLog({
        eventType: 'admin_action',
        actorUserId: req.user!.id,
        cardId: dupResult.card.id,
        details: { action: 'duplicate_card', sourceCardId, newCardId: dupResult.card.id },
      }).catch(() => {});
      return res.status(201).json({ ok: true, card: dupResult.card });
    } catch (err) {
      console.error('[POST /api/v1/owner/cards/:cardId/duplicate]', err);
      return res.status(500).json({
        ok: false,
        error: {
          code: 'owner_card_duplicate_failed',
          message: err instanceof Error ? err.message : 'Failed to duplicate card',
        },
      });
    }
  });

  app.post('/api/v1/owner/cards/:cardId/archive', requireAuth, requireStaffPermission('manage_cards'), async (req: AuthedRequest, res) => {
    const cardId = String(req.params.cardId);
    const cardsRes = await fd53ListRows('game_cards', req.bearerToken, 200);
    const exists = cardsRes.items.some((c) => c.id === cardId);
    if (!exists) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Game not found' } });
    }
    await fd53PatchRow('game_cards', cardId, { status: 'archived' }, req.bearerToken);
    await writeAuditLog({
      eventType: 'admin_action',
      actorUserId: req.user!.id,
      cardId,
      details: { action: 'archive_card', cardId },
    });
    broadcastAll('card:updated', { cardId, status: 'archived' });
    return res.json({ ok: true, cardId, status: 'archived' });
  });

  const handleOwnerDrawCard = async (req: AuthedRequest, res: Response) => {
    try {
      const cardId = String(req.params.cardId);
      const loc = await resolveVisitorLocaleAndCurrency(req, req.user!.id);
      const ctx = await resolveCardRuntimeContext(cardId, req.bearerToken);
      if (!ctx) {
        return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Card not found' } });
      }
      if (ctx.purchasedSlotsSet.size === 0) {
        return res.status(400).json({
          ok: false,
          error: { code: 'no_purchases', message: 'Cannot draw a round with zero purchased slots' },
        });
      }
      if (openingRuntime.get(cardId)?.inProgress) {
        return res.json({
          ok: true,
          started: true,
          alreadyInProgress: true,
          openingState: getOpeningStatePublic(cardId),
        });
      }

      const scheduleRes = await scheduleOrStartRoundOpening({
        cardId,
        immediate: true,
        triggerUserId: req.user!.id,
        bearerToken: req.bearerToken || '',
        displayCurrency: loc.currencyCode,
      });
      const card = await rebuildSingleCardPayload(cardId, loc.currencyCode, req.user?.id || null).catch(() => null);
      if (card) broadcastAll('card:updated', { cardId, card });

      return res.json({
        ok: true,
        started: true,
        openingState: scheduleRes.openingState,
        card,
      });
    } catch (err) {
      return res.status(400).json({
        ok: false,
        error: { code: 'draw_failed', message: err instanceof Error ? err.message : 'Manual draw failed' },
      });
    }
  };
  app.post('/api/v1/admin/cards/:cardId/draw', requireAuth, requireStaffPermission('manage_draws'), handleOwnerDrawCard);
  app.post('/api/v1/owner/cards/:cardId/draw', requireAuth, requireStaffPermission('manage_draws'), handleOwnerDrawCard);

  let ownerDashboardCache: {
    key: string;
    expiresAtMs: number;
    payload: Record<string, unknown>;
  } | null = null;
  const inFlightOwnerDashboards = new Map<string, Promise<Record<string, unknown>>>();

  app.use(['/api/v1/owner', '/api/v1/admin'], (req, _res, next) => {
    if (req.method !== 'GET') {
      ownerDashboardCache = null;
    }
    next();
  });

  // Full Owner / Staff Control Center Endpoints (/api/v1/owner/*)
  app.get('/api/v1/owner/dashboard', requireAuth, requireStaffPermission(), async (req: AuthedRequest, res) => {
    const startedAtMs = Date.now();
    try {
      const forceRefresh = req.query.refresh === '1';
      await Promise.race([
        ensureNyvoraTablesOnFd53(),
        new Promise<void>((resolve) => setTimeout(resolve, 3000)),
      ]).catch(() => {});

      const locPromise = resolveVisitorLocaleAndCurrency(req, req.user!.id).catch(() => ({
        detectedCountry: 'NG',
        countryCode: 'NG',
        currencyCode: 'NGN',
        preference: null,
      }));
      const fxPromise = getFxRates().catch((): FxRateBundle => ({
        baseCurrency: 'NGN',
        rates: { NGN: 1, USD: 0.00063, GHS: 0.0095, AOA: 0.58, ZAR: 0.0115, KES: 0.081, GBP: 0.00049, EUR: 0.00058 },
        provider: 'emergency_fallback',
        fetchedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        stale: true,
      }));
      const loc = await locPromise;
      const viewerIsOwner = req.user!.role === 'owner';
      const viewerPerms = new Set<StaffPermission>(req.user!.permissions || []);
      const canSee = (perm: StaffPermission) => viewerIsOwner || viewerPerms.has(perm);
      const canManageStaff = canSee('manage_staff');
      const cacheKey = `${req.user!.id}:${req.user!.role}:${loc.currencyCode}:${loc.countryCode}`;

      if (!forceRefresh && ownerDashboardCache && ownerDashboardCache.key === cacheKey && ownerDashboardCache.expiresAtMs > Date.now()) {
        console.log(`[OwnerDashboard] cache-hit in ${Date.now() - startedAtMs}ms`);
        return res.json(ownerDashboardCache.payload);
      }

      const existingInFlight = inFlightOwnerDashboards.get(cacheKey);
      if (existingInFlight) {
        const sharedPayload = await existingInFlight;
        console.log(`[OwnerDashboard] coalesced in ${Date.now() - startedAtMs}ms`);
        return res.json(sharedPayload);
      }

      const emptyRes = { ok: false, status: 500, items: [] as Fd53Row[], raw: {} };
      const buildPromise = (async (): Promise<Record<string, unknown>> => {
        const [
          cfg,
          fx,
          usersRes,
          rolesRes,
          bansRes,
          ledgerRes,
          intentsRes,
          purchasesRes,
          megaPurchasesRes,
          drawsRes,
          cardsRes,
          awardsRes,
          eventsRes,
          sessionsRes,
          ticketsRes,
          supportMsgsRes,
          messagesRes,
          gameTypesRes,
          modulesRes,
          moduleRecordsRes,
          prizesRes,
          auditLogs,
          fxHistory,
          watchersRes,
          countersRes,
          reservationsRes,
          configsRes,
          walletTxRes,
          adsRes,
          adSubRes,
          wdRes,
          splitsRes,
          prizeImagesRes,
          announcementsRes,
          staffMembersRes,
          staffInvitationsRes,
        ] = await Promise.all([
          getOrInitPlatformConfig(),
          fxPromise,
          fd53ListRows('users', undefined, 2000).catch(() => emptyRes),
          fd53ListRows('user_roles', undefined, 500).catch(() => emptyRes),
          fd53ListRows('user_bans', undefined, 500).catch(() => emptyRes),
          getPaymentService().listLedgerEntries().then((items) => ({ ok: true, items })).catch(() => ({ ok: false, items: [] })),
          getPaymentService().listPaymentIntents().then((items) => ({ ok: true, items })).catch(() => ({ ok: false, items: [] })),
          fd53ListRows('purchases', undefined, 2000).catch(() => emptyRes),
          fd53ListRows('mega_reservations', undefined, 2000).catch(() => emptyRes),
          fd53ListRows('draws', undefined, 300).catch(() => emptyRes),
          fd53ListRows('game_cards', undefined, 200).catch(() => emptyRes),
          fd53ListRows('prize_awards', undefined, 300).catch(() => emptyRes),
          fd53ListRows('draw_events', undefined, 500).catch(() => emptyRes),
          fd53ListRows('user_sessions', undefined, 500).catch(() => emptyRes),
          fd53ListRows('support_tickets', undefined, 200).catch(() => emptyRes),
          fd53ListRows('support_messages', undefined, 500).catch(() => emptyRes),
          fd53ListRows('owner_messages', undefined, 300).catch(() => emptyRes),
          fd53ListRows('game_types', undefined, 100).catch(() => emptyRes),
          fd53ListRows('work_modules', undefined, 100).catch(() => emptyRes),
          fd53ListRows('work_module_records', undefined, 400).catch(() => emptyRes),
          fd53ListRows('prize_library', undefined, 500).catch(() => emptyRes),
          listAuditLogs({ limit: 120 }).catch(() => []),
          getFxHistory(20).catch(() => []),
          fd53ListRows('card_watchers', undefined, 500).catch(() => emptyRes),
          fd53ListRows('mega_card_counters', undefined, 100).catch(() => emptyRes),
          fd53ListRows('slot_reservations', undefined, 2000).catch(() => emptyRes),
          fd53ListRows('game_configs', undefined, 300).catch(() => emptyRes),
          getPaymentService().listWalletTransactions().then((items) => ({ ok: true, items })).catch(() => ({ ok: false, items: [] })),
          fd53ListRows('ads', undefined, 200).catch(() => emptyRes),
          fd53ListRows('ad_submissions', undefined, 200).catch(() => emptyRes),
          getPaymentService().listOwnerWithdrawals().then((items) => ({ ok: true, items })).catch(() => ({ ok: false, items: [] })),
          fd53ListRows('card_revenue_splits', undefined, 200).catch(() => emptyRes),
          fd53ListRows('prize_images', undefined, 20000).catch(() => emptyRes),
          fd53ListRows('announcements', undefined, 200).catch(() => emptyRes),
          viewerIsOwner ? fd53ListRows('staff_members', undefined, 500).catch(() => emptyRes) : Promise.resolve(emptyRes),
          canManageStaff ? fd53ListRows('staff_invitations', undefined, 500).catch(() => emptyRes) : Promise.resolve(emptyRes),
        ]);

    const todayStr = new Date().toISOString().slice(0, 10);
    const activeCutoffMs = Date.now() - 24 * 60 * 60 * 1000;

    const ownerUserIds = new Set<string>();
    const ownerEmails = new Set<string>();
    for (const r of rolesRes.items) {
      if (String(r.role || '').toLowerCase() === 'owner') {
        if (r.userid) ownerUserIds.add(String(r.userid));
        if (r.email) ownerEmails.add(String(r.email).trim().toLowerCase());
      }
    }

    const banByUser = new Map<string, Fd53Row>();
    for (const b of bansRes.items) {
      if (Boolean(b.banned)) {
        banByUser.set(String(b.userid), b);
      }
    }

    const userMap = new Map<string, { id: string; username: string; email: string; role: string; createdAt: string }>();
    for (const u of usersRes.items) {
      const uid = String(u.id);
      const uEmail = String(u.email || '').trim().toLowerCase();
      const isOwn =
        ownerUserIds.has(uid) ||
        (uEmail && ownerEmails.has(uEmail)) ||
        isConfiguredOwnerEmail(uEmail) ||
        String(u.role || '').toLowerCase() === 'owner';
      userMap.set(uid, {
        id: uid,
        username: String(u.name || u.username || String(u.email || '').split('@')[0] || 'Player'),
        email: String(u.email || ''),
        role: isOwn ? 'owner' : 'player',
        createdAt: String(u.createat || u.createdAt || ''),
      });
    }

    const cardTitleMap = new Map<string, string>();
    for (const c of cardsRes.items) {
      cardTitleMap.set(String(c.id), String(c.title || `Card #${c.id}`));
    }

    const balanceMap = new Map<string, number>();
    const depositsMap = new Map<string, number>();
    const withdrawalsMap = new Map<string, number>();
    const lastActivityMap = new Map<string, string>();
    let totalDepositsNgn = 0;
    let totalWithdrawalsNgn = 0;
    let totalVolumeNgn = 0;

    for (const l of ledgerRes.items) {
      const uid = String(l.userid || '');
      const et = String(l.entrytype || '').toLowerCase();
      const amt = Number(l.canonicalamount || 0);
      const isNgn = String(l.canonicalcurrency || '').toUpperCase() === 'NGN';
      const ts = String(l.createdat || '');
      if (uid && ts && (!lastActivityMap.get(uid) || ts > lastActivityMap.get(uid)!)) {
        lastActivityMap.set(uid, ts);
      }
      if (!isNgn) continue;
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
        balanceMap.set(uid, (balanceMap.get(uid) || 0) + amt);
      } else if (
        et === 'purchase' ||
        et === 'withdraw' ||
        et === 'debit' ||
        et === 'deposit_reversal' ||
        et === 'reversal'
      ) {
        balanceMap.set(uid, (balanceMap.get(uid) || 0) - amt);
      }
      if (et === 'deposit') {
        totalDepositsNgn += amt;
        depositsMap.set(uid, (depositsMap.get(uid) || 0) + amt);
      }
      if (et === 'withdraw') {
        totalWithdrawalsNgn += amt;
        withdrawalsMap.set(uid, (withdrawalsMap.get(uid) || 0) + amt);
      }
      if (et === 'purchase') totalVolumeNgn += amt;
    }

    if (ledgerRes.items.length === 0 && walletTxRes.items.length > 0) {
      for (const wt of walletTxRes.items) {
        const uid = String(wt.userid || '');
        const et = String(wt.type || '').toLowerCase();
        const amt = Number(wt.amount || 0);
        const ts = String(wt.createdat || '');
        if (uid && ts && (!lastActivityMap.get(uid) || ts > lastActivityMap.get(uid)!)) {
          lastActivityMap.set(uid, ts);
        }
        if (String(wt.status || 'completed').toLowerCase() === 'failed') continue;
        if (
          et === 'deposit' ||
          et === 'payout' ||
          et === 'credit' ||
          et === 'withdraw_reversal' ||
          et === 'refund' ||
          et === 'referral_commission' ||
          et === 'referral_bonus'
        ) {
          balanceMap.set(uid, (balanceMap.get(uid) || 0) + amt);
        } else if (
          et === 'purchase' ||
          et === 'withdraw' ||
          et === 'debit' ||
          et === 'deposit_reversal' ||
          et === 'reversal'
        ) {
          balanceMap.set(uid, (balanceMap.get(uid) || 0) - amt);
        }
        if (et === 'deposit') {
          totalDepositsNgn += amt;
          depositsMap.set(uid, (depositsMap.get(uid) || 0) + amt);
        }
        if (et === 'withdraw') {
          totalWithdrawalsNgn += amt;
          withdrawalsMap.set(uid, (withdrawalsMap.get(uid) || 0) + amt);
        }
        if (et === 'purchase') totalVolumeNgn += amt;
      }
    }

    const ticketsBoughtMap = new Map<string, number>();
    const stdNumberPurchases = purchasesRes.items.map((p) => {
      const uid = String(p.userid || p.userId || '');
      const cid = String(p.cardid || p.cardId || '');
      const num = Number(p.slotnumber ?? p.slotNumber ?? p.number ?? 0);
      const ts = String(p.createdat || p.createdAt || '');
      ticketsBoughtMap.set(uid, (ticketsBoughtMap.get(uid) || 0) + 1);
      if (uid && ts && (!lastActivityMap.get(uid) || ts > lastActivityMap.get(uid)!)) {
        lastActivityMap.set(uid, ts);
      }
      const uInfo = userMap.get(uid);
      const cardRow = cardsRes.items.find((c) => String(c.id) === cid);
      const entryPrice = Number(cardRow?.entrypricengn ?? cardRow?.price ?? 5000);
      const amountPaidNgn = Number(p.amountpaid ?? p.amount ?? entryPrice);
      const splitRow = splitsRes.ok ? splitsRes.items.find((s) => String(s.cardid) === cid) : null;
      const commBps = splitRow && splitRow.platformcommissionbps != null ? Number(splitRow.platformcommissionbps) : (cfg.commissionBps || 1000);
      const platformFeeNgn = Number((amountPaidNgn * (commBps / 10000)).toFixed(2));
      return {
        id: String(p.id),
        cardId: cid,
        cardTitle: cardTitleMap.get(cid) || 'Standard Card',
        cardType: 'standard' as const,
        roundNumber: Number(p.roundnumber ?? 1),
        number: num,
        symbol: getSymbolForNumber(num || 1),
        userId: uid,
        username: uInfo?.username || uid,
        email: uInfo?.email || '',
        amountPaidNgn,
        platformFeeNgn,
        purchasedAt: ts,
      };
    });

    const megaNumberPurchases = megaPurchasesRes.items
      .filter((r) => String(r.status) === 'purchased')
      .map((r) => {
        const uid = String(r.userid || '');
        const cid = String(r.cardid || '');
        const num = Number(r.number ?? 0);
        const ts = String(r.createdat || '');
        ticketsBoughtMap.set(uid, (ticketsBoughtMap.get(uid) || 0) + 1);
        const uInfo = userMap.get(uid);
        const amountPaidNgn = Number(r.amountpaidngn ?? MEGA_JACKPOT_SPEC.entryPriceNgn);
        const platformFeeNgn = Number((amountPaidNgn * (cfg.commissionBps / 10000)).toFixed(2));
        return {
          id: String(r.id),
          cardId: cid,
          cardTitle: cardTitleMap.get(cid) || MEGA_JACKPOT_SPEC.title,
          cardType: 'mega_jackpot' as const,
          roundNumber: Number(r.roundnumber ?? 1),
          number: num,
          symbol: '🎟️',
          userId: uid,
          username: uInfo?.username || uid,
          email: uInfo?.email || '',
          amountPaidNgn,
          platformFeeNgn,
          purchasedAt: ts,
        };
      });

    const numberPurchases = [...stdNumberPurchases, ...megaNumberPurchases]
      .sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt))
      .slice(0, 200);

    const winsCountMap = new Map<string, number>();
    for (const d of drawsRes.items) {
      if (String(d.status || '').toLowerCase() === 'completed' && d.winnerid) {
        const wid = String(d.winnerid);
        winsCountMap.set(wid, (winsCountMap.get(wid) || 0) + 1);
      }
    }

    const drawMetaMap = new Map<string, Record<string, unknown>>();
    for (const ev of eventsRes.items) {
      const et = String(ev.eventtype || '');
      if ((et === 'winner_revealed' || et === 'mega_winners_revealed') && ev.drawid) {
        drawMetaMap.set(String(ev.drawid), (ev.eventdata as Record<string, unknown>) || {});
      }
    }

    const gameWinners = drawsRes.items
      .filter((d) => String(d.status || '').toLowerCase() === 'completed')
      .sort((a, b) => String(b.completedat || '').localeCompare(String(a.completedat || '')))
      .slice(0, 100)
      .map((d) => {
        const did = String(d.id);
        const cid = String(d.cardid || '');
        const wid = String(d.winnerid || '');
        const meta = drawMetaMap.get(did) || {};
        const uInfo = userMap.get(wid);
        const payoutNgn = Number(meta.payoutNgn ?? meta.payoutAmount ?? 0);
        return {
          drawId: did,
          cardId: cid,
          cardTitle: cardTitleMap.get(cid) || 'Card',
          roundNumber: Number(meta.roundNumber ?? 1),
          winningNumber: Number(d.winningnumber ?? 0),
          winnerUserId: wid,
          winnerUsername: String(meta.winnerUsername || uInfo?.username || wid || 'Winner'),
          winnerEmail: uInfo?.email || '',
          payoutNgn,
          settledAt: String(d.completedat || d.startedat || ''),
        };
      });

    for (const s of sessionsRes.items) {
      const uid = String(s.userid || '');
      const ts = String(s.updatedat || s.createdat || '');
      if (uid && ts && (!lastActivityMap.get(uid) || ts > lastActivityMap.get(uid)!)) {
        lastActivityMap.set(uid, ts);
      }
    }

    const users = [...userMap.values()].map((u) => {
      const banRow = banByUser.get(u.id);
      const bal = Number(Math.max(0, balanceMap.get(u.id) || 0).toFixed(2));
      const lastAct = lastActivityMap.get(u.id) || u.createdAt;
      const isActive = Boolean(lastAct && Date.parse(lastAct) >= activeCutoffMs);
      return {
        id: u.id,
        username: u.username,
        email: u.email,
        role: u.role,
        balanceNgn: bal,
        balanceFormatted: convertFromNgn(bal, loc.currencyCode, fx).formatted,
        depositsNgn: Number((depositsMap.get(u.id) || 0).toFixed(2)),
        withdrawalsNgn: Number((withdrawalsMap.get(u.id) || 0).toFixed(2)),
        ticketsBought: ticketsBoughtMap.get(u.id) || 0,
        winsCount: winsCountMap.get(u.id) || 0,
        banned: Boolean(banRow),
        banReason: banRow?.reason ? String(banRow.reason) : null,
        isActive,
        lastActiveAt: lastAct || null,
        createdAt: u.createdAt,
      };
    });

    const totalWalletBalanceNgn = Number(users.reduce((acc, u) => acc + u.balanceNgn, 0).toFixed(2));
    const activeUsersCount = users.filter((u) => u.isActive).length;
    const newUsersTodayCount = users.filter((u) => u.createdAt.startsWith(todayStr)).length;
    const bannedUsersCount = users.filter((u) => u.banned).length;

    const paymentHistory = intentsRes.items
      .map((i) => {
        const uid = String(i.userid || '');
        const uInfo = userMap.get(uid);
        return {
          id: String(i.id),
          intentId: String(i.intentid || i.id),
          idempotencyKey: String(i.idempotencykey || ''),
          userId: uid,
          username: uInfo?.username || uid,
          email: uInfo?.email || '',
          purpose: String(i.purpose || 'deposit'),
          provider: String(i.provider || 'wallet'),
          status: String(i.status || 'pending'),
          canonicalAmountNgn: Number(i.canonicalamountngn || 0),
          displayCurrency: String(i.displaycurrency || 'NGN'),
          displayAmount: Number(i.displayamount || 0),
          reference: String(i.reference || ''),
          metadata: (i.metadatajson as Record<string, unknown> | undefined) || {},
          createdAt: String(i.createdat || ''),
          updatedAt: String(i.updatedat || ''),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 150);

    // Suspicious behavior detection signals (failed bursts, rate limits, large withdrawals, banned actors)
    const suspiciousActivity: Array<{
      id: string;
      severity: 'high' | 'medium' | 'low';
      category: string;
      userId: string;
      username: string;
      summary: string;
      createdAt: string;
    }> = [];
    for (const p of paymentHistory) {
      if (p.purpose === 'withdraw' && p.canonicalAmountNgn >= cfg.defaultKycThresholdNgn) {
        suspiciousActivity.push({
          id: `susp_wd_${p.intentId}`,
          severity: 'medium',
          category: 'high_value_withdrawal',
          userId: p.userId,
          username: p.username,
          summary: `Withdrawal ≥ KYC threshold (₦${p.canonicalAmountNgn.toLocaleString()}) via ${p.provider.toUpperCase()} (${p.status}).`,
          createdAt: p.createdAt,
        });
      }
      if (p.status === 'failed' || p.status === 'reversed') {
        suspiciousActivity.push({
          id: `susp_pay_${p.intentId}`,
          severity: p.status === 'reversed' ? 'high' : 'low',
          category: `payment_${p.status}`,
          userId: p.userId,
          username: p.username,
          summary: `${p.purpose.toUpperCase()} ${p.reference} marked ${p.status} (${p.provider.toUpperCase()}).`,
          createdAt: p.updatedAt || p.createdAt,
        });
      }
    }
    for (const log of auditLogs) {
      if (log.eventType === 'rate_limited' || log.eventType === 'user_banned') {
        const uInfo = userMap.get(log.actorUserId);
        suspiciousActivity.push({
          id: `susp_aud_${log.id}`,
          severity: log.eventType === 'user_banned' ? 'high' : 'medium',
          category: log.eventType,
          userId: log.actorUserId,
          username: uInfo?.username || log.actorUserId,
          summary: `${log.eventType.replace(/_/g, ' ')}: ${JSON.stringify(log.details)}`,
          createdAt: log.createdAt,
        });
      }
    }
    suspiciousActivity.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const supportTickets = ticketsRes.items
      .map((t) => {
        const tid = String(t.id);
        const uid = String(t.userid || '');
        const uInfo = userMap.get(uid);
        const ticketMsgs = (supportMsgsRes.ok ? supportMsgsRes.items : [])
          .filter((m) => String(m.ticketid || '') === tid)
          .sort((a, b) => String(a.createdat || '').localeCompare(String(b.createdat || '')))
          .map((m) => ({
            id: String(m.id),
            messageId: String(m.messageid || m.id),
            ticketId: tid,
            senderUserId: String(m.senderuserid || ''),
            senderRole: String(m.senderrole || 'player'),
            senderName: String(m.sendername || uInfo?.username || 'Player'),
            body: String(m.body || ''),
            attachmentUrl: m.attachmenturl ? String(m.attachmenturl) : null,
            attachmentName: m.attachmentname ? String(m.attachmentname) : null,
            isReadByUser: Boolean(m.isreadbyuser),
            isReadByOwner: Boolean(m.isreadbyowner),
            createdAt: String(m.createdat || ''),
          }));
        const unreadCount = ticketMsgs.filter((m) => !m.isReadByOwner && m.senderRole !== 'owner').length;
        return {
          id: tid,
          userId: uid,
          username: uInfo?.username || uid,
          email: uInfo?.email || '',
          subject: String(t.subject || ''),
          message: String(t.message || ''),
          status: String(t.status || 'open'),
          unreadCount,
          messagesCount: ticketMsgs.length,
          messages: ticketMsgs,
          updatedAt: String(t.updatedat || t.createdat || ''),
          createdAt: String(t.createdat || ''),
        };
      })
      .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));

    const ownerMessages = messagesRes.items
      .map((m) => ({
        id: String(m.id),
        messageId: String(m.messageid || m.id),
        userId: String(m.userid || ''),
        recipientEmail: String(m.recipientemail || ''),
        subject: String(m.subject || ''),
        body: String(m.body || ''),
        category: String(m.category || 'owner_notice'),
        isRead: Boolean(m.isread),
        createdAt: String(m.createdat || ''),
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const gameTypes = gameTypesRes.items.map((g) => ({
      id: String(g.id),
      typeKey: String(g.typekey || ''),
      name: String(g.name || ''),
      description: String(g.description || ''),
      minSlots: Number(g.minslots || 10),
      maxSlots: Number(g.maxslots || 1000),
      supportsMultiWinner: Boolean(g.supportsmultiwinner),
      supportsVehiclePrize: Boolean(g.supportsvehicleprize),
      enabled: Boolean(g.enabled),
      createdAt: String(g.createdat || ''),
    }));

    const workModules = modulesRes.items.map((m) => ({
      id: String(m.id),
      moduleKey: String(m.modulekey || ''),
      title: String(m.title || ''),
      description: String(m.description || ''),
      category: String(m.category || 'operations'),
      icon: String(m.icon || 'layers'),
      enabled: Boolean(m.enabled),
      fields: Array.isArray(m.fieldsjson) ? (m.fieldsjson as string[]) : [],
      createdAt: String(m.createdat || ''),
    }));

    const workModuleRecords = moduleRecordsRes.items
      .map((r) => ({
        id: String(r.id),
        recordId: String(r.recordid || r.id),
        moduleKey: String(r.modulekey || ''),
        userId: r.userid ? String(r.userid) : null,
        assignedTo: r.assignedto ? String(r.assignedto) : null,
        title: String(r.title || ''),
        status: String(r.status || 'open'),
        priority: String(r.priority || 'normal'),
        payload: (r.payloadjson as Record<string, unknown> | undefined) || {},
        createdBy: String(r.createdby || ''),
        createdAt: String(r.createdat || ''),
        updatedAt: String(r.updatedat || ''),
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const configMap = buildGameConfigMap(configsRes.items);
    const activeReservations = reservationsRes.ok
      ? parseActiveReservationsFromRows(reservationsRes.items)
      : [];
    const ownerBuiltCards = await Promise.all(
      cardsRes.items.map((c, idx) =>
        buildCardPayload(
          c,
          idx,
          purchasesRes.items,
          drawsRes.items,
          watchersRes.items,
          eventsRes.items,
          countersRes.items,
          megaPurchasesRes.items,
          cfg,
          fx,
          loc.currencyCode,
          req.user!.id,
          activeReservations,
          configMap,
          loc.countryCode,
          canViewCardFinancialShares(req.user),
          { omitSlots: true, skipSecretEnsure: true, prizeLibrary: prizesRes.items, prizeImages: prizeImagesRes.items }
        )
      )
    );

    const prizes = (prizesRes?.ok ? prizesRes.items : [])
      .map((p) => {
        let parsedCarAttrs: Record<string, unknown> = {};
        if (typeof p.carattrs === 'string' && p.carattrs.trim()) {
          try {
            parsedCarAttrs = JSON.parse(p.carattrs) as Record<string, unknown>;
          } catch {
            parsedCarAttrs = {};
          }
        } else if (p.carattrs && typeof p.carattrs === 'object') {
          parsedCarAttrs = p.carattrs as Record<string, unknown>;
        }
        const media = normalizePrizeImages({
          rawImages: parsedCarAttrs.images,
          primaryImageUrl: p.imageurl ? String(p.imageurl) : null,
        });
        const primaryUrl = media.primaryImageUrl || (p.imageurl ? String(p.imageurl) : null);
        const images = media.images;
        return {
          id: String(p.id),
          prizeId: String(p.prizekey || p.id),
          prizeName: String(p.prizename || 'Untitled Prize'),
          prizeCategory: String(p.prizecategory || 'General'),
          prizeType: String(p.prizetype || 'cash'),
          description: String(p.description || ''),
          estimatedValueNgn: Number(p.estimatedvalue ?? 0),
          currency: String(p.currency || 'NGN'),
          status: String(p.status || 'active').toLowerCase() === 'archived' ? 'archived' : 'active',
          imageUrl: primaryUrl,
          images,
          imageSource: p.imagesource ? String(p.imagesource) : null,
          carAttrs: parsedCarAttrs,
          createdAt: String(p.createdat || p.createdAt || ''),
          updatedAt: String(p.updatedat || p.updatedAt || p.createdat || ''),
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const accounting = computeOwnerAccountingLedger({
      cards: cardsRes.items,
      purchases: purchasesRes.items,
      megaPurchases: megaPurchasesRes.items,
      draws: drawsRes.items,
      drawEvents: eventsRes.items,
      ads: adsRes.items,
      withdrawals: wdRes.items.map((w) => ({ ...w, _id: w.id } as unknown as Fd53Row)),
      revenueSplits: splitsRes.items,
      ledgerEntries: ledgerRes.items.map((l) => ({ ...l, _id: l.id } as unknown as Fd53Row)),
      prizeAwards: awardsRes.items,
      gameConfigs: configsRes.items,
      userMap,
      defaultCommissionBps: cfg.commissionBps,
    });

    const announcementsList = (announcementsRes.ok ? announcementsRes.items : [])
      .map((a) => parseAnnouncementRow(a))
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt));
      });

    const staffMembersList = viewerIsOwner && staffMembersRes.ok
      ? staffMembersRes.items
          .map((s) => sanitizeStaffMemberRow(s))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      : [];

    const staffInvitationsList = canManageStaff && staffInvitationsRes.ok
      ? staffInvitationsRes.items
          .map((row) => sanitizeStaffInvitationRow(row))
          .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      : [];

    const payload: Record<string, unknown> = {
      ok: true,
      viewerRole: req.user!.role,
      viewerPermissions: req.user!.permissions,
      metrics: {
        totalUsers: users.length,
        activeUsers: activeUsersCount,
        newUsersToday: newUsersTodayCount,
        bannedUsersCount,
        totalWalletBalanceNgn: canSee('view_financials') ? totalWalletBalanceNgn : 0,
        totalWalletBalanceFormatted: canSee('view_financials')
          ? convertFromNgn(totalWalletBalanceNgn, loc.currencyCode, fx).formatted
          : '₦0',
        totalDepositsNgn: canSee('view_financials') ? Number(totalDepositsNgn.toFixed(2)) : 0,
        totalDepositsFormatted: canSee('view_financials')
          ? convertFromNgn(totalDepositsNgn, loc.currencyCode, fx).formatted
          : '₦0',
        totalWithdrawalsNgn: canSee('view_financials') ? Number(totalWithdrawalsNgn.toFixed(2)) : 0,
        totalWithdrawalsFormatted: canSee('view_financials')
          ? convertFromNgn(totalWithdrawalsNgn, loc.currencyCode, fx).formatted
          : '₦0',
        totalVolumeNgn: canSee('view_financials') ? Number(totalVolumeNgn.toFixed(2)) : 0,
        totalVolumeFormatted: canSee('view_financials')
          ? convertFromNgn(totalVolumeNgn, loc.currencyCode, fx).formatted
          : '₦0',
        totalRounds: drawsRes.items.length,
        totalPurchasesCount: purchasesRes.items.length + megaPurchasesRes.items.filter((m) => m.status === 'purchased').length,
        openSupportTicketsCount: supportTickets.filter((t) => t.status !== 'resolved' && t.status !== 'closed').length,
        unreadSupportCount: supportTickets.reduce((acc, t) => acc + (t.unreadCount || 0), 0),
        paymentsManagedBy: resolvePaymentBackendId(),
      },
      financialLedger: canSee('view_financials') ? accounting.financialLedger : undefined,
      cardRoundAccounting: canSee('view_financials') || canSee('manage_cards') ? accounting.cardRoundAccounting : [],
      earningsSummary: canSee('view_financials')
        ? {
            totalPlatformEarningsNgn: accounting.financialLedger.totalGrossRevenueNgn,
            adEarningsNgn: accounting.financialLedger.adRevenueNgn,
            cardCommissionEarningsNgn: accounting.financialLedger.totalRevenueFromPurchasesNgn,
            withdrawalReadyBalanceNgn: accounting.financialLedger.availableWithdrawalBalanceNgn,
            pendingBalanceNgn: accounting.financialLedger.pendingWithdrawalsNgn,
            paidBalanceNgn: accounting.financialLedger.withdrawnAmountNgn,
            totalRevenueFromPurchasesNgn: accounting.financialLedger.totalRevenueFromPurchasesNgn,
            availableWithdrawalBalanceNgn: accounting.financialLedger.availableWithdrawalBalanceNgn,
            reservedWinnerPayoutBalanceNgn: accounting.financialLedger.reservedWinnerPayoutBalanceNgn,
            paidWinnerAmountsNgn: accounting.financialLedger.paidWinnerAmountsNgn,
            withdrawnAmountNgn: accounting.financialLedger.withdrawnAmountNgn,
            remainingBalanceNgn: accounting.financialLedger.remainingBalanceNgn,
          }
        : undefined,
      cards: ownerBuiltCards,
      users: canSee('manage_users') || canSee('view_overview') ? users : [],
      paymentHistory: canSee('view_financials') ? paymentHistory : [],
      numberPurchases: canSee('manage_cards') || canSee('view_financials') ? numberPurchases : [],
      gameWinners,
      suspiciousActivity: canSee('view_audit') ? suspiciousActivity.slice(0, 60) : [],
      supportTickets: canSee('manage_support') ? supportTickets : [],
      ownerMessages: canSee('manage_users') ? ownerMessages : [],
      announcements: canSee('manage_announcements') ? announcementsList : [],
      staffMembers: viewerIsOwner ? staffMembersList : [],
      staffInvitations: canManageStaff ? staffInvitationsList : [],
      gameTypes,
      workModules: canSee('manage_modules') ? workModules : [],
      workModuleRecords: canSee('manage_modules') ? workModuleRecords : [],
      prizes: canSee('manage_cards') ? prizes : [],
      ads: canSee('manage_ads') && adsRes.ok ? adsRes.items.map((a) => ({
        id: String(a.id),
        adKey: String(a.adkey || ''),
        title: String(a.title || ''),
        mediaType: String(a.mediatype || 'banner'),
        mediaUrl: String(a.mediaurl || ''),
        destinationUrl: String(a.destinationurl || ''),
        networkType: String(a.networktype || 'platform'),
        startDate: String(a.startdate || ''),
        endDate: String(a.enddate || ''),
        status: String(a.status || 'active'),
        impressions: Number(a.impressions || 0),
        clicks: Number(a.clicks || 0),
        revenueNgn: Number(a.revenuengn || 0),
        createdBy: String(a.createdby || ''),
        createdAt: String(a.createdat || ''),
        updatedAt: String(a.updatedat || ''),
      })) : [],
      adSubmissions: canSee('manage_ads') && adSubRes.ok ? adSubRes.items.map((s) => ({
        id: String(s.id),
        userId: String(s.userid || ''),
        username: String(s.username || ''),
        title: String(s.title || ''),
        mediaType: String(s.mediatype || 'banner'),
        mediaUrl: String(s.mediaurl || ''),
        destinationUrl: String(s.destinationurl || ''),
        status: String(s.status || 'pending'),
        rejectionReason: s.rejectionreason ? String(s.rejectionreason) : null,
        impressions: Number(s.impressions || 0),
        clicks: Number(s.clicks || 0),
        createdAt: String(s.createdat || ''),
        updatedAt: String(s.updatedat || ''),
      })) : [],
      withdrawals: viewerIsOwner && wdRes.ok ? wdRes.items.map((w) => ({
        id: String(w.id),
        withdrawalId: String(w.withdrawalid || ''),
        userId: String(w.userid || ''),
        amountNgn: Number(w.amountngn || 0),
        status: String(w.status || 'pending'),
        bankCode: String(w.bankcode || ''),
        accountNumber: String(w.accountnumber || ''),
        accountName: String(w.accountname || ''),
        reference: String(w.reference || ''),
        createdAt: String(w.createdat || ''),
        updatedAt: String(w.updatedat || ''),
      })) : [],
      revenueSplits: canSee('manage_pricing') && splitsRes.ok ? splitsRes.items.map((s) => ({
        cardId: String(s.cardid || ''),
        platformCommissionBps: Number(s.platformcommissionbps || 1000),
        ownerBps: Number(s.ownerbps || 9000),
        adRevenueBps: Number(s.adrevenuebps || 10000),
        updatedAt: String(s.updatedat || ''),
      })) : [],
      auditLogs: canSee('view_audit') ? auditLogs : [],
      fxHistory: canSee('view_audit') ? fxHistory : [],
      awards: awardsRes.items,
      config: cfg,
    };
    ownerDashboardCache = {
      key: cacheKey,
      expiresAtMs: Date.now() + 3000,
      payload,
    };
    return payload;
      })();

      inFlightOwnerDashboards.set(cacheKey, buildPromise);
      try {
        const payload = await buildPromise;
        console.log(`[OwnerDashboard] completed in ${Date.now() - startedAtMs}ms (cards=${(payload.cards as unknown[])?.length ?? 0}, users=${(payload.users as unknown[])?.length ?? 0})`);
        return res.json(payload);
      } finally {
        inFlightOwnerDashboards.delete(cacheKey);
      }
    } catch (err) {
      console.error(`[OwnerDashboard Error after ${Date.now() - startedAtMs}ms]`, err);
      return res.status(502).json({
        ok: false,
        error: {
          code: 'owner_dashboard_failed',
          message: err instanceof Error ? err.message : 'Unable to load authoritative FD53 metrics.',
        },
      });
    }
  });

  // Owner-Only Staff & Workers Management Endpoints (Strict requireOwner)
  app.get('/api/v1/owner/staff', requireAuth, requireStaffPermission('manage_staff'), async (_req, res) => {
    await ensureNyvoraTablesOnFd53();
    const staffRes = await fd53ListRows('staff_members', undefined, 500);
    if (!staffRes.ok) {
      const formatted = formatFd53Failure(staffRes, 'loading staff accounts');
      return res.status(formatted.status).json(formatted.payload);
    }
    const staff = staffRes.items
      .map((s) => sanitizeStaffMemberRow(s))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return res.json({
      ok: true,
      staff,
      availablePermissions: DELEGATABLE_STAFF_PERMISSIONS,
      ownerOnlyPermissions: OWNER_ONLY_PERMISSIONS,
      roleDefaults: ROLE_DEFAULT_PERMISSIONS,
    });
  });

  app.post('/api/v1/owner/staff', requireAuth, requireStaffPermission('manage_staff'), async (req: AuthedRequest, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const username = String(req.body?.username || '').trim() || (email ? email.split('@')[0] : '');
      const password = String(req.body?.password || '');
      const role = normalizeAssignableStaffRole(req.body?.role || 'worker');
      const requestedPerms = Array.isArray(req.body?.permissions)
        ? normalizeDelegatablePermissions(req.body.permissions)
        : ROLE_DEFAULT_PERMISSIONS[role];

      if (!email || !email.includes('@')) {
        return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Valid staff email is required.' } });
      }
      if (isConfiguredOwnerEmail(email)) {
        return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Owner email cannot be added as staff.' } });
      }
      if (!password || password.length < 8) {
        return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Staff password must be at least 8 characters.' } });
      }

      const staffRes = await fd53ListRows('staff_members', undefined, 500);
      const duplicate = staffRes.items.find(
        (s) => String(s.email || '').trim().toLowerCase() === email
      );
      if (duplicate) {
        return res.status(409).json({ ok: false, error: { code: 'duplicate_staff', message: 'A staff account with this email already exists.' } });
      }

      const dbUserId = await ensureDbUserOnFd53({ id: '', username, email });
      const now = new Date().toISOString();
      const staffId = `stf_${crypto.randomUUID()}`;
      const passwordHash = hashStaffPassword(password);

      const ins = await fd53InsertRow('staff_members', {
        staffid: staffId,
        userid: dbUserId,
        email,
        username,
        role,
        permissionsjson: requestedPerms,
        status: 'active',
        passwordhash: passwordHash,
        invitedby: req.user!.id,
        createdat: now,
        updatedat: now,
      });
      if (!ins.ok) {
        const formatted = formatFd53Failure(ins, 'creating staff account');
        return res.status(formatted.status).json(formatted.payload);
      }

      invalidateFd53TableCache('staff_members');
      ownerDashboardCache = null;
      const row = unwrapFd53Row((ins.data?.data as Fd53RawRow) || {});
      const staffMember = sanitizeStaffMemberRow({
        ...row,
        staffid: staffId,
        userid: dbUserId,
        email,
        username,
        role,
        permissionsjson: requestedPerms,
        status: 'active',
        invitedby: req.user!.id,
        createdat: now,
        updatedat: now,
      });

      await writeAuditLog({
        eventType: 'admin_action',
        actorUserId: req.user!.id,
        details: { action: 'staff_created', staffId, email, role, permissions: requestedPerms },
      }).catch(() => {});

      return res.status(201).json({ ok: true, staffMember });
    } catch (err) {
      console.error('[POST /api/v1/owner/staff]', err);
      return res.status(500).json({
        ok: false,
        error: { code: 'staff_create_failed', message: err instanceof Error ? err.message : 'Unable to create staff account' },
      });
    }
  });

  // ── Private Staff Invitations (Owner, or staff with manage_staff) ───────────
  const STAFF_INVITATION_TTL_DAYS = 7;

  function hashStaffInviteToken(token: string): string {
    return crypto.createHash('sha256').update(String(token)).digest('hex');
  }

  function parseJsonStringArray(value: unknown): string[] {
    if (Array.isArray(value)) return value.map((v) => String(v ?? '').trim()).filter(Boolean);
    if (typeof value === 'string' && value.trim()) {
      try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed)) return parsed.map((v) => String(v ?? '').trim()).filter(Boolean);
      } catch {
        return value.split(',').map((v) => v.trim()).filter(Boolean);
      }
    }
    return [];
  }

  function sanitizeStaffInvitationRow(row: Fd53Row) {
    return {
      id: String(row.id || ''),
      invitationId: String(row.invitationid || row.id || ''),
      email: String(row.email || '').trim().toLowerCase(),
      name: String(row.name || 'Staff Member'),
      role: normalizeAssignableStaffRole(row.role),
      permissions: parseJsonStringArray(row.permissionsjson),
      teamConditions: String(row.teamconditions || ''),
      jobDescription: String(row.jobdescription || ''),
      workDuties: parseJsonStringArray(row.workdutiesjson),
      workSchedule: String(row.workschedule || ''),
      salaryNgn: Number(row.salaryngn || 0),
      salaryCurrency: String(row.salarycurrency || 'NGN'),
      paydayRule: String(row.paydayrule || ''),
      firstMonthRule: String(row.firstmonthrule || 'prorate') === 'next_cycle' ? 'next_cycle' : 'prorate',
      initialStatus: String(row.initialstatus || 'active') === 'pending' ? 'pending' : 'active',
      requireTermsApproval: Boolean(row.requiretermsapproval),
      credentialMode: String(row.credentialmode || 'setup_link') === 'temp_password' ? 'temp_password' : 'setup_link',
      hasTempPassword: Boolean(row.hastemppassword),
      linkedStaffId: row.linkedstaffid ? String(row.linkedstaffid) : null,
      linkedUserId: row.linkeduserid ? String(row.linkeduserid) : null,
      status: String(row.status || 'pending'),
      acceptedAt: row.acceptedat ? String(row.acceptedat) : null,
      acceptedChecks: parseJsonStringArray(row.acceptedchecksjson),
      activatedAt: row.activatedat ? String(row.activatedat) : null,
      roleAssignedAt: row.roleassignedat ? String(row.roleassignedat) : null,
      acceptedDeviceHint: row.accepteddevicehint ? String(row.accepteddevicehint) : null,
      expiresAt: String(row.expiresat || ''),
      invitedBy: String(row.invitedby || ''),
      createdAt: String(row.createdat || ''),
      updatedAt: String(row.updatedat || ''),
    };
  }

  // Worker/staff invite links must use the public site, never the internal
  // request host. Behind FD53/Fly the Host header is the loopback address
  // (127.0.0.1:<port>), so building the link from it sent users a link that
  // pointed at their own phone/computer. Always use the public domain.
  const NYVORA_PUBLIC_ORIGIN = 'https://nyvora.com.ng';
  function resolvePublicOrigin(_req?: Request): string {
    const configured = String(
      process.env.APP_PUBLIC_URL || process.env.PUBLIC_APP_URL || process.env.APP_URL || process.env.NYVORA_BASE_URL || process.env.APP_BASE_URL || ''
    ).trim();
    if (configured) {
      try {
        const u = new URL(configured.startsWith('http') ? configured : `https://${configured}`);
        const h = u.hostname.toLowerCase();
        const isLocalOrInternal =
          h.includes('localhost') || h === '127.0.0.1' || h === '::1' || h.endsWith('.local') ||
          h.endsWith('.fly.dev') || h.endsWith('.internal');
        if (!isLocalOrInternal && u.protocol === 'https:') return u.origin;
      } catch { /* fall through to the public domain */ }
    }
    return NYVORA_PUBLIC_ORIGIN;
  }
  function forcePublicInviteLink(link: string): string {
    try {
      const u = new URL(link);
      u.protocol = 'https:';
      u.host = 'nyvora.com.ng';
      return u.toString();
    } catch {
      return link;
    }
  }

  app.get('/api/v1/owner/staff-invitations', requireAuth, requireStaffPermission('manage_staff'), async (_req, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const [invitationsRes, staffRes] = await Promise.all([
        fd53ListRows('staff_invitations', undefined, 500),
        fd53ListRows('staff_members', undefined, 500).catch(() => null),
      ]);
      if (!invitationsRes.ok) {
        const formatted = formatFd53Failure(invitationsRes, 'loading staff invitations');
        return res.status(formatted.status).json(formatted.payload);
      }
      const staffRows = staffRes?.ok ? staffRes.items : [];
      const findLinkedStaffRow = (invitation: { linkedStaffId?: string | null; email: string }) => {
        const linkedId = String(invitation.linkedStaffId || '');
        return staffRows.find(
          (s) =>
            (linkedId && (String(s.staffid || '') === linkedId || String(s.id || '') === linkedId)) ||
            (invitation.email && String(s.email || '').trim().toLowerCase() === invitation.email)
        );
      };
      return res.json({
        ok: true,
        invitations: invitationsRes.items
          .map((row) => {
            const invitation = sanitizeStaffInvitationRow(row);
            const staffRow = findLinkedStaffRow(invitation);
            const staffActive = staffRow ? normalizeStaffStatus(staffRow.status) === 'active' : false;
            const activatedAt =
              invitation.activatedAt || (staffActive ? String(staffRow?.updatedat || invitation.acceptedAt || '') || null : null);
            const roleAssignedAt =
              invitation.roleAssignedAt ||
              (activatedAt && staffRow ? String(staffRow.updatedat || activatedAt) || null : null);
            return {
              ...invitation,
              activatedAt,
              roleAssignedAt,
              onboarding: buildStaffOnboardingProgress({
                createdAt: invitation.createdAt,
                acceptedAt: invitation.acceptedAt,
                activatedAt,
                roleAssignedAt,
              }),
            };
          })
          .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
      });
    } catch (err) {
      console.error('[GET /api/v1/owner/staff-invitations]', err);
      return res.status(500).json({
        ok: false,
        error: { code: 'staff_invitations_load_failed', message: err instanceof Error ? err.message : 'Unable to load staff invitations' },
      });
    }
  });

  app.post('/api/v1/owner/staff-invitations', requireAuth, requireStaffPermission('manage_staff'), async (req: AuthedRequest, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const name = String(req.body?.name || req.body?.fullName || email.split('@')[0] || 'Staff Member')
        .trim()
        .slice(0, 100);
      if (!email || !email.includes('@')) {
        return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Valid staff email is required.' } });
      }
      if (isConfiguredOwnerEmail(email)) {
        return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Owner email cannot be invited as staff.' } });
      }
      const role = normalizeAssignableStaffRole(req.body?.role || 'worker');
      const template = getStaffRoleTemplate(role);
      const requestedPerms = Array.isArray(req.body?.permissions)
        ? normalizeDelegatablePermissions(req.body.permissions, role)
        : ROLE_DEFAULT_PERMISSIONS[role];
      const teamConditions = String(req.body?.teamConditions || template.teamConditions).trim().slice(0, 4000);
      const jobDescription = String(req.body?.jobDescription || template.jobDescription || '').trim().slice(0, 2000);
      const workDuties = Array.isArray(req.body?.workDuties)
        ? req.body.workDuties.map((d: unknown) => String(d || '').trim()).filter(Boolean).slice(0, 24)
        : template.defaultDuties;
      const workSchedule = String(req.body?.workSchedule || template.defaultSchedule).trim().slice(0, 300);
      const salaryNgn = Math.max(
        0,
        Math.min(100_000_000, Number(req.body?.salaryNgn ?? template.suggestedSalaryNgn ?? 0) || 0)
      );
      const salaryCurrency = String(req.body?.salaryCurrency || 'NGN').trim().toUpperCase().slice(0, 8);
      const paydayRule = String(req.body?.paydayRule || '28th of every month').trim().slice(0, 64);
      const firstMonthRule = req.body?.firstMonthRule === 'next_cycle' ? 'next_cycle' : 'prorate';
      // Ambassadors/supporters are a separate user type: they must always accept
      // the agreement and be activated by the Owner before they get any access.
      const isAmbassador = role === 'ambassador';
      const initialStatus = isAmbassador
        ? 'pending'
        : req.body?.initialStatus === 'pending'
          ? 'pending'
          : 'active';
      const requireTermsApproval = isAmbassador ? true : req.body?.requireTermsApproval !== false;
      const credentialMode = req.body?.credentialMode === 'temp_password' ? 'temp_password' : 'setup_link';
      const expiresDays = Math.max(1, Math.min(30, Number(req.body?.expiresDays || STAFF_INVITATION_TTL_DAYS) || STAFF_INVITATION_TTL_DAYS));

      const staffRes = await fd53ListRows('staff_members', undefined, 500);
      const duplicateStaff = staffRes.items.find(
        (s) => String(s.email || '').trim().toLowerCase() === email
      );
      if (duplicateStaff) {
        return res.status(409).json({ ok: false, error: { code: 'duplicate_staff', message: 'A staff account with this email already exists.' } });
      }

      const invitationId = `inv_${crypto.randomUUID()}`;
      const staffId = `stf_${crypto.randomUUID()}`;
      const rawToken = crypto.randomBytes(24).toString('hex');
      const tokenHash = hashStaffInviteToken(rawToken);
      const oneTimeTempPassword =
        credentialMode === 'temp_password'
          ? `Nyv#${crypto.randomBytes(9).toString('base64url')}`
          : null;
      const now = new Date().toISOString();
      const expiresDate = new Date(Date.now() + expiresDays * 86400 * 1000);

      const staffInsert = await fd53InsertRow('staff_members', {
        staffid: staffId,
        userid: '',
        email,
        username: name,
        role,
        permissionsjson: requestedPerms,
        status: initialStatus === 'pending' ? 'pending' : 'active',
        passwordhash: hashStaffPassword(oneTimeTempPassword || crypto.randomBytes(18).toString('hex')),
        invitedby: req.user!.id,
        createdat: now,
        updatedat: now,
      });
      if (!staffInsert.ok) {
        const formatted = formatFd53Failure(staffInsert, 'creating invited staff member');
        return res.status(formatted.status).json(formatted.payload);
      }

      const invitationInsert = await fd53InsertRow('staff_invitations', {
        invitationid: invitationId,
        email,
        name,
        role,
        permissionsjson: requestedPerms,
        teamconditions: teamConditions,
        jobdescription: jobDescription,
        workdutiesjson: workDuties,
        workschedule: workSchedule,
        salaryngn: salaryNgn,
        salarycurrency: salaryCurrency,
        paydayrule: paydayRule,
        firstmonthrule: firstMonthRule,
        initialstatus: initialStatus,
        requiretermsapproval: requireTermsApproval,
        credentialmode: credentialMode,
        hastemppassword: Boolean(oneTimeTempPassword),
        tokenhash: tokenHash,
        ...(oneTimeTempPassword ? { temppasswordhash: hashStaffPassword(oneTimeTempPassword) } : {}),
        linkedstaffid: staffId,
        linkeduserid: '',
        status: 'pending',
        expiresat: expiresDate.toISOString(),
        invitedby: req.user!.id,
        createdat: now,
        updatedat: now,
      });
      if (!invitationInsert.ok) {
        await fd53DeleteRow('staff_members', String((unwrapFd53Row((staffInsert.data?.data as Fd53RawRow) || {}).id) || '')).catch(() => null);
        const formatted = formatFd53Failure(invitationInsert, 'creating staff invitation');
        return res.status(formatted.status).json(formatted.payload);
      }

      invalidateFd53TableCache('staff_invitations');
      invalidateFd53TableCache('staff_members');
      ownerDashboardCache = null;

      const oneTimeSetupLink = forcePublicInviteLink(`${resolvePublicOrigin(req)}/?staffInvite=${encodeURIComponent(invitationId)}&token=${encodeURIComponent(rawToken)}`);

      if (isEmailServiceConfigured()) {
        await sendStaffInvitationEmail({
          recipientEmail: email,
          recipientName: name,
          roleLabel: template.label,
          badgeEmoji: template.badgeEmoji || '🛡️',
          jobDescription,
          teamConditions,
          workSchedule,
          salaryNgn,
          salaryCurrency,
          paydayRule,
          firstMonthRule,
          oneTimeSetupLink,
          expiresAtFormatted: expiresDate.toLocaleString('en-NG'),
        }).catch(() => null);
      }

      await writeAuditLog({
        eventType: 'admin_action',
        actorUserId: req.user!.id,
        details: { action: 'staff_invitation_created', invitationId, staffId, email, role, credentialMode, initialStatus, salaryNgn, salaryCurrency },
      }).catch(() => {});

      return res.status(201).json({
        ok: true,
        invitationId,
        staffId,
        userId: null,
        oneTimeSetupLink,
        oneTimeTempPassword,
        invitation: sanitizeStaffInvitationRow({
          id: String((unwrapFd53Row((invitationInsert.data?.data as Fd53RawRow) || {}).id) || ''),
          _id: String((unwrapFd53Row((invitationInsert.data?.data as Fd53RawRow) || {})._id) || ''),
          invitationid: invitationId,
          email,
          name,
          role,
          permissionsjson: requestedPerms,
          teamconditions: teamConditions,
          jobdescription: jobDescription,
          workdutiesjson: workDuties,
          workschedule: workSchedule,
          salaryngn: salaryNgn,
          salarycurrency: salaryCurrency,
          paydayrule: paydayRule,
          firstmonthrule: firstMonthRule,
          initialstatus: initialStatus,
          requiretermsapproval: requireTermsApproval,
          credentialmode: credentialMode,
          hastemppassword: Boolean(oneTimeTempPassword),
          linkedstaffid: staffId,
          status: 'pending',
          expiresat: expiresDate.toISOString(),
          invitedby: req.user!.id,
          createdat: now,
          updatedat: now,
        }),
      });
    } catch (err) {
      console.error('[POST /api/v1/owner/staff-invitations]', err);
      return res.status(500).json({
        ok: false,
        error: { code: 'staff_invitation_failed', message: err instanceof Error ? err.message : 'Unable to create staff invitation' },
      });
    }
  });

  const staffInvitationResend = async (req: AuthedRequest, res: Response) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const invitationId = decodeURIComponent(String(req.params.invitationId || ''));
      const invitationsRes = await fd53ListRows('staff_invitations', undefined, 500);
      const row = invitationsRes.items.find(
        (r) => String(r.invitationid) === invitationId || String(r.id) === invitationId
      );
      if (!row) {
        return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Invitation not found.' } });
      }
      const rawToken = crypto.randomBytes(24).toString('hex');
      const expiresDate = new Date(Date.now() + STAFF_INVITATION_TTL_DAYS * 86400 * 1000);
      const patched = await fd53PatchRow('staff_invitations', String(row.id), {
        tokenhash: hashStaffInviteToken(rawToken),
        status: 'pending',
        acceptedat: '',
        acceptedchecksjson: [],
        accepteddevicehint: '',
        expiresat: expiresDate.toISOString(),
        updatedat: new Date().toISOString(),
      });
      if (!patched.ok) {
        const formatted = formatFd53Failure(patched, 'resending staff invitation');
        return res.status(formatted.status).json(formatted.payload);
      }
      invalidateFd53TableCache('staff_invitations');
      ownerDashboardCache = null;
      const template = getStaffRoleTemplate(String(row.role || 'worker'));
      const oneTimeSetupLink = forcePublicInviteLink(`${resolvePublicOrigin(req)}/?staffInvite=${encodeURIComponent(invitationId)}&token=${encodeURIComponent(rawToken)}`);
      if (isEmailServiceConfigured()) {
        await sendStaffInvitationEmail({
          recipientEmail: String(row.email || ''),
          recipientName: String(row.name || 'Staff Member'),
          roleLabel: template.label,
          badgeEmoji: template.badgeEmoji || '🛡️',
          jobDescription: String(row.jobdescription || ''),
          teamConditions: String(row.teamconditions || ''),
          workSchedule: String(row.workschedule || ''),
          salaryNgn: Number(row.salaryngn || 0),
          salaryCurrency: String(row.salarycurrency || 'NGN'),
          paydayRule: String(row.paydayrule || ''),
          firstMonthRule: String(row.firstmonthrule || 'prorate'),
          oneTimeSetupLink,
          expiresAtFormatted: expiresDate.toLocaleString('en-NG'),
        }).catch(() => null);
      }
      return res.json({ ok: true, invitationId, oneTimeSetupLink });
    } catch (err) {
      console.error('[POST /api/v1/owner/staff-invitations/:id/resend]', err);
      return res.status(500).json({
        ok: false,
        error: { code: 'staff_invitation_resend_failed', message: err instanceof Error ? err.message : 'Unable to resend invitation' },
      });
    }
  };
  app.post('/api/v1/owner/staff-invitations/:invitationId/resend', requireAuth, requireStaffPermission('manage_staff'), staffInvitationResend);

  app.post('/api/v1/owner/staff-invitations/:invitationId/review', requireAuth, requireStaffPermission('manage_staff'), async (req: AuthedRequest, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const invitationId = decodeURIComponent(String(req.params.invitationId || ''));
      const action = String(req.body?.action || '').trim().toLowerCase();
      if (!['approve', 'reject', 'revoke'].includes(action)) {
        return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'action must be approve, reject or revoke.' } });
      }
      const invitationsRes = await fd53ListRows('staff_invitations', undefined, 500);
      const row = invitationsRes.items.find(
        (r) => String(r.invitationid) === invitationId || String(r.id) === invitationId
      );
      if (!row) {
        return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Invitation not found.' } });
      }
      const nextStatus = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'revoked';
      const isApproved = action === 'approve';
      const now = new Date().toISOString();
      const invitationPatch: Record<string, unknown> = { status: nextStatus, updatedat: now };
      if (isApproved) {
        invitationPatch.activatedat = now;
        invitationPatch.roleassignedat = now;
      }
      const patched = await fd53PatchRow('staff_invitations', String(row.id), invitationPatch);
      if (!patched.ok) {
        const formatted = formatFd53Failure(patched, 'reviewing staff invitation');
        return res.status(formatted.status).json(formatted.payload);
      }
      const linkedStaffId = String(row.linkedstaffid || '');
      if (linkedStaffId) {
        const staffRes = await fd53ListRows('staff_members', undefined, 500);
        const staffRow = staffRes.items.find(
          (s) => String(s.staffid) === linkedStaffId || String(s.id) === linkedStaffId
        );
        if (staffRow) {
          const staffPatch: Record<string, unknown> = {
            status: isApproved ? 'active' : 'disabled',
            updatedat: now,
          };
          if (isApproved) {
            // Activation also (re)applies the invited role and its permissions.
            const invitedRole = normalizeAssignableStaffRole(row.role);
            const invitedPermissions = parseJsonStringArray(row.permissionsjson);
            staffPatch.role = invitedRole;
            staffPatch.permissionsjson = normalizeDelegatablePermissions(
              invitedPermissions.length > 0 ? invitedPermissions : ROLE_DEFAULT_PERMISSIONS[invitedRole],
              invitedRole
            );
          }
          await fd53PatchRow('staff_members', String(staffRow.id), staffPatch).catch(() => null);
        }
      }
      invalidateFd53TableCache('staff_invitations');
      invalidateFd53TableCache('staff_members');
      ownerDashboardCache = null;
      await writeAuditLog({
        eventType: 'admin_action',
        actorUserId: req.user!.id,
        details: { action: `staff_invitation_${nextStatus}`, invitationId, linkedStaffId },
      }).catch(() => {});
      return res.json({ ok: true, invitationId, status: nextStatus });
    } catch (err) {
      console.error('[POST /api/v1/owner/staff-invitations/:id/review]', err);
      return res.status(500).json({
        ok: false,
        error: { code: 'staff_invitation_review_failed', message: err instanceof Error ? err.message : 'Unable to review invitation' },
      });
    }
  });

  app.get('/api/v1/staff/invitations/:invitationId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const invitationId = decodeURIComponent(String(req.params.invitationId || ''));
      const invitationsRes = await fd53ListRows('staff_invitations', undefined, 500);
      const row = invitationsRes.items.find(
        (r) => String(r.invitationid) === invitationId || String(r.id) === invitationId
      );
      if (!row) {
        return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'This invitation link is no longer valid.' } });
      }
      const status = String(row.status || 'pending');
      if (status === 'revoked' || status === 'rejected') {
        return res.status(410).json({ ok: false, error: { code: 'invitation_inactive', message: 'This invitation has been revoked.' } });
      }
      if (row.expiresat && new Date(String(row.expiresat)).getTime() < Date.now()) {
        return res.status(410).json({ ok: false, error: { code: 'invitation_expired', message: 'This invitation has expired. Ask the owner to resend it.' } });
      }
      return res.json({ ok: true, invitation: sanitizeStaffInvitationRow(row) });
    } catch (err) {
      console.error('[GET /api/v1/staff/invitations/:id]', err);
      return res.status(500).json({
        ok: false,
        error: { code: 'staff_invitation_load_failed', message: err instanceof Error ? err.message : 'Unable to load invitation' },
      });
    }
  });

  app.post('/api/v1/staff/invitations/:invitationId/accept', requireAuth, async (req: AuthedRequest, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const invitationId = decodeURIComponent(String(req.params.invitationId || ''));
      const token = String(req.body?.token || '').trim();
      const invitationsRes = await fd53ListRows('staff_invitations', undefined, 500);
      const row = invitationsRes.items.find(
        (r) => String(r.invitationid) === invitationId || String(r.id) === invitationId
      );
      if (!row) {
        return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'This invitation link is no longer valid.' } });
      }
      const status = String(row.status || 'pending');
      if (status === 'revoked' || status === 'rejected') {
        return res.status(410).json({ ok: false, error: { code: 'invitation_inactive', message: 'This invitation has been revoked.' } });
      }
      if (row.expiresat && new Date(String(row.expiresat)).getTime() < Date.now()) {
        return res.status(410).json({ ok: false, error: { code: 'invitation_expired', message: 'This invitation has expired. Ask the owner to resend it.' } });
      }
      if (!token || hashStaffInviteToken(token) !== String(row.tokenhash || '')) {
        return res.status(403).json({ ok: false, error: { code: 'invalid_invite_token', message: 'This invitation link is invalid or has expired.' } });
      }
      const acceptedChecks = Array.isArray(req.body?.acceptedChecks)
        ? req.body.acceptedChecks.map((c: unknown) => String(c || '').trim()).filter(Boolean).slice(0, 32)
        : [];
      const deviceHint = String(req.body?.deviceHint || '').trim().slice(0, 120);
      if (Boolean(row.requiretermsapproval) && acceptedChecks.length === 0) {
        return res.status(400).json({
          ok: false,
          error: {
            code: 'agreement_required',
            message: 'Please read and accept the team agreement before activating this account.',
          },
        });
      }
      const now = new Date().toISOString();
      const patched = await fd53PatchRow('staff_invitations', String(row.id), {
        status: 'accepted',
        acceptedat: now,
        acceptedchecksjson: acceptedChecks,
        accepteddevicehint: deviceHint,
        linkeduserid: String(row.linkeduserid || req.user!.id),
        updatedat: now,
      });
      if (!patched.ok) {
        const formatted = formatFd53Failure(patched, 'accepting staff invitation');
        return res.status(formatted.status).json(formatted.payload);
      }
      const linkedStaffId = String(row.linkedstaffid || '');
      const isAlreadyApproved = String(row.status || '').trim().toLowerCase() === 'approved';
      const requiresOwnerApproval =
        !isAlreadyApproved &&
        (normalizeAssignableStaffRole(row.role) === 'ambassador' ||
        String(row.initialstatus || 'active') === 'pending');
      if (linkedStaffId) {
        const staffRes = await fd53ListRows('staff_members', undefined, 500);
        const staffRow = staffRes.items.find(
          (s) => String(s.staffid) === linkedStaffId || String(s.id) === linkedStaffId
        );
        if (staffRow) {
          await fd53PatchRow('staff_members', String(staffRow.id), {
            userid: String(staffRow.userid || req.user!.id),
            status: requiresOwnerApproval ? 'pending' : 'active',
            updatedat: now,
          }).catch(() => null);
        }
      }
      invalidateFd53TableCache('staff_invitations');
      invalidateFd53TableCache('staff_members');
      ownerDashboardCache = null;
      await writeAuditLog({
        eventType: 'admin_action',
        actorUserId: req.user!.id,
        details: { action: 'staff_invitation_accepted', invitationId, linkedStaffId, requiresOwnerApproval },
      }).catch(() => {});
      return res.json({ ok: true, requiresOwnerApproval });
    } catch (err) {
      console.error('[POST /api/v1/staff/invitations/:id/accept]', err);
      return res.status(500).json({
        ok: false,
        error: { code: 'staff_invitation_accept_failed', message: err instanceof Error ? err.message : 'Unable to accept invitation' },
      });
    }
  });

  app.patch('/api/v1/owner/staff/:staffId', requireAuth, requireOwner, async (req: AuthedRequest, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const targetId = String(req.params.staffId);
      const staffRes = await fd53ListRows('staff_members', undefined, 500);
      const existing = staffRes.items.find(
        (s) => String(s.id) === targetId || String(s.staffid) === targetId || String(s.userid) === targetId
      );
      if (!existing?.id) {
        return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Staff member not found.' } });
      }

      const now = new Date().toISOString();
      const patch: Record<string, unknown> = { updatedat: now };
      if (typeof req.body?.username === 'string' && req.body.username.trim()) {
        patch.username = req.body.username.trim();
      }
      if (req.body?.role !== undefined) {
        patch.role = normalizeAssignableStaffRole(req.body.role);
        if (req.body?.permissions === undefined) {
          patch.permissionsjson = ROLE_DEFAULT_PERMISSIONS[patch.role as StaffRole];
        }
      }
      if (Array.isArray(req.body?.permissions)) {
        patch.permissionsjson = normalizeDelegatablePermissions(req.body.permissions);
      }
      if (req.body?.status !== undefined) {
        patch.status = normalizeStaffStatus(req.body.status);
      }
      if (typeof req.body?.password === 'string' && req.body.password.trim()) {
        if (req.body.password.trim().length < 8) {
          return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Password must be at least 8 characters.' } });
        }
        patch.passwordhash = hashStaffPassword(req.body.password.trim());
      }

      const upd = await fd53PatchRow('staff_members', String(existing.id), patch);
      if (!upd.ok) {
        const formatted = formatFd53Failure(upd, 'updating staff account');
        return res.status(formatted.status).json(formatted.payload);
      }

      // If staff account is disabled, revoke any active sessions immediately
      if (patch.status === 'disabled') {
        const staffEmailLower = String(existing.email || '').trim().toLowerCase();
        const staffUserId = String(existing.userid || '');
        const sesRes = await fd53ListRows('user_sessions', undefined, 500).catch(() => null);
        if (sesRes?.ok) {
          for (const s of sesRes.items) {
            const matchByUserId = staffUserId && String(s.userid || '') === staffUserId;
            const matchByEmail = staffEmailLower && String(s.email || '').trim().toLowerCase() === staffEmailLower;
            if ((matchByUserId || matchByEmail) && !s.revoked) {
              await fd53PatchRow('user_sessions', String(s.id), { revoked: true, updatedat: now }).catch(() => {});
            }
          }
        }
      }

      invalidateFd53TableCache('staff_members');
      ownerDashboardCache = null;
      const updatedMember = sanitizeStaffMemberRow({ ...existing, ...patch });

      await writeAuditLog({
        eventType: 'admin_action',
        actorUserId: req.user!.id,
        details: {
          action: 'staff_updated',
          staffId: updatedMember.staffId,
          role: updatedMember.role,
          status: updatedMember.status,
          permissions: updatedMember.permissions,
        },
      }).catch(() => {});

      return res.json({ ok: true, staffMember: updatedMember });
    } catch (err) {
      console.error('[PATCH /api/v1/owner/staff/:staffId]', err);
      return res.status(500).json({
        ok: false,
        error: { code: 'staff_update_failed', message: err instanceof Error ? err.message : 'Unable to update staff account' },
      });
    }
  });

  app.delete('/api/v1/owner/staff/:staffId', requireAuth, requireOwner, async (req: AuthedRequest, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const targetId = String(req.params.staffId);
      const staffRes = await fd53ListRows('staff_members', undefined, 500);
      const existing = staffRes.items.find(
        (s) => String(s.id) === targetId || String(s.staffid) === targetId || String(s.userid) === targetId
      );
      if (!existing?.id) {
        return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Staff member not found.' } });
      }
      const now = new Date().toISOString();
      {
        const staffEmailLower = String(existing.email || '').trim().toLowerCase();
        const staffUserId = String(existing.userid || '');
        if (staffUserId || staffEmailLower) {
          const sesRes = await fd53ListRows('user_sessions', undefined, 500).catch(() => null);
          if (sesRes?.ok) {
            for (const s of sesRes.items) {
              const matchByUserId = staffUserId && String(s.userid || '') === staffUserId;
              const matchByEmail = staffEmailLower && String(s.email || '').trim().toLowerCase() === staffEmailLower;
              if ((matchByUserId || matchByEmail) && !s.revoked) {
                await fd53PatchRow('user_sessions', String(s.id), { revoked: true, updatedat: now }).catch(() => {});
              }
            }
          }
        }
      }
      const delRes = await fd53DeleteRow('staff_members', String(existing.id));
      if (!delRes.ok) {
        await fd53PatchRow('staff_members', String(existing.id), { status: 'disabled', updatedat: now });
      }
      invalidateFd53TableCache('staff_members');
      ownerDashboardCache = null;

      await writeAuditLog({
        eventType: 'admin_action',
        actorUserId: req.user!.id,
        details: { action: 'staff_deleted', staffId: String(existing.staffid || existing.id), email: String(existing.email || '') },
      }).catch(() => {});

      return res.json({ ok: true, deletedId: existing.id });
    } catch (err) {
      console.error('[DELETE /api/v1/owner/staff/:staffId]', err);
      return res.status(500).json({
        ok: false,
        error: { code: 'staff_delete_failed', message: err instanceof Error ? err.message : 'Unable to delete staff account' },
      });
    }
  });

  app.post('/api/v1/owner/users/:userId/ban', requireAuth, requireStaffPermission('manage_users'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const userId = String(req.params.userId);
    if (userId === req.user!.id) {
      return res.status(400).json({ ok: false, error: { code: 'cannot_ban_self', message: 'Owner cannot ban own account' } });
    }
    const reason = String(req.body?.reason || 'Suspended by platform owner').trim();
    const [usersRes, bansRes, sessionsRes] = await Promise.all([
      fd53ListRows('users', undefined, 500),
      fd53ListRows('user_bans', undefined, 500),
      fd53ListRows('user_sessions', undefined, 500),
    ]);
    const uRow = usersRes.items.find((u) => String(u.id) === userId);
    const email = String(uRow?.email || '');
    if (String(uRow?.role || '').toLowerCase() === 'owner' || isConfiguredOwnerEmail(email)) {
      return res.status(400).json({ ok: false, error: { code: 'cannot_ban_owner', message: 'Cannot ban an owner account' } });
    }
    const now = new Date().toISOString();
    const existing = bansRes.items.find((b) => String(b.userid) === userId);
    if (existing?.id) {
      await fd53PatchRow('user_bans', String(existing.id), {
        banned: true,
        reason,
        bannedby: req.user!.id,
        bannedat: now,
        updatedat: now,
      });
    } else {
      await fd53InsertRow('user_bans', {
        userid: userId,
        email,
        banned: true,
        reason,
        bannedby: req.user!.id,
        bannedat: now,
        updatedat: now,
      });
    }
    // Revoke active sessions for immediate enforcement
    for (const s of sessionsRes.items) {
      if (String(s.userid) === userId && !s.revoked) {
        await fd53PatchRow('user_sessions', String(s.id), { revoked: true, updatedat: now }).catch(() => {});
      }
    }
    await writeAuditLog({
      eventType: 'user_banned',
      actorUserId: req.user!.id,
      details: { targetUserId: userId, targetEmail: email, reason },
    });
    return res.json({ ok: true, userId, banned: true, reason });
  });

  app.post('/api/v1/owner/users/:userId/unban', requireAuth, requireStaffPermission('manage_users'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const userId = String(req.params.userId);
    const bansRes = await fd53ListRows('user_bans', undefined, 500);
    const existing = bansRes.items.find((b) => String(b.userid) === userId);
    const now = new Date().toISOString();
    if (existing?.id) {
      await fd53PatchRow('user_bans', String(existing.id), {
        banned: false,
        unbannedat: now,
        updatedat: now,
      });
    }
    await writeAuditLog({
      eventType: 'user_unbanned',
      actorUserId: req.user!.id,
      details: { targetUserId: userId },
    });
    return res.json({ ok: true, userId, banned: false });
  });

  app.get('/api/v1/owner/users/:userId/activity', requireAuth, requireStaffPermission('manage_users'), async (req: AuthedRequest, res) => {
    const userId = String(req.params.userId);
    const [fx, loc, summary, purchasesRes, megaRes, intentItems, messagesRes, logs] = await Promise.all([
      getFxRates(),
      resolveVisitorLocaleAndCurrency(req, req.user!.id),
      buildWalletSummary(userId, 'NGN', await getFxRates()),
      fd53ListRows('purchases', undefined, 2000),
      fd53ListRows('mega_reservations', undefined, 2000),
      getPaymentService().listPaymentIntents({ userId }),
      fd53ListRows('owner_messages', undefined, 200),
      listAuditLogs({ actorUserId: userId, limit: 60 }),
    ]);
    const intentsRes = { items: intentItems };
    const balanceDisplay = convertFromNgn(summary.canonicalBalanceNgn, loc.currencyCode, fx);
    const tickets = [
      ...purchasesRes.items
        .filter((p) => String(p.userid || p.userId) === userId)
        .map((p) => ({
          cardId: String(p.cardid || p.cardId),
          number: Number(p.slotnumber ?? p.slotNumber ?? p.number ?? 0),
          roundNumber: Number(p.roundnumber ?? 1),
          amountNgn: Number(p.amount ?? 0),
          createdAt: String(p.createdat || p.createdAt || ''),
        })),
      ...megaRes.items
        .filter((r) => String(r.userid) === userId && String(r.status) === 'purchased')
        .map((r) => ({
          cardId: String(r.cardid),
          number: Number(r.number ?? 0),
          roundNumber: Number(r.roundnumber ?? 1),
          amountNgn: Number(r.amountpaidngn ?? MEGA_JACKPOT_SPEC.entryPriceNgn),
          createdAt: String(r.createdat || ''),
        })),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const intents = intentsRes.items
      .filter((i) => String(i.userid) === userId)
      .sort((a, b) => String(b.createdat || '').localeCompare(String(a.createdat || '')));

    const messages = messagesRes.items
      .filter((m) => String(m.userid) === userId)
      .sort((a, b) => String(b.createdat || '').localeCompare(String(a.createdat || '')));

    return res.json({
      ok: true,
      userId,
      wallet: { ...summary, displayBalance: balanceDisplay.formatted },
      tickets,
      paymentIntents: intents,
      messages,
      auditLogs: logs,
    });
  });

  app.post('/api/v1/owner/users/:userId/message', requireAuth, requireStaffPermission('manage_users', 'manage_support'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const userId = String(req.params.userId);
    const subject = String(req.body?.subject || '').trim() || 'Message from Nyvora Owner';
    const body = String(req.body?.body || '').trim();
    const category = String(req.body?.category || 'owner_notice').trim();
    if (!body || body.length < 2) {
      return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Message body is required' } });
    }
    const usersRes = await fd53ListRows('users', undefined, 500);
    const uRow = usersRes.items.find((u) => String(u.id) === userId);
    const email = String(uRow?.email || '');
    const now = new Date().toISOString();
    const messageId = `msg_${crypto.randomUUID()}`;
    const inserted = await fd53InsertRow('owner_messages', {
      messageid: messageId,
      userid: userId,
      recipientemail: email,
      senderuserid: req.user!.id,
      subject,
      body,
      category,
      isread: false,
      createdat: now,
    });
    if (!inserted.ok) return res.status(inserted.status).json(inserted.data);
    await fd53InsertRow('notifications', {
      userid: userId,
      title: subject,
      message: body,
      type: 'system',
      isread: false,
      createdat: now,
    }).catch(() => {});
    await writeAuditLog({
      eventType: 'owner_message',
      actorUserId: req.user!.id,
      details: { targetUserId: userId, subject, category, messageId },
    });
    return res.status(201).json({
      ok: true,
      message: { messageId, userId, recipientEmail: email, subject, body, category, isRead: false, createdAt: now },
    });
  });

  // Owner Prize Library Endpoints
  app.get('/api/v1/owner/prizes', requireAuth, requireStaffPermission('manage_cards'), async (_req, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const resList = await fd53ListRows('prize_library', undefined, 500);
      if (!resList.ok) {
        const formatted = formatFd53Failure(resList, 'loading prize library');
        return res.status(formatted.status).json(formatted.payload);
      }
      const prizes = resList.items.map((p) => {
        let parsedCarAttrs: Record<string, unknown> = {};
        if (typeof p.carattrs === 'string' && p.carattrs.trim()) {
          try {
            parsedCarAttrs = JSON.parse(p.carattrs) as Record<string, unknown>;
          } catch {
            parsedCarAttrs = {};
          }
        } else if (p.carattrs && typeof p.carattrs === 'object') {
          parsedCarAttrs = p.carattrs as Record<string, unknown>;
        }
        const rawPrimaryUrl = p.imageurl ? String(p.imageurl) : null;
        const media = normalizePrizeImages({
          rawImages: parsedCarAttrs.images,
          primaryImageId: extractImageIdFromUrl(rawPrimaryUrl),
          primaryImageUrl: rawPrimaryUrl,
        });
        return {
          ...p,
          images: media.images.map((img) => ({
            ...img,
            imageId: img.imageId || extractImageIdFromUrl(img.imageUrl),
          })),
          carAttrs: parsedCarAttrs,
        };
      });
      return res.json({ ok: true, prizes });
    } catch (err) {
      console.error('[GET /api/v1/owner/prizes]', err);
      return res.status(500).json({
        ok: false,
        error: {
          code: 'prize_library_load_failed',
          message: err instanceof Error ? err.message : 'Unable to load prize library',
        },
      });
    }
  });

  app.post('/api/v1/owner/prizes', requireAuth, requireStaffPermission('manage_cards'), async (req: AuthedRequest, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const name = String(req.body?.prizeName || req.body?.name || '').trim();
      const type = normalizePrizeType(req.body?.prizeType || req.body?.type || 'cash');
      const category = String(req.body?.prizeCategory || req.body?.category || 'General').trim();
      const description = String(req.body?.description || '').trim();
      const estimatedValue = Number(req.body?.estimatedValue ?? req.body?.estimatedValueNgn ?? 100000);
      const currency = String(req.body?.currency || 'NGN').trim().toUpperCase();
      const status = String(req.body?.status || 'active').trim().toLowerCase();
      const rawImageUrl = req.body?.imageUrl ? String(req.body.imageUrl).trim() : '';
      const media = normalizePrizeImages({
        rawImages: req.body?.images,
        primaryImageId: req.body?.imageId ? String(req.body.imageId) : extractImageIdFromUrl(rawImageUrl),
        primaryImageUrl: rawImageUrl || null,
        primaryImageSource: req.body?.imageSource ? (String(req.body.imageSource).trim() as PrizeImageSource) : 'upload',
      });
      const images = media.images.map((img) => ({
        ...img,
        imageId: img.imageId || extractImageIdFromUrl(img.imageUrl),
      }));
      const imageUrl = media.primaryImageUrl || rawImageUrl;
      const imageSource = media.primaryImageSource || (req.body?.imageSource ? String(req.body.imageSource).trim() : 'upload');
      let parsedAttrs: Record<string, unknown> = {};
      if (req.body?.carAttrs && typeof req.body.carAttrs === 'object') {
        parsedAttrs = { ...(req.body.carAttrs as Record<string, unknown>) };
      } else if (typeof req.body?.carAttrs === 'string' && req.body.carAttrs.trim()) {
        try {
          parsedAttrs = JSON.parse(req.body.carAttrs) as Record<string, unknown>;
        } catch {
          parsedAttrs = {};
        }
      }
      if (images.length > 0) parsedAttrs.images = images;
      const carAttrs = JSON.stringify(parsedAttrs);

      if (!name || !Number.isFinite(estimatedValue) || estimatedValue < 0) {
        return res.status(400).json({
          ok: false,
          error: { code: 'validation_error', message: 'Prize name and valid estimated value (>= 0) are required.' },
        });
      }

      const prizeKey = `prz_${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      const ins = await fd53InsertRow('prize_library', {
        prizekey: prizeKey,
        prizename: name,
        prizecategory: category,
        prizetype: type,
        description,
        estimatedvalue: estimatedValue,
        currency,
        status,
        imageurl: imageUrl,
        imagesource: imageSource,
        carattrs: carAttrs,
        createdat: now,
        updatedat: now,
      });
      if (!ins.ok) {
        const formatted = formatFd53Failure(ins, 'saving prize to library');
        return res.status(formatted.status).json(formatted.payload);
      }
      invalidateFd53TableCache('prize_library');
      const row = unwrapFd53Row((ins.data?.data as Fd53RawRow) || {});
      return res.status(201).json({ ok: true, prize: { ...row, images, carAttrs: parsedAttrs } });
    } catch (err) {
      console.error('[POST /api/v1/owner/prizes]', err);
      return res.status(500).json({
        ok: false,
        error: {
          code: 'prize_create_failed',
          message: err instanceof Error ? err.message : 'Unexpected failure creating prize',
        },
      });
    }
  });

  app.patch('/api/v1/owner/prizes/:id', requireAuth, requireStaffPermission('manage_cards'), async (req: AuthedRequest, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const id = String(req.params.id);
      const listRes = await fd53ListRows('prize_library', undefined, 500);
      if (!listRes.ok) {
        const formatted = formatFd53Failure(listRes, 'looking up prize in library');
        return res.status(formatted.status).json(formatted.payload);
      }
      const existing = listRes.items.find((p) => String(p.id) === id || String(p.prizekey) === id);
      if (!existing?.id) {
        return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Prize not found in library' } });
      }

      const updates: Record<string, unknown> = {
        updatedat: new Date().toISOString(),
      };
      if (req.body?.prizeName !== undefined) {
        const trimmedName = String(req.body.prizeName).trim();
        if (!trimmedName) {
          return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Prize name cannot be empty.' } });
        }
        updates.prizename = trimmedName;
      }
      if (req.body?.prizeCategory !== undefined) updates.prizecategory = String(req.body.prizeCategory).trim();
      if (req.body?.prizeType !== undefined) updates.prizetype = normalizePrizeType(req.body.prizeType);
      if (req.body?.description !== undefined) updates.description = String(req.body.description).trim();
      if (req.body?.estimatedValue !== undefined) {
        const val = Number(req.body.estimatedValue);
        if (!Number.isFinite(val) || val < 0) {
          return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Estimated value must be a valid number >= 0.' } });
        }
        updates.estimatedvalue = val;
      }
      if (req.body?.currency !== undefined) updates.currency = String(req.body.currency).trim().toUpperCase();
      if (req.body?.status !== undefined) updates.status = String(req.body.status).trim().toLowerCase();
      if (req.body?.imageSource !== undefined) updates.imagesource = String(req.body.imageSource).trim();

      let existingAttrs: Record<string, unknown> = {};
      if (typeof existing.carattrs === 'string' && existing.carattrs.trim()) {
        try {
          existingAttrs = JSON.parse(existing.carattrs) as Record<string, unknown>;
        } catch {
          existingAttrs = {};
        }
      } else if (existing.carattrs && typeof existing.carattrs === 'object') {
        existingAttrs = existing.carattrs as Record<string, unknown>;
      }
      let nextAttrs: Record<string, unknown> = { ...existingAttrs };
      if (req.body?.carAttrs !== undefined) {
        if (typeof req.body.carAttrs === 'object' && req.body.carAttrs !== null) {
          nextAttrs = { ...existingAttrs, ...(req.body.carAttrs as Record<string, unknown>) };
        } else if (typeof req.body.carAttrs === 'string' && req.body.carAttrs.trim()) {
          try {
            nextAttrs = { ...existingAttrs, ...(JSON.parse(req.body.carAttrs) as Record<string, unknown>) };
          } catch {
            // ignore
          }
        }
      }
      let syncedImages: ReturnType<typeof normalizePrizeImages>['images'] | null = null;
      if (req.body?.images !== undefined || req.body?.imageUrl !== undefined) {
        const incomingUrl = req.body?.imageUrl !== undefined ? String(req.body.imageUrl).trim() : (existing.imageurl ? String(existing.imageurl) : null);
        const normalizedMedia = normalizePrizeImages({
          rawImages: req.body?.images !== undefined ? req.body.images : existingAttrs.images,
          primaryImageId: req.body?.imageId ? String(req.body.imageId) : extractImageIdFromUrl(incomingUrl),
          primaryImageUrl: incomingUrl,
          primaryImageSource: req.body?.imageSource ? (String(req.body.imageSource).trim() as PrizeImageSource) : undefined,
        });
        syncedImages = normalizedMedia.images.map((img) => ({
          ...img,
          imageId: img.imageId || extractImageIdFromUrl(img.imageUrl),
        }));
        nextAttrs.images = syncedImages;
        const primaryUrl = normalizedMedia.primaryImageUrl || (req.body?.imageUrl !== undefined ? String(req.body.imageUrl).trim() : '');
        updates.imageurl = primaryUrl;
        if (normalizedMedia.primaryImageSource) {
          updates.imagesource = normalizedMedia.primaryImageSource;
        }
      }
      updates.carattrs = JSON.stringify(nextAttrs);

      const patch = await fd53PatchRow('prize_library', String(existing.id), updates);
      if (!patch.ok) {
        const formatted = formatFd53Failure(patch, 'updating prize in library');
        return res.status(formatted.status).json(formatted.payload);
      }
      invalidateFd53TableCache('prize_library');

      // Propagate updated images/specs to any linked game_configs referencing this prize
      if (syncedImages && syncedImages.length > 0) {
        const configsRes = await fd53ListRows('game_configs', undefined, 500).catch(() => null);
        if (configsRes?.ok) {
          for (const cfgRow of configsRes.items) {
            const json = (cfgRow.configjson && typeof cfgRow.configjson === 'object'
              ? { ...(cfgRow.configjson as Record<string, unknown>) }
              : {}) as Record<string, unknown>;
            const linkedId = String(json.prizeLibraryId || '').trim();
            if (!linkedId || (linkedId !== String(existing.id) && linkedId !== String(existing.prizekey || ''))) {
              continue;
            }
            const cardId = String(cfgRow.cardid || json.cardId || '').trim();
            if (!cardId) continue;
            const prevSpec = (json.prizeSpec && typeof json.prizeSpec === 'object'
              ? { ...(json.prizeSpec as Record<string, unknown>) }
              : {}) as Record<string, unknown>;
            prevSpec.images = syncedImages;
            prevSpec.imageUrl = syncedImages[0]?.imageUrl || null;
            prevSpec.imageId = syncedImages[0]?.imageId || extractImageIdFromUrl(syncedImages[0]?.imageUrl);
            prevSpec.imageSource = syncedImages[0]?.source || 'upload';
            json.prizeImages = syncedImages;
            json.prizeSpec = prevSpec;
            await fd53PatchRow('game_configs', String(cfgRow.id), {
              configjson: json,
              updatedat: new Date().toISOString(),
            }).catch(() => {});
            await linkPrizeImagesToCard(cardId, syncedImages).catch(() => {});
          }
          invalidateFd53TableCache('game_configs');
        }
      }

      return res.json({ ok: true, prizeId: existing.id, updates, images: syncedImages || undefined });
    } catch (err) {
      console.error('[PATCH /api/v1/owner/prizes/:id]', err);
      return res.status(500).json({
        ok: false,
        error: {
          code: 'prize_update_failed',
          message: err instanceof Error ? err.message : 'Unexpected failure updating prize',
        },
      });
    }
  });

  app.post('/api/v1/owner/prizes/:id/duplicate', requireAuth, requireStaffPermission('manage_cards'), async (req: AuthedRequest, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const id = String(req.params.id);
      const listRes = await fd53ListRows('prize_library', undefined, 500);
      if (!listRes.ok) {
        const formatted = formatFd53Failure(listRes, 'reading prize for duplication');
        return res.status(formatted.status).json(formatted.payload);
      }
      const existing = listRes.items.find((p) => String(p.id) === id || String(p.prizekey) === id);
      if (!existing?.id) {
        return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Prize not found' } });
      }

      const now = new Date().toISOString();
      const dupKey = `prz_${crypto.randomUUID()}`;
      const ins = await fd53InsertRow('prize_library', {
        prizekey: dupKey,
        prizename: `${String(existing.prizename || 'Prize')} (Copy)`,
        prizecategory: String(existing.prizecategory || 'General'),
        prizetype: String(existing.prizetype || 'cash'),
        description: String(existing.description || ''),
        estimatedvalue: Number(existing.estimatedvalue || 0),
        currency: String(existing.currency || 'NGN'),
        status: 'active',
        imageurl: String(existing.imageurl || ''),
        imagesource: String(existing.imagesource || 'upload'),
        carattrs: String(existing.carattrs || '{}'),
        createdat: now,
        updatedat: now,
      });
      if (!ins.ok) {
        const formatted = formatFd53Failure(ins, 'duplicating prize');
        return res.status(formatted.status).json(formatted.payload);
      }
      invalidateFd53TableCache('prize_library');
      const row = unwrapFd53Row((ins.data?.data as Fd53RawRow) || {});
      return res.status(201).json({ ok: true, prize: row });
    } catch (err) {
      console.error('[POST /api/v1/owner/prizes/:id/duplicate]', err);
      return res.status(500).json({
        ok: false,
        error: {
          code: 'prize_duplicate_failed',
          message: err instanceof Error ? err.message : 'Unexpected failure duplicating prize',
        },
      });
    }
  });

  app.post('/api/v1/owner/prizes/:id/archive', requireAuth, requireStaffPermission('manage_cards'), async (req: AuthedRequest, res) => {
    try {
      await ensureNyvoraTablesOnFd53();
      const id = String(req.params.id);
      const listRes = await fd53ListRows('prize_library', undefined, 500);
      if (!listRes.ok) {
        const formatted = formatFd53Failure(listRes, 'reading prize for archive');
        return res.status(formatted.status).json(formatted.payload);
      }
      const existing = listRes.items.find((p) => String(p.id) === id || String(p.prizekey) === id);
      if (!existing?.id) {
        return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Prize not found' } });
      }

      const currentStatus = String(existing.status || 'active').toLowerCase();
      const nextStatus = currentStatus === 'archived' ? 'active' : 'archived';
      const now = new Date().toISOString();
      const patch = await fd53PatchRow('prize_library', String(existing.id), {
        status: nextStatus,
        updatedat: now,
      });
      if (!patch.ok) {
        const formatted = formatFd53Failure(patch, 'updating prize archive status');
        return res.status(formatted.status).json(formatted.payload);
      }
      invalidateFd53TableCache('prize_library');
      return res.json({ ok: true, prizeId: existing.id, status: nextStatus });
    } catch (err) {
      console.error('[POST /api/v1/owner/prizes/:id/archive]', err);
      return res.status(500).json({
        ok: false,
        error: {
          code: 'prize_archive_failed',
          message: err instanceof Error ? err.message : 'Unexpected failure archiving prize',
        },
      });
    }
  });

  // Ads & Ad Submissions Endpoints (Public & User)
  app.get('/api/v1/ads/active', async (_req, res) => {
    await ensureNyvoraTablesOnFd53();
    const [adsRes, subRes] = await Promise.all([
      fd53ListRows('ads', undefined, 200),
      fd53ListRows('ad_submissions', undefined, 200),
    ]);
    const ads = (adsRes.ok ? adsRes.items : []).filter((a) => String(a.status || '').toLowerCase() === 'active');
    const adSubmissions = (subRes.ok ? subRes.items : []).filter((s) => String(s.status || '').toLowerCase() === 'approved');
    return res.json({ ok: true, ads, adSubmissions });
  });

  app.post('/api/v1/ads/:id/impression', async (req, res) => {
    await ensureNyvoraTablesOnFd53();
    const id = String(req.params.id);
    const [adsRes, subRes] = await Promise.all([
      fd53ListRows('ads', undefined, 200),
      fd53ListRows('ad_submissions', undefined, 200),
    ]);
    const ad = adsRes.items.find((a) => String(a.id) === id || String(a.adkey) === id);
    if (ad?.id) {
      const impressions = Number(ad.impressions || 0) + 1;
      await fd53PatchRow('ads', String(ad.id), { impressions, updatedat: new Date().toISOString() });
      return res.json({ ok: true, impressions });
    }
    const sub = subRes.items.find((s) => String(s.id) === id);
    if (sub?.id) {
      const impressions = Number(sub.impressions || 0) + 1;
      await fd53PatchRow('ad_submissions', String(sub.id), { impressions, updatedat: new Date().toISOString() });
      return res.json({ ok: true, impressions });
    }
    return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Ad not found' } });
  });

  app.post('/api/v1/ads/:id/click', async (req, res) => {
    await ensureNyvoraTablesOnFd53();
    const id = String(req.params.id);
    const [adsRes, subRes] = await Promise.all([
      fd53ListRows('ads', undefined, 200),
      fd53ListRows('ad_submissions', undefined, 200),
    ]);
    const ad = adsRes.items.find((a) => String(a.id) === id || String(a.adkey) === id);
    if (ad?.id) {
      const clicks = Number(ad.clicks || 0) + 1;
      const revenuengn = Number(ad.revenuengn || 0) + 50;
      await fd53PatchRow('ads', String(ad.id), { clicks, revenuengn, updatedat: new Date().toISOString() });
      return res.json({ ok: true, clicks, revenuengn });
    }
    const sub = subRes.items.find((s) => String(s.id) === id);
    if (sub?.id) {
      const clicks = Number(sub.clicks || 0) + 1;
      await fd53PatchRow('ad_submissions', String(sub.id), { clicks, updatedat: new Date().toISOString() });
      return res.json({ ok: true, clicks });
    }
    return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Ad not found' } });
  });

  app.post('/api/v1/ads/submit', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const title = String(req.body?.title || '').trim();
    const mediaType = String(req.body?.mediaType || 'banner').trim().toLowerCase();
    const mediaUrl = String(req.body?.mediaUrl || '').trim();
    const destinationUrl = String(req.body?.destinationUrl || '').trim();
    if (!title || !mediaUrl || !destinationUrl) {
      return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Title, media URL and destination URL are required' } });
    }
    const now = new Date().toISOString();
    const ins = await fd53InsertRow('ad_submissions', {
      userid: req.user!.id,
      username: req.user!.username || req.user!.email.split('@')[0],
      title,
      mediatype: mediaType,
      mediaurl: mediaUrl,
      destinationurl: destinationUrl,
      status: 'pending',
      impressions: 0,
      clicks: 0,
      createdat: now,
      updatedat: now,
    });
    if (!ins.ok) return res.status(ins.status).json(ins.data);
    const row = unwrapFd53Row((ins.data?.data as Fd53RawRow) || {});
    return res.status(201).json({ ok: true, submission: row });
  });

  // Owner/Staff Ads Management Endpoints
  app.get('/api/v1/owner/ads', requireAuth, requireStaffPermission('manage_ads'), async (_req, res) => {
    await ensureNyvoraTablesOnFd53();
    const listRes = await fd53ListRows('ads', undefined, 200);
    return res.json({ ok: true, ads: listRes.ok ? listRes.items : [] });
  });

  app.post('/api/v1/owner/ads', requireAuth, requireStaffPermission('manage_ads'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const title = String(req.body?.title || '').trim();
    const mediaType = String(req.body?.mediaType || 'banner').trim().toLowerCase();
    const mediaUrl = String(req.body?.mediaUrl || '').trim();
    const destinationUrl = String(req.body?.destinationUrl || '').trim();
    const networkType = String(req.body?.networkType || 'platform').trim();
    const startDate = String(req.body?.startDate || new Date().toISOString());
    const endDate = String(req.body?.endDate || new Date(Date.now() + 30 * 86400000).toISOString());
    const status = String(req.body?.status || 'active').trim().toLowerCase();

    if (!title || !mediaUrl || !destinationUrl) {
      return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Title, media URL and destination URL are required' } });
    }
    const adKey = `ad_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const ins = await fd53InsertRow('ads', {
      adkey: adKey,
      title,
      mediatype: mediaType,
      mediaurl: mediaUrl,
      destinationurl: destinationUrl,
      networktype: networkType,
      startdate: startDate,
      enddate: endDate,
      status,
      impressions: 0,
      clicks: 0,
      revenuengn: 0,
      createdby: req.user!.id,
      createdat: now,
      updatedat: now,
    });
    if (!ins.ok) return res.status(ins.status).json(ins.data);
    const row = unwrapFd53Row((ins.data?.data as Fd53RawRow) || {});
    await writeAuditLog({ eventType: 'admin_action', actorUserId: req.user!.id, details: { action: 'create_ad', adKey, title } });
    return res.status(201).json({ ok: true, ad: row });
  });

  app.patch('/api/v1/owner/ads/:id', requireAuth, requireStaffPermission('manage_ads'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const id = String(req.params.id);
    const listRes = await fd53ListRows('ads', undefined, 200);
    const existing = listRes.items.find((a) => String(a.id) === id || String(a.adkey) === id);
    if (!existing?.id) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Ad not found' } });
    }
    const patch: Record<string, unknown> = { updatedat: new Date().toISOString() };
    if (req.body?.title !== undefined) patch.title = String(req.body.title).trim();
    if (req.body?.mediaType !== undefined) patch.mediatype = String(req.body.mediaType).trim().toLowerCase();
    if (req.body?.mediaUrl !== undefined) patch.mediaurl = String(req.body.mediaUrl).trim();
    if (req.body?.destinationUrl !== undefined) patch.destinationurl = String(req.body.destinationUrl).trim();
    if (req.body?.networkType !== undefined) patch.networktype = String(req.body.networkType).trim();
    if (req.body?.status !== undefined) patch.status = String(req.body.status).trim().toLowerCase();
    if (req.body?.startDate !== undefined) patch.startdate = String(req.body.startDate);
    if (req.body?.endDate !== undefined) patch.enddate = String(req.body.endDate);

    const resPatch = await fd53PatchRow('ads', String(existing.id), patch);
    if (!resPatch.ok) return res.status(resPatch.status).json(resPatch.data);
    return res.json({ ok: true, adId: existing.id, updates: patch });
  });

  app.post('/api/v1/owner/ads/:id/archive', requireAuth, requireStaffPermission('manage_ads'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const id = String(req.params.id);
    const listRes = await fd53ListRows('ads', undefined, 200);
    const existing = listRes.items.find((a) => String(a.id) === id || String(a.adkey) === id);
    if (!existing?.id) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Ad not found' } });
    }
    const current = String(existing.status || 'active').toLowerCase();
    const nextStatus = current === 'archived' ? 'active' : 'archived';
    await fd53PatchRow('ads', String(existing.id), { status: nextStatus, updatedat: new Date().toISOString() });
    return res.json({ ok: true, adId: existing.id, status: nextStatus });
  });

  // Owner/Staff Ad Submissions Moderation Endpoints
  app.get('/api/v1/owner/ad-submissions', requireAuth, requireStaffPermission('manage_ads'), async (_req, res) => {
    await ensureNyvoraTablesOnFd53();
    const listRes = await fd53ListRows('ad_submissions', undefined, 200);
    return res.json({ ok: true, submissions: listRes.ok ? listRes.items : [] });
  });

  app.post('/api/v1/owner/ad-submissions/:id/moderate', requireAuth, requireStaffPermission('manage_ads'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const id = String(req.params.id);
    const action = String(req.body?.action || '').trim().toLowerCase();
    const rejectionReason = String(req.body?.rejectionReason || '').trim();
    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Action must be approve or reject' } });
    }
    const listRes = await fd53ListRows('ad_submissions', undefined, 200);
    const existing = listRes.items.find((s) => String(s.id) === id);
    if (!existing?.id) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Submission not found' } });
    }
    const status = action === 'approve' ? 'approved' : 'rejected';
    const patch: Record<string, unknown> = {
      status,
      updatedat: new Date().toISOString(),
    };
    if (action === 'reject') patch.rejectionreason = rejectionReason;
    await fd53PatchRow('ad_submissions', String(existing.id), patch);
    return res.json({ ok: true, submissionId: existing.id, status, rejectionReason: rejectionReason || null });
  });

  app.get('/api/v1/user/ads/submissions', requireAuth, async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const listRes = await fd53ListRows('ad_submissions', undefined, 200);
    const mySubmissions = (listRes.ok ? listRes.items : []).filter(
      (s) => String(s.userid) === req.user!.id
    );
    return res.json({ ok: true, submissions: mySubmissions });
  });

  // Owner Withdrawals Endpoints (PaymentService + Paystack Transfers readiness gated)
  app.get('/api/v1/owner/withdrawals', requireAuth, requireOwner, async (req: AuthedRequest, res) => {
    const cfg = await getOrInitPlatformConfig();
    const paymentService = getPaymentService();
    const [withdrawals, accounting, readiness] = await Promise.all([
      paymentService.listOwnerWithdrawals(),
      fetchAndComputeOwnerAccountingLedger(cfg.commissionBps, req.bearerToken),
      evaluatePaymentRailReadiness(),
    ]);
    return res.json({
      ok: true,
      withdrawals,
      financialLedger: accounting.financialLedger,
      readiness,
    });
  });

  app.post('/api/v1/owner/withdrawals/request', requireAuth, requireOwner, async (req: AuthedRequest, res) => {
    const readiness = await evaluatePaymentRailReadiness();
    if (!readiness.withdrawalsEnabled) {
      return res.status(503).json({
        ok: false,
        error: {
          code: 'payment_integration_disabled',
          message:
            readiness.readinessIssues[0] ||
            'Owner payouts are disabled until Paystack keys, transfers and the server ledger are active.',
          readinessIssues: readiness.readinessIssues,
        },
      });
    }

    const cfg = await getOrInitPlatformConfig();
    const payoutRail = String(req.body?.payoutRail || 'bank_transfer').trim().toLowerCase();
    const amountNgn = Number(req.body?.amountNgn || 0);
    const bankCode = payoutRail === 'crypto'
      ? `crypto:${String(req.body?.cryptoNetwork || 'USDT_TRC20').trim()}`
      : String(req.body?.bankCode || '044').trim();
    const accountNumber = payoutRail === 'crypto'
      ? String(req.body?.cryptoAddress || req.body?.accountNumber || '').trim()
      : String(req.body?.accountNumber || '').trim();
    const accountName = payoutRail === 'crypto'
      ? `Crypto (${String(req.body?.cryptoNetwork || 'USDT TRC20').trim()})`
      : String(req.body?.accountName || 'Platform Owner').trim();

    if (!Number.isFinite(amountNgn) || amountNgn <= 1000 || !accountNumber) {
      return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Valid amount (>₦1,000) and destination (account or wallet address) are required' } });
    }

    const accounting = await fetchAndComputeOwnerAccountingLedger(cfg.commissionBps, req.bearerToken);
    if (amountNgn > accounting.financialLedger.availableWithdrawalBalanceNgn) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'insufficient_withdrawable_balance',
          message: `Requested withdrawal of ₦${amountNgn.toLocaleString()} exceeds your available withdrawable balance of ₦${accounting.financialLedger.availableWithdrawalBalanceNgn.toLocaleString()}. (₦${accounting.financialLedger.reservedWinnerPayoutBalanceNgn.toLocaleString()} is currently reserved for active round winners and cannot be withdrawn).`,
        },
      });
    }

    const now = new Date().toISOString();
    const withdrawalId = `wd_${crypto.randomUUID()}`;
    const reference = `REF-WD-${Date.now()}`;
    const row = await getPaymentService().insertOwnerWithdrawal({
      withdrawalid: withdrawalId,
      userid: req.user!.id,
      amountngn: amountNgn,
      status: 'pending',
      bankcode: bankCode,
      accountnumber: accountNumber,
      accountname: accountName,
      reference,
      destination: accountNumber,
      createdat: now,
      updatedat: now,
    });
    ownerDashboardCache = null;
    await writeAuditLog({
      eventType: 'admin_action',
      actorUserId: req.user!.id,
      details: {
        action: 'owner_withdrawal_requested',
        withdrawalId,
        amountNgn,
        payoutRail,
        bankCode,
        accountNumber,
        availableBalanceBefore: accounting.financialLedger.availableWithdrawalBalanceNgn,
        availableBalanceAfter: Math.max(0, accounting.financialLedger.availableWithdrawalBalanceNgn - amountNgn),
      },
    });
    return res.status(201).json({ ok: true, withdrawal: row, financialLedger: accounting.financialLedger });
  });

  app.patch('/api/v1/owner/withdrawals/:id/status', requireAuth, requireOwner, async (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const status = String(req.body?.status || '').trim().toLowerCase();
    if (!['pending', 'processing', 'paid', 'failed'].includes(status)) {
      return res.status(400).json({ ok: false, error: { code: 'invalid_status', message: 'Status must be pending, processing, paid, or failed' } });
    }
    const paymentService = getPaymentService();
    const existing = await paymentService.findOwnerWithdrawal(id);
    if (!existing?.id) {
      return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Withdrawal not found' } });
    }

    // Safety rule: Never mark a withdrawal paid simply because request was submitted or via manual click without provider settlement
    if (status === 'paid' && String(existing.finalsettlementstatus || '') !== 'settled') {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'settlement_required',
          message: 'Withdrawal cannot be marked paid manually without verified provider settlement from a Paystack transfer webhook.',
        },
      });
    }

    if (status === 'processing') {
      const readiness = await evaluatePaymentRailReadiness();
      if (!readiness.withdrawalsEnabled) {
        return res.status(503).json({
          ok: false,
          error: {
            code: 'payment_integration_disabled',
            message:
              readiness.readinessIssues[0] ||
              'Real-money payouts are disabled until Paystack keys, transfers and the server ledger are active.',
            readinessIssues: readiness.readinessIssues,
          },
        });
      }

      const payoutReference = String(existing.reference || existing.withdrawalid || existing.id);
      if (String(existing.bankcode || '').startsWith('crypto:')) {
        return res.status(400).json({
          ok: false,
          error: {
            code: 'unsupported_payout_rail',
            message: 'Crypto payouts are not supported. Use a Nigerian bank account for Paystack Transfers.',
          },
        });
      }

      // All withdrawals route through Paystack Transfers. Afriex payouts are disabled.
      const payoutRes = await callPaystackTransferApi({
        withdrawalId: payoutReference,
        amountNgn: Number(existing.amountngn || 0),
        destinationAccount: String(existing.accountnumber || existing.destination || ''),
        bankCode: String(existing.bankcode || ''),
        accountName: String(existing.accountname || 'Owner'),
        idempotencyKey: payoutReference,
        userId: String(existing.userid || ''),
      });

      const nextStatus = payoutRes.processingStatus; // 'processing' or 'failed'
      await paymentService.updateOwnerWithdrawal(existing.id, {
        status: nextStatus,
        reference: payoutRes.reference || payoutReference,
        recipientdetails: String(existing.destination || existing.accountnumber || ''),
        providerresponse: JSON.stringify(payoutRes.providerResponse),
        processingstatus: nextStatus,
        finalsettlementstatus: payoutRes.finalSettlementStatus,
        updatedat: new Date().toISOString(),
      });
      ownerDashboardCache = null;
      await writeAuditLog({
        eventType: 'paystack_withdraw',
        actorUserId: req.user!.id,
        details: {
          withdrawalId: existing.id,
          status: nextStatus,
          paystackReference: payoutRes.reference || payoutReference,
          success: payoutRes.success,
        },
      });
      if (payoutRes.errorCode === 'withdrawals_unavailable') {
        return res.status(503).json({
          ok: false,
          withdrawalId: existing.id,
          error: {
            code: 'withdrawals_unavailable',
            message: PAYSTACK_WITHDRAWALS_UPGRADE_MESSAGE,
          },
        });
      }
      return res.json({
        ok: true,
        withdrawalId: existing.id,
        status: nextStatus,
        payoutResult: payoutRes,
        message: payoutRes.success
          ? 'Paystack transfer initiated successfully. Status set to processing, awaiting final webhook settlement.'
          : `Paystack Transfer API reported failure: ${payoutRes.errorMessage}`,
      });
    }

    await paymentService.updateOwnerWithdrawal(existing.id, {
      status: status as 'pending' | 'processing' | 'paid' | 'failed',
      updatedat: new Date().toISOString(),
    });
    ownerDashboardCache = null;
    await writeAuditLog({
      eventType: 'admin_action',
      actorUserId: req.user!.id,
      details: { action: 'update_withdrawal_status', withdrawalId: existing.id, status },
    });
    return res.json({ ok: true, withdrawalId: existing.id, status });
  });

  // Owner Migration Snapshot Export (exports wallet transactions, ledger entries, payment intents, owner withdrawals — zero secrets)
  app.get('/api/v1/owner/payments/migration-export', requireAuth, requireOwner, async (_req, res) => {
    const snapshot = await getPaymentService().exportSnapshotForMigration();
    return res.json({
      ok: true,
      ...snapshot,
    });
  });

  // Card Revenue Splits Endpoints
  app.get('/api/v1/owner/cards/:cardId/splits', requireAuth, requireStaffPermission('manage_pricing', 'view_financials'), async (req, res) => {
    await ensureNyvoraTablesOnFd53();
    const cardId = String(req.params.cardId);
    const listRes = await fd53ListRows('card_revenue_splits', undefined, 200);
    const match = listRes.items.find((s) => String(s.cardid) === cardId);
    if (!match) {
      return res.json({
        ok: true,
        split: { cardId, platformCommissionBps: 1000, ownerBps: 9000, adRevenueBps: 10000 },
      });
    }
    return res.json({
      ok: true,
      split: {
        cardId,
        platformCommissionBps: Number(match.platformcommissionbps ?? 1000),
        ownerBps: Number(match.ownerbps ?? 9000),
        adRevenueBps: Number(match.adrevenuebps ?? 10000),
        updatedAt: match.updatedat,
      },
    });
  });

  app.patch('/api/v1/owner/cards/:cardId/splits', requireAuth, requireStaffPermission('manage_pricing'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const cardId = String(req.params.cardId);
    const platformCommissionBps = Number(req.body?.platformCommissionBps ?? 1000);
    const ownerBps = Number(req.body?.ownerBps ?? 9000);
    const adRevenueBps = Number(req.body?.adRevenueBps ?? 10000);

    const listRes = await fd53ListRows('card_revenue_splits', undefined, 200);
    const match = listRes.items.find((s) => String(s.cardid) === cardId);
    const now = new Date().toISOString();
    if (match?.id) {
      await fd53PatchRow('card_revenue_splits', String(match.id), {
        platformcommissionbps: platformCommissionBps,
        ownerbps: ownerBps,
        adrevenuebps: adRevenueBps,
        updatedat: now,
      });
    } else {
      await fd53InsertRow('card_revenue_splits', {
        cardid: cardId,
        platformcommissionbps: platformCommissionBps,
        ownerbps: ownerBps,
        adrevenuebps: adRevenueBps,
        updatedat: now,
      });
    }
    await writeAuditLog({
      eventType: 'admin_action',
      actorUserId: req.user!.id,
      details: { action: 'update_card_revenue_split', cardId, platformCommissionBps, ownerBps, adRevenueBps },
    });
    return res.json({ ok: true, cardId, split: { cardId, platformCommissionBps, ownerBps, adRevenueBps } });
  });

  // Reconcile payment status on active backend (or delegate to FD53 when active)
  app.post('/api/v1/owner/payments/:intentId/status', requireAuth, requireStaffPermission('view_financials'), async (req: AuthedRequest, res) => {
    const intentId = String(req.params.intentId);
    if (resolvePaymentBackendId() === 'aistudio') {
      const paymentService = getPaymentService();
      const stored = await paymentService.findPaymentIntentByIdOrRef(intentId);
      if (!stored) {
        return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Payment intent not found' } });
      }
      return res.json({ ok: true, paymentIntent: stored });
    }
    const fd53Res = await callFd53(`/owner/payments/${encodeURIComponent(intentId)}/status`, {
      method: 'POST',
      bearerToken: req.bearerToken,
      body: req.body || {},
      screenSource: 'owner_payment_status',
    });
    if (fd53Res.ok) {
      invalidateFd53TableCache('wallet_transactions');
      invalidateFd53TableCache('ledger_entries');
      invalidateFd53TableCache('payment_intents');
    }
    return res.status(fd53Res.status).json(fd53Res.data);
  });

  app.post('/api/v1/owner/game-types', requireAuth, requireStaffPermission('manage_cards'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const rawKey = String(req.body?.typeKey || req.body?.name || '').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    const name = String(req.body?.name || '').trim();
    const description = String(req.body?.description || '').trim();
    const minSlots = Math.max(2, Number(req.body?.minSlots ?? 10));
    const maxSlots = Math.max(minSlots, Number(req.body?.maxSlots ?? 1000));
    const supportsMultiWinner = Boolean(req.body?.supportsMultiWinner ?? true);
    const supportsVehiclePrize = Boolean(req.body?.supportsVehiclePrize ?? false);

    if (!rawKey || !name) {
      return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Game type key and name are required' } });
    }
    const existingRes = await fd53ListRows('game_types', undefined, 100);
    if (existingRes.ok && existingRes.items.some((g) => String(g.typekey) === rawKey)) {
      return res.status(409).json({ ok: false, error: { code: 'duplicate_game_type', message: `Game type ${rawKey} already exists` } });
    }
    const now = new Date().toISOString();
    const inserted = await fd53InsertRow('game_types', {
      typekey: rawKey,
      name,
      description,
      minslots: minSlots,
      maxslots: maxSlots,
      supportsmultiwinner: supportsMultiWinner,
      supportsvehicleprize: supportsVehiclePrize,
      enabled: true,
      createdat: now,
    });
    if (!inserted.ok) return res.status(inserted.status).json(inserted.data);
    await writeAuditLog({
      eventType: 'game_type_added',
      actorUserId: req.user!.id,
      details: { typeKey: rawKey, name, minSlots, maxSlots, supportsMultiWinner, supportsVehiclePrize },
    });
    return res.status(201).json({
      ok: true,
      gameType: { typeKey: rawKey, name, description, minSlots, maxSlots, supportsMultiWinner, supportsVehiclePrize, enabled: true, createdAt: now },
    });
  });

  app.get('/api/v1/owner/modules', requireAuth, requireStaffPermission('manage_modules'), async (_req, res) => {
    await ensureNyvoraTablesOnFd53();
    const [modRes, recRes] = await Promise.all([
      fd53ListRows('work_modules', undefined, 100),
      fd53ListRows('work_module_records', undefined, 300),
    ]);
    return res.json({ ok: true, modules: modRes.items, records: recRes.items });
  });

  app.post('/api/v1/owner/modules', requireAuth, requireStaffPermission('manage_modules'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const title = String(req.body?.title || '').trim();
    const rawKey = String(req.body?.moduleKey || title).trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    const description = String(req.body?.description || '').trim();
    const category = String(req.body?.category || 'operations').trim();
    const icon = String(req.body?.icon || 'layers').trim();
    const fields = Array.isArray(req.body?.fields) ? req.body.fields.map(String) : ['notes'];
    if (!title || !rawKey) {
      return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Module title is required' } });
    }
    const modRes = await fd53ListRows('work_modules', undefined, 100);
    if (modRes.ok && modRes.items.some((m) => String(m.modulekey) === rawKey)) {
      return res.status(409).json({ ok: false, error: { code: 'duplicate_module', message: `Module ${rawKey} already exists` } });
    }
    const now = new Date().toISOString();
    const inserted = await fd53InsertRow('work_modules', {
      modulekey: rawKey,
      title,
      description,
      category,
      icon,
      enabled: true,
      fieldsjson: fields,
      createdby: req.user!.id,
      createdat: now,
      updatedat: now,
    });
    if (!inserted.ok) return res.status(inserted.status).json(inserted.data);
    await writeAuditLog({
      eventType: 'work_module_action',
      actorUserId: req.user!.id,
      details: { action: 'create_work_module', moduleKey: rawKey, title, category },
    });
    return res.status(201).json({ ok: true, module: { moduleKey: rawKey, title, description, category, icon, enabled: true, fields, createdAt: now } });
  });

  app.patch('/api/v1/owner/modules/:moduleKey', requireAuth, requireStaffPermission('manage_modules'), async (req: AuthedRequest, res) => {
    const moduleKey = String(req.params.moduleKey);
    const modRes = await fd53ListRows('work_modules', undefined, 100);
    const match = modRes.items.find((m) => String(m.modulekey) === moduleKey || String(m.id) === moduleKey);
    if (!match) return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Module not found' } });
    const patch: Record<string, unknown> = { updatedat: new Date().toISOString() };
    if (typeof req.body?.enabled === 'boolean') patch.enabled = req.body.enabled;
    if (typeof req.body?.title === 'string' && req.body.title.trim()) patch.title = req.body.title.trim();
    if (typeof req.body?.description === 'string') patch.description = req.body.description.trim();
    await fd53PatchRow('work_modules', String(match.id), patch);
    await writeAuditLog({
      eventType: 'work_module_action',
      actorUserId: req.user!.id,
      details: { action: 'update_work_module', moduleKey, ...patch },
    });
    return res.json({ ok: true, moduleKey, ...patch });
  });

  app.get('/api/v1/owner/modules/:moduleKey/records', requireAuth, requireStaffPermission('manage_modules'), async (req, res) => {
    const moduleKey = String(req.params.moduleKey);
    const recRes = await fd53ListRows('work_module_records', undefined, 400);
    const records = recRes.items.filter((r) => String(r.modulekey) === moduleKey);
    return res.json({ ok: true, moduleKey, records });
  });

  app.post('/api/v1/owner/modules/:moduleKey/records', requireAuth, requireStaffPermission('manage_modules'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const moduleKey = String(req.params.moduleKey);
    const title = String(req.body?.title || '').trim();
    const status = String(req.body?.status || 'open').trim();
    const priority = String(req.body?.priority || 'normal').trim();
    const assignedTo = req.body?.assignedTo ? String(req.body.assignedTo).trim() : '';
    const userId = req.body?.userId ? String(req.body.userId).trim() : '';
    const payload = (req.body?.payload as Record<string, unknown> | undefined) || {};
    if (!title) {
      return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Record title is required' } });
    }
    const now = new Date().toISOString();
    const recordId = `modrec_${crypto.randomUUID()}`;
    const inserted = await fd53InsertRow('work_module_records', {
      recordid: recordId,
      modulekey: moduleKey,
      userid: userId,
      assignedto: assignedTo,
      title,
      status,
      priority,
      payloadjson: payload,
      createdby: req.user!.id,
      createdat: now,
      updatedat: now,
    });
    if (!inserted.ok) return res.status(inserted.status).json(inserted.data);
    const row = unwrapFd53Row((inserted.data?.data as Fd53RawRow) || {});
    await writeAuditLog({
      eventType: 'work_module_action',
      actorUserId: req.user!.id,
      details: { action: 'create_module_record', moduleKey, recordId, title, status },
    });
    return res.status(201).json({
      ok: true,
      record: { id: String(row.id || recordId), recordId, moduleKey, userId: userId || null, assignedTo: assignedTo || null, title, status, priority, payload, createdBy: req.user!.id, createdAt: now, updatedAt: now },
    });
  });

  app.patch('/api/v1/owner/modules/:moduleKey/records/:recordId', requireAuth, requireStaffPermission('manage_modules'), async (req: AuthedRequest, res) => {
    const moduleKey = String(req.params.moduleKey);
    const recordId = String(req.params.recordId);
    const recRes = await fd53ListRows('work_module_records', undefined, 400);
    const match = recRes.items.find(
      (r) => String(r.modulekey) === moduleKey && (String(r.id) === recordId || String(r.recordid) === recordId)
    );
    if (!match) return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Module record not found' } });
    const patch: Record<string, unknown> = { updatedat: new Date().toISOString() };
    if (typeof req.body?.status === 'string') patch.status = req.body.status;
    if (typeof req.body?.title === 'string' && req.body.title.trim()) patch.title = req.body.title.trim();
    if (typeof req.body?.priority === 'string') patch.priority = req.body.priority;
    if (typeof req.body?.assignedTo === 'string') patch.assignedto = req.body.assignedTo;
    if (req.body?.payload && typeof req.body.payload === 'object') patch.payloadjson = req.body.payload;
    await fd53PatchRow('work_module_records', String(match.id), patch);
    await writeAuditLog({
      eventType: 'work_module_action',
      actorUserId: req.user!.id,
      details: { action: 'update_module_record', moduleKey, recordId, ...patch },
    });
    return res.json({ ok: true, moduleKey, recordId, ...patch });
  });

  app.patch('/api/v1/owner/support/tickets/:ticketId', requireAuth, requireStaffPermission('manage_support'), async (req: AuthedRequest, res) => {
    await ensureNyvoraTablesOnFd53();
    const ticketId = String(req.params.ticketId);
    const status = String(req.body?.status || 'resolved').trim().toLowerCase();
    const reply = String(req.body?.reply ?? req.body?.ownerReply ?? '').trim();
    const attachmentUrl = req.body?.attachmentUrl ? String(req.body.attachmentUrl).trim() : null;
    const attachmentName = req.body?.attachmentName ? String(req.body.attachmentName).trim() : null;
    const [ticketsRes, msgsRes] = await Promise.all([
      fd53ListRows('support_tickets', undefined, 200),
      fd53ListRows('support_messages', undefined, 500),
    ]);
    const ticket = ticketsRes.items.find((t) => String(t.id) === ticketId);
    if (!ticket) return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Ticket not found' } });

    const now = new Date().toISOString();
    const patchRes = await fd53PatchRow('support_tickets', ticketId, { status, updatedat: now });
    if (!patchRes.ok) return res.status(patchRes.status).json(patchRes.data);

    // Mark unread player messages as read by owner when viewing/responding
    for (const m of (msgsRes.ok ? msgsRes.items : [])) {
      if (String(m.ticketid || '') === ticketId && !Boolean(m.isreadbyowner)) {
        await fd53PatchRow('support_messages', String(m.id), { isreadbyowner: true }).catch(() => {});
      }
    }

    let createdMessage: Record<string, unknown> | null = null;
    if (reply || attachmentUrl) {
      const msgText = reply || (attachmentName ? `Attached file: ${attachmentName}` : 'Attachment');
      const insMsg = await fd53InsertRow('support_messages', {
        messageid: `msg_${crypto.randomUUID()}`,
        ticketid: ticketId,
        senderuserid: req.user!.id,
        senderrole: 'owner',
        sendername: req.user!.username || 'Nyvora Support',
        body: msgText,
        attachmenturl: attachmentUrl || '',
        attachmentname: attachmentName || '',
        isreadbyuser: false,
        isreadbyowner: true,
        createdat: now,
      });
      if (insMsg.ok) {
        const msgRow = unwrapFd53Row((insMsg.data?.data as Fd53RawRow) || {});
        createdMessage = {
          id: String(msgRow.id || ''),
          messageId: String(msgRow.messageid || msgRow.id || ''),
          ticketId,
          senderUserId: req.user!.id,
          senderRole: 'owner',
          senderName: req.user!.username || 'Nyvora Support',
          body: msgText,
          attachmentUrl,
          attachmentName,
          isReadByUser: false,
          isReadByOwner: true,
          createdAt: now,
        };
      }
      if (ticket.userid) {
        await fd53InsertRow('owner_messages', {
          messageid: `tkt_${crypto.randomUUID()}`,
          userid: String(ticket.userid),
          senderuserid: req.user!.id,
          subject: `Re: ${String(ticket.subject || 'Support Ticket')}`,
          body: msgText,
          category: 'support_reply',
          isread: false,
          createdat: now,
        }).catch(() => {});
      }
    }

    invalidateFd53TableCache('support_tickets');
    invalidateFd53TableCache('support_messages');
    ownerDashboardCache = null;

    await writeAuditLog({
      eventType: 'admin_action',
      actorUserId: req.user!.id,
      details: { action: 'update_support_ticket', ticketId, status },
    });
    return res.json({ ok: true, ticketId, status, ...(createdMessage ? { message: createdMessage } : {}) });
  });

  // Flutter Codebase Explorer & GitHub Export Endpoints
  function collectFiles(dir: string, base = ''): string[] {
    if (!fs.existsSync(dir)) return [];
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    let results: string[] = [];
    for (const entry of entries) {
      const rel = base ? `${base}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        results = results.concat(collectFiles(path.join(dir, entry.name), rel));
      } else {
        results.push(rel);
      }
    }
    return results.sort();
  }

  app.get('/api/flutter/tree', (_req, res) => {
    res.json({ files: collectFiles(FLUTTER_ROOT) });
  });

  app.get('/api/flutter/file', (req, res) => {
    const rel = String(req.query.path || '');
    const resolved = path.resolve(FLUTTER_ROOT, rel);
    if (!resolved.startsWith(FLUTTER_ROOT) || !fs.existsSync(resolved)) {
      return res.status(404).json({ error: 'File not found' });
    }
    return res.json({ path: rel, content: fs.readFileSync(resolved, 'utf8') });
  });

  app.get('/api/export/flutter.zip', (_req, res) => {
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="nyvora-flutter-app.zip"');
    const archive = createZipArchiver({ zlib: { level: 9 } });
    archive.on('error', (err: ArchiverError) => {
      if (!res.headersSent) {
        res.status(500).send({ error: err.message });
      }
    });
    archive.pipe(res);
    archive.directory(FLUTTER_ROOT, 'nyvora');
    archive.finalize();
  });

  // Guard: never allow unmatched /api/* calls to fall through to Vite/SPA HTML fallback
  app.use('/api', (_req, res) => {
    return res.status(404).json({
      ok: false,
      error: {
        code: 'api_route_not_found',
        message: 'API route not found',
      },
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use((req, res, next) => {
      if (req.method === 'GET' && !req.path.startsWith('/api')) {
        const origSetHeader = res.setHeader.bind(res);
        res.setHeader = ((name: string, value: number | string | readonly string[]) => {
          if (
            name.toLowerCase() === 'cache-control' &&
            (req.path === '/' || !req.path.includes('.') || req.path.endsWith('.html'))
          ) {
            return origSetHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
          return origSetHeader(name, value);
        }) as typeof res.setHeader;
        if (req.path === '/' || !req.path.includes('.') || req.path.endsWith('.html')) {
          origSetHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        }
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[ExpressError]', err);
    if (res.headersSent) return;
    const errObj = err as { type?: string; status?: number; statusCode?: number; message?: string } | null;
    if (errObj?.type === 'entity.too.large' || errObj?.status === 413 || errObj?.statusCode === 413) {
      return res.status(413).json({
        ok: false,
        error: {
          code: 'payload_too_large',
          message: 'Uploaded payload exceeds the 10 MB limit. Please upload a smaller or compressed image.',
        },
      });
    }
    if (errObj?.type === 'entity.parse.failed' || errObj?.status === 400 || errObj?.statusCode === 400) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'invalid_json',
          message: errObj?.message || 'Malformed JSON request body',
        },
      });
    }
    const status =
      typeof errObj?.status === 'number' && errObj.status >= 400 && errObj.status < 600
        ? errObj.status
        : 500;
    return res.status(status).json({
      ok: false,
      error: {
        code: 'server_error',
        message: err instanceof Error ? err.message : 'Unexpected server error',
      },
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Nyvora FD53-connected global server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
