/**
 * FD53 language registry.
 *
 * FD53 does not ship a fixed list of supported languages. Every language or
 * locale tag that is valid under BCP 47 (and canonicalisable by the platform's
 * `Intl` implementation) is accepted: `en`, `en-US`, `fr-CA`, `zh-Hant-TW`,
 * `sr-Latn-RS`, `ar-EG`, `hi`, `ja`, `ko`, `pt-BR`, `fil`, `yue`…
 *
 * `ISO_639_1` and `COMMON_LOCALES` below are only a *discovery* index used to
 * populate pickers. They are not a support whitelist: a tag outside the index
 * still works, it simply has no pre-computed display row until it is used.
 *
 * Display names come from `Intl.DisplayNames`, text direction from
 * `Intl.Locale#textInfo`, so new languages gain names and RTL support without
 * a code change.
 */

/** A canonical BCP 47 language tag such as `en`, `pt-BR` or `zh-Hant-TW`. */
export type LanguageCode = string;

export type TextDirection = "ltr" | "rtl";

export type LanguageMeta = {
  /** Canonical BCP 47 tag. */
  code: LanguageCode;
  /** English name, for logs and admin surfaces. */
  name: string;
  /** Name in the language itself, for the picker. */
  nativeName: string;
  /** Writing direction. */
  dir: TextDirection;
  /** Region implied by the tag, when there is one (e.g. `BR` for `pt-BR`). */
  region: string;
  /** Script implied by the tag, when there is one (e.g. `Hant`). */
  script?: string;
  /** True for the fallback language. */
  isDefault?: boolean;
};

export const DEFAULT_LANGUAGE: LanguageCode = "en";

/** ISO 639-1 language codes. Discovery index only — not a support whitelist. */
const ISO_639_1 =
  "aa ab ae af ak am an ar as av ay az ba be bg bi bm bn bo br bs ca ce ch co cr cs cu cv cy " +
  "da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht " +
  "hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky " +
  "la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny " +
  "oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss " +
  "st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo " +
  "za zh zu";

/** Widely used languages that have no ISO 639-1 two-letter code. */
const ADDITIONAL_CODES = "fil ceb haw yue hmn ilo bho mai sat kok doi war pag tzm kab luo bem";

/**
 * Popular regional locales, surfaced in pickers next to their base language.
 * Any other region is still accepted when the user types or the device sends it.
 */
const COMMON_LOCALES = [
  "en-US", "en-GB", "en-AU", "en-CA", "en-IN", "en-NG", "en-ZA", "en-KE",
  "es-ES", "es-MX", "es-AR", "es-CO", "es-US", "pt-BR", "pt-PT",
  "fr-FR", "fr-CA", "fr-BE", "de-DE", "de-AT", "de-CH",
  "it-IT", "nl-NL", "nl-BE", "ru-RU", "uk-UA", "pl-PL", "tr-TR",
  "ar-SA", "ar-EG", "ar-AE", "ar-MA", "fa-IR", "he-IL", "ur-PK",
  "hi-IN", "bn-IN", "bn-BD", "ta-IN", "te-IN", "ml-IN", "kn-IN", "mr-IN", "gu-IN", "pa-IN",
  "zh-CN", "zh-TW", "zh-HK", "zh-Hans", "zh-Hant", "ja-JP", "ko-KR",
  "th-TH", "vi-VN", "id-ID", "ms-MY", "fil-PH", "sw-KE",
  "am-ET", "ha-NG", "yo-NG", "ig-NG", "zu-ZA", "af-ZA",
  "el-GR", "cs-CZ", "sk-SK", "sv-SE", "nb-NO", "da-DK", "fi-FI", "hu-HU",
  "ro-RO", "bg-BG", "hr-HR", "sr-RS", "sl-SI", "lt-LT", "lv-LV", "et-EE",
  "ca-ES", "eu-ES", "gl-ES", "is-IS", "sq-AL", "mk-MK",
  "ka-GE", "hy-AM", "az-AZ", "kk-KZ", "uz-UZ", "mn-MN",
  "ne-NP", "si-LK", "km-KH", "lo-LA", "my-MM",
  "so-SO", "rw-RW", "mg-MG",
];

/** Base languages whose default script is right-to-left (fallback only). */
const RTL_LANGUAGES = new Set([
  "ar", "arc", "arz", "ary", "ckb", "dv", "fa", "he", "khw", "ks", "ku",
  "lrc", "mzn", "nqo", "prs", "ps", "rhg", "sd", "syr", "ug", "ur", "yi",
]);

/** Scripts written right-to-left (fallback only). */
const RTL_SCRIPTS = new Set([
  "Arab", "Hebr", "Thaa", "Nkoo", "Syrc", "Adlm", "Rohg", "Mand", "Samr",
  "Yezi", "Ougr", "Phnx", "Cprt", "Armi",
]);

const BASIC_TAG = /^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/;
const POSIX_SUFFIX = /^([a-zA-Z]{2,8}(?:[-_][a-zA-Z0-9]{1,8})*)[.@].*$/;

function canonicalize(input: string): string | null {
  const raw = input.trim().replace(/_/g, "-");
  if (!raw || raw.length > 64) return null;
  try {
    if (typeof Intl !== "undefined" && typeof Intl.getCanonicalLocales === "function") {
      const [tag] = Intl.getCanonicalLocales(raw);
      if (tag) return tag;
      return null;
    }
  } catch {
    /* structurally invalid — fall through to the conservative shape check */
  }
  return BASIC_TAG.test(raw) ? raw.replace(/^[a-z]/i, (c) => c.toLowerCase()) : null;
}

/**
 * Canonicalise any locale-shaped string (BCP 47, `en_US`, `fr_FR.UTF-8`) into a
 * BCP 47 tag, or null when it is not a valid tag.
 */
export function normalizeLanguage(input?: string | null): LanguageCode | null {
  if (input === undefined || input === null) return null;
  let value = String(input);
  const posix = value.trim().match(POSIX_SUFFIX);
  if (posix) value = posix[1];
  return canonicalize(value);
}

/** Alias kept for callers that only care whether a tag is usable. */
export function isValidLanguageTag(input?: string | null): boolean {
  return normalizeLanguage(input) !== null;
}

/** Every BCP 47 tag is supported — kept as a predicate for callers. */
export function isSupportedLanguage(input?: string | null): boolean {
  return isValidLanguageTag(input);
}

/** Normalize with an explicit fallback (English by default). */
export function resolveLanguage(
  input?: string | null,
  fallback: LanguageCode = DEFAULT_LANGUAGE,
): LanguageCode {
  return normalizeLanguage(input) ?? fallback;
}

export type ParsedLanguageTag = {
  tag: string;
  language: string;
  script?: string;
  region?: string;
};

/** Split a tag into its language / script / region subtags. */
export function parseLanguageTag(input?: string | null): ParsedLanguageTag | null {
  const tag = normalizeLanguage(input);
  if (!tag) return null;
  const parts = tag.split("-");
  const language = (parts[0] ?? "").toLowerCase();
  const script = parts.find((part) => part.length === 4 && /^[A-Za-z]{4}$/.test(part));
  const region = parts.find(
    (part) => /^[A-Z]{2}$/.test(part) || /^\d{3}$/.test(part),
  );
  return { tag, language, script, region };
}

function displayName(locale: string, tag: string): string | null {
  try {
    const names = new Intl.DisplayNames([locale], { type: "language" });
    const name = names.of(tag);
    return name && name !== tag ? name : null;
  } catch {
    return null;
  }
}

/** `Intl.Locale#textInfo` across engine versions, with a script/language fallback. */
function textDirection(tag: string, parsed: ParsedLanguageTag): TextDirection {
  try {
    const locale = new Intl.Locale(tag) as Intl.Locale & {
      textInfo?: { direction?: string };
      getTextInfo?: () => { direction?: string };
    };
    const info = locale.textInfo ?? locale.getTextInfo?.();
    if (info?.direction === "rtl") return "rtl";
    if (info?.direction === "ltr") return "ltr";
  } catch {
    /* fall through to the static hints */
  }
  if (parsed.script && RTL_SCRIPTS.has(parsed.script)) return "rtl";
  if (RTL_LANGUAGES.has(parsed.language)) return "rtl";
  return "ltr";
}

function localeRegion(tag: string, parsed: ParsedLanguageTag): string {
  try {
    const locale = new Intl.Locale(tag);
    const maximized = typeof locale.maximize === "function" ? locale.maximize() : locale;
    return maximized.region ?? parsed.region ?? "";
  } catch {
    return parsed.region ?? "";
  }
}

const metaCache = new Map<string, LanguageMeta>();

/** Full metadata for any BCP 47 tag (falls back to the tag itself). */
export function languageMeta(code?: string | null): LanguageMeta {
  const tag = resolveLanguage(code);
  const cached = metaCache.get(tag);
  if (cached) return cached;

  const parsed = parseLanguageTag(tag) ?? { tag, language: DEFAULT_LANGUAGE };
  const englishName = displayName("en", tag) ?? tag;
  const nativeName = displayName(tag, tag) ?? englishName;
  const meta: LanguageMeta = {
    code: tag,
    name: englishName,
    nativeName,
    dir: textDirection(tag, parsed),
    region: localeRegion(tag, parsed),
    script: parsed.script,
    isDefault: tag === DEFAULT_LANGUAGE,
  };
  metaCache.set(tag, meta);
  return meta;
}

export function directionFor(code?: string | null): TextDirection {
  return languageMeta(code).dir;
}

/** First valid tag in a preference list, preserving its region/script. */
export function firstSupported(
  candidates: Array<string | null | undefined>,
): LanguageCode | null {
  for (const candidate of candidates) {
    const normalized = normalizeLanguage(candidate);
    if (normalized) return normalized;
  }
  return null;
}

/**
 * Parse an `Accept-Language` header, honouring q-weights, and return the most
 * preferred valid tag. Returns null when the header contains no valid tag.
 */
export function languageFromAcceptHeader(header?: string | null): LanguageCode | null {
  if (!header) return null;
  const entries = header
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().split(";");
      const qParam = params.find((p) => p.trim().startsWith("q="));
      const q = qParam ? Number(qParam.split("=")[1]) : 1;
      return { tag: tag?.trim() ?? "", q: Number.isFinite(q) ? q : 0 };
    })
    .filter((entry) => entry.tag && entry.tag !== "*")
    .sort((a, b) => b.q - a.q);
  for (const entry of entries) {
    const normalized = normalizeLanguage(entry.tag);
    if (normalized) return normalized;
  }
  return null;
}

/**
 * Detect the device/browser language. Accepts an explicit list (for tests or
 * non-browser runtimes) and otherwise reads `navigator.languages`.
 */
export function detectDeviceLanguage(
  candidates?: Array<string | null | undefined>,
): LanguageCode {
  if (candidates && candidates.length > 0) {
    return firstSupported(candidates) ?? DEFAULT_LANGUAGE;
  }
  if (typeof navigator !== "undefined") {
    const list =
      Array.isArray(navigator.languages) && navigator.languages.length
        ? [...navigator.languages]
        : [navigator.language];
    return firstSupported(list) ?? DEFAULT_LANGUAGE;
  }
  return DEFAULT_LANGUAGE;
}

let registryCache: LanguageMeta[] | null = null;

/**
 * Every language a picker can offer: ISO 639-1 languages, a curated set of
 * additional languages, and popular regional locales. English is first.
 *
 * This is a discovery index — `languageMeta("anything-valid")` still works for
 * tags that are not in it.
 */
export function availableLanguages(): LanguageMeta[] {
  if (registryCache) return registryCache;

  const codes = new Set<string>([
    ...ISO_639_1.split(" "),
    ...ADDITIONAL_CODES.split(" "),
    ...COMMON_LOCALES,
  ]);

  const byTag = new Map<string, LanguageMeta>();
  for (const code of codes) {
    const tag = normalizeLanguage(code);
    if (!tag) continue;
    const meta = languageMeta(tag);
    // Skip codes the platform has no display data for (returns the code back).
    if (meta.name === tag && tag.includes("-") === false) continue;
    byTag.set(tag, meta);
  }

  const english = languageMeta(DEFAULT_LANGUAGE);
  const rest = [...byTag.values()]
    .filter((meta) => meta.code !== DEFAULT_LANGUAGE)
    .sort((a, b) => a.name.localeCompare(b.name, "en") || a.code.localeCompare(b.code));

  registryCache = [english, ...rest];
  return registryCache;
}

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function matchScore(meta: LanguageMeta, codeQuery: string, textQuery: string): number {
  const code = meta.code.toLowerCase();
  const name = fold(meta.name);
  const native = fold(meta.nativeName);

  if (!codeQuery) return 0;
  if (code === codeQuery) return 0;
  if (code.startsWith(codeQuery)) return 1;
  if (name === textQuery || native === textQuery) return 2;
  if (name.startsWith(textQuery) || native.startsWith(textQuery)) return 3;
  if (name.includes(textQuery) || native.includes(textQuery)) return 4;
  if (code.includes(codeQuery)) return 5;
  return -1;
}

/**
 * Search every available language by code, English name or native name.
 * A valid BCP 47 tag in the query (`en-GB`, `zh-Hant-TW`) is always offered
 * even when it is not part of the discovery index.
 */
export function searchLanguages(query?: string | null, limit = 60): LanguageMeta[] {
  const raw = String(query ?? "").trim();
  const codeQuery = fold(raw);
  const textQuery = codeQuery;
  const max = Math.max(1, limit);

  const matches: Array<{ meta: LanguageMeta; score: number }> = [];
  const seen = new Set<string>();

  for (const meta of availableLanguages()) {
    const score = matchScore(meta, codeQuery, textQuery);
    if (score < 0) continue;
    matches.push({ meta, score });
    seen.add(meta.code);
  }

  const typedTag = normalizeLanguage(raw);
  if (typedTag && !seen.has(typedTag)) {
    matches.unshift({ meta: languageMeta(typedTag), score: 0 });
  }

  matches.sort(
    (a, b) =>
      a.score - b.score ||
      Number(Boolean(b.meta.isDefault)) - Number(Boolean(a.meta.isDefault)) ||
      a.meta.name.localeCompare(b.meta.name, "en") ||
      a.meta.code.localeCompare(b.meta.code),
  );

  return matches.slice(0, max).map((entry) => entry.meta);
}

/** Serialisable registry payload for `/v1/i18n/languages` and app pickers. */
export function supportedLanguagePayload() {
  return availableLanguages().map((language) => ({
    code: language.code,
    name: language.name,
    nativeName: language.nativeName,
    dir: language.dir,
    region: language.region,
    script: language.script ?? null,
    isDefault: Boolean(language.isDefault),
  }));
}
