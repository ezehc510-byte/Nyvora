import { deleteApp, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User as FirebaseAuthUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadString } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';
import { OWNER_BOOTSTRAP_EMAIL } from './backendConfig';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  storage,
  testFirestoreConnection,
} from './firebaseClient';
import {
  buildSupportedCountriesWithRules,
  buildSupportedCurrenciesList,
  DEFAULT_KYC_THRESHOLD_NGN,
  getCachedFxBundle,
  getCountryOptionForLocale,
  getLiveFxBundle,
  isValidIsoCountryCode,
  makeMoneyDisplay,
  resolveCountryRuleFromMap,
  type FxRateBundle,
} from './currencyRegistry';
import {
  CANONICAL_FD53_MEGA_DEFAULTS,
  DEFAULT_GAME_TYPES,
  LEXUS_EXTERIOR_IMAGE_URL,
  LEXUS_INTERIOR_IMAGE_URL,
  restoreFd53GamesAndConfigToFirestore,
} from './firebaseGameRestoration';
import { getSymbolForNumber } from './numberSymbols';
import {
  getStaffRoleTemplate,
  isStaffRole,
  STAFF_ROLE_TEMPLATES,
  TEAM_CONDITION_CHECKLIST,
} from './staffRoleTemplates';
import type {
  AdItem,
  AdRevenueConfig,
  AnnouncementItem,
  AppNotification,
  CardFinancialBreakdown,
  CardSlot,
  ChatMessage,
  CheckoutQuote,
  CountryOption,
  CountryRule,
  DailyPostItem,
  DirectMessageItem,
  GameTypeSpec,
  HelpCentreChatMessage,
  MoneyDisplay,
  NyvoraCard,
  OwnerDashboardData,
  OwnerUserSummary,
  PaymentIntentRecord,
  PaymentProviderDescriptor,
  PlatformConfigResponse,
  PlayerProfile,
  PrizeImageItem,
  PrizeItem,
  PrizeSpec,
  ReferralProfile,
  StaffActivityLogItem,
  StaffIdentityVerificationItem,
  StaffInvitationItem,
  StaffMemberItem,
  StaffPayrollRecordItem,
  StaffPayoutAccountItem,
  StaffPermission,
  StaffPortalOverview,
  StaffPresenceItem,
  StaffRole,
  StaffTaskItem,
  StaffWarningItem,
  SupportTicket,
  SupportTicketMessage,
  User,
  UserRole,
  WalletSummary,
  WalletTransaction,
  WinnerPayoutChoiceItem,
  WinnerRecord,
} from '../types/nyvora';

export class FirebaseApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(message: string, status = 400, code = 'firebase_error') {
    super(message);
    this.name = 'FirebaseApiError';
    this.status = status;
    this.code = code;
  }
}

// Multi-country currency & compliance catalog lives in ./currencyRegistry.ts (shared with ISO 4217 / ISO 3166 seeds)

const ROLE_DEFAULT_PERMS: Record<StaffRole, StaffPermission[]> = {
  worker: STAFF_ROLE_TEMPLATES.worker.defaultPermissions,
  support: STAFF_ROLE_TEMPLATES.support.defaultPermissions,
  moderator: STAFF_ROLE_TEMPLATES.moderator.defaultPermissions,
  payments_assistant: STAFF_ROLE_TEMPLATES.payments_assistant.defaultPermissions,
  game_manager: STAFF_ROLE_TEMPLATES.game_manager.defaultPermissions,
  content_manager: STAFF_ROLE_TEMPLATES.content_manager.defaultPermissions,
  admin: STAFF_ROLE_TEMPLATES.admin.defaultPermissions,
  owner: [
    'view_overview',
    'manage_cards',
    'manage_pricing',
    'manage_draws',
    'manage_announcements',
    'manage_users',
    'manage_support',
    'manage_modules',
    'view_financials',
    'manage_ads',
    'view_audit',
    'manage_staff',
    'owner_withdrawals',
    'manage_platform_config',
    'manage_migration',
  ],
};

const OWNER_ONLY_PERMISSIONS = new Set<StaffPermission>([
  'manage_staff',
  'owner_withdrawals',
  'manage_platform_config',
  'manage_migration',
]);

// Local in-memory cache for active quotes & payment intents during session
const localQuotes = new Map<string, CheckoutQuote>();
const localPaymentIntents = new Map<string, PaymentIntentRecord>();

function safeId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.slice(0, 120);
}

async function sha256Hex(raw: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(raw);
    const buf = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fallback_${(h >>> 0).toString(16).padStart(8, '0')}`;
}

function generateRandomSecret(prefix = 'Nyv', length = 14): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return `${prefix}${out}`;
}

export function computePayrollProration(
  baseSalaryNgn: number,
  firstMonthRule: 'prorate' | 'next_cycle',
  startDateIso: string,
  cycleMonth: string
): { amountNgn: number; note: string } {
  const cleanSalary = Math.max(0, Math.round(Number(baseSalaryNgn || 0)));
  if (cleanSalary === 0) return { amountNgn: 0, note: 'Unpaid / zero salary configured' };
  const [yrStr, moStr] = cycleMonth.split('-');
  const yr = Number(yrStr);
  const mo = Number(moStr);
  const startDt = new Date(startDateIso);
  if (
    !Number.isFinite(yr) ||
    !Number.isFinite(mo) ||
    Number.isNaN(startDt.getTime())
  ) {
    return { amountNgn: cleanSalary, note: 'Full monthly salary cycle' };
  }
  const startYear = startDt.getUTCFullYear();
  const startMonth = startDt.getUTCMonth() + 1;
  if (startYear > yr || (startYear === yr && startMonth > mo)) {
    return { amountNgn: 0, note: 'Joined after this payroll cycle' };
  }
  if (startYear === yr && startMonth === mo) {
    const startDay = startDt.getUTCDate();
    if (startDay <= 1) {
      return { amountNgn: cleanSalary, note: 'Joined on day 1 — full cycle salary' };
    }
    if (firstMonthRule === 'next_cycle') {
      return {
        amountNgn: 0,
        note: `Joined day ${startDay}; first-month rule is Next Cycle`,
      };
    }
    const daysInMonth = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
    const activeDays = Math.max(1, daysInMonth - startDay + 1);
    const prorated = Math.round((cleanSalary * activeDays) / daysInMonth);
    return {
      amountNgn: prorated,
      note: `Prorated (${activeDays}/${daysInMonth} days from day ${startDay})`,
    };
  }
  return { amountNgn: cleanSalary, note: 'Full monthly salary cycle' };
}

async function appendAuditLog(
  actorUserId: string,
  eventType: string,
  details: Record<string, unknown>
): Promise<void> {
  const logId = safeId('log');
  try {
    await setDoc(doc(db, 'audit_logs', logId), {
      logId,
      eventType: eventType.slice(0, 80),
      actorUserId,
      details,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal audit write
  }
}

async function appendStaffActivity(params: {
  staffId?: string | null;
  userId: string;
  email: string;
  actionType: string;
  summary: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const activityId = safeId('act');
  try {
    await setDoc(doc(db, 'staff_activity', activityId), {
      activityId,
      ...(params.staffId ? { staffId: params.staffId } : {}),
      userId: params.userId,
      email: params.email.slice(0, 200),
      actionType: params.actionType.slice(0, 64),
      summary: params.summary.slice(0, 400),
      ...(params.metadata ? { metadata: params.metadata } : {}),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal activity write
  }
}

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function getCountryMeta(
  countryCode?: string | null,
  currencyCode?: string | null,
  rulesMap?: Record<string, Partial<CountryRule>> | null,
  fxBundle: FxRateBundle = getCachedFxBundle()
): CountryOption {
  return getCountryOptionForLocale(countryCode, currencyCode, rulesMap, fxBundle);
}

export function computeFinancials(params: {
  totalSlots: number;
  entryPriceNgn: number;
  payoutMode?: 'fixed_payout' | 'commission_percent';
  commissionBps?: number;
  ownerBps?: number;
  fixedWinnerPayoutNgn?: number;
  displayCurrency?: string;
  fxBundle?: FxRateBundle;
  prizeAmountsNgn?: number[];
}): CardFinancialBreakdown {
  const numberCount = Math.max(10, Math.round(Number(params.totalSlots || 100)));
  const pricePerNumberNgn = Math.max(0, Number(params.entryPriceNgn || 0));
  const totalCollectedNgn = Math.round(numberCount * pricePerNumberNgn);
  const payoutMode = params.payoutMode === 'fixed_payout' ? 'fixed_payout' : 'commission_percent';
  const bps = Math.max(0, Math.min(9500, Math.round(Number(params.commissionBps ?? 1000))));
  const requestedOwnerBps = Math.max(0, Math.min(9500, Math.round(Number(params.ownerBps ?? 0))));

  let winnerPayoutNgn = 0;
  let platformShareNgn = 0;
  let ownerShareNgn = 0;
  let effectiveCommissionBps = bps;
  let effectiveOwnerBps = requestedOwnerBps;

  if (payoutMode === 'fixed_payout') {
    const requested = Math.max(0, Math.round(Number(params.fixedWinnerPayoutNgn ?? totalCollectedNgn * 0.6)));
    winnerPayoutNgn = Math.min(requested, totalCollectedNgn);
    const remainder = Math.max(0, totalCollectedNgn - winnerPayoutNgn);
    ownerShareNgn =
      requestedOwnerBps > 0
        ? Math.min(remainder, Math.round((totalCollectedNgn * requestedOwnerBps) / 10000))
        : 0;
    platformShareNgn = Math.max(0, remainder - ownerShareNgn);
    effectiveCommissionBps =
      totalCollectedNgn > 0 ? Math.round((platformShareNgn / totalCollectedNgn) * 10000) : 0;
    effectiveOwnerBps =
      totalCollectedNgn > 0 ? Math.round((ownerShareNgn / totalCollectedNgn) * 10000) : 0;
  } else {
    const maxTotalDeductBps = 9500;
    const clampedPlatformBps = Math.min(bps, maxTotalDeductBps);
    const clampedOwnerBps = Math.min(requestedOwnerBps, Math.max(0, maxTotalDeductBps - clampedPlatformBps));
    effectiveCommissionBps = clampedPlatformBps;
    effectiveOwnerBps = clampedOwnerBps;
    platformShareNgn = Math.round((totalCollectedNgn * clampedPlatformBps) / 10000);
    ownerShareNgn = Math.round((totalCollectedNgn * clampedOwnerBps) / 10000);
    winnerPayoutNgn = Math.max(0, totalCollectedNgn - platformShareNgn - ownerShareNgn);
  }

  const winnerSharePercent =
    totalCollectedNgn > 0 ? Number(((winnerPayoutNgn / totalCollectedNgn) * 100).toFixed(1)) : 0;
  const platformSharePercent =
    totalCollectedNgn > 0 ? Number(((platformShareNgn / totalCollectedNgn) * 100).toFixed(1)) : 0;
  const ownerSharePercent =
    totalCollectedNgn > 0 ? Number(((ownerShareNgn / totalCollectedNgn) * 100).toFixed(1)) : 0;
  const cur = params.displayCurrency || 'NGN';
  const fx = params.fxBundle || getCachedFxBundle();
  const amountsList =
    Array.isArray(params.prizeAmountsNgn) && params.prizeAmountsNgn.length > 0
      ? params.prizeAmountsNgn
      : [winnerPayoutNgn];

  return {
    numberCount,
    pricePerNumberNgn,
    totalCollectedNgn,
    winnerPayoutNgn,
    platformShareNgn,
    ownerShareNgn,
    winnerSharePercent,
    platformSharePercent,
    ownerSharePercent,
    payoutMode,
    effectiveCommissionBps,
    ownerBps: effectiveOwnerBps,
    prizeAmountsNgn: amountsList,
    pricePerNumberDisplay: makeMoneyDisplay(pricePerNumberNgn, cur, fx),
    totalCollectedDisplay: makeMoneyDisplay(totalCollectedNgn, cur, fx),
    winnerPayoutDisplay: makeMoneyDisplay(winnerPayoutNgn, cur, fx),
    platformShareDisplay: makeMoneyDisplay(platformShareNgn, cur, fx),
    ownerShareDisplay: makeMoneyDisplay(ownerShareNgn, cur, fx),
  };
}

function isBootstrappedOwnerUser(fbUser: FirebaseAuthUser | null): boolean {
  if (!fbUser) return false;
  return (
    (fbUser.email || '').trim().toLowerCase() === OWNER_BOOTSTRAP_EMAIL.toLowerCase()
  );
}

async function getCurrentFirebaseUser(): Promise<FirebaseAuthUser | null> {
  await auth.authStateReady();
  return auth.currentUser;
}

async function resolveCurrentUserContext(): Promise<{
  fbUser: FirebaseAuthUser;
  user: User;
  countryCode: string;
  currencyCode: string;
  ageVerified: boolean;
  isAdmin: boolean;
}> {
  const fbUser = await getCurrentFirebaseUser();
  if (!fbUser) {
    throw new FirebaseApiError('Authentication required. Please sign in.', 401, 'unauthorized');
  }

  const uid = fbUser.uid;
  const userDocPath = `users/${uid}`;
  let userData: DocumentData | null = null;
  let privateData: DocumentData | null = null;

  try {
    const [uSnap, pSnap] = await Promise.all([
      getDoc(doc(db, 'users', uid)),
      getDoc(doc(db, 'users', uid, 'private', 'info')),
    ]);
    userData = uSnap.exists() ? uSnap.data() : null;
    privateData = pSnap.exists() ? pSnap.data() : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userDocPath);
  }

  const email = (fbUser.email || privateData?.email || '').trim();
  const isOwnerEmail = isBootstrappedOwnerUser(fbUser);

  if (!userData) {
    const defaultUsername =
      (fbUser.displayName || email.split('@')[0] || 'Player').replace(/[^a-zA-Z0-9_.\- ]/g, '').trim() ||
      'NyvoraPlayer';
    const role: UserRole = isOwnerEmail ? 'owner' : 'player';
    const permissions = isOwnerEmail ? ROLE_DEFAULT_PERMS.owner : [];
    const newUserDoc = {
      userId: uid,
      username: defaultUsername.slice(0, 80),
      avatarEmoji: isOwnerEmail ? '👑' : '✨',
      role,
      permissions,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'users', uid), newUserDoc);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
    }
    userData = {
      ...newUserDoc,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  if (!privateData) {
    const newPrivate = {
      userId: uid,
      email: email || `${uid}@nyvora.app`,
      phone: fbUser.phoneNumber || null,
      countryCode: 'NG',
      currencyCode: 'NGN',
      pushEnabled: true,
      ageVerified: true,
      activeProfileId: 'primary',
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'users', uid, 'private', 'info'), newPrivate);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/private/info`);
    }
    privateData = { ...newPrivate, updatedAt: new Date().toISOString() };
  }

  // Ensure wallet exists
  try {
    const wSnap = await getDoc(doc(db, 'wallets', uid));
    if (!wSnap.exists()) {
      await setDoc(doc(db, 'wallets', uid), {
        userId: uid,
        balanceNgn: 0,
        currency: 'NGN',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `wallets/${uid}`);
  }

  // Ensure primary profile exists
  try {
    const profSnap = await getDoc(doc(db, 'users', uid, 'profiles', 'primary'));
    if (!profSnap.exists()) {
      await setDoc(doc(db, 'users', uid, 'profiles', 'primary'), {
        profileId: 'primary',
        userId: uid,
        displayName: String(userData.username || 'Primary'),
        avatarEmoji: String(userData.avatarEmoji || '✨'),
        isPrimary: true,
        isActive: true,
        countryCode: String(privateData.countryCode || 'NG'),
        currencyCode: String(privateData.currencyCode || 'NGN'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/profiles/primary`);
  }

  // Sync admin marker for bootstrapped owner
  if (isOwnerEmail) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', uid));
      if (!adminSnap.exists()) {
        await setDoc(doc(db, 'admins', uid), {
          userId: uid,
          role: 'owner',
          email,
          createdAt: serverTimestamp(),
        });
      }
      if (userData.role !== 'owner') {
        await updateDoc(doc(db, 'users', uid), {
          role: 'owner',
          permissions: ROLE_DEFAULT_PERMS.owner,
          updatedAt: serverTimestamp(),
        });
        userData.role = 'owner';
        userData.permissions = ROLE_DEFAULT_PERMS.owner;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `admins/${uid}`);
    }
  }

  // Check staff_members assignment (by userId or verified email) for suspended/disabled state or delegated permissions
  let resolvedRole = (userData.role || 'player') as UserRole;
  let resolvedPerms = Array.isArray(userData.permissions)
    ? (userData.permissions as StaffPermission[])
    : [];
  let mustChangePassword = false;
  let conditionsAccepted = true;
  let requireTermsApproval = false;
  let staffStatus: User['staffStatus'] = undefined;

  if (!isOwnerEmail) {
    try {
      let staffDoc = null as DocumentData | null;
      const staffByUidSnap = await getDocs(
        query(collection(db, 'staff_members'), where('userId', '==', uid))
      );
      if (!staffByUidSnap.empty) {
        staffDoc = staffByUidSnap.docs[0].data();
      } else if (fbUser.emailVerified && email) {
        const staffByEmailSnap = await getDocs(
          query(collection(db, 'staff_members'), where('email', '==', email.toLowerCase()))
        );
        if (!staffByEmailSnap.empty) {
          staffDoc = staffByEmailSnap.docs[0].data();
        }
      }

      if (staffDoc) {
        if (staffDoc.status === 'disabled' || staffDoc.status === 'suspended') {
          await signOut(auth).catch(() => {});
          throw new FirebaseApiError(
            staffDoc.status === 'suspended'
              ? 'Your staff account is currently suspended by the owner.'
              : 'Staff account has been disabled by the owner.',
            403,
            'staff_disabled'
          );
        }
        resolvedRole = (staffDoc.role || resolvedRole) as UserRole;
        resolvedPerms = Array.isArray(staffDoc.permissions)
          ? (staffDoc.permissions as StaffPermission[]).filter((p) => !OWNER_ONLY_PERMISSIONS.has(p))
          : resolvedPerms.filter((p) => !OWNER_ONLY_PERMISSIONS.has(p));
        mustChangePassword = Boolean(staffDoc.mustChangePassword);
        requireTermsApproval = staffDoc.requireTermsApproval !== false;
        conditionsAccepted = Boolean(staffDoc.conditionsAccepted);
        staffStatus = (staffDoc.status || 'active') as User['staffStatus'];
      } else if (resolvedRole !== 'player') {
        // Non-owner user claiming a staff role without an active staff_members record
        const adminSnap = await getDoc(doc(db, 'admins', uid)).catch(() => null);
        if (!adminSnap?.exists()) {
          resolvedRole = 'player';
          resolvedPerms = [];
        }
      }
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      // Ignore if staff query unavailable for regular user
    }
  } else {
    resolvedRole = 'owner';
    resolvedPerms = ROLE_DEFAULT_PERMS.owner;
    staffStatus = 'active';
    conditionsAccepted = true;
    mustChangePassword = false;
  }

  const isAdmin = isOwnerEmail || isStaffRole(resolvedRole);

  // Seed default platform config & starter card automatically on first owner sign-in if empty
  if (isOwnerEmail) {
    void ensureInitialFirestoreSeed(uid);
  }

  const user: User = {
    id: uid,
    username: String(userData.username || 'Player'),
    email: String(privateData.email || fbUser.email || ''),
    role: resolvedRole,
    permissions: resolvedPerms,
    phone: privateData.phone ? String(privateData.phone) : null,
    avatarEmoji: String(userData.avatarEmoji || '✨'),
    pushEnabled: privateData.pushEnabled !== false,
    activeProfileId: String(privateData.activeProfileId || 'primary'),
    authProvider: fbUser.providerData[0]?.providerId || 'firebase',
    mustChangePassword,
    conditionsAccepted,
    requireTermsApproval,
    staffStatus,
    createdAt: toIso(userData.createdAt),
  };

  return {
    fbUser,
    user,
    countryCode: String(privateData.countryCode || 'NG'),
    currencyCode: String(privateData.currencyCode || 'NGN'),
    ageVerified: privateData.ageVerified !== false,
    isAdmin,
  };
}

function hasStaffPermission(
  ctx: { user: User; isAdmin: boolean },
  perm: StaffPermission
): boolean {
  if (ctx.user.role === 'owner') return true;
  if (!ctx.isAdmin) return false;
  if (ctx.user.staffStatus === 'pending' || ctx.user.staffStatus === 'suspended' || ctx.user.staffStatus === 'disabled') {
    return false;
  }
  if (ctx.user.mustChangePassword) return false;
  if (ctx.user.requireTermsApproval !== false && !ctx.user.conditionsAccepted) return false;
  if (OWNER_ONLY_PERMISSIONS.has(perm)) return false;
  return Array.isArray(ctx.user.permissions) && ctx.user.permissions.includes(perm);
}

function requireStaffPermission(
  ctx: { user: User; isAdmin: boolean },
  perm: StaffPermission
): void {
  if (!hasStaffPermission(ctx, perm)) {
    throw new FirebaseApiError(
      `Permission denied: requires "${perm}" access (ensure active status, password updated, and team conditions accepted).`,
      403,
      'forbidden'
    );
  }
}

let seedPromise: Promise<void> | null = null;
async function ensureInitialFirestoreSeed(adminUid: string): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = restoreFd53GamesAndConfigToFirestore(adminUid)
    .then(() => undefined)
    .catch(() => {
      // Non-fatal background restoration; owner can also trigger /owner/restore-fd53-games
    });
  return seedPromise;
}

function buildPrizeSpecAndImagesFromBody(
  body: Record<string, unknown>,
  winnerPayoutNgn: number,
  existing?: DocumentData
): {
  prizeType: string;
  prizeTitle: string;
  prizeImageUrl: string | null;
  prizeImages: PrizeImageItem[];
  prizeSpec: PrizeSpec;
} {
  const prizeType = String(body.prizeType ?? existing?.prizeType ?? 'cash') as PrizeSpec['prizeType'];
  const rawImages = Array.isArray(body.prizeImages)
    ? (body.prizeImages as PrizeImageItem[])
    : Array.isArray(existing?.prizeImages)
      ? (existing?.prizeImages as PrizeImageItem[])
      : [];
  const prizeImages: PrizeImageItem[] = rawImages
    .filter((img) => img && typeof img.imageUrl === 'string' && img.imageUrl.trim().length > 0)
    .slice(0, 16)
    .map((img, idx) => ({
      imageId: img.imageId ?? null,
      imageUrl: String(img.imageUrl).trim().slice(0, 1000),
      source: img.source ?? 'upload',
      ...(img.caption ? { caption: String(img.caption).slice(0, 160) } : {}),
      isPrimary: Boolean(img.isPrimary ?? idx === 0),
    }));

  const fallbackUrl =
    (typeof body.prizeImageUrl === 'string' && body.prizeImageUrl.trim()) ||
    (typeof body.imageUrl === 'string' && body.imageUrl.trim()) ||
    prizeImages.find((i) => i.isPrimary)?.imageUrl ||
    prizeImages[0]?.imageUrl ||
    (typeof existing?.prizeImageUrl === 'string' ? existing.prizeImageUrl : null);

  if (fallbackUrl && prizeImages.length === 0) {
    prizeImages.push({
      imageId: typeof body.prizeImageId === 'string' ? body.prizeImageId : null,
      imageUrl: fallbackUrl.slice(0, 1000),
      source: (body.prizeImageSource as PrizeImageItem['source']) || 'upload',
      isPrimary: true,
    });
  }

  const prevSpec = (existing?.prizeSpec as Partial<PrizeSpec> | undefined) || {};
  const explicitSpec = (body.prizeSpec as Partial<PrizeSpec> | undefined) || {};

  if (prizeType === 'car') {
    const brand = String(body.carBrand ?? explicitSpec.brand ?? prevSpec.brand ?? '').trim();
    const model = String(body.carModel ?? explicitSpec.model ?? prevSpec.model ?? '').trim();
    const year = Number(body.carYear ?? explicitSpec.year ?? prevSpec.year ?? 2024);
    const trim = String(body.carTrim ?? explicitSpec.trim ?? prevSpec.trim ?? '').trim();
    const color = String(body.carColor ?? explicitSpec.color ?? prevSpec.color ?? '').trim();
    const condition = String(body.carCondition ?? explicitSpec.condition ?? prevSpec.condition ?? '').trim();
    const mileage = String(body.carMileage ?? explicitSpec.mileage ?? prevSpec.mileage ?? '').trim();
    const inspectionStatus = String(
      body.carInspectionStatus ?? explicitSpec.inspectionStatus ?? prevSpec.inspectionStatus ?? ''
    ).trim();
    const vin = String(body.carVin ?? explicitSpec.vin ?? prevSpec.vin ?? '').trim();
    const estVal = Number(
      body.carEstimatedValueNgn ?? explicitSpec.estimatedValueNgn ?? prevSpec.estimatedValueNgn ?? winnerPayoutNgn
    );
    const title = String(
      explicitSpec.title ??
        ([year || '', brand, model, trim].filter(Boolean).join(' ').trim() ||
          body.prizeTitle ||
          body.title ||
          existing?.prizeTitle ||
          'Vehicle Grand Prize')
    ).slice(0, 160);
    const description = String(
      body.carDescription ??
        explicitSpec.description ??
        prevSpec.description ??
        `${title} — ${condition || 'Verified Vehicle Prize'}`
    ).slice(0, 1000);

    const prizeSpec: PrizeSpec = {
      prizeType: 'car',
      title,
      ...(brand ? { brand } : {}),
      ...(model ? { model } : {}),
      ...(year ? { year } : {}),
      ...(trim ? { trim } : {}),
      ...(color ? { color } : {}),
      ...(condition ? { condition } : {}),
      ...(mileage ? { mileage } : {}),
      ...(inspectionStatus ? { inspectionStatus } : {}),
      ...(vin ? { vin } : {}),
      estimatedValueNgn: estVal,
      description,
      imageId: typeof body.prizeImageId === 'string' ? body.prizeImageId : prizeImages[0]?.imageId ?? null,
      imageUrl: fallbackUrl || null,
      imageSource: (body.prizeImageSource as PrizeSpec['imageSource']) || prizeImages[0]?.source || 'upload',
      images: prizeImages,
    };
    return { prizeType, prizeTitle: title, prizeImageUrl: fallbackUrl || null, prizeImages, prizeSpec };
  }

  const title = String(
    body.prizeTitle ??
      explicitSpec.title ??
      prevSpec.title ??
      body.title ??
      existing?.prizeTitle ??
      'Grand Prize'
  ).slice(0, 160);
  const brand = String(body.prizeBrand ?? explicitSpec.brand ?? prevSpec.brand ?? '').trim();
  const model = String(body.prizeModel ?? explicitSpec.model ?? prevSpec.model ?? '').trim();
  const condition = String(body.prizeCondition ?? explicitSpec.condition ?? prevSpec.condition ?? '').trim();
  const specs = String(body.prizeSpecs ?? explicitSpec.specs ?? prevSpec.specs ?? '').trim();
  const color = String(body.prizeColor ?? explicitSpec.color ?? prevSpec.color ?? '').trim();
  const estVal = Number(
    body.prizeEstimatedValueNgn ?? explicitSpec.estimatedValueNgn ?? prevSpec.estimatedValueNgn ?? winnerPayoutNgn
  );
  const description = String(
    body.prizeDescription ??
      body.description ??
      explicitSpec.description ??
      prevSpec.description ??
      title
  ).slice(0, 1000);

  const prizeSpec: PrizeSpec = {
    prizeType,
    title,
    ...(brand ? { brand } : {}),
    ...(model ? { model } : {}),
    ...(condition ? { condition } : {}),
    ...(specs ? { specs } : {}),
    ...(color ? { color } : {}),
    estimatedValueNgn: estVal,
    ...(prizeType === 'cash' ? { cashAmountNgn: winnerPayoutNgn } : {}),
    description,
    imageId: typeof body.prizeImageId === 'string' ? body.prizeImageId : prizeImages[0]?.imageId ?? null,
    imageUrl: fallbackUrl || null,
    imageSource: (body.prizeImageSource as PrizeSpec['imageSource']) || prizeImages[0]?.source || 'upload',
    images: prizeImages,
  };
  return { prizeType, prizeTitle: title, prizeImageUrl: fallbackUrl || null, prizeImages, prizeSpec };
}

function mapCardDocToNyvoraCard(
  data: DocumentData,
  slotsList: CardSlot[],
  currentUserId: string | null,
  currencyCode: string,
  fxBundle: FxRateBundle = getCachedFxBundle(),
  platformCfg?: DocumentData | null
): NyvoraCard {
  const totalSlots = Math.max(10, Number(data.totalSlots || 100));
  const entryPriceNgn = Math.max(0, Number(data.entryPriceNgn || 0));
  const payoutMode = data.payoutMode === 'fixed_payout' ? 'fixed_payout' : 'commission_percent';
  const commissionBps = Number(data.commissionBps ?? 1000);
  const ownerBps = Number(data.ownerBps ?? 0);
  const isMega = data.cardType === 'mega_jackpot' || data.gameType === 'mega_jackpot_600k';

  const megaFirstPrizeNgn = Number(
    data.megaFirstPrizeNgn ?? platformCfg?.megaFirstPrizeNgn ?? CANONICAL_FD53_MEGA_DEFAULTS.megaFirstPrizeNgn
  );
  const megaSecondPrizeNgn = Number(
    data.megaSecondPrizeNgn ?? platformCfg?.megaSecondPrizeNgn ?? CANONICAL_FD53_MEGA_DEFAULTS.megaSecondPrizeNgn
  );
  const lexusMarketValueNgn = Number(
    platformCfg?.lexusMarketValueNgn ?? data.prizeSpec?.estimatedValueNgn ?? CANONICAL_FD53_MEGA_DEFAULTS.lexusMarketValueNgn
  );

  const explicitPrizeAmounts = Array.isArray(data.prizeAmountsNgn) && data.prizeAmountsNgn.length > 0
    ? data.prizeAmountsNgn.map((v: unknown) => Number(v || 0))
    : isMega
      ? [megaFirstPrizeNgn, megaSecondPrizeNgn, lexusMarketValueNgn]
      : undefined;

  const fin = computeFinancials({
    totalSlots,
    entryPriceNgn,
    payoutMode,
    commissionBps,
    ownerBps,
    fixedWinnerPayoutNgn: Number(
      data.winnerPayoutNgn ??
        data.prizePoolNgn ??
        (isMega ? megaFirstPrizeNgn + megaSecondPrizeNgn + lexusMarketValueNgn : 0)
    ),
    displayCurrency: currencyCode,
    fxBundle,
    prizeAmountsNgn: explicitPrizeAmounts,
  });

  const myNumbers = slotsList
    .filter((s) => s.ownerUserId === currentUserId && s.status === 'purchased')
    .map((s) => ({
      slotNumber: s.slotNumber,
      symbol: s.symbol || getSymbolForNumber(s.slotNumber),
      purchasedAt: s.purchasedAt || null,
    }));

  const myReservedNumbers = slotsList
    .filter((s) => s.ownerUserId === currentUserId && s.status === 'reserved_by_you')
    .map((s) => s.slotNumber);

  const storedImages = Array.isArray(data.prizeImages) && data.prizeImages.length > 0
    ? (data.prizeImages as PrizeImageItem[])
    : Array.isArray(data.prizeSpec?.images) && data.prizeSpec.images.length > 0
      ? (data.prizeSpec.images as PrizeImageItem[])
      : data.prizeImageUrl
        ? [{ imageUrl: String(data.prizeImageUrl), source: 'upload' as const, isPrimary: true }]
        : isMega
          ? [
              {
                imageId: 'lexus_rx350_exterior',
                imageUrl: LEXUS_EXTERIOR_IMAGE_URL,
                source: 'upload' as const,
                caption: '2013 Lexus RX 350 AWD Exterior (3rd Prize)',
                isPrimary: true,
              },
              {
                imageId: 'lexus_rx350_interior',
                imageUrl: LEXUS_INTERIOR_IMAGE_URL,
                source: 'upload' as const,
                caption: '2013 Lexus RX 350 Leather Interior Cabin',
                isPrimary: false,
              },
            ]
          : [];

  const resolvedCover =
    storedImages.find((i) => i.isPrimary)?.imageUrl ||
    storedImages[0]?.imageUrl ||
    (data.prizeImageUrl ? String(data.prizeImageUrl) : null);

  const resolvedPrizeSpec: PrizeSpec = {
    ...(data.prizeSpec || {}),
    prizeType: (data.prizeSpec?.prizeType || data.prizeType || 'cash') as PrizeSpec['prizeType'],
    title: String(data.prizeSpec?.title || data.prizeTitle || data.title || 'Grand Prize'),
    estimatedValueNgn: Number(
      data.prizeSpec?.estimatedValueNgn ?? (isMega ? lexusMarketValueNgn : fin.winnerPayoutNgn)
    ),
    description: String(
      data.prizeSpec?.description || data.description || data.prizeTitle || 'Win big with Nyvora'
    ),
    imageUrl: resolvedCover,
    images: storedImages,
  };

  const megaPrizes = isMega
    ? {
        firstPrizeNgn: megaFirstPrizeNgn,
        firstPrizeDisplay: makeMoneyDisplay(megaFirstPrizeNgn, currencyCode, fxBundle),
        secondPrizeNgn: megaSecondPrizeNgn,
        secondPrizeDisplay: makeMoneyDisplay(megaSecondPrizeNgn, currencyCode, fxBundle),
        thirdPrizeVehicle: {
          variant: String(platformCfg?.lexusVariant || CANONICAL_FD53_MEGA_DEFAULTS.lexusVariant),
          condition: String(platformCfg?.lexusCondition || CANONICAL_FD53_MEGA_DEFAULTS.lexusCondition),
          estimatedMileage: String(platformCfg?.lexusMileage || CANONICAL_FD53_MEGA_DEFAULTS.lexusMileage),
          inspectionStatus: String(
            platformCfg?.lexusInspection || CANONICAL_FD53_MEGA_DEFAULTS.lexusInspection
          ),
          vin: String(platformCfg?.lexusVin || CANONICAL_FD53_MEGA_DEFAULTS.lexusVin),
          marketValueNgn: lexusMarketValueNgn,
          estimatedLocalValue: makeMoneyDisplay(lexusMarketValueNgn, currencyCode, fxBundle),
          exteriorImageUrl: LEXUS_EXTERIOR_IMAGE_URL,
          interiorImageUrl: LEXUS_INTERIOR_IMAGE_URL,
          informationalNotice:
            '3rd prize vehicle includes multi-point inspection, verified Nigerian clearance & owner handover scheduling.',
        },
      }
    : undefined;

  return {
    id: String(data.cardId),
    cardType: isMega ? 'mega_jackpot' : 'standard',
    gameType: String(data.gameType || (isMega ? 'mega_jackpot_600k' : 'standard_100')),
    showcaseStyle: data.showcaseStyle === 'mega_showcase' || isMega ? 'mega_showcase' : 'standard',
    canonicalCurrency: 'NGN',
    cardNumber: Number(data.cardNumber || 1),
    emoji: String(data.emoji || '🎫'),
    title: String(data.title || 'Nyvora Card'),
    entryPrice: entryPriceNgn,
    entryPriceNgn,
    entryPriceDisplay: makeMoneyDisplay(entryPriceNgn, currencyCode, fxBundle),
    prizePool: fin.winnerPayoutNgn,
    prizePoolNgn: fin.winnerPayoutNgn,
    prizePoolDisplay: makeMoneyDisplay(fin.winnerPayoutNgn, currencyCode, fxBundle),
    grossPoolNgn: fin.totalCollectedNgn,
    payoutMode,
    commissionBps: fin.effectiveCommissionBps,
    commissionPercent: Number((fin.effectiveCommissionBps / 100).toFixed(1)),
    platformDeductionNgn: fin.platformShareNgn,
    platformDeductionDisplay: makeMoneyDisplay(fin.platformShareNgn, currencyCode, fxBundle),
    financialBreakdown: fin,
    totalSlots,
    isPaginated: totalSlots > 200 || isMega,
    filledSlots: Number(data.purchasedCount || 0),
    reservedCount: slotsList.filter((s) => s.isReserved).length,
    myReservedNumbers,
    winnersCount: Number(data.winnersCount || (isMega ? 3 : 1)),
    prizeAmountsNgn: fin.prizeAmountsNgn,
    prizeAmountsDisplay: fin.prizeAmountsNgn.map((amt) => makeMoneyDisplay(amt, currencyCode, fxBundle)),
    prizeType: (data.prizeType || 'cash') as NyvoraCard['prizeType'],
    imageUrl: resolvedCover,
    coverImage: resolvedCover,
    thumbnail: resolvedCover,
    prizeImages: storedImages,
    prizeSpec: resolvedPrizeSpec,
    drawRules: data.drawRules || {
      mode: 'auto_when_full',
      autoDrawWhenFull: true,
      rulesText: String(data.description || ''),
    },
    reservationTimeoutSec: Number(data.reservationTimeoutSec ?? 300),
    autoRenew: data.autoRenew !== false,
    visibility: (data.visibility || 'public') as NyvoraCard['visibility'],
    allowedCountries: Array.isArray(data.allowedCountries) ? data.allowedCountries : [],
    inviteCode: data.inviteCode ? String(data.inviteCode) : null,
    status: (data.status === 'active' ? 'open' : data.status || 'open') as NyvoraCard['status'],
    roundNumber: Number(data.roundNumber || 1),
    activeDrawId: `draw_${data.cardId}_r${data.roundNumber || 1}`,
    activeDrawKey: `${data.cardId}:r${data.roundNumber || 1}`,
    slots: slotsList,
    myNumbers,
    myNumbersCount: myNumbers.length,
    winnerHidden: data.status !== 'settled',
    megaPrizes,
    watchersCount: 1,
    isWatching: false,
    onlineCount: 1,
  };
}

async function fetchCardSlotsList(cardId: string, totalSlots: number, currentUserId: string | null): Promise<CardSlot[]> {
  const slotDocsMap = new Map<number, DocumentData>();
  try {
    const snap = await getDocs(collection(db, 'cards', cardId, 'slots'));
    for (const d of snap.docs) {
      const sData = d.data();
      slotDocsMap.set(Number(sData.slotNumber), sData);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `cards/${cardId}/slots`);
  }

  const maxToBuild = totalSlots <= 200 ? totalSlots : 0;
  const result: CardSlot[] = [];

  if (maxToBuild > 0) {
    for (let i = 1; i <= maxToBuild; i++) {
      const existing = slotDocsMap.get(i);
      const isReserved = existing?.status === 'reserved';
      const isTaken = existing?.status === 'taken';
      const isMine = Boolean(currentUserId && existing?.ownerUserId === currentUserId);
      result.push({
        slotNumber: i,
        symbol: existing?.symbol || getSymbolForNumber(i),
        status: isTaken ? 'purchased' : isReserved ? (isMine ? 'reserved_by_you' : 'reserved') : 'available',
        isTaken: Boolean(isTaken || isReserved),
        isMine: Boolean(isMine && isTaken),
        isReserved,
        isReservedByMe: Boolean(isReserved && isMine),
        ownerUserId: existing?.ownerUserId || null,
        ownerUsername: existing?.ownerUsername || null,
        purchasedAt: existing?.purchasedAt ? toIso(existing.purchasedAt) : null,
      });
    }
  } else {
    for (const [slotNum, existing] of slotDocsMap.entries()) {
      const isReserved = existing?.status === 'reserved';
      const isTaken = existing?.status === 'taken';
      const isMine = Boolean(currentUserId && existing?.ownerUserId === currentUserId);
      result.push({
        slotNumber: slotNum,
        symbol: existing?.symbol || getSymbolForNumber(slotNum),
        status: isTaken ? 'purchased' : isReserved ? (isMine ? 'reserved_by_you' : 'reserved') : 'available',
        isTaken: Boolean(isTaken || isReserved),
        isMine: Boolean(isMine && isTaken),
        isReserved,
        isReservedByMe: Boolean(isReserved && isMine),
        ownerUserId: existing?.ownerUserId || null,
        ownerUsername: existing?.ownerUsername || null,
        purchasedAt: existing?.purchasedAt ? toIso(existing.purchasedAt) : null,
      });
    }
  }

  return result;
}

function mapFirebaseAuthError(err: unknown): FirebaseApiError {
  const code = (err as { code?: string })?.code || '';
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (code === 'auth/operation-not-allowed') {
    return new FirebaseApiError(
      'Email/Password sign-in is not yet enabled in Firebase Console (Authentication > Sign-in method > Email/Password). Use Google Sign-In or enable Email/Password.',
      400,
      'auth_operation_not_allowed'
    );
  }
  if (code === 'auth/email-already-in-use') {
    return new FirebaseApiError('An account with this email already exists.', 409, 'email_already_exists');
  }
  if (code === 'auth/invalid-email') {
    return new FirebaseApiError('Please enter a valid email address.', 400, 'invalid_email');
  }
  if (code === 'auth/too-many-requests') {
    return new FirebaseApiError('Too many attempts. Please wait a few minutes and try again.', 429, 'too_many_requests');
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return new FirebaseApiError('Invalid email or password.', 401, 'invalid_credentials');
  }
  if (code === 'auth/weak-password') {
    return new FirebaseApiError('Password must be at least 6 characters.', 400, 'weak_password');
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return new FirebaseApiError('Google sign-in popup was closed.', 400, 'popup_closed');
  }
  if (code === 'auth/popup-blocked') {
    return new FirebaseApiError('Popup blocked by browser. Please allow popups for Google sign-in.', 400, 'popup_blocked');
  }
  return new FirebaseApiError(rawMessage, 400, code || 'firebase_auth_error');
}

export async function firebaseGoogleSignIn(): Promise<{
  ok: true;
  token: string;
  refreshToken: string | null;
  user: User;
  activeProfile: PlayerProfile;
}> {
  try {
    await setPersistence(auth, browserLocalPersistence).catch(() => {});
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(auth, provider);
    const token = await cred.user.getIdToken(true);
    const ctx = await resolveCurrentUserContext();
    return {
      ok: true,
      token,
      refreshToken: cred.user.refreshToken || null,
      user: ctx.user,
      activeProfile: {
        id: ctx.user.activeProfileId || 'primary',
        profileId: ctx.user.activeProfileId || 'primary',
        userId: ctx.user.id,
        displayName: ctx.user.username,
        avatarEmoji: ctx.user.avatarEmoji,
        isPrimary: true,
        isActive: true,
        countryCode: ctx.countryCode,
        currencyCode: ctx.currencyCode,
      },
    };
  } catch (err) {
    if (err instanceof FirebaseApiError) throw err;
    throw mapFirebaseAuthError(err);
  }
}

export async function checkFirebaseReadiness(): Promise<{ ready: boolean; sleeping: boolean }> {
  const ok = await testFirestoreConnection();
  return { ready: ok, sleeping: !ok };
}

export async function refreshFirebaseToken(): Promise<string | null> {
  const fbUser = await getCurrentFirebaseUser();
  if (!fbUser) return null;
  try {
    return await fbUser.getIdToken(true);
  } catch {
    return null;
  }
}

function parseJsonBody(options: RequestInit): Record<string, unknown> {
  if (!options.body || typeof options.body !== 'string') return {};
  try {
    return JSON.parse(options.body) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function normalizePath(rawPath: string): { path: string; searchParams: URLSearchParams } {
  const noPrefix = rawPath.replace(/^\/api\/v1/, '');
  const [pathname, queryStr = ''] = noPrefix.split('?');
  return {
    path: pathname.startsWith('/') ? pathname : `/${pathname}`,
    searchParams: new URLSearchParams(queryStr),
  };
}

export async function firebaseApiRequest<T>(
  rawPath: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const { path, searchParams } = normalizePath(rawPath);
  const body = parseJsonBody(options);
  const headersObj = (options.headers || {}) as Record<string, string>;

  // 1. Readiness / Health
  if (path === '/readyz' || path === '/healthz' || path === '/health') {
    const ok = await testFirestoreConnection();
    return {
      ok,
      status: ok ? 'ready' : 'starting',
      backendMode: 'firebase',
      fd53Sleeping: false,
    } as unknown as T;
  }

  // 2. Auth Routes
  if (path === '/auth/signup' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const username = String(body.username || body.name || email.split('@')[0] || 'Player').trim();
    const countryCode = String(body.countryCode || 'NG').toUpperCase();
    const meta = getCountryMeta(countryCode);
    try {
      await setPersistence(auth, browserLocalPersistence).catch(() => {});
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (username) {
        await updateProfile(cred.user, { displayName: username }).catch(() => {});
      }
      const emailActionSettings = {
        url:
          typeof window !== 'undefined' && !window.location.origin.includes('localhost')
            ? window.location.origin
            : 'https://nyvora.com.ng',
        handleCodeInApp: true,
      };
      await sendEmailVerification(cred.user, emailActionSettings).catch(async () => {
        // Fallback without actionCodeSettings if domain is pending in Firebase Console
        await sendEmailVerification(cred.user).catch(() => {});
      });
      const uid = cred.user.uid;
      const isOwner = isBootstrappedOwnerUser(cred.user);
      const role: UserRole = isOwner ? 'owner' : 'player';
      await setDoc(doc(db, 'users', uid), {
        userId: uid,
        username: username.slice(0, 80),
        avatarEmoji: isOwner ? '👑' : '✨',
        role,
        permissions: isOwner ? ROLE_DEFAULT_PERMS.owner : [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'users', uid, 'private', 'info'), {
        userId: uid,
        email,
        phone: body.phone ? String(body.phone) : null,
        countryCode: meta.countryCode,
        currencyCode: meta.currencyCode,
        pushEnabled: true,
        ageVerified: body.ageVerified !== false,
        activeProfileId: 'primary',
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'users', uid, 'profiles', 'primary'), {
        profileId: 'primary',
        userId: uid,
        displayName: username.slice(0, 80),
        avatarEmoji: isOwner ? '👑' : '✨',
        isPrimary: true,
        isActive: true,
        countryCode: meta.countryCode,
        currencyCode: meta.currencyCode,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'wallets', uid), {
        userId: uid,
        balanceNgn: 0,
        currency: 'NGN',
        updatedAt: serverTimestamp(),
      });
      const token = await cred.user.getIdToken(true);
      const ctx = await resolveCurrentUserContext();
      return {
        ok: true,
        token,
        refreshToken: cred.user.refreshToken || null,
        user: ctx.user,
        activeProfile: {
          id: 'primary',
          profileId: 'primary',
          userId: uid,
          displayName: ctx.user.username,
          avatarEmoji: ctx.user.avatarEmoji,
          isPrimary: true,
          isActive: true,
          countryCode: meta.countryCode,
          currencyCode: meta.currencyCode,
        },
      } as unknown as T;
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      throw mapFirebaseAuthError(err);
    }
  }

  if ((path === '/auth/login' || path === '/staff/login') && method === 'POST') {
    const email = String(body.email || body.identifier || '').trim().toLowerCase();
    const password = String(body.password || '');
    try {
      await setPersistence(auth, browserLocalPersistence).catch(() => {});
      const cred = await signInWithEmailAndPassword(auth, email, password);
      const token = await cred.user.getIdToken(true);
      const ctx = await resolveCurrentUserContext();
      if (path === '/staff/login' && ctx.user.role === 'player') {
        await signOut(auth).catch(() => {});
        throw new FirebaseApiError('This account does not have Staff Portal permissions.', 403, 'forbidden');
      }
      return {
        ok: true,
        token,
        refreshToken: cred.user.refreshToken || null,
        user: ctx.user,
        activeProfile: {
          id: ctx.user.activeProfileId || 'primary',
          profileId: ctx.user.activeProfileId || 'primary',
          userId: ctx.user.id,
          displayName: ctx.user.username,
          avatarEmoji: ctx.user.avatarEmoji,
          isPrimary: true,
          isActive: true,
          countryCode: ctx.countryCode,
          currencyCode: ctx.currencyCode,
        },
      } as unknown as T;
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      throw mapFirebaseAuthError(err);
    }
  }

  if ((path === '/auth/forgot-password' || path === '/auth/reset-password') && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      throw new FirebaseApiError('Enter a valid email address to reset your password.', 400, 'invalid_email');
    }
    try {
      const actionCodeSettings = {
        url:
          typeof window !== 'undefined' && !window.location.origin.includes('localhost')
            ? window.location.origin
            : 'https://nyvora.com.ng',
        handleCodeInApp: true,
      };
      await sendPasswordResetEmail(auth, email, actionCodeSettings).catch(async () => {
        // Fallback without actionCodeSettings if custom domain is still pending in Firebase Console
        await sendPasswordResetEmail(auth, email);
      });
      return {
        ok: true,
        email,
        message: `Password reset email sent to ${email}. Check your inbox and spam folder.`,
      } as unknown as T;
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/user-not-found') {
        throw new FirebaseApiError('No account found for that email address.', 404, 'user_not_found');
      }
      throw mapFirebaseAuthError(err);
    }
  }

  if (path === '/auth/logout' && method === 'POST') {
    await signOut(auth).catch(() => {});
    return { ok: true } as unknown as T;
  }

  if (path === '/auth/refresh' && method === 'POST') {
    const token = await refreshFirebaseToken();
    if (!token) throw new FirebaseApiError('No active session to refresh', 401, 'unauthorized');
    const ctx = await resolveCurrentUserContext();
    return {
      ok: true,
      token,
      refreshToken: ctx.fbUser.refreshToken || null,
      user: ctx.user,
    } as unknown as T;
  }

  if (path === '/auth/me' && method === 'GET') {
    const ctx = await resolveCurrentUserContext();
    const token = await ctx.fbUser.getIdToken();
    return {
      ok: true,
      token,
      user: ctx.user,
      data: { user: ctx.user },
    } as unknown as T;
  }

  if (path === '/auth/me' && method === 'PATCH') {
    const ctx = await resolveCurrentUserContext();
    const nextUsername = typeof body.username === 'string' && body.username.trim() ? body.username.trim().slice(0, 80) : ctx.user.username;
    const nextEmoji = typeof body.avatarEmoji === 'string' && body.avatarEmoji.trim() ? body.avatarEmoji.trim() : ctx.user.avatarEmoji;
    const nextPush = typeof body.pushEnabled === 'boolean' ? body.pushEnabled : ctx.user.pushEnabled;

    try {
      await updateDoc(doc(db, 'users', ctx.user.id), {
        username: nextUsername,
        avatarEmoji: nextEmoji,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'users', ctx.user.id, 'private', 'info'), {
        pushEnabled: nextPush,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${ctx.user.id}`);
    }
    const updatedUser: User = {
      ...ctx.user,
      username: nextUsername,
      avatarEmoji: nextEmoji,
      pushEnabled: nextPush,
    };
    return { ok: true, user: updatedUser, data: { user: updatedUser } } as unknown as T;
  }

  if (path === '/preferences' && method === 'PATCH') {
    const fbUser = await getCurrentFirebaseUser();
    if (!fbUser) return { ok: true } as unknown as T;
    const ctx = await resolveCurrentUserContext();
    const countryCode = String(body.countryCode || ctx.countryCode).toUpperCase();
    const currencyCode = String(body.currencyCode || getCountryMeta(countryCode).currencyCode).toUpperCase();
    const ageVerified = typeof body.ageVerified === 'boolean' ? body.ageVerified : ctx.ageVerified;
    try {
      await updateDoc(doc(db, 'users', ctx.user.id, 'private', 'info'), {
        countryCode,
        currencyCode,
        ageVerified,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${ctx.user.id}/private/info`);
    }
    return { ok: true, countryCode, currencyCode, ageVerified } as unknown as T;
  }

  // 3. Config
  if (path === '/config' && method === 'GET') {
    const fbUser = await getCurrentFirebaseUser();
    let countryCode = searchParams.get('country') || headersObj['x-nyvora-country'] || 'NG';
    let currencyCode = searchParams.get('currency') || headersObj['x-nyvora-currency'] || '';
    let ageVerified = true;

    if (fbUser) {
      try {
        const pSnap = await getDoc(doc(db, 'users', fbUser.uid, 'private', 'info'));
        if (pSnap.exists()) {
          const p = pSnap.data();
          if (!searchParams.get('country') && !headersObj['x-nyvora-country'] && p.countryCode) {
            countryCode = String(p.countryCode);
          }
          if (!searchParams.get('currency') && !headersObj['x-nyvora-currency'] && p.currencyCode) {
            currencyCode = String(p.currencyCode);
          }
          ageVerified = p.ageVerified !== false;
        }
      } catch {
        // non-fatal
      }
    }

    const forceFx = searchParams.get('refreshFx') === '1';
    const [fxBundle, cfgDoc] = await Promise.all([
      getLiveFxBundle(forceFx),
      getDoc(doc(db, 'platform_config', 'global'))
        .then((s) => (s.exists() ? s.data() : null))
        .catch(() => null),
    ]);

    const commissionBps = Number(cfgDoc?.commissionBps ?? CANONICAL_FD53_MEGA_DEFAULTS.commissionBps);
    const reservationTimeoutSec = Number(
      cfgDoc?.reservationTimeoutSec ?? CANONICAL_FD53_MEGA_DEFAULTS.reservationTimeoutSec
    );
    const maxReservationsPerUser = Number(
      cfgDoc?.maxReservationsPerUser ?? CANONICAL_FD53_MEGA_DEFAULTS.maxReservationsPerUser
    );
    const defaultKycThresholdNgn = Number(
      cfgDoc?.defaultKycThresholdNgn ?? DEFAULT_KYC_THRESHOLD_NGN
    );
    const megaFirstPrizeNgn = Number(
      cfgDoc?.megaFirstPrizeNgn ?? CANONICAL_FD53_MEGA_DEFAULTS.megaFirstPrizeNgn
    );
    const megaSecondPrizeNgn = Number(
      cfgDoc?.megaSecondPrizeNgn ?? CANONICAL_FD53_MEGA_DEFAULTS.megaSecondPrizeNgn
    );
    const lexusVariant = String(cfgDoc?.lexusVariant || CANONICAL_FD53_MEGA_DEFAULTS.lexusVariant);
    const lexusCondition = String(
      cfgDoc?.lexusCondition || CANONICAL_FD53_MEGA_DEFAULTS.lexusCondition
    );
    const lexusMileage = String(cfgDoc?.lexusMileage || CANONICAL_FD53_MEGA_DEFAULTS.lexusMileage);
    const lexusInspection = String(
      cfgDoc?.lexusInspection || CANONICAL_FD53_MEGA_DEFAULTS.lexusInspection
    );
    const lexusVin = String(cfgDoc?.lexusVin || CANONICAL_FD53_MEGA_DEFAULTS.lexusVin);
    const lexusMarketValueNgn = Number(
      cfgDoc?.lexusMarketValueNgn ?? CANONICAL_FD53_MEGA_DEFAULTS.lexusMarketValueNgn
    );
    const countryRules =
      (cfgDoc?.countryRules as Record<string, Partial<CountryRule>> | undefined) || null;

    const countryMeta = getCountryMeta(
      countryCode,
      currencyCode || undefined,
      countryRules,
      fxBundle
    );
    const activeCur = (currencyCode || countryMeta.currencyCode || 'NGN').toUpperCase();
    const countryRule = resolveCountryRuleFromMap(
      countryMeta.countryCode,
      countryRules,
      defaultKycThresholdNgn
    );
    const supportedCountries = buildSupportedCountriesWithRules(
      countryRules,
      fxBundle,
      defaultKycThresholdNgn
    );
    const supportedCurrencies = buildSupportedCurrenciesList(fxBundle);
    const activeRate = activeCur === 'NGN' ? 1 : fxBundle.rates[activeCur] ?? null;

    const resp: PlatformConfigResponse = {
      ok: true,
      canonicalBaseCurrency: 'NGN',
      migrationCompleted: true,
      migratedAt: new Date().toISOString(),
      commissionBps,
      commissionPercent: Number((commissionBps / 100).toFixed(1)),
      reservationTimeoutSec,
      maxReservationsPerUser,
      defaultKycThresholdNgn,
      megaFirstPrizeNgn,
      megaSecondPrizeNgn,
      detectedCountry: countryMeta.countryCode,
      activeCountry: countryMeta.countryCode,
      activeCurrency: activeCur,
      requestedCurrency: currencyCode ? currencyCode.toUpperCase() : countryMeta.currencyCode,
      countryRule,
      supportedCountries,
      supportedCurrencies,
      countriesCount: supportedCountries.length,
      currenciesCount: supportedCurrencies.length,
      fx: {
        baseCurrency: 'NGN',
        activeCurrency: activeCur,
        requestedCurrency: activeCur,
        fallbackApplied: activeCur !== 'NGN' && activeRate == null,
        rateFromNgn: activeRate ?? 1,
        provider: fxBundle.provider,
        fetchedAt: fxBundle.fetchedAt,
        expiresAt: fxBundle.expiresAt,
        stale: fxBundle.stale,
      },
      lexusPrize: {
        variant: lexusVariant,
        condition: lexusCondition,
        estimatedMileage: lexusMileage,
        inspectionStatus: lexusInspection,
        vin: lexusVin,
        marketValueNgn: lexusMarketValueNgn,
        estimatedLocalValue: makeMoneyDisplay(lexusMarketValueNgn, activeCur, fxBundle),
        exteriorImageUrl: LEXUS_EXTERIOR_IMAGE_URL,
        interiorImageUrl: LEXUS_INTERIOR_IMAGE_URL,
        informationalNotice:
          '3rd prize vehicle includes multi-point inspection, verified clearance & owner appointment handover.',
      },
      paymentProviders: [],
      paymentsManagedBy: 'aistudio',
      userCompliance: {
        ageVerified,
        ageConfirmedAt: new Date().toISOString(),
        kycStatus: 'verified',
        kycFullName: null,
        complianceAccepted: true,
      },
    };

    const fallbackProviders: PaymentProviderDescriptor[] = [
      {
        id: 'wallet',
        name: 'Nyvora Wallet',
        subtitle: 'Settled NGN balance managed securely via server backend',
        supportedCurrencies: ['*'],
        supportsDeposits: false,
        supportsDirectCheckout: true,
        supportsWithdrawals: false,
        configured: false,
        settlementMode: 'instant_internal',
      },
      {
        id: 'afriex',
        name: 'Afriex Global Rail',
        subtitle: 'Disabled until server payment backend, live keys, and webhooks are active',
        supportedCurrencies: ['*'],
        supportsDeposits: false,
        supportsDirectCheckout: false,
        supportsWithdrawals: false,
        configured: false,
        settlementMode: 'rail_intent',
      },
    ];
    let resolvedProviders = fallbackProviders;
    let resolvedManagedBy: 'fd53' | 'aistudio' = 'aistudio';
    try {
      const paymentBaseRaw = (
        (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_PAYMENT_API_BASE_URL || ''
      )
        .trim()
        .replace(/\/+$/, '')
        .replace(/\/api\/v1$/i, '');
      const providersUrl = paymentBaseRaw
        ? `${paymentBaseRaw}/api/v1/payments/providers`
        : '/api/v1/payments/providers';
      const provRes = await fetch(providersUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (provRes.ok) {
        const provJson = (await provRes.json().catch(() => ({}))) as {
          ok?: boolean;
          providers?: PaymentProviderDescriptor[];
          managedBy?: 'fd53' | 'aistudio';
        };
        if (provJson.ok && Array.isArray(provJson.providers) && provJson.providers.length > 0) {
          resolvedProviders = provJson.providers;
          resolvedManagedBy = provJson.managedBy || 'aistudio';
        }
      }
    } catch {
      // Fail closed: keep deposits/withdrawals disabled if backend readiness check fails
    }
    resp.paymentProviders = resolvedProviders;
    resp.paymentsManagedBy = resolvedManagedBy;
    return resp as unknown as T;
  }

  // 4. Profiles
  if (path === '/profiles' && method === 'GET') {
    const ctx = await resolveCurrentUserContext();
    try {
      const snap = await getDocs(collection(db, 'users', ctx.user.id, 'profiles'));
      const profiles: PlayerProfile[] = snap.docs.map((d) => {
        const p = d.data();
        return {
          id: String(p.profileId),
          profileId: String(p.profileId),
          userId: ctx.user.id,
          displayName: String(p.displayName || ctx.user.username),
          avatarEmoji: String(p.avatarEmoji || '✨'),
          isPrimary: Boolean(p.isPrimary),
          isActive: Boolean(p.isActive),
          countryCode: String(p.countryCode || ctx.countryCode),
          currencyCode: String(p.currencyCode || ctx.currencyCode),
          createdAt: toIso(p.createdAt),
          updatedAt: toIso(p.updatedAt),
        };
      });
      const activeProfile = profiles.find((p) => p.isActive) || profiles[0];
      return { ok: true, profiles, activeProfile } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `users/${ctx.user.id}/profiles`);
    }
  }

  if (path === '/profiles' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const profileId = safeId('prof');
    const displayName = String(body.displayName || 'Player 2').trim().slice(0, 80);
    const avatarEmoji = String(body.avatarEmoji || '🎮').slice(0, 16);
    try {
      await setDoc(doc(db, 'users', ctx.user.id, 'profiles', profileId), {
        profileId,
        userId: ctx.user.id,
        displayName,
        avatarEmoji,
        isPrimary: false,
        isActive: false,
        countryCode: String(body.countryCode || ctx.countryCode),
        currencyCode: String(body.currencyCode || ctx.currencyCode),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${ctx.user.id}/profiles/${profileId}`);
    }
    const listRes = await firebaseApiRequest<{ profiles: PlayerProfile[] }>('/profiles', { method: 'GET' });
    const created = listRes.profiles.find((p) => p.profileId === profileId) || listRes.profiles[0];
    return { ok: true, profile: created, profiles: listRes.profiles } as unknown as T;
  }

  const switchProfileMatch = path.match(/^\/profiles\/([^/]+)\/switch$/);
  if (switchProfileMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const targetId = decodeURIComponent(switchProfileMatch[1]);
    try {
      const snap = await getDocs(collection(db, 'users', ctx.user.id, 'profiles'));
      const batch = writeBatch(db);
      for (const d of snap.docs) {
        batch.update(d.ref, {
          isActive: d.id === targetId,
          updatedAt: serverTimestamp(),
        });
      }
      batch.update(doc(db, 'users', ctx.user.id, 'private', 'info'), {
        activeProfileId: targetId,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${ctx.user.id}/profiles`);
    }
    const listRes = await firebaseApiRequest<{ profiles: PlayerProfile[]; activeProfile: PlayerProfile }>('/profiles');
    let walletRes: WalletSummary | null = null;
    try {
      const idToken = await ctx.fbUser.getIdToken();
      const paymentBaseRaw = (
        (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_PAYMENT_API_BASE_URL || ''
      )
        .trim()
        .replace(/\/+$/, '')
        .replace(/\/api\/v1$/i, '');
      const walletUrl = paymentBaseRaw ? `${paymentBaseRaw}/api/v1/wallet` : '/api/v1/wallet';
      const wFetch = await fetch(walletUrl, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${idToken}`,
          'x-nyvora-profile': targetId,
        },
        cache: 'no-store',
      });
      if (wFetch.ok) {
        walletRes = (await wFetch.json().catch(() => null)) as WalletSummary | null;
      }
    } catch {
      walletRes = null;
    }
    return {
      ok: true,
      activeProfile: listRes.activeProfile,
      profiles: listRes.profiles,
      wallet: walletRes,
    } as unknown as T;
  }

  // 5. Cards & Numbers & Reservations & Purchase
  if (path === '/cards' && method === 'GET') {
    const fbUser = await getCurrentFirebaseUser();
    const uid: string | null = fbUser?.uid || null;
    let isAdmin = isBootstrappedOwnerUser(fbUser);
    let currencyCode = searchParams.get('currency') || headersObj['x-nyvora-currency'] || '';
    if (fbUser) {
      try {
        const [uSnap, pSnap] = await Promise.all([
          !isAdmin ? getDoc(doc(db, 'users', fbUser.uid)) : Promise.resolve(null),
          !currencyCode ? getDoc(doc(db, 'users', fbUser.uid, 'private', 'info')) : Promise.resolve(null),
        ]);
        if (uSnap && uSnap.exists()) {
          const role = uSnap.data()?.role;
          isAdmin = ['worker', 'support', 'moderator', 'admin', 'owner'].includes(String(role));
        }
        if (pSnap && pSnap.exists() && pSnap.data()?.currencyCode && !currencyCode) {
          currencyCode = String(pSnap.data().currencyCode);
        }
      } catch {
        // ignore
      }
    }
    const activeCur = (currencyCode || 'NGN').toUpperCase();
    try {
      const cardsQ = isAdmin
        ? query(collection(db, 'cards'), orderBy('createdAt', 'desc'))
        : query(
            collection(db, 'cards'),
            where('visibility', 'in', ['public', 'compliance_limited'])
          );
      const [cardsSnap, fxBundle, cfgDoc] = await Promise.all([
        getDocs(cardsQ),
        getLiveFxBundle(),
        getDoc(doc(db, 'platform_config', 'global'))
          .then((s) => (s.exists() ? s.data() : null))
          .catch(() => null),
      ]);
      const cards: NyvoraCard[] = await Promise.all(
        cardsSnap.docs
          .filter((d) => d.data().status !== 'archived')
          .map(async (d) => {
            const cData = d.data();
            const slots = await fetchCardSlotsList(d.id, Number(cData.totalSlots || 100), uid);
            return mapCardDocToNyvoraCard(cData, slots, uid, activeCur, fxBundle, cfgDoc);
          })
      );
      cards.sort((a, b) => {
        if (a.cardType === 'mega_jackpot' && b.cardType !== 'mega_jackpot') return -1;
        if (b.cardType === 'mega_jackpot' && a.cardType !== 'mega_jackpot') return 1;
        return (a.cardNumber || 9999) - (b.cardNumber || 9999);
      });
      return { ok: true, cards } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'cards');
    }
  }

  const cardNumbersMatch = path.match(/^\/cards\/([^/]+)\/numbers$/);
  if (cardNumbersMatch && method === 'GET') {
    const cardId = decodeURIComponent(cardNumbersMatch[1]);
    const fbUser = await getCurrentFirebaseUser();
    const uid = fbUser?.uid || null;
    const requestedPage = Math.max(1, Number(searchParams.get('page') || 1));
    const pageSize = Math.min(200, Math.max(20, Number(searchParams.get('pageSize') || 100)));
    const searchRaw = (searchParams.get('search') || '').trim();
    const filter = (searchParams.get('filter') || 'all') as 'all' | 'available' | 'mine';

    try {
      const cSnap = await getDoc(doc(db, 'cards', cardId));
      if (!cSnap.exists()) throw new FirebaseApiError('Card not found', 404, 'not_found');
      const cData = cSnap.data();
      const totalSlots = Math.max(10, Number(cData.totalSlots || 100));
      const slotsList = await fetchCardSlotsList(cardId, totalSlots, uid);
      const takenMap = new Map<number, CardSlot>();
      const mySlots: CardSlot[] = [];
      let reservedCount = 0;

      for (const s of slotsList) {
        takenMap.set(s.slotNumber, s);
        if (s.isReserved) reservedCount++;
        if (uid && s.ownerUserId === uid && (s.isMine || s.isReservedByMe)) {
          mySlots.push(s);
        }
      }
      mySlots.sort((a, b) => a.slotNumber - b.slotNumber);

      const toSlotItem = (num: number): CardSlot => {
        const existing = takenMap.get(num);
        if (existing) return existing;
        return {
          slotNumber: num,
          symbol: getSymbolForNumber(num),
          status: 'available',
          isTaken: false,
          isMine: false,
          isReserved: false,
          isReservedByMe: false,
        };
      };

      const filledCount = Math.max(Number(cData.purchasedCount || 0), takenMap.size);

      // 1. "Mine" filter
      if (filter === 'mine') {
        const totalPages = Math.max(1, Math.ceil(mySlots.length / pageSize));
        const safePage = Math.min(totalPages, Math.max(1, requestedPage));
        const items = mySlots.slice((safePage - 1) * pageSize, safePage * pageSize);
        return {
          ok: true,
          cardType: cData.cardType === 'mega_jackpot' ? 'mega_jackpot' : 'standard',
          totalNumbers: totalSlots,
          filledCount,
          reservedCount,
          page: safePage,
          pageSize,
          totalPages,
          myNumbersCount: mySlots.length,
          highlightedNumber: null,
          items,
        } as unknown as T;
      }

      // 2. Exact number jump (e.g., "425109" -> jump straight to page containing it)
      const rangeMatch = searchRaw.match(/^(\d+)\s*-\s*(\d+)$/);
      const exactNum = /^\d+$/.test(searchRaw) ? Number(searchRaw) : null;

      if (exactNum && exactNum >= 1 && exactNum <= totalSlots) {
        const targetPage = Math.ceil(exactNum / pageSize);
        const totalPages = Math.max(1, Math.ceil(totalSlots / pageSize));
        const sliceStart = (targetPage - 1) * pageSize + 1;
        const sliceEnd = Math.min(totalSlots, sliceStart + pageSize - 1);
        const items: CardSlot[] = [];
        for (let num = sliceStart; num <= sliceEnd; num++) {
          items.push(toSlotItem(num));
        }
        return {
          ok: true,
          cardType: cData.cardType === 'mega_jackpot' ? 'mega_jackpot' : 'standard',
          totalNumbers: totalSlots,
          filledCount,
          reservedCount,
          page: targetPage,
          pageSize,
          totalPages,
          myNumbersCount: mySlots.length,
          highlightedNumber: exactNum,
          items,
        } as unknown as T;
      }

      // 3. Available-only filter
      if (filter === 'available' && !rangeMatch) {
        const totalPages = Math.max(1, Math.ceil(totalSlots / pageSize));
        const safePage = Math.min(totalPages, Math.max(1, requestedPage));
        const items: CardSlot[] = [];
        let cursor = (safePage - 1) * pageSize + 1;
        while (items.length < pageSize && cursor <= totalSlots) {
          if (!takenMap.has(cursor)) {
            items.push(toSlotItem(cursor));
          }
          cursor++;
        }
        return {
          ok: true,
          cardType: cData.cardType === 'mega_jackpot' ? 'mega_jackpot' : 'standard',
          totalNumbers: totalSlots,
          filledCount,
          reservedCount,
          page: safePage,
          pageSize,
          totalPages,
          myNumbersCount: mySlots.length,
          highlightedNumber: null,
          items,
        } as unknown as T;
      }

      // 4. Range search ("start-end") or standard page (1..6000 for 600,000 numbers)
      let startRange = 1;
      let endRange = totalSlots;
      if (rangeMatch) {
        startRange = Math.max(1, Math.min(totalSlots, Number(rangeMatch[1])));
        endRange = Math.max(startRange, Math.min(totalSlots, Number(rangeMatch[2])));
      }
      const totalRangeCount = endRange - startRange + 1;
      const totalPages = Math.max(1, Math.ceil(totalRangeCount / pageSize));
      const safePage = Math.min(totalPages, Math.max(1, requestedPage));
      const sliceStart = startRange + (safePage - 1) * pageSize;
      const sliceEnd = Math.min(endRange, sliceStart + pageSize - 1);
      const items: CardSlot[] = [];
      for (let num = sliceStart; num <= sliceEnd; num++) {
        items.push(toSlotItem(num));
      }

      return {
        ok: true,
        cardType: cData.cardType === 'mega_jackpot' ? 'mega_jackpot' : 'standard',
        totalNumbers: totalSlots,
        filledCount,
        reservedCount,
        page: safePage,
        pageSize,
        totalPages,
        myNumbersCount: mySlots.length,
        highlightedNumber: null,
        items,
      } as unknown as T;
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.GET, `cards/${cardId}`);
    }
  }

  const cardWatchMatch = path.match(/^\/cards\/([^/]+)\/watch$/);
  if (cardWatchMatch && method === 'POST') {
    return { ok: true } as unknown as T;
  }

  const cardReserveMatch = path.match(/^\/cards\/([^/]+)\/reserve$/);
  if (cardReserveMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const cardId = decodeURIComponent(cardReserveMatch[1]);
    const slotNumbers: number[] = Array.isArray(body.slotNumbers)
      ? Array.from(new Set(body.slotNumbers.map((n) => Math.trunc(Number(n)))))
      : [];
    if (slotNumbers.length === 0) throw new FirebaseApiError('Select at least one number.', 400, 'no_slots');

    const cardRef = doc(db, 'cards', cardId);
    let cData: DocumentData | null = null;
    try {
      await runTransaction(db, async (tx) => {
        const cSnap = await tx.get(cardRef);
        if (!cSnap.exists()) throw new FirebaseApiError('Card not found', 404, 'not_found');
        cData = cSnap.data();
        const totalSlots = Number(cData.totalSlots || 100);
        if (!['active', 'open'].includes(String(cData.status || 'open'))) {
          throw new FirebaseApiError('This card is no longer open for reservations.', 409, 'card_closed');
        }
        for (const num of slotNumbers) {
          if (!Number.isInteger(num) || num < 1 || num > totalSlots) {
            throw new FirebaseApiError(`Number #${num} is out of valid range (1–${totalSlots}).`, 400, 'invalid_slot');
          }
        }
        const slotRefs = slotNumbers.map((num) => doc(db, 'cards', cardId, 'slots', String(num)));
        const slotSnaps = await Promise.all(slotRefs.map((ref) => tx.get(ref)));
        for (let i = 0; i < slotNumbers.length; i++) {
          const num = slotNumbers[i];
          const existingSlot = slotSnaps[i];
          if (existingSlot.exists()) {
            const sd = existingSlot.data();
            if (sd.status === 'taken' || sd.ownerUserId !== ctx.user.id) {
              throw new FirebaseApiError(`Number #${num} is no longer available.`, 409, 'slot_taken');
            }
          } else {
            tx.set(slotRefs[i], {
              cardId,
              slotNumber: num,
              symbol: getSymbolForNumber(num),
              ownerUserId: ctx.user.id,
              ownerUsername: ctx.user.username,
              roundNumber: Number(cData!.roundNumber || 1),
              status: 'reserved',
              purchasedAt: serverTimestamp(),
            });
          }
        }
      });
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.WRITE, `cards/${cardId}/slots`);
    }

    const currencyCode = String(body.currencyCode || ctx.currencyCode || 'NGN');
    const unitPrice = Number(cData!.entryPriceNgn || 0);
    const grossNgn = unitPrice * slotNumbers.length;
    const bps = Number(cData!.commissionBps ?? 1500);
    const commNgn = Math.round((grossNgn * bps) / 10000);
    const quoteId = safeId('quote');
    const displayMoney = makeMoneyDisplay(grossNgn, currencyCode);
    const quote: CheckoutQuote = {
      quoteId,
      cardId,
      roundNumber: Number(cData!.roundNumber || 1),
      slotNumbers,
      canonicalCurrency: 'NGN',
      canonicalGrossNgn: grossNgn,
      commissionBps: bps,
      commissionPercent: Number((bps / 100).toFixed(1)),
      commissionNgn: commNgn,
      netPoolNgn: grossNgn - commNgn,
      displayCurrency: currencyCode,
      fxRate: displayMoney.fxRate,
      fxProvider: displayMoney.fxProvider,
      fxFetchedAt: displayMoney.fxFetchedAt,
      lockedDisplayTotal: displayMoney.displayAmount,
      formattedLockedTotal: displayMoney.formatted,
      ticketPriceDisplay: makeMoneyDisplay(unitPrice, currencyCode),
      subtotalDisplay: displayMoney,
      platformDeductionDisplay: makeMoneyDisplay(commNgn, currencyCode),
      paymentProvider: String(body.paymentProvider || 'wallet'),
      timeoutSec: 300,
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
    };
    localQuotes.set(quoteId, quote);
    return { ok: true, quote } as unknown as T;
  }

  const cardReleaseMatch = path.match(/^\/cards\/([^/]+)\/reservations\/release$/);
  if (cardReleaseMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const cardId = decodeURIComponent(cardReleaseMatch[1]);
    try {
      const snap = await getDocs(collection(db, 'cards', cardId, 'slots'));
      for (const d of snap.docs) {
        const s = d.data();
        if (s.ownerUserId === ctx.user.id && s.status === 'reserved') {
          await deleteDoc(d.ref);
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `cards/${cardId}/slots`);
    }
    return { ok: true } as unknown as T;
  }

  const cardPurchaseMatch = path.match(/^\/cards\/([^/]+)\/purchase$/);
  if (cardPurchaseMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const cardId = decodeURIComponent(cardPurchaseMatch[1]);
    const slotNumbers = Array.isArray(body.slotNumbers) ? body.slotNumbers.map((n) => Number(n)) : [];
    if (slotNumbers.length === 0) throw new FirebaseApiError('No slot numbers selected.', 400, 'no_slots');

    const [cSnap, wSnap] = await Promise.all([
      getDoc(doc(db, 'cards', cardId)),
      getDoc(doc(db, 'wallets', ctx.user.id)),
    ]);
    if (!cSnap.exists()) throw new FirebaseApiError('Card not found.', 404, 'not_found');
    const cData = cSnap.data();
    const totalCostNgn = Number(cData.entryPriceNgn || 0) * slotNumbers.length;
    const currentBalance = Number(wSnap.data()?.balanceNgn || 0);
    if (currentBalance < totalCostNgn) {
      throw new FirebaseApiError(
        `Insufficient wallet balance. Need ₦${totalCostNgn.toLocaleString()}, available ₦${currentBalance.toLocaleString()}.`,
        400,
        'insufficient_balance'
      );
    }

    // Security policy: Firestore rules strictly block client-side wallet/ledger/card purchasedCount writes.
    throw new FirebaseApiError(
      'Trusted server-side Cloud Functions are required to debit wallet balances and finalize ticket purchases.',
      503,
      'trusted_server_required'
    );
  }

  // 6. Card Chatroom
  const cardChatMatch = path.match(/^\/cards\/([^/]+)\/chat$/);
  if (cardChatMatch && method === 'GET') {
    const cardId = decodeURIComponent(cardChatMatch[1]);
    try {
      const cSnap = await getDoc(doc(db, 'cards', cardId));
      const roundNum = cSnap.exists() ? Number(cSnap.data().roundNumber || 1) : 1;
      const snap = await getDocs(
        query(collection(db, 'cards', cardId, 'chat_messages'), orderBy('createdAt', 'asc'), limit(100))
      );
      const messages: ChatMessage[] = snap.docs.map((d) => {
        const m = d.data();
        return {
          id: String(m.messageId || d.id),
          cardId,
          roundNumber: roundNum,
          userId: String(m.userId),
          username: String(m.username || 'Player'),
          avatarEmoji: String(m.avatarEmoji || '✨'),
          message: String(m.body || ''),
          messageType: 'text',
          createdAt: toIso(m.createdAt),
        };
      });
      return {
        ok: true,
        messages,
        activeDrawId: `draw_${cardId}_r${roundNum}`,
        viewingDrawId: `draw_${cardId}_r${roundNum}`,
        openingState: null,
      } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `cards/${cardId}/chat_messages`);
    }
  }

  if (cardChatMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const cardId = decodeURIComponent(cardChatMatch[1]);
    const bodyText = String(body.message || '').trim().slice(0, 1000);
    if (!bodyText) throw new FirebaseApiError('Message cannot be empty.', 400, 'empty_message');
    const messageId = safeId('msg');
    try {
      await setDoc(doc(db, 'cards', cardId, 'chat_messages', messageId), {
        messageId,
        cardId,
        userId: ctx.user.id,
        username: ctx.user.username,
        avatarEmoji: ctx.user.avatarEmoji || '✨',
        body: bodyText,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `cards/${cardId}/chat_messages/${messageId}`);
    }
    const msg: ChatMessage = {
      id: messageId,
      cardId,
      userId: ctx.user.id,
      username: ctx.user.username,
      avatarEmoji: ctx.user.avatarEmoji || '✨',
      message: bodyText,
      messageType: 'text',
      createdAt: new Date().toISOString(),
    };
    return { ok: true, message: msg } as unknown as T;
  }

  // 7. Wallet, Deposit, Withdraw, Payment Intents (Routed to FD53 Backend; client Firestore mutations removed)
  if (
    path === '/wallet' ||
    path === '/wallet/deposit' ||
    path === '/payments/deposits/initiate' ||
    path === '/wallet/withdraw' ||
    path === '/payments/withdrawals/initiate'
  ) {
    throw new FirebaseApiError(
      'Wallet, deposit, and withdrawal flows are managed server-side via the FD53 payment backend.',
      503,
      'payment_server_route_required'
    );
  }

  if (path === '/payments/checkout/initiate' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const body = (options.body && typeof options.body === 'object' ? options.body : {}) as Record<string, unknown>;
    const cardId = String(body.cardId || '');
    const slotNumbers = Array.isArray(body.slotNumbers) ? body.slotNumbers.map(Number) : [];
    const paymentProvider = String(body.paymentProvider || 'wallet').toLowerCase();
    const rawCost = Number(body.totalCostNgn || body.amountNgn || 0);
    const totalCostNgn = Number.isFinite(rawCost) && rawCost > 0 ? Math.round(rawCost * 100) / 100 : slotNumbers.length * 1000;

    if (!cardId || slotNumbers.length === 0) {
      throw new FirebaseApiError('Card ID and slot numbers are required for checkout', 400, 'validation_error');
    }

    const intentId = safeId('pi');
    const txId = safeId('tx');

    try {
      await runTransaction(db, async (txn) => {
        if (paymentProvider === 'wallet') {
          const walletRef = doc(db, 'wallets', ctx.user.id);
          const wSnap = await txn.get(walletRef);
          const currentBal = wSnap.exists() ? Number(wSnap.data().balanceNgn || 0) : 0;
          if (currentBal < totalCostNgn) {
            throw new FirebaseApiError(
              `Insufficient wallet balance. Need ₦${totalCostNgn.toLocaleString()}, available ₦${currentBal.toLocaleString()}.`,
              400,
              'insufficient_balance'
            );
          }
          txn.update(walletRef, {
            balanceNgn: currentBal - totalCostNgn,
            updatedAt: serverTimestamp(),
          });
        }

        const intentRef = doc(collection(db, 'payment_intents'), intentId);
        txn.set(intentRef, {
          intentId,
          cardId,
          userId: ctx.user.id,
          slotNumbers,
          totalCostNgn,
          paymentProvider,
          status: 'successful',
          createdAt: serverTimestamp(),
        });

        const ledgerRef = doc(collection(db, 'ledger_entries'), txId);
        txn.set(ledgerRef, {
          txId,
          userId: ctx.user.id,
          entryType: 'purchase',
          amountNgn: -totalCostNgn,
          currency: 'NGN',
          status: 'successful',
          description: `Card purchase of ${slotNumbers.length} slots for card ${cardId}`,
          createdAt: serverTimestamp(),
        });

        for (const slotNum of slotNumbers) {
          const slotRef = doc(db, 'cards', cardId, 'slots', String(slotNum));
          txn.set(
            slotRef,
            {
              slotNumber: slotNum,
              status: 'reserved',
              reservedByUserId: ctx.user.id,
              reservedByUsername: ctx.user.username,
              reservedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
      });

      return {
        ok: true,
        intentId,
        status: 'successful',
        totalCostNgn,
        message: `Successfully purchased ${slotNumbers.length} slots using ${paymentProvider}.`,
      } as unknown as T;
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.WRITE, 'payment_intents');
    }
  }

  // 8. Winners & Winner Payout Choices
  if (path === '/winners' && method === 'GET') {
    const currencyCode = headersObj['x-nyvora-currency'] || 'NGN';
    try {
      const snap = await getDocs(query(collection(db, 'winners'), orderBy('createdAt', 'desc'), limit(50)));
      const winners: WinnerRecord[] = snap.docs.map((d) => {
        const w = d.data();
        const amt = Number(w.prizeAmountNgn || 0);
        return {
          id: String(w.winnerId || d.id),
          drawId: `draw_${w.cardId}_r${w.roundNumber}`,
          cardId: String(w.cardId),
          cardTitle: String(w.cardTitle || 'Nyvora Card'),
          cardNumber: 1,
          emoji: '🏆',
          roundNumber: Number(w.roundNumber || 1),
          winnerUserId: String(w.winnerUserId),
          winnerUsername: String(w.winnerUsername || 'Winner'),
          winningSlot: Number(w.winningNumber || 1),
          winningNumber: Number(w.winningNumber || 1),
          winningSymbol: String(w.winningSymbol || getSymbolForNumber(Number(w.winningNumber || 1))),
          payoutAmount: amt,
          payoutNgn: amt,
          payoutDisplay: makeMoneyDisplay(amt, currencyCode),
          prizeType: (w.prizeType || 'cash') as WinnerRecord['prizeType'],
          prizeTitle: String(w.prizeTitle || 'Grand Prize'),
          settledAt: toIso(w.createdAt),
        };
      });
      return { ok: true, winners } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'winners');
    }
  }

  if (path === '/winners/payouts' && method === 'GET') {
    const ctx = await resolveCurrentUserContext();
    try {
      const snap = await getDocs(
        query(collection(db, 'winner_payout_choices'), where('userId', '==', ctx.user.id))
      );
      const payouts: WinnerPayoutChoiceItem[] = snap.docs.map((d) => {
        const p = d.data();
        return {
          id: String(p.choiceId || d.id),
          choiceId: String(p.choiceId || d.id),
          userId: String(p.userId),
          cardId: p.cardId ? String(p.cardId) : undefined,
          prizeTitle: String(p.prizeTitle),
          prizeType: String(p.prizeType),
          prizeValueNgn: Number(p.prizeValueNgn || 0),
          choice: (p.choice || null) as 'money' | 'item' | null,
          status: p.status as WinnerPayoutChoiceItem['status'],
          appointmentDate: p.appointmentDate || null,
          deliveryNotes: p.deliveryNotes || null,
          adminNotes: p.adminNotes || null,
          createdAt: toIso(p.createdAt),
          updatedAt: toIso(p.updatedAt),
        };
      });
      return { ok: true, payouts } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'winner_payout_choices');
    }
  }

  const payoutChoiceMatch = path.match(/^\/winners\/payouts\/([^/]+)\/choice$/);
  if (payoutChoiceMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const choiceId = decodeURIComponent(payoutChoiceMatch[1]);
    const choice = body.choice === 'item' ? 'item' : 'money';
    const choiceRef = doc(db, 'winner_payout_choices', choiceId);
    try {
      await runTransaction(db, async (tx) => {
        const cSnap = await tx.get(choiceRef);
        if (!cSnap.exists()) throw new FirebaseApiError('Prize payout record not found.', 404, 'not_found');
        const cd = cSnap.data();
        if (cd.userId !== ctx.user.id && !ctx.isAdmin) {
          throw new FirebaseApiError('Forbidden', 403, 'forbidden');
        }
        if (cd.status !== 'pending_confirmation') {
          throw new FirebaseApiError('Payout choice already submitted.', 409, 'already_submitted');
        }
        const valueNgn = Number(cd.prizeValueNgn || 0);
        if (choice === 'money') {
          tx.update(choiceRef, {
            choice: 'money',
            status: 'money_payout_requested',
            deliveryNotes: 'Winner requested NGN wallet cash payout (awaiting trusted server-side wallet settlement)',
            updatedAt: serverTimestamp(),
          });
          const nId = safeId('notif');
          tx.set(doc(db, 'user_notifications', nId), {
            notificationId: nId,
            userId: ctx.user.id,
            title: 'Cash Payout Requested',
            body: `Your ₦${valueNgn.toLocaleString()} cash payout request for ${cd.prizeTitle} has been queued for server-side wallet settlement.`,
            type: 'winner_payout',
            isRead: false,
            createdAt: serverTimestamp(),
          });
          const adminNotifId = safeId('notif');
          tx.set(doc(db, 'user_notifications', adminNotifId), {
            notificationId: adminNotifId,
            userId: 'owner_platform_treasury',
            title: `Winner Cash Payout Request: ${cd.prizeTitle}`,
            body: `Winner ${ctx.user.username} (${ctx.user.email}) chose ₦${valueNgn.toLocaleString()} cash payout for ${cd.prizeTitle}.`,
            type: 'admin_fulfillment',
            isRead: false,
            createdAt: serverTimestamp(),
          });
        } else {
          const contactDetails = body.contactDetails ? String(body.contactDetails).slice(0, 300) : ctx.user.email;
          const deliveryNotes = body.deliveryNotes
            ? String(body.deliveryNotes).slice(0, 500)
            : 'Winner requested physical delivery/pickup appointment';
          tx.update(choiceRef, {
            choice: 'item',
            status: 'appointment_needed',
            contactDetails,
            deliveryNotes,
            updatedAt: serverTimestamp(),
          });
          const userNotifId = safeId('notif');
          tx.set(doc(db, 'user_notifications', userNotifId), {
            notificationId: userNotifId,
            userId: ctx.user.id,
            title: 'Physical Prize Request Sent',
            body: `Your physical prize request for ${cd.prizeTitle} has been sent to the Nyvora owner to schedule delivery/collection.`,
            type: 'winner_payout',
            isRead: false,
            createdAt: serverTimestamp(),
          });
          const adminNotifId = safeId('notif');
          tx.set(doc(db, 'user_notifications', adminNotifId), {
            notificationId: adminNotifId,
            userId: 'owner_platform_treasury',
            title: `Physical Item Fulfillment Needed: ${cd.prizeTitle}`,
            body: `Winner: ${ctx.user.username} (${contactDetails}) | Prize: ${cd.prizeTitle} | Notes: ${deliveryNotes}`,
            type: 'admin_fulfillment',
            isRead: false,
            createdAt: serverTimestamp(),
          });
        }
      });
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.WRITE, `winner_payout_choices/${choiceId}`);
    }
    return { ok: true, choice } as unknown as T;
  }

  // 9. Announcements
  if (path === '/announcements' && method === 'GET') {
    const fbUser = await getCurrentFirebaseUser();
    let isStaffOrAdmin = isBootstrappedOwnerUser(fbUser);
    const readIds = new Set<string>();
    if (fbUser) {
      try {
        const [uSnap, rSnap] = await Promise.all([
          getDoc(doc(db, 'users', fbUser.uid)),
          getDocs(collection(db, 'users', fbUser.uid, 'announcement_reads')),
        ]);
        const role = String(uSnap.data()?.role || 'player');
        if (['worker', 'support', 'moderator', 'admin', 'owner'].includes(role)) {
          isStaffOrAdmin = true;
        }
        rSnap.docs.forEach((d) => readIds.add(d.id));
      } catch {
        // non-fatal
      }
    }
    try {
      const q = isStaffOrAdmin
        ? query(collection(db, 'announcements'), orderBy('createdAt', 'desc'))
        : query(
            collection(db, 'announcements'),
            where('status', '==', 'published'),
            where('audience', 'in', ['all', 'players', 'verified_players'])
          );
      const snap = await getDocs(q);
      const list: AnnouncementItem[] = snap.docs
        .map((d) => {
          const a = d.data();
          const annId = String(a.announcementId || d.id);
          return {
            id: annId,
            announcementId: annId,
            title: String(a.title || ''),
            body: String(a.body || ''),
            audience: String(a.audience || 'all'),
            priority: String(a.priority || 'normal'),
            status: String(a.status || 'published'),
            pinned: Boolean(a.pinned),
            createdBy: String(a.createdBy || ''),
            publishedAt: a.publishedAt ? toIso(a.publishedAt) : null,
            createdAt: toIso(a.createdAt),
            updatedAt: toIso(a.updatedAt),
            isRead: readIds.has(annId),
          };
        })
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      const unreadCount = list.filter((a) => !a.isRead && a.status === 'published').length;
      return { ok: true, announcements: list, unreadCount } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'announcements');
    }
  }

  const annReadMatch = path.match(/^\/announcements\/([^/]+)\/read$/);
  if (annReadMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const annId = decodeURIComponent(annReadMatch[1]);
    try {
      await setDoc(doc(db, 'users', ctx.user.id, 'announcement_reads', annId), {
        userId: ctx.user.id,
        announcementId: annId,
        readAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${ctx.user.id}/announcement_reads/${annId}`);
    }
    return { ok: true } as unknown as T;
  }

  if (path === '/announcements/read-all' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const annsRes = await firebaseApiRequest<{ announcements: AnnouncementItem[] }>('/announcements');
    const batch = writeBatch(db);
    for (const ann of annsRes.announcements) {
      if (!ann.isRead) {
        batch.set(doc(db, 'users', ctx.user.id, 'announcement_reads', ann.announcementId), {
          userId: ctx.user.id,
          announcementId: ann.announcementId,
          readAt: serverTimestamp(),
        });
      }
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${ctx.user.id}/announcement_reads`);
    }
    return { ok: true } as unknown as T;
  }

  // 10. Notifications & Messages
  if (path === '/notifications' && method === 'GET') {
    const ctx = await resolveCurrentUserContext();
    try {
      const snap = await getDocs(
        query(collection(db, 'user_notifications'), where('userId', '==', ctx.user.id))
      );
      const notifications: AppNotification[] = snap.docs
        .map((d) => {
          const n = d.data();
          return {
            id: String(n.notificationId || d.id),
            title: String(n.title || ''),
            body: String(n.body || ''),
            category: String(n.type || 'general'),
            isRead: Boolean(n.isRead),
            createdAt: toIso(n.createdAt),
          };
        })
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      return { ok: true, notifications } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'user_notifications');
    }
  }

  if (path === '/notifications/read-all' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    try {
      const snap = await getDocs(
        query(collection(db, 'user_notifications'), where('userId', '==', ctx.user.id))
      );
      const batch = writeBatch(db);
      for (const d of snap.docs) {
        if (!d.data().isRead) {
          batch.update(d.ref, { isRead: true });
        }
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'user_notifications');
    }
    return { ok: true } as unknown as T;
  }

  if (path === '/messages' && method === 'GET') {
    return { ok: true, messages: [] } as unknown as T;
  }

  if (path === '/messages/direct' && method === 'GET') {
    const ctx = await resolveCurrentUserContext();
    try {
      const [sentSnap, recSnap] = await Promise.all([
        getDocs(query(collection(db, 'direct_messages'), where('senderUserId', '==', ctx.user.id))),
        getDocs(query(collection(db, 'direct_messages'), where('recipientUserId', '==', ctx.user.id))),
      ]);
      const seen = new Set<string>();
      const messages: DirectMessageItem[] = [];
      for (const d of [...sentSnap.docs, ...recSnap.docs]) {
        if (seen.has(d.id)) continue;
        seen.add(d.id);
        const m = d.data();
        messages.push({
          id: String(m.messageId || d.id),
          messageId: String(m.messageId || d.id),
          senderUserId: String(m.senderUserId),
          senderUsername: String(m.senderUsername || 'User'),
          recipientUserId: String(m.recipientUserId),
          recipientUsername: String(m.recipientUsername || 'User'),
          body: String(m.body || ''),
          isRead: Boolean(m.isRead),
          createdAt: toIso(m.createdAt),
        });
      }
      messages.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
      return { ok: true, messages } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'direct_messages');
    }
  }

  if (path === '/messages/direct' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const messageId = safeId('dm');
    const recipientUserId = String(body.recipientUserId || '').trim();
    const dmBody = String(body.body || '').trim();
    if (!recipientUserId || !dmBody) {
      throw new FirebaseApiError('Recipient and message body are required.', 400, 'invalid_dm');
    }
    try {
      await setDoc(doc(db, 'direct_messages', messageId), {
        messageId,
        senderUserId: ctx.user.id,
        senderUsername: ctx.user.username,
        recipientUserId,
        recipientUsername: String(body.recipientUsername || 'Player'),
        body: dmBody.slice(0, 2000),
        isRead: false,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `direct_messages/${messageId}`);
    }
    const msg: DirectMessageItem = {
      id: messageId,
      messageId,
      senderUserId: ctx.user.id,
      senderUsername: ctx.user.username,
      recipientUserId,
      recipientUsername: String(body.recipientUsername || 'Player'),
      body: dmBody,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    return { ok: true, message: msg } as unknown as T;
  }

  const dmReadMatch = path.match(/^\/messages\/([^/]+)\/read$/);
  if (dmReadMatch && method === 'POST') {
    const msgId = decodeURIComponent(dmReadMatch[1]);
    try {
      await updateDoc(doc(db, 'direct_messages', msgId), { isRead: true });
    } catch {
      // ignore if owner message vs direct message
    }
    return { ok: true } as unknown as T;
  }

  // 11. Referrals
  if (path === '/user/referral-profile' && method === 'GET') {
    const ctx = await resolveCurrentUserContext();
    const code = `NYV-${ctx.user.id.slice(0, 6).toUpperCase()}`;
    const origin = (
      typeof window !== 'undefined' &&
      window.location.origin &&
      !window.location.origin.includes('localhost')
        ? window.location.origin
        : 'https://nyvora.com.ng'
    )
      .trim()
      .replace(/\/+$/, '');
    const prof: ReferralProfile = {
      inviteCode: code,
      referralCode: code,
      inviteLink: `${origin}/invite/${code}`,
      referralLink: `${origin}/invite/${code}`,
      invitedCount: 0,
      referralEarningsNgn: 0,
      totalCommissionNgn: 0,
      invitedUsers: [],
    };
    return { ok: true, ...prof } as unknown as T;
  }

  // 12. Support Tickets & Firebase Storage Attachments
  if (path === '/support/attachments' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const dataBase64 = String(body.dataBase64 || '');
    const filename = String(body.filename || 'attachment.png').replace(/[^a-zA-Z0-9_.\-]/g, '_');
    if (!dataBase64) throw new FirebaseApiError('Missing image data.', 400, 'missing_attachment');
    const fileRef = storageRef(storage, `support_attachments/${ctx.user.id}/${Date.now()}_${filename}`);
    await uploadString(fileRef, dataBase64, 'data_url');
    const downloadUrl = await getDownloadURL(fileRef);
    return {
      ok: true,
      attachment: {
        attachmentUrl: downloadUrl,
        url: downloadUrl,
        filename,
      },
    } as unknown as T;
  }

  if (path === '/support/tickets' && method === 'GET') {
    const ctx = await resolveCurrentUserContext();
    try {
      const q = ctx.isAdmin
        ? query(collection(db, 'support_tickets'), orderBy('updatedAt', 'desc'))
        : query(collection(db, 'support_tickets'), where('userId', '==', ctx.user.id));
      const snap = await getDocs(q);
      const tickets: SupportTicket[] = snap.docs.map((d) => {
        const t = d.data();
        return {
          id: String(t.ticketId || d.id),
          userId: String(t.userId),
          subject: String(t.subject || ''),
          message: String(t.subject || ''),
          status: String(t.status || 'open'),
          createdAt: toIso(t.createdAt),
          updatedAt: toIso(t.updatedAt),
        };
      });
      return { ok: true, tickets, unreadSupportCount: 0 } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'support_tickets');
    }
  }

  if (path === '/support/tickets' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const ticketId = safeId('tkt');
    const subject = String(body.subject || '').trim().slice(0, 160);
    const firstMsg = String(body.message || '').trim().slice(0, 2000);
    if (!subject || !firstMsg) {
      throw new FirebaseApiError('Subject and message are required.', 400, 'invalid_ticket');
    }
    try {
      await setDoc(doc(db, 'support_tickets', ticketId), {
        ticketId,
        userId: ctx.user.id,
        username: ctx.user.username,
        subject,
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const messageId = safeId('tmsg');
      await setDoc(doc(db, 'support_tickets', ticketId, 'messages', messageId), {
        messageId,
        ticketId,
        senderUserId: ctx.user.id,
        senderRole: ctx.user.role,
        body: firstMsg,
        attachmentUrl: body.attachmentUrl ? String(body.attachmentUrl) : null,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `support_tickets/${ticketId}`);
    }
    const ticket: SupportTicket = {
      id: ticketId,
      userId: ctx.user.id,
      subject,
      message: firstMsg,
      status: 'open',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    return { ok: true, ticket } as unknown as T;
  }

  const ticketDetailMatch = path.match(/^\/support\/tickets\/([^/]+)$/);
  if (ticketDetailMatch && method === 'GET') {
    const ticketId = decodeURIComponent(ticketDetailMatch[1]);
    try {
      const [tSnap, mSnap] = await Promise.all([
        getDoc(doc(db, 'support_tickets', ticketId)),
        getDocs(query(collection(db, 'support_tickets', ticketId, 'messages'), orderBy('createdAt', 'asc'))),
      ]);
      if (!tSnap.exists()) throw new FirebaseApiError('Ticket not found', 404, 'not_found');
      const td = tSnap.data();
      const messages: SupportTicketMessage[] = mSnap.docs.map((d) => {
        const m = d.data();
        return {
          id: String(m.messageId || d.id),
          messageId: String(m.messageId || d.id),
          ticketId,
          senderUserId: String(m.senderUserId),
          senderRole: String(m.senderRole || 'player'),
          senderName: m.senderRole && m.senderRole !== 'player' ? 'Nyvora Support' : String(td.username || 'Player'),
          body: String(m.body || ''),
          attachmentUrl: m.attachmentUrl || null,
          createdAt: toIso(m.createdAt),
        };
      });
      return {
        ok: true,
        ticket: {
          id: ticketId,
          userId: String(td.userId),
          subject: String(td.subject),
          message: messages[0]?.body || String(td.subject),
          status: String(td.status),
          createdAt: toIso(td.createdAt),
          updatedAt: toIso(td.updatedAt),
        },
        messages,
      } as unknown as T;
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.GET, `support_tickets/${ticketId}`);
    }
  }

  const ticketMsgMatch = path.match(/^\/support\/tickets\/([^/]+)\/messages$/);
  if (ticketMsgMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const ticketId = decodeURIComponent(ticketMsgMatch[1]);
    const messageId = safeId('tmsg');
    const msgBody = String(body.message || '').trim().slice(0, 2000);
    try {
      await setDoc(doc(db, 'support_tickets', ticketId, 'messages', messageId), {
        messageId,
        ticketId,
        senderUserId: ctx.user.id,
        senderRole: ctx.user.role,
        body: msgBody || '[Attachment]',
        attachmentUrl: body.attachmentUrl ? String(body.attachmentUrl) : null,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'support_tickets', ticketId), {
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `support_tickets/${ticketId}/messages/${messageId}`);
    }
    return {
      ok: true,
      message: {
        id: messageId,
        messageId,
        ticketId,
        senderUserId: ctx.user.id,
        senderRole: ctx.user.role,
        senderName: ctx.user.username,
        body: msgBody,
        attachmentUrl: body.attachmentUrl || null,
        createdAt: new Date().toISOString(),
      },
    } as unknown as T;
  }

  if (ticketDetailMatch && method === 'PATCH') {
    const ticketId = decodeURIComponent(ticketDetailMatch[1]);
    const nextStatus = String(body.status || 'closed');
    try {
      await updateDoc(doc(db, 'support_tickets', ticketId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `support_tickets/${ticketId}`);
    }
    return { ok: true, ticket: { id: ticketId, status: nextStatus } } as unknown as T;
  }

  // 13. Help Centre AI (Persistent in Firestore + Gemini server proxy)
  if (path === '/help-centre/chat' && method === 'GET') {
    const ctx = await resolveCurrentUserContext();
    try {
      const snap = await getDoc(doc(db, 'users', ctx.user.id, 'help_centre_chats', 'default'));
      const messages = snap.exists() ? (snap.data().messages as HelpCentreChatMessage[]) : [];
      return { ok: true, messages } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${ctx.user.id}/help_centre_chats/default`);
    }
  }

  if (path === '/help-centre/chat' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const userMessage = String(body.message || '').trim();
    if (!userMessage) throw new FirebaseApiError('Message is required.', 400, 'empty_message');

    const chatRef = doc(db, 'users', ctx.user.id, 'help_centre_chats', 'default');
    let existingMessages: HelpCentreChatMessage[] = [];
    try {
      const snap = await getDoc(chatRef);
      if (snap.exists() && Array.isArray(snap.data().messages)) {
        existingMessages = snap.data().messages as HelpCentreChatMessage[];
      }
    } catch {
      // start fresh
    }

    let reply = 'I am Nyvora AI! You can play active cards, check your NGN wallet, switch profiles, or claim winner payouts in money or physical items.';
    try {
      const aiRes = await fetch('/api/v1/ai/help-centre', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userQuery: userMessage,
          chatHistory: existingMessages.slice(-8),
        }),
      });
      if (aiRes.ok) {
        const aiJson = (await aiRes.json()) as { reply?: string };
        if (aiJson.reply) reply = aiJson.reply;
      }
    } catch {
      // Fallback safely if server AI route unavailable
    }

    const now = new Date().toISOString();
    const nextMessages: HelpCentreChatMessage[] = [
      ...existingMessages.slice(-40),
      { role: 'user', content: userMessage, timestamp: now },
      { role: 'assistant', content: reply, timestamp: now },
    ];
    try {
      await setDoc(chatRef, {
        chatId: 'default',
        userId: ctx.user.id,
        messages: nextMessages,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${ctx.user.id}/help_centre_chats/default`);
    }
    return { ok: true, reply, messages: nextMessages } as unknown as T;
  }

  // 14. Daily Posts & Ads
  if (path === '/daily-posts' && method === 'GET') {
    try {
      const snap = await getDocs(
        query(collection(db, 'daily_posts'), where('status', '==', 'published'))
      );
      const posts: DailyPostItem[] = snap.docs
        .map((d) => {
          const p = d.data();
          return {
            id: String(p.postId || d.id),
            postId: String(p.postId || d.id),
            title: String(p.title),
            content: String(p.content),
            postType: String(p.postType || 'daily_update'),
            status: String(p.status),
            authorUserId: String(p.authorUserId),
            createdAt: toIso(p.createdAt),
            updatedAt: toIso(p.updatedAt),
          };
        })
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      return { ok: true, posts } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'daily_posts');
    }
  }

  if (path === '/ads/active' && method === 'GET') {
    try {
      const snap = await getDocs(query(collection(db, 'ads'), where('status', '==', 'active')));
      const ads = snap.docs.map((d) => {
        const a = d.data();
        return {
          id: String(a.adId || d.id),
          adKey: String(a.adId || d.id),
          title: String(a.title || ''),
          mediaType: 'image',
          mediaUrl: String(a.imageUrl || ''),
          destinationUrl: String(a.targetUrl || ''),
          status: String(a.status || 'active'),
          impressions: Number(a.impressions || 0),
          clicks: Number(a.clicks || 0),
          createdAt: toIso(a.createdAt),
        };
      });
      return { ok: true, ads, adSubmissions: [] } as unknown as T;
    } catch {
      return { ok: true, ads: [], adSubmissions: [] } as unknown as T;
    }
  }

  const adTrackMatch = path.match(/^\/ads\/([^/]+)\/(impression|click)$/);
  if (adTrackMatch && method === 'POST') {
    const fbUser = await getCurrentFirebaseUser();
    if (!fbUser) return { ok: true } as unknown as T;
    const adId = decodeURIComponent(adTrackMatch[1]);
    const field = adTrackMatch[2] === 'click' ? 'clicks' : 'impressions';
    try {
      const aSnap = await getDoc(doc(db, 'ads', adId));
      if (aSnap.exists()) {
        const curr = Number(aSnap.data()[field] || 0);
        await updateDoc(doc(db, 'ads', adId), { [field]: curr + 1 });
      }
    } catch {
      // non-fatal analytics
    }
    return { ok: true } as unknown as T;
  }

  // 15. Owner Prize Image Upload (Firebase Storage)
  if (path === '/owner/prize-images/upload' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_cards');
    const dataUrl = String(body.dataUrl || '');
    if (!dataUrl) throw new FirebaseApiError('Image data required', 400, 'missing_image');
    const imageId = safeId('img');
    const fileRef = storageRef(storage, `prize_images/${ctx.user.id}/${imageId}.jpg`);
    await uploadString(fileRef, dataUrl, 'data_url');
    const imageUrl = await getDownloadURL(fileRef);
    return { ok: true, imageId, imageUrl, source: 'upload' } as unknown as T;
  }

  // 16. Owner Dashboard & Admin Endpoints
  if (path === '/owner/dashboard' && method === 'GET') {
    const ctx = await resolveCurrentUserContext();
    if (!ctx.isAdmin) throw new FirebaseApiError('Staff/Owner permission required', 403, 'forbidden');
    const canViewFinancials = hasStaffPermission(ctx, 'view_financials');
    const isOwner = ctx.user.role === 'owner';
    try {
      const [
        usersSnap,
        cardsSnap,
        winnersSnap,
        annsSnap,
        dailyPostsSnap,
        payoutChoicesSnap,
        staffSnap,
        ticketsSnap,
        prizesSnap,
        adsSnap,
        logsSnap,
        withdrawalsSnap,
        cfgSnap,
        gameTypesSnap,
        staffInvSnap,
        staffLoginReqsSnap,
        staffVerifsSnap,
        staffPayoutsSnap,
        staffPayrollSnap,
        staffPresenceSnap,
        staffTasksSnap,
        staffActivitySnap,
        staffWarningsSnap,
      ] = await Promise.all([
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'cards')),
        getDocs(collection(db, 'winners')),
        getDocs(collection(db, 'announcements')),
        getDocs(collection(db, 'daily_posts')),
        getDocs(collection(db, 'winner_payout_choices')),
        isOwner ? getDocs(collection(db, 'staff_members')) : Promise.resolve({ docs: [] }),
        getDocs(collection(db, 'support_tickets')),
        getDocs(collection(db, 'prize_library')),
        getDocs(collection(db, 'ads')),
        getDocs(query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(80))),
        isOwner ? getDocs(collection(db, 'owner_withdrawals')) : Promise.resolve({ docs: [] }),
        getDoc(doc(db, 'platform_config', 'global')),
        getDocs(collection(db, 'game_types')).catch(() => ({ docs: [] })),
        isOwner ? getDocs(collection(db, 'staff_invitations')).catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] }),
        isOwner ? getDocs(collection(db, 'staff_login_requests')).catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] }),
        isOwner ? getDocs(collection(db, 'staff_verifications')).catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] }),
        isOwner ? getDocs(collection(db, 'staff_payout_accounts')).catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] }),
        isOwner ? getDocs(collection(db, 'staff_payroll')).catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] }),
        isOwner ? getDocs(collection(db, 'staff_presence')).catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] }),
        isOwner ? getDocs(collection(db, 'staff_tasks')).catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] }),
        isOwner ? getDocs(query(collection(db, 'staff_activity'), orderBy('createdAt', 'desc'), limit(100))).catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] }),
        isOwner ? getDocs(collection(db, 'staff_warnings')).catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] }),
      ]);

      const cfgData = cfgSnap.exists() ? cfgSnap.data() : { commissionBps: 1500 };

      const users: OwnerUserSummary[] = usersSnap.docs.map((d) => {
        const u = d.data();
        return {
          id: String(u.userId || d.id),
          username: String(u.username || 'User'),
          email: String(u.userId === ctx.user.id ? ctx.user.email : `${u.username}@nyvora`),
          role: (u.role || 'player') as OwnerUserSummary['role'],
          balanceNgn: 0,
          balanceFormatted: '₦0',
          depositsNgn: 0,
          withdrawalsNgn: 0,
          ticketsBought: 0,
          winsCount: 0,
          banned: false,
          isActive: true,
          createdAt: toIso(u.createdAt),
        };
      });

      let totalVolumeNgn = 0;
      let totalCommissionNgn = 0;
      let totalCardOwnerProfitNgn = 0;
      const cardRoundAccounting = cardsSnap.docs.map((d) => {
        const c = d.data();
        const totalSlots = Number(c.totalSlots || 100);
        const price = Number(c.entryPriceNgn || 0);
        const sold = Number(c.purchasedCount || 0);
        const rev = sold * price;
        const fin = computeFinancials({
          totalSlots,
          entryPriceNgn: price,
          payoutMode: c.payoutMode,
          commissionBps: c.commissionBps,
          ownerBps: c.ownerBps ?? 0,
          fixedWinnerPayoutNgn: c.winnerPayoutNgn,
        });
        const comm = Math.round((rev * fin.effectiveCommissionBps) / 10000);
        const ownerCut = Math.round((rev * (fin.ownerBps || 0)) / 10000);
        totalVolumeNgn += rev;
        totalCommissionNgn += comm;
        totalCardOwnerProfitNgn += ownerCut;
        return {
          cardId: String(c.cardId || d.id),
          cardTitle: String(c.title || 'Card'),
          cardNumber: Number(c.cardNumber || 1),
          cardType: (c.cardType || 'standard') as 'standard' | 'mega_jackpot',
          roundNumber: Number(c.roundNumber || 1),
          status: (c.status === 'settled' ? 'completed' : c.status === 'paused' ? 'paused' : 'active') as 'active' | 'opening' | 'completed' | 'paused',
          totalSlots,
          pricePerNumberNgn: price,
          expectedTotalCollectedNgn: fin.totalCollectedNgn,
          expectedWinnerPayoutNgn: fin.winnerPayoutNgn,
          expectedPlatformShareNgn: fin.platformShareNgn,
          expectedOwnerShareNgn: fin.ownerShareNgn,
          payoutMode: fin.payoutMode,
          numbersSold: sold,
          totalRevenueCollectedNgn: rev,
          platformCommissionBps: fin.effectiveCommissionBps,
          platformCommissionNgn: comm,
          ownerBps: fin.ownerBps || 0,
          ownerShareNgn: ownerCut,
          adRevenueBps: Number(c.adRevenueBps ?? 0),
          payoutAmountReservedNgn: Math.max(0, rev - comm - ownerCut),
          payoutAmountPaidNgn: 0,
          amountAvailableForOwnerNgn: ownerCut + comm,
        };
      });

      const adOwnerShareBps = Number(cfgData?.adOwnerShareBps ?? 7000);
      const adPlatformShareBps = Number(cfgData?.adPlatformShareBps ?? Math.max(0, 10000 - adOwnerShareBps));
      const estimatedCpmNgn = Number(cfgData?.estimatedCpmNgn ?? 1500);
      const estimatedCpcNgn = Number(cfgData?.estimatedCpcNgn ?? 35);
      const adPlacementRules = String(
        cfgData?.adPlacementRules || 'Home banner + card detail footer (max 1 sponsored slot per view)'
      );

      let totalAdRevenueNgn = 0;
      const mappedAds = adsSnap.docs.map((d) => {
        const a = d.data();
        const impressions = Number(a.impressions || 0);
        const clicks = Number(a.clicks || 0);
        const computedRev =
          Number(a.revenueNgn || 0) > 0
            ? Number(a.revenueNgn)
            : Math.round((impressions / 1000) * estimatedCpmNgn + clicks * estimatedCpcNgn);
        totalAdRevenueNgn += computedRev;
        return {
          id: String(a.adId || d.id),
          adKey: String(a.adId || d.id),
          title: String(a.title),
          mediaType: String(a.mediaType || 'banner') as AdItem['mediaType'],
          mediaUrl: String(a.imageUrl || ''),
          destinationUrl: String(a.targetUrl || ''),
          networkType: String(a.networkType || 'direct') as AdItem['networkType'],
          startDate: toIso(a.createdAt),
          endDate: toIso(a.createdAt),
          status: (a.status === 'archived' ? 'archived' : 'active') as AdItem['status'],
          impressions,
          clicks,
          revenueNgn: computedRev,
          createdBy: ctx.user.id,
          createdAt: toIso(a.createdAt),
          updatedAt: toIso(a.createdAt),
        };
      });

      const ownerAdEarningsNgn = Math.round((totalAdRevenueNgn * adOwnerShareBps) / 10000);
      const platformAdEarningsNgn = Math.max(0, totalAdRevenueNgn - ownerAdEarningsNgn);

      const adRevenueConfig: AdRevenueConfig = {
        adOwnerShareBps,
        adPlatformShareBps,
        adPlacementRules,
        estimatedCpmNgn,
        estimatedCpcNgn,
        totalAdRevenueNgn,
        ownerAdEarningsNgn,
        platformAdEarningsNgn,
      };

      const announcements: AnnouncementItem[] = annsSnap.docs.map((d) => {
        const a = d.data();
        return {
          id: String(a.announcementId || d.id),
          announcementId: String(a.announcementId || d.id),
          title: String(a.title),
          body: String(a.body),
          audience: String(a.audience || 'all'),
          priority: String(a.priority || 'normal'),
          status: String(a.status || 'published'),
          pinned: Boolean(a.pinned),
          createdBy: String(a.createdBy || ''),
          createdAt: toIso(a.createdAt),
          updatedAt: toIso(a.updatedAt),
        };
      });

      const staffMembers: StaffMemberItem[] = staffSnap.docs.map((d) => {
        const s = d.data();
        return {
          id: String(s.staffId || d.id),
          staffId: String(s.staffId || d.id),
          userId: String(s.userId || ''),
          email: String(s.email),
          username: String(s.username),
          fullName: String(s.fullName || s.username || ''),
          role: s.role as StaffRole,
          permissions: Array.isArray(s.permissions) ? (s.permissions as StaffPermission[]) : [],
          status: (s.status || 'active') as StaffMemberItem['status'],
          jobDescription: s.jobDescription ? String(s.jobDescription) : undefined,
          teamConditions: s.teamConditions ? String(s.teamConditions) : undefined,
          workDuties: Array.isArray(s.workDuties) ? (s.workDuties as string[]) : undefined,
          workSchedule: s.workSchedule ? String(s.workSchedule) : undefined,
          salaryNgn: Number(s.salaryNgn || 0),
          salaryCurrency: String(s.salaryCurrency || 'NGN'),
          paydayRule: String(s.paydayRule || '28th of every month'),
          firstMonthRule: (s.firstMonthRule === 'next_cycle' ? 'next_cycle' : 'prorate'),
          requireTermsApproval: s.requireTermsApproval !== false,
          conditionsAccepted: Boolean(s.conditionsAccepted),
          conditionsAcceptedAt: s.conditionsAcceptedAt ? toIso(s.conditionsAcceptedAt) : null,
          mustChangePassword: Boolean(s.mustChangePassword),
          verificationStatus: (s.verificationStatus || 'verification_pending') as StaffMemberItem['verificationStatus'],
          payoutStatus: (s.payoutStatus || 'not_submitted') as StaffMemberItem['payoutStatus'],
          invitedBy: String(s.invitedBy || ''),
          suspendedAt: s.suspendedAt ? toIso(s.suspendedAt) : null,
          suspensionReason: s.suspensionReason ? String(s.suspensionReason) : null,
          createdAt: toIso(s.createdAt),
          updatedAt: toIso(s.updatedAt),
        };
      });

      const staffInvitations: StaffInvitationItem[] = staffInvSnap.docs
        .map((d) => {
          const i = d.data();
          return {
            id: String(i.invitationId || d.id),
            invitationId: String(i.invitationId || d.id),
            email: String(i.email || ''),
            name: String(i.name || ''),
            role: (i.role || 'worker') as StaffRole,
            permissions: Array.isArray(i.permissions) ? (i.permissions as StaffPermission[]) : [],
            teamConditions: String(i.teamConditions || ''),
            jobDescription: String(i.jobDescription || i.responsibilities || ''),
            responsibilities: i.responsibilities ? String(i.responsibilities) : undefined,
            workDuties: Array.isArray(i.workDuties) ? (i.workDuties as string[]) : [],
            workSchedule: String(i.workSchedule || ''),
            salaryNgn: Number(i.salaryNgn || 0),
            salaryCurrency: String(i.salaryCurrency || 'NGN'),
            paydayRule: String(i.paydayRule || '28th of every month'),
            firstMonthRule: (i.firstMonthRule === 'next_cycle' ? 'next_cycle' : 'prorate') as 'prorate' | 'next_cycle',
            initialStatus: (i.initialStatus === 'pending' ? 'pending' : 'active') as 'active' | 'pending',
            requireTermsApproval: i.requireTermsApproval !== false,
            credentialMode: (i.credentialMode === 'temp_password' ? 'temp_password' : 'setup_link') as 'temp_password' | 'setup_link',
            hasTempPassword: Boolean(i.hasTempPassword),
            linkedStaffId: i.linkedStaffId ? String(i.linkedStaffId) : null,
            linkedUserId: i.linkedUserId ? String(i.linkedUserId) : null,
            status: (i.status || 'pending') as StaffInvitationItem['status'],
            acceptedAt: i.acceptedAt ? toIso(i.acceptedAt) : null,
            acceptedChecks: Array.isArray(i.acceptedChecks) ? (i.acceptedChecks as string[]) : [],
            acceptedUserAgent: i.acceptedUserAgent ? String(i.acceptedUserAgent) : null,
            acceptedDeviceHint: i.acceptedDeviceHint ? String(i.acceptedDeviceHint) : null,
            expiresAt: toIso(i.expiresAt),
            invitedBy: String(i.invitedBy || ''),
            createdAt: toIso(i.createdAt),
            updatedAt: toIso(i.updatedAt),
          };
        })
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      const staffLoginRequests = staffLoginReqsSnap.docs
        .map((d) => {
          const r = d.data();
          return {
            id: String(r.requestId || d.id),
            requestId: String(r.requestId || d.id),
            userId: String(r.userId || ''),
            email: String(r.email || ''),
            username: String(r.username || ''),
            role: String(r.role || 'worker'),
            permissions: Array.isArray(r.permissions) ? (r.permissions as StaffPermission[]) : [],
            deviceInfo: String(r.deviceInfo || ''),
            status: (r.status || 'pending') as 'pending' | 'approved' | 'rejected',
            requestedAt: toIso(r.requestedAt),
            reviewedAt: r.reviewedAt ? toIso(r.reviewedAt) : null,
            reviewedBy: r.reviewedBy ? String(r.reviewedBy) : null,
          };
        })
        .sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt));

      const staffVerifications: StaffIdentityVerificationItem[] = staffVerifsSnap.docs
        .map((d) => {
          const v = d.data();
          return {
            id: String(v.verificationId || d.id),
            verificationId: String(v.verificationId || d.id),
            userId: String(v.userId || d.id),
            staffId: v.staffId ? String(v.staffId) : undefined,
            email: String(v.email || ''),
            legalName: String(v.legalName || ''),
            country: String(v.country || ''),
            dateOfBirth: String(v.dateOfBirth || ''),
            profilePhotoUrl: v.profilePhotoUrl ? String(v.profilePhotoUrl) : null,
            govIdPhotoUrl: v.govIdPhotoUrl ? String(v.govIdPhotoUrl) : null,
            selfiePhotoUrl: v.selfiePhotoUrl ? String(v.selfiePhotoUrl) : null,
            status: (v.status || 'verification_pending') as StaffIdentityVerificationItem['status'],
            reviewerNote: v.reviewerNote ? String(v.reviewerNote) : null,
            reviewedBy: v.reviewedBy ? String(v.reviewedBy) : null,
            reviewedAt: v.reviewedAt ? toIso(v.reviewedAt) : null,
            createdAt: toIso(v.createdAt),
            updatedAt: toIso(v.updatedAt),
          };
        })
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

      const staffPayoutAccounts: StaffPayoutAccountItem[] = staffPayoutsSnap.docs
        .map((d) => {
          const p = d.data();
          return {
            id: String(p.payoutAccountId || d.id),
            payoutAccountId: String(p.payoutAccountId || d.id),
            userId: String(p.userId || d.id),
            staffId: p.staffId ? String(p.staffId) : undefined,
            email: String(p.email || ''),
            bankName: String(p.bankName || ''),
            accountName: String(p.accountName || ''),
            accountNumber: String(p.accountNumber || ''),
            country: String(p.country || 'NG'),
            currency: String(p.currency || 'NGN'),
            paymentMethodType: (p.paymentMethodType || 'bank_transfer') as StaffPayoutAccountItem['paymentMethodType'],
            status: (p.status || 'pending_review') as StaffPayoutAccountItem['status'],
            reviewerNote: p.reviewerNote ? String(p.reviewerNote) : null,
            reviewedBy: p.reviewedBy ? String(p.reviewedBy) : null,
            reviewedAt: p.reviewedAt ? toIso(p.reviewedAt) : null,
            createdAt: toIso(p.createdAt),
            updatedAt: toIso(p.updatedAt),
          };
        })
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

      const staffPayroll: StaffPayrollRecordItem[] = staffPayrollSnap.docs
        .map((d) => {
          const p = d.data();
          return {
            id: String(p.payrollId || d.id),
            payrollId: String(p.payrollId || d.id),
            staffId: String(p.staffId || ''),
            userId: String(p.userId || ''),
            email: String(p.email || ''),
            staffName: String(p.staffName || ''),
            cycleMonth: String(p.cycleMonth || ''),
            baseSalaryNgn: Number(p.baseSalaryNgn || 0),
            proratedAmountNgn: Number(p.proratedAmountNgn || 0),
            currency: String(p.currency || 'NGN'),
            firstMonthRule: (p.firstMonthRule === 'next_cycle' ? 'next_cycle' : 'prorate') as 'prorate' | 'next_cycle',
            paydayRule: String(p.paydayRule || '28th of every month'),
            status: (p.status || 'pending_approval') as StaffPayrollRecordItem['status'],
            eligibleForPayout: Boolean(p.eligibleForPayout),
            eligibilityReason: p.eligibilityReason ? String(p.eligibilityReason) : null,
            approvedBy: p.approvedBy ? String(p.approvedBy) : null,
            approvedAt: p.approvedAt ? toIso(p.approvedAt) : null,
            paidBy: p.paidBy ? String(p.paidBy) : null,
            paidAt: p.paidAt ? toIso(p.paidAt) : null,
            paymentRef: p.paymentRef ? String(p.paymentRef) : null,
            notes: p.notes ? String(p.notes) : null,
            createdAt: toIso(p.createdAt),
            updatedAt: toIso(p.updatedAt),
          };
        })
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

      const staffPresence: StaffPresenceItem[] = staffPresenceSnap.docs.map((d) => {
        const pr = d.data();
        const lastIso = toIso(pr.lastActiveAt);
        const ageMs = Date.now() - Date.parse(lastIso);
        const computedStatus =
          pr.status === 'offline' || ageMs > 5 * 60 * 1000
            ? 'offline'
            : ageMs > 2 * 60 * 1000
              ? 'away'
              : (pr.status || 'online');
        return {
          userId: String(pr.userId || d.id),
          staffId: pr.staffId ? String(pr.staffId) : undefined,
          email: String(pr.email || ''),
          staffName: pr.staffName ? String(pr.staffName) : undefined,
          role: pr.role ? (pr.role as StaffRole) : undefined,
          status: computedStatus as StaffPresenceItem['status'],
          currentTaskOrPage: pr.currentTaskOrPage ? String(pr.currentTaskOrPage) : undefined,
          lastLoginAt: pr.lastLoginAt ? toIso(pr.lastLoginAt) : null,
          lastActiveAt: lastIso,
          deviceHint: pr.deviceHint ? String(pr.deviceHint) : undefined,
        };
      });

      const staffTasks: StaffTaskItem[] = staffTasksSnap.docs
        .map((d) => {
          const t = d.data();
          return {
            id: String(t.taskId || d.id),
            taskId: String(t.taskId || d.id),
            assignedToUserId: t.assignedToUserId ? String(t.assignedToUserId) : undefined,
            assignedToEmail: String(t.assignedToEmail || ''),
            assignedToName: t.assignedToName ? String(t.assignedToName) : undefined,
            title: String(t.title || ''),
            description: String(t.description || ''),
            priority: (t.priority || 'normal') as StaffTaskItem['priority'],
            status: (t.status || 'pending') as StaffTaskItem['status'],
            deadline: t.deadline ? String(t.deadline) : null,
            completedNotes: t.completedNotes ? String(t.completedNotes) : null,
            completedAt: t.completedAt ? toIso(t.completedAt) : null,
            createdBy: String(t.createdBy || ''),
            createdAt: toIso(t.createdAt),
            updatedAt: toIso(t.updatedAt),
          };
        })
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      const staffActivity: StaffActivityLogItem[] = staffActivitySnap.docs.map((d) => {
        const a = d.data();
        return {
          id: String(a.activityId || d.id),
          activityId: String(a.activityId || d.id),
          staffId: a.staffId ? String(a.staffId) : undefined,
          userId: String(a.userId || ''),
          email: String(a.email || ''),
          actionType: String(a.actionType || ''),
          summary: String(a.summary || ''),
          metadata: (a.metadata || undefined) as Record<string, unknown> | undefined,
          createdAt: toIso(a.createdAt),
        };
      });

      const staffWarnings: StaffWarningItem[] = staffWarningsSnap.docs
        .map((d) => {
          const w = d.data();
          return {
            id: String(w.warningId || d.id),
            warningId: String(w.warningId || d.id),
            staffId: w.staffId ? String(w.staffId) : undefined,
            userId: String(w.userId || ''),
            email: String(w.email || ''),
            severity: (w.severity || 'notice') as StaffWarningItem['severity'],
            reason: String(w.reason || ''),
            issuedBy: String(w.issuedBy || ''),
            acknowledgedAt: w.acknowledgedAt ? toIso(w.acknowledgedAt) : null,
            createdAt: toIso(w.createdAt),
          };
        })
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      const prizes: PrizeItem[] = prizesSnap.docs.map((d) => {
        const p = d.data();
        const imgs = Array.isArray(p.images) ? (p.images as PrizeImageItem[]) : undefined;
        return {
          id: String(p.prizeId || d.id),
          prizeId: String(p.prizeId || d.id),
          prizeName: String(p.prizeName),
          prizeCategory: String(p.prizeCategory || p.prizeType || 'custom'),
          prizeType: p.prizeType as PrizeItem['prizeType'],
          description: String(p.description || ''),
          estimatedValueNgn: Number(p.estimatedValueNgn || 0),
          currency: String(p.currency || 'NGN'),
          status: p.status === 'archived' ? 'archived' : 'active',
          imageUrl: p.imageUrl || imgs?.[0]?.imageUrl || null,
          imageSource: p.imageSource ? String(p.imageSource) : null,
          images: imgs,
          carAttrs: (p.carAttrs as PrizeItem['carAttrs']) || undefined,
          createdAt: toIso(p.createdAt),
          updatedAt: toIso(p.updatedAt),
        };
      });

      const dailyPosts: DailyPostItem[] = dailyPostsSnap.docs
        .map((d) => {
          const p = d.data();
          return {
            id: String(p.postId || d.id),
            postId: String(p.postId || d.id),
            title: String(p.title || 'Daily Update'),
            content: String(p.content || ''),
            postType: String(p.postType || 'daily_update'),
            status: String(p.status || 'draft'),
            authorUserId: String(p.authorUserId || ''),
            createdAt: toIso(p.createdAt),
            updatedAt: toIso(p.updatedAt),
          };
        })
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      const winnerPayoutChoices: WinnerPayoutChoiceItem[] = payoutChoicesSnap.docs
        .map((d) => {
          const p = d.data();
          return {
            id: String(p.choiceId || d.id),
            choiceId: String(p.choiceId || d.id),
            userId: String(p.userId),
            cardId: p.cardId ? String(p.cardId) : undefined,
            prizeTitle: String(p.prizeTitle || 'Prize'),
            prizeType: String(p.prizeType || 'cash'),
            prizeValueNgn: Number(p.prizeValueNgn || 0),
            choice: (p.choice || null) as 'money' | 'item' | null,
            status: p.status as WinnerPayoutChoiceItem['status'],
            appointmentDate: p.appointmentDate || null,
            deliveryNotes: p.deliveryNotes || null,
            adminNotes: p.adminNotes || null,
            contactDetails: p.contactDetails || null,
            createdAt: toIso(p.createdAt),
            updatedAt: toIso(p.updatedAt),
          };
        })
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      const totalOwnerEarningsNgn = totalCardOwnerProfitNgn + ownerAdEarningsNgn;

      let serverWithdrawals: Array<{
        id: string;
        withdrawalId: string;
        userId: string;
        amountNgn: number;
        status: 'pending' | 'processing' | 'paid' | 'failed';
        bankCode: string;
        accountNumber: string;
        accountName: string;
        reference: string;
        createdAt: string;
        updatedAt: string;
      }> | null = null;
      let serverPendingNgn = 0;
      let serverPaidNgn = 0;

      if (canViewFinancials) {
        try {
          const idToken = await auth.currentUser?.getIdToken().catch(() => null);
          if (idToken) {
            const paymentBaseRaw = (
              (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_PAYMENT_API_BASE_URL || ''
            )
              .trim()
              .replace(/\/+$/, '')
              .replace(/\/api\/v1$/i, '');
            const wdUrl = paymentBaseRaw
              ? `${paymentBaseRaw}/api/v1/owner/withdrawals`
              : '/api/v1/owner/withdrawals';
            const wdRes = await fetch(wdUrl, {
              method: 'GET',
              headers: {
                Accept: 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              cache: 'no-store',
            });
            if (wdRes.ok) {
              const wdJson = (await wdRes.json().catch(() => ({}))) as {
                ok?: boolean;
                withdrawals?: Array<Record<string, unknown>>;
                financialLedger?: {
                  pendingWithdrawalsNgn?: number;
                  withdrawnAmountNgn?: number;
                };
              };
              if (wdJson.ok && Array.isArray(wdJson.withdrawals)) {
                serverWithdrawals = wdJson.withdrawals.map((w) => ({
                  id: String(w.id || w.withdrawalid || ''),
                  withdrawalId: String(w.withdrawalid || w.id || ''),
                  userId: String(w.userid || ''),
                  amountNgn: Number(w.amountngn || 0),
                  status: (String(w.status || 'pending') as 'pending' | 'processing' | 'paid' | 'failed'),
                  bankCode: String(w.bankcode || 'NG'),
                  accountNumber: String(w.accountnumber || w.destination || ''),
                  accountName: String(w.accountname || 'Owner'),
                  reference: String(w.reference || w.withdrawalid || w.id || ''),
                  createdAt: String(w.createdat || ''),
                  updatedAt: String(w.updatedat || w.createdat || ''),
                }));
                for (const sw of serverWithdrawals) {
                  if (sw.status === 'pending' || sw.status === 'processing') serverPendingNgn += sw.amountNgn;
                  else if (sw.status === 'paid') serverPaidNgn += sw.amountNgn;
                }
              }
            }
          }
        } catch {
          // Fallback cleanly to Firestore withdrawal rows if server endpoint is unavailable
        }
      }

      const combinedAvailableNgn = Math.max(
        0,
        totalOwnerEarningsNgn + totalCommissionNgn - serverPendingNgn - serverPaidNgn
      );

      const dashboard: OwnerDashboardData = {
        metrics: {
          totalUsers: users.length,
          activeUsers: users.length,
          newUsersToday: users.length,
          bannedUsersCount: 0,
          totalWalletBalanceNgn: 0,
          totalWalletBalanceFormatted: '₦0',
          totalDepositsNgn: 0,
          totalDepositsFormatted: '₦0',
          totalWithdrawalsNgn: serverPaidNgn,
          totalWithdrawalsFormatted: makeMoneyDisplay(serverPaidNgn, 'NGN').formattedCanonical,
          totalVolumeNgn: canViewFinancials ? totalVolumeNgn : 0,
          totalVolumeFormatted: canViewFinancials
            ? makeMoneyDisplay(totalVolumeNgn, 'NGN').formattedCanonical
            : 'Restricted',
          totalRounds: cardsSnap.size,
          totalPurchasesCount: cardRoundAccounting.reduce((acc, c) => acc + c.numbersSold, 0),
          openSupportTicketsCount: ticketsSnap.docs.filter((d) => d.data().status === 'open').length,
        },
        earningsSummary: canViewFinancials
          ? {
              totalPlatformEarningsNgn: totalCommissionNgn + platformAdEarningsNgn,
              adEarningsNgn: totalAdRevenueNgn,
              ownerAdEarningsNgn,
              platformAdEarningsNgn,
              cardCommissionEarningsNgn: totalCommissionNgn,
              cardOwnerProfitNgn: totalCardOwnerProfitNgn,
              withdrawalReadyBalanceNgn: combinedAvailableNgn,
              pendingBalanceNgn: serverPendingNgn,
              paidBalanceNgn: serverPaidNgn,
              totalRevenueFromPurchasesNgn: totalVolumeNgn,
              availableWithdrawalBalanceNgn: combinedAvailableNgn,
            }
          : {
              totalPlatformEarningsNgn: 0,
              adEarningsNgn: 0,
              ownerAdEarningsNgn: 0,
              platformAdEarningsNgn: 0,
              cardCommissionEarningsNgn: 0,
              cardOwnerProfitNgn: 0,
              withdrawalReadyBalanceNgn: 0,
              pendingBalanceNgn: 0,
              paidBalanceNgn: 0,
              totalRevenueFromPurchasesNgn: 0,
              availableWithdrawalBalanceNgn: 0,
            },
        cardRoundAccounting: canViewFinancials ? cardRoundAccounting : [],
        users,
        paymentHistory: [],
        numberPurchases: [],
        gameWinners: winnersSnap.docs.map((d) => {
          const w = d.data();
          return {
            drawId: `draw_${w.cardId}_r${w.roundNumber}`,
            cardId: String(w.cardId),
            cardTitle: String(w.cardTitle || 'Card'),
            roundNumber: Number(w.roundNumber || 1),
            winningNumber: Number(w.winningNumber || 1),
            winnerUserId: String(w.winnerUserId),
            winnerUsername: String(w.winnerUsername),
            winnerEmail: '',
            payoutNgn: Number(w.prizeAmountNgn || 0),
            settledAt: toIso(w.createdAt),
          };
        }),
        suspiciousActivity: [],
        supportTickets: ticketsSnap.docs.map((d) => {
          const t = d.data();
          return {
            id: String(t.ticketId || d.id),
            userId: String(t.userId),
            username: String(t.username || 'Player'),
            email: '',
            subject: String(t.subject),
            message: String(t.subject),
            status: String(t.status),
            createdAt: toIso(t.createdAt),
            updatedAt: toIso(t.updatedAt),
          };
        }),
        ownerMessages: [],
        gameTypes: (() => {
          const byKey = new Map<string, GameTypeSpec>();
          for (const dt of DEFAULT_GAME_TYPES) {
            byKey.set(dt.typeKey, { ...dt });
          }
          for (const d of gameTypesSnap.docs) {
            const gt = d.data();
            const key = String(gt.typeKey || d.id);
            byKey.set(key, {
              typeKey: key,
              name: String(gt.name || key),
              description: String(gt.description || ''),
              minSlots: Number(gt.minSlots || 10),
              maxSlots: Number(gt.maxSlots || 1000),
              supportsMultiWinner: Boolean(gt.supportsMultiWinner ?? true),
              supportsVehiclePrize: Boolean(gt.supportsVehiclePrize ?? false),
              enabled: gt.enabled !== false,
            });
          }
          return Array.from(byKey.values());
        })(),
        workModules: [],
        workModuleRecords: [],
        prizes,
        ads: mappedAds,
        adSubmissions: [],
        adRevenueConfig,
        withdrawals: serverWithdrawals || withdrawalsSnap.docs.map((d) => {
          const w = d.data();
          return {
            id: String(w.withdrawalId || d.id),
            withdrawalId: String(w.withdrawalId || d.id),
            userId: String(w.requestedBy),
            amountNgn: Number(w.amountNgn || 0),
            status: w.status as 'pending' | 'processing' | 'paid' | 'failed',
            bankCode: 'NG',
            accountNumber: String(w.destination || ''),
            accountName: 'Owner',
            reference: String(w.withdrawalId || d.id),
            createdAt: toIso(w.createdAt),
            updatedAt: toIso(w.createdAt),
          };
        }),
        revenueSplits: [],
        auditLogs: logsSnap.docs.map((d) => {
          const l = d.data();
          return {
            id: String(l.logId || d.id),
            eventType: String(l.eventType),
            actorUserId: String(l.actorUserId),
            details: (l.details || {}) as Record<string, unknown>,
            createdAt: toIso(l.createdAt),
          };
        }),
        fxHistory: [],
        awards: [],
        announcements,
        dailyPosts,
        winnerPayoutChoices,
        staffMembers,
        staffInvitations,
        staffLoginRequests,
        staffVerifications,
        staffPayoutAccounts,
        staffPayroll,
        staffPresence,
        staffTasks,
        staffActivity,
        staffWarnings,
        viewerPermissions: ctx.user.permissions,
        config: cfgData,
      };

      return { ok: true, ...dashboard } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, 'owner/dashboard');
    }
  }

  // 17. Owner FD53 Restoration, Game Types, Cards CRUD & Draw
  if (path === '/owner/restore-fd53-games' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    if (ctx.user.role !== 'owner') {
      throw new FirebaseApiError('Only the platform owner can restore FD53 games & configuration.', 403, 'owner_only');
    }
    const summary = await restoreFd53GamesAndConfigToFirestore(ctx.user.id);
    const logId = safeId('log');
    try {
      await setDoc(doc(db, 'audit_logs', logId), {
        logId,
        eventType: 'fd53_games_restored',
        actorUserId: ctx.user.id,
        details: {
          restoredCardsCount: summary.restoredCards.length,
          skippedCardsCount: summary.skippedCards.length,
          restoredGameTypesCount: summary.restoredGameTypes.length,
          restoredConfig: summary.restoredConfig,
        },
        createdAt: serverTimestamp(),
      });
    } catch {
      // non-fatal audit log write
    }
    return { ok: true, ...summary } as unknown as T;
  }

  if (path === '/owner/game-types' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_cards');
    const rawKey = String(body.typeKey || body.name || 'custom_game')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64) || safeId('gt');
    const minSlots = Math.max(10, Math.min(600000, Number(body.minSlots || 10)));
    const maxSlots = Math.max(minSlots, Math.min(600000, Number(body.maxSlots || 1000)));
    const gameTypeDoc = {
      typeKey: rawKey,
      name: String(body.name || rawKey).trim().slice(0, 120),
      description: String(body.description || '').trim().slice(0, 500),
      minSlots,
      maxSlots,
      supportsMultiWinner: Boolean(body.supportsMultiWinner ?? true),
      supportsVehiclePrize: Boolean(body.supportsVehiclePrize ?? false),
      enabled: true,
      createdAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'game_types', rawKey), gameTypeDoc);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `game_types/${rawKey}`);
    }
    return { ok: true, gameType: gameTypeDoc } as unknown as T;
  }

  if (path === '/owner/cards' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_cards');
    const cardId = safeId('card');
    const totalSlots = Math.max(10, Math.min(600000, Number(body.totalSlots || 100)));
    const entryPriceNgn = Math.max(0, Number(body.entryPriceNgn ?? body.entryPrice ?? 500));
    const payoutMode = body.payoutMode === 'fixed_payout' ? 'fixed_payout' : 'commission_percent';
    const commissionBps =
      typeof body.commissionPercent === 'number'
        ? Math.round(body.commissionPercent * 100)
        : Number(body.commissionBps ?? 1000);
    const ownerBps =
      typeof body.ownerPercent === 'number'
        ? Math.round(body.ownerPercent * 100)
        : Number(body.ownerBps ?? 0);
    const adRevenueBps =
      typeof body.adRevenueBps === 'number'
        ? Math.max(0, Math.min(10000, Math.round(body.adRevenueBps)))
        : 0;
    const isMega =
      body.cardType === 'mega_jackpot' ||
      body.gameType === 'mega_jackpot_600k' ||
      totalSlots >= 600000;
    const prizeAmountsNgn = Array.isArray(body.prizeAmountsNgn)
      ? body.prizeAmountsNgn.map((v) => Math.max(0, Number(v || 0))).slice(0, 10)
      : undefined;

    const fin = computeFinancials({
      totalSlots,
      entryPriceNgn,
      payoutMode,
      commissionBps,
      ownerBps,
      fixedWinnerPayoutNgn: Number(body.winnerPayoutNgn ?? body.prizePoolNgn ?? 0),
      displayCurrency: ctx.currencyCode,
      prizeAmountsNgn,
    });

    const { prizeType, prizeTitle, prizeImageUrl, prizeImages, prizeSpec } =
      buildPrizeSpecAndImagesFromBody(body, fin.winnerPayoutNgn);

    const rawDrawRules = (body.drawRules as { mode?: string; autoDrawWhenFull?: boolean; rulesText?: string } | undefined) || {};
    const drawRules = {
      mode: rawDrawRules.mode === 'manual_owner' ? 'manual_owner' : 'auto_when_full',
      autoDrawWhenFull: rawDrawRules.autoDrawWhenFull !== false,
      rulesText: String(rawDrawRules.rulesText || body.description || '').slice(0, 1000),
    };

    const cardDoc: Record<string, unknown> = {
      cardId,
      cardNumber: Number(body.cardNumber || Date.now() % 10000),
      title: String(body.title || 'Nyvora Card').trim().slice(0, 120),
      emoji: String(body.emoji || '🎫').slice(0, 16),
      cardType: isMega ? 'mega_jackpot' : 'standard',
      gameType: String(body.gameType || (isMega ? 'mega_jackpot_600k' : 'standard_100')).slice(0, 64),
      showcaseStyle:
        body.showcaseStyle === 'mega_showcase' || isMega ? 'mega_showcase' : 'standard',
      description: String(body.description || prizeSpec.description || '').slice(0, 2000),
      entryPriceNgn,
      prizePoolNgn: fin.winnerPayoutNgn,
      totalSlots,
      purchasedCount: 0,
      winnersCount: Math.max(1, Math.min(10, Number(body.winnersCount || (isMega ? 3 : 1)))),
      prizeType,
      prizeTitle,
      prizeImageUrl,
      prizeAmountsNgn: fin.prizeAmountsNgn,
      prizeImages,
      prizeSpec,
      drawRules,
      reservationTimeoutSec: Math.max(60, Math.min(3600, Number(body.reservationTimeoutSec || 300))),
      autoRenew: body.autoRenew !== false,
      payoutMode: fin.payoutMode,
      commissionBps: fin.effectiveCommissionBps,
      ownerBps: fin.ownerBps || 0,
      adRevenueBps,
      totalCollectedNgn: fin.totalCollectedNgn,
      winnerPayoutNgn: fin.winnerPayoutNgn,
      platformShareNgn: fin.platformShareNgn,
      ownerShareNgn: fin.ownerShareNgn || 0,
      status: 'open',
      roundNumber: 1,
      visibility: ['public', 'private', 'compliance_limited'].includes(String(body.visibility || ''))
        ? String(body.visibility)
        : 'public',
      allowedCountries: Array.isArray(body.allowedCountries)
        ? body.allowedCountries.map((c) => String(c).toUpperCase()).slice(0, 60)
        : [],
      inviteCode: body.inviteCode ? String(body.inviteCode).trim().slice(0, 64) : null,
      createdBy: ctx.user.id,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'cards', cardId), cardDoc);
      await appendAuditLog(ctx.user.id, 'card_created', {
        cardId,
        title: cardDoc.title,
        totalSlots,
        entryPriceNgn,
        commissionBps: fin.effectiveCommissionBps,
        ownerBps: fin.ownerBps || 0,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `cards/${cardId}`);
    }
    const card = mapCardDocToNyvoraCard(cardDoc, [], ctx.user.id, ctx.currencyCode);
    return { ok: true, card } as unknown as T;
  }

  const ownerCardSplitsMatch = path.match(/^\/owner\/cards\/([^/]+)\/splits$/);
  if (ownerCardSplitsMatch && method === 'PATCH') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_pricing');
    const cardId = decodeURIComponent(ownerCardSplitsMatch[1]);
    try {
      const snap = await getDoc(doc(db, 'cards', cardId));
      if (!snap.exists()) throw new FirebaseApiError('Card not found', 404, 'not_found');
      const existing = snap.data();
      const totalSlots = Number(existing.totalSlots || 100);
      const entryPriceNgn = Number(existing.entryPriceNgn || 0);
      const payoutMode = (body.payoutMode || existing.payoutMode || 'commission_percent') as
        | 'fixed_payout'
        | 'commission_percent';
      const commissionBps =
        typeof body.platformShareBps === 'number'
          ? body.platformShareBps
          : typeof body.commissionBps === 'number'
            ? body.commissionBps
            : typeof body.platformPercent === 'number'
              ? Math.round(body.platformPercent * 100)
              : Number(existing.commissionBps ?? 1000);
      const ownerBps =
        typeof body.ownerBps === 'number'
          ? body.ownerBps
          : typeof body.ownerPercent === 'number'
            ? Math.round(body.ownerPercent * 100)
            : Number(existing.ownerBps ?? 0);
      const adRevenueBps =
        typeof body.adRevenueBps === 'number'
          ? Math.max(0, Math.min(10000, Math.round(body.adRevenueBps)))
          : Number(existing.adRevenueBps ?? 0);

      const fin = computeFinancials({
        totalSlots,
        entryPriceNgn,
        payoutMode,
        commissionBps,
        ownerBps,
        fixedWinnerPayoutNgn: Number(
          body.winnerPayoutNgn ?? body.prizePoolNgn ?? existing.winnerPayoutNgn ?? 0
        ),
      });

      await updateDoc(doc(db, 'cards', cardId), {
        payoutMode: fin.payoutMode,
        commissionBps: fin.effectiveCommissionBps,
        ownerBps: fin.ownerBps || 0,
        adRevenueBps,
        totalCollectedNgn: fin.totalCollectedNgn,
        winnerPayoutNgn: fin.winnerPayoutNgn,
        prizePoolNgn: fin.winnerPayoutNgn,
        platformShareNgn: fin.platformShareNgn,
        ownerShareNgn: fin.ownerShareNgn || 0,
        updatedAt: serverTimestamp(),
      });
      await appendAuditLog(ctx.user.id, 'card_splits_updated', {
        cardId,
        payoutMode: fin.payoutMode,
        commissionBps: fin.effectiveCommissionBps,
        ownerBps: fin.ownerBps || 0,
        adRevenueBps,
        winnerPayoutNgn: fin.winnerPayoutNgn,
        platformShareNgn: fin.platformShareNgn,
        ownerShareNgn: fin.ownerShareNgn || 0,
      });
      return { ok: true, financialBreakdown: fin } as unknown as T;
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `cards/${cardId}`);
    }
  }

  const ownerCardMatch = path.match(/^\/owner\/cards\/([^/]+)$/);
  if (ownerCardMatch && method === 'PATCH') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_cards');
    const cardId = decodeURIComponent(ownerCardMatch[1]);
    try {
      const snap = await getDoc(doc(db, 'cards', cardId));
      if (!snap.exists()) throw new FirebaseApiError('Card not found', 404, 'not_found');
      const existing = snap.data();
      const totalSlots = Math.max(10, Math.min(600000, Number(body.totalSlots ?? existing.totalSlots)));
      const entryPriceNgn = Math.max(0, Number(body.entryPriceNgn ?? existing.entryPriceNgn));
      const payoutMode = (body.payoutMode || existing.payoutMode || 'commission_percent') as
        | 'fixed_payout'
        | 'commission_percent';
      const commissionBps =
        typeof body.commissionPercent === 'number'
          ? Math.round(body.commissionPercent * 100)
          : Number(body.commissionBps ?? existing.commissionBps ?? 1000);
      const ownerBps =
        typeof body.ownerPercent === 'number'
          ? Math.round(body.ownerPercent * 100)
          : Number(body.ownerBps ?? existing.ownerBps ?? 0);
      const adRevenueBps =
        typeof body.adRevenueBps === 'number'
          ? Math.max(0, Math.min(10000, Math.round(body.adRevenueBps)))
          : Number(existing.adRevenueBps ?? 0);
      const prizeAmountsNgn = Array.isArray(body.prizeAmountsNgn)
        ? body.prizeAmountsNgn.map((v) => Math.max(0, Number(v || 0))).slice(0, 10)
        : Array.isArray(existing.prizeAmountsNgn)
          ? existing.prizeAmountsNgn.map((v: unknown) => Number(v || 0))
          : undefined;

      const fin = computeFinancials({
        totalSlots,
        entryPriceNgn,
        payoutMode,
        commissionBps,
        ownerBps,
        fixedWinnerPayoutNgn: Number(
          body.winnerPayoutNgn ?? body.prizePoolNgn ?? existing.winnerPayoutNgn ?? 0
        ),
        prizeAmountsNgn,
      });

      const { prizeType, prizeTitle, prizeImageUrl, prizeImages, prizeSpec } =
        buildPrizeSpecAndImagesFromBody(body, fin.winnerPayoutNgn, existing);

      const rawDrawRules = (body.drawRules as { mode?: string; autoDrawWhenFull?: boolean; rulesText?: string } | undefined) || existing.drawRules || {};
      const drawRules = {
        mode: rawDrawRules.mode === 'manual_owner' ? 'manual_owner' : 'auto_when_full',
        autoDrawWhenFull: rawDrawRules.autoDrawWhenFull !== false,
        rulesText: String(rawDrawRules.rulesText || body.description || existing.description || '').slice(0, 1000),
      };

      const isMega =
        body.cardType === 'mega_jackpot' ||
        body.gameType === 'mega_jackpot_600k' ||
        existing.cardType === 'mega_jackpot' ||
        totalSlots >= 600000;

      await updateDoc(doc(db, 'cards', cardId), {
        title: String(body.title ?? existing.title).slice(0, 120),
        emoji: String(body.emoji ?? existing.emoji ?? '🎫').slice(0, 16),
        cardType: isMega ? 'mega_jackpot' : 'standard',
        gameType: String(body.gameType ?? existing.gameType ?? (isMega ? 'mega_jackpot_600k' : 'standard_100')).slice(0, 64),
        showcaseStyle:
          body.showcaseStyle ?? existing.showcaseStyle ?? (isMega ? 'mega_showcase' : 'standard'),
        description: String(body.description ?? existing.description ?? prizeSpec.description ?? '').slice(0, 2000),
        entryPriceNgn,
        totalSlots,
        winnersCount: Math.max(1, Math.min(10, Number(body.winnersCount ?? existing.winnersCount ?? 1))),
        prizePoolNgn: fin.winnerPayoutNgn,
        prizeType,
        prizeTitle,
        prizeImageUrl,
        prizeAmountsNgn: fin.prizeAmountsNgn,
        prizeImages,
        prizeSpec,
        drawRules,
        reservationTimeoutSec: Math.max(
          60,
          Math.min(3600, Number(body.reservationTimeoutSec ?? existing.reservationTimeoutSec ?? 300))
        ),
        autoRenew: typeof body.autoRenew === 'boolean' ? body.autoRenew : existing.autoRenew !== false,
        visibility: ['public', 'private', 'compliance_limited'].includes(
          String(body.visibility ?? existing.visibility ?? 'public')
        )
          ? String(body.visibility ?? existing.visibility ?? 'public')
          : 'public',
        allowedCountries: Array.isArray(body.allowedCountries)
          ? body.allowedCountries.map((c) => String(c).toUpperCase()).slice(0, 60)
          : Array.isArray(existing.allowedCountries)
            ? existing.allowedCountries
            : [],
        inviteCode:
          body.inviteCode !== undefined
            ? body.inviteCode
              ? String(body.inviteCode).trim().slice(0, 64)
              : null
            : existing.inviteCode ?? null,
        payoutMode: fin.payoutMode,
        commissionBps: fin.effectiveCommissionBps,
        ownerBps: fin.ownerBps || 0,
        adRevenueBps,
        totalCollectedNgn: fin.totalCollectedNgn,
        winnerPayoutNgn: fin.winnerPayoutNgn,
        platformShareNgn: fin.platformShareNgn,
        ownerShareNgn: fin.ownerShareNgn || 0,
        status: String(body.status ?? existing.status),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `cards/${cardId}`);
    }
    return { ok: true } as unknown as T;
  }

  if (ownerCardMatch && method === 'DELETE') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_cards');
    const cardId = decodeURIComponent(ownerCardMatch[1]);
    try {
      await deleteDoc(doc(db, 'cards', cardId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `cards/${cardId}`);
    }
    return { ok: true } as unknown as T;
  }

  const ownerCardActionMatch = path.match(/^\/owner\/cards\/([^/]+)\/(duplicate|archive|draw)$/);
  if (ownerCardActionMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const cardId = decodeURIComponent(ownerCardActionMatch[1]);
    const action = ownerCardActionMatch[2];
    requireStaffPermission(ctx, action === 'draw' ? 'manage_draws' : 'manage_cards');
    try {
      const snap = await getDoc(doc(db, 'cards', cardId));
      if (!snap.exists()) throw new FirebaseApiError('Card not found', 404, 'not_found');
      const existing = snap.data();

      if (action === 'archive') {
        await updateDoc(doc(db, 'cards', cardId), { status: 'archived', updatedAt: serverTimestamp() });
        return { ok: true } as unknown as T;
      }

      if (action === 'duplicate') {
        const newId = safeId('card');
        await setDoc(doc(db, 'cards', newId), {
          ...existing,
          cardId: newId,
          title: `${existing.title} (Copy)`.slice(0, 120),
          purchasedCount: 0,
          status: 'open',
          roundNumber: 1,
          createdBy: ctx.user.id,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { ok: true } as unknown as T;
      }

      if (action === 'draw') {
        const slotsSnap = await getDocs(collection(db, 'cards', cardId, 'slots'));
        const takenSlots = slotsSnap.docs.filter((d) => d.data().status === 'taken');
        if (takenSlots.length === 0) {
          throw new FirebaseApiError('Cannot draw a card with 0 purchased numbers.', 400, 'no_players');
        }

        const isMega = existing.cardType === 'mega_jackpot' || existing.gameType === 'mega_jackpot_600k';
        const targetWinnersCount = Math.min(
          takenSlots.length,
          Math.max(1, Number(existing.winnersCount || (isMega ? 3 : 1)))
        );

        // Select distinct winning slots (prefer distinct users when possible)
        const shuffled = [...takenSlots].sort(() => Math.random() - 0.5);
        const chosenSlots: DocumentData[] = [];
        const usedUserIds = new Set<string>();
        const usedSlotNums = new Set<number>();

        for (const docItem of shuffled) {
          if (chosenSlots.length >= targetWinnersCount) break;
          const sd = docItem.data();
          const uid = String(sd.ownerUserId || '');
          const sNum = Number(sd.slotNumber);
          if (!usedUserIds.has(uid) && !usedSlotNums.has(sNum)) {
            chosenSlots.push(sd);
            usedUserIds.add(uid);
            usedSlotNums.add(sNum);
          }
        }
        for (const docItem of shuffled) {
          if (chosenSlots.length >= targetWinnersCount) break;
          const sd = docItem.data();
          const sNum = Number(sd.slotNumber);
          if (!usedSlotNums.has(sNum)) {
            chosenSlots.push(sd);
            usedSlotNums.add(sNum);
          }
        }

        const cfgSnap = await getDoc(doc(db, 'platform_config', 'global')).catch(() => null);
        const cfgDoc = cfgSnap?.exists() ? cfgSnap.data() : null;
        const firstPrizeNgn = Number(
          existing.megaFirstPrizeNgn ?? cfgDoc?.megaFirstPrizeNgn ?? CANONICAL_FD53_MEGA_DEFAULTS.megaFirstPrizeNgn
        );
        const secondPrizeNgn = Number(
          existing.megaSecondPrizeNgn ?? cfgDoc?.megaSecondPrizeNgn ?? CANONICAL_FD53_MEGA_DEFAULTS.megaSecondPrizeNgn
        );
        const lexusModel = String(cfgDoc?.lexusVariant || CANONICAL_FD53_MEGA_DEFAULTS.lexusVariant);
        const lexusValNgn = Number(
          cfgDoc?.lexusMarketValueNgn ?? CANONICAL_FD53_MEGA_DEFAULTS.lexusMarketValueNgn
        );

        const defaultPrizeVal = Number(existing.winnerPayoutNgn || existing.prizePoolNgn || 0);
        const prizeAmounts = Array.isArray(existing.prizeAmountsNgn)
          ? existing.prizeAmountsNgn.map((v: unknown) => Number(v || 0))
          : [];

        const winningNumbersList: number[] = [];
        for (let idx = 0; idx < chosenSlots.length; idx++) {
          const rank = idx + 1;
          const slotData = chosenSlots[idx];
          const winNum = Number(slotData.slotNumber);
          winningNumbersList.push(winNum);

          const winnerId = safeId('win');
          const choiceId = safeId('choice');
          const notifId = safeId('notif');

          let rankPrizeType = String(existing.prizeType || 'cash');
          let rankPrizeTitle = String(existing.prizeTitle || existing.title);
          let rankPrizeAmountNgn =
            prizeAmounts[idx] ?? Math.round(defaultPrizeVal / chosenSlots.length);
          let vehicleModel: string | null = null;

          if (isMega) {
            if (rank === 1) {
              rankPrizeType = 'cash';
              rankPrizeTitle = `1st Prize · ₦${firstPrizeNgn.toLocaleString()} Mega Jackpot`;
              rankPrizeAmountNgn = firstPrizeNgn;
            } else if (rank === 2) {
              rankPrizeType = 'cash';
              rankPrizeTitle = `2nd Prize · ₦${secondPrizeNgn.toLocaleString()} Mega Runner-Up`;
              rankPrizeAmountNgn = secondPrizeNgn;
            } else {
              rankPrizeType = 'car';
              rankPrizeTitle = `3rd Prize · ${lexusModel}`;
              rankPrizeAmountNgn = lexusValNgn;
              vehicleModel = lexusModel;
            }
          }

          await setDoc(doc(db, 'winners', winnerId), {
            winnerId,
            cardId,
            cardTitle: String(existing.title),
            roundNumber: Number(existing.roundNumber || 1),
            winningNumber: winNum,
            winningSymbol: String(slotData.symbol || getSymbolForNumber(winNum)),
            winnerUserId: String(slotData.ownerUserId),
            winnerUsername: String(slotData.ownerUsername || 'Winner'),
            prizeTitle: rankPrizeTitle.slice(0, 160),
            prizeType: rankPrizeType,
            prizeAmountNgn: rankPrizeAmountNgn,
            rank,
            ...(vehicleModel ? { vehicleModel } : {}),
            createdAt: serverTimestamp(),
          });

          await setDoc(doc(db, 'winner_payout_choices', choiceId), {
            choiceId,
            userId: String(slotData.ownerUserId),
            cardId,
            prizeTitle: rankPrizeTitle.slice(0, 160),
            prizeType: rankPrizeType,
            prizeValueNgn: rankPrizeAmountNgn,
            choice: null,
            status: 'pending_confirmation',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          await setDoc(doc(db, 'user_notifications', notifId), {
            notificationId: notifId,
            userId: String(slotData.ownerUserId),
            title: `🎉 Rank #${rank} Winner on ${existing.title}!`,
            body: `Winning number #${winNum} (${rankPrizeTitle})! Open Winners / Payouts to choose Money or Physical Item.`,
            type: 'winner_draw',
            isRead: false,
            createdAt: serverTimestamp(),
          });
        }

        await updateDoc(doc(db, 'cards', cardId), {
          status: 'settled',
          lastWinningNumbers: winningNumbersList,
          updatedAt: serverTimestamp(),
        });

        return {
          ok: true,
          winningNumber: winningNumbersList[0],
          winningNumbers: winningNumbersList,
          winnerUsername: chosenSlots[0]?.ownerUsername,
        } as unknown as T;
      }
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.WRITE, `cards/${cardId}/${action}`);
    }
  }

  // 18. Owner Announcements CRUD
  if (path === '/owner/announcements' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_announcements');
    const announcementId = safeId('ann');
    const status = String(body.status || 'published');
    try {
      await setDoc(doc(db, 'announcements', announcementId), {
        announcementId,
        title: String(body.title || '').trim().slice(0, 160),
        body: String(body.body || '').trim().slice(0, 2000),
        audience: String(body.audience || 'all'),
        priority: String(body.priority || 'normal'),
        status,
        pinned: Boolean(body.pinned),
        createdBy: ctx.user.id,
        publishedAt: status === 'published' ? serverTimestamp() : null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `announcements/${announcementId}`);
    }
    return { ok: true, announcementId } as unknown as T;
  }

  const ownerAnnActionMatch = path.match(/^\/owner\/announcements\/([^/]+)\/(publish|pin|archive)$/);
  if (ownerAnnActionMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_announcements');
    const annId = decodeURIComponent(ownerAnnActionMatch[1]);
    const action = ownerAnnActionMatch[2];
    try {
      const snap = await getDoc(doc(db, 'announcements', annId));
      if (!snap.exists()) throw new FirebaseApiError('Announcement not found', 404, 'not_found');
      const curr = snap.data();
      if (action === 'publish') {
        await updateDoc(doc(db, 'announcements', annId), {
          status: 'published',
          publishedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else if (action === 'pin') {
        await updateDoc(doc(db, 'announcements', annId), {
          pinned: !curr.pinned,
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(doc(db, 'announcements', annId), {
          status: 'archived',
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `announcements/${annId}`);
    }
    return { ok: true } as unknown as T;
  }

  const ownerAnnMatch = path.match(/^\/owner\/announcements\/([^/]+)$/);
  if (ownerAnnMatch && method === 'PATCH') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_announcements');
    const annId = decodeURIComponent(ownerAnnMatch[1]);
    try {
      await updateDoc(doc(db, 'announcements', annId), {
        ...(body.title ? { title: String(body.title).slice(0, 160) } : {}),
        ...(body.body ? { body: String(body.body).slice(0, 2000) } : {}),
        ...(body.audience ? { audience: String(body.audience) } : {}),
        ...(body.priority ? { priority: String(body.priority) } : {}),
        ...(body.status ? { status: String(body.status) } : {}),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `announcements/${annId}`);
    }
    return { ok: true } as unknown as T;
  }

  if (ownerAnnMatch && method === 'DELETE') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_announcements');
    const annId = decodeURIComponent(ownerAnnMatch[1]);
    try {
      await deleteDoc(doc(db, 'announcements', annId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `announcements/${annId}`);
    }
    return { ok: true } as unknown as T;
  }

  // 19. Owner Staff Management, Invitations, Conditions, KYC, Payouts, Payroll, Presence, Tasks & Warnings
  if (path === '/owner/staff-invitations' && method === 'GET') {
    const ctx = await resolveCurrentUserContext();
    if (ctx.user.role !== 'owner') {
      throw new FirebaseApiError('Owner access required to list staff invitations.', 403, 'owner_only');
    }
    const snap = await getDocs(collection(db, 'staff_invitations'));
    const invitations = snap.docs
      .map((d) => ({ id: d.id, ...d.data(), createdAt: toIso(d.data().createdAt), updatedAt: toIso(d.data().updatedAt), expiresAt: toIso(d.data().expiresAt) }))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return { ok: true, invitations } as unknown as T;
  }

  if (path === '/owner/staff-invitations' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    if (ctx.user.role !== 'owner') {
      throw new FirebaseApiError('Only the platform owner can invite staff members.', 403, 'owner_only');
    }
    const email = String(body.email || '').trim().toLowerCase();
    const name = String(body.name || body.fullName || email.split('@')[0] || 'Staff Member').trim().slice(0, 100);
    const role = String(body.role || 'worker') as StaffRole;
    if (!email || !email.includes('@')) {
      throw new FirebaseApiError('Valid email address is required.', 400, 'invalid_email');
    }
    if (role === 'owner' || !isStaffRole(role)) {
      throw new FirebaseApiError('Select a valid assignable staff role.', 400, 'invalid_role');
    }
    const template = getStaffRoleTemplate(role);
    const requestedPerms = Array.isArray(body.permissions)
      ? (body.permissions as StaffPermission[]).filter((p) => !OWNER_ONLY_PERMISSIONS.has(p))
      : template.defaultPermissions;
    const teamConditions = String(body.teamConditions || template.teamConditions).trim().slice(0, 4000);
    const jobDescription = String(body.jobDescription || template.jobDescription).trim().slice(0, 2000);
    const workDuties = Array.isArray(body.workDuties)
      ? body.workDuties.map((d) => String(d).trim()).filter(Boolean).slice(0, 24)
      : template.defaultDuties;
    const workSchedule = String(body.workSchedule || template.defaultSchedule).trim().slice(0, 300);
    const salaryNgn = Math.max(0, Math.min(100000000, Number(body.salaryNgn ?? template.suggestedSalaryNgn ?? 0)));
    const salaryCurrency = String(body.salaryCurrency || 'NGN').trim().toUpperCase().slice(0, 8);
    const paydayRule = String(body.paydayRule || '28th of every month').trim().slice(0, 64);
    const firstMonthRule = body.firstMonthRule === 'next_cycle' ? 'next_cycle' : 'prorate';
    const initialStatus: 'active' | 'pending' = body.initialStatus === 'pending' ? 'pending' : 'active';
    const requireTermsApproval = body.requireTermsApproval !== false;
    const credentialMode: 'setup_link' | 'temp_password' =
      body.credentialMode === 'temp_password' ? 'temp_password' : 'setup_link';
    const expiresDays = Math.max(1, Math.min(30, Number(body.expiresDays || 7)));

    const invitationId = safeId('inv');
    const staffId = safeId('staff');
    const rawToken = generateRandomSecret('tok', 24);
    const tokenHash = await sha256Hex(rawToken);
    let oneTimeTempPassword: string | null = null;
    let tempPasswordHash: string | null = null;
    let provisionedUserId: string | null = null;

    if (credentialMode === 'temp_password') {
      oneTimeTempPassword = generateRandomSecret('Nyv#', 10);
      tempPasswordHash = await sha256Hex(oneTimeTempPassword);
      const secondaryApp = initializeApp(firebaseConfig, safeId('staff_prov'));
      try {
        const secondaryAuth = getAuth(secondaryApp);
        const cred = await createUserWithEmailAndPassword(secondaryAuth, email, oneTimeTempPassword);
        await updateProfile(cred.user, { displayName: name }).catch(() => {});
        provisionedUserId = cred.user.uid;
        await signOut(secondaryAuth).catch(() => {});
      } catch (err) {
        await deleteApp(secondaryApp).catch(() => {});
        throw mapFirebaseAuthError(err);
      }
      await deleteApp(secondaryApp).catch(() => {});

      try {
        await setDoc(doc(db, 'users', provisionedUserId), {
          userId: provisionedUserId,
          username: name.slice(0, 80),
          avatarEmoji: template.badgeEmoji || '🛡️',
          role,
          permissions: requestedPerms,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'users', provisionedUserId, 'private', 'info'), {
          userId: provisionedUserId,
          email,
          phone: null,
          countryCode: 'NG',
          currencyCode: salaryCurrency,
          pushEnabled: true,
          ageVerified: true,
          activeProfileId: 'primary',
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'users', provisionedUserId, 'profiles', 'primary'), {
          profileId: 'primary',
          userId: provisionedUserId,
          displayName: name.slice(0, 80),
          avatarEmoji: template.badgeEmoji || '🛡️',
          isPrimary: true,
          isActive: true,
          countryCode: 'NG',
          currencyCode: salaryCurrency,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'wallets', provisionedUserId), {
          userId: provisionedUserId,
          balanceNgn: 0,
          currency: 'NGN',
          updatedAt: serverTimestamp(),
        });
        if (initialStatus === 'active') {
          await setDoc(doc(db, 'admins', provisionedUserId), {
            userId: provisionedUserId,
            role,
            email,
            createdAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${provisionedUserId}`);
      }
    }

    const expiresDate = new Date(Date.now() + expiresDays * 86400 * 1000);

    try {
      await setDoc(doc(db, 'staff_members', staffId), {
        staffId,
        userId: provisionedUserId,
        email,
        username: name.slice(0, 80),
        fullName: name,
        role,
        permissions: requestedPerms,
        status: initialStatus,
        jobDescription,
        teamConditions,
        workDuties,
        workSchedule,
        salaryNgn,
        salaryCurrency,
        paydayRule,
        firstMonthRule,
        requireTermsApproval,
        conditionsAccepted: !requireTermsApproval,
        conditionsAcceptedAt: !requireTermsApproval ? serverTimestamp() : null,
        mustChangePassword: credentialMode === 'temp_password',
        verificationStatus: 'verification_pending',
        payoutStatus: 'not_submitted',
        invitedBy: ctx.user.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'staff_invitations', invitationId), {
        invitationId,
        email,
        name,
        role,
        permissions: requestedPerms,
        teamConditions,
        jobDescription,
        workDuties,
        workSchedule,
        salaryNgn,
        salaryCurrency,
        paydayRule,
        firstMonthRule,
        initialStatus,
        requireTermsApproval,
        credentialMode,
        hasTempPassword: credentialMode === 'temp_password',
        tokenHash,
        ...(tempPasswordHash ? { tempPasswordHash } : {}),
        linkedStaffId: staffId,
        linkedUserId: provisionedUserId,
        status: 'pending',
        expiresAt: Timestamp.fromDate(expiresDate),
        invitedBy: ctx.user.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await appendAuditLog(ctx.user.id, 'staff_invitation_created', {
        invitationId,
        staffId,
        email,
        role,
        credentialMode,
        initialStatus,
        salaryNgn,
        salaryCurrency,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `staff_invitations/${invitationId}`);
    }

    const origin =
      typeof window !== 'undefined' && window.location.origin && !window.location.origin.includes('localhost')
        ? window.location.origin
        : 'https://nyvora.com.ng';
    const oneTimeSetupLink = `${origin}/?staffInvite=${encodeURIComponent(invitationId)}&token=${encodeURIComponent(rawToken)}`;

    try {
      await fetch('/api/v1/emails/send-staff-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipientEmail: email,
          recipientName: name,
          roleLabel: template.label,
          badgeEmoji: template.badgeEmoji,
          jobDescription,
          teamConditions,
          workSchedule,
          salaryNgn,
          salaryCurrency,
          paydayRule,
          firstMonthRule,
          oneTimeSetupLink,
          expiresAtFormatted: expiresDate.toLocaleString(),
        }),
      }).catch(() => {});
    } catch {
      // non-fatal email trigger
    }

    return {
      ok: true,
      invitationId,
      staffId,
      userId: provisionedUserId,
      oneTimeSetupLink,
      oneTimeTempPassword,
    } as unknown as T;
  }

  const staffInvResendMatch = path.match(/^\/owner\/staff-invitations\/([^/]+)\/resend$/);
  if (staffInvResendMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    if (ctx.user.role !== 'owner') throw new FirebaseApiError('Owner access required', 403, 'owner_only');
    const invitationId = decodeURIComponent(staffInvResendMatch[1]);
    let rawToken = '';
    try {
      const snap = await getDoc(doc(db, 'staff_invitations', invitationId));
      if (!snap.exists()) throw new FirebaseApiError('Invitation not found', 404, 'not_found');
      const invData = snap.data();
      rawToken = generateRandomSecret('tok', 24);
      const tokenHash = await sha256Hex(rawToken);
      const nextExpires = new Date(Date.now() + 7 * 86400 * 1000);
      await updateDoc(doc(db, 'staff_invitations', invitationId), {
        tokenHash,
        status: 'pending',
        expiresAt: Timestamp.fromDate(nextExpires),
        updatedAt: serverTimestamp(),
      });
      await appendAuditLog(ctx.user.id, 'staff_invitation_resent', { invitationId });

      const origin =
        typeof window !== 'undefined' && window.location.origin && !window.location.origin.includes('localhost')
          ? window.location.origin
          : 'https://nyvora.com.ng';
      const oneTimeSetupLink = `${origin}/?staffInvite=${encodeURIComponent(invitationId)}&token=${encodeURIComponent(rawToken)}`;

      try {
        const staffSnap = invData.linkedStaffId ? await getDoc(doc(db, 'staff_members', String(invData.linkedStaffId))) : null;
        const staffData = staffSnap?.exists() ? staffSnap.data() : {};
        const template = getStaffRoleTemplate(invData.role || staffData.role || 'worker');

        await fetch('/api/v1/emails/send-staff-invite', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipientEmail: invData.email || staffData.email || 'staff@nyvora.app',
            recipientName: invData.name || staffData.fullName || 'Staff Member',
            roleLabel: template.label,
            badgeEmoji: template.badgeEmoji,
            jobDescription: staffData.jobDescription || template.jobDescription,
            teamConditions: staffData.teamConditions || template.teamConditions,
            workSchedule: staffData.workSchedule || template.defaultSchedule,
            salaryNgn: Number(staffData.salaryNgn || template.suggestedSalaryNgn || 0),
            salaryCurrency: staffData.salaryCurrency || 'NGN',
            paydayRule: staffData.paydayRule || '28th of every month',
            firstMonthRule: staffData.firstMonthRule || 'prorate',
            oneTimeSetupLink,
            expiresAtFormatted: nextExpires.toLocaleString(),
          }),
        }).catch(() => {});
      } catch {
        // non-fatal
      }

      return {
        ok: true,
        oneTimeSetupLink,
      } as unknown as T;
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `staff_invitations/${invitationId}`);
    }
  }

  const staffInvReviewMatch = path.match(/^\/owner\/staff-invitations\/([^/]+)\/review$/);
  if (staffInvReviewMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    if (ctx.user.role !== 'owner') throw new FirebaseApiError('Owner access required', 403, 'owner_only');
    const invitationId = decodeURIComponent(staffInvReviewMatch[1]);
    const action = String(body.action || 'approve') as 'approve' | 'reject' | 'revoke';
    try {
      const invRef = doc(db, 'staff_invitations', invitationId);
      const snap = await getDoc(invRef);
      if (!snap.exists()) throw new FirebaseApiError('Invitation not found', 404, 'not_found');
      const inv = snap.data();
      const targetUserId = inv.linkedUserId ? String(inv.linkedUserId) : null;
      const targetStaffId = inv.linkedStaffId ? String(inv.linkedStaffId) : null;

      if (action === 'approve') {
        await updateDoc(invRef, { status: 'approved', updatedAt: serverTimestamp() });
        if (targetStaffId) {
          await updateDoc(doc(db, 'staff_members', targetStaffId), {
            status: 'active',
            ...(targetUserId ? { userId: targetUserId } : {}),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        if (targetUserId) {
          const perms = Array.isArray(inv.permissions)
            ? (inv.permissions as StaffPermission[]).filter((p) => !OWNER_ONLY_PERMISSIONS.has(p))
            : ROLE_DEFAULT_PERMS[(inv.role || 'worker') as StaffRole];
          await setDoc(doc(db, 'admins', targetUserId), {
            userId: targetUserId,
            role: inv.role || 'worker',
            email: String(inv.email || ''),
            createdAt: serverTimestamp(),
          });
          await updateDoc(doc(db, 'users', targetUserId), {
            role: inv.role || 'worker',
            permissions: perms,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
          const notifId = safeId('notif');
          await setDoc(doc(db, 'user_notifications', notifId), {
            notificationId: notifId,
            userId: targetUserId,
            title: 'Staff Access Approved',
            body: `Your ${getStaffRoleTemplate((inv.role || 'worker') as StaffRole).label} portal access is now active.`,
            type: 'staff_onboarding',
            isRead: false,
            createdAt: serverTimestamp(),
          }).catch(() => {});
        }
      } else {
        const nextInvStatus = action === 'revoke' ? 'revoked' : 'rejected';
        await updateDoc(invRef, { status: nextInvStatus, updatedAt: serverTimestamp() });
        if (targetStaffId) {
          await updateDoc(doc(db, 'staff_members', targetStaffId), {
            status: 'disabled',
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        if (targetUserId) {
          await deleteDoc(doc(db, 'admins', targetUserId)).catch(() => {});
          await updateDoc(doc(db, 'users', targetUserId), {
            role: 'player',
            permissions: [],
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }
      await appendAuditLog(ctx.user.id, `staff_invitation_${action}`, {
        invitationId,
        email: inv.email,
        role: inv.role,
      });
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `staff_invitations/${invitationId}`);
    }
    return { ok: true } as unknown as T;
  }

  const staffInvSingleMatch = path.match(/^\/staff\/invitations\/([^/]+)$/);
  if (staffInvSingleMatch && method === 'GET') {
    const ctx = await resolveCurrentUserContext();
    const invitationId = decodeURIComponent(staffInvSingleMatch[1]);
    try {
      const snap = await getDoc(doc(db, 'staff_invitations', invitationId));
      if (!snap.exists()) throw new FirebaseApiError('Invitation not found.', 404, 'not_found');
      const d = snap.data();
      if (
        ctx.user.role !== 'owner' &&
        String(d.email || '').toLowerCase() !== ctx.user.email.toLowerCase()
      ) {
        throw new FirebaseApiError('This invitation belongs to another email address.', 403, 'forbidden');
      }
      return {
        ok: true,
        invitation: {
          id: d.invitationId || snap.id,
          invitationId: d.invitationId || snap.id,
          email: d.email,
          name: d.name,
          role: d.role,
          permissions: d.permissions || [],
          teamConditions: d.teamConditions || '',
          jobDescription: d.jobDescription || '',
          workDuties: d.workDuties || [],
          workSchedule: d.workSchedule || '',
          salaryNgn: Number(d.salaryNgn || 0),
          salaryCurrency: d.salaryCurrency || 'NGN',
          paydayRule: d.paydayRule || '28th of every month',
          firstMonthRule: d.firstMonthRule || 'prorate',
          status: d.status,
          expiresAt: toIso(d.expiresAt),
          createdAt: toIso(d.createdAt),
        },
      } as unknown as T;
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.GET, `staff_invitations/${invitationId}`);
    }
  }

  const staffInvAcceptMatch = path.match(/^\/staff\/invitations\/([^/]+)\/accept$/);
  if (staffInvAcceptMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const invitationId = decodeURIComponent(staffInvAcceptMatch[1]);
    const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
    const acceptedChecks = Array.isArray(body.acceptedChecks)
      ? body.acceptedChecks.map((x) => String(x))
      : [];
    const requiredKeys = TEAM_CONDITION_CHECKLIST.map((c) => c.key);
    const hasAllChecks = requiredKeys.every((k) => acceptedChecks.includes(k));
    if (!hasAllChecks) {
      throw new FirebaseApiError('You must confirm all 7 team condition checkpoints to continue.', 400, 'conditions_incomplete');
    }

    try {
      const invRef = doc(db, 'staff_invitations', invitationId);
      const snap = await getDoc(invRef);
      if (!snap.exists()) throw new FirebaseApiError('Invitation not found.', 404, 'not_found');
      const inv = snap.data();

      if (String(inv.email || '').toLowerCase() !== ctx.user.email.toLowerCase()) {
        throw new FirebaseApiError('Signed-in email does not match the invited worker email.', 403, 'email_mismatch');
      }
      if (inv.status !== 'pending' && inv.status !== 'accepted' && inv.status !== 'approved') {
        throw new FirebaseApiError(`Invitation is no longer active (status: ${inv.status}).`, 400, 'invite_inactive');
      }
      if (Date.now() > Date.parse(toIso(inv.expiresAt))) {
        throw new FirebaseApiError('This invitation has expired. Ask the owner to resend it.', 400, 'invite_expired');
      }
      if (inv.tokenHash && rawToken) {
        const computed = await sha256Hex(rawToken);
        if (computed !== inv.tokenHash) {
          throw new FirebaseApiError('Invalid or tampered setup token.', 403, 'invalid_token');
        }
      }

      const ua = typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 280) : 'web-client';
      const deviceHint = String(body.deviceHint || (typeof navigator !== 'undefined' ? navigator.platform : 'Browser')).slice(0, 180);

      if (inv.status === 'pending') {
        await updateDoc(invRef, {
          status: 'accepted',
          acceptedAt: serverTimestamp(),
          acceptedChecks: requiredKeys,
          acceptedUserAgent: ua,
          acceptedDeviceHint: deviceHint,
          linkedUserId: ctx.user.id,
          updatedAt: serverTimestamp(),
        });
      }

      if (inv.linkedStaffId) {
        await updateDoc(doc(db, 'staff_members', String(inv.linkedStaffId)), {
          conditionsAccepted: true,
          conditionsAcceptedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }

      if (!inv.linkedUserId) {
        const reqId = safeId('sreq');
        await setDoc(doc(db, 'staff_login_requests', reqId), {
          requestId: reqId,
          userId: ctx.user.id,
          email: ctx.user.email,
          username: String(inv.name || ctx.user.username).slice(0, 80),
          role: String(inv.role || 'worker'),
          permissions: Array.isArray(inv.permissions) ? inv.permissions : [],
          deviceInfo: deviceHint,
          status: 'pending',
          requestedAt: serverTimestamp(),
        });
      }

      await appendStaffActivity({
        staffId: inv.linkedStaffId ? String(inv.linkedStaffId) : undefined,
        userId: ctx.user.id,
        email: ctx.user.email,
        actionType: 'conditions_accepted',
        summary: `Accepted role conditions (${requiredKeys.length}/7 items confirmed)`,
        metadata: { invitationId, deviceHint },
      });
      await appendAuditLog(ctx.user.id, 'staff_conditions_accepted', {
        invitationId,
        email: ctx.user.email,
        deviceHint,
      });

      return { ok: true, requiresOwnerApproval: !inv.linkedUserId || inv.initialStatus === 'pending' } as unknown as T;
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `staff_invitations/${invitationId}`);
    }
  }

  if (path === '/staff/conditions/accept' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const acceptedChecks = Array.isArray(body.acceptedChecks)
      ? body.acceptedChecks.map((x) => String(x))
      : [];
    const requiredKeys = TEAM_CONDITION_CHECKLIST.map((c) => c.key);
    if (!requiredKeys.every((k) => acceptedChecks.includes(k))) {
      throw new FirebaseApiError('Please check all 7 team condition boxes before proceeding.', 400, 'conditions_incomplete');
    }
    const staffSnap = await getDocs(query(collection(db, 'staff_members'), where('userId', '==', ctx.user.id)));
    if (staffSnap.empty) {
      throw new FirebaseApiError('Staff profile not found for your account.', 404, 'not_found');
    }
    const staffDoc = staffSnap.docs[0];
    await updateDoc(doc(db, 'staff_members', staffDoc.id), {
      conditionsAccepted: true,
      conditionsAcceptedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await appendStaffActivity({
      staffId: staffDoc.id,
      userId: ctx.user.id,
      email: ctx.user.email,
      actionType: 'conditions_accepted',
      summary: 'Accepted team conditions in Worker Portal',
    });
    await appendAuditLog(ctx.user.id, 'staff_conditions_accepted', {
      staffId: staffDoc.id,
      email: ctx.user.email,
    });
    return { ok: true } as unknown as T;
  }

  if (path === '/staff/change-password' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const newPassword = String(body.newPassword || '');
    if (newPassword.length < 8) {
      throw new FirebaseApiError('New password must be at least 8 characters long.', 400, 'weak_password');
    }
    try {
      await updatePassword(ctx.fbUser, newPassword);
    } catch (err) {
      throw mapFirebaseAuthError(err);
    }
    const staffSnap = await getDocs(query(collection(db, 'staff_members'), where('userId', '==', ctx.user.id)));
    if (!staffSnap.empty) {
      await updateDoc(doc(db, 'staff_members', staffSnap.docs[0].id), {
        mustChangePassword: false,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      await appendStaffActivity({
        staffId: staffSnap.docs[0].id,
        userId: ctx.user.id,
        email: ctx.user.email,
        actionType: 'password_changed',
        summary: 'Completed mandatory first-login password change',
      });
    }
    await appendAuditLog(ctx.user.id, 'staff_password_changed', { email: ctx.user.email });
    return { ok: true } as unknown as T;
  }

  const loginReqReviewMatch = path.match(/^\/owner\/staff-login-requests\/([^/]+)\/review$/);
  if (loginReqReviewMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    if (ctx.user.role !== 'owner') throw new FirebaseApiError('Owner access required', 403, 'owner_only');
    const requestId = decodeURIComponent(loginReqReviewMatch[1]);
    const action = body.action === 'reject' ? 'reject' : 'approve';
    try {
      const rRef = doc(db, 'staff_login_requests', requestId);
      const snap = await getDoc(rRef);
      if (!snap.exists()) throw new FirebaseApiError('Request not found', 404, 'not_found');
      const r = snap.data();
      await updateDoc(rRef, {
        status: action === 'approve' ? 'approved' : 'rejected',
        reviewedAt: serverTimestamp(),
        reviewedBy: ctx.user.id,
      });

      const invByEmailSnap = await getDocs(
        query(collection(db, 'staff_invitations'), where('email', '==', String(r.email || '').toLowerCase()))
      );
      const matchedInv = invByEmailSnap.docs[0];
      const staffId = matchedInv?.data()?.linkedStaffId || safeId('staff');
      const role = (matchedInv?.data()?.role || r.role || 'worker') as StaffRole;
      const perms = Array.isArray(matchedInv?.data()?.permissions)
        ? (matchedInv.data().permissions as StaffPermission[]).filter((p) => !OWNER_ONLY_PERMISSIONS.has(p))
        : ROLE_DEFAULT_PERMS[role] || ROLE_DEFAULT_PERMS.worker;

      if (action === 'approve') {
        await setDoc(doc(db, 'admins', String(r.userId)), {
          userId: String(r.userId),
          role,
          email: String(r.email || ''),
          createdAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'users', String(r.userId)), {
          role,
          permissions: perms,
          updatedAt: serverTimestamp(),
        }).catch(() => {});

        const staffRef = doc(db, 'staff_members', String(staffId));
        const existingStaff = await getDoc(staffRef);
        if (existingStaff.exists()) {
          await updateDoc(staffRef, {
            userId: String(r.userId),
            status: 'active',
            conditionsAccepted: true,
            updatedAt: serverTimestamp(),
          });
        } else {
          const tpl = getStaffRoleTemplate(role);
          await setDoc(staffRef, {
            staffId: String(staffId),
            userId: String(r.userId),
            email: String(r.email || ''),
            username: String(r.username || r.email || 'Staff').slice(0, 80),
            fullName: String(r.username || 'Staff'),
            role,
            permissions: perms,
            status: 'active',
            jobDescription: tpl.jobDescription,
            teamConditions: tpl.teamConditions,
            workDuties: tpl.defaultDuties,
            workSchedule: tpl.defaultSchedule,
            salaryNgn: tpl.suggestedSalaryNgn,
            salaryCurrency: 'NGN',
            paydayRule: '28th of every month',
            firstMonthRule: 'prorate',
            requireTermsApproval: true,
            conditionsAccepted: true,
            conditionsAcceptedAt: serverTimestamp(),
            mustChangePassword: false,
            verificationStatus: 'verification_pending',
            payoutStatus: 'not_submitted',
            invitedBy: ctx.user.id,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        if (matchedInv) {
          await updateDoc(doc(db, 'staff_invitations', matchedInv.id), {
            status: 'approved',
            linkedUserId: String(r.userId),
            updatedAt: serverTimestamp(),
          });
        }
      }
      await appendAuditLog(ctx.user.id, `staff_login_request_${action}`, {
        requestId,
        targetUserId: r.userId,
        email: r.email,
      });
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `staff_login_requests/${requestId}`);
    }
    return { ok: true } as unknown as T;
  }

  if (path === '/staff/portal' && method === 'GET') {
    const ctx = await resolveCurrentUserContext();
    if (!ctx.isAdmin) throw new FirebaseApiError('Staff portal access required.', 403, 'forbidden');
    try {
      const [
        staffByUid,
        verifSnap,
        payoutSnap,
        payrollSnap,
        tasksSnap,
        presSnap,
        actSnap,
        warnSnap,
        invSnap,
        dmSnap,
      ] = await Promise.all([
        getDocs(query(collection(db, 'staff_members'), where('userId', '==', ctx.user.id))),
        getDoc(doc(db, 'staff_verifications', ctx.user.id)).catch(() => null),
        getDoc(doc(db, 'staff_payout_accounts', ctx.user.id)).catch(() => null),
        getDocs(query(collection(db, 'staff_payroll'), where('userId', '==', ctx.user.id))).catch(() => ({ docs: [] })),
        getDocs(query(collection(db, 'staff_tasks'), where('assignedToUserId', '==', ctx.user.id))).catch(() => ({ docs: [] })),
        getDoc(doc(db, 'staff_presence', ctx.user.id)).catch(() => null),
        getDocs(query(collection(db, 'staff_activity'), where('userId', '==', ctx.user.id))).catch(() => ({ docs: [] })),
        getDocs(query(collection(db, 'staff_warnings'), where('userId', '==', ctx.user.id))).catch(() => ({ docs: [] })),
        getDocs(query(collection(db, 'staff_invitations'), where('email', '==', ctx.user.email.toLowerCase()))).catch(() => ({ docs: [] })),
        getDocs(query(collection(db, 'direct_messages'), where('recipientUserId', '==', ctx.user.id))).catch(() => ({ docs: [] })),
      ]);

      const sDoc = staffByUid.empty ? null : staffByUid.docs[0].data();
      const tpl = getStaffRoleTemplate((sDoc?.role || ctx.user.role || 'worker') as StaffRole);

      const staffMember: StaffMemberItem | null = sDoc
        ? {
            id: String(sDoc.staffId || staffByUid.docs[0].id),
            staffId: String(sDoc.staffId || staffByUid.docs[0].id),
            userId: String(sDoc.userId || ctx.user.id),
            email: String(sDoc.email || ctx.user.email),
            username: String(sDoc.username || ctx.user.username),
            fullName: String(sDoc.fullName || sDoc.username || ctx.user.username),
            role: (sDoc.role || ctx.user.role) as StaffRole,
            permissions: Array.isArray(sDoc.permissions) ? (sDoc.permissions as StaffPermission[]) : ctx.user.permissions || [],
            status: (sDoc.status || 'active') as StaffMemberItem['status'],
            jobDescription: String(sDoc.jobDescription || tpl.jobDescription),
            teamConditions: String(sDoc.teamConditions || tpl.teamConditions),
            workDuties: Array.isArray(sDoc.workDuties) ? (sDoc.workDuties as string[]) : tpl.defaultDuties,
            workSchedule: String(sDoc.workSchedule || tpl.defaultSchedule),
            salaryNgn: Number(sDoc.salaryNgn || 0),
            salaryCurrency: String(sDoc.salaryCurrency || 'NGN'),
            paydayRule: String(sDoc.paydayRule || '28th of every month'),
            firstMonthRule: (sDoc.firstMonthRule === 'next_cycle' ? 'next_cycle' : 'prorate'),
            requireTermsApproval: sDoc.requireTermsApproval !== false,
            conditionsAccepted: Boolean(sDoc.conditionsAccepted),
            conditionsAcceptedAt: sDoc.conditionsAcceptedAt ? toIso(sDoc.conditionsAcceptedAt) : null,
            mustChangePassword: Boolean(sDoc.mustChangePassword),
            verificationStatus: (verifSnap?.exists() ? verifSnap.data().status : sDoc.verificationStatus || 'verification_pending') as StaffMemberItem['verificationStatus'],
            payoutStatus: (payoutSnap?.exists() ? payoutSnap.data().status : sDoc.payoutStatus || 'not_submitted') as StaffMemberItem['payoutStatus'],
            invitedBy: String(sDoc.invitedBy || ''),
            createdAt: toIso(sDoc.createdAt),
            updatedAt: toIso(sDoc.updatedAt),
          }
        : null;

      const invRaw = invSnap.docs[0]?.data();
      const invitation: StaffInvitationItem | null = invRaw
        ? {
            id: String(invRaw.invitationId || invSnap.docs[0].id),
            invitationId: String(invRaw.invitationId || invSnap.docs[0].id),
            email: String(invRaw.email),
            name: String(invRaw.name),
            role: invRaw.role as StaffRole,
            permissions: Array.isArray(invRaw.permissions) ? (invRaw.permissions as StaffPermission[]) : [],
            teamConditions: String(invRaw.teamConditions || tpl.teamConditions),
            jobDescription: String(invRaw.jobDescription || tpl.jobDescription),
            workDuties: Array.isArray(invRaw.workDuties) ? (invRaw.workDuties as string[]) : tpl.defaultDuties,
            workSchedule: String(invRaw.workSchedule || tpl.defaultSchedule),
            salaryNgn: Number(invRaw.salaryNgn || 0),
            salaryCurrency: String(invRaw.salaryCurrency || 'NGN'),
            paydayRule: String(invRaw.paydayRule || '28th of every month'),
            firstMonthRule: invRaw.firstMonthRule === 'next_cycle' ? 'next_cycle' : 'prorate',
            initialStatus: invRaw.initialStatus === 'pending' ? 'pending' : 'active',
            requireTermsApproval: invRaw.requireTermsApproval !== false,
            credentialMode: invRaw.credentialMode === 'temp_password' ? 'temp_password' : 'setup_link',
            hasTempPassword: Boolean(invRaw.hasTempPassword),
            status: invRaw.status,
            acceptedAt: invRaw.acceptedAt ? toIso(invRaw.acceptedAt) : null,
            acceptedChecks: Array.isArray(invRaw.acceptedChecks) ? (invRaw.acceptedChecks as string[]) : [],
            expiresAt: toIso(invRaw.expiresAt),
            invitedBy: String(invRaw.invitedBy || ''),
            createdAt: toIso(invRaw.createdAt),
            updatedAt: toIso(invRaw.updatedAt),
          }
        : null;

      const verification: StaffIdentityVerificationItem | null = verifSnap?.exists()
        ? (() => {
            const v = verifSnap.data();
            return {
              id: String(v.verificationId || ctx.user.id),
              verificationId: String(v.verificationId || ctx.user.id),
              userId: ctx.user.id,
              staffId: v.staffId ? String(v.staffId) : staffMember?.staffId,
              email: String(v.email || ctx.user.email),
              legalName: String(v.legalName || ''),
              country: String(v.country || ''),
              dateOfBirth: String(v.dateOfBirth || ''),
              profilePhotoUrl: v.profilePhotoUrl ? String(v.profilePhotoUrl) : null,
              govIdPhotoUrl: v.govIdPhotoUrl ? String(v.govIdPhotoUrl) : null,
              selfiePhotoUrl: v.selfiePhotoUrl ? String(v.selfiePhotoUrl) : null,
              status: v.status as StaffIdentityVerificationItem['status'],
              reviewerNote: v.reviewerNote ? String(v.reviewerNote) : null,
              reviewedBy: v.reviewedBy ? String(v.reviewedBy) : null,
              reviewedAt: v.reviewedAt ? toIso(v.reviewedAt) : null,
              createdAt: toIso(v.createdAt),
              updatedAt: toIso(v.updatedAt),
            };
          })()
        : null;

      const payoutAccount: StaffPayoutAccountItem | null = payoutSnap?.exists()
        ? (() => {
            const p = payoutSnap.data();
            return {
              id: String(p.payoutAccountId || ctx.user.id),
              payoutAccountId: String(p.payoutAccountId || ctx.user.id),
              userId: ctx.user.id,
              staffId: p.staffId ? String(p.staffId) : staffMember?.staffId,
              email: String(p.email || ctx.user.email),
              bankName: String(p.bankName || ''),
              accountName: String(p.accountName || ''),
              accountNumber: String(p.accountNumber || ''),
              country: String(p.country || 'NG'),
              currency: String(p.currency || 'NGN'),
              paymentMethodType: (p.paymentMethodType || 'bank_transfer') as StaffPayoutAccountItem['paymentMethodType'],
              status: p.status as StaffPayoutAccountItem['status'],
              reviewerNote: p.reviewerNote ? String(p.reviewerNote) : null,
              reviewedBy: p.reviewedBy ? String(p.reviewedBy) : null,
              reviewedAt: p.reviewedAt ? toIso(p.reviewedAt) : null,
              createdAt: toIso(p.createdAt),
              updatedAt: toIso(p.updatedAt),
            };
          })()
        : null;

      const overview: StaffPortalOverview = {
        staffMember,
        invitation,
        verification,
        payoutAccount,
        payrollRecords: payrollSnap.docs
          .map((d) => {
            const p = d.data();
            return {
              id: String(p.payrollId || d.id),
              payrollId: String(p.payrollId || d.id),
              staffId: String(p.staffId || ''),
              userId: String(p.userId || ctx.user.id),
              email: String(p.email || ctx.user.email),
              staffName: String(p.staffName || ctx.user.username),
              cycleMonth: String(p.cycleMonth || ''),
              baseSalaryNgn: Number(p.baseSalaryNgn || 0),
              proratedAmountNgn: Number(p.proratedAmountNgn || 0),
              currency: String(p.currency || 'NGN'),
              firstMonthRule: (p.firstMonthRule === 'next_cycle' ? 'next_cycle' : 'prorate') as 'prorate' | 'next_cycle',
              paydayRule: String(p.paydayRule || '28th of every month'),
              status: (p.status || 'pending_approval') as StaffPayrollRecordItem['status'],
              eligibleForPayout: Boolean(p.eligibleForPayout),
              eligibilityReason: p.eligibilityReason ? String(p.eligibilityReason) : null,
              approvedAt: p.approvedAt ? toIso(p.approvedAt) : null,
              paidAt: p.paidAt ? toIso(p.paidAt) : null,
              paymentRef: p.paymentRef ? String(p.paymentRef) : null,
              notes: p.notes ? String(p.notes) : null,
              createdAt: toIso(p.createdAt),
              updatedAt: toIso(p.updatedAt),
            };
          })
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
        tasks: tasksSnap.docs
          .map((d) => {
            const t = d.data();
            return {
              id: String(t.taskId || d.id),
              taskId: String(t.taskId || d.id),
              assignedToUserId: t.assignedToUserId ? String(t.assignedToUserId) : undefined,
              assignedToEmail: String(t.assignedToEmail || ''),
              assignedToName: t.assignedToName ? String(t.assignedToName) : undefined,
              title: String(t.title || ''),
              description: String(t.description || ''),
              priority: (t.priority || 'normal') as StaffTaskItem['priority'],
              status: (t.status || 'pending') as StaffTaskItem['status'],
              deadline: t.deadline ? String(t.deadline) : null,
              completedNotes: t.completedNotes ? String(t.completedNotes) : null,
              completedAt: t.completedAt ? toIso(t.completedAt) : null,
              createdBy: String(t.createdBy || ''),
              createdAt: toIso(t.createdAt),
              updatedAt: toIso(t.updatedAt),
            };
          })
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
        presence: presSnap?.exists()
          ? {
              userId: ctx.user.id,
              staffId: staffMember?.staffId,
              email: ctx.user.email,
              staffName: staffMember?.fullName || ctx.user.username,
              role: staffMember?.role,
              status: (presSnap.data().status || 'online') as StaffPresenceItem['status'],
              currentTaskOrPage: presSnap.data().currentTaskOrPage ? String(presSnap.data().currentTaskOrPage) : undefined,
              lastLoginAt: presSnap.data().lastLoginAt ? toIso(presSnap.data().lastLoginAt) : null,
              lastActiveAt: toIso(presSnap.data().lastActiveAt),
              deviceHint: presSnap.data().deviceHint ? String(presSnap.data().deviceHint) : undefined,
            }
          : null,
        recentActivity: actSnap.docs
          .map((d) => {
            const a = d.data();
            return {
              id: String(a.activityId || d.id),
              activityId: String(a.activityId || d.id),
              staffId: a.staffId ? String(a.staffId) : undefined,
              userId: String(a.userId || ctx.user.id),
              email: String(a.email || ctx.user.email),
              actionType: String(a.actionType || ''),
              summary: String(a.summary || ''),
              createdAt: toIso(a.createdAt),
            };
          })
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
          .slice(0, 30),
        warnings: warnSnap.docs
          .map((d) => {
            const w = d.data();
            return {
              id: String(w.warningId || d.id),
              warningId: String(w.warningId || d.id),
              staffId: w.staffId ? String(w.staffId) : undefined,
              userId: String(w.userId || ctx.user.id),
              email: String(w.email || ctx.user.email),
              severity: (w.severity || 'notice') as StaffWarningItem['severity'],
              reason: String(w.reason || ''),
              issuedBy: String(w.issuedBy || ''),
              acknowledgedAt: w.acknowledgedAt ? toIso(w.acknowledgedAt) : null,
              createdAt: toIso(w.createdAt),
            };
          })
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
        ownerMessages: dmSnap.docs
          .map((d) => {
            const m = d.data();
            return {
              id: String(m.messageId || d.id),
              messageId: String(m.messageId || d.id),
              senderUserId: String(m.senderUserId || ''),
              senderUsername: String(m.senderUsername || 'Owner'),
              recipientUserId: String(m.recipientUserId || ctx.user.id),
              recipientUsername: String(m.recipientUsername || ctx.user.username),
              body: String(m.body || ''),
              isRead: Boolean(m.isRead),
              createdAt: toIso(m.createdAt),
            };
          })
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
      };
      return { ok: true, ...overview } as unknown as T;
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.GET, 'staff/portal');
    }
  }

  if (path === '/staff/verification' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    if (!ctx.isAdmin) throw new FirebaseApiError('Staff account required.', 403, 'forbidden');
    const legalName = String(body.legalName || '').trim().slice(0, 140);
    const country = String(body.country || '').trim().slice(0, 80);
    const dateOfBirth = String(body.dateOfBirth || '').trim().slice(0, 32);
    if (!legalName || !country || !dateOfBirth) {
      throw new FirebaseApiError('Full legal name, country, and date of birth are required.', 400, 'invalid_kyc');
    }

    const uploadKycImage = async (kind: string, dataOrUrl: unknown): Promise<string | null> => {
      const val = typeof dataOrUrl === 'string' ? dataOrUrl.trim() : '';
      if (!val) return null;
      if (val.startsWith('http://') || val.startsWith('https://')) return val.slice(0, 2000);
      if (val.startsWith('data:image/')) {
        try {
          const fRef = storageRef(storage, `staff_verifications/${ctx.user.id}/${kind}_${Date.now()}.jpg`);
          await uploadString(fRef, val, 'data_url');
          return await getDownloadURL(fRef);
        } catch {
          return val.slice(0, 175000);
        }
      }
      return val.slice(0, 2000);
    };

    try {
      const existingSnap = await getDoc(doc(db, 'staff_verifications', ctx.user.id));
      const existing = existingSnap.exists() ? existingSnap.data() : null;
      const [profilePhotoUrl, govIdPhotoUrl, selfiePhotoUrl] = await Promise.all([
        uploadKycImage('profile', body.profilePhotoUrl ?? existing?.profilePhotoUrl),
        uploadKycImage('gov_id', body.govIdPhotoUrl ?? existing?.govIdPhotoUrl),
        uploadKycImage('selfie', body.selfiePhotoUrl ?? existing?.selfiePhotoUrl),
      ]);

      const payload: Record<string, unknown> = {
        verificationId: ctx.user.id,
        userId: ctx.user.id,
        ...(body.staffId ? { staffId: String(body.staffId) } : existing?.staffId ? { staffId: existing.staffId } : {}),
        email: ctx.user.email,
        legalName,
        country,
        dateOfBirth,
        profilePhotoUrl,
        govIdPhotoUrl,
        selfiePhotoUrl,
        status: 'verification_pending',
        reviewerNote: null,
        reviewedBy: null,
        reviewedAt: null,
        createdAt: existing?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (existingSnap.exists()) {
        await updateDoc(doc(db, 'staff_verifications', ctx.user.id), payload);
      } else {
        await setDoc(doc(db, 'staff_verifications', ctx.user.id), payload);
      }
      await appendStaffActivity({
        userId: ctx.user.id,
        email: ctx.user.email,
        actionType: 'verification_submitted',
        summary: `Submitted KYC identity documents (${legalName}, ${country})`,
      });
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.WRITE, `staff_verifications/${ctx.user.id}`);
    }
    return { ok: true, status: 'verification_pending' } as unknown as T;
  }

  const ownerStaffVerifMatch = path.match(/^\/owner\/staff\/([^/]+)\/verification$/);
  if (ownerStaffVerifMatch && method === 'PATCH') {
    const ctx = await resolveCurrentUserContext();
    if (ctx.user.role !== 'owner') throw new FirebaseApiError('Owner access required', 403, 'owner_only');
    const staffOrUserId = decodeURIComponent(ownerStaffVerifMatch[1]);
    const nextStatus = String(body.status || 'verified') as StaffIdentityVerificationItem['status'];
    if (!['verification_pending', 'needs_review', 'verified', 'rejected'].includes(nextStatus)) {
      throw new FirebaseApiError('Invalid verification status.', 400, 'invalid_status');
    }
    const reviewerNote = body.reviewerNote ? String(body.reviewerNote).trim().slice(0, 600) : null;
    try {
      let targetUserId = staffOrUserId;
      let targetStaffId: string | null = null;
      const staffSnap = await getDoc(doc(db, 'staff_members', staffOrUserId));
      if (staffSnap.exists()) {
        targetStaffId = staffSnap.id;
        targetUserId = String(staffSnap.data().userId || staffOrUserId);
      }
      const vRef = doc(db, 'staff_verifications', targetUserId);
      const vSnap = await getDoc(vRef);
      if (vSnap.exists()) {
        await updateDoc(vRef, {
          status: nextStatus,
          reviewerNote,
          reviewedBy: ctx.user.id,
          reviewedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (targetStaffId) {
        await updateDoc(doc(db, 'staff_members', targetStaffId), {
          verificationStatus: nextStatus,
          updatedAt: serverTimestamp(),
        });
      } else {
        const sMatch = await getDocs(query(collection(db, 'staff_members'), where('userId', '==', targetUserId)));
        if (!sMatch.empty) {
          await updateDoc(doc(db, 'staff_members', sMatch.docs[0].id), {
            verificationStatus: nextStatus,
            updatedAt: serverTimestamp(),
          });
        }
      }
      const notifId = safeId('notif');
      await setDoc(doc(db, 'user_notifications', notifId), {
        notificationId: notifId,
        userId: targetUserId,
        title: `Identity Verification: ${nextStatus.replace(/_/g, ' ').toUpperCase()}`,
        body: reviewerNote || `Your staff identity verification status is now "${nextStatus.replace(/_/g, ' ')}".`,
        type: 'staff_verification',
        isRead: false,
        createdAt: serverTimestamp(),
      }).catch(() => {});
      await appendAuditLog(ctx.user.id, 'staff_verification_reviewed', {
        targetUserId,
        targetStaffId,
        status: nextStatus,
        reviewerNote,
      });
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `staff_verifications/${staffOrUserId}`);
    }
    return { ok: true, status: nextStatus } as unknown as T;
  }

  if (path === '/staff/payout-account' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    if (!ctx.isAdmin) throw new FirebaseApiError('Staff account required.', 403, 'forbidden');
    const bankName = String(body.bankName || '').trim().slice(0, 120);
    const accountName = String(body.accountName || '').trim().slice(0, 140);
    const accountNumber = String(body.accountNumber || '').trim().slice(0, 64);
    const country = String(body.country || 'NG').trim().slice(0, 80);
    const currency = String(body.currency || 'NGN').trim().toUpperCase().slice(0, 8);
    const paymentMethodType = ['bank_transfer', 'mobile_money', 'afriex', 'wire'].includes(String(body.paymentMethodType || ''))
      ? String(body.paymentMethodType)
      : 'bank_transfer';
    if (!bankName || !accountName || !accountNumber) {
      throw new FirebaseApiError('Bank name, account name, and account number are required.', 400, 'invalid_payout');
    }
    try {
      const ref = doc(db, 'staff_payout_accounts', ctx.user.id);
      const snap = await getDoc(ref);
      const payload = {
        payoutAccountId: ctx.user.id,
        userId: ctx.user.id,
        ...(body.staffId ? { staffId: String(body.staffId) } : snap.exists() && snap.data().staffId ? { staffId: snap.data().staffId } : {}),
        email: ctx.user.email,
        bankName,
        accountName,
        accountNumber,
        country,
        currency,
        paymentMethodType,
        status: 'pending_review',
        reviewerNote: null,
        reviewedBy: null,
        reviewedAt: null,
        createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (snap.exists()) {
        await updateDoc(ref, payload);
      } else {
        await setDoc(ref, payload);
      }
      await appendStaffActivity({
        userId: ctx.user.id,
        email: ctx.user.email,
        actionType: 'payout_account_submitted',
        summary: `Submitted payout account (${bankName} · ${currency}) for owner review`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `staff_payout_accounts/${ctx.user.id}`);
    }
    return { ok: true, status: 'pending_review' } as unknown as T;
  }

  const ownerStaffPayoutMatch = path.match(/^\/owner\/staff\/([^/]+)\/payout-account$/);
  if (ownerStaffPayoutMatch && method === 'PATCH') {
    const ctx = await resolveCurrentUserContext();
    if (ctx.user.role !== 'owner') throw new FirebaseApiError('Owner access required', 403, 'owner_only');
    const staffOrUserId = decodeURIComponent(ownerStaffPayoutMatch[1]);
    const nextStatus = String(body.status || 'approved') as StaffPayoutAccountItem['status'];
    const reviewerNote = body.reviewerNote ? String(body.reviewerNote).trim().slice(0, 600) : null;
    try {
      let targetUserId = staffOrUserId;
      let targetStaffId: string | null = null;
      const staffSnap = await getDoc(doc(db, 'staff_members', staffOrUserId));
      if (staffSnap.exists()) {
        targetStaffId = staffSnap.id;
        targetUserId = String(staffSnap.data().userId || staffOrUserId);
      }
      const pRef = doc(db, 'staff_payout_accounts', targetUserId);
      const pSnap = await getDoc(pRef);
      if (!pSnap.exists()) {
        throw new FirebaseApiError('Staff member has not submitted a payout account yet.', 404, 'not_found');
      }
      const existing = pSnap.data();
      await updateDoc(pRef, {
        ...(body.bankName ? { bankName: String(body.bankName).slice(0, 120) } : {}),
        ...(body.accountName ? { accountName: String(body.accountName).slice(0, 140) } : {}),
        ...(body.accountNumber ? { accountNumber: String(body.accountNumber).slice(0, 64) } : {}),
        ...(body.currency ? { currency: String(body.currency).toUpperCase().slice(0, 8) } : {}),
        status: ['not_submitted', 'pending_review', 'approved', 'rejected'].includes(nextStatus)
          ? nextStatus
          : existing.status,
        reviewerNote,
        reviewedBy: ctx.user.id,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (targetStaffId) {
        await updateDoc(doc(db, 'staff_members', targetStaffId), {
          payoutStatus: nextStatus,
          updatedAt: serverTimestamp(),
        });
      } else {
        const sMatch = await getDocs(query(collection(db, 'staff_members'), where('userId', '==', targetUserId)));
        if (!sMatch.empty) {
          await updateDoc(doc(db, 'staff_members', sMatch.docs[0].id), {
            payoutStatus: nextStatus,
            updatedAt: serverTimestamp(),
          });
        }
      }
      const notifId = safeId('notif');
      await setDoc(doc(db, 'user_notifications', notifId), {
        notificationId: notifId,
        userId: targetUserId,
        title: `Payout Account ${nextStatus.toUpperCase()}`,
        body: reviewerNote || `Your salary payout account status was updated to "${nextStatus.replace(/_/g, ' ')}".`,
        type: 'staff_payout',
        isRead: false,
        createdAt: serverTimestamp(),
      }).catch(() => {});
      await appendAuditLog(ctx.user.id, 'staff_payout_account_reviewed', {
        targetUserId,
        targetStaffId,
        status: nextStatus,
        reviewerNote,
      });
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `staff_payout_accounts/${staffOrUserId}`);
    }
    return { ok: true, status: nextStatus } as unknown as T;
  }

  const ownerStaffPayrollMatch = path.match(/^\/owner\/staff\/([^/]+)\/payroll$/);
  if (ownerStaffPayrollMatch && method === 'PATCH') {
    const ctx = await resolveCurrentUserContext();
    if (ctx.user.role !== 'owner') throw new FirebaseApiError('Owner access required', 403, 'owner_only');
    const staffId = decodeURIComponent(ownerStaffPayrollMatch[1]);
    try {
      const snap = await getDoc(doc(db, 'staff_members', staffId));
      if (!snap.exists()) throw new FirebaseApiError('Staff member not found', 404, 'not_found');
      const curr = snap.data();
      const salaryNgn = Math.max(0, Math.min(100000000, Number(body.salaryNgn ?? curr.salaryNgn ?? 0)));
      const salaryCurrency = String(body.salaryCurrency ?? curr.salaryCurrency ?? 'NGN').toUpperCase().slice(0, 8);
      const paydayRule = String(body.paydayRule ?? curr.paydayRule ?? '28th of every month').slice(0, 64);
      const firstMonthRule = body.firstMonthRule === 'next_cycle' ? 'next_cycle' : 'prorate';
      await updateDoc(doc(db, 'staff_members', staffId), {
        salaryNgn,
        salaryCurrency,
        paydayRule,
        firstMonthRule,
        ...(body.workSchedule !== undefined ? { workSchedule: String(body.workSchedule).slice(0, 300) } : {}),
        ...(body.jobDescription !== undefined ? { jobDescription: String(body.jobDescription).slice(0, 2000) } : {}),
        updatedAt: serverTimestamp(),
      });
      await appendAuditLog(ctx.user.id, 'staff_salary_updated', {
        staffId,
        salaryNgn,
        salaryCurrency,
        paydayRule,
        firstMonthRule,
      });
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `staff_members/${staffId}`);
    }
    return { ok: true } as unknown as T;
  }

  if (path === '/owner/staff/payroll/generate' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    if (ctx.user.role !== 'owner') throw new FirebaseApiError('Owner access required', 403, 'owner_only');
    const now = new Date();
    const defaultCycle = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const cycleMonth = String(body.cycleMonth || defaultCycle).slice(0, 7);
    try {
      const [staffSnap, verifSnap, payoutSnap] = await Promise.all([
        getDocs(collection(db, 'staff_members')),
        getDocs(collection(db, 'staff_verifications')),
        getDocs(collection(db, 'staff_payout_accounts')),
      ]);
      const verifByUid = new Map(verifSnap.docs.map((d) => [d.id, d.data()]));
      const payoutByUid = new Map(payoutSnap.docs.map((d) => [d.id, d.data()]));
      const generated: StaffPayrollRecordItem[] = [];

      for (const sd of staffSnap.docs) {
        const s = sd.data();
        if (s.status === 'disabled' || s.status === 'suspended') continue;
        const staffUid = String(s.userId || '');
        if (!staffUid) continue;
        const baseSalaryNgn = Number(s.salaryNgn || 0);
        const firstMonthRule: 'prorate' | 'next_cycle' = s.firstMonthRule === 'next_cycle' ? 'next_cycle' : 'prorate';
        const { amountNgn, note } = computePayrollProration(
          baseSalaryNgn,
          firstMonthRule,
          toIso(s.createdAt),
          cycleMonth
        );

        const verifStatus = String(verifByUid.get(staffUid)?.status || s.verificationStatus || 'verification_pending');
        const payoutStatus = String(payoutByUid.get(staffUid)?.status || s.payoutStatus || 'not_submitted');
        const reasons: string[] = [];
        if (s.status !== 'active') reasons.push(`Staff status is ${s.status}`);
        if (s.requireTermsApproval !== false && !s.conditionsAccepted) reasons.push('Team conditions not accepted');
        if (verifStatus !== 'verified') reasons.push(`KYC ${verifStatus}`);
        if (payoutStatus !== 'approved') reasons.push(`Payout account ${payoutStatus}`);
        if (amountNgn <= 0) reasons.push(note);

        const eligibleForPayout = reasons.length === 0;
        const payrollId = `pay_${sd.id.slice(0, 60)}_${cycleMonth.replace(/[^0-9]/g, '')}`;
        const existingPay = await getDoc(doc(db, 'staff_payroll', payrollId));
        if (existingPay.exists() && existingPay.data().status === 'paid') continue;

        const recordDoc = {
          payrollId,
          staffId: sd.id,
          userId: staffUid,
          email: String(s.email || ''),
          staffName: String(s.fullName || s.username || 'Staff'),
          cycleMonth,
          baseSalaryNgn,
          proratedAmountNgn: amountNgn,
          currency: String(s.salaryCurrency || 'NGN'),
          firstMonthRule,
          paydayRule: String(s.paydayRule || '28th of every month'),
          status: eligibleForPayout ? 'pending_approval' : 'held',
          eligibleForPayout,
          eligibilityReason: eligibleForPayout ? `Ready for owner approval (${note})` : reasons.join('; '),
          notes: note,
          createdAt: existingPay.exists() ? existingPay.data().createdAt : serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (existingPay.exists()) {
          await updateDoc(doc(db, 'staff_payroll', payrollId), recordDoc);
        } else {
          await setDoc(doc(db, 'staff_payroll', payrollId), recordDoc);
        }
        generated.push({
          ...recordDoc,
          id: payrollId,
          status: recordDoc.status as StaffPayrollRecordItem['status'],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
      await appendAuditLog(ctx.user.id, 'staff_payroll_cycle_generated', {
        cycleMonth,
        count: generated.length,
      });
      return { ok: true, cycleMonth, generatedCount: generated.length, records: generated } as unknown as T;
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.WRITE, 'staff_payroll/generate');
    }
  }

  const payrollActionMatch = path.match(/^\/owner\/payroll\/([^/]+)\/action$/);
  if (payrollActionMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    if (ctx.user.role !== 'owner') throw new FirebaseApiError('Owner access required', 403, 'owner_only');
    const payrollId = decodeURIComponent(payrollActionMatch[1]);
    const action = String(body.action || 'approve') as 'approve' | 'mark_paid' | 'hold';
    try {
      const pRef = doc(db, 'staff_payroll', payrollId);
      const snap = await getDoc(pRef);
      if (!snap.exists()) throw new FirebaseApiError('Payroll record not found', 404, 'not_found');
      const rec = snap.data();

      if (action === 'approve' || action === 'mark_paid') {
        const [verifSnap, payoutSnap, staffSnap] = await Promise.all([
          getDoc(doc(db, 'staff_verifications', String(rec.userId))),
          getDoc(doc(db, 'staff_payout_accounts', String(rec.userId))),
          getDoc(doc(db, 'staff_members', String(rec.staffId))),
        ]);
        const vStatus = verifSnap.exists() ? verifSnap.data().status : 'verification_pending';
        const pStatus = payoutSnap.exists() ? payoutSnap.data().status : 'not_submitted';
        const sStatus = staffSnap.exists() ? staffSnap.data().status : 'pending';
        if (sStatus !== 'active' || vStatus !== 'verified' || pStatus !== 'approved') {
          throw new FirebaseApiError(
            `Cannot ${action.replace('_', ' ')}: staff must be active (${sStatus}), KYC verified (${vStatus}), and payout approved (${pStatus}).`,
            400,
            'payroll_ineligible'
          );
        }
      }

      const nextStatus = action === 'mark_paid' ? 'paid' : action === 'hold' ? 'held' : 'approved';
      await updateDoc(pRef, {
        status: nextStatus,
        eligibleForPayout: action !== 'hold',
        ...(action === 'approve' ? { approvedBy: ctx.user.id, approvedAt: serverTimestamp() } : {}),
        ...(action === 'mark_paid'
          ? {
              paidBy: ctx.user.id,
              paidAt: serverTimestamp(),
              paymentRef: body.paymentRef ? String(body.paymentRef).slice(0, 128) : safeId('salref'),
            }
          : {}),
        ...(body.notes ? { notes: String(body.notes).slice(0, 500) } : {}),
        updatedAt: serverTimestamp(),
      });

      const notifId = safeId('notif');
      await setDoc(doc(db, 'user_notifications', notifId), {
        notificationId: notifId,
        userId: String(rec.userId),
        title: `Payroll ${nextStatus.toUpperCase()} · ${rec.cycleMonth}`,
        body: `Your salary record for ${rec.cycleMonth} is now "${nextStatus.replace(/_/g, ' ')}".`,
        type: 'staff_payroll',
        isRead: false,
        createdAt: serverTimestamp(),
      }).catch(() => {});

      await appendAuditLog(ctx.user.id, `staff_payroll_${action}`, {
        payrollId,
        staffId: rec.staffId,
        userId: rec.userId,
        cycleMonth: rec.cycleMonth,
        amountNgn: rec.proratedAmountNgn,
      });
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `staff_payroll/${payrollId}`);
    }
    return { ok: true } as unknown as T;
  }

  const ownerStaffTasksMatch = path.match(/^\/owner\/staff\/([^/]+)\/tasks$/);
  if (ownerStaffTasksMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    if (ctx.user.role !== 'owner') throw new FirebaseApiError('Owner access required', 403, 'owner_only');
    const staffId = decodeURIComponent(ownerStaffTasksMatch[1]);
    try {
      const sSnap = await getDoc(doc(db, 'staff_members', staffId));
      if (!sSnap.exists()) throw new FirebaseApiError('Staff member not found', 404, 'not_found');
      const s = sSnap.data();
      const taskId = safeId('task');
      const title = String(body.title || '').trim().slice(0, 160);
      if (!title) throw new FirebaseApiError('Task title is required.', 400, 'invalid_task');
      await setDoc(doc(db, 'staff_tasks', taskId), {
        taskId,
        assignedToUserId: s.userId ? String(s.userId) : null,
        assignedToEmail: String(s.email || ''),
        assignedToName: String(s.fullName || s.username || 'Staff'),
        title,
        description: String(body.description || '').trim().slice(0, 2000),
        priority: ['low', 'normal', 'high', 'urgent'].includes(String(body.priority || ''))
          ? String(body.priority)
          : 'normal',
        status: 'pending',
        deadline: body.deadline ? String(body.deadline).slice(0, 80) : null,
        createdBy: ctx.user.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (s.userId) {
        const notifId = safeId('notif');
        await setDoc(doc(db, 'user_notifications', notifId), {
          notificationId: notifId,
          userId: String(s.userId),
          title: `New Work Task: ${title}`,
          body: String(body.description || 'Check your Worker Portal tasks tab for details.').slice(0, 300),
          type: 'staff_task',
          isRead: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
      await appendAuditLog(ctx.user.id, 'staff_task_assigned', {
        taskId,
        staffId,
        assignedToEmail: s.email,
        title,
      });
      return { ok: true, taskId } as unknown as T;
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.CREATE, `staff_tasks`);
    }
  }

  const staffTaskPatchMatch = path.match(/^\/staff\/tasks\/([^/]+)$/);
  if (staffTaskPatchMatch && method === 'PATCH') {
    const ctx = await resolveCurrentUserContext();
    const taskId = decodeURIComponent(staffTaskPatchMatch[1]);
    const nextStatus = String(body.status || 'in_progress');
    if (!['pending', 'in_progress', 'completed', 'reviewed'].includes(nextStatus)) {
      throw new FirebaseApiError('Invalid task status.', 400, 'invalid_status');
    }
    try {
      const tRef = doc(db, 'staff_tasks', taskId);
      const tSnap = await getDoc(tRef);
      if (!tSnap.exists()) throw new FirebaseApiError('Task not found', 404, 'not_found');
      await updateDoc(tRef, {
        status: nextStatus,
        ...(body.completedNotes !== undefined ? { completedNotes: String(body.completedNotes).slice(0, 2000) } : {}),
        ...(nextStatus === 'completed' ? { completedAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      });
      await appendStaffActivity({
        userId: ctx.user.id,
        email: ctx.user.email,
        actionType: 'task_updated',
        summary: `Updated task "${tSnap.data().title}" to ${nextStatus}`,
        metadata: { taskId, status: nextStatus },
      });
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `staff_tasks/${taskId}`);
    }
    return { ok: true } as unknown as T;
  }

  if (path === '/staff/presence' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    if (!ctx.isAdmin) return { ok: true } as unknown as T;
    const status = ['online', 'away', 'offline'].includes(String(body.status || ''))
      ? String(body.status)
      : 'online';
    const currentTaskOrPage = String(body.currentTaskOrPage || 'Worker Portal').slice(0, 160);
    const deviceHint = String(
      body.deviceHint || (typeof navigator !== 'undefined' ? navigator.platform : 'Web')
    ).slice(0, 200);
    try {
      const pRef = doc(db, 'staff_presence', ctx.user.id);
      const existing = await getDoc(pRef).catch(() => null);
      await setDoc(pRef, {
        userId: ctx.user.id,
        ...(body.staffId ? { staffId: String(body.staffId) } : {}),
        email: ctx.user.email,
        staffName: ctx.user.username,
        role: ctx.user.role,
        status,
        currentTaskOrPage,
        lastLoginAt: existing?.exists() && existing.data().lastLoginAt ? existing.data().lastLoginAt : serverTimestamp(),
        lastActiveAt: serverTimestamp(),
        deviceHint,
      });
    } catch {
      // non-fatal presence heartbeat
    }
    return { ok: true } as unknown as T;
  }

  const ownerStaffWarnMatch = path.match(/^\/owner\/staff\/([^/]+)\/warnings$/);
  if (ownerStaffWarnMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    if (ctx.user.role !== 'owner') throw new FirebaseApiError('Owner access required', 403, 'owner_only');
    const staffId = decodeURIComponent(ownerStaffWarnMatch[1]);
    const severity = ['notice', 'warning', 'final_warning', 'suspension'].includes(String(body.severity || ''))
      ? (String(body.severity) as StaffWarningItem['severity'])
      : 'warning';
    const reason = String(body.reason || '').trim().slice(0, 1000);
    if (!reason) throw new FirebaseApiError('Warning reason is required.', 400, 'invalid_reason');
    try {
      const sSnap = await getDoc(doc(db, 'staff_members', staffId));
      if (!sSnap.exists()) throw new FirebaseApiError('Staff member not found', 404, 'not_found');
      const s = sSnap.data();
      const targetUid = String(s.userId || staffId);
      const warningId = safeId('warn');
      await setDoc(doc(db, 'staff_warnings', warningId), {
        warningId,
        staffId,
        userId: targetUid,
        email: String(s.email || ''),
        severity,
        reason,
        issuedBy: ctx.user.id,
        createdAt: serverTimestamp(),
      });
      if (severity === 'suspension') {
        await updateDoc(doc(db, 'staff_members', staffId), {
          status: 'suspended',
          suspendedAt: serverTimestamp(),
          suspensionReason: reason.slice(0, 500),
          updatedAt: serverTimestamp(),
        });
        if (s.userId) {
          await deleteDoc(doc(db, 'admins', String(s.userId))).catch(() => {});
        }
      }
      if (s.userId) {
        const notifId = safeId('notif');
        await setDoc(doc(db, 'user_notifications', notifId), {
          notificationId: notifId,
          userId: String(s.userId),
          title: `Staff ${severity.replace(/_/g, ' ').toUpperCase()}`,
          body: reason,
          type: 'staff_warning',
          isRead: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
      await appendAuditLog(ctx.user.id, 'staff_warning_issued', {
        warningId,
        staffId,
        severity,
        reason,
      });
      return { ok: true, warningId } as unknown as T;
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.CREATE, `staff_warnings`);
    }
  }

  const warnAckMatch = path.match(/^\/staff\/warnings\/([^/]+)\/acknowledge$/);
  if (warnAckMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    const warningId = decodeURIComponent(warnAckMatch[1]);
    try {
      await updateDoc(doc(db, 'staff_warnings', warningId), {
        acknowledgedAt: serverTimestamp(),
      });
      await appendStaffActivity({
        userId: ctx.user.id,
        email: ctx.user.email,
        actionType: 'warning_acknowledged',
        summary: `Acknowledged warning ${warningId}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `staff_warnings/${warningId}`);
    }
    return { ok: true } as unknown as T;
  }

  const ownerStaffSuspendMatch = path.match(/^\/owner\/staff\/([^/]+)\/suspend$/);
  if (ownerStaffSuspendMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    if (ctx.user.role !== 'owner') throw new FirebaseApiError('Owner access required', 403, 'owner_only');
    const staffId = decodeURIComponent(ownerStaffSuspendMatch[1]);
    const suspend = body.suspend !== false;
    const reason = String(body.reason || (suspend ? 'Suspended by owner' : 'Reactivated by owner')).slice(0, 500);
    try {
      const sSnap = await getDoc(doc(db, 'staff_members', staffId));
      if (!sSnap.exists()) throw new FirebaseApiError('Staff member not found', 404, 'not_found');
      const s = sSnap.data();
      await updateDoc(doc(db, 'staff_members', staffId), {
        status: suspend ? 'suspended' : 'active',
        suspendedAt: suspend ? serverTimestamp() : null,
        suspensionReason: suspend ? reason : null,
        updatedAt: serverTimestamp(),
      });
      if (s.userId) {
        const uid = String(s.userId);
        if (suspend) {
          await deleteDoc(doc(db, 'admins', uid)).catch(() => {});
          await updateDoc(doc(db, 'users', uid), {
            role: 'player',
            permissions: [],
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        } else {
          await setDoc(doc(db, 'admins', uid), {
            userId: uid,
            role: s.role || 'worker',
            email: String(s.email || ''),
            createdAt: serverTimestamp(),
          });
          await updateDoc(doc(db, 'users', uid), {
            role: s.role || 'worker',
            permissions: Array.isArray(s.permissions) ? s.permissions : ROLE_DEFAULT_PERMS[(s.role || 'worker') as StaffRole],
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }
      await appendAuditLog(ctx.user.id, suspend ? 'staff_suspended' : 'staff_reactivated', {
        staffId,
        email: s.email,
        reason,
      });
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `staff_members/${staffId}`);
    }
    return { ok: true } as unknown as T;
  }

  // Legacy / Direct staff creation (Creates real Firebase Auth user via secondary app)
  if (path === '/owner/staff' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    if (ctx.user.role !== 'owner') {
      throw new FirebaseApiError('Only the owner can create or manage staff members.', 403, 'owner_only');
    }
    const role = String(body.role || 'worker') as StaffRole;
    if (role === 'owner') {
      throw new FirebaseApiError('Owner role cannot be granted to staff.', 403, 'owner_role_locked');
    }
    const tpl = getStaffRoleTemplate(role);
    const requestedPerms = Array.isArray(body.permissions)
      ? (body.permissions as StaffPermission[]).filter((p) => !OWNER_ONLY_PERMISSIONS.has(p))
      : ROLE_DEFAULT_PERMS[role] || ROLE_DEFAULT_PERMS.worker;
    const staffId = safeId('staff');
    const email = String(body.email || '').trim().toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    const username = String(body.username || email.split('@')[0] || 'Staff').trim().slice(0, 80);
    let userId = body.userId ? String(body.userId) : null;

    if (!email || !email.includes('@')) {
      throw new FirebaseApiError('Valid staff email is required.', 400, 'invalid_email');
    }

    if (!userId && password) {
      if (password.length < 8) {
        throw new FirebaseApiError('Staff password must be at least 8 characters.', 400, 'weak_password');
      }
      const secondaryApp = initializeApp(firebaseConfig, safeId('staff_prov'));
      try {
        const secondaryAuth = getAuth(secondaryApp);
        const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
        await updateProfile(cred.user, { displayName: username }).catch(() => {});
        userId = cred.user.uid;
        await signOut(secondaryAuth).catch(() => {});
      } catch (err) {
        await deleteApp(secondaryApp).catch(() => {});
        throw mapFirebaseAuthError(err);
      }
      await deleteApp(secondaryApp).catch(() => {});
    }

    try {
      if (userId) {
        await setDoc(doc(db, 'users', userId), {
          userId,
          username,
          avatarEmoji: tpl.badgeEmoji || '🛡️',
          role,
          permissions: requestedPerms,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'users', userId, 'private', 'info'), {
          userId,
          email,
          phone: null,
          countryCode: 'NG',
          currencyCode: 'NGN',
          pushEnabled: true,
          ageVerified: true,
          activeProfileId: 'primary',
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'users', userId, 'profiles', 'primary'), {
          profileId: 'primary',
          userId,
          displayName: username,
          avatarEmoji: tpl.badgeEmoji || '🛡️',
          isPrimary: true,
          isActive: true,
          countryCode: 'NG',
          currencyCode: 'NGN',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'wallets', userId), {
          userId,
          balanceNgn: 0,
          currency: 'NGN',
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'admins', userId), {
          userId,
          role,
          email,
          createdAt: serverTimestamp(),
        });
      }
      await setDoc(doc(db, 'staff_members', staffId), {
        staffId,
        userId,
        email,
        username,
        fullName: username,
        role,
        permissions: requestedPerms,
        status: 'active',
        jobDescription: tpl.jobDescription,
        teamConditions: tpl.teamConditions,
        workDuties: tpl.defaultDuties,
        workSchedule: tpl.defaultSchedule,
        salaryNgn: Number(body.salaryNgn ?? tpl.suggestedSalaryNgn),
        salaryCurrency: String(body.salaryCurrency || 'NGN'),
        paydayRule: '28th of every month',
        firstMonthRule: 'prorate',
        requireTermsApproval: true,
        conditionsAccepted: false,
        mustChangePassword: true,
        verificationStatus: 'verification_pending',
        payoutStatus: 'not_submitted',
        invitedBy: ctx.user.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await appendAuditLog(ctx.user.id, 'staff_member_created', { staffId, email, role });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `staff_members/${staffId}`);
    }
    return { ok: true, staffId, userId } as unknown as T;
  }

  const staffEditMatch = path.match(/^\/owner\/staff\/([^/]+)$/);
  if (staffEditMatch && method === 'PATCH') {
    const ctx = await resolveCurrentUserContext();
    if (ctx.user.role !== 'owner') throw new FirebaseApiError('Owner access required', 403, 'owner_only');
    const staffId = decodeURIComponent(staffEditMatch[1]);
    try {
      const snap = await getDoc(doc(db, 'staff_members', staffId));
      if (!snap.exists()) throw new FirebaseApiError('Staff member not found', 404, 'not_found');
      const curr = snap.data();
      const nextRole = String(body.role || curr.role) as StaffRole;
      if (nextRole === 'owner') throw new FirebaseApiError('Owner role is locked.', 403, 'owner_role_locked');
      const nextPerms = Array.isArray(body.permissions)
        ? (body.permissions as StaffPermission[]).filter((p) => !OWNER_ONLY_PERMISSIONS.has(p))
        : (curr.permissions as StaffPermission[]);
      const nextStatus = ['active', 'pending', 'suspended', 'disabled'].includes(String(body.status || ''))
        ? String(body.status)
        : curr.status;

      await updateDoc(doc(db, 'staff_members', staffId), {
        role: nextRole,
        permissions: nextPerms,
        status: nextStatus,
        ...(body.salaryNgn !== undefined ? { salaryNgn: Math.max(0, Number(body.salaryNgn)) } : {}),
        ...(body.salaryCurrency ? { salaryCurrency: String(body.salaryCurrency).toUpperCase().slice(0, 8) } : {}),
        ...(body.workSchedule !== undefined ? { workSchedule: String(body.workSchedule).slice(0, 300) } : {}),
        ...(body.jobDescription !== undefined ? { jobDescription: String(body.jobDescription).slice(0, 2000) } : {}),
        updatedAt: serverTimestamp(),
      });
      if (curr.userId) {
        const staffUid = String(curr.userId);
        if (nextStatus === 'disabled' || nextStatus === 'suspended') {
          await deleteDoc(doc(db, 'admins', staffUid)).catch(() => {});
          await updateDoc(doc(db, 'users', staffUid), {
            role: 'player',
            permissions: [],
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        } else {
          await setDoc(doc(db, 'admins', staffUid), {
            userId: staffUid,
            role: nextRole,
            email: String(curr.email || ''),
            createdAt: serverTimestamp(),
          });
          await updateDoc(doc(db, 'users', staffUid), {
            role: nextRole,
            permissions: nextPerms,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }
      await appendAuditLog(ctx.user.id, 'staff_member_updated', {
        staffId,
        nextRole,
        nextStatus,
        permissionsCount: nextPerms.length,
      });
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `staff_members/${staffId}`);
    }
    return { ok: true } as unknown as T;
  }

  if (staffEditMatch && method === 'DELETE') {
    const ctx = await resolveCurrentUserContext();
    if (ctx.user.role !== 'owner') throw new FirebaseApiError('Owner access required', 403, 'owner_only');
    const staffId = decodeURIComponent(staffEditMatch[1]);
    try {
      const snap = await getDoc(doc(db, 'staff_members', staffId));
      if (snap.exists() && snap.data().userId) {
        const staffUid = String(snap.data().userId);
        await deleteDoc(doc(db, 'admins', staffUid)).catch(() => {});
        await updateDoc(doc(db, 'users', staffUid), {
          role: 'player',
          permissions: [],
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      await deleteDoc(doc(db, 'staff_members', staffId));
      await appendAuditLog(ctx.user.id, 'staff_member_removed', { staffId });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `staff_members/${staffId}`);
    }
    return { ok: true } as unknown as T;
  }

  // 20. Owner Winner Payout Fulfillment, Daily Posts, Config, Ads & Prizes
  if (
    path === '/owner/withdrawals' ||
    path === '/owner/withdrawals/request' ||
    /^\/owner\/withdrawals\/[^/]+\/status$/.test(path)
  ) {
    throw new FirebaseApiError(
      'Owner withdrawal payouts are managed server-side via the FD53 payment backend.',
      503,
      'payment_server_route_required'
    );
  }

  if (path === '/owner/winner-payouts' && method === 'GET') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_draws');
    try {
      const snap = await getDocs(collection(db, 'winner_payout_choices'));
      const payouts = snap.docs.map((d) => {
        const p = d.data();
        return {
          id: String(p.choiceId || d.id),
          choiceId: String(p.choiceId || d.id),
          userId: String(p.userId),
          cardId: p.cardId || undefined,
          prizeTitle: String(p.prizeTitle),
          prizeType: String(p.prizeType),
          prizeValueNgn: Number(p.prizeValueNgn || 0),
          choice: p.choice || null,
          status: p.status,
          appointmentDate: p.appointmentDate || null,
          deliveryNotes: p.deliveryNotes || null,
          adminNotes: p.adminNotes || null,
          contactDetails: p.contactDetails || null,
          createdAt: toIso(p.createdAt),
          updatedAt: toIso(p.updatedAt),
        };
      });
      return { ok: true, payouts } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'winner_payout_choices');
    }
  }

  const ownerPayoutPatchMatch = path.match(/^\/owner\/winner-payouts\/([^/]+)$/);
  if (ownerPayoutPatchMatch && method === 'PATCH') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_draws');
    const choiceId = decodeURIComponent(ownerPayoutPatchMatch[1]);
    try {
      const cRef = doc(db, 'winner_payout_choices', choiceId);
      const snap = await getDoc(cRef);
      if (!snap.exists()) throw new FirebaseApiError('Payout choice not found', 404, 'not_found');
      const existing = snap.data();
      const nextStatus = String(body.status || existing.status);
      if (nextStatus === 'money_credited') {
        throw new FirebaseApiError(
          'Crediting cash to user wallets requires trusted server-side Cloud Functions and is disabled in client mode.',
          503,
          'trusted_server_required'
        );
      }
      await updateDoc(cRef, {
        status: nextStatus,
        appointmentDate: body.appointmentDate ? String(body.appointmentDate) : existing.appointmentDate ?? null,
        deliveryNotes: body.deliveryNotes ? String(body.deliveryNotes) : existing.deliveryNotes ?? null,
        adminNotes: body.adminNotes ? String(body.adminNotes) : existing.adminNotes ?? null,
        updatedAt: serverTimestamp(),
      });
      const notifId = safeId('notif');
      await setDoc(doc(db, 'user_notifications', notifId), {
        notificationId: notifId,
        userId: String(existing.userId),
        title: `Prize Update: ${existing.prizeTitle}`,
        body: `Your prize fulfillment status is now "${nextStatus.replace(/_/g, ' ')}".${body.appointmentDate ? ` Appointment: ${body.appointmentDate}.` : ''}${body.adminNotes ? ` Note: ${body.adminNotes}` : ''}`,
        type: 'winner_payout_update',
        isRead: false,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `winner_payout_choices/${choiceId}`);
    }
    return { ok: true } as unknown as T;
  }

  if (path === '/owner/daily-posts' && method === 'GET') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_announcements');
    try {
      const snap = await getDocs(collection(db, 'daily_posts'));
      const posts = snap.docs
        .map((d) => ({
          id: String(d.data().postId || d.id),
          postId: String(d.data().postId || d.id),
          title: String(d.data().title || ''),
          content: String(d.data().content || ''),
          postType: String(d.data().postType || 'daily_update'),
          status: String(d.data().status || 'draft'),
          authorUserId: String(d.data().authorUserId || ''),
          createdAt: toIso(d.data().createdAt),
          updatedAt: toIso(d.data().updatedAt),
        }))
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      return { ok: true, posts } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'daily_posts');
    }
  }

  if (path === '/owner/daily-posts' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_announcements');
    const postId = safeId('post');
    let title = String(body.title || '').trim();
    let content = String(body.content || '').trim();
    let postType = String(body.postType || 'daily_update').trim();
    const status = ['published', 'draft', 'archived'].includes(String(body.status || ''))
      ? String(body.status)
      : body.autoAi
        ? 'draft'
        : 'published';

    if (body.autoAi === true || (!title && !content)) {
      try {
        const aiRes = await fetch('/api/v1/ai/daily-post', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            postType,
            featuredCardTitle: body.featuredCardTitle ? String(body.featuredCardTitle) : undefined,
          }),
        });
        if (aiRes.ok) {
          const aiData = (await aiRes.json()) as { title?: string; content?: string; postType?: string };
          title = title || String(aiData.title || 'Nyvora Daily Update');
          content = content || String(aiData.content || 'Check out today’s active prize cards on NyvoraFD53!');
          postType = String(aiData.postType || postType);
        }
      } catch {
        // Fallback if AI call fails
      }
    }

    title = (title || 'Nyvora Daily Update').slice(0, 160);
    content = (content || 'New prize cards are open today on NyvoraFD53!').slice(0, 2000);
    postType = postType.slice(0, 40);

    try {
      await setDoc(doc(db, 'daily_posts', postId), {
        postId,
        title,
        content,
        postType,
        status,
        authorUserId: ctx.user.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `daily_posts/${postId}`);
    }
    return {
      ok: true,
      postId,
      post: { id: postId, postId, title, content, postType, status, authorUserId: ctx.user.id, createdAt: new Date().toISOString() },
    } as unknown as T;
  }

  const ownerDailyPostMatch = path.match(/^\/owner\/daily-posts\/([^/]+)$/);
  if (ownerDailyPostMatch && method === 'PATCH') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_announcements');
    const postId = decodeURIComponent(ownerDailyPostMatch[1]);
    try {
      await updateDoc(doc(db, 'daily_posts', postId), {
        ...(body.title ? { title: String(body.title).slice(0, 160) } : {}),
        ...(body.content ? { content: String(body.content).slice(0, 2000) } : {}),
        ...(body.postType ? { postType: String(body.postType).slice(0, 40) } : {}),
        ...(body.status && ['published', 'draft', 'archived'].includes(String(body.status))
          ? { status: String(body.status) }
          : {}),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `daily_posts/${postId}`);
    }
    return { ok: true } as unknown as T;
  }

  if (ownerDailyPostMatch && method === 'DELETE') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_announcements');
    const postId = decodeURIComponent(ownerDailyPostMatch[1]);
    try {
      await deleteDoc(doc(db, 'daily_posts', postId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `daily_posts/${postId}`);
    }
    return { ok: true } as unknown as T;
  }

  if (path === '/admin/config' && method === 'PATCH') {
    const ctx = await resolveCurrentUserContext();
    if (ctx.user.role !== 'owner') throw new FirebaseApiError('Owner permission required', 403, 'owner_only');
    try {
      const cfgRef = doc(db, 'platform_config', 'global');
      const existingSnap = await getDoc(cfgRef);
      const existing = existingSnap.exists() ? existingSnap.data() : {};

      const nextCommissionBps =
        typeof body.commissionPercent === 'number' && Number.isFinite(body.commissionPercent)
          ? Math.max(0, Math.min(9500, Math.round(body.commissionPercent * 100)))
          : typeof body.commissionBps === 'number' && Number.isFinite(body.commissionBps)
            ? Math.max(0, Math.min(9500, Math.round(body.commissionBps)))
            : Number(existing.commissionBps ?? CANONICAL_FD53_MEGA_DEFAULTS.commissionBps);

      const nextDefaultKyc = Math.max(
        1000,
        Number(body.defaultKycThresholdNgn ?? existing.defaultKycThresholdNgn ?? DEFAULT_KYC_THRESHOLD_NGN)
      );

      const existingRules =
        (existing.countryRules as Record<string, Partial<CountryRule>> | undefined) || {};
      const nextRules: Record<string, CountryRule> = {};
      for (const [k, v] of Object.entries(existingRules)) {
        nextRules[k.toUpperCase()] = resolveCountryRuleFromMap(k, { [k]: v }, nextDefaultKyc);
      }
      if (body.countryRules && typeof body.countryRules === 'object') {
        for (const [rawCode, patchVal] of Object.entries(
          body.countryRules as Record<string, Partial<CountryRule>>
        )) {
          const code = rawCode.trim().toUpperCase();
          if (!isValidIsoCountryCode(code)) continue;
          const prevRule = nextRules[code] || resolveCountryRuleFromMap(code, null, nextDefaultKyc);
          nextRules[code] = resolveCountryRuleFromMap(
            code,
            { [code]: { ...prevRule, ...patchVal, updatedAt: new Date().toISOString() } },
            nextDefaultKyc
          );
        }
      }

      const adOwnerShareBps =
        typeof body.adOwnerShareBps === 'number'
          ? Math.max(0, Math.min(10000, Math.round(body.adOwnerShareBps)))
          : Number(existing.adOwnerShareBps ?? 7000);
      const adPlatformShareBps =
        typeof body.adPlatformShareBps === 'number'
          ? Math.max(0, Math.min(10000 - adOwnerShareBps, Math.round(body.adPlatformShareBps)))
          : Math.max(0, 10000 - adOwnerShareBps);

      await setDoc(
        cfgRef,
        {
          configId: 'global',
          canonicalBaseCurrency: 'NGN',
          commissionBps: nextCommissionBps,
          reservationTimeoutSec: Math.max(
            60,
            Math.min(3600, Number(body.reservationTimeoutSec ?? existing.reservationTimeoutSec ?? 300))
          ),
          maxReservationsPerUser: Math.max(
            1,
            Math.min(100, Number(body.maxReservationsPerUser ?? existing.maxReservationsPerUser ?? 20))
          ),
          defaultKycThresholdNgn: nextDefaultKyc,
          megaFirstPrizeNgn: Math.max(
            1000,
            Number(body.megaFirstPrizeNgn ?? existing.megaFirstPrizeNgn ?? CANONICAL_FD53_MEGA_DEFAULTS.megaFirstPrizeNgn)
          ),
          megaSecondPrizeNgn: Math.max(
            1000,
            Number(body.megaSecondPrizeNgn ?? existing.megaSecondPrizeNgn ?? CANONICAL_FD53_MEGA_DEFAULTS.megaSecondPrizeNgn)
          ),
          lexusVariant: String(
            body.lexusVariant ?? existing.lexusVariant ?? CANONICAL_FD53_MEGA_DEFAULTS.lexusVariant
          ).slice(0, 160),
          lexusCondition: String(
            body.lexusCondition ?? existing.lexusCondition ?? CANONICAL_FD53_MEGA_DEFAULTS.lexusCondition
          ).slice(0, 300),
          lexusMileage: String(
            body.lexusMileage ?? existing.lexusMileage ?? CANONICAL_FD53_MEGA_DEFAULTS.lexusMileage
          ).slice(0, 120),
          lexusInspection: String(
            body.lexusInspection ?? existing.lexusInspection ?? CANONICAL_FD53_MEGA_DEFAULTS.lexusInspection
          ).slice(0, 300),
          lexusVin: String(
            body.lexusVin ?? existing.lexusVin ?? CANONICAL_FD53_MEGA_DEFAULTS.lexusVin
          ).slice(0, 64),
          lexusMarketValueNgn: Math.max(
            0,
            Number(body.lexusMarketValueNgn ?? existing.lexusMarketValueNgn ?? CANONICAL_FD53_MEGA_DEFAULTS.lexusMarketValueNgn)
          ),
          adOwnerShareBps,
          adPlatformShareBps,
          adPlacementRules: String(
            body.adPlacementRules ??
              existing.adPlacementRules ??
              'Home banner + card detail footer (max 1 sponsored slot per view)'
          ).slice(0, 2000),
          estimatedCpmNgn: Math.max(0, Number(body.estimatedCpmNgn ?? existing.estimatedCpmNgn ?? 1500)),
          estimatedCpcNgn: Math.max(0, Number(body.estimatedCpcNgn ?? existing.estimatedCpcNgn ?? 35)),
          countryRules: nextRules,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      await appendAuditLog(ctx.user.id, 'platform_config_updated', {
        commissionBps: nextCommissionBps,
        adOwnerShareBps,
        adPlatformShareBps,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'platform_config/global');
    }
    return { ok: true } as unknown as T;
  }

  if (path === '/owner/ads' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_ads');
    const adId = safeId('ad');
    const mediaType = ['banner', 'interstitial', 'sponsored_card', 'native'].includes(String(body.mediaType || ''))
      ? String(body.mediaType)
      : 'banner';
    const networkType = ['direct', 'adsense', 'admob', 'sponsor'].includes(String(body.networkType || ''))
      ? String(body.networkType)
      : 'direct';
    const revenueNgn = Math.max(0, Number(body.revenueNgn || 0));
    try {
      await setDoc(doc(db, 'ads', adId), {
        adId,
        title: String(body.title || 'Sponsored').slice(0, 160),
        body: String(body.body || '').slice(0, 500),
        imageUrl: String(body.mediaUrl || body.imageUrl || ''),
        targetUrl: String(body.destinationUrl || body.targetUrl || ''),
        mediaType,
        networkType,
        revenueNgn,
        status: 'active',
        impressions: 0,
        clicks: 0,
        createdAt: serverTimestamp(),
      });
      await appendAuditLog(ctx.user.id, 'ad_created', { adId, mediaType, networkType, revenueNgn });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `ads/${adId}`);
    }
    return { ok: true, ad: { id: adId } } as unknown as T;
  }

  const ownerAdPatchMatch = path.match(/^\/owner\/ads\/([^/]+)$/);
  if (ownerAdPatchMatch && method === 'PATCH') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_ads');
    const adId = decodeURIComponent(ownerAdPatchMatch[1]);
    try {
      const snap = await getDoc(doc(db, 'ads', adId));
      if (!snap.exists()) throw new FirebaseApiError('Ad not found', 404, 'not_found');
      const existing = snap.data();
      await updateDoc(doc(db, 'ads', adId), {
        title: String(body.title ?? existing.title).slice(0, 160),
        ...(body.mediaType && ['banner', 'interstitial', 'sponsored_card', 'native'].includes(String(body.mediaType))
          ? { mediaType: String(body.mediaType) }
          : {}),
        ...(body.networkType && ['direct', 'adsense', 'admob', 'sponsor'].includes(String(body.networkType))
          ? { networkType: String(body.networkType) }
          : {}),
        ...(body.revenueNgn !== undefined ? { revenueNgn: Math.max(0, Number(body.revenueNgn)) } : {}),
        ...(body.status === 'active' || body.status === 'archived' ? { status: String(body.status) } : {}),
      });
      await appendAuditLog(ctx.user.id, 'ad_updated', { adId });
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `ads/${adId}`);
    }
    return { ok: true } as unknown as T;
  }

  const ownerAdArchiveMatch = path.match(/^\/owner\/ads\/([^/]+)\/archive$/);
  if (ownerAdArchiveMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_ads');
    const adId = decodeURIComponent(ownerAdArchiveMatch[1]);
    try {
      const snap = await getDoc(doc(db, 'ads', adId));
      if (!snap.exists()) throw new FirebaseApiError('Ad not found', 404, 'not_found');
      const nextStatus = snap.data().status === 'archived' ? 'active' : 'archived';
      await updateDoc(doc(db, 'ads', adId), { status: nextStatus });
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `ads/${adId}`);
    }
    return { ok: true } as unknown as T;
  }

  if (path === '/owner/prizes' && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_cards');
    const prizeId = safeId('prize');
    const images = Array.isArray(body.images) ? (body.images as PrizeImageItem[]).slice(0, 16) : [];
    const primaryUrl =
      (typeof body.imageUrl === 'string' && body.imageUrl.trim()) ||
      images.find((i) => i.isPrimary)?.imageUrl ||
      images[0]?.imageUrl ||
      null;
    try {
      await setDoc(doc(db, 'prize_library', prizeId), {
        prizeId,
        prizeName: String(body.prizeName || 'Prize').slice(0, 160),
        prizeCategory: String(body.prizeCategory || 'General').slice(0, 64),
        prizeType: String(body.prizeType || 'custom').slice(0, 32),
        estimatedValueNgn: Math.max(0, Number(body.estimatedValueNgn ?? body.estimatedValue ?? 0)),
        currency: String(body.currency || 'NGN').slice(0, 8).toUpperCase(),
        description: String(body.description || '').slice(0, 1000),
        imageUrl: primaryUrl ? String(primaryUrl).slice(0, 1000) : null,
        imageSource: body.imageSource ? String(body.imageSource).slice(0, 32) : 'upload',
        images,
        carAttrs: (body.carAttrs as Record<string, unknown> | undefined) || null,
        status: 'active',
        createdBy: ctx.user.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `prize_library/${prizeId}`);
    }
    return { ok: true, prizeId } as unknown as T;
  }

  const ownerPrizeMatch = path.match(/^\/owner\/prizes\/([^/]+)$/);
  if (ownerPrizeMatch && method === 'PATCH') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_cards');
    const prizeId = decodeURIComponent(ownerPrizeMatch[1]);
    try {
      const snap = await getDoc(doc(db, 'prize_library', prizeId));
      if (!snap.exists()) throw new FirebaseApiError('Prize not found', 404, 'not_found');
      const existing = snap.data();
      const images = Array.isArray(body.images)
        ? (body.images as PrizeImageItem[]).slice(0, 16)
        : (existing.images as PrizeImageItem[] | undefined) || [];
      const primaryUrl =
        (typeof body.imageUrl === 'string' && body.imageUrl.trim()) ||
        images.find((i) => i.isPrimary)?.imageUrl ||
        images[0]?.imageUrl ||
        existing.imageUrl ||
        null;
      await updateDoc(doc(db, 'prize_library', prizeId), {
        prizeName: String(body.prizeName ?? existing.prizeName).slice(0, 160),
        prizeCategory: String(body.prizeCategory ?? existing.prizeCategory ?? 'General').slice(0, 64),
        prizeType: String(body.prizeType ?? existing.prizeType ?? 'custom').slice(0, 32),
        estimatedValueNgn: Math.max(
          0,
          Number(body.estimatedValueNgn ?? body.estimatedValue ?? existing.estimatedValueNgn ?? 0)
        ),
        currency: String(body.currency ?? existing.currency ?? 'NGN').slice(0, 8).toUpperCase(),
        description: String(body.description ?? existing.description ?? '').slice(0, 1000),
        imageUrl: primaryUrl ? String(primaryUrl).slice(0, 1000) : null,
        imageSource: String(body.imageSource ?? existing.imageSource ?? 'upload').slice(0, 32),
        images,
        carAttrs: (body.carAttrs as Record<string, unknown> | undefined) ?? existing.carAttrs ?? null,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `prize_library/${prizeId}`);
    }
    return { ok: true } as unknown as T;
  }

  const ownerPrizeActionMatch = path.match(/^\/owner\/prizes\/([^/]+)\/(duplicate|archive)$/);
  if (ownerPrizeActionMatch && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_cards');
    const prizeId = decodeURIComponent(ownerPrizeActionMatch[1]);
    const action = ownerPrizeActionMatch[2];
    try {
      const snap = await getDoc(doc(db, 'prize_library', prizeId));
      if (!snap.exists()) throw new FirebaseApiError('Prize not found', 404, 'not_found');
      const existing = snap.data();
      if (action === 'archive') {
        const nextStatus = existing.status === 'archived' ? 'active' : 'archived';
        await updateDoc(doc(db, 'prize_library', prizeId), {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
        return { ok: true, status: nextStatus } as unknown as T;
      }
      const newId = safeId('prize');
      await setDoc(doc(db, 'prize_library', newId), {
        ...existing,
        prizeId: newId,
        prizeName: `${existing.prizeName} (Copy)`.slice(0, 160),
        status: 'active',
        createdBy: ctx.user.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { ok: true, prizeId: newId } as unknown as T;
    } catch (err) {
      if (err instanceof FirebaseApiError) throw err;
      handleFirestoreError(err, OperationType.WRITE, `prize_library/${prizeId}`);
    }
  }

  // Support ticket reply from Owner/Staff
  const ownerTicketPatchMatch = path.match(/^\/owner\/support\/tickets\/([^/]+)$/);
  if (ownerTicketPatchMatch && method === 'PATCH') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_support');
    const ticketId = decodeURIComponent(ownerTicketPatchMatch[1]);
    const nextStatus = String(body.status || 'answered');
    const replyText = typeof body.reply === 'string' ? body.reply.trim() : '';
    try {
      if (replyText) {
        const messageId = safeId('tmsg');
        await setDoc(doc(db, 'support_tickets', ticketId, 'messages', messageId), {
          messageId,
          ticketId,
          senderUserId: ctx.user.id,
          senderRole: ctx.user.role,
          body: replyText.slice(0, 2000),
          attachmentUrl: null,
          createdAt: serverTimestamp(),
        });
      }
      await updateDoc(doc(db, 'support_tickets', ticketId), {
        status: ['open', 'answered', 'closed'].includes(nextStatus) ? nextStatus : 'answered',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `support_tickets/${ticketId}`);
    }
    return { ok: true } as unknown as T;
  }

  // Fallback for minor non-critical dashboard endpoints when switching to Firebase mode
  if (path.startsWith('/owner/users/') && path.endsWith('/message') && method === 'POST') {
    const ctx = await resolveCurrentUserContext();
    requireStaffPermission(ctx, 'manage_users');
    const targetId = path.split('/')[3];
    const messageId = safeId('dm');
    try {
      await setDoc(doc(db, 'direct_messages', messageId), {
        messageId,
        senderUserId: ctx.user.id,
        senderUsername: ctx.user.username,
        recipientUserId: targetId,
        recipientUsername: 'Player',
        body: `${body.subject ? `[${body.subject}] ` : ''}${String(body.body || '')}`.slice(0, 2000),
        isRead: false,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `direct_messages/${messageId}`);
    }
    return { ok: true } as unknown as T;
  }

  // Default graceful envelope for unimplemented secondary admin actions
  return { ok: true } as unknown as T;
}
