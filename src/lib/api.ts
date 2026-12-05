import {
  extractBackendErrorInfo,
  isHtmlLikeResponse,
  logDiagnosticOnce,
  sanitizeRawSnippet,
} from './authContract';
import { isFirebaseBackend } from './backendConfig';
import {
  checkFirebaseReadiness,
  firebaseApiRequest,
  FirebaseApiError,
  refreshFirebaseToken,
} from './firebaseBackendProvider';
import { getFirebaseIdToken } from './firebaseClient';
import type { User } from '../types/nyvora';

const TOKEN_KEY = 'nyvora_web_token';
const REFRESH_TOKEN_KEY = 'nyvora_refresh_token';
const ONBOARDING_SEEN_KEY = 'nyvora_onboarding_seen';
const ACTIVE_PROFILE_KEY = 'nyvora_active_profile';
const CACHED_USER_KEY = 'nyvora_cached_user';
const DEVICE_ACCOUNTS_KEY = 'nyvora_device_accounts_v1';
const KNOWN_ACCOUNT_KEY = 'nyvora_known_account';
const COUNTRY_KEY = 'nyvora_country_code';
const CURRENCY_KEY = 'nyvora_currency_code';

export interface StoredAccountSession {
  userId: string;
  email: string;
  username: string;
  role: User['role'];
  avatarEmoji: string;
  token: string;
  refreshToken?: string | null;
  activeProfileId?: string | null;
  userSnapshot: User;
  signedIn: boolean;
  lastActiveAt: string;
}

let memoryToken: string | null = null;
let memoryRefreshToken: string | null = null;
let memoryActiveProfile: string | null = null;
let memoryCountry: string | null = null;
let memoryCurrency: string | null = null;
let currentScreenName = 'app';

// Rate-limit protection: GET request deduplication, short-TTL read cache, cooldown + backoff
const pendingGetRequests = new Map<string, Promise<unknown>>();
const responseGetCache = new Map<string, { expiresAtMs: number; data: unknown }>();
let clientRateLimitUntilMs = 0;
let consecutiveRateLimits = 0;
let lastRateLimitNoticeMs = 0;
let pendingRefreshPromise: Promise<string | null> | null = null;

export class ApiRequestError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly isFormatError: boolean;
  public readonly rawSnippet?: string;
  public readonly suppressNotice: boolean;

  constructor(params: {
    message: string;
    status: number;
    code?: string;
    isFormatError?: boolean;
    rawSnippet?: string;
    suppressNotice?: boolean;
  }) {
    super(params.message);
    this.name = 'ApiRequestError';
    this.status = params.status;
    this.code = params.code || `http_${params.status || 500}`;
    this.isFormatError = Boolean(params.isFormatError);
    this.rawSnippet = params.rawSnippet;
    this.suppressNotice = Boolean(params.suppressNotice);
  }
}

export function isBackendSleepingError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof ApiRequestError) {
    if (err.isFormatError) return true;
    if (err.status === 502 || err.status === 503 || err.status === 504 || err.status === 0) {
      return true;
    }
    const code = err.code.toUpperCase();
    if (
      code === 'SANDBOX_NOT_RUNNING' ||
      code === 'FD53_STARTING' ||
      code === 'FD53_TIMEOUT' ||
      code === 'FD53_UNREACHABLE' ||
      code === 'REQUEST_TIMEOUT' ||
      code === 'NETWORK_ERROR' ||
      code === 'UPSTREAM_STARTING' ||
      code === 'UPSTREAM_UNAVAILABLE' ||
      code === 'UPSTREAM_HTML_RESPONSE'
    ) {
      return true;
    }
    const msg = err.message.toLowerCase();
    return (
      msg.includes('sandbox is not running') ||
      msg.includes('state: stopped') ||
      msg.includes('starting server') ||
      msg.includes('services are starting') ||
      msg.includes('timed out') ||
      msg.includes('unable to reach') ||
      msg.includes('network error')
    );
  }
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('sandbox_not_running') ||
    msg.includes('sandbox is not running') ||
    msg.includes('state: stopped') ||
    msg.includes('starting server') ||
    msg.includes('services are starting') ||
    msg.includes('failed to fetch') ||
    msg.includes('timed out') ||
    msg.includes('503')
  );
}

export function setCurrentScreenName(screen: string) {
  currentScreenName = screen || 'app';
}

export function getCurrentScreenName(): string {
  return currentScreenName;
}

export function invalidateApiCache(prefix?: string) {
  if (!prefix) {
    responseGetCache.clear();
    pendingGetRequests.clear();
    return;
  }
  for (const key of responseGetCache.keys()) {
    if (key.includes(prefix)) {
      responseGetCache.delete(key);
    }
  }
  for (const key of pendingGetRequests.keys()) {
    if (key.includes(prefix)) {
      pendingGetRequests.delete(key);
    }
  }
}

export function getRateLimitRemainingSec(): number {
  const diff = clientRateLimitUntilMs - Date.now();
  return diff > 0 ? Math.ceil(diff / 1000) : 0;
}

export function shouldShowRateLimitNotice(): boolean {
  const now = Date.now();
  if (now - lastRateLimitNoticeMs < 15_000) {
    return false;
  }
  lastRateLimitNoticeMs = now;
  return true;
}

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY) ?? memoryToken;
  } catch {
    return memoryToken;
  }
}

export function setStoredToken(token: string | null) {
  memoryToken = token;
  invalidateApiCache();
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // fallback to in-memory token when storage is restricted in iframe
  }
}

export function getStoredRefreshToken(): string | null {
  try {
    return window.localStorage.getItem(REFRESH_TOKEN_KEY) ?? memoryRefreshToken;
  } catch {
    return memoryRefreshToken;
  }
}

export function setStoredRefreshToken(refreshToken: string | null) {
  memoryRefreshToken = refreshToken;
  try {
    if (refreshToken) {
      window.localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
    } else {
      window.localStorage.removeItem(REFRESH_TOKEN_KEY);
    }
  } catch {
    // fallback to in-memory refresh token
  }
}

export function getOnboardingSeen(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function setOnboardingSeen(seen = true) {
  try {
    if (seen) {
      window.localStorage.setItem(ONBOARDING_SEEN_KEY, '1');
    } else {
      window.localStorage.removeItem(ONBOARDING_SEEN_KEY);
    }
  } catch {
    // ignore storage restrictions
  }
}

export function getStoredActiveProfileId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_PROFILE_KEY) ?? memoryActiveProfile;
  } catch {
    return memoryActiveProfile;
  }
}

export function setStoredActiveProfileId(profileId: string | null) {
  memoryActiveProfile = profileId;
  invalidateApiCache();
  try {
    if (profileId) {
      window.localStorage.setItem(ACTIVE_PROFILE_KEY, profileId);
    } else {
      window.localStorage.removeItem(ACTIVE_PROFILE_KEY);
    }
  } catch {
    // ignore storage restrictions
  }
}

export function getCachedUser(): User | null {
  try {
    const raw = window.localStorage.getItem(CACHED_USER_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

export function setCachedUser(user: User | null) {
  try {
    if (user) {
      window.localStorage.setItem(CACHED_USER_KEY, JSON.stringify(user));
    } else {
      window.localStorage.removeItem(CACHED_USER_KEY);
    }
  } catch {
    // ignore storage restrictions
  }
}

export function getStoredAccounts(): StoredAccountSession[] {
  try {
    const raw = window.localStorage.getItem(DEVICE_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is StoredAccountSession =>
          Boolean(item && typeof item === 'object' && typeof item.userId === 'string' && typeof item.email === 'string')
      )
      .sort((a, b) => Date.parse(b.lastActiveAt || '0') - Date.parse(a.lastActiveAt || '0'));
  } catch {
    return [];
  }
}

function saveStoredAccounts(accounts: StoredAccountSession[]) {
  try {
    window.localStorage.setItem(DEVICE_ACCOUNTS_KEY, JSON.stringify(accounts));
    if (accounts.length > 0) {
      window.localStorage.setItem(KNOWN_ACCOUNT_KEY, '1');
    }
  } catch {
    // ignore storage restrictions
  }
}

export function setKnownDeviceAccount(known = true) {
  try {
    if (known) {
      window.localStorage.setItem(KNOWN_ACCOUNT_KEY, '1');
    } else {
      window.localStorage.removeItem(KNOWN_ACCOUNT_KEY);
    }
  } catch {
    // ignore
  }
}

export function hasKnownDeviceAccount(): boolean {
  try {
    if (window.localStorage.getItem(KNOWN_ACCOUNT_KEY) === '1') return true;
  } catch {
    // ignore
  }
  return getStoredAccounts().length > 0 || Boolean(getCachedUser());
}

export function upsertStoredAccountSession(params: {
  user: User;
  token: string;
  refreshToken?: string | null;
  activeProfileId?: string | null;
  signedIn?: boolean;
}): StoredAccountSession[] {
  const accounts = getStoredAccounts();
  const normalizedEmail = (params.user.email || '').trim().toLowerCase();
  const now = new Date().toISOString();
  const existingIdx = accounts.findIndex(
    (a) =>
      a.userId === params.user.id ||
      (normalizedEmail && a.email.trim().toLowerCase() === normalizedEmail)
  );
  const existing = existingIdx >= 0 ? accounts[existingIdx] : null;
  const entry: StoredAccountSession = {
    userId: params.user.id,
    email: params.user.email,
    username: params.user.username,
    role: params.user.role,
    avatarEmoji: params.user.avatarEmoji || '✨',
    token: params.token,
    refreshToken: params.refreshToken !== undefined ? params.refreshToken : existing?.refreshToken ?? null,
    activeProfileId:
      params.activeProfileId !== undefined
        ? params.activeProfileId
        : params.user.activeProfileId ?? existing?.activeProfileId ?? null,
    userSnapshot: params.user,
    signedIn: params.signedIn ?? Boolean(params.token),
    lastActiveAt: now,
  };
  const next = accounts.filter((_, idx) => idx !== existingIdx);
  next.unshift(entry);
  saveStoredAccounts(next);
  setKnownDeviceAccount(true);
  return next;
}

export function markStoredAccountSignedOut(userIdOrEmail?: string | null): StoredAccountSession[] {
  const accounts = getStoredAccounts();
  if (accounts.length === 0) return [];
  const targetKey = (userIdOrEmail || '').trim().toLowerCase();
  const cached = getCachedUser();
  const fallbackKey = (cached?.id || cached?.email || '').trim().toLowerCase();
  const key = targetKey || fallbackKey;
  if (!key) return accounts;

  const next = accounts.map((acc) => {
    const matches =
      acc.userId.toLowerCase() === key || acc.email.trim().toLowerCase() === key;
    if (!matches) return acc;
    return {
      ...acc,
      token: '',
      refreshToken: null,
      signedIn: false,
      lastActiveAt: new Date().toISOString(),
    };
  });
  saveStoredAccounts(next);
  return next;
}

export function removeStoredAccount(userId: string): StoredAccountSession[] {
  const next = getStoredAccounts().filter((a) => a.userId !== userId);
  saveStoredAccounts(next);
  if (next.length === 0) {
    setKnownDeviceAccount(false);
  }
  return next;
}

export function activateStoredAccountTokens(account: {
  token: string;
  refreshToken?: string | null;
  activeProfileId?: string | null;
  user?: User | null;
}) {
  setStoredToken(account.token || null);
  setStoredRefreshToken(account.refreshToken || null);
  setStoredActiveProfileId(account.activeProfileId || account.user?.activeProfileId || null);
  if (account.user) {
    setCachedUser(account.user);
  }
}

export function clearAllSessionStorage() {
  setStoredToken(null);
  setStoredRefreshToken(null);
  setStoredActiveProfileId(null);
  setCachedUser(null);
}

export function getStoredLocale(): { countryCode: string | null; currencyCode: string | null } {
  try {
    return {
      countryCode: memoryCountry ?? window.localStorage.getItem(COUNTRY_KEY),
      currencyCode: memoryCurrency ?? window.localStorage.getItem(CURRENCY_KEY),
    };
  } catch {
    return { countryCode: memoryCountry, currencyCode: memoryCurrency };
  }
}

export function setStoredLocale(countryCode: string | null, currencyCode: string | null) {
  memoryCountry = countryCode;
  memoryCurrency = currencyCode;
  invalidateApiCache();
  try {
    if (countryCode) {
      window.localStorage.setItem(COUNTRY_KEY, countryCode);
    } else {
      window.localStorage.removeItem(COUNTRY_KEY);
    }
    if (currencyCode) {
      window.localStorage.setItem(CURRENCY_KEY, currencyCode);
    } else {
      window.localStorage.removeItem(CURRENCY_KEY);
    }
  } catch {
    // fallback to in-memory preference
  }
}

export function extractApiErrorMessage(payload: unknown, status: number, rawText?: string): string {
  return extractBackendErrorInfo(payload, status, rawText).message;
}

export async function attemptSessionRefresh(): Promise<string | null> {
  if (isFirebaseBackend()) {
    const token = await refreshFirebaseToken();
    if (token) setStoredToken(token);
    return token;
  }
  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) return null;
  if (pendingRefreshPromise) return pendingRefreshPromise;

  pendingRefreshPromise = (async () => {
    try {
      const res = await fetch('api/v1/auth/refresh', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-nyvora-screen': currentScreenName,
        },
        body: JSON.stringify({ refreshToken }),
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok || !json.ok || typeof json.token !== 'string') {
        return null;
      }
      setStoredToken(json.token);
      const nextRefresh = typeof json.refreshToken === 'string' ? json.refreshToken : refreshToken;
      if (typeof json.refreshToken === 'string') {
        setStoredRefreshToken(json.refreshToken);
      }
      if (json.user && typeof json.user === 'object') {
        setCachedUser(json.user as User);
      }
      const activeProf = json.activeProfile as { profileId?: string } | undefined;
      if (activeProf?.profileId) {
        setStoredActiveProfileId(activeProf.profileId);
      }
      if (json.user && typeof json.user === 'object') {
        upsertStoredAccountSession({
          user: json.user as User,
          token: json.token,
          refreshToken: nextRefresh,
          activeProfileId: activeProf?.profileId ?? getStoredActiveProfileId(),
          signedIn: true,
        });
      }
      return json.token;
    } catch {
      return null;
    } finally {
      pendingRefreshPromise = null;
    }
  })();

  return pendingRefreshPromise;
}

function getCacheTtlForPath(path: string): number {
  if (path.startsWith('/config')) return 4000;
  if (path === '/cards' || path.startsWith('/cards?')) return 2500;
  if (path.startsWith('/wallet') || path.startsWith('/notifications') || path.startsWith('/winners')) return 2500;
  if (path.startsWith('/profiles')) return 2500;
  return 0;
}

/**
 * Paths that must always be answered by the Nyvora server, even when the app is
 * built in Firebase mode.
 *
 * Password reset is one of them: FD53 issues and validates the token and Nyvora
 * sends the branded email, so a browser-side Firebase reset never runs.
 */
export function isServerAuthRecoveryPath(rawPath: string): boolean {
  const withoutApiPrefix = rawPath.replace(/^\/api\/v1(?=\/|$)/, '') || '/';
  const pathname = withoutApiPrefix.split('?')[0];
  return pathname === '/auth/forgot-password' || pathname === '/auth/reset-password';
}

export function isFd53PaymentPath(rawPath: string): boolean {
  const withoutApiPrefix = rawPath.replace(/^\/api\/v1(?=\/|$)/, '') || '/';
  const pathname = withoutApiPrefix.split('?')[0];
  return (
    pathname === '/wallet' ||
    pathname === '/wallet/deposit' ||
    pathname === '/wallet/withdraw' ||
    pathname === '/payments/providers' ||
    pathname === '/payments/deposits/initiate' ||
    pathname === '/payments/withdrawals/initiate' ||
    pathname === '/bank/resolve-account' ||
    pathname.startsWith('/payments/intents/') ||
    pathname === '/owner/withdrawals' ||
    pathname === '/owner/withdrawals/request' ||
    /^\/owner\/withdrawals\/[^/]+\/status$/.test(pathname)
  );
}

export function resolvePaymentApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/api/v1')
    ? path
    : `/api/v1${path.startsWith('/') ? '' : '/'}${path}`;
  const rawBase =
    ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_PAYMENT_API_BASE_URL || '')
      .trim()
      .replace(/\/+$/, '');
  if (!rawBase) return normalizedPath;
  const baseOrigin = rawBase.replace(/\/api\/v1$/i, '');
  return `${baseOrigin}${normalizedPath}`;
}

function parseRetryAfterSeconds(status: number, message: string, retryAfterHeader: string | null): number {
  if (retryAfterHeader && /^\d+$/.test(retryAfterHeader.trim())) {
    return Math.min(90, Math.max(3, Number(retryAfterHeader.trim())));
  }
  const match = message.match(/retry\s+in\s+(\d+)\s*s/i);
  if (match?.[1]) {
    return Math.min(90, Math.max(3, Number(match[1])));
  }
  if (status === 429) {
    return Math.min(60, 4 * Math.pow(2, Math.min(3, consecutiveRateLimits)));
  }
  return 10;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & {
    skipCache?: boolean;
    _retriedRefresh?: boolean;
    _coldStartRetries?: number;
    maxColdStartRetries?: number;
    timeoutMs?: number;
  } = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const locale = getStoredLocale();
  const activeProfileId = getStoredActiveProfileId();
  const token = getStoredToken();

  const cachedUserId = getCachedUser()?.id || 'anon';
  const cacheKey = `${method}:${path}:u=${cachedUserId}:c=${locale.countryCode || ''}:cur=${locale.currencyCode || ''}:p=${activeProfileId || ''}:t=${token ? token.slice(-8) : 'anon'}`;

  if (method === 'GET' && !options.skipCache) {
    const cached = responseGetCache.get(cacheKey);
    if (cached && cached.expiresAtMs > Date.now()) {
      return cached.data as T;
    }
    const inflight = pendingGetRequests.get(cacheKey);
    if (inflight) {
      return (await inflight) as T;
    }
  }

  // Cooldown guard if server returned 429 rate_limited recently
  const remainingSec = getRateLimitRemainingSec();
  if (remainingSec > 0 && method === 'GET' && !path.startsWith('/auth/')) {
    const stale = responseGetCache.get(cacheKey);
    if (stale) {
      return stale.data as T;
    }
    throw new ApiRequestError({
      message: `Rate limit cooldown active. Retry in ${remainingSec}s.`,
      status: 429,
      code: 'rate_limited',
      suppressNotice: !shouldShowRateLimitNotice(),
    });
  }

  const runFetch = async (): Promise<T> => {
    const firebaseMode = isFirebaseBackend();
    const useServerPaymentRail = isFd53PaymentPath(path) || isServerAuthRecoveryPath(path);

    if (firebaseMode && !useServerPaymentRail) {
      try {
        const fbHeaders: Record<string, string> = {
          'x-nyvora-screen': currentScreenName,
          ...(options.headers as Record<string, string> | undefined),
        };
        if (locale.countryCode && !fbHeaders['x-nyvora-country']) {
          fbHeaders['x-nyvora-country'] = locale.countryCode;
        }
        if (locale.currencyCode && !fbHeaders['x-nyvora-currency']) {
          fbHeaders['x-nyvora-currency'] = locale.currencyCode;
        }
        if (activeProfileId && !fbHeaders['x-nyvora-profile']) {
          fbHeaders['x-nyvora-profile'] = activeProfileId;
        }
        const fbData = await firebaseApiRequest<T>(path, { ...options, headers: fbHeaders });
        if (method === 'GET') {
          const ttl = getCacheTtlForPath(path);
          if (ttl > 0) {
            responseGetCache.set(cacheKey, { expiresAtMs: Date.now() + ttl, data: fbData });
          }
        } else {
          invalidateApiCache();
        }
        return fbData;
      } catch (err) {
        if (err instanceof FirebaseApiError) {
          throw new ApiRequestError({
            message: err.message,
            status: err.status,
            code: err.code,
          });
        }
        throw new ApiRequestError({
          message: err instanceof Error ? err.message : String(err),
          status: 500,
          code: 'firebase_error',
        });
      }
    }
    const freshToken =
      firebaseMode && useServerPaymentRail
        ? (await getFirebaseIdToken(Boolean(options._retriedRefresh))) || getStoredToken()
        : getStoredToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'x-nyvora-screen': currentScreenName,
      ...(options.headers as Record<string, string> | undefined),
    };
    if (freshToken) {
      headers.Authorization = `Bearer ${freshToken}`;
    }
    if (locale.countryCode && !headers['x-nyvora-country']) {
      headers['x-nyvora-country'] = locale.countryCode;
    }
    if (locale.currencyCode && !headers['x-nyvora-currency']) {
      headers['x-nyvora-currency'] = locale.currencyCode;
    }
    if (activeProfileId && !headers['x-nyvora-profile']) {
      headers['x-nyvora-profile'] = activeProfileId;
    }
    const normalizedPath = path.startsWith('/api/v1') ? path : `/api/v1${path.startsWith('/') ? '' : '/'}${path}`;
    const url = useServerPaymentRail ? resolvePaymentApiUrl(normalizedPath) : normalizedPath;
    const timeoutMs = Math.max(3000, Math.min(60_000, options.timeoutMs ?? 20_000));
    const timeoutController = new AbortController();
    let timedOut = false;
    const externalSignal = options.signal;
    const onExternalAbort = () => timeoutController.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        timeoutController.abort();
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }
    const timer = setTimeout(() => {
      timedOut = true;
      timeoutController.abort();
    }, timeoutMs);

    let res: Response;
    let rawText = '';
    try {
      res = await fetch(url, {
        ...options,
        cache: 'no-store',
        headers,
        signal: timeoutController.signal,
      });
      rawText = await res.text();
    } catch (err) {
      if (timedOut) {
        throw new ApiRequestError({
          message: `Request to ${path} timed out after ${Math.round(timeoutMs / 1000)}s. Please try again.`,
          status: 504,
          code: 'request_timeout',
        });
      }
      throw new ApiRequestError({
        message: err instanceof Error ? err.message : 'Network error reaching Nyvora API.',
        status: 0,
        code: 'network_error',
      });
    } finally {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
    let data: unknown = {};
    let parsedAsJson = true;

    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        parsedAsJson = false;
        data = rawText;
      }
    }

    if (!parsedAsJson) {
      const htmlDetected =
        isHtmlLikeResponse(rawText) ||
        /starting server/i.test(rawText) ||
        /<title>\s*starting/i.test(rawText);

      const coldRetries = options._coldStartRetries ?? 0;
      const maxColdRetries = options.maxColdStartRetries ?? 10;
      if (htmlDetected && coldRetries < maxColdRetries) {
        const delayMs = Math.min(2500, 1100 + coldRetries * 250);
        await new Promise((r) => setTimeout(r, delayMs));
        return apiRequest<T>(path, {
          ...options,
          _coldStartRetries: coldRetries + 1,
          skipCache: true,
        });
      }

      const snippet = sanitizeRawSnippet(rawText);
      logDiagnosticOnce(`API:${path}`, snippet);
      const errInfo = extractBackendErrorInfo(rawText, res.status, rawText);

      throw new ApiRequestError({
        message: htmlDetected
          ? `Server is starting up. Please wait a moment and try again.`
          : errInfo.message,
        status: res.status || 502,
        code: errInfo.code,
        isFormatError: true,
        rawSnippet: snippet,
      });
    }

    // Attempt transparent session refresh once on 401 before failing
    if (
      res.status === 401 &&
      !options._retriedRefresh &&
      !path.startsWith('/auth/login') &&
      !path.startsWith('/auth/signup') &&
      !path.startsWith('/auth/register') &&
      !path.startsWith('/auth/refresh') &&
      (firebaseMode || getStoredRefreshToken())
    ) {
      const refreshedToken = await attemptSessionRefresh();
      if (refreshedToken) {
        return apiRequest<T>(path, { ...options, _retriedRefresh: true, skipCache: true });
      }
    }

    const isFailedEnvelope =
      !res.ok ||
      (data &&
        typeof data === 'object' &&
        ((data as Record<string, unknown>).ok === false ||
          (data as Record<string, unknown>).success === false));

    if (isFailedEnvelope) {
      const errInfo = extractBackendErrorInfo(data, res.status, rawText);
      if (res.status === 429 || errInfo.code === 'rate_limited' || errInfo.code === 'rate_limit_exceeded') {
        const retrySec = parseRetryAfterSeconds(res.status, errInfo.message, res.headers.get('retry-after'));
        consecutiveRateLimits += 1;
        clientRateLimitUntilMs = Date.now() + retrySec * 1000;
        console.warn(`[Nyvora Traffic] 429 rate limited on ${method} ${path} from screen "${currentScreenName}". Backing off ${retrySec}s.`);
        throw new ApiRequestError({
          message: errInfo.message,
          status: 429,
          code: errInfo.code,
          suppressNotice: !shouldShowRateLimitNotice(),
        });
      }
      throw new ApiRequestError({
        message: errInfo.message,
        status: res.status || 400,
        code: errInfo.code,
        isFormatError: errInfo.isFormatError,
        rawSnippet: errInfo.rawSnippet,
      });
    }

    consecutiveRateLimits = 0;
    if (method === 'GET') {
      const ttl = getCacheTtlForPath(path);
      if (ttl > 0) {
        responseGetCache.set(cacheKey, { expiresAtMs: Date.now() + ttl, data });
      }
    } else {
      // Any mutation clears read caches so UI stays consistent cleanly
      invalidateApiCache();
    }

    return data as T;
  };

  if (method === 'GET' && !options.skipCache) {
    const promise = runFetch().finally(() => {
      pendingGetRequests.delete(cacheKey);
    });
    pendingGetRequests.set(cacheKey, promise);
    return promise;
  }

  return runFetch();
}

export async function checkBackendReadiness(timeoutMs = 5000): Promise<{
  ready: boolean;
  sleeping: boolean;
}> {
  if (isFirebaseBackend()) {
    return checkFirebaseReadiness();
  }
  try {
    const res = await apiRequest<{
      ok?: boolean;
      status?: string;
      fd53Sleeping?: boolean;
    }>('/readyz', {
      skipCache: true,
      timeoutMs,
      maxColdStartRetries: 0,
    });
    if (res?.ok === true || res?.status === 'ready') {
      return { ready: true, sleeping: false };
    }
    return {
      ready: false,
      sleeping: Boolean(res?.fd53Sleeping || res?.status === 'starting' || !res?.ok),
    };
  } catch (err) {
    return {
      ready: false,
      sleeping: isBackendSleepingError(err),
    };
  }
}

export function generateIdempotencyKey(prefix = 'nyv'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}
