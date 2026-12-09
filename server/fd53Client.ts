import crypto from 'crypto';
import { getActiveFd53Config, reloadFd53EnvFromFiles } from './fd53SystemCheck.ts';
import {
  isHtmlLikeResponse,
  logDiagnosticOnce,
  sanitizeRawSnippet,
} from '../src/lib/authContract.ts';

export const FD53_BASE_URL = (
  process.env.FD53_BASE_URL || 'https://sparkly-tips-kick.freebuff.dev/v1'
).replace(/\/+$/, '');

const revokedKeyHashes = new Set<string>();

export function getFd53ApiKey(): string {
  reloadFd53EnvFromFiles();
  return getActiveFd53Config().apiKey;
}

export function hashKey(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex');
}

export function maskKey(key: string): string {
  if (!key) return '';
  if (key.length <= 16) return `${key.slice(0, 4)}...${key.slice(-2)}`;
  return `${key.slice(0, 14)}...${key.slice(-4)}`;
}

export function clearRevokedKeyHash(key: string): void {
  if (key) revokedKeyHashes.delete(hashKey(key));
}

export interface Fd53Response<T = Record<string, unknown>> {
  status: number;
  ok: boolean;
  data: T & {
    ok?: boolean;
    error?: { code?: string; message?: string; [k: string]: unknown };
    data?: unknown;
  };
  rawText?: string;
}

export interface Fd53RawRow {
  id?: string;
  _id?: string;
  data?: Record<string, unknown>;
  ownerId?: string | null;
  createdAt?: number | string;
  [key: string]: unknown;
}

export type Fd53Row = Record<string, unknown> & { id: string; _id: string };

export function unwrapFd53Row(raw: Fd53RawRow): Fd53Row {
  const nestedDataObj =
    raw.data && typeof raw.data === 'object' ? (raw.data as Record<string, unknown>) : null;
  const rowSource =
    !raw.id && !raw._id && raw.row && typeof raw.row === 'object'
      ? (raw.row as Fd53RawRow)
      : !raw.id && !raw._id && nestedDataObj?.row && typeof nestedDataObj.row === 'object'
        ? (nestedDataObj.row as Fd53RawRow)
        : raw;
  const nested =
    rowSource.data && typeof rowSource.data === 'object'
      ? (rowSource.data as Record<string, unknown>)
      : {};
  const id = String(rowSource.id || rowSource._id || '');
  return {
    ...rowSource,
    ...nested,
    id,
    _id: id,
  };
}

interface TableCacheEntry {
  expiresAtMs: number;
  maxRowsFetched: number;
  complete: boolean;
  value: { ok: boolean; status: number; items: Fd53Row[]; raw: Record<string, unknown> };
}

const tableCache = new Map<string, TableCacheEntry>();
const inFlightTableQueries = new Map<
  string,
  Promise<{ ok: boolean; status: number; items: Fd53Row[]; raw: Record<string, unknown> }>
>();
const inFlightGetCalls = new Map<string, Promise<Fd53Response<Record<string, unknown>>>>();
const authMeCache = new Map<string, { expiresAtMs: number; res: Fd53Response<Record<string, unknown>> }>();
let upstreamRateLimitUntilMs = 0;
let lastRateLimitLogAtMs = 0;

// Bounded outbound concurrency queue to prevent 25+ parallel FD53 requests triggering 429 burst limits
const FD53_MAX_CONCURRENT = 6;
const FD53_DEFAULT_TIMEOUT_MS = 10_000;
let activeFd53Requests = 0;
const fd53WaitQueue: Array<() => void> = [];

async function withFd53ConcurrencyLimit<T>(fn: () => Promise<T>): Promise<T> {
  if (activeFd53Requests >= FD53_MAX_CONCURRENT) {
    await new Promise<void>((resolve) => fd53WaitQueue.push(resolve));
  }
  activeFd53Requests++;
  try {
    return await fn();
  } finally {
    activeFd53Requests = Math.max(0, activeFd53Requests - 1);
    const next = fd53WaitQueue.shift();
    if (next) next();
  }
}

function getTableCacheTtlMs(table: string): number {
  switch (table) {
    case 'platform_config':
    case 'fx_rates':
    case 'fx_rate_history':
    case 'game_cards':
    case 'draws':
    case 'draw_events':
    case 'users':
    case 'player_profiles':
    case 'google_identities':
    case 'game_types':
    case 'work_modules':
    case 'game_configs':
    case 'prize_library':
      return 8000;
    case 'purchases':
    case 'slot_reservations':
    case 'mega_reservations':
    case 'mega_card_counters':
    case 'ledger_entries':
    case 'wallet_transactions':
    case 'notifications':
    case 'user_preferences':
    case 'user_sessions':
    case 'user_roles':
    case 'user_bans':
    case 'support_tickets':
    case 'support_messages':
    case 'support_attachments':
    case 'announcements':
    case 'ads':
    case 'ad_submissions':
    case 'ad_media':
    case 'owner_withdrawals':
      return 3000;
    default:
      return 5000;
  }
}

export function invalidateFd53TableCache(table?: string): void {
  if (!table) {
    tableCache.clear();
    return;
  }
  const prefix = `${table}::`;
  for (const key of tableCache.keys()) {
    if (key.startsWith(prefix)) {
      tableCache.delete(key);
    }
  }
}

export function getUpstreamRateLimitRemainingSec(): number {
  const diff = upstreamRateLimitUntilMs - Date.now();
  return diff > 0 ? Math.ceil(diff / 1000) : 0;
}

function parseRetrySeconds(res: Response, text: string, json: Record<string, unknown>): number {
  const headerRetry = res.headers.get('retry-after');
  if (headerRetry && /^\d+$/.test(headerRetry.trim())) {
    return Math.min(120, Math.max(2, Number(headerRetry.trim())));
  }
  const errMsg = String(
    (json.error as { message?: string } | undefined)?.message || json.message || text || ''
  );
  const match = errMsg.match(/retry\s+in\s+(\d+)\s*s/i);
  if (match?.[1]) {
    return Math.min(120, Math.max(2, Number(match[1])));
  }
  return 15;
}

export function isFd53SleepingError(
  upstream:
    | {
        status?: number;
        ok?: boolean;
        data?: Record<string, unknown>;
        raw?: Record<string, unknown>;
        rawText?: string;
      }
    | null
    | undefined
): boolean {
  if (!upstream) return true;
  if (upstream.ok) return false;
  const status = Number(upstream.status || 0);
  if (status === 502 || status === 503 || status === 504 || status === 0) return true;
  const payload = (upstream.data || upstream.raw || {}) as Record<string, unknown>;
  const errObj =
    payload.error && typeof payload.error === 'object'
      ? (payload.error as Record<string, unknown>)
      : null;
  const code = String(errObj?.code || payload.code || '').toUpperCase();
  const msg = String(
    errObj?.message || payload.message || upstream.rawText || ''
  ).toLowerCase();
  if (
    code === 'SANDBOX_NOT_RUNNING' ||
    code === 'FD53_TIMEOUT' ||
    code === 'FD53_UNREACHABLE' ||
    code === 'UPSTREAM_STARTING' ||
    code === 'UPSTREAM_UNAVAILABLE' ||
    code === 'UPSTREAM_HTML_RESPONSE'
  ) {
    return true;
  }
  return (
    msg.includes('sandbox is not running') ||
    msg.includes('state: stopped') ||
    msg.includes('starting server') ||
    msg.includes('service unavailable') ||
    msg.includes('timed out')
  );
}

export async function callFd53<T = Record<string, unknown>>(
  endpointPath: string,
  options: {
    method?: string;
    body?: unknown;
    bearerToken?: string;
    allowHealthNoKey?: boolean;
    screenSource?: string;
    timeoutMs?: number;
  } = {}
): Promise<Fd53Response<T>> {
  const url = `${FD53_BASE_URL}${endpointPath}`;
  const method = (options.method || 'GET').toUpperCase();
  const apiKey = getFd53ApiKey();
  const keyHash = apiKey ? hashKey(apiKey) : '';
  const tokenKey = options.bearerToken ? hashKey(options.bearerToken).slice(0, 16) : 'anon';

  if (apiKey && revokedKeyHashes.has(keyHash) && !options.allowHealthNoKey) {
    const masked = maskKey(apiKey);
    return {
      status: 401,
      ok: false,
      data: {
        ok: false,
        error: {
          code: 'key_revoked',
          message: `Stopped using revoked FD53_API_KEY (${masked}). Update FD53_API_KEY in the server environment secrets and restart the server.`,
        },
      } as Fd53Response<T>['data'],
    };
  }

  // Short-TTL cache for /auth/me verification to avoid repeating upstream auth checks per request burst
  if (method === 'GET' && endpointPath === '/auth/me' && options.bearerToken) {
    const cachedMe = authMeCache.get(tokenKey);
    if (cachedMe && cachedMe.expiresAtMs > Date.now()) {
      return cachedMe.res as Fd53Response<T>;
    }
  }

  // Cooldown guard when FD53 recently issued 429 rate_limited
  const cooldownSec = getUpstreamRateLimitRemainingSec();
  if (cooldownSec > 0 && method === 'GET' && !options.allowHealthNoKey) {
    if (endpointPath === '/auth/me' && options.bearerToken) {
      const staleMe = authMeCache.get(tokenKey);
      if (staleMe && staleMe.res.ok) {
        return staleMe.res as Fd53Response<T>;
      }
    }
    return {
      status: 429,
      ok: false,
      data: {
        ok: false,
        error: {
          code: 'rate_limited',
          message: `Rate limit active. Retry in ${cooldownSec}s. (rate_limited)`,
        },
      } as Fd53Response<T>['data'],
    };
  }

  const getDedupKey = method === 'GET' ? `${endpointPath}::${tokenKey}` : '';
  if (getDedupKey) {
    const inFlight = inFlightGetCalls.get(getDedupKey);
    if (inFlight) {
      return (await inFlight) as Fd53Response<T>;
    }
  }

  const execute = async (): Promise<Fd53Response<Record<string, unknown>>> =>
    withFd53ConcurrencyLimit(async () => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (apiKey && !options.allowHealthNoKey) {
        headers['X-API-Key'] = apiKey;
      }
      if (options.bearerToken) {
        headers.Authorization = `Bearer ${options.bearerToken}`;
      }

      const timeoutMs = Math.max(2000, Math.min(30_000, options.timeoutMs ?? FD53_DEFAULT_TIMEOUT_MS));
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      let res: Response;
      let text = '';
      try {
        res = await fetch(url, {
          method,
          headers,
          body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
          signal: controller.signal,
        });
        text = await res.text();
      } catch (err) {
        const isAbort =
          err instanceof Error &&
          (err.name === 'AbortError' || err.message.toLowerCase().includes('aborted'));
        console.warn(
          `[FD53 ${isAbort ? 'Timeout' : 'NetworkError'}] ${method} ${endpointPath} (${timeoutMs}ms):`,
          err instanceof Error ? err.message : err
        );
        return {
          status: isAbort ? 504 : 502,
          ok: false,
          data: {
            ok: false,
            error: {
              code: isAbort ? 'fd53_timeout' : 'fd53_unreachable',
              message: isAbort
                ? `FD53 timed out after ${Math.round(timeoutMs / 1000)}s on ${endpointPath}`
                : err instanceof Error
                  ? err.message
                  : 'Unable to reach FD53 backend',
            },
          },
        };
      } finally {
        clearTimeout(timer);
      }

      let json: Record<string, unknown> = {};
      let parsedAsJson = true;

      if (text) {
        try {
          const parsed = JSON.parse(text);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            json = parsed as Record<string, unknown>;
          } else {
            json = { data: parsed };
          }
        } catch {
          parsedAsJson = false;
          const snippet = sanitizeRawSnippet(text);
          const isHtml = isHtmlLikeResponse(text);
          const isStartingHtml =
            (isHtml && /starting server/i.test(text)) || res.status === 503 || res.status === 502 || res.status === 504;
          if (!isStartingHtml) {
            logDiagnosticOnce(`FD53:${endpointPath}`, snippet);
          }
          json = {
            ok: false,
            error: {
              code: isStartingHtml
                ? 'upstream_starting'
                : res.status >= 500
                  ? 'upstream_unavailable'
                  : isHtml
                    ? 'upstream_html_response'
                    : 'upstream_non_json',
              message: isStartingHtml
                ? `FD53 service is starting up (HTTP ${res.status}).`
                : isHtml
                  ? `FD53 returned an HTML response instead of JSON (HTTP ${res.status}).`
                  : `FD53 returned non-JSON response (HTTP ${res.status}): ${snippet || 'empty body'}`,
            },
          };
        }
      }

      const errCode = (json.error as { code?: string } | undefined)?.code;
      if (res.status === 401 && errCode === 'key_revoked' && apiKey) {
        revokedKeyHashes.add(keyHash);
        console.warn(
          `[FD53] Key ${maskKey(apiKey)} returned 401 key_revoked. Stopping further calls with this key until FD53_API_KEY changes.`
        );
      }

      if (res.status === 429 || errCode === 'rate_limited') {
        const retrySec = parseRetrySeconds(res, text, json);
        upstreamRateLimitUntilMs = Date.now() + Math.min(retrySec, 30) * 1000;
        if (Date.now() - lastRateLimitLogAtMs > 5000) {
          lastRateLimitLogAtMs = Date.now();
          console.warn(
            `[FD53 RateLimit] 429 on ${method} ${endpointPath} (screen=${options.screenSource || 'server'}). Cooldown ${Math.min(retrySec, 30)}s.`
          );
        }
      } else if (res.ok && upstreamRateLimitUntilMs > 0 && Date.now() > upstreamRateLimitUntilMs) {
        upstreamRateLimitUntilMs = 0;
      }

      const effectiveOk = Boolean(
        res.ok && parsedAsJson && json.ok !== false && json.success !== false
      );
      const effectiveStatus = !parsedAsJson && res.ok ? 502 : res.status;

      if (method === 'GET' && endpointPath === '/auth/me' && options.bearerToken && effectiveOk) {
        authMeCache.set(tokenKey, {
          expiresAtMs: Date.now() + 15000,
          res: {
            status: effectiveStatus,
            ok: effectiveOk,
            data: json,
            rawText: text,
          },
        });
      }

      if (!effectiveOk || method !== 'GET') {
        console.log(
          `[FD53] ${method} ${url} -> ${res.status}${parsedAsJson ? '' : ' (non-JSON)'}`
        );
      }

      return {
        status: effectiveStatus,
        ok: effectiveOk,
        data: json,
        rawText: text,
      };
    });

  if (!getDedupKey) {
    return (await execute()) as Fd53Response<T>;
  }

  const promise = execute();
  inFlightGetCalls.set(getDedupKey, promise);
  try {
    return (await promise) as Fd53Response<T>;
  } finally {
    inFlightGetCalls.delete(getDedupKey);
  }
}

export async function fd53ListRows(
  table: string,
  bearerToken?: string,
  maxRows = 600,
  filters?: Record<string, string>
): Promise<{ ok: boolean; status: number; items: Fd53Row[]; raw: Record<string, unknown> }> {
  const tokenKey = bearerToken ? hashKey(bearerToken).slice(0, 16) : 'anon';
  const filterQuery = filters && Object.keys(filters).length > 0
    ? `&${new URLSearchParams(filters).toString()}`
    : '';
  const baseCacheKey = `${table}::${tokenKey}::${filterQuery}`;
  const cached = tableCache.get(baseCacheKey);
  const now = Date.now();

  if (cached && cached.expiresAtMs > now && (cached.complete || cached.maxRowsFetched >= maxRows)) {
    const items =
      cached.value.items.length > maxRows ? cached.value.items.slice(0, maxRows) : cached.value.items;
    return { ...cached.value, items };
  }

  const inflightKey = `${baseCacheKey}::${maxRows}`;
  const pending = inFlightTableQueries.get(inflightKey);
  if (pending) {
    return pending;
  }

  const task = (async () => {
    const pageSize = Math.min(200, Math.max(1, maxRows));
    const collected: Fd53Row[] = [];
    let offset = 0;
    let lastRaw: Record<string, unknown> = {};
    let lastStatus = 200;
    let complete = false;
    let pageCount = 0;

    const maxPages = Math.max(50, Math.ceil(maxRows / pageSize) + 2);
    while (collected.length < maxRows && pageCount < maxPages) {
      pageCount++;
      const res = await callFd53(`/db/${table}?limit=${pageSize}&offset=${offset}${filterQuery}`, {
        method: 'GET',
        bearerToken,
      });
      lastStatus = res.status;
      lastRaw = res.data;
      if (!res.ok || !res.data?.ok) {
        if (offset === 0) {
          if ((res.status === 429 || res.status >= 500) && cached && now - cached.expiresAtMs < 60000) {
            const items =
              cached.value.items.length > maxRows
                ? cached.value.items.slice(0, maxRows)
                : cached.value.items;
            return { ...cached.value, items };
          }
          return { ok: false, status: res.status, items: [], raw: res.data };
        }
        break;
      }
      const dataObj = res.data?.data as { items?: Fd53RawRow[]; total?: number } | undefined;
      const rawItems = Array.isArray(dataObj?.items) ? dataObj.items : [];
      if (rawItems.length === 0) {
        complete = true;
        break;
      }
      const unwrapped = rawItems.map(unwrapFd53Row);
      collected.push(...unwrapped);
      if (rawItems.length < pageSize) {
        complete = true;
        break;
      }
      if (typeof dataObj?.total === 'number' && collected.length >= dataObj.total) {
        complete = true;
        break;
      }
      offset += rawItems.length;
    }

    const result = {
      ok: true,
      status: lastStatus,
      items: collected,
      raw: lastRaw,
    };
    const existing = tableCache.get(baseCacheKey);
    if (!existing || collected.length >= existing.maxRowsFetched || complete || existing.expiresAtMs <= Date.now()) {
      tableCache.set(baseCacheKey, {
        expiresAtMs: Date.now() + getTableCacheTtlMs(table),
        maxRowsFetched: Math.max(maxRows, collected.length),
        complete,
        value: result,
      });
    }
    return result;
  })();

  inFlightTableQueries.set(inflightKey, task);
  try {
    return await task;
  } finally {
    inFlightTableQueries.delete(inflightKey);
  }
}

export async function fd53InsertRow(
  table: string,
  row: Record<string, unknown>,
  bearerToken?: string
): Promise<Fd53Response> {
  const res = await callFd53(`/db/${table}`, {
    method: 'POST',
    body: row,
    bearerToken,
  });
  invalidateFd53TableCache(table);
  return res;
}

export async function fd53PatchRow(
  table: string,
  id: string,
  patch: Record<string, unknown>,
  bearerToken?: string
): Promise<Fd53Response> {
  const res = await callFd53(`/db/${table}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: patch,
    bearerToken,
  });
  invalidateFd53TableCache(table);
  return res;
}

export async function fd53DeleteRow(
  table: string,
  id: string,
  bearerToken?: string
): Promise<Fd53Response> {
  const res = await callFd53(`/db/${table}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    bearerToken,
  });
  invalidateFd53TableCache(table);
  return res;
}
