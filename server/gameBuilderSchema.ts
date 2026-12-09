import { isValidIsoCountryCode } from './currencyAndFx.ts';
import { CARD_TOTAL_SLOTS, getSymbolForNumber } from '../src/lib/numberSymbols.ts';
import { calculateCardFinancials, type PayoutMode } from './cardFinancials.ts';

export type PrizeType =
  | 'cash'
  | 'car'
  | 'phone'
  | 'laptop'
  | 'gadget'
  | 'house'
  | 'land'
  | 'motorcycle'
  | 'custom';
export type DrawRuleMode = 'auto_when_full' | 'manual_owner';
export type CardVisibility = 'public' | 'private' | 'compliance_limited';
export type PrizeImageSource = 'upload' | 'ai_generated' | 'fallback_placeholder';
export type CardShowcaseStyle = 'standard' | 'mega_showcase';

export interface PrizeImageItem {
  imageId?: string | null;
  imageUrl: string;
  source?: PrizeImageSource | null;
  caption?: string;
  isPrimary?: boolean;
  /** Image or video. Absent means image (legacy cards). */
  mediaType?: 'image' | 'video' | null;
  /** Stored MIME type, e.g. image/jpeg or video/mp4. */
  mimeType?: string | null;
  /** Optional poster image shown before a video is played. */
  posterUrl?: string | null;
}

export interface PrizeSpec {
  prizeType: PrizeType;
  title: string;
  brand?: string;
  model?: string;
  year?: number;
  trim?: string;
  condition?: string;
  specs?: string;
  estimatedValueNgn: number;
  cashAmountNgn?: number;
  description: string;
  color?: string;
  mileage?: string;
  inspectionStatus?: string;
  vin?: string;
  imageId?: string | null;
  imageUrl?: string | null;
  imageSource?: PrizeImageSource | null;
  images?: PrizeImageItem[];
  fallbackPlaceholder?: boolean;
}

export interface DrawRulesSpec {
  mode: DrawRuleMode;
  autoDrawWhenFull: boolean;
  rulesText: string;
}

export interface FutureGameConfigInput {
  cardNumber?: number;
  emoji?: string;
  title?: string;
  gameType?: string;
  showcaseStyle?: CardShowcaseStyle;
  totalSlots?: number;
  entryPriceNgn?: number;
  entryPrice?: number;
  prizePoolNgn?: number;
  winnerPayoutNgn?: number;
  payoutMode?: PayoutMode;
  commissionBps?: number;
  commissionPercent?: number;
  winnersCount?: number;
  prizeAmountsNgn?: number[];
  prizeType?: PrizeType;
  prizeSpec?: Partial<PrizeSpec>;
  // Flat aliases accepted from forms / mobile clients
  carBrand?: string;
  carModel?: string;
  carYear?: number;
  carTrim?: string;
  carCondition?: string;
  carEstimatedValueNgn?: number;
  carDescription?: string;
  carMileage?: string;
  carInspectionStatus?: string;
  carVin?: string;
  carColor?: string;
  prizeTitle?: string;
  prizeBrand?: string;
  prizeModel?: string;
  prizeCondition?: string;
  prizeSpecs?: string;
  prizeColor?: string;
  prizeEstimatedValueNgn?: number;
  prizeDescription?: string;
  prizeImageId?: string | null;
  prizeImageUrl?: string | null;
  prizeImageSource?: PrizeImageSource | null;
  prizeImages?: Array<PrizeImageItem | string>;
  prizeFallbackPlaceholder?: boolean;
  prizeLibraryId?: string | null;
  drawRules?: Partial<DrawRulesSpec>;
  drawRuleMode?: DrawRuleMode;
  drawRulesText?: string;
  reservationTimeoutSec?: number;
  autoRenew?: boolean;
  visibility?: CardVisibility;
  allowedCountries?: string[];
  inviteCode?: string | null;
  status?: 'active' | 'open' | 'paused' | 'archived';
}

export interface NormalizedFutureGameConfig {
  cardNumber: number;
  emoji: string;
  title: string;
  gameType: string;
  showcaseStyle: CardShowcaseStyle;
  totalSlots: number;
  entryPriceNgn: number;
  prizePoolNgn: number;
  totalCollectedNgn: number;
  platformShareNgn: number;
  payoutMode: PayoutMode;
  commissionBps: number;
  winnersCount: number;
  prizeAmountsNgn: number[];
  prizeType: PrizeType;
  prizeSpec: PrizeSpec;
  prizeLibraryId: string | null;
  drawRules: DrawRulesSpec;
  reservationTimeoutSec: number;
  autoRenew: boolean;
  visibility: CardVisibility;
  allowedCountries: string[];
  inviteCode: string | null;
}

const VALID_PRIZE_TYPES = new Set<PrizeType>([
  'cash',
  'car',
  'phone',
  'laptop',
  'gadget',
  'house',
  'land',
  'motorcycle',
  'custom',
]);
const VALID_DRAW_MODES = new Set<DrawRuleMode>(['auto_when_full', 'manual_owner']);
const VALID_VISIBILITIES = new Set<CardVisibility>(['public', 'private', 'compliance_limited']);

const CAR_PRIZE_ALIASES = new Set(['vehicle', 'car_prize', 'automobile', 'car', 'suv', 'sedan', 'truck']);
const ITEM_PRIZE_ALIASES = new Set(['item', 'physical', 'merchandise', 'product', 'physical_item', 'electronics']);

export function isSupportedPrizeTypeInput(raw: unknown): boolean {
  const s = String(raw || '').trim().toLowerCase();
  return VALID_PRIZE_TYPES.has(s as PrizeType) || CAR_PRIZE_ALIASES.has(s) || ITEM_PRIZE_ALIASES.has(s);
}

export function normalizePrizeType(raw: unknown): PrizeType {
  let s = String(raw || 'cash').trim().toLowerCase();
  if (CAR_PRIZE_ALIASES.has(s)) {
    s = 'car';
  } else if (ITEM_PRIZE_ALIASES.has(s)) {
    s = 'custom';
  }
  return VALID_PRIZE_TYPES.has(s as PrizeType) ? (s as PrizeType) : 'cash';
}

export function normalizeDrawRuleMode(raw: unknown): DrawRuleMode {
  const s = String(raw || 'auto_when_full').trim().toLowerCase() as DrawRuleMode;
  return VALID_DRAW_MODES.has(s) ? s : 'auto_when_full';
}

export function normalizeCardVisibility(raw: unknown): CardVisibility {
  const s = String(raw || 'public').trim().toLowerCase() as CardVisibility;
  return VALID_VISIBILITIES.has(s) ? s : 'public';
}

export function normalizeAllowedCountries(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    if (typeof raw === 'string' && raw.trim()) {
      return raw
        .split(/[\s,;]+/)
        .map((c) => c.trim().toUpperCase())
        .filter((c) => isValidIsoCountryCode(c));
    }
    return [];
  }
  return [
    ...new Set(
      raw
        .map((c) => String(c || '').trim().toUpperCase())
        .filter((c) => isValidIsoCountryCode(c))
    ),
  ];
}

export function normalizeShowcaseStyle(raw: unknown): CardShowcaseStyle {
  return String(raw || '').trim().toLowerCase() === 'mega_showcase' ? 'mega_showcase' : 'standard';
}

export function normalizePrizeImages(params: {
  rawImages?: unknown;
  primaryImageId?: string | null;
  primaryImageUrl?: string | null;
  primaryImageSource?: PrizeImageSource | null;
}): {
  images: PrizeImageItem[];
  primaryImageId: string | null;
  primaryImageUrl: string | null;
  primaryImageSource: PrizeImageSource | null;
} {
  const list: PrizeImageItem[] = [];
  const seenUrls = new Set<string>();

  const pushEntry = (rawItem: unknown) => {
    if (!rawItem) return;
    if (typeof rawItem === 'string') {
      const url = rawItem.trim();
      if (!url || seenUrls.has(url)) return;
      seenUrls.add(url);
      list.push({ imageId: null, imageUrl: url, source: 'upload', isPrimary: list.length === 0, mediaType: 'image', mimeType: null, posterUrl: null });
      return;
    }
    if (typeof rawItem === 'object') {
      const obj = rawItem as Record<string, unknown>;
      const url = String(obj.imageUrl || obj.url || '').trim();
      const id = obj.imageId ? String(obj.imageId).trim() : null;
      if (!url || seenUrls.has(url)) return;
      seenUrls.add(url);
      list.push({
        imageId: id,
        imageUrl: url,
        source: (obj.source as PrizeImageSource | null) || 'upload',
        caption: obj.caption ? String(obj.caption).trim() : undefined,
        isPrimary: Boolean(obj.isPrimary),
        mediaType: (obj.mediaType === 'video' ? 'video' : (obj.mediaType === 'image' ? 'image' : (String(obj.mimeType || '').startsWith('video/') ? 'video' : 'image'))),
        mimeType: obj.mimeType ? String(obj.mimeType).trim() : null,
        posterUrl: obj.posterUrl ? String(obj.posterUrl).trim() : null,
      });
    }
  };

  if (Array.isArray(params.rawImages)) {
    for (const item of params.rawImages.slice(0, 16)) {
      pushEntry(item);
    }
  }

  const fallbackUrl = params.primaryImageUrl ? String(params.primaryImageUrl).trim() : '';
  if (fallbackUrl && !seenUrls.has(fallbackUrl)) {
    list.unshift({
      imageId: params.primaryImageId ? String(params.primaryImageId).trim() : null,
      imageUrl: fallbackUrl,
      source: params.primaryImageSource || 'upload',
      isPrimary: true,
    });
  }

  if (list.length > 0) {
    let primaryIdx = list.findIndex((i) => i.isPrimary);
    if (primaryIdx === -1) primaryIdx = 0;
    const primary = list[primaryIdx];
    const normalized = list.map((img, idx) => ({
      ...img,
      isPrimary: idx === primaryIdx,
    }));
    return {
      images: normalized,
      primaryImageId: primary.imageId ?? params.primaryImageId ?? null,
      primaryImageUrl: primary.imageUrl,
      primaryImageSource: primary.source ?? params.primaryImageSource ?? 'upload',
    };
  }

  return {
    images: [],
    primaryImageId: params.primaryImageId ? String(params.primaryImageId).trim() : null,
    primaryImageUrl: fallbackUrl || null,
    primaryImageSource: params.primaryImageSource || null,
  };
}

const MULTI_WORD_CAR_BRANDS = [
  'mercedes-benz',
  'mercedes benz',
  'land rover',
  'range rover',
  'rolls-royce',
  'rolls royce',
  'aston martin',
  'alfa romero',
  'alfa romeo',
];

function inferBrandModelYearFromTitle(rawTitle: string): {
  year?: number;
  brand: string;
  model: string;
} {
  let clean = rawTitle.trim();
  let inferredYear: number | undefined;
  const yearMatch = clean.match(/\b(19[89]\d|20[0-3]\d)\b/);
  if (yearMatch) {
    inferredYear = Number(yearMatch[1]);
    clean = clean.replace(yearMatch[0], ' ').replace(/\s+/g, ' ').trim();
  }
  if (!clean) return { year: inferredYear, brand: '', model: '' };

  const lower = clean.toLowerCase();
  for (const mb of MULTI_WORD_CAR_BRANDS) {
    if (lower.startsWith(mb)) {
      const brand = clean.slice(0, mb.length).trim();
      const rest = clean.slice(mb.length).trim();
      return {
        year: inferredYear,
        brand,
        model: rest || 'Edition',
      };
    }
  }

  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return { year: inferredYear, brand: parts[0], model: 'Edition' };
  }
  return {
    year: inferredYear,
    brand: parts[0],
    model: parts.slice(1).join(' '),
  };
}

function inferEstimatedValueNgn(input: FutureGameConfigInput, rawEst: unknown): number {
  const explicit = Number(rawEst);
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  const pool = Number(input.prizePoolNgn);
  if (Number.isFinite(pool) && pool > 0) return pool;
  const entry = Number(input.entryPriceNgn ?? input.entryPrice);
  const slots = Number(input.totalSlots ?? CARD_TOTAL_SLOTS);
  if (Number.isFinite(entry) && entry > 0 && Number.isFinite(slots) && slots >= 10) {
    return Number((entry * slots * 0.9).toFixed(2));
  }
  return 0;
}

export function extractRawPrizeSpec(input: FutureGameConfigInput, defaults?: Partial<PrizeSpec>): Partial<PrizeSpec> {
  const nested = (input.prizeSpec && typeof input.prizeSpec === 'object' ? input.prizeSpec : {}) as Partial<PrizeSpec>;
  const prizeType = normalizePrizeType(input.prizeType ?? nested.prizeType ?? defaults?.prizeType ?? 'cash');

  const rawPrimaryId = nested.imageId !== undefined ? nested.imageId : (input.prizeImageId ?? defaults?.imageId ?? null);
  const rawPrimaryUrl = nested.imageUrl !== undefined ? nested.imageUrl : (input.prizeImageUrl ?? defaults?.imageUrl ?? null);
  const rawPrimarySource =
    nested.imageSource !== undefined ? nested.imageSource : (input.prizeImageSource ?? defaults?.imageSource ?? null);
  const resolvedMedia = normalizePrizeImages({
    rawImages: input.prizeImages ?? nested.images ?? defaults?.images,
    primaryImageId: rawPrimaryId,
    primaryImageUrl: rawPrimaryUrl,
    primaryImageSource: rawPrimarySource,
  });

  if (prizeType === 'car') {
    const rawExplicitTitle = String(nested.title ?? input.prizeTitle ?? input.title ?? defaults?.title ?? '').trim();
    const inferred = inferBrandModelYearFromTitle(rawExplicitTitle);
    const brand =
      String(nested.brand ?? input.carBrand ?? input.prizeBrand ?? defaults?.brand ?? '').trim() ||
      inferred.brand;
    const model =
      String(nested.model ?? input.carModel ?? input.prizeModel ?? defaults?.model ?? '').trim() ||
      inferred.model;
    const yearRaw = nested.year ?? input.carYear ?? defaults?.year ?? inferred.year;
    const year = yearRaw !== undefined && yearRaw !== null && String(yearRaw).trim() !== '' ? Number(yearRaw) : undefined;
    const trim = String(nested.trim ?? input.carTrim ?? defaults?.trim ?? '').trim();
    const condition = String(nested.condition ?? input.carCondition ?? input.prizeCondition ?? defaults?.condition ?? '').trim();
    const estRaw =
      nested.estimatedValueNgn ??
      input.carEstimatedValueNgn ??
      input.prizeEstimatedValueNgn ??
      defaults?.estimatedValueNgn;
    const estimatedValueNgn = inferEstimatedValueNgn(input, estRaw);
    const rawDesc = String(
      nested.description ?? input.carDescription ?? input.prizeDescription ?? defaults?.description ?? ''
    ).trim();
    const title = String(
      nested.title ??
        input.prizeTitle ??
        ([year, brand, model !== 'Edition' ? model : '', trim].filter(Boolean).join(' ') ||
          defaults?.title ||
          input.title ||
          '')
    ).trim();
    const color = String(
      nested.color ?? input.carColor ?? input.prizeColor ?? defaults?.color ?? ''
    ).trim() || undefined;
    const effectiveCondition = condition || 'Verified Condition';
    const description =
      rawDesc || (title ? `${title} — ${effectiveCondition}` : '');

    return {
      prizeType: 'car',
      title,
      brand,
      model,
      year,
      trim,
      condition: effectiveCondition,
      color,
      estimatedValueNgn,
      description,
      mileage: String(nested.mileage ?? input.carMileage ?? defaults?.mileage ?? '').trim() || undefined,
      inspectionStatus:
        String(nested.inspectionStatus ?? input.carInspectionStatus ?? defaults?.inspectionStatus ?? '').trim() ||
        undefined,
      vin: String(nested.vin ?? input.carVin ?? defaults?.vin ?? '').trim() || undefined,
      imageId: resolvedMedia.primaryImageId,
      imageUrl: resolvedMedia.primaryImageUrl,
      imageSource: resolvedMedia.primaryImageSource,
      images: resolvedMedia.images,
      fallbackPlaceholder:
        nested.fallbackPlaceholder !== undefined
          ? Boolean(nested.fallbackPlaceholder)
          : Boolean(input.prizeFallbackPlaceholder ?? defaults?.fallbackPlaceholder ?? false),
    };
  }

  if (prizeType !== 'cash') {
    const brand = String(nested.brand ?? input.prizeBrand ?? defaults?.brand ?? '').trim();
    const model = String(nested.model ?? input.prizeModel ?? defaults?.model ?? '').trim();
    const title = String(
      nested.title ??
        input.prizeTitle ??
        ([brand, model].filter(Boolean).join(' ') || defaults?.title || input.title || '')
    ).trim();
    const condition = String(
      nested.condition ?? input.prizeCondition ?? defaults?.condition ?? 'Brand New'
    ).trim();
    const specs = String(nested.specs ?? input.prizeSpecs ?? defaults?.specs ?? '').trim();
    const color = String(
      nested.color ?? input.prizeColor ?? input.carColor ?? defaults?.color ?? ''
    ).trim() || undefined;
    const estRaw =
      nested.estimatedValueNgn ?? input.prizeEstimatedValueNgn ?? input.prizePoolNgn ?? defaults?.estimatedValueNgn;
    const estimatedValueNgn = inferEstimatedValueNgn(input, estRaw);
    const rawDesc = String(
      nested.description ?? input.prizeDescription ?? defaults?.description ?? ''
    ).trim();
    const description = rawDesc || (title ? `${title}${condition ? ` — ${condition}` : ''}` : '');

    return {
      prizeType,
      title,
      brand: brand || undefined,
      model: model || undefined,
      condition,
      color,
      specs: specs || undefined,
      estimatedValueNgn,
      description,
      imageId: resolvedMedia.primaryImageId,
      imageUrl: resolvedMedia.primaryImageUrl,
      imageSource: resolvedMedia.primaryImageSource,
      images: resolvedMedia.images,
      fallbackPlaceholder:
        nested.fallbackPlaceholder !== undefined
          ? Boolean(nested.fallbackPlaceholder)
          : Boolean(input.prizeFallbackPlaceholder ?? defaults?.fallbackPlaceholder ?? false),
    };
  }

  return {
    prizeType: 'cash',
    title: String(nested.title ?? input.prizeTitle ?? defaults?.title ?? 'Cash Prize Pool').trim(),
    estimatedValueNgn: Number(nested.estimatedValueNgn ?? input.prizePoolNgn ?? defaults?.estimatedValueNgn ?? 0),
    cashAmountNgn: Number(nested.cashAmountNgn ?? input.prizePoolNgn ?? defaults?.cashAmountNgn ?? 0),
    description: String(
      nested.description ?? input.prizeDescription ?? defaults?.description ?? 'Direct canonical NGN wallet payout upon draw settlement.'
    ).trim(),
    imageId: resolvedMedia.primaryImageId,
    imageUrl: resolvedMedia.primaryImageUrl,
    imageSource: resolvedMedia.primaryImageSource,
    images: resolvedMedia.images,
    fallbackPlaceholder:
      nested.fallbackPlaceholder !== undefined
        ? Boolean(nested.fallbackPlaceholder)
        : Boolean(input.prizeFallbackPlaceholder ?? defaults?.fallbackPlaceholder ?? false),
  };
}

export function validatePrizeSpec(spec: Partial<PrizeSpec>): string[] {
  const errors: string[] = [];
  const prizeType = normalizePrizeType(spec.prizeType);

  if (prizeType === 'car') {
    if (!spec.brand || spec.brand.trim().length < 2) errors.push('Car brand is required (e.g. Toyota, Lexus).');
    if (!spec.model || spec.model.trim().length < 1) errors.push('Car model is required (e.g. Camry, RX 350).');
    const maxYear = new Date().getUTCFullYear() + 2;
    if (
      spec.year !== undefined &&
      spec.year !== null &&
      (typeof spec.year !== 'number' ||
        !Number.isInteger(spec.year) ||
        spec.year < 1980 ||
        spec.year > maxYear)
    ) {
      errors.push(`Car year must be an integer between 1980 and ${maxYear}.`);
    }
    if (!spec.condition || spec.condition.trim().length < 2) errors.push('Car condition is required (e.g. Foreign-used Tokunbo, Brand New).');
    if (
      typeof spec.estimatedValueNgn !== 'number' ||
      !Number.isFinite(spec.estimatedValueNgn) ||
      spec.estimatedValueNgn <= 0
    ) {
      errors.push('Car estimated value in NGN must be greater than 0.');
    }
    if (!spec.description || spec.description.trim().length < 2) {
      errors.push('Car prize description is required.');
    }
  } else if (prizeType !== 'cash') {
    if (!spec.title || spec.title.trim().length < 2) {
      errors.push(`Prize title is required for ${prizeType} prizes.`);
    }
    if (!spec.condition || spec.condition.trim().length < 2) {
      errors.push(`Prize condition is required for ${prizeType} prizes.`);
    }
    if (
      typeof spec.estimatedValueNgn !== 'number' ||
      !Number.isFinite(spec.estimatedValueNgn) ||
      spec.estimatedValueNgn <= 0
    ) {
      errors.push(`Estimated value in NGN must be greater than 0 for ${prizeType} prizes.`);
    }
    if (!spec.description || spec.description.trim().length < 2) {
      errors.push(`Prize description is required for ${prizeType} prizes.`);
    }
  }

  return errors;
}

export function validateAndNormalizeNewGameConfig(
  input: FutureGameConfigInput,
  defaults: {
    nextCardNumber: number;
    commissionBps: number;
    defaultReservationTimeoutSec: number;
  }
): { ok: true; config: NormalizedFutureGameConfig } | { ok: false; errors: string[]; message: string } {
  const errors: string[] = [];

  const title = String(input.title || '').trim();
  if (title.length < 2 || title.length > 100) {
    errors.push('Game name must be between 2 and 100 characters.');
  }

  const cardNumberRaw = input.cardNumber !== undefined ? Number(input.cardNumber) : defaults.nextCardNumber;
  const cardNumber =
    Number.isFinite(cardNumberRaw) && cardNumberRaw >= 1 ? Math.trunc(cardNumberRaw) : defaults.nextCardNumber;

  const emoji = String(input.emoji || '').trim() || getSymbolForNumber(cardNumber);
  const gameType = String(input.gameType || '').trim() || 'standard_100';
  const showcaseStyle = normalizeShowcaseStyle(
    input.showcaseStyle || (gameType === 'mega_jackpot' ? 'mega_showcase' : 'standard')
  );

  const entryPriceNgn = Number(input.entryPriceNgn ?? input.entryPrice);
  if (!Number.isFinite(entryPriceNgn) || entryPriceNgn < 50) {
    errors.push('Entry price must be at least ₦50.');
  }

  const totalSlotsRaw = input.totalSlots !== undefined ? Number(input.totalSlots) : CARD_TOTAL_SLOTS;
  if (!Number.isInteger(totalSlotsRaw) || totalSlotsRaw < 10 || totalSlotsRaw > 600000) {
    errors.push('Number of slots must be an integer between 10 and 600,000.');
  }
  const totalSlots =
    Number.isInteger(totalSlotsRaw) && totalSlotsRaw >= 10 && totalSlotsRaw <= 600000
      ? totalSlotsRaw
      : CARD_TOTAL_SLOTS;

  const winnersRaw = input.winnersCount !== undefined ? Number(input.winnersCount) : 1;
  if (!Number.isInteger(winnersRaw) || winnersRaw < 1 || winnersRaw > 10) {
    errors.push('Number of winners must be an integer between 1 and 10.');
  }
  const winnersCount = Number.isInteger(winnersRaw) && winnersRaw >= 1 && winnersRaw <= 10 ? winnersRaw : 1;

  const timeoutRaw =
    input.reservationTimeoutSec !== undefined
      ? Number(input.reservationTimeoutSec)
      : defaults.defaultReservationTimeoutSec;
  if (!Number.isFinite(timeoutRaw) || timeoutRaw < 60 || timeoutRaw > 3600) {
    errors.push('Reservation timeout must be between 60 and 3600 seconds.');
  }
  const reservationTimeoutSec = Math.min(
    3600,
    Math.max(60, Math.round(Number.isFinite(timeoutRaw) ? timeoutRaw : defaults.defaultReservationTimeoutSec))
  );

  const prizeType = normalizePrizeType(input.prizeType ?? input.prizeSpec?.prizeType ?? 'cash');
  if (input.prizeType !== undefined && !isSupportedPrizeTypeInput(input.prizeType)) {
    errors.push('Prize type must be one of cash, car, phone, laptop, gadget, house, land, motorcycle, item, or custom.');
  }

  const rawSpec = extractRawPrizeSpec(input);
  errors.push(...validatePrizeSpec(rawSpec));

  const visibilityRaw = input.visibility ?? 'public';
  if (input.visibility !== undefined && !VALID_VISIBILITIES.has(String(input.visibility).trim().toLowerCase() as CardVisibility)) {
    errors.push('Visibility must be public, private, or compliance_limited.');
  }
  const visibility = normalizeCardVisibility(visibilityRaw);
  const allowedCountries = normalizeAllowedCountries(input.allowedCountries);
  if (visibility === 'compliance_limited' && input.allowedCountries !== undefined && Array.isArray(input.allowedCountries) && input.allowedCountries.length > 0 && allowedCountries.length === 0) {
    errors.push('Allowed countries must contain valid 2-letter ISO 3166-1 country codes.');
  }

  const drawModeRaw = input.drawRules?.mode ?? input.drawRuleMode ?? 'auto_when_full';
  const drawMode = normalizeDrawRuleMode(drawModeRaw);
  const autoDrawWhenFull =
    input.drawRules?.autoDrawWhenFull !== undefined
      ? Boolean(input.drawRules.autoDrawWhenFull)
      : drawMode === 'auto_when_full';
  const rulesText =
    String(input.drawRules?.rulesText ?? input.drawRulesText ?? '').trim() ||
    (autoDrawWhenFull
      ? 'Draw executes automatically when all slots are purchased; winners remain hidden until settlement.'
      : 'Owner triggers official draw manually from the Owner Control Center.');

  const sanitizedTiers = Array.isArray(input.prizeAmountsNgn)
    ? input.prizeAmountsNgn.map(Number).filter((v) => Number.isFinite(v) && v > 0)
    : [];

  const requestedWinnerPayout =
    input.winnerPayoutNgn !== undefined && Number.isFinite(Number(input.winnerPayoutNgn)) && Number(input.winnerPayoutNgn) > 0
      ? Number(input.winnerPayoutNgn)
      : input.prizePoolNgn !== undefined && Number.isFinite(Number(input.prizePoolNgn)) && Number(input.prizePoolNgn) > 0
        ? Number(input.prizePoolNgn)
        : prizeType !== 'cash' && rawSpec.estimatedValueNgn && rawSpec.estimatedValueNgn > 0
          ? Number(rawSpec.estimatedValueNgn)
          : null;

  const financials = calculateCardFinancials({
    numberCount: totalSlots,
    pricePerNumberNgn: Number.isFinite(entryPriceNgn) ? entryPriceNgn : 100,
    payoutMode: input.payoutMode,
    winnerPayoutNgn: requestedWinnerPayout,
    prizeAmountsNgn: sanitizedTiers,
    commissionBps: input.commissionBps ?? defaults.commissionBps,
    commissionPercent: input.commissionPercent,
    winnersCount,
    prizeType,
  });

  const prizePoolNgn = financials.winnerPayoutNgn;
  const prizeAmountsNgn = financials.prizeAmountsNgn;

  if (prizeType === 'cash' && financials.payoutMode === 'fixed_payout' && prizePoolNgn <= 0) {
    errors.push('Winner payout amount must be greater than 0.');
  }

  if (errors.length > 0) {
    return {
      ok: false,
      errors,
      message: errors[0],
    };
  }

  const normalizedSpec: PrizeSpec = {
    prizeType,
    title: rawSpec.title || title,
    brand: rawSpec.brand,
    model: rawSpec.model,
    year: rawSpec.year,
    trim: rawSpec.trim,
    condition: rawSpec.condition,
    specs: rawSpec.specs,
    estimatedValueNgn: Number((rawSpec.estimatedValueNgn || prizePoolNgn).toFixed(2)),
    cashAmountNgn: prizeType === 'cash' ? prizePoolNgn : undefined,
    description:
      rawSpec.description ||
      (prizeType === 'cash'
        ? `Cash pool of ₦${prizePoolNgn.toLocaleString()} credited in canonical NGN.`
        : `${rawSpec.title || title}`),
    color: rawSpec.color,
    mileage: rawSpec.mileage,
    inspectionStatus: rawSpec.inspectionStatus,
    vin: rawSpec.vin,
    imageId: rawSpec.imageId ?? null,
    imageUrl: rawSpec.imageUrl ?? null,
    imageSource: rawSpec.imageSource ?? null,
    images: rawSpec.images ?? [],
    fallbackPlaceholder: Boolean(rawSpec.fallbackPlaceholder),
  };

  return {
    ok: true,
    config: {
      cardNumber,
      emoji,
      title,
      gameType,
      showcaseStyle,
      totalSlots,
      entryPriceNgn: Number(entryPriceNgn.toFixed(2)),
      prizePoolNgn,
      totalCollectedNgn: financials.totalCollectedNgn,
      platformShareNgn: financials.platformShareNgn,
      payoutMode: financials.payoutMode,
      commissionBps: financials.effectiveCommissionBps,
      winnersCount,
      prizeAmountsNgn,
      prizeType,
      prizeSpec: normalizedSpec,
      prizeLibraryId: input.prizeLibraryId ? String(input.prizeLibraryId).trim() : null,
      drawRules: {
        mode: drawMode,
        autoDrawWhenFull,
        rulesText,
      },
      reservationTimeoutSec,
      autoRenew: input.autoRenew !== undefined ? Boolean(input.autoRenew) : true,
      visibility,
      allowedCountries,
      inviteCode: input.inviteCode ? String(input.inviteCode).trim() : null,
    },
  };
}

export function buildDefaultPrizeSpec(params: {
  prizeType?: PrizeType;
  title: string;
  prizePoolNgn: number;
  createdMeta?: Record<string, unknown>;
}): PrizeSpec {
  const meta = params.createdMeta || {};
  const existingSpec = (meta.prizeSpec && typeof meta.prizeSpec === 'object'
    ? meta.prizeSpec
    : {}) as Partial<PrizeSpec>;
  const prizeType = normalizePrizeType(meta.prizeType ?? existingSpec.prizeType ?? params.prizeType ?? 'cash');
  const resolvedMedia = normalizePrizeImages({
    rawImages: meta.prizeImages ?? existingSpec.images,
    primaryImageId: existingSpec.imageId
      ? String(existingSpec.imageId)
      : meta.prizeImageId
        ? String(meta.prizeImageId)
        : null,
    primaryImageUrl: existingSpec.imageUrl
      ? String(existingSpec.imageUrl)
      : meta.prizeImageUrl
        ? String(meta.prizeImageUrl)
        : null,
    primaryImageSource:
      (existingSpec.imageSource as PrizeImageSource | undefined) ||
      (meta.prizeImageSource as PrizeImageSource | undefined) ||
      null,
  });

  return {
    prizeType,
    title: String(existingSpec.title || params.title || 'Cash Prize Pool'),
    brand: existingSpec.brand ? String(existingSpec.brand) : undefined,
    model: existingSpec.model ? String(existingSpec.model) : undefined,
    year: typeof existingSpec.year === 'number' ? existingSpec.year : undefined,
    trim: existingSpec.trim ? String(existingSpec.trim) : undefined,
    condition: existingSpec.condition ? String(existingSpec.condition) : undefined,
    specs: existingSpec.specs ? String(existingSpec.specs) : undefined,
    estimatedValueNgn: Number(existingSpec.estimatedValueNgn ?? params.prizePoolNgn ?? 0),
    cashAmountNgn: prizeType === 'cash' ? Number(existingSpec.cashAmountNgn ?? params.prizePoolNgn ?? 0) : undefined,
    description: String(
      existingSpec.description ||
        (prizeType === 'cash'
          ? 'Canonical NGN cash payout credited directly to winning player wallet.'
          : params.title)
    ),
    color: existingSpec.color ? String(existingSpec.color) : undefined,
    mileage: existingSpec.mileage ? String(existingSpec.mileage) : undefined,
    inspectionStatus: existingSpec.inspectionStatus ? String(existingSpec.inspectionStatus) : undefined,
    vin: existingSpec.vin ? String(existingSpec.vin) : undefined,
    imageId: resolvedMedia.primaryImageId,
    imageUrl: resolvedMedia.primaryImageUrl,
    imageSource: resolvedMedia.primaryImageSource,
    images: resolvedMedia.images,
    fallbackPlaceholder: Boolean(existingSpec.fallbackPlaceholder),
  };
}

export function buildDefaultDrawRules(meta?: Record<string, unknown>): DrawRulesSpec {
  const raw = (meta?.drawRules && typeof meta.drawRules === 'object'
    ? meta.drawRules
    : {}) as Partial<DrawRulesSpec>;
  const mode = normalizeDrawRuleMode(raw.mode ?? meta?.drawRuleMode ?? 'auto_when_full');
  const autoDrawWhenFull =
    raw.autoDrawWhenFull !== undefined ? Boolean(raw.autoDrawWhenFull) : mode === 'auto_when_full';
  const rulesText =
    String(raw.rulesText || meta?.drawRulesText || '').trim() ||
    (autoDrawWhenFull
      ? 'Draw executes automatically when all slots fill; winning numbers stay locked until settlement.'
      : 'Owner manually draws the round from the Owner Control Center.');
  return { mode, autoDrawWhenFull, rulesText };
}
