import {
  COUNTRY_TO_CURRENCY_SEEDS,
  isoCodeToFlag,
  resolveCountryName,
  resolveCurrencyDecimals,
  resolveCurrencyName,
  resolveCurrencySymbol,
} from '../../server/isoCountries';
import type {
  CountryComplianceStatus,
  CountryOption,
  CountryRule,
  MoneyDisplay,
  SupportedCurrencyOption,
} from '../types/nyvora';

export const CANONICAL_BASE_CURRENCY = 'NGN' as const;
export const DEFAULT_KYC_THRESHOLD_NGN = 500000;
export const FX_CACHE_TTL_MS = 15 * 60 * 1000;

export interface FxRateBundle {
  baseCurrency: 'NGN';
  rates: Record<string, number>;
  provider: string;
  fetchedAt: string;
  expiresAt: string;
  stale: boolean;
}

interface JurisdictionOverride {
  countryName?: string;
  locale?: string;
  regulatoryBody: string;
  complianceNote: string;
  defaultRealMoneyEnabled: boolean;
  minAge: number;
  kycThresholdNgn?: number;
}

const JURISDICTION_OVERRIDES: Record<string, JurisdictionOverride> = {
  NG: {
    countryName: 'Nigeria',
    locale: 'en-NG',
    regulatoryBody: 'NLRC / State Gaming Boards',
    complianceNote: 'Primary NGN jurisdiction; 18+ age verification & KYC above ₦250,000 payout.',
    defaultRealMoneyEnabled: true,
    minAge: 18,
  },
  GH: {
    countryName: 'Ghana',
    locale: 'en-GH',
    regulatoryBody: 'National Lottery Authority (NLA) / Gaming Commission of Ghana',
    complianceNote: 'Display currency active (GH₵); real-money sales require NLA / Gaming Commission clearance.',
    defaultRealMoneyEnabled: false,
    minAge: 18,
  },
  ZA: {
    countryName: 'South Africa',
    locale: 'en-ZA',
    regulatoryBody: 'National Gambling Board (NGB) & FICA',
    complianceNote: 'Display currency active (ZAR); real-money sales require NGB licensing & FICA verification.',
    defaultRealMoneyEnabled: false,
    minAge: 18,
  },
  AO: {
    countryName: 'Angola',
    locale: 'pt-AO',
    regulatoryBody: 'Instituto de Supervisão de Jogos (ISJ)',
    complianceNote: 'Display currency active (Kz); real-money sales require ISJ authorization.',
    defaultRealMoneyEnabled: false,
    minAge: 18,
  },
  US: {
    countryName: 'United States',
    locale: 'en-US',
    regulatoryBody: 'State Lottery Commissions & Federal Gaming Laws',
    complianceNote: 'Display currency active ($ USD); paid entries blocked until state-level gaming clearance.',
    defaultRealMoneyEnabled: false,
    minAge: 21,
  },
  KE: {
    countryName: 'Kenya',
    locale: 'en-KE',
    regulatoryBody: 'Betting Control and Licensing Board (BCLB)',
    complianceNote: 'Display currency active; real-money sales require BCLB permit confirmation.',
    defaultRealMoneyEnabled: false,
    minAge: 18,
  },
  UG: {
    countryName: 'Uganda',
    locale: 'en-UG',
    regulatoryBody: 'Lotteries and Gaming Regulatory Board (LGRB)',
    complianceNote: 'Display currency active; real-money sales require LGRB authorization.',
    defaultRealMoneyEnabled: false,
    minAge: 25,
  },
  TZ: {
    countryName: 'Tanzania',
    locale: 'en-TZ',
    regulatoryBody: 'Gaming Board of Tanzania (GBT)',
    complianceNote: 'Display currency active; real-money sales require GBT licensing.',
    defaultRealMoneyEnabled: false,
    minAge: 18,
  },
  RW: {
    countryName: 'Rwanda',
    locale: 'en-RW',
    regulatoryBody: 'Rwanda Development Board (RDB) Gaming Unit',
    complianceNote: 'Display currency active; real-money sales require RDB license confirmation.',
    defaultRealMoneyEnabled: false,
    minAge: 18,
  },
  CM: {
    countryName: 'Cameroon',
    locale: 'fr-CM',
    regulatoryBody: 'MINAT Gaming Directorate',
    complianceNote: 'Display currency active; real-money sales require local authorization.',
    defaultRealMoneyEnabled: false,
    minAge: 21,
  },
  CI: {
    countryName: "Côte d'Ivoire",
    locale: 'fr-CI',
    regulatoryBody: 'LONACI / Ministry of Economy',
    complianceNote: 'Display currency active; real-money sales require LONACI clearance.',
    defaultRealMoneyEnabled: false,
    minAge: 18,
  },
  EG: {
    countryName: 'Egypt',
    locale: 'en-EG',
    regulatoryBody: 'Egyptian Ministry of Tourism & Financial Regulators',
    complianceNote: 'Display currency active; real-money gaming restricted pending legal review.',
    defaultRealMoneyEnabled: false,
    minAge: 21,
  },
  GB: {
    countryName: 'United Kingdom',
    locale: 'en-GB',
    regulatoryBody: 'UK Gambling Commission (UKGC)',
    complianceNote: 'Display currency active; real-money sales require UKGC remote license.',
    defaultRealMoneyEnabled: false,
    minAge: 18,
  },
  DE: {
    countryName: 'Germany',
    locale: 'de-DE',
    regulatoryBody: 'GGL / EU Member State Gaming Authorities',
    complianceNote: 'Display currency active; real-money sales require GGL licensing.',
    defaultRealMoneyEnabled: false,
    minAge: 18,
  },
  CA: {
    countryName: 'Canada',
    locale: 'en-CA',
    regulatoryBody: 'Provincial Gaming Commissions (AGCO / BCLC / etc.)',
    complianceNote: 'Display currency active; real-money sales require provincial registration.',
    defaultRealMoneyEnabled: false,
    minAge: 19,
  },
  AE: {
    countryName: 'United Arab Emirates',
    locale: 'en-AE',
    regulatoryBody: 'GCGRA (UAE)',
    complianceNote: 'Display currency active; real-money sales require GCGRA license.',
    defaultRealMoneyEnabled: false,
    minAge: 21,
  },
  IN: {
    countryName: 'India',
    locale: 'en-IN',
    regulatoryBody: 'State Lottery & GST Gaming Regulations',
    complianceNote: 'Display currency active; real-money sales require state-level compliance.',
    defaultRealMoneyEnabled: false,
    minAge: 18,
  },
  BR: {
    countryName: 'Brazil',
    locale: 'pt-BR',
    regulatoryBody: 'Secretaria de Prêmios e Apostas (SPA/MF)',
    complianceNote: 'Display currency active; real-money sales require SPA authorization.',
    defaultRealMoneyEnabled: false,
    minAge: 18,
  },
  AU: {
    countryName: 'Australia',
    locale: 'en-AU',
    regulatoryBody: 'ACMA / State & Territory Regulators',
    complianceNote: 'Display currency active; real-money sales require state license.',
    defaultRealMoneyEnabled: false,
    minAge: 18,
  },
  JP: {
    countryName: 'Japan',
    locale: 'ja-JP',
    regulatoryBody: 'Japanese Penal Code / Public Lottery Laws',
    complianceNote: 'Display currency active; paid lotteries restricted under Japanese law.',
    defaultRealMoneyEnabled: false,
    minAge: 20,
  },
};

const FALLBACK_NGN_RATES: Record<string, number> = {
  NGN: 1,
  USD: 0.00064,
  GHS: 0.0098,
  ZAR: 0.0115,
  AOA: 0.585,
  KES: 0.082,
  GBP: 0.0005,
  EUR: 0.00059,
  CAD: 0.00089,
  AED: 0.00235,
  UGX: 2.36,
  TZS: 1.68,
  RWF: 0.87,
  XOF: 0.388,
  XAF: 0.388,
  EGP: 0.031,
  MAD: 0.0063,
  INR: 0.054,
  BRL: 0.0036,
  AUD: 0.00098,
  JPY: 0.097,
  CNY: 0.0046,
  CHF: 0.00056,
};

interface CountryCatalogItem {
  countryCode: string;
  countryName: string;
  currencyCode: string;
  currencyName: string;
  currencySymbol: string;
  locale: string;
  decimals: number;
  flag: string;
  regulatoryBody: string;
  complianceNote: string;
  defaultRealMoneyEnabled: boolean;
  minAge: number;
  kycThresholdNgn: number;
  isKnownCountry: boolean;
}

const PRIORITY_COUNTRIES = ['NG', 'GH', 'ZA', 'AO', 'US', 'KE', 'GB', 'DE', 'CA', 'AE'];

const ALL_COUNTRIES_CATALOG: CountryCatalogItem[] = Object.keys(COUNTRY_TO_CURRENCY_SEEDS)
  .sort((a, b) => {
    const idxA = PRIORITY_COUNTRIES.indexOf(a);
    const idxB = PRIORITY_COUNTRIES.indexOf(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return resolveCountryName(a).localeCompare(resolveCountryName(b));
  })
  .map((code) => {
    const upper = code.toUpperCase();
    const currencyCode = COUNTRY_TO_CURRENCY_SEEDS[upper] || 'USD';
    const override = JURISDICTION_OVERRIDES[upper];
    const countryName = override?.countryName || resolveCountryName(upper);
    return {
      countryCode: upper,
      countryName,
      currencyCode,
      currencyName: resolveCurrencyName(currencyCode),
      currencySymbol: resolveCurrencySymbol(currencyCode),
      locale: override?.locale || `en-${upper}`,
      decimals: resolveCurrencyDecimals(currencyCode),
      flag: isoCodeToFlag(upper),
      regulatoryBody: override?.regulatoryBody || `${countryName} National Gaming & Financial Authority`,
      complianceNote:
        override?.complianceNote ||
        `Display currency (${currencyCode}) active for browsing; real-money gaming disabled until configured in Owner Dashboard.`,
      defaultRealMoneyEnabled: override?.defaultRealMoneyEnabled ?? false,
      minAge: override?.minAge ?? 18,
      kycThresholdNgn: override?.kycThresholdNgn ?? DEFAULT_KYC_THRESHOLD_NGN,
      isKnownCountry: true,
    };
  });

const COUNTRY_CATALOG_MAP = new Map<string, CountryCatalogItem>(
  ALL_COUNTRIES_CATALOG.map((item) => [item.countryCode, item])
);

const PRIMARY_CURRENCY_META = new Map<string, CountryCatalogItem>();
for (const item of ALL_COUNTRIES_CATALOG) {
  if (!PRIMARY_CURRENCY_META.has(item.currencyCode)) {
    PRIMARY_CURRENCY_META.set(item.currencyCode, item);
  }
}

let cachedFxBundle: FxRateBundle = {
  baseCurrency: 'NGN',
  rates: { ...FALLBACK_NGN_RATES },
  provider: 'nyvora_baseline_ngn_rates',
  fetchedAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + FX_CACHE_TTL_MS).toISOString(),
  stale: true,
};
let lastLiveFxFetchMs = 0;
let pendingFxPromise: Promise<FxRateBundle> | null = null;

export function getCachedFxBundle(): FxRateBundle {
  return cachedFxBundle;
}

export async function getLiveFxBundle(forceRefresh = false): Promise<FxRateBundle> {
  const nowMs = Date.now();
  if (!forceRefresh && !cachedFxBundle.stale && nowMs - lastLiveFxFetchMs < FX_CACHE_TTL_MS) {
    return cachedFxBundle;
  }
  if (pendingFxPromise) return pendingFxPromise;

  pendingFxPromise = (async () => {
    const fetchedAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + FX_CACHE_TTL_MS).toISOString();

    if (typeof fetch === 'function') {
      // Provider 1: open.er-api.com (NGN base, CORS-enabled, no API key required)
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const res = await fetch('https://open.er-api.com/v6/latest/NGN', {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        clearTimeout(timer);
        if (res.ok) {
          const json = (await res.json()) as {
            result?: string;
            rates?: Record<string, number>;
          };
          if (json.result === 'success' && json.rates && typeof json.rates.USD === 'number') {
            const normalized: Record<string, number> = { ...FALLBACK_NGN_RATES, NGN: 1 };
            for (const [code, val] of Object.entries(json.rates)) {
              if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
                normalized[code.toUpperCase()] = val;
              }
            }
            cachedFxBundle = {
              baseCurrency: 'NGN',
              rates: normalized,
              provider: 'open.er-api.com',
              fetchedAt,
              expiresAt,
              stale: false,
            };
            lastLiveFxFetchMs = Date.now();
            return cachedFxBundle;
          }
        }
      } catch {
        // Fallback to Provider 2
      }

      // Provider 2: jsDelivr currency-api
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(
          'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/ngn.json',
          {
            signal: controller.signal,
            headers: { Accept: 'application/json' },
          }
        );
        clearTimeout(timer);
        if (res.ok) {
          const json = (await res.json()) as { ngn?: Record<string, number> };
          if (json.ngn && typeof json.ngn.usd === 'number') {
            const normalized: Record<string, number> = { ...FALLBACK_NGN_RATES, NGN: 1 };
            for (const [code, val] of Object.entries(json.ngn)) {
              if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
                normalized[code.toUpperCase()] = val;
              }
            }
            cachedFxBundle = {
              baseCurrency: 'NGN',
              rates: normalized,
              provider: 'fawazahmed0/currency-api',
              fetchedAt,
              expiresAt,
              stale: false,
            };
            lastLiveFxFetchMs = Date.now();
            return cachedFxBundle;
          }
        }
      } catch {
        // Keep baseline/cached rates cleanly
      }
    }

    return cachedFxBundle;
  })();

  try {
    return await pendingFxPromise;
  } finally {
    pendingFxPromise = null;
  }
}

export function isValidIsoCountryCode(code?: string | null): boolean {
  const upper = String(code || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper) || upper === 'XX') return false;
  if (COUNTRY_CATALOG_MAP.has(upper)) return true;
  const resolved = resolveCountryName(upper);
  return resolved !== upper;
}

export function normalizeComplianceStatus(
  raw?: string | null,
  fallbackEnabled?: boolean
): CountryComplianceStatus {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'real_money_enabled' || s === 'confirmed' || s === 'enabled') {
    return 'real_money_enabled';
  }
  if (s === 'watch_only' || s === 'browse_only') return 'watch_only';
  if (s === 'unsupported' || s === 'unconfigured' || s === 'unknown') return 'unsupported';
  if (s === 'blocked' || s === 'restricted' || s === 'disabled') return 'blocked';
  if (s === 'compliance_pending' || s === 'pending') return 'compliance_pending';
  return fallbackEnabled ? 'real_money_enabled' : 'compliance_pending';
}

export function resolveCountryRuleFromMap(
  countryCode: string,
  rulesMap?: Record<string, Partial<CountryRule>> | null,
  defaultKycThresholdNgn = DEFAULT_KYC_THRESHOLD_NGN
): CountryRule {
  const upper = String(countryCode || 'NG').trim().toUpperCase();
  const base = COUNTRY_CATALOG_MAP.get(upper);
  const rawOverride =
    rulesMap && typeof rulesMap === 'object' ? rulesMap[upper] : undefined;

  const status = rawOverride
    ? normalizeComplianceStatus(rawOverride.complianceStatus, rawOverride.realMoneyEnabled)
    : base?.defaultRealMoneyEnabled
      ? 'real_money_enabled'
      : base
        ? 'compliance_pending'
        : 'unsupported';

  const realMoneyEnabled = status === 'real_money_enabled';
  return {
    countryCode: upper,
    realMoneyEnabled,
    complianceStatus: status,
    minAge: Number(rawOverride?.minAge ?? base?.minAge ?? 18),
    kycThresholdNgn: Number(
      rawOverride?.kycThresholdNgn ?? base?.kycThresholdNgn ?? defaultKycThresholdNgn
    ),
    regulatoryBody: String(
      rawOverride?.regulatoryBody ||
        base?.regulatoryBody ||
        `${resolveCountryName(upper)} Regulatory Authority`
    ),
    complianceNote: String(
      rawOverride?.complianceNote ||
        base?.complianceNote ||
        'Display currency active; real-money gaming disabled until configured.'
    ),
    updatedAt: String(rawOverride?.updatedAt || new Date().toISOString()),
  };
}

export function getCurrencyMeta(currencyCode?: string | null): {
  currencyCode: string;
  currencySymbol: string;
  locale: string;
  decimals: number;
  countryCode: string;
  flag: string;
} {
  const upper = String(currencyCode || 'NGN').trim().toUpperCase() || 'NGN';
  const match = PRIMARY_CURRENCY_META.get(upper);
  if (match) {
    return {
      currencyCode: match.currencyCode,
      currencySymbol: match.currencySymbol,
      locale: match.locale,
      decimals: match.decimals,
      countryCode: match.countryCode,
      flag: match.flag,
    };
  }
  return {
    currencyCode: upper,
    currencySymbol: resolveCurrencySymbol(upper),
    locale: 'en-US',
    decimals: resolveCurrencyDecimals(upper),
    countryCode: 'GLOBAL',
    flag: '💱',
  };
}

export function makeMoneyDisplay(
  amountNgn: number,
  currencyCode = 'NGN',
  fxBundle: FxRateBundle = cachedFxBundle
): MoneyDisplay {
  const safeNgn = Number.isFinite(Number(amountNgn)) ? Number(amountNgn) : 0;
  const requestedCur = String(currencyCode || 'NGN').trim().toUpperCase() || 'NGN';
  const rawRate = requestedCur === 'NGN' ? 1 : fxBundle.rates[requestedCur];
  const hasRate = Boolean(rawRate && Number.isFinite(rawRate) && rawRate > 0);
  const activeCur = hasRate ? requestedCur : 'NGN';
  const rate = activeCur === 'NGN' ? 1 : (rawRate as number);
  const meta = getCurrencyMeta(activeCur);
  const converted =
    activeCur === 'NGN'
      ? Math.round(safeNgn)
      : Number((safeNgn * rate).toFixed(meta.decimals));

  let formatted = `${meta.currencySymbol}${converted.toLocaleString('en-US', {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  })}`;
  try {
    formatted = `${meta.currencySymbol}${converted.toLocaleString(meta.locale, {
      minimumFractionDigits: meta.decimals,
      maximumFractionDigits: meta.decimals,
    })}`;
  } catch {
    // keep en-US fallback
  }

  const formattedCanonical = `₦${Math.round(safeNgn).toLocaleString('en-NG')}`;
  return {
    canonicalCurrency: 'NGN',
    canonicalAmount: safeNgn,
    displayCurrency: meta.currencyCode,
    displayAmount: converted,
    currencySymbol: meta.currencySymbol,
    formatted,
    formattedCanonical,
    fxRate: rate,
    fxProvider: fxBundle.provider,
    fxFetchedAt: fxBundle.fetchedAt,
  };
}

export function buildSupportedCountriesWithRules(
  rulesMap?: Record<string, Partial<CountryRule>> | null,
  fxBundle: FxRateBundle = cachedFxBundle,
  defaultKycThresholdNgn = DEFAULT_KYC_THRESHOLD_NGN
): CountryOption[] {
  return ALL_COUNTRIES_CATALOG.map((c) => {
    const rule = resolveCountryRuleFromMap(c.countryCode, rulesMap, defaultKycThresholdNgn);
    const rate = c.currencyCode === 'NGN' ? 1 : fxBundle.rates[c.currencyCode] ?? null;
    const fxAvailable = Boolean(rate && Number.isFinite(rate) && rate > 0);
    return {
      countryCode: c.countryCode,
      countryName: c.countryName,
      currencyCode: c.currencyCode,
      currencySymbol: c.currencySymbol,
      locale: c.locale,
      decimals: c.decimals,
      flag: c.flag,
      regulatoryBody: rule.regulatoryBody,
      complianceNote: rule.complianceNote,
      fxRateFromNgn: fxAvailable ? rate : null,
      fxAvailable,
      realMoneyEnabled: rule.realMoneyEnabled,
      complianceStatus: rule.complianceStatus,
      minAge: rule.minAge,
      kycThresholdNgn: rule.kycThresholdNgn,
    };
  });
}

export function buildSupportedCurrenciesList(
  fxBundle: FxRateBundle = cachedFxBundle
): SupportedCurrencyOption[] {
  const seen = new Set<string>();
  const list: SupportedCurrencyOption[] = [];

  for (const c of ALL_COUNTRIES_CATALOG) {
    if (seen.has(c.currencyCode)) continue;
    seen.add(c.currencyCode);
    const rate = c.currencyCode === 'NGN' ? 1 : fxBundle.rates[c.currencyCode];
    const validRate = rate && Number.isFinite(rate) && rate > 0 ? rate : 0;
    list.push({
      currencyCode: c.currencyCode,
      currencySymbol: c.currencySymbol,
      decimals: c.decimals,
      fxRateFromNgn: validRate,
      sampleCountries: [c.countryCode],
    });
  }

  for (const [code, rate] of Object.entries(fxBundle.rates)) {
    const upper = code.trim().toUpperCase();
    if (seen.has(upper) || !/^[A-Z]{3}$/.test(upper)) continue;
    if (!Number.isFinite(rate) || rate <= 0) continue;
    seen.add(upper);
    list.push({
      currencyCode: upper,
      currencySymbol: resolveCurrencySymbol(upper),
      decimals: resolveCurrencyDecimals(upper),
      fxRateFromNgn: rate,
      sampleCountries: ['GLOBAL'],
    });
  }

  const top = ['NGN', 'GHS', 'ZAR', 'AOA', 'USD', 'KES', 'GBP', 'EUR'];
  return list.sort((a, b) => {
    const ia = top.indexOf(a.currencyCode);
    const ib = top.indexOf(b.currencyCode);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.currencyCode.localeCompare(b.currencyCode);
  });
}

export function getCountryOptionForLocale(
  countryCode?: string | null,
  currencyCode?: string | null,
  rulesMap?: Record<string, Partial<CountryRule>> | null,
  fxBundle: FxRateBundle = cachedFxBundle,
  defaultKycThresholdNgn = DEFAULT_KYC_THRESHOLD_NGN
): CountryOption {
  const upperCountry = String(countryCode || '').trim().toUpperCase();
  const upperCur = String(currencyCode || '').trim().toUpperCase();

  let spec = upperCountry ? COUNTRY_CATALOG_MAP.get(upperCountry) : undefined;
  if (!spec && upperCur) {
    spec = PRIMARY_CURRENCY_META.get(upperCur);
  }
  if (!spec && upperCountry && isValidIsoCountryCode(upperCountry)) {
    const cur = COUNTRY_TO_CURRENCY_SEEDS[upperCountry] || upperCur || 'USD';
    const name = resolveCountryName(upperCountry);
    spec = {
      countryCode: upperCountry,
      countryName: name,
      currencyCode: cur,
      currencyName: resolveCurrencyName(cur),
      currencySymbol: resolveCurrencySymbol(cur),
      locale: `en-${upperCountry}`,
      decimals: resolveCurrencyDecimals(cur),
      flag: isoCodeToFlag(upperCountry),
      regulatoryBody: `${name} Regulatory Authority`,
      complianceNote: `${name} (${upperCountry}) display currency active; real-money gaming disabled until configured.`,
      defaultRealMoneyEnabled: false,
      minAge: 18,
      kycThresholdNgn: defaultKycThresholdNgn,
      isKnownCountry: false,
    };
  }
  if (!spec) {
    spec = COUNTRY_CATALOG_MAP.get('NG') || ALL_COUNTRIES_CATALOG[0];
  }

  const rule = resolveCountryRuleFromMap(spec.countryCode, rulesMap, defaultKycThresholdNgn);
  const effectiveCur = upperCur || spec.currencyCode;
  const rate = effectiveCur === 'NGN' ? 1 : fxBundle.rates[effectiveCur] ?? null;
  const fxAvailable = Boolean(rate && Number.isFinite(rate) && rate > 0);
  const curMeta = getCurrencyMeta(effectiveCur);

  return {
    countryCode: spec.countryCode,
    countryName: spec.countryName,
    currencyCode: curMeta.currencyCode,
    currencySymbol: curMeta.currencySymbol,
    locale: curMeta.locale,
    decimals: curMeta.decimals,
    flag: spec.flag,
    regulatoryBody: rule.regulatoryBody,
    complianceNote: rule.complianceNote,
    fxRateFromNgn: fxAvailable ? rate : null,
    fxAvailable,
    realMoneyEnabled: rule.realMoneyEnabled,
    complianceStatus: rule.complianceStatus,
    minAge: rule.minAge,
    kycThresholdNgn: rule.kycThresholdNgn,
  };
}
