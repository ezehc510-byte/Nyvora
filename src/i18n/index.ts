/**
 * FD53 i18n runtime.
 *
 * Shared by the FD53 platform (system messages, notifications, emails, API
 * errors) and by every FD53 app (UI). A translation is always:
 *   translate(language, "nav.home") -> "Accueil"
 * with `{placeholder}` interpolation:
 *   translate("fr", "notif.deposit.body", { amount: "₦5,000" })
 *
 * Any BCP 47 tag is accepted. Lookups fall back through the most specific
 * catalog to the least specific, then to English, then to the key itself, so a
 * language can ship partially translated without ever breaking a screen:
 *
 *   zh-Hant-TW -> zh-Hant -> zh -> en -> key
 *   pt-BR      -> pt      -> en -> key
 *   en-GB      -> en      -> key
 */
export * from "./languages";
export { CATALOGS, type Catalog } from "./catalogs";

import { CATALOGS, type Catalog } from "./catalogs";
import {
  DEFAULT_LANGUAGE,
  normalizeLanguage,
  parseLanguageTag,
  resolveLanguage,
} from "./languages";

export type TranslationVars = Record<string, string | number | undefined | null>;

function interpolate(template: string, vars?: TranslationVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = vars[key];
    return value === undefined || value === null ? match : String(value);
  });
}

/**
 * Catalog lookup order for a tag, most specific first:
 * exact tag, language+script, base language, English.
 */
export function catalogChain(language?: string | null): string[] {
  const tag = resolveLanguage(language);
  const parsed = parseLanguageTag(tag);
  const chain = [tag];

  if (parsed?.script) {
    const scriptTag = `${parsed.language}-${parsed.script}`;
    if (!chain.includes(scriptTag)) chain.push(scriptTag);
  }
  if (parsed && !chain.includes(parsed.language)) chain.push(parsed.language);
  if (!chain.includes(DEFAULT_LANGUAGE)) chain.push(DEFAULT_LANGUAGE);

  return chain;
}

const mergedCache = new Map<string, Catalog>();

/** The catalog for a language, with English filling in any missing keys. */
export function catalogFor(language?: string | null): Catalog {
  const chain = catalogChain(language);
  const cacheKey = chain.join("|");
  const cached = mergedCache.get(cacheKey);
  if (cached) return cached;

  const merged: Catalog = {};
  // Apply least specific first so more specific catalogs win.
  for (const code of [...chain].reverse()) {
    if (CATALOGS[code]) Object.assign(merged, CATALOGS[code]);
  }
  mergedCache.set(cacheKey, merged);
  return merged;
}

/**
 * Translate one key. Falls back through the catalog chain to English, then to
 * the key itself so a missing string is visible in QA without throwing.
 */
export function translate(
  language: string | null | undefined,
  key: string,
  vars?: TranslationVars,
): string {
  const catalog = catalogFor(language);
  const template = catalog[key] ?? CATALOGS[DEFAULT_LANGUAGE][key] ?? key;
  return interpolate(template, vars);
}

/** A bound translator for one language: `const t = translator(lang)`. */
export function translator(language: string | null | undefined) {
  const code = resolveLanguage(language);
  const catalog = catalogFor(code);
  return (key: string, vars?: TranslationVars): string => {
    const template = catalog[key] ?? CATALOGS[DEFAULT_LANGUAGE][key] ?? key;
    return interpolate(template, vars);
  };
}

/**
 * Does this language have its own translation for a key (rather than relying on
 * English)? Used by dashboards to show translation coverage.
 */
export function hasTranslation(
  language: string | null | undefined,
  key: string,
): boolean {
  const normalized = normalizeLanguage(language);
  if (!normalized) return false;
  return catalogChain(normalized).some(
    (code) => code !== DEFAULT_LANGUAGE && Boolean(CATALOGS[code]?.[key]),
  );
}

/** Percentage of English keys this language translates itself. */
export function translationCoverage(language: string | null | undefined): number {
  const englishKeys = Object.keys(CATALOGS[DEFAULT_LANGUAGE] ?? {});
  if (englishKeys.length === 0) return 0;
  const translated = englishKeys.filter((key) => hasTranslation(language, key)).length;
  return Math.round((translated / englishKeys.length) * 100);
}

/** Locale tag for `Intl` APIs — the canonical tag itself, e.g. `pt-BR`. */
export function localeTag(language?: string | null): string {
  return resolveLanguage(language);
}

export function formatNumber(
  language: string | null | undefined,
  value: number,
  options?: Intl.NumberFormatOptions,
): string {
  try {
    return new Intl.NumberFormat(localeTag(language), options).format(value);
  } catch {
    return String(value);
  }
}

export function formatDate(
  language: string | null | undefined,
  value: Date | number | string,
  options?: Intl.DateTimeFormatOptions,
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  try {
    return new Intl.DateTimeFormat(localeTag(language), options).format(date);
  } catch {
    return date.toISOString();
  }
}
