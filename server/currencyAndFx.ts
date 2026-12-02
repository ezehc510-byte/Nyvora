import type { Request } from 'express';
import { fd53InsertRow, fd53ListRows, fd53PatchRow } from './fd53Client.ts';
import {
  COUNTRY_TO_CURRENCY_SEEDS,
  isoCodeToFlag,
  resolveCountryName,
  resolveCurrencyDecimals,
  resolveCurrencyName,
  resolveCurrencySymbol,
} from './isoCountries.ts';

export const CANONICAL_BASE_CURRENCY = 'NGN';
export const FX_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const DEFAULT_KYC_THRESHOLD_NGN = 250000;

export interface CountryCurrencySpec {
  countryCode: string; // ISO 3166-1 alpha-2
  countryName: string;
  currencyCode: string; // ISO 4217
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

export type CountryComplianceStatus =
  | 'real_money_enabled'
  | 'compliance_pending'
  | 'watch_only'
  | 'unsupported'
  | 'blocked';

export function normalizeComplianceStatus(
  raw?: string | null,
  fallbackEnabled?: boolean
): CountryComplianceStatus {
  const s = String(raw || '')
    .trim()
    .toLowerCase();
  if (s === 'real_money_enabled' || s === 'confirmed' || s === 'enabled') {
    return 'real_money_enabled';
  }
  if (s === 'watch_only' || s === 'browse_only') return 'watch_only';
  if (s === 'unsupported' || s === 'unconfigured' || s === 'unknown') return 'unsupported';
  if (s === 'blocked' || s === 'restricted' || s === 'disabled') return 'blocked';
  if (s === 'compliance_pending' || s === 'pending') return 'compliance_pending';
  return fallbackEnabled ? 'real_money_enabled' : 'compliance_pending';
}

export function normalizeCountryComplianceRule(
  rule: Partial<CountryComplianceRule> & { countryCode: string }
): CountryComplianceRule {
  const status = normalizeComplianceStatus(
    rule.complianceStatus,
    rule.realMoneyEnabled
  );
  const realMoneyEnabled =
    typeof rule.realMoneyEnabled === 'boolean' && !rule.complianceStatus
      ? rule.realMoneyEnabled
      : status === 'real_money_enabled';
  return {
    countryCode: rule.countryCode.trim().toUpperCase(),
    realMoneyEnabled,
    complianceStatus: realMoneyEnabled
      ? 'real_money_enabled'
      : status === 'real_money_enabled'
        ? 'watch_only'
        : status,
    minAge: Number(rule.minAge || 18),
    kycThresholdNgn: Number(rule.kycThresholdNgn || DEFAULT_KYC_THRESHOLD_NGN),
    regulatoryBody: String(rule.regulatoryBody || ''),
    complianceNote: String(rule.complianceNote || ''),
    updatedAt: String(rule.updatedAt || new Date().toISOString()),
  };
}

export interface CountryComplianceRule {
  countryCode: string;
  realMoneyEnabled: boolean;
  complianceStatus: CountryComplianceStatus;
  minAge: number;
  kycThresholdNgn: number;
  regulatoryBody: string;
  complianceNote: string;
  updatedAt: string;
}

export interface SupportedCurrencyInfo {
  currencyCode: string;
  currencyName: string;
  currencySymbol: string;
  decimals: number;
  fxRateAvailable: boolean;
  fxRate: number | null;
  sampleCountryCode: string;
  flag: string;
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
    complianceNote: 'Display currency active; real-money sales require NLA / Gaming Commission clearance.',
    defaultRealMoneyEnabled: false,
    minAge: 18,
  },
  AO: {
    countryName: 'Angola',
    locale: 'pt-AO',
    regulatoryBody: 'Instituto de Supervisão de Jogos (ISJ)',
    complianceNote: 'Display currency active; real-money sales require ISJ authorization.',
    defaultRealMoneyEnabled: false,
    minAge: 18,
  },
  ZA: {
    countryName: 'South Africa',
    locale: 'en-ZA',
    regulatoryBody: 'National Gambling Board (NGB) & FICA',
    complianceNote: 'Display currency active; real-money sales require NGB licensing & FICA verification.',
    defaultRealMoneyEnabled: false,
    minAge: 18,
  },
  US: {
    countryName: 'United States',
    locale: 'en-US',
    regulatoryBody: 'State Lottery Commissions & Federal Gaming Laws',
    complianceNote: 'Display currency active; paid entries blocked until state-level gaming/sweepstakes clearance.',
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

function buildCountrySpecFromIso(
  countryCode: string,
  defaultKycThresholdNgn = DEFAULT_KYC_THRESHOLD_NGN
): CountryCurrencySpec {
  const upper = countryCode.trim().toUpperCase();
  const currencyCode = COUNTRY_TO_CURRENCY_SEEDS[upper] || 'USD';
  const override = JURISDICTION_OVERRIDES[upper];
  const isKnownCountry = Boolean(COUNTRY_TO_CURRENCY_SEEDS[upper]);
  const countryName = override?.countryName || resolveCountryName(upper);
  const currencyName = resolveCurrencyName(currencyCode);
  const currencySymbol = resolveCurrencySymbol(currencyCode);
  const decimals = resolveCurrencyDecimals(currencyCode);

  return {
    countryCode: upper,
    countryName,
    currencyCode,
    currencyName,
    currencySymbol,
    locale: override?.locale || `en-${upper}`,
    decimals,
    flag: isoCodeToFlag(upper),
    regulatoryBody:
      override?.regulatoryBody || `${countryName} National Gaming & Financial Authority`,
    complianceNote:
      override?.complianceNote ||
      `Display currency (${currencyCode}) active for browsing; real-money gaming disabled until configured in Owner Dashboard.`,
    defaultRealMoneyEnabled: override?.defaultRealMoneyEnabled ?? false,
    minAge: override?.minAge ?? 18,
    kycThresholdNgn: override?.kycThresholdNgn ?? defaultKycThresholdNgn,
    isKnownCountry,
  };
}

export const ALL_ISO_COUNTRIES: CountryCurrencySpec[] = Object.keys(COUNTRY_TO_CURRENCY_SEEDS)
  .sort((a, b) => {
    if (a === 'NG') return -1;
    if (b === 'NG') return 1;
    const priority = ['GH', 'AO', 'ZA', 'KE', 'US', 'GB', 'DE', 'CA', 'AE'];
    const idxA = priority.indexOf(a);
    const idxB = priority.indexOf(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return resolveCountryName(a).localeCompare(resolveCountryName(b));
  })
  .map((code) => buildCountrySpecFromIso(code));

// Kept for backward compatibility if any caller imports SUPPORTED_COUNTRIES directly
export const SUPPORTED_COUNTRIES: CountryCurrencySpec[] = ALL_ISO_COUNTRIES;

const COUNTRY_SPEC_MAP = new Map<string, CountryCurrencySpec>(
  ALL_ISO_COUNTRIES.map((spec) => [spec.countryCode, spec])
);

const PRIMARY_COUNTRY_BY_CURRENCY = new Map<string, CountryCurrencySpec>();
for (const spec of ALL_ISO_COUNTRIES) {
  if (!PRIMARY_COUNTRY_BY_CURRENCY.has(spec.currencyCode)) {
    PRIMARY_COUNTRY_BY_CURRENCY.set(spec.currencyCode, spec);
  }
}

export function isValidIsoCountryCode(code?: string | null): boolean {
  const upper = String(code || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper) || upper === 'XX') return false;
  if (COUNTRY_SPEC_MAP.has(upper)) return true;
  const resolved = resolveCountryName(upper);
  return resolved !== upper;
}

export function getCountrySpec(
  countryCode?: string | null,
  defaultKycThresholdNgn = DEFAULT_KYC_THRESHOLD_NGN
): CountryCurrencySpec {
  const upper = String(countryCode || '').trim().toUpperCase();
  if (!upper) {
    return COUNTRY_SPEC_MAP.get('NG') || ALL_ISO_COUNTRIES[0];
  }
  const cached = COUNTRY_SPEC_MAP.get(upper);
  if (cached) {
    return defaultKycThresholdNgn === DEFAULT_KYC_THRESHOLD_NGN
      ? cached
      : { ...cached, kycThresholdNgn: defaultKycThresholdNgn };
  }
  // Never silently fall back to NG or GH when a non-empty unknown/unsupported country code was specified
  const resolvedName = resolveCountryName(upper);
  const displayName = resolvedName && resolvedName !== upper ? resolvedName : upper;
  const fallbackCurrency = COUNTRY_TO_CURRENCY_SEEDS[upper] || 'USD';
  return {
    countryCode: upper,
    countryName: displayName,
    currencyCode: fallbackCurrency,
    currencyName: resolveCurrencyName(fallbackCurrency),
    currencySymbol: resolveCurrencySymbol(fallbackCurrency),
    locale: /^[A-Z]{2}$/.test(upper) ? `en-${upper}` : 'en-US',
    decimals: resolveCurrencyDecimals(fallbackCurrency),
    flag: /^[A-Z]{2}$/.test(upper) && upper !== 'XX' ? isoCodeToFlag(upper) : '🌍',
    regulatoryBody: `${displayName} Regulatory Authority`,
    complianceNote: `${displayName} (${upper}) is not yet configured for real-money play; browsing in watch-only mode.`,
    defaultRealMoneyEnabled: false,
    minAge: 18,
    kycThresholdNgn: defaultKycThresholdNgn,
    isKnownCountry: false,
  };
}

export function getCurrencySpec(currencyCode?: string | null): CountryCurrencySpec {
  const upper = String(currencyCode || '').trim().toUpperCase();
  const primary = PRIMARY_COUNTRY_BY_CURRENCY.get(upper);
  if (primary) return primary;

  if (/^[A-Z]{3}$/.test(upper)) {
    return {
      countryCode: 'GLOBAL',
      countryName: resolveCurrencyName(upper),
      currencyCode: upper,
      currencyName: resolveCurrencyName(upper),
      currencySymbol: resolveCurrencySymbol(upper),
      locale: 'en-US',
      decimals: resolveCurrencyDecimals(upper),
      flag: '💱',
      regulatoryBody: 'Global ISO 4217 Currency',
      complianceNote: `Live FX currency (${upper}); real-money eligibility follows your selected country.`,
      defaultRealMoneyEnabled: false,
      minAge: 18,
      kycThresholdNgn: DEFAULT_KYC_THRESHOLD_NGN,
      isKnownCountry: false,
    };
  }
  return COUNTRY_SPEC_MAP.get('NG') || ALL_ISO_COUNTRIES[0];
}

export function buildDefaultRuleForCountry(
  countryCode: string,
  defaultKycThresholdNgn = DEFAULT_KYC_THRESHOLD_NGN
): CountryComplianceRule {
  const spec = getCountrySpec(countryCode, defaultKycThresholdNgn);
  return {
    countryCode: spec.countryCode,
    realMoneyEnabled: spec.defaultRealMoneyEnabled,
    complianceStatus: spec.defaultRealMoneyEnabled
      ? 'real_money_enabled'
      : spec.isKnownCountry
        ? 'compliance_pending'
        : 'unsupported',
    minAge: spec.minAge,
    kycThresholdNgn: spec.kycThresholdNgn,
    regulatoryBody: spec.regulatoryBody,
    complianceNote: spec.complianceNote,
    updatedAt: new Date().toISOString(),
  };
}

export function getDefaultCountryRules(
  defaultKycThresholdNgn = DEFAULT_KYC_THRESHOLD_NGN
): Record<string, CountryComplianceRule> {
  const now = new Date().toISOString();
  const out: Record<string, CountryComplianceRule> = {};
  for (const c of ALL_ISO_COUNTRIES) {
    out[c.countryCode] = {
      countryCode: c.countryCode,
      realMoneyEnabled: c.defaultRealMoneyEnabled,
      complianceStatus: c.defaultRealMoneyEnabled ? 'real_money_enabled' : 'compliance_pending',
      minAge: c.minAge,
      kycThresholdNgn: defaultKycThresholdNgn,
      regulatoryBody: c.regulatoryBody,
      complianceNote: c.complianceNote,
      updatedAt: now,
    };
  }
  return out;
}

export function resolveCountryRule(
  countryCode: string,
  rulesMap: Record<string, CountryComplianceRule>,
  defaultKycThresholdNgn = DEFAULT_KYC_THRESHOLD_NGN
): CountryComplianceRule {
  const upper = String(countryCode || '').trim().toUpperCase();
  if (rulesMap[upper]) {
    return normalizeCountryComplianceRule({ ...rulesMap[upper], countryCode: upper });
  }
  return buildDefaultRuleForCountry(upper, defaultKycThresholdNgn);
}

export function getAllSupportedCurrencies(fx?: FxRateBundle): SupportedCurrencyInfo[] {
  const seen = new Set<string>();
  const list: SupportedCurrencyInfo[] = [];

  for (const c of ALL_ISO_COUNTRIES) {
    if (seen.has(c.currencyCode)) continue;
    seen.add(c.currencyCode);
    const rate = c.currencyCode === 'NGN' ? 1 : fx?.rates[c.currencyCode];
    list.push({
      currencyCode: c.currencyCode,
      currencyName: c.currencyName,
      currencySymbol: c.currencySymbol,
      decimals: c.decimals,
      fxRateAvailable: Boolean(rate && Number.isFinite(rate) && rate > 0),
      fxRate: rate && Number.isFinite(rate) && rate > 0 ? rate : null,
      sampleCountryCode: c.countryCode,
      flag: c.flag,
    });
  }

  // Dynamically discover & surface any extra valid 3-letter ISO 4217 currencies returned by live FX provider
  if (fx?.rates) {
    for (const [rawCode, rate] of Object.entries(fx.rates)) {
      const code = rawCode.trim().toUpperCase();
      if (seen.has(code)) continue;
      if (!/^[A-Z]{3}$/.test(code)) continue;
      if (!Number.isFinite(rate) || rate <= 0) continue;
      // Ignore crypto/non-ISO symbols unless recognized by Intl as ISO currency
      const resolvedName = resolveCurrencyName(code);
      if (resolvedName === code && !['XOF', 'XAF', 'XCD', 'XPF'].includes(code)) {
        continue;
      }
      seen.add(code);
      list.push({
        currencyCode: code,
        currencyName: resolvedName,
        currencySymbol: resolveCurrencySymbol(code),
        decimals: resolveCurrencyDecimals(code),
        fxRateAvailable: true,
        fxRate: rate,
        sampleCountryCode: 'GLOBAL',
        flag: '💱',
      });
    }
  }

  return list.sort((a, b) => {
    const top = ['NGN', 'USD', 'GHS', 'AOA', 'ZAR', 'KES', 'GBP', 'EUR'];
    const ia = top.indexOf(a.currencyCode);
    const ib = top.indexOf(b.currencyCode);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.currencyCode.localeCompare(b.currencyCode);
  });
}

export function detectGeoCountryFromRequest(req: Request): CountryCurrencySpec {
  const geoHeader = String(
    req.headers['cf-ipcountry'] ||
      req.headers['x-vercel-ip-country'] ||
      req.headers['x-appengine-country'] ||
      req.headers['x-country-code'] ||
      ''
  )
    .trim()
    .toUpperCase();

  if (geoHeader && geoHeader !== 'XX') {
    return getCountrySpec(geoHeader);
  }

  const acceptLang = String(req.headers['accept-language'] || '');
  const localeMatch = acceptLang.match(/[a-z]{2}[-_]([A-Za-z]{2})/);
  if (localeMatch?.[1] && isValidIsoCountryCode(localeMatch[1])) {
    return getCountrySpec(localeMatch[1].toUpperCase());
  }

  return getCountrySpec('NG');
}

export function detectCountryFromRequest(req: Request): CountryCurrencySpec {
  const queryCountry = typeof req.query.country === 'string' ? req.query.country.trim().toUpperCase() : '';
  const explicitHeader = String(req.headers['x-nyvora-country'] || '').trim().toUpperCase();

  if (queryCountry && queryCountry !== 'XX') {
    return getCountrySpec(queryCountry);
  }
  if (explicitHeader && explicitHeader !== 'XX') {
    return getCountrySpec(explicitHeader);
  }

  return detectGeoCountryFromRequest(req);
}

export interface FxRateBundle {
  baseCurrency: 'NGN';
  rates: Record<string, number>;
  provider: string;
  fetchedAt: string;
  expiresAt: string;
  stale: boolean;
}

let memoryFxCache: FxRateBundle | null = null;
let pendingFxFetch: Promise<FxRateBundle> | null = null;

async function fetchLiveNgnRatesFromProviders(): Promise<FxRateBundle> {
  const nowMs = Date.now();
  const fetchedAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + FX_CACHE_TTL_MS).toISOString();

  // Provider 1: open.er-api.com (no API key required, supports NGN base directly)
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/NGN', {
      signal: AbortSignal.timeout(7000),
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const json = (await res.json()) as {
        result?: string;
        rates?: Record<string, number>;
      };
      if (json.result === 'success' && json.rates && typeof json.rates.USD === 'number') {
        const normalizedRates: Record<string, number> = { NGN: 1 };
        for (const [k, v] of Object.entries(json.rates)) {
          if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
            normalizedRates[k.toUpperCase()] = v;
          }
        }
        return {
          baseCurrency: 'NGN',
          rates: normalizedRates,
          provider: 'open.er-api.com',
          fetchedAt,
          expiresAt,
          stale: false,
        };
      }
    }
  } catch (err) {
    console.warn('[FX Provider 1 Error]', err instanceof Error ? err.message : err);
  }

  // Provider 2: fawazahmed0 currency-api on jsDelivr CDN
  try {
    const res = await fetch(
      'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/ngn.json',
      {
        signal: AbortSignal.timeout(7000),
        headers: { Accept: 'application/json' },
      }
    );
    if (res.ok) {
      const json = (await res.json()) as { ngn?: Record<string, number> };
      if (json.ngn && typeof json.ngn.usd === 'number') {
        const normalizedRates: Record<string, number> = { NGN: 1 };
        for (const [k, v] of Object.entries(json.ngn)) {
          if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
            normalizedRates[k.toUpperCase()] = v;
          }
        }
        return {
          baseCurrency: 'NGN',
          rates: normalizedRates,
          provider: 'fawazahmed0/currency-api',
          fetchedAt,
          expiresAt,
          stale: false,
        };
      }
    }
  } catch (err) {
    console.warn('[FX Provider 2 Error]', err instanceof Error ? err.message : err);
  }

  throw new Error('Unable to reach live backend foreign-exchange rate providers');
}

const CORE_RATES_FOR_INDIVIDUAL_ROWS = ['NGN', 'USD', 'GHS', 'AOA', 'ZAR', 'KES', 'GBP', 'EUR'];

async function persistRatesToFd53(bundle: FxRateBundle): Promise<void> {
  try {
    // 1. Append immutable FX audit snapshot & full currency map into fx_rate_history
    await fd53InsertRow('fx_rate_history', {
      basecurrency: 'NGN',
      provider: bundle.provider,
      currencycount: Object.keys(bundle.rates).length,
      ratesjson: bundle.rates,
      fetchedat: bundle.fetchedAt,
      expiresat: bundle.expiresAt,
    }).catch(() => {});

    // 2. Keep core currency rows updated in fx_rates using its exact 6-column schema
    const existingRes = await fd53ListRows('fx_rates', undefined, 50);
    const existingByQuote = new Map<string, string>();
    if (existingRes.ok) {
      for (const row of existingRes.items) {
        const q = String(row.quotecurrency || '').toUpperCase();
        if (q && row.id) existingByQuote.set(q, row.id);
      }
    }

    for (const code of CORE_RATES_FOR_INDIVIDUAL_ROWS) {
      const rate = bundle.rates[code];
      if (!rate || !Number.isFinite(rate)) continue;
      const existingId = existingByQuote.get(code);
      if (existingId) {
        await fd53PatchRow('fx_rates', existingId, {
          rate,
          provider: bundle.provider,
          fetchedat: bundle.fetchedAt,
          expiresat: bundle.expiresAt,
        }).catch(() => {});
      } else {
        await fd53InsertRow('fx_rates', {
          basecurrency: 'NGN',
          quotecurrency: code,
          rate,
          provider: bundle.provider,
          fetchedat: bundle.fetchedAt,
          expiresat: bundle.expiresAt,
        }).catch(() => {});
      }
    }
  } catch (err) {
    console.warn('[FD53 FX Cache Persist Warning]', err);
  }
}

async function loadRatesFromFd53Cache(): Promise<FxRateBundle | null> {
  try {
    const [histRes, res] = await Promise.all([
      fd53ListRows('fx_rate_history', undefined, 10),
      fd53ListRows('fx_rates', undefined, 50),
    ]);

    const rates: Record<string, number> = { NGN: 1 };
    let provider = 'fd53_cache';
    let fetchedAt = '';
    let expiresAt = '';

    if (histRes.ok && histRes.items.length > 0) {
      const sorted = [...histRes.items].sort(
        (a, b) => Date.parse(String(b.fetchedat || '')) - Date.parse(String(a.fetchedat || ''))
      );
      const latest = sorted[0];
      const rawRates = (latest?.ratesjson as Record<string, unknown> | undefined) || {};
      const nestedAll = (rawRates.ALL as Record<string, unknown> | undefined) || rawRates;
      for (const [k, v] of Object.entries(nestedAll)) {
        if (k === 'ALL') continue;
        const n = Number(v);
        if (Number.isFinite(n) && n > 0) {
          rates[k.toUpperCase()] = n;
        }
      }
      if (latest?.fetchedat) fetchedAt = String(latest.fetchedat);
      if (latest?.expiresat) expiresAt = String(latest.expiresat);
      if (latest?.provider) provider = String(latest.provider);
    }

    if (res.ok) {
      for (const row of res.items) {
        const code = String(row.quotecurrency || '').toUpperCase();
        if (!code || code === 'ALL_RATES_BUNDLE') continue;
        const rate = Number(row.rate || 0);
        if (Number.isFinite(rate) && rate > 0) {
          rates[code] = rate;
          if (!fetchedAt && row.fetchedat) fetchedAt = String(row.fetchedat);
          if (!expiresAt && row.expiresat) expiresAt = String(row.expiresat);
          if (row.provider) provider = String(row.provider);
        }
      }
    }

    if (Object.keys(rates).length <= 1 || !fetchedAt) return null;
    const expired = !expiresAt || Date.parse(expiresAt) <= Date.now();
    return {
      baseCurrency: 'NGN',
      rates,
      provider,
      fetchedAt,
      expiresAt: expiresAt || fetchedAt,
      stale: expired,
    };
  } catch {
    return null;
  }
}

export async function getFxHistory(limit = 30): Promise<
  Array<{
    id: string;
    baseCurrency: string;
    provider: string;
    currencyCount: number;
    sampleRates: Record<string, number>;
    fetchedAt: string;
    expiresAt: string;
  }>
> {
  const res = await fd53ListRows('fx_rate_history', undefined, Math.min(100, Math.max(1, limit)));
  if (!res.ok) return [];
  return res.items
    .map((r) => {
      const rawJson = (r.ratesjson as Record<string, unknown> | undefined) || {};
      const sampleRates: Record<string, number> = {};
      for (const k of ['USD', 'GHS', 'AOA', 'ZAR', 'KES', 'GBP', 'EUR']) {
        const val = Number(rawJson[k]);
        if (Number.isFinite(val) && val > 0) sampleRates[k] = val;
      }
      return {
        id: r.id,
        baseCurrency: String(r.basecurrency || 'NGN'),
        provider: String(r.provider || 'unknown'),
        currencyCount: Number(r.currencycount || 0),
        sampleRates,
        fetchedAt: String(r.fetchedat || r.createdAt || ''),
        expiresAt: String(r.expiresat || ''),
      };
    })
    .sort((a, b) => Date.parse(b.fetchedAt) - Date.parse(a.fetchedAt));
}

export async function getFxRates(forceRefresh = false): Promise<FxRateBundle> {
  const now = Date.now();
  if (
    !forceRefresh &&
    memoryFxCache &&
    Date.parse(memoryFxCache.expiresAt) > now
  ) {
    return memoryFxCache;
  }

  if (pendingFxFetch && !forceRefresh) {
    return pendingFxFetch;
  }

  pendingFxFetch = (async () => {
    if (!forceRefresh) {
      const fd53Cached = await loadRatesFromFd53Cache();
      if (fd53Cached && !fd53Cached.stale) {
        memoryFxCache = fd53Cached;
        return fd53Cached;
      }
    }

    try {
      const fresh = await fetchLiveNgnRatesFromProviders();
      memoryFxCache = fresh;
      void persistRatesToFd53(fresh);
      return fresh;
    } catch (err) {
      if (memoryFxCache) {
        return { ...memoryFxCache, stale: true };
      }
      const fd53Fallback = await loadRatesFromFd53Cache();
      if (fd53Fallback) {
        memoryFxCache = fd53Fallback;
        return fd53Fallback;
      }
      throw err;
    }
  })();

  try {
    return await pendingFxFetch;
  } finally {
    pendingFxFetch = null;
  }
}

export interface MoneyDisplay {
  canonicalCurrency: 'NGN';
  canonicalAmount: number;
  displayCurrency: string;
  displayAmount: number;
  currencySymbol: string;
  formatted: string;
  formattedCanonical: string;
  fxRate: number;
  fxProvider: string;
  fxFetchedAt: string;
  fxFallbackApplied?: boolean;
  requestedCurrency?: string;
  fallbackReason?: string;
}

export function formatCurrencyAmount(amount: number, currencyCode: string): string {
  const spec = getCurrencySpec(currencyCode);
  const absVal = Math.abs(amount);
  const decimals =
    currencyCode.toUpperCase() === 'NGN' && Number.isInteger(amount)
      ? 0
      : spec.decimals;
  const formattedDigits = absVal.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const sign = amount < 0 ? '-' : '';
  const needsSpace =
    spec.currencySymbol.length > 1 &&
    spec.currencySymbol !== 'GH₵' &&
    spec.currencySymbol !== 'CA$' &&
    spec.currencySymbol !== 'A$';
  return `${sign}${spec.currencySymbol}${needsSpace ? ' ' : ''}${formattedDigits}`;
}

export function convertFromNgn(
  amountNgn: number,
  targetCurrency: string,
  fx: FxRateBundle
): MoneyDisplay {
  const requested = String(targetCurrency || CANONICAL_BASE_CURRENCY).trim().toUpperCase();
  const hasDirectRate =
    requested === 'NGN' ||
    (typeof fx.rates[requested] === 'number' &&
      Number.isFinite(fx.rates[requested]) &&
      fx.rates[requested] > 0);

  let effectiveCode = requested;
  let fxFallbackApplied = false;
  let fallbackReason: string | undefined;

  if (!hasDirectRate) {
    fxFallbackApplied = true;
    fallbackReason = `FX quote unavailable for ${requested}; displaying fallback currency.`;
    effectiveCode = typeof fx.rates.USD === 'number' && fx.rates.USD > 0 ? 'USD' : 'NGN';
  }

  const spec = getCurrencySpec(effectiveCode);
  const rate = effectiveCode === 'NGN' ? 1 : fx.rates[effectiveCode];
  const factor = Math.pow(10, spec.decimals);
  const displayAmount =
    effectiveCode === 'NGN'
      ? Number(amountNgn.toFixed(2))
      : Math.round(amountNgn * rate * factor) / factor;

  return {
    canonicalCurrency: 'NGN',
    canonicalAmount: Number(amountNgn.toFixed(2)),
    displayCurrency: effectiveCode,
    displayAmount,
    currencySymbol: spec.currencySymbol,
    formatted: formatCurrencyAmount(displayAmount, effectiveCode),
    formattedCanonical: formatCurrencyAmount(amountNgn, 'NGN'),
    fxRate: rate,
    fxProvider: fx.provider,
    fxFetchedAt: fx.fetchedAt,
    ...(fxFallbackApplied
      ? {
          fxFallbackApplied: true,
          requestedCurrency: requested,
          fallbackReason,
        }
      : {}),
  };
}

export function convertDisplayToNgn(
  displayAmount: number,
  sourceCurrency: string,
  fx: FxRateBundle
): {
  canonicalAmountNgn: number;
  fxRate: number;
  fxProvider: string;
  fxFetchedAt: string;
} {
  const code = String(sourceCurrency || CANONICAL_BASE_CURRENCY).toUpperCase();
  if (code === 'NGN') {
    return {
      canonicalAmountNgn: Number(displayAmount.toFixed(2)),
      fxRate: 1,
      fxProvider: fx.provider,
      fxFetchedAt: fx.fetchedAt,
    };
  }
  const rateNgnToSource = fx.rates[code];
  if (!rateNgnToSource || !Number.isFinite(rateNgnToSource) || rateNgnToSource <= 0) {
    throw new Error(`Unsupported or unavailable FX conversion from ${code} to NGN`);
  }
  const canonicalAmountNgn = Number((displayAmount / rateNgnToSource).toFixed(2));
  return {
    canonicalAmountNgn,
    fxRate: rateNgnToSource,
    fxProvider: fx.provider,
    fxFetchedAt: fx.fetchedAt,
  };
}
