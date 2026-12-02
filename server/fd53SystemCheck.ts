import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

export interface EndpointCheckResult {
  step: string;
  method: string;
  endpoint: string;
  ok: boolean;
  status: number;
  latencyMs: number;
  errorCode?: string;
  errorMessage?: string;
  summary?: string;
  response?: unknown;
}

export interface Fd53SystemCheckReport {
  ok: boolean;
  timestamp: string;
  fd53BaseUrl: string;
  fd53ApiKeyConfigured: boolean;
  fd53KeyMasked: string;
  fd53KeyStatus: string;
  haltedEarly: boolean;
  checks: EndpointCheckResult[];
}

export function reloadFd53EnvFromFiles(): void {
  for (const filename of ['.env', '.env.local']) {
    const envPath = path.resolve(process.cwd(), filename);
    if (!fs.existsSync(envPath)) continue;
    try {
      const parsed = dotenv.parse(fs.readFileSync(envPath, 'utf8'));
      const keys = ['FD53_API_KEY', 'FD53_BASE_URL'] as const;
      for (const k of keys) {
        if (parsed[k] && parsed[k].trim()) {
          process.env[k] = parsed[k].trim();
        }
      }
    } catch {
      // ignore unreadable env files
    }
  }
}

export function getActiveFd53Config(): { baseUrl: string; apiKey: string; keyMasked: string } {
  reloadFd53EnvFromFiles();
  const baseUrl = (
    process.env.FD53_BASE_URL || 'https://sparkly-tips-kick.freebuff.dev/v1'
  ).replace(/\/+$/, '');
  const apiKey = (process.env.FD53_API_KEY || '').trim();
  const keyMasked = !apiKey
    ? ''
    : apiKey.length <= 16
      ? `${apiKey.slice(0, 4)}...${apiKey.slice(-2)}`
      : `${apiKey.slice(0, 14)}...${apiKey.slice(-4)}`;
  return { baseUrl, apiKey, keyMasked };
}

function parseJsonSafe(raw: string, status: number): Record<string, unknown> {
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    const trimmed = raw.trim();
    return {
      ok: false,
      error: {
        code: status >= 500 ? 'upstream_unavailable' : 'upstream_non_json',
        message: trimmed || `HTTP ${status}`,
      },
    };
  }
}

function extractError(json: Record<string, unknown>, fallbackStatus: number): { code: string; message: string } {
  const err = json.error as { code?: unknown; message?: unknown } | undefined;
  const code = err?.code ? String(err.code) : `http_${fallbackStatus}`;
  const message = err?.message
    ? String(err.message)
    : json.message
      ? String(json.message)
      : `HTTP ${fallbackStatus}`;
  return { code, message };
}

async function probeEndpoint(
  baseUrl: string,
  endpoint: string,
  options: {
    step: string;
    method?: string;
    apiKey?: string;
    bearerToken?: string;
    body?: unknown;
  }
): Promise<{ result: EndpointCheckResult; json: Record<string, unknown> }> {
  const method = (options.method || 'GET').toUpperCase();
  const url = `${baseUrl}${endpoint}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (options.apiKey) headers['X-API-Key'] = options.apiKey;
  if (options.bearerToken) headers.Authorization = `Bearer ${options.bearerToken}`;

  const startedAt = Date.now();
  try {
    const res = await fetch(url, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const latencyMs = Date.now() - startedAt;
    const rawText = await res.text();
    const json = parseJsonSafe(rawText, res.status);
    const ok = Boolean(res.ok && json.ok !== false);
    const err = ok ? null : extractError(json, res.status);

    let parsedOrText: unknown = rawText.trim();
    try {
      parsedOrText = rawText ? JSON.parse(rawText) : {};
    } catch {
      parsedOrText = rawText.trim();
    }

    return {
      result: {
        step: options.step,
        method,
        endpoint,
        ok,
        status: res.status,
        latencyMs,
        ...(err ? { errorCode: err.code, errorMessage: err.message } : {}),
        response: parsedOrText,
      },
      json,
    };
  } catch (err) {
    return {
      result: {
        step: options.step,
        method,
        endpoint,
        ok: false,
        status: 0,
        latencyMs: Date.now() - startedAt,
        errorCode: 'network_error',
        errorMessage: err instanceof Error ? err.message : 'Unable to reach FD53 backend',
        response: null,
      },
      json: {},
    };
  }
}

export async function runFd53SystemCheck(options?: {
  includeExtendedEndpoints?: boolean;
  haltOnFailure?: boolean;
  includePaymentAudit?: boolean;
}): Promise<Fd53SystemCheckReport> {
  const includeExtended = options?.includeExtendedEndpoints ?? true;
  const haltOnFailure = options?.haltOnFailure ?? true;
  const includePaymentAudit = options?.includePaymentAudit ?? false;
  const { baseUrl, apiKey, keyMasked } = getActiveFd53Config();
  const checks: EndpointCheckResult[] = [];
  const timestamp = new Date().toISOString();

  // 1. Public health check
  const healthProbe = await probeEndpoint(baseUrl, '/health', {
    step: 'FD53 Health',
    method: 'GET',
  });
  checks.push(healthProbe.result);

  if (!apiKey) {
    return {
      ok: false,
      timestamp,
      fd53BaseUrl: baseUrl,
      fd53ApiKeyConfigured: false,
      fd53KeyMasked: '',
      fd53KeyStatus: 'missing',
      haltedEarly: true,
      checks,
    };
  }

  // 2. API Key validation before running auth flows
  const keyProbe = await probeEndpoint(baseUrl, '/db/tables', {
    step: 'FD53 API Key Verification',
    method: 'GET',
    apiKey,
  });
  const keyErrCode = keyProbe.result.errorCode;
  const keyStatus = keyProbe.result.ok ? 'active' : keyErrCode || `http_${keyProbe.result.status}`;
  checks.push(keyProbe.result);

  if (keyErrCode === 'key_revoked' || (haltOnFailure && !keyProbe.result.ok)) {
    return {
      ok: false,
      timestamp,
      fd53BaseUrl: baseUrl,
      fd53ApiKeyConfigured: true,
      fd53KeyMasked: keyMasked,
      fd53KeyStatus: keyStatus,
      haltedEarly: true,
      checks,
    };
  }

  // 3. POST /v1/auth/register
  const nonce = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const testEmail = `nyvora_check_${nonce}@example.com`;
  const testPassword = `NyvoraCheck!${nonce}`;
  const testName = `Nyvora Check ${nonce.slice(-4)}`;

  const registerProbe = await probeEndpoint(baseUrl, '/auth/register', {
    step: 'Register',
    method: 'POST',
    apiKey,
    body: {
      email: testEmail,
      password: testPassword,
      name: testName,
      username: `check_${nonce.slice(-6)}`,
    },
  });
  checks.push(registerProbe.result);

  // 4. POST /v1/auth/login
  const loginProbe = await probeEndpoint(baseUrl, '/auth/login', {
    step: 'Login',
    method: 'POST',
    apiKey,
    body: {
      email: testEmail,
      password: testPassword,
    },
  });
  const loginData = (loginProbe.json.data || {}) as { token?: string };
  const registerData = (registerProbe.json.data || {}) as { token?: string };
  const sessionToken = loginData.token || registerData.token || '';
  if (loginProbe.result.ok) {
    loginProbe.result.summary = sessionToken ? 'Session JWT issued' : 'Login succeeded without token';
  }
  checks.push(loginProbe.result);

  // 5. GET /v1/auth/me
  const meProbe = await probeEndpoint(baseUrl, '/auth/me', {
    step: 'Auth Me',
    method: 'GET',
    apiKey,
    bearerToken: sessionToken || undefined,
  });
  checks.push(meProbe.result);

  if (includeExtended) {
    // 6. GET /v1/users/me
    const profileProbe = await probeEndpoint(baseUrl, '/users/me', {
      step: 'User Profile',
      method: 'GET',
      apiKey,
      bearerToken: sessionToken || undefined,
    });
    checks.push(profileProbe.result);

    // 7. GET /v1/db/game_cards
    const cardsProbe = await probeEndpoint(baseUrl, '/db/game_cards', {
      step: 'Game Cards Table',
      method: 'GET',
      apiKey,
      bearerToken: sessionToken || undefined,
    });
    checks.push(cardsProbe.result);

    // 8. GET /v1/notifications
    const notifProbe = await probeEndpoint(baseUrl, '/notifications', {
      step: 'Notifications',
      method: 'GET',
      apiKey,
      bearerToken: sessionToken || undefined,
    });
    checks.push(notifProbe.result);

    if (includePaymentAudit) {
      const clientAppsProbe = await probeEndpoint(baseUrl, '/client-apps', {
        step: 'FD53 Client Apps',
        method: 'GET',
        apiKey,
        bearerToken: sessionToken || undefined,
      });
      checks.push(clientAppsProbe.result);

      const hostingAppsProbe = await probeEndpoint(baseUrl, '/hosting/apps', {
        step: 'FD53 Hosting Apps',
        method: 'GET',
        apiKey,
        bearerToken: sessionToken || undefined,
      });
      checks.push(hostingAppsProbe.result);

      const hostingData = (hostingAppsProbe.json.data || {}) as {
        apps?: Array<{ id?: string; appId?: string; name?: string; url?: string; domain?: string; status?: string }>;
        items?: Array<{ id?: string; appId?: string; name?: string; url?: string; domain?: string; status?: string }>;
      };
      const appList = Array.isArray(hostingData.apps)
        ? hostingData.apps
        : Array.isArray(hostingData.items)
          ? hostingData.items
          : Array.isArray(hostingAppsProbe.json.data)
            ? (hostingAppsProbe.json.data as Array<{ id?: string; appId?: string; name?: string; url?: string; domain?: string; status?: string }>)
            : [];

      for (const appItem of appList.slice(0, 5)) {
        const appId = String(appItem.id || appItem.appId || '').trim();
        if (!appId) continue;
        const envProbe = await probeEndpoint(baseUrl, `/hosting/apps/${encodeURIComponent(appId)}/env`, {
          step: `Hosting Env Keys (${appId})`,
          method: 'GET',
          apiKey,
        });
        // Redact all env values strictly — keep only key names!
        const rawEnvData = (envProbe.json.data || envProbe.json) as Record<string, unknown>;
        const envObj =
          (rawEnvData.env && typeof rawEnvData.env === 'object' ? rawEnvData.env : rawEnvData.variables && typeof rawEnvData.variables === 'object' ? rawEnvData.variables : rawEnvData) as Record<string, unknown>;
        const keyNames = Object.keys(envObj).filter((k) => !['ok', 'data'].includes(k));
        envProbe.result.response = {
          appId,
          keyNames,
          hasAfriexApiKey: keyNames.includes('AFRIEX_API_KEY'),
          hasAfriexWebhookSecret: keyNames.includes('AFRIEX_WEBHOOK_SECRET'),
        };
        envProbe.result.summary = `keys=${keyNames.join(',') || 'none'}`;
        checks.push(envProbe.result);
      }

      const mktEarningsProbe = await probeEndpoint(baseUrl, '/marketplace/earnings', {
        step: 'Marketplace Earnings',
        method: 'GET',
        apiKey,
        bearerToken: sessionToken || undefined,
      });
      checks.push(mktEarningsProbe.result);

      const mktPayoutsProbe = await probeEndpoint(baseUrl, '/marketplace/payouts/all', {
        step: 'Marketplace Payouts',
        method: 'GET',
        apiKey,
        bearerToken: sessionToken || undefined,
      });
      checks.push(mktPayoutsProbe.result);

      const mktOrdersProbe = await probeEndpoint(baseUrl, '/marketplace/orders', {
        step: 'Marketplace Orders',
        method: 'GET',
        apiKey,
        bearerToken: sessionToken || undefined,
      });
      checks.push(mktOrdersProbe.result);

      const mktProductsGet = await probeEndpoint(baseUrl, '/marketplace/products', {
        step: 'Marketplace Products GET',
        method: 'GET',
        apiKey,
        bearerToken: sessionToken || undefined,
      });
      checks.push(mktProductsGet.result);

      const mktProductsPost = await probeEndpoint(baseUrl, '/marketplace/products', {
        step: 'Marketplace Products POST',
        method: 'POST',
        apiKey,
        bearerToken: sessionToken || undefined,
        body: {},
      });
      checks.push(mktProductsPost.result);

      const mktCheckoutPost = await probeEndpoint(baseUrl, '/marketplace/orders/checkout', {
        step: 'Marketplace Checkout POST',
        method: 'POST',
        apiKey,
        bearerToken: sessionToken || undefined,
        body: {},
      });
      checks.push(mktCheckoutPost.result);

      const mktPayoutsPost = await probeEndpoint(baseUrl, '/marketplace/payouts', {
        step: 'Marketplace Payouts POST',
        method: 'POST',
        apiKey,
        bearerToken: sessionToken || undefined,
        body: {},
      });
      checks.push(mktPayoutsPost.result);

      const depositProbe = await probeEndpoint(baseUrl, '/wallet/deposit', {
        step: 'FD53 Wallet Deposit',
        method: 'POST',
        apiKey,
        bearerToken: sessionToken || undefined,
        body: { amount: 1000, currency: 'NGN', method: 'afriex', idempotencyKey: `probe_${Date.now()}` },
      });
      checks.push(depositProbe.result);

      const withdrawProbe = await probeEndpoint(baseUrl, '/wallet/withdraw', {
        step: 'FD53 Wallet Withdraw',
        method: 'POST',
        apiKey,
        bearerToken: sessionToken || undefined,
        body: { amount: 1000, currency: 'NGN', method: 'afriex', destination: 'test', idempotencyKey: `probe_wd_${Date.now()}` },
      });
      checks.push(withdrawProbe.result);

      const intentProbe = await probeEndpoint(baseUrl, '/payments/intents/probe_test_123', {
        step: 'FD53 Payment Intent',
        method: 'GET',
        apiKey,
        bearerToken: sessionToken || undefined,
      });
      checks.push(intentProbe.result);
    }

    // 9. POST /v1/auth/logout
    const logoutProbe = await probeEndpoint(baseUrl, '/auth/logout', {
      step: 'Logout',
      method: 'POST',
      apiKey,
      bearerToken: sessionToken || undefined,
      body: {},
    });
    checks.push(logoutProbe.result);
  }

  const allPassed = checks.every((c) => c.ok);
  return {
    ok: allPassed,
    timestamp,
    fd53BaseUrl: baseUrl,
    fd53ApiKeyConfigured: true,
    fd53KeyMasked: keyMasked,
    fd53KeyStatus: keyStatus,
    haltedEarly: false,
    checks,
  };
}
