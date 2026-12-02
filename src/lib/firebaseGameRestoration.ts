import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  type DocumentData,
} from 'firebase/firestore';
import lexusExteriorImg from '../assets/images/lexus_rx350_exterior_1795162776713.jpg';
import lexusInteriorImg from '../assets/images/lexus_rx350_interior_1795162777365.jpg';
import {
  DEFAULT_KYC_THRESHOLD_NGN,
  resolveCountryRuleFromMap,
} from './currencyRegistry';
import { db, handleFirestoreError, OperationType } from './firebaseClient';
import { getSymbolForNumber } from './numberSymbols';
import type { CountryRule, GameTypeSpec, PrizeImageItem, PrizeSpec } from '../types/nyvora';

export const LEXUS_EXTERIOR_IMAGE_URL = lexusExteriorImg;
export const LEXUS_INTERIOR_IMAGE_URL = lexusInteriorImg;

export const CANONICAL_FD53_MEGA_DEFAULTS = {
  commissionBps: 1000, // 10% FD53 canonical default
  reservationTimeoutSec: 300,
  maxReservationsPerUser: 20,
  defaultKycThresholdNgn: DEFAULT_KYC_THRESHOLD_NGN,
  megaFirstPrizeNgn: 1000000000, // ₦1,000,000,000
  megaSecondPrizeNgn: 30000000, // ₦30,000,000
  lexusVariant: '2013 Lexus RX 350',
  lexusCondition: 'Foreign-used (Tokunbo), professionally inspected before delivery',
  lexusMileage: 'Est. 68,000 – 85,000 mi (verified pre-delivery)',
  lexusInspection:
    'Multi-point mechanical, OBD diagnostic, chassis & title inspection prior to dispatch',
  lexusVin: '2T2BK1BA4DC089421',
  lexusMarketValueNgn: 28500000,
} as const;

export const DEFAULT_GAME_TYPES: GameTypeSpec[] = [
  {
    typeKey: 'standard_100',
    name: 'Standard 1–100 Symbol Card',
    description: 'Classic 100-slot card with unique number symbols and automatic draw at full fill.',
    minSlots: 10,
    maxSlots: 1000,
    supportsMultiWinner: true,
    supportsVehiclePrize: false,
    enabled: true,
  },
  {
    typeKey: 'mega_jackpot_600k',
    name: 'Mega Jackpot 600K',
    description:
      '600,000-number paginated mega round with 3 winners and 2013 Lexus RX 350 3rd prize.',
    minSlots: 600000,
    maxSlots: 600000,
    supportsMultiWinner: true,
    supportsVehiclePrize: true,
    enabled: true,
  },
  {
    typeKey: 'custom_raffle',
    name: 'Configurable N-Slot Raffle',
    description:
      'Flexible 10–600,000 slot card with custom cash or non-cash prizes and visibility controls.',
    minSlots: 10,
    maxSlots: 600000,
    supportsMultiWinner: true,
    supportsVehiclePrize: true,
    enabled: true,
  },
  {
    typeKey: 'car_prize_raffle',
    name: 'Vehicle & Luxury Car Draw',
    description:
      'Configurable car prize raffle with brand/model/year/trim inspection & KYC delivery workflow.',
    minSlots: 10,
    maxSlots: 600000,
    supportsMultiWinner: true,
    supportsVehiclePrize: true,
    enabled: true,
  },
  {
    typeKey: 'gadget_drop',
    name: 'Phone & Gadget Drop',
    description:
      'Flagship phone, laptop, or custom physical asset draw with verified appraisal & KYC delivery.',
    minSlots: 10,
    maxSlots: 100000,
    supportsMultiWinner: true,
    supportsVehiclePrize: true,
    enabled: true,
  },
];

export interface RestorableFd53GameSpec {
  cardId: string;
  cardNumber: number;
  emoji: string;
  title: string;
  description: string;
  cardType: 'standard' | 'mega_jackpot';
  gameType: string;
  showcaseStyle: 'standard' | 'mega_showcase';
  entryPriceNgn: number;
  totalSlots: number;
  winnersCount: number;
  payoutMode: 'fixed_payout' | 'commission_percent';
  winnerPayoutNgn: number;
  prizePoolNgn: number;
  commissionBps: number;
  totalCollectedNgn: number;
  platformShareNgn: number;
  prizeType: 'cash' | 'car';
  prizeTitle: string;
  prizeImageUrl: string | null;
  prizeImages: PrizeImageItem[];
  prizeAmountsNgn: number[];
  megaFirstPrizeNgn?: number;
  megaSecondPrizeNgn?: number;
  prizeSpec: PrizeSpec;
  drawRules: {
    mode: 'auto_when_full' | 'manual_owner';
    autoDrawWhenFull: boolean;
    rulesText: string;
  };
  reservationTimeoutSec: number;
  autoRenew: boolean;
  visibility: 'public';
}

export const RESTORABLE_FD53_GAMES: RestorableFd53GameSpec[] = [
  {
    cardId: 'card_nyvora_mega_jackpot_600k',
    cardNumber: 88,
    emoji: '🏆',
    title: 'NYVORA MEGA JACKPOT',
    description:
      '600,000-number paginated mega round across 6,000 pages of 100 numbers with exact number jump search. 1st Prize ₦1,000,000,000, 2nd Prize ₦30,000,000, 3rd Prize 2013 Lexus RX 350 AWD.',
    cardType: 'mega_jackpot',
    gameType: 'mega_jackpot_600k',
    showcaseStyle: 'mega_showcase',
    entryPriceNgn: 2500,
    totalSlots: 600000,
    winnersCount: 3,
    payoutMode: 'fixed_payout',
    winnerPayoutNgn: 1058500000, // ₦1B + ₦30M + ₦28.5M Lexus RX 350
    prizePoolNgn: 1058500000,
    totalCollectedNgn: 1500000000,
    platformShareNgn: 441500000,
    commissionBps: 2943,
    prizeType: 'car',
    prizeTitle: '₦1,000,000,000 + ₦30,000,000 + 2013 Lexus RX 350',
    prizeImageUrl: lexusExteriorImg,
    prizeImages: [
      {
        imageId: 'lexus_rx350_exterior',
        imageUrl: lexusExteriorImg,
        source: 'upload',
        caption: '2013 Lexus RX 350 AWD Exterior (3rd Prize)',
        isPrimary: true,
      },
      {
        imageId: 'lexus_rx350_interior',
        imageUrl: lexusInteriorImg,
        source: 'upload',
        caption: '2013 Lexus RX 350 Leather Interior Cabin',
        isPrimary: false,
      },
    ],
    prizeAmountsNgn: [1000000000, 30000000, 28500000],
    megaFirstPrizeNgn: 1000000000,
    megaSecondPrizeNgn: 30000000,
    prizeSpec: {
      prizeType: 'car',
      title: '2013 Lexus RX 350 AWD + ₦1.03B Cash Tiers',
      brand: 'Lexus',
      model: 'RX 350',
      year: 2013,
      trim: 'Tokunbo AWD',
      condition: CANONICAL_FD53_MEGA_DEFAULTS.lexusCondition,
      estimatedValueNgn: CANONICAL_FD53_MEGA_DEFAULTS.lexusMarketValueNgn,
      cashAmountNgn: 1030000000,
      mileage: CANONICAL_FD53_MEGA_DEFAULTS.lexusMileage,
      inspectionStatus: CANONICAL_FD53_MEGA_DEFAULTS.lexusInspection,
      vin: CANONICAL_FD53_MEGA_DEFAULTS.lexusVin,
      description:
        '1st Prize: ₦1,000,000,000 cash | 2nd Prize: ₦30,000,000 cash | 3rd Prize: Verified Foreign-Used 2013 Lexus RX 350 AWD (₦28,500,000 appraisal).',
      imageId: 'lexus_rx350_exterior',
      imageUrl: lexusExteriorImg,
      imageSource: 'upload',
      images: [
        {
          imageId: 'lexus_rx350_exterior',
          imageUrl: lexusExteriorImg,
          source: 'upload',
          caption: '2013 Lexus RX 350 AWD Exterior (3rd Prize)',
          isPrimary: true,
        },
        {
          imageId: 'lexus_rx350_interior',
          imageUrl: lexusInteriorImg,
          source: 'upload',
          caption: '2013 Lexus RX 350 Leather Interior Cabin',
          isPrimary: false,
        },
      ],
    },
    drawRules: {
      mode: 'auto_when_full',
      autoDrawWhenFull: true,
      rulesText:
        '600,000 numbers arranged in 6,000 pages of 100 numbers with exact number jump search. 3 distinct winners are selected at settlement: 1st Prize ₦1,000,000,000, 2nd Prize ₦30,000,000, 3rd Prize 2013 Lexus RX 350.',
    },
    reservationTimeoutSec: 300,
    autoRenew: true,
    visibility: 'public',
  },
  {
    cardId: 'card_nyvora_standard_1000',
    cardNumber: 1,
    emoji: getSymbolForNumber(1),
    title: 'Standard ₦1,000 Card',
    description: 'Canonical 100-slot NGN card from FD53 with ₦1,000 entry and ₦80,000 winner prize.',
    cardType: 'standard',
    gameType: 'standard_100',
    showcaseStyle: 'standard',
    entryPriceNgn: 1000,
    totalSlots: 100,
    winnersCount: 1,
    payoutMode: 'fixed_payout',
    winnerPayoutNgn: 80000,
    prizePoolNgn: 80000,
    totalCollectedNgn: 100000,
    platformShareNgn: 20000,
    commissionBps: 2000,
    prizeType: 'cash',
    prizeTitle: '₦80,000 Cash Winner Prize',
    prizeImageUrl: null,
    prizeImages: [],
    prizeAmountsNgn: [80000],
    prizeSpec: {
      prizeType: 'cash',
      title: '₦80,000 Cash Winner Prize',
      estimatedValueNgn: 80000,
      cashAmountNgn: 80000,
      description: '100 unique numbered slots at ₦1,000 per slot. Winner receives ₦80,000.',
    },
    drawRules: {
      mode: 'auto_when_full',
      autoDrawWhenFull: true,
      rulesText: '100 slots (₦1,000/entry). Automatic draw triggers when all 100 numbers are sold.',
    },
    reservationTimeoutSec: 300,
    autoRenew: true,
    visibility: 'public',
  },
  {
    cardId: 'card_nyvora_standard_500',
    cardNumber: 2,
    emoji: getSymbolForNumber(2),
    title: 'Standard ₦500 Card',
    description: 'Canonical 100-slot NGN card from FD53 with ₦500 entry and ₦30,000 winner prize.',
    cardType: 'standard',
    gameType: 'standard_100',
    showcaseStyle: 'standard',
    entryPriceNgn: 500,
    totalSlots: 100,
    winnersCount: 1,
    payoutMode: 'fixed_payout',
    winnerPayoutNgn: 30000,
    prizePoolNgn: 30000,
    totalCollectedNgn: 50000,
    platformShareNgn: 20000,
    commissionBps: 4000,
    prizeType: 'cash',
    prizeTitle: '₦30,000 Cash Winner Prize',
    prizeImageUrl: null,
    prizeImages: [],
    prizeAmountsNgn: [30000],
    prizeSpec: {
      prizeType: 'cash',
      title: '₦30,000 Cash Winner Prize',
      estimatedValueNgn: 30000,
      cashAmountNgn: 30000,
      description: '100 unique numbered slots at ₦500 per slot. Winner receives ₦30,000.',
    },
    drawRules: {
      mode: 'auto_when_full',
      autoDrawWhenFull: true,
      rulesText: '100 slots (₦500/entry). Automatic draw triggers when all 100 numbers are sold.',
    },
    reservationTimeoutSec: 300,
    autoRenew: true,
    visibility: 'public',
  },
  {
    cardId: 'card_nyvora_standard_200',
    cardNumber: 3,
    emoji: getSymbolForNumber(3),
    title: 'Standard ₦200 Card',
    description: 'Canonical 100-slot NGN card from FD53 with ₦200 entry and ₦10,000 winner prize.',
    cardType: 'standard',
    gameType: 'standard_100',
    showcaseStyle: 'standard',
    entryPriceNgn: 200,
    totalSlots: 100,
    winnersCount: 1,
    payoutMode: 'fixed_payout',
    winnerPayoutNgn: 10000,
    prizePoolNgn: 10000,
    totalCollectedNgn: 20000,
    platformShareNgn: 10000,
    commissionBps: 5000,
    prizeType: 'cash',
    prizeTitle: '₦10,000 Cash Winner Prize',
    prizeImageUrl: null,
    prizeImages: [],
    prizeAmountsNgn: [10000],
    prizeSpec: {
      prizeType: 'cash',
      title: '₦10,000 Cash Winner Prize',
      estimatedValueNgn: 10000,
      cashAmountNgn: 10000,
      description: '100 unique numbered slots at ₦200 per slot. Winner receives ₦10,000.',
    },
    drawRules: {
      mode: 'auto_when_full',
      autoDrawWhenFull: true,
      rulesText: '100 slots (₦200/entry). Automatic draw triggers when all 100 numbers are sold.',
    },
    reservationTimeoutSec: 300,
    autoRenew: true,
    visibility: 'public',
  },
  {
    cardId: 'card_nyvora_standard_100',
    cardNumber: 4,
    emoji: getSymbolForNumber(4),
    title: 'Standard ₦100 Card',
    description: 'Canonical 100-slot NGN card from FD53 with ₦100 entry and ₦5,000 winner prize.',
    cardType: 'standard',
    gameType: 'standard_100',
    showcaseStyle: 'standard',
    entryPriceNgn: 100,
    totalSlots: 100,
    winnersCount: 1,
    payoutMode: 'fixed_payout',
    winnerPayoutNgn: 5000,
    prizePoolNgn: 5000,
    totalCollectedNgn: 10000,
    platformShareNgn: 5000,
    commissionBps: 5000,
    prizeType: 'cash',
    prizeTitle: '₦5,000 Cash Winner Prize',
    prizeImageUrl: null,
    prizeImages: [],
    prizeAmountsNgn: [5000],
    prizeSpec: {
      prizeType: 'cash',
      title: '₦5,000 Cash Winner Prize',
      estimatedValueNgn: 5000,
      cashAmountNgn: 5000,
      description: '100 unique numbered slots at ₦100 per slot. Winner receives ₦5,000.',
    },
    drawRules: {
      mode: 'auto_when_full',
      autoDrawWhenFull: true,
      rulesText: '100 slots (₦100/entry). Automatic draw triggers when all 100 numbers are sold.',
    },
    reservationTimeoutSec: 300,
    autoRenew: true,
    visibility: 'public',
  },
];

export const PRIORITY_RESTORATION_COUNTRY_CODES = ['NG', 'GH', 'ZA', 'AO', 'US', 'KE', 'GB', 'DE', 'CA', 'AE'] as const;

export interface Fd53RestorationSummary {
  restoredCards: Array<{ cardId: string; title: string; totalSlots: number; entryPriceNgn: number }>;
  skippedCards: Array<{ cardId: string; title: string; reason: string }>;
  restoredGameTypes: string[];
  restoredConfig: boolean;
  restoredCountries: string[];
  unrecoverableNotice: string;
}

export async function restoreFd53GamesAndConfigToFirestore(
  ownerUid: string
): Promise<Fd53RestorationSummary> {
  const restoredCards: Fd53RestorationSummary['restoredCards'] = [];
  const skippedCards: Fd53RestorationSummary['skippedCards'] = [];
  const restoredGameTypes: string[] = [];

  // 1. Restore platform_config/global safely without wiping owner overrides
  const cfgRef = doc(db, 'platform_config', 'global');
  let existingCfg: DocumentData | null = null;
  try {
    const cfgSnap = await getDoc(cfgRef);
    existingCfg = cfgSnap.exists() ? cfgSnap.data() : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'platform_config/global');
  }

  const existingCountryRules =
    (existingCfg?.countryRules as Record<string, Partial<CountryRule>> | undefined) || {};
  const mergedCountryRules: Record<string, CountryRule> = {};
  for (const [code, val] of Object.entries(existingCountryRules)) {
    mergedCountryRules[code.toUpperCase()] = resolveCountryRuleFromMap(
      code,
      { [code]: val },
      Number(existingCfg?.defaultKycThresholdNgn ?? CANONICAL_FD53_MEGA_DEFAULTS.defaultKycThresholdNgn)
    );
  }
  const restoredCountries: string[] = [];
  for (const code of PRIORITY_RESTORATION_COUNTRY_CODES) {
    if (!mergedCountryRules[code]) {
      mergedCountryRules[code] = resolveCountryRuleFromMap(
        code,
        null,
        Number(existingCfg?.defaultKycThresholdNgn ?? CANONICAL_FD53_MEGA_DEFAULTS.defaultKycThresholdNgn)
      );
    }
    restoredCountries.push(code);
  }

  let restoredConfig = false;
  try {
    await setDoc(
      cfgRef,
      {
        configId: 'global',
        canonicalBaseCurrency: 'NGN',
        commissionBps: Number(existingCfg?.commissionBps ?? CANONICAL_FD53_MEGA_DEFAULTS.commissionBps),
        reservationTimeoutSec: Number(
          existingCfg?.reservationTimeoutSec ?? CANONICAL_FD53_MEGA_DEFAULTS.reservationTimeoutSec
        ),
        maxReservationsPerUser: Number(
          existingCfg?.maxReservationsPerUser ?? CANONICAL_FD53_MEGA_DEFAULTS.maxReservationsPerUser
        ),
        defaultKycThresholdNgn: Number(
          existingCfg?.defaultKycThresholdNgn ?? CANONICAL_FD53_MEGA_DEFAULTS.defaultKycThresholdNgn
        ),
        megaFirstPrizeNgn: Number(
          existingCfg?.megaFirstPrizeNgn ?? CANONICAL_FD53_MEGA_DEFAULTS.megaFirstPrizeNgn
        ),
        megaSecondPrizeNgn: Number(
          existingCfg?.megaSecondPrizeNgn ?? CANONICAL_FD53_MEGA_DEFAULTS.megaSecondPrizeNgn
        ),
        lexusVariant: String(existingCfg?.lexusVariant || CANONICAL_FD53_MEGA_DEFAULTS.lexusVariant),
        lexusCondition: String(
          existingCfg?.lexusCondition || CANONICAL_FD53_MEGA_DEFAULTS.lexusCondition
        ),
        lexusMileage: String(existingCfg?.lexusMileage || CANONICAL_FD53_MEGA_DEFAULTS.lexusMileage),
        lexusInspection: String(
          existingCfg?.lexusInspection || CANONICAL_FD53_MEGA_DEFAULTS.lexusInspection
        ),
        lexusVin: String(existingCfg?.lexusVin || CANONICAL_FD53_MEGA_DEFAULTS.lexusVin),
        lexusMarketValueNgn: Number(
          existingCfg?.lexusMarketValueNgn ?? CANONICAL_FD53_MEGA_DEFAULTS.lexusMarketValueNgn
        ),
        countryRules: mergedCountryRules,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    restoredConfig = true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'platform_config/global');
  }

  // 2. Restore DEFAULT_GAME_TYPES idempotently into /game_types/{typeKey}
  try {
    const existingTypesSnap = await getDocs(collection(db, 'game_types'));
    const existingKeys = new Set(existingTypesSnap.docs.map((d) => d.id));
    for (const gt of DEFAULT_GAME_TYPES) {
      if (!existingKeys.has(gt.typeKey)) {
        await setDoc(doc(db, 'game_types', gt.typeKey), {
          typeKey: gt.typeKey,
          name: gt.name,
          description: gt.description,
          minSlots: gt.minSlots,
          maxSlots: gt.maxSlots,
          supportsMultiWinner: gt.supportsMultiWinner,
          supportsVehiclePrize: gt.supportsVehiclePrize,
          enabled: true,
          createdAt: serverTimestamp(),
        });
        restoredGameTypes.push(gt.typeKey);
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'game_types');
  }

  // 3. Restore canonical FD53 games idempotently into /cards/{cardId}
  let existingCardsById = new Map<string, DocumentData>();
  let existingTitlesLower = new Set<string>();
  try {
    const cardsSnap = await getDocs(collection(db, 'cards'));
    for (const d of cardsSnap.docs) {
      const data = d.data();
      existingCardsById.set(d.id, data);
      if (data.title) {
        existingTitlesLower.add(String(data.title).trim().toLowerCase());
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'cards');
  }

  for (const spec of RESTORABLE_FD53_GAMES) {
    const existingById = existingCardsById.get(spec.cardId);
    if (existingById) {
      skippedCards.push({
        cardId: spec.cardId,
        title: spec.title,
        reason:
          Number(existingById.purchasedCount || 0) > 0
            ? 'Already exists with active purchases (preserved)'
            : 'Already restored in Firestore',
      });
      continue;
    }
    if (existingTitlesLower.has(spec.title.trim().toLowerCase())) {
      skippedCards.push({
        cardId: spec.cardId,
        title: spec.title,
        reason: 'Card with matching title already exists in Firestore',
      });
      continue;
    }

    try {
      await setDoc(doc(db, 'cards', spec.cardId), {
        cardId: spec.cardId,
        cardNumber: spec.cardNumber,
        title: spec.title,
        emoji: spec.emoji,
        cardType: spec.cardType,
        gameType: spec.gameType,
        showcaseStyle: spec.showcaseStyle,
        description: spec.description,
        entryPriceNgn: spec.entryPriceNgn,
        prizePoolNgn: spec.prizePoolNgn,
        totalSlots: spec.totalSlots,
        purchasedCount: 0,
        winnersCount: spec.winnersCount,
        prizeType: spec.prizeType,
        prizeTitle: spec.prizeTitle,
        prizeImageUrl: spec.prizeImageUrl,
        prizeAmountsNgn: spec.prizeAmountsNgn,
        prizeImages: spec.prizeImages,
        prizeSpec: spec.prizeSpec,
        drawRules: spec.drawRules,
        reservationTimeoutSec: spec.reservationTimeoutSec,
        autoRenew: spec.autoRenew,
        payoutMode: spec.payoutMode,
        commissionBps: spec.commissionBps,
        totalCollectedNgn: spec.totalCollectedNgn,
        winnerPayoutNgn: spec.winnerPayoutNgn,
        platformShareNgn: spec.platformShareNgn,
        ...(typeof spec.megaFirstPrizeNgn === 'number'
          ? { megaFirstPrizeNgn: spec.megaFirstPrizeNgn }
          : {}),
        ...(typeof spec.megaSecondPrizeNgn === 'number'
          ? { megaSecondPrizeNgn: spec.megaSecondPrizeNgn }
          : {}),
        status: 'open',
        roundNumber: 1,
        visibility: spec.visibility,
        createdBy: ownerUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      restoredCards.push({
        cardId: spec.cardId,
        title: spec.title,
        totalSlots: spec.totalSlots,
        entryPriceNgn: spec.entryPriceNgn,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `cards/${spec.cardId}`);
    }
  }

  return {
    restoredCards,
    skippedCards,
    restoredGameTypes,
    restoredConfig,
    restoredCountries,
    unrecoverableNotice:
      'Any custom owner cards, prizes, or historical rounds that existed only inside the expired remote FD53 sandbox database could not be fetched because the FD53 sandbox endpoint returns 404 (not running) and no local FD53 backup snapshot or FD53_API_KEY exists.',
  };
}
