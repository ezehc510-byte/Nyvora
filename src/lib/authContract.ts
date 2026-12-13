import type { StaffAccountStatus, StaffPermission, UserRole } from '../types/nyvora';

export interface CanonicalAuthUser {
  id: string;
  authId: string;
  username: string;
  email: string;
  role: UserRole;
  permissions?: StaffPermission[];
  phone: string | null;
  avatarEmoji: string;
  activeProfileId?: string;
  pushEnabled: boolean;
  mustChangePassword?: boolean;
  conditionsAccepted?: boolean;
  requireTermsApproval?: boolean;
  staffStatus?: StaffAccountStatus;
  language?: string;
  createdAt?: string;
  raw?: Record<string, unknown>;
}

export interface BackendErrorInfo {
  code: string;
  message: string;
  isFormatError: boolean;
  rawSnippet?: string;
}

export type AuthParseResult =
  | {
      ok: true;
      token: string;
      refreshToken?: string;
      user: CanonicalAuthUser;
      extra: Record<string, unknown>;
    }
  | {
      ok: false;
      code: string;
      message: string;
      isFormatError: boolean;
      rawSnippet?: string;
    };

const loggedDiagnosticSnippets = new Set<string>();

export function sanitizeRawSnippet(raw: string, maxLen = 220): string {
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= maxLen) return collapsed;
  return `${collapsed.slice(0, maxLen)}...`;
}

export function logDiagnosticOnce(scope: string, snippet: string, detail?: unknown): void {
  const key = `${scope}:${snippet.slice(0, 120)}`;
  if (loggedDiagnosticSnippets.has(key)) return;
  loggedDiagnosticSnippets.add(key);
  if (detail !== undefined) {
    console.error(`[${scope}] Invalid/non-JSON response snippet:`, snippet, detail);
  } else {
    console.error(`[${scope}] Invalid/non-JSON response snippet:`, snippet);
  }
}

export function isHtmlLikeResponse(raw: string): boolean {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<head') ||
    trimmed.startsWith('<body') ||
    trimmed.startsWith('<script') ||
    trimmed.includes('<html') ||
    trimmed.includes('</html>')
  );
}

function asRecord(val: unknown): Record<string, unknown> | null {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return null;
  return val as Record<string, unknown>;
}

function formatValidationEntry(entry: unknown): string {
  if (typeof entry === 'string') return entry;
  const obj = asRecord(entry);
  if (obj) {
    const pathPart = Array.isArray(obj.path)
      ? obj.path.join('.')
      : typeof obj.field === 'string'
        ? obj.field
        : typeof obj.param === 'string'
          ? obj.param
          : '';
    const msgPart =
      typeof obj.message === 'string'
        ? obj.message
        : typeof obj.msg === 'string'
          ? obj.msg
          : JSON.stringify(obj);
    return pathPart ? `${pathPart}: ${msgPart}` : msgPart;
  }
  return String(entry);
}

export function extractBackendErrorInfo(
  payload: unknown,
  status: number,
  rawText?: string
): BackendErrorInfo {
  const textCandidate = typeof payload === 'string' ? payload : rawText || '';
  if (typeof payload === 'string' || (rawText && !asRecord(payload))) {
    const trimmed = textCandidate.trim();
    if (trimmed && isHtmlLikeResponse(trimmed)) {
      const snippet = sanitizeRawSnippet(trimmed);
      return {
        code: status >= 500 ? 'upstream_unavailable' : 'upstream_html_response',
        message: `Server returned an unexpected HTML page (HTTP ${status || 502}) instead of JSON.`,
        isFormatError: true,
        rawSnippet: snippet,
      };
    }
    if (trimmed) {
      // Check if plain text contains JSON
      try {
        const parsed = JSON.parse(trimmed);
        if (asRecord(parsed)) {
          return extractBackendErrorInfo(parsed, status);
        }
      } catch {
        // non-JSON plain text
      }
      const snippet = sanitizeRawSnippet(trimmed);
      return {
        code: status >= 500 ? 'upstream_unavailable' : `http_${status || 500}`,
        message: snippet,
        isFormatError: status >= 200 && status < 300,
        rawSnippet: snippet,
      };
    }
  }

  const record = asRecord(payload);
  if (!record) {
    return {
      code: `http_${status || 500}`,
      message: `Request failed with status ${status || 'unknown'}.`,
      isFormatError: false,
    };
  }

  const messages: string[] = [];
  let code = typeof record.code === 'string' ? record.code : '';

  const errField = record.error;
  if (typeof errField === 'string' && errField.trim()) {
    messages.push(errField.trim());
  } else {
    const errObj = asRecord(errField);
    if (errObj) {
      if (typeof errObj.code === 'string' && errObj.code.trim()) {
        code = errObj.code.trim();
      }
      const msg =
        typeof errObj.message === 'string'
          ? errObj.message.trim()
          : typeof errObj.msg === 'string'
            ? errObj.msg.trim()
            : typeof errObj.detail === 'string'
              ? errObj.detail.trim()
              : '';
      if (msg) {
        messages.push(msg);
      } else if (code) {
        messages.push(code);
      }

      for (const key of ['details', 'errors', 'issues'] as const) {
        const list = errObj[key];
        if (Array.isArray(list)) {
          for (const item of list) {
            const formatted = formatValidationEntry(item);
            if (formatted && !messages.includes(formatted)) messages.push(formatted);
          }
        } else {
          const listMap = asRecord(list);
          if (listMap) {
            for (const [k, v] of Object.entries(listMap)) {
              const val = Array.isArray(v)
                ? v.map(formatValidationEntry).join(', ')
                : formatValidationEntry(v);
              if (val) messages.push(`${k}: ${val}`);
            }
          }
        }
      }

      const fieldErrors = asRecord(errObj.fieldErrors);
      if (fieldErrors) {
        for (const [field, errs] of Object.entries(fieldErrors)) {
          const text = Array.isArray(errs)
            ? errs.map(formatValidationEntry).join(', ')
            : formatValidationEntry(errs);
          if (text) messages.push(`${field}: ${text}`);
        }
      }
    }
  }

  for (const field of ['message', 'detail', 'error_description', 'reason'] as const) {
    if (messages.length === 0 && typeof record[field] === 'string' && String(record[field]).trim()) {
      messages.push(String(record[field]).trim());
    }
  }

  for (const key of ['errors', 'details', 'issues'] as const) {
    const val = record[key];
    if (Array.isArray(val)) {
      for (const item of val) {
        const formatted = formatValidationEntry(item);
        if (formatted && !messages.includes(formatted)) messages.push(formatted);
      }
    }
  }

  if (messages.length > 0) {
    return {
      code: code || `http_${status || 400}`,
      message: messages.join(' — '),
      isFormatError: false,
    };
  }

  return {
    code: code || `http_${status || 500}`,
    message: status ? `Request failed with HTTP ${status}.` : 'Request failed.',
    isFormatError: false,
  };
}

export function normalizeAuthUserRecord(raw: unknown): CanonicalAuthUser | null {
  const u = asRecord(raw);
  if (!u) return null;

  const profileObj = asRecord(u.profile);
  const nestedUser = asRecord(u.user) || asRecord(u.account) || asRecord(u.member);
  const target = nestedUser && !u.email && !u.id && !u._id && !u.userId ? nestedUser : u;

  const idCandidate = target.id ?? target._id ?? target.userId ?? target.uid ?? target.sub ?? '';
  const email = typeof target.email === 'string' ? target.email.trim() : '';
  const rawName =
    typeof target.username === 'string' && target.username.trim()
      ? target.username.trim()
      : typeof target.name === 'string' && target.name.trim()
        ? target.name.trim()
        : typeof target.fullName === 'string' && target.fullName.trim()
          ? target.fullName.trim()
          : '';

  if (!String(idCandidate || '').trim() && !email && !rawName) {
    return null;
  }

  const resolvedUsername = rawName || (email.includes('@') ? email.split('@')[0] : 'Player');
  const rawRole = String(target.role || 'player').toLowerCase();
  const role: CanonicalAuthUser['role'] =
    rawRole === 'owner'
      ? 'owner'
      : rawRole === 'admin'
        ? 'admin'
        : rawRole === 'moderator'
          ? 'moderator'
          : rawRole === 'support'
            ? 'support'
            : rawRole === 'payments_assistant'
              ? 'payments_assistant'
              : rawRole === 'game_manager'
                ? 'game_manager'
                : rawRole === 'content_manager'
                  ? 'content_manager'
                  : rawRole === 'worker'
                    ? 'worker'
                    : rawRole === 'ambassador'
                      ? 'ambassador'
                      : 'player';

  const permissions = Array.isArray(target.permissions)
    ? (target.permissions.map(String) as StaffPermission[])
    : undefined;

  const id = String(idCandidate || email || resolvedUsername);
  const authId = String(target.authId || target.id || target._id || id);
  const rawStaffStatus = typeof target.staffStatus === 'string' ? target.staffStatus : undefined;
  const staffStatus: StaffAccountStatus | undefined =
    rawStaffStatus === 'active' ||
    rawStaffStatus === 'pending' ||
    rawStaffStatus === 'suspended' ||
    rawStaffStatus === 'disabled'
      ? rawStaffStatus
      : undefined;

  return {
    id,
    authId,
    username: resolvedUsername,
    email,
    role,
    ...(permissions ? { permissions } : {}),
    phone: target.phone ? String(target.phone) : null,
    avatarEmoji: String(profileObj?.avatarEmoji || target.avatarEmoji || '✨'),
    activeProfileId:
      typeof target.activeProfileId === 'string' && target.activeProfileId.trim()
        ? target.activeProfileId.trim()
        : undefined,
    pushEnabled: Boolean(profileObj?.pushEnabled ?? target.pushEnabled ?? true),
    ...(typeof target.mustChangePassword === 'boolean' ? { mustChangePassword: target.mustChangePassword } : {}),
    ...(typeof target.conditionsAccepted === 'boolean' ? { conditionsAccepted: target.conditionsAccepted } : {}),
    ...(typeof target.requireTermsApproval === 'boolean' ? { requireTermsApproval: target.requireTermsApproval } : {}),
    ...(staffStatus ? { staffStatus } : {}),
    ...(typeof target.language === 'string' && target.language.trim()
      ? { language: target.language.trim() }
      : {}),
    createdAt: target.createdAt
      ? String(target.createdAt)
      : target.createdat
        ? String(target.createdat)
        : undefined,
    raw: target,
  };
}

function pickFirstString(sources: Array<Record<string, unknown> | null>, keys: string[]): string {
  for (const src of sources) {
    if (!src) continue;
    for (const k of keys) {
      const v = src[k];
      if (typeof v === 'string' && v.trim()) {
        return v.trim();
      }
    }
  }
  return '';
}

export function parseAuthSuccessPayload(
  payload: unknown,
  options: {
    status?: number;
    rawText?: string;
    requireToken?: boolean;
    endpointLabel?: string;
  } = {}
): AuthParseResult {
  const status = options.status ?? 200;
  const requireToken = options.requireToken ?? true;
  const label = options.endpointLabel || 'Auth';

  // Case 1: HTML or non-JSON string
  if (typeof payload === 'string') {
    const trimmed = payload.trim();
    if (!trimmed) {
      return {
        ok: false,
        code: 'empty_response',
        message: `${label} service returned an empty response (HTTP ${status}).`,
        isFormatError: true,
      };
    }
    try {
      payload = JSON.parse(trimmed);
    } catch {
      const snippet = sanitizeRawSnippet(trimmed);
      logDiagnosticOnce(label, snippet);
      const errInfo = extractBackendErrorInfo(trimmed, status, trimmed);
      return {
        ok: false,
        code: errInfo.code,
        message: errInfo.message,
        isFormatError: true,
        rawSnippet: snippet,
      };
    }
  }

  const root = asRecord(payload);
  if (!root) {
    const snippet = sanitizeRawSnippet(options.rawText || String(payload || ''));
    if (snippet) logDiagnosticOnce(label, snippet);
    return {
      ok: false,
      code: 'invalid_auth_payload',
      message: `${label} returned an invalid response (HTTP ${status}).`,
      isFormatError: true,
      rawSnippet: snippet,
    };
  }

  // Case 2: Explicit backend failure envelope (even if HTTP 200)
  if (status >= 400 || root.ok === false || root.success === false || root.error) {
    const errInfo = extractBackendErrorInfo(root, status, options.rawText);
    return {
      ok: false,
      code: errInfo.code,
      message: errInfo.message,
      isFormatError: false,
    };
  }

  // Case 3: Flexible schema mapping across FD53 / Express variants
  const dataObj = asRecord(root.data);
  const resultObj = asRecord(root.result);
  const sessionObj =
    asRecord(root.session) || asRecord(dataObj?.session) || asRecord(resultObj?.session);
  const searchContainers = [dataObj, resultObj, sessionObj, root];

  const token = pickFirstString(searchContainers, [
    'token',
    'accessToken',
    'access_token',
    'jwt',
    'idToken',
    'id_token',
    'authToken',
    'bearerToken',
  ]);
  const refreshToken =
    pickFirstString(searchContainers, ['refreshToken', 'refresh_token']) || undefined;

  let userCandidate: unknown = null;
  for (const src of searchContainers) {
    if (!src) continue;
    for (const key of ['user', 'account', 'profile', 'member', 'player']) {
      if (asRecord(src[key])) {
        userCandidate = src[key];
        break;
      }
    }
    if (userCandidate) break;
  }
  // Flat auth payload support: { token, id, email, name } without nested .user object
  if (!userCandidate) {
    for (const src of searchContainers) {
      if (src && (src.email || src.id || src._id || src.userId || src.uid || src.sub)) {
        userCandidate = src;
        break;
      }
    }
  }

  const normalizedUser = normalizeAuthUserRecord(userCandidate);

  if ((requireToken && !token) || !normalizedUser) {
    // Check one last time if there is a nested message/error explaining why
    const errCandidate =
      typeof root.message === 'string' && root.message.trim()
        ? root.message.trim()
        : dataObj && typeof dataObj.message === 'string' && dataObj.message.trim()
          ? dataObj.message.trim()
          : '';
    if (errCandidate) {
      return {
        ok: false,
        code: 'auth_rejected',
        message: errCandidate,
        isFormatError: false,
      };
    }

    const snippet = sanitizeRawSnippet(options.rawText || JSON.stringify(root));
    logDiagnosticOnce(label, snippet);
    return {
      ok: false,
      code: 'unexpected_auth_format',
      message: `Unexpected login response format from FD53 (${!token && requireToken ? 'missing token' : 'missing user profile'}).`,
      isFormatError: true,
      rawSnippet: snippet,
    };
  }

  return {
    ok: true,
    token,
    refreshToken,
    user: normalizedUser,
    extra: {
      ...(dataObj || {}),
    },
  };
}

export class AuthErrorSuppressor {
  private lastAttemptKey: string | null = null;
  private lastMessage: string | null = null;

  public clear(): void {
    this.lastAttemptKey = null;
    this.lastMessage = null;
  }

  public shouldEmit(message: string, attemptFingerprint?: string): boolean {
    const normalizedMsg = message.trim();
    const fp = attemptFingerprint ? `${attemptFingerprint}::${normalizedMsg}` : normalizedMsg;
    if (this.lastMessage === normalizedMsg && this.lastAttemptKey === fp) {
      return false;
    }
    this.lastMessage = normalizedMsg;
    this.lastAttemptKey = fp;
    return true;
  }
}
