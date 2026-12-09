export interface PaystackBankOption {
  code: string;
  name: string;
}

interface BankCache {
  banks: PaystackBankOption[];
  fetchedAtMs: number;
}

/** Supported Nigerian banks change rarely; keep the list warm for 12 hours. */
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;

let cache: BankCache | null = null;
let inflight: Promise<PaystackBankOption[]> | null = null;

function getSecretKey(): string {
  return (process.env.PAYSTACK_SECRET_KEY || '').trim();
}

async function fetchBankPage(secretKey: string, page: number): Promise<Array<Record<string, unknown>>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://api.paystack.co/bank?country=nigeria&currency=NGN&per_page=100&use_cursor=false&page=${page}`,
      {
        headers: {
          Authorization: `Bearer ${secretKey}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      }
    );
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      throw new Error(String(json.message || `Paystack bank list request failed (HTTP ${res.status})`));
    }
    return Array.isArray(json.data) ? (json.data as Array<Record<string, unknown>>) : [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchNigerianBanks(): Promise<PaystackBankOption[]> {
  const secretKey = getSecretKey();
  if (!secretKey) {
    throw new Error('PAYSTACK_SECRET_KEY is not configured.');
  }

  const seen = new Set<string>();
  const banks: PaystackBankOption[] = [];
  for (let page = 1; page <= 5; page += 1) {
    const rows = await fetchBankPage(secretKey, page);
    for (const row of rows) {
      if (row.active === false) continue;
      const code = String(row.code || '').trim();
      const name = String(row.name || '').trim();
      if (!code || !name || seen.has(code)) continue;
      seen.add(code);
      banks.push({ code, name });
    }
    if (rows.length < 100) break;
  }

  if (banks.length === 0) {
    throw new Error('Paystack returned no supported Nigerian banks.');
  }
  banks.sort((a, b) => a.name.localeCompare(b.name));
  return banks;
}

/**
 * Returns the Paystack-supported Nigerian banks, served from a 12-hour cache.
 * Stale data is preferred over an empty dropdown when Paystack is unreachable.
 */
export async function listPaystackBanks(
  options: { forceRefresh?: boolean } = {}
): Promise<{ banks: PaystackBankOption[]; fetchedAt: string; stale: boolean }> {
  const forceRefresh = options.forceRefresh === true;
  if (!forceRefresh && cache && Date.now() - cache.fetchedAtMs < CACHE_TTL_MS) {
    return {
      banks: cache.banks,
      fetchedAt: new Date(cache.fetchedAtMs).toISOString(),
      stale: false,
    };
  }

  if (!inflight) {
    inflight = fetchNigerianBanks()
      .then((banks) => {
        cache = { banks, fetchedAtMs: Date.now() };
        return banks;
      })
      .finally(() => {
        inflight = null;
      });
  }

  try {
    const banks = await inflight;
    return {
      banks,
      fetchedAt: new Date(cache?.fetchedAtMs || Date.now()).toISOString(),
      stale: false,
    };
  } catch (err) {
    if (cache) {
      return {
        banks: cache.banks,
        fetchedAt: new Date(cache.fetchedAtMs).toISOString(),
        stale: true,
      };
    }
    throw err;
  }
}

/** Test-only helper; resets the in-process cache. */
export function resetPaystackBankCacheForTests(): void {
  cache = null;
  inflight = null;
}
