export type StaffRole =
  | 'worker'
  | 'support'
  | 'ambassador'
  | 'moderator'
  | 'payments_assistant'
  | 'game_manager'
  | 'content_manager'
  | 'admin'
  | 'owner';
export type UserRole = 'player' | StaffRole;

export type StaffPermission =
  | 'view_overview'
  | 'manage_cards'
  | 'manage_pricing'
  | 'manage_draws'
  | 'manage_announcements'
  | 'manage_users'
  | 'manage_support'
  | 'manage_modules'
  | 'view_financials'
  | 'manage_ads'
  | 'view_audit'
  | 'manage_staff'
  | 'owner_withdrawals'
  | 'manage_platform_config'
  | 'manage_migration';

export type PayoutMode = 'fixed_payout' | 'commission_percent';

export interface CardFinancialBreakdown {
  numberCount: number;
  pricePerNumberNgn: number;
  totalCollectedNgn: number;
  winnerPayoutNgn: number;
  platformShareNgn: number;
  ownerShareNgn?: number;
  winnerSharePercent: number;
  platformSharePercent: number;
  ownerSharePercent?: number;
  payoutMode: PayoutMode;
  effectiveCommissionBps: number;
  ownerBps?: number;
  adRevenueBps?: number;
  prizeAmountsNgn: number[];
  pricePerNumberDisplay?: MoneyDisplay;
  totalCollectedDisplay?: MoneyDisplay;
  winnerPayoutDisplay?: MoneyDisplay;
  platformShareDisplay?: MoneyDisplay;
  ownerShareDisplay?: MoneyDisplay;
}

export interface AnnouncementItem {
  id: string;
  announcementId: string;
  title: string;
  body: string;
  audience: 'all' | 'players' | 'verified_players' | 'staff' | string;
  priority: 'normal' | 'important' | 'urgent' | string;
  status: 'draft' | 'scheduled' | 'published' | 'archived' | string;
  pinned?: boolean;
  sendPush?: boolean;
  scheduledAt?: string | null;
  publishedAt?: string | null;
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
  isRead?: boolean;
  readAt?: string | null;
}

export type StaffAccountStatus = 'active' | 'pending' | 'suspended' | 'disabled';
export type StaffOnboardingStage =
  | 'invited'
  | 'agreement_accepted'
  | 'activated'
  | 'role_assigned';

export interface StaffOnboardingProgress {
  stage: StaffOnboardingStage;
  stageLabel: string;
  steps: Array<{
    key: StaffOnboardingStage;
    label: string;
    completed: boolean;
    completedAt: string | null;
  }>;
}
export type StaffVerificationStatus =
  | 'not_submitted'
  | 'verification_pending'
  | 'needs_review'
  | 'verified'
  | 'rejected';
export type StaffPayoutStatus = 'not_submitted' | 'pending_review' | 'approved' | 'rejected';
export type PayrollFirstMonthRule = 'prorate' | 'next_cycle';

export interface StaffMemberItem {
  id: string;
  staffId: string;
  userId: string;
  email: string;
  username: string;
  fullName?: string;
  role: StaffRole;
  permissions: StaffPermission[];
  status: StaffAccountStatus;
  suspendedReason?: string | null;
  jobDescription?: string;
  workDuties?: string[];
  workSchedule?: string;
  teamConditions?: string;
  requireTermsApproval?: boolean;
  conditionsAccepted?: boolean;
  conditionsAcceptedAt?: string | null;
  mustChangePassword?: boolean;
  verificationStatus?: StaffVerificationStatus;
  payoutStatus?: StaffPayoutStatus;
  payoutSummary?: string | null;
  salaryNgn?: number;
  salaryCurrency?: string;
  paydayRule?: string;
  firstMonthRule?: PayrollFirstMonthRule;
  isOnline?: boolean;
  lastSeenAt?: string | null;
  lastLoginAt?: string | null;
  currentTaskOrPage?: string | null;
  warningsCount?: number;
  suspendedAt?: string | null;
  suspensionReason?: string | null;
  invitedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  permissions?: StaffPermission[];
  phone?: string | null;
  avatarEmoji: string;
  pushEnabled: boolean;
  activeProfileId?: string;
  authProvider?: string;
  mustChangePassword?: boolean;
  conditionsAccepted?: boolean;
  requireTermsApproval?: boolean;
  staffStatus?: StaffAccountStatus;
  /** Preferred FD53 language code, synced across apps and devices. */
  language?: string;
  createdAt?: string;
}

export interface PlayerProfile {
  id: string;
  profileId: string;
  userId: string;
  displayName: string;
  avatarEmoji: string;
  isPrimary: boolean;
  isActive: boolean;
  countryCode: string;
  currencyCode: string;
  canonicalBalanceNgn?: number;
  displayBalance?: number;
  displayCurrency?: string;
  formattedBalance?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type CountryComplianceStatus =
  | 'real_money_enabled'
  | 'compliance_pending'
  | 'watch_only'
  | 'blocked'
  | 'confirmed'
  | 'restricted'
  | 'unsupported';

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
}

export interface CountryOption {
  countryCode: string;
  countryName: string;
  currencyCode: string;
  currencySymbol: string;
  locale: string;
  decimals: number;
  flag: string;
  regulatoryBody: string;
  complianceNote: string;
  fxRateFromNgn: number | null;
  fxAvailable?: boolean;
  realMoneyEnabled: boolean;
  complianceStatus: CountryComplianceStatus;
  minAge: number;
  kycThresholdNgn?: number;
}

export interface SupportedCurrencyOption {
  currencyCode: string;
  currencySymbol: string;
  decimals: number;
  fxRateFromNgn: number;
  sampleCountries?: string[];
}

export interface CountryRule {
  countryCode: string;
  realMoneyEnabled: boolean;
  complianceStatus: CountryComplianceStatus;
  minAge: number;
  kycThresholdNgn: number;
  regulatoryBody: string;
  complianceNote: string;
  updatedAt: string;
}

export interface PaymentProviderDescriptor {
  id: string;
  name: string;
  subtitle: string;
  supportedCurrencies: string[];
  supportsDeposits: boolean;
  supportsDirectCheckout: boolean;
  supportsWithdrawals: boolean;
  configured: boolean;
  settlementMode: 'instant_internal' | 'rail_intent';
}

export interface LexusPrizeInfo {
  variant: string;
  condition: string;
  estimatedMileage: string;
  inspectionStatus: string;
  vin: string;
  marketValueNgn: number;
  estimatedLocalValue: MoneyDisplay;
  exteriorImageUrl: string;
  interiorImageUrl: string;
  informationalNotice: string;
}

export interface UserComplianceState {
  ageVerified: boolean;
  ageConfirmedAt: string | null;
  kycStatus: 'unverified' | 'pending' | 'verified';
  kycFullName: string | null;
  complianceAccepted: boolean;
}

export interface PlatformConfigResponse {
  ok: boolean;
  canonicalBaseCurrency: 'NGN';
  migrationCompleted: boolean;
  migratedAt: string | null;
  commissionBps: number;
  commissionPercent: number;
  reservationTimeoutSec?: number;
  maxReservationsPerUser?: number;
  defaultKycThresholdNgn?: number;
  megaFirstPrizeNgn?: number;
  megaSecondPrizeNgn?: number;
  detectedCountry: string;
  activeCountry: string;
  activeCurrency: string;
  requestedCurrency?: string;
  countryRule?: CountryRule;
  supportedCountries: CountryOption[];
  supportedCurrencies?: SupportedCurrencyOption[];
  countriesCount?: number;
  currenciesCount?: number;
  fx: {
    baseCurrency: 'NGN';
    activeCurrency: string;
    requestedCurrency?: string;
    fallbackApplied?: boolean;
    fallbackReason?: string | null;
    rateFromNgn: number | null;
    provider: string;
    fetchedAt: string;
    expiresAt: string;
    stale: boolean;
  };
  lexusPrize: LexusPrizeInfo;
  paymentProviders: PaymentProviderDescriptor[];
  paymentsManagedBy?: 'fd53' | 'aistudio';
  paymentsWithdrawalsEnabled?: boolean;
  paymentsWithdrawalsMessage?: string | null;
  userCompliance: UserComplianceState | null;
}

export type SlotReservationStatus = 'available' | 'reserved_by_you' | 'reserved' | 'purchased';

export interface CardSlot {
  slotNumber: number;
  symbol?: string;
  status?: SlotReservationStatus;
  isTaken: boolean;
  isMine: boolean;
  isReserved?: boolean;
  isReservedByMe?: boolean;
  reservedUntil?: string | null;
  ownerUserId?: string | null;
  ownerUsername?: string | null;
  purchasedAt?: string | null;
}

export interface PurchasedNumber {
  slotNumber: number;
  symbol?: string;
  purchasedAt: string | null;
}

export interface PrizeAwardItem {
  id?: string;
  rank: 1 | 2 | 3;
  winningNumber: number;
  winnerUserId?: string;
  winnerUsername: string;
  prizeType: 'cash' | 'vehicle';
  cashAmountNgn: number | null;
  cashDisplay: MoneyDisplay | null;
  vehicleModel: string | null;
  vehicleCondition: string | null;
  vehicleMileage?: string | null;
  vehicleEstimatedValueNgn?: number | null;
  vehicleEstimatedDisplay: MoneyDisplay | null;
  claimStatus: string;
}

export interface CompletedDrawResult {
  drawId: string;
  cardId: string;
  roundNumber: number;
  winningNumber: number;
  winningSymbol: string;
  winnerUsername: string;
  payoutAmount: number;
  payoutNgn?: number;
  payoutDisplay?: MoneyDisplay;
  awards?: PrizeAwardItem[];
  settledAt: string;
}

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
export type CardMediaType = 'image' | 'video';

export type CardShowcaseStyle = 'standard' | 'mega_showcase';

export interface PrizeImageItem {
  imageId?: string | null;
  imageUrl: string;
  source?: PrizeImageSource | null;
  caption?: string;
  isPrimary?: boolean;
  /** Image or video. Absent means image (legacy cards). */
  mediaType?: CardMediaType | null;
  /** Stored MIME type, e.g. image/jpeg or video/mp4. */
  mimeType?: string | null;
  /** Optional poster image shown before a video is played. */
  posterUrl?: string | null;
}

export type OpeningPhase = 'idle' | 'full_scheduled' | 'ai_opening' | 'revealing' | 'revealed';

export interface OpeningState {
  phase: OpeningPhase;
  roundNumber: number;
  drawId?: string | null;
  isFull?: boolean;
  openAt?: string | null;
  openAtFormatted?: string | null;
  countdownSec?: number;
  goodLuckPosted?: boolean;
  congratsPosted?: boolean;
  totalWinners?: number;
  revealOrder?: number[];
  revealedRanks?: number[];
  revealedAwards?: Array<{
    rank: number;
    winningNumber: number;
    winningSymbol?: string;
    winnerUserId?: string;
    winnerUsername: string;
    payoutAmountNgn?: number;
    payoutDisplay?: MoneyDisplay | null;
    cashAmountNgn?: number | null;
    cashDisplay?: MoneyDisplay | null;
    isPhysicalPrize?: boolean;
    prizeType?: string;
    prizeTitle?: string;
    vehicleModel?: string | null;
    vehicleEstimatedDisplay?: MoneyDisplay | null;
  }>;
  aiMessage?: string | null;
  completedAt?: string | null;
}

export interface MegaPrizes {
  firstPrizeNgn: number;
  firstPrizeDisplay: MoneyDisplay;
  secondPrizeNgn: number;
  secondPrizeDisplay: MoneyDisplay;
  thirdPrizeVehicle: LexusPrizeInfo;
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

export interface NyvoraCard {
  id: string;
  cardType: 'standard' | 'mega_jackpot';
  gameType?: string;
  showcaseStyle?: CardShowcaseStyle;
  canonicalCurrency: 'NGN' | 'USD';
  isLegacyUsd?: boolean;
  cardNumber: number;
  emoji: string;
  title: string;
  entryPrice: number;
  entryPriceNgn: number;
  entryPriceDisplay: MoneyDisplay;
  prizePool: number;
  prizePoolNgn: number;
  prizePoolDisplay: MoneyDisplay;
  grossPoolNgn?: number;
  payoutMode?: PayoutMode;
  commissionBps?: number;
  commissionPercent?: number;
  platformDeductionNgn?: number;
  platformDeductionDisplay?: MoneyDisplay;
  financialBreakdown?: CardFinancialBreakdown;
  /** True only when the API granted this viewer access to owner financial shares. */
  viewerCanViewFinancials?: boolean;
  totalSlots: number;
  isPaginated?: boolean;
  filledSlots: number;
  reservedCount?: number;
  myReservedNumbers?: Array<number | { slotNumber: number; reservedUntil?: string; quoteId?: string }>;
  winnersCount?: number;
  prizeAmountsNgn?: number[];
  prizeAmountsDisplay?: MoneyDisplay[];
  prizeType?: PrizeType;
  imageUrl?: string | null;
  coverImage?: string | null;
  thumbnail?: string | null;
  prizeImages?: PrizeImageItem[];
  prize_images?: PrizeImageItem[];
  prizeSpec?: PrizeSpec;
  drawRules?: DrawRulesSpec;
  reservationTimeoutSec?: number;
  autoRenew?: boolean;
  visibility?: CardVisibility;
  allowedCountries?: string[];
  inviteCode?: string | null;
  platformShare?: number;
  ownerShare?: number;
  status: 'open' | 'active_round' | 'settled' | 'paused' | 'opening' | 'archived';
  roundNumber: number;
  activeDrawId?: string | null;
  activeDrawKey: string;
  openingState?: OpeningState | null;
  slots: CardSlot[];
  myNumbers: PurchasedNumber[];
  myNumbersCount?: number;
  winnerHidden: boolean;
  winnerUsername?: string | null;
  winningSlot?: number | null;
  winningNumber?: number | null;
  winningSymbol?: string | null;
  megaPrizes?: MegaPrizes;
  lastCompletedDraw?: CompletedDrawResult | null;
  watchersCount: number;
  isWatching: boolean;
  onlineCount: number;
}

export interface MegaNumberPageResponse {
  ok: boolean;
  cardType: 'standard' | 'mega_jackpot';
  totalNumbers: number;
  filledCount: number;
  reservedCount?: number;
  page: number;
  pageSize: number;
  totalPages: number;
  myNumbersCount?: number;
  highlightedNumber?: number | null;
  items: CardSlot[];
}

export interface CheckoutQuote {
  quoteId: string;
  cardId: string;
  roundNumber: number;
  slotNumbers: number[];
  canonicalCurrency: 'NGN';
  canonicalGrossNgn: number;
  commissionBps: number;
  commissionPercent: number;
  commissionNgn: number;
  netPoolNgn: number;
  displayCurrency: string;
  fxRate: number;
  fxProvider: string;
  fxFetchedAt: string;
  lockedDisplayTotal: number;
  formattedLockedTotal: string;
  ticketPriceDisplay: MoneyDisplay;
  subtotalDisplay: MoneyDisplay;
  platformDeductionDisplay: MoneyDisplay;
  paymentProvider: string;
  reservationIds?: string[];
  timeoutSec?: number;
  expiresAt: string;
}

export interface PaymentIntentRecord {
  id: string;
  intentId: string;
  idempotencyKey: string;
  userId: string;
  purpose: 'checkout' | 'deposit' | 'withdraw';
  provider: string;
  providerName?: string;
  status: 'pending' | 'confirmed' | 'settled' | 'failed' | 'cancelled' | 'reversed';
  canonicalAmountNgn: number;
  displayCurrency: string;
  displayAmount: number;
  fxRate: number;
  cardId?: string | null;
  roundNumber?: number | null;
  slotNumbers?: number[];
  quoteId?: string | null;
  reference: string;
  checkoutUrl?: string | null;
  instructions?: string;
  sandboxMode?: boolean;
  createdAt?: string;
}

export interface AuditLogEntry {
  id: string;
  eventType: string;
  actorUserId?: string | null;
  cardId?: string | null;
  roundNumber?: number | null;
  slotNumbers?: number[];
  quoteId?: string | null;
  intentId?: string | null;
  idempotencyKey?: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface FxHistoryEntry {
  id: string;
  baseCurrency: string;
  provider: string;
  ratesCount: number;
  sampleRates?: Record<string, number>;
  fetchedAt: string;
  expiresAt?: string | null;
}

export interface WalletTransaction {
  id: string;
  type: 'deposit' | 'withdraw' | 'purchase' | 'payout' | 'withdraw_reversal' | 'deposit_reversal' | 'refund' | 'referral_commission' | 'referral_bonus';
  entryType?: string;
  amount: number;
  canonicalCurrency: 'NGN' | 'USD';
  canonicalAmountNgn: number;
  displayCurrency: string;
  formattedAmount: string;
  originalCurrency?: string;
  originalAmount?: number;
  fxRate?: number;
  status: string;
  isLegacyUsd?: boolean;
  description: string;
  createdAt: string;
}

export interface WalletSummary {
  balance: number;
  currency: string;
  currencySymbol: string;
  formattedBalance: string;
  canonicalCurrency: 'NGN';
  canonicalBalanceNgn: number;
  balanceDisplay?: MoneyDisplay;
  fxRate?: number;
  fxProvider?: string;
  fxFetchedAt?: string;
  transactions: WalletTransaction[];
}

export interface ChatMessage {
  id: string;
  cardId: string;
  cardName?: string;
  drawId?: string | null;
  roundNumber?: number | null;
  userId: string;
  username: string;
  avatarEmoji: string;
  message: string;
  messageType: 'text' | 'system' | 'round_event' | 'purchase_event';
  metadata?: {
    cardId?: string;
    cardName?: string;
    roundNumber?: number;
    buyerUserId?: string;
    buyerUsername?: string;
    slotsCount?: number;
    slots?: number[];
    filledSlots?: number;
    totalSlots?: number;
    purchasedAt?: string;
    [key: string]: unknown;
  };
  createdAt: string;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  category: string;
  cardId?: string | null;
  drawId?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface WinnerRecord {
  id: string;
  drawId: string;
  cardId: string;
  cardTitle?: string;
  cardType?: 'standard' | 'mega_jackpot';
  canonicalCurrency?: 'NGN' | 'USD';
  isLegacyUsd?: boolean;
  cardNumber: number;
  emoji: string;
  roundNumber: number;
  winnerUserId?: string;
  winnerUsername: string;
  winningSlot: number;
  winningNumber: number;
  winningSymbol: string;
  payoutAmount: number;
  payoutNgn?: number;
  payoutDisplay?: MoneyDisplay | null;
  prizeType?: PrizeType;
  prizeTitle?: string;
  prizeImageUrl?: string | null;
  prizeSpec?: PrizeSpec;
  awards?: PrizeAwardItem[];
  settledAt: string;
}

export interface SupportTicketMessage {
  id: string;
  messageId: string;
  ticketId: string;
  senderUserId?: string;
  senderRole: string;
  senderName: string;
  body: string;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  isReadByUser?: boolean;
  isReadByOwner?: boolean;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  userId?: string;
  subject: string;
  message: string;
  status: string;
  unreadCount?: number;
  messagesCount?: number;
  attachmentUrl?: string | null;
  updatedAt?: string;
  messages?: SupportTicketMessage[];
  createdAt: string;
}

export interface OwnerMessage {
  id: string;
  messageId: string;
  userId?: string;
  recipientEmail?: string;
  subject: string;
  body: string;
  category: string;
  isRead: boolean;
  createdAt: string;
}

export interface OwnerUserSummary {
  id: string;
  username: string;
  email: string;
  role: 'player' | 'owner';
  balanceNgn: number;
  balanceFormatted: string;
  depositsNgn: number;
  withdrawalsNgn: number;
  ticketsBought: number;
  winsCount: number;
  banned: boolean;
  banReason?: string | null;
  isActive: boolean;
  lastActiveAt?: string | null;
  createdAt: string;
}

export interface OwnerPaymentItem {
  id: string;
  intentId: string;
  idempotencyKey: string;
  userId: string;
  username: string;
  email: string;
  purpose: string;
  provider: string;
  status: string;
  canonicalAmountNgn: number;
  displayCurrency: string;
  displayAmount: number;
  reference: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface OwnerNumberPurchaseItem {
  id: string;
  cardId: string;
  cardTitle: string;
  cardType: 'standard' | 'mega_jackpot';
  roundNumber: number;
  number: number;
  symbol: string;
  userId: string;
  username: string;
  email: string;
  amountPaidNgn: number;
  platformFeeNgn?: number;
  purchasedAt: string;
}

export interface CardRoundAccountingItem {
  cardId: string;
  cardTitle: string;
  cardNumber: number;
  cardType: 'standard' | 'mega_jackpot';
  roundNumber: number;
  status: 'active' | 'opening' | 'completed' | 'paused';
  totalSlots: number;
  pricePerNumberNgn?: number;
  expectedTotalCollectedNgn?: number;
  expectedWinnerPayoutNgn?: number;
  expectedPlatformShareNgn?: number;
  expectedOwnerShareNgn?: number;
  payoutMode?: PayoutMode;
  numbersSold: number;
  totalRevenueCollectedNgn: number;
  platformCommissionBps: number;
  ownerBps?: number;
  platformCommissionNgn: number;
  ownerShareNgn?: number;
  payoutAmountReservedNgn: number;
  payoutAmountPaidNgn: number;
  amountAvailableForOwnerNgn: number;
  winnerUsername?: string | null;
  winningNumber?: number | null;
  settledAt?: string | null;
}

export interface FinancialLedgerSummary {
  totalRevenueFromPurchasesNgn: number;
  availableWithdrawalBalanceNgn: number;
  reservedWinnerPayoutBalanceNgn: number;
  paidWinnerAmountsNgn: number;
  withdrawnAmountNgn: number;
  pendingWithdrawalsNgn: number;
  remainingBalanceNgn: number;
  adRevenueNgn: number;
  totalGrossRevenueNgn: number;
  referralCommissionsPaidNgn?: number;
}

export interface OwnerGameWinnerItem {
  drawId: string;
  cardId: string;
  cardTitle: string;
  roundNumber: number;
  winningNumber: number;
  winnerUserId: string;
  winnerUsername: string;
  winnerEmail: string;
  payoutNgn: number;
  settledAt: string;
}

export interface SuspiciousAlert {
  id: string;
  severity: 'high' | 'medium' | 'low';
  category: string;
  userId: string;
  username: string;
  summary: string;
  createdAt: string;
}

export interface GameTypeSpec {
  id?: string;
  typeKey: string;
  name: string;
  description: string;
  minSlots: number;
  maxSlots: number;
  supportsMultiWinner: boolean;
  supportsVehiclePrize: boolean;
  enabled: boolean;
  createdAt?: string;
}

export interface WorkModule {
  id?: string;
  moduleKey: string;
  title: string;
  description: string;
  category: string;
  icon: string;
  enabled: boolean;
  fields: string[];
  createdAt?: string;
}

export interface WorkModuleRecord {
  id: string;
  recordId: string;
  moduleKey: string;
  userId?: string | null;
  assignedTo?: string | null;
  title: string;
  status: string;
  priority: string;
  payload: Record<string, unknown>;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PrizeItem {
  id: string;
  prizeId: string;
  prizeName: string;
  prizeCategory: string;
  prizeType: 'cash' | 'car' | 'phone' | 'laptop' | 'gadget' | 'house' | 'land' | 'motorcycle' | 'custom';
  description: string;
  estimatedValueNgn: number;
  currency: string;
  status: 'active' | 'archived';
  imageUrl?: string | null;
  imageSource?: string | null;
  images?: PrizeImageItem[];
  carAttrs?: {
    brand?: string;
    model?: string;
    year?: number;
    trim?: string;
    condition?: string;
    mileage?: string;
    color?: string;
    vin?: string;
    inspectionStatus?: string;
    [key: string]: unknown;
  };
  createdAt: string;
  updatedAt: string;
}

export interface AdItem {
  id: string;
  adKey: string;
  title: string;
  mediaType: 'image' | 'video' | 'banner' | 'interstitial' | 'sponsored_card' | 'native';
  mediaUrl: string;
  destinationUrl: string;
  networkType: 'platform' | 'google_ads' | 'facebook_ads' | 'custom' | 'direct' | 'adsense' | 'admob' | 'sponsor';
  startDate: string;
  endDate: string;
  status: 'active' | 'paused' | 'archived';
  impressions: number;
  clicks: number;
  revenueNgn: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdSubmissionItem {
  id: string;
  userId: string;
  username: string;
  title: string;
  mediaType: 'image' | 'video' | 'banner';
  mediaUrl: string;
  destinationUrl: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string | null;
  impressions: number;
  clicks: number;
  createdAt: string;
  updatedAt: string;
}

export interface OwnerWithdrawalItem {
  id: string;
  withdrawalId: string;
  userId: string;
  amountNgn: number;
  status: 'pending' | 'processing' | 'paid' | 'failed';
  bankCode: string;
  accountNumber: string;
  accountName: string;
  reference: string;
  createdAt: string;
  updatedAt: string;
}

export interface CardRevenueSplit {
  cardId: string;
  platformCommissionBps: number;
  ownerBps: number;
  adRevenueBps: number;
  updatedAt: string;
}

export interface StaffInvitationItem {
  id: string;
  invitationId: string;
  email: string;
  name: string;
  role: StaffRole;
  permissions: StaffPermission[];
  teamConditions: string;
  jobDescription?: string;
  responsibilities?: string;
  workDuties?: string[];
  workSchedule?: string;
  salaryNgn?: number;
  salaryCurrency?: string;
  paydayRule?: string;
  firstMonthRule?: PayrollFirstMonthRule;
  initialStatus?: 'active' | 'pending';
  requireTermsApproval?: boolean;
  hasTempPassword?: boolean;
  credentialMode?: 'temp_password' | 'setup_link';
  linkedStaffId?: string | null;
  linkedUserId?: string | null;
  status: 'pending' | 'accepted' | 'approved' | 'rejected' | 'expired' | 'revoked';
  acceptedAt?: string | null;
  acceptedChecks?: string[];
  activatedAt?: string | null;
  roleAssignedAt?: string | null;
  onboarding?: StaffOnboardingProgress;
  acceptedUserAgent?: string | null;
  acceptedDeviceHint?: string | null;
  inviteLink?: string | null;
  expiresAt: string;
  invitedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface StaffIdentityVerificationItem {
  id: string;
  verificationId: string;
  userId: string;
  staffId?: string;
  email: string;
  legalName: string;
  country: string;
  dateOfBirth: string;
  profilePhotoUrl?: string | null;
  govIdPhotoUrl?: string | null;
  selfiePhotoUrl?: string | null;
  status: StaffVerificationStatus;
  reviewerNote?: string | null;
  reviewNote?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  submittedAt?: string;
  createdAt?: string;
  updatedAt: string;
}

export interface StaffPayoutAccountItem {
  id: string;
  payoutAccountId?: string;
  accountId?: string;
  userId: string;
  staffId?: string;
  email: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  country: string;
  currency: string;
  paymentMethodType: 'bank_transfer' | 'mobile_money' | 'afriex' | 'wire' | 'crypto';
  status: StaffPayoutStatus;
  reviewerNote?: string | null;
  reviewNote?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffPayrollRecordItem {
  id: string;
  payrollId: string;
  staffId: string;
  userId: string;
  staffName: string;
  email?: string;
  staffEmail?: string;
  role?: StaffRole;
  cycleMonth: string; // YYYY-MM
  baseSalaryNgn: number;
  proratedAmountNgn: number;
  computedAmountNgn?: number;
  currency: string;
  firstMonthRule: PayrollFirstMonthRule;
  paydayRule?: string;
  proratedDays?: number | null;
  totalCycleDays?: number | null;
  eligibleForPayout: boolean;
  eligibilityReason?: string | null;
  payoutSnapshot?: string | null;
  status: 'pending_approval' | 'approved' | 'paid' | 'held' | 'ineligible';
  approvedBy?: string | null;
  approvedAt?: string | null;
  paidBy?: string | null;
  paidAt?: string | null;
  paymentRef?: string | null;
  paymentReference?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffPresenceItem {
  userId: string;
  staffId?: string;
  email: string;
  staffName?: string;
  username?: string;
  role?: StaffRole;
  status: 'online' | 'away' | 'offline';
  isOnline?: boolean;
  lastActiveAt: string;
  lastSeenAt?: string;
  lastLoginAt?: string | null;
  currentTaskOrPage?: string | null;
  deviceHint?: string | null;
}

export interface StaffTaskItem {
  id: string;
  taskId: string;
  assignedToUserId?: string | null;
  assignedToEmail: string;
  assignedToName?: string | null;
  title: string;
  description?: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  status: 'pending' | 'in_progress' | 'completed' | 'reviewed';
  deadline?: string | null;
  completedNotes?: string | null;
  completedAt?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface StaffActivityLogItem {
  id: string;
  activityId: string;
  userId: string;
  staffId?: string;
  email: string;
  actionType: string;
  action?: string;
  summary: string;
  metadata?: Record<string, unknown>;
  pageOrTask?: string | null;
  deviceHint?: string | null;
  createdAt: string;
}

export interface StaffWarningItem {
  id: string;
  warningId: string;
  userId: string;
  staffId?: string;
  email: string;
  severity: 'notice' | 'warning' | 'final_warning' | 'suspension';
  reason: string;
  issuedBy: string;
  acknowledgedAt?: string | null;
  createdAt: string;
}

export interface StaffLoginRequestItem {
  id: string;
  requestId: string;
  userId: string;
  email: string;
  username: string;
  role: string;
  permissions: StaffPermission[];
  deviceInfo: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: string;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
}

export interface StaffPortalOverview {
  ok?: boolean;
  staffMember: StaffMemberItem | null;
  member?: StaffMemberItem | null;
  invitation: StaffInvitationItem | null;
  verification: StaffIdentityVerificationItem | null;
  payoutAccount: StaffPayoutAccountItem | null;
  payrollRecords: StaffPayrollRecordItem[];
  tasks: StaffTaskItem[];
  warnings: StaffWarningItem[];
  presence: StaffPresenceItem | null;
  recentActivity: StaffActivityLogItem[];
  activityLogs?: StaffActivityLogItem[];
  ownerMessages: DirectMessageItem[];
  gateState?: {
    mustChangePassword: boolean;
    mustAcceptConditions: boolean;
    accountPendingActivation: boolean;
    accountSuspended: boolean;
    canAccessWorkTools: boolean;
  };
}

export interface AdRevenueConfig {
  adOwnerShareBps: number;
  adPlatformShareBps: number;
  adPlacementRules: string;
  estimatedCpmNgn?: number;
  estimatedCpcNgn?: number;
  totalAdRevenueNgn?: number;
  ownerAdEarningsNgn?: number;
  platformAdEarningsNgn?: number;
}

export interface OwnerDashboardData {
  metrics: {
    totalUsers: number;
    activeUsers: number;
    newUsersToday: number;
    bannedUsersCount: number;
    totalWalletBalanceNgn: number;
    totalWalletBalanceFormatted: string;
    totalDepositsNgn: number;
    totalDepositsFormatted: string;
    totalWithdrawalsNgn: number;
    totalWithdrawalsFormatted: string;
    totalVolumeNgn: number;
    totalVolumeFormatted: string;
    totalRounds: number;
    totalPurchasesCount: number;
    openSupportTicketsCount: number;
    unreadSupportCount?: number;
    paymentsManagedBy?: 'fd53' | 'aistudio';
  };
  earningsSummary: {
    totalPlatformEarningsNgn: number;
    adEarningsNgn: number;
    ownerAdEarningsNgn?: number;
    platformAdEarningsNgn?: number;
    cardCommissionEarningsNgn: number;
    cardOwnerProfitNgn?: number;
    withdrawalReadyBalanceNgn: number;
    pendingBalanceNgn: number;
    paidBalanceNgn: number;
    totalRevenueFromPurchasesNgn?: number;
    availableWithdrawalBalanceNgn?: number;
    reservedWinnerPayoutBalanceNgn?: number;
    paidWinnerAmountsNgn?: number;
    withdrawnAmountNgn?: number;
    remainingBalanceNgn?: number;
  };
  financialLedger?: FinancialLedgerSummary;
  cardRoundAccounting?: CardRoundAccountingItem[];
  users: OwnerUserSummary[];
  paymentHistory: OwnerPaymentItem[];
  numberPurchases: OwnerNumberPurchaseItem[];
  gameWinners: OwnerGameWinnerItem[];
  suspiciousActivity: SuspiciousAlert[];
  supportTickets: Array<SupportTicket & { userId: string; username: string; email: string }>;
  ownerMessages: OwnerMessage[];
  gameTypes: GameTypeSpec[];
  workModules: WorkModule[];
  workModuleRecords: WorkModuleRecord[];
  prizes: PrizeItem[];
  ads: AdItem[];
  adSubmissions: AdSubmissionItem[];
  adRevenueConfig?: AdRevenueConfig;
  withdrawals: OwnerWithdrawalItem[];
  revenueSplits: CardRevenueSplit[];
  auditLogs: AuditLogEntry[];
  fxHistory: FxHistoryEntry[];
  awards: Array<Record<string, unknown>>;
  announcements?: AnnouncementItem[];
  dailyPosts?: DailyPostItem[];
  winnerPayoutChoices?: WinnerPayoutChoiceItem[];
  staffMembers?: StaffMemberItem[];
  staffInvitations?: StaffInvitationItem[];
  staffLoginRequests?: StaffLoginRequestItem[];
  staffVerifications?: StaffIdentityVerificationItem[];
  staffPayoutAccounts?: StaffPayoutAccountItem[];
  staffPayroll?: StaffPayrollRecordItem[];
  staffPresence?: StaffPresenceItem[];
  staffTasks?: StaffTaskItem[];
  staffActivity?: StaffActivityLogItem[];
  staffWarnings?: StaffWarningItem[];
  viewerPermissions?: StaffPermission[];
  config: Record<string, unknown>;
}

export interface InvitedUserItem {
  userId: string;
  username: string;
  joinedAt: string;
  commissionPaid?: boolean;
  commissionAmountNgn?: number;
  commissionEarnedNgn?: number;
  status?: string;
}

export interface ReferralProfile {
  inviteCode?: string;
  referralCode?: string;
  inviteLink?: string;
  referralLink?: string;
  invitedCount: number;
  referralEarningsNgn?: number;
  totalCommissionNgn?: number;
  invitedUsers: InvitedUserItem[];
}

export interface DirectMessageItem {
  id: string;
  messageId: string;
  senderUserId: string;
  senderUsername: string;
  recipientUserId: string;
  recipientUsername: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export interface UserNotificationItem {
  id: string;
  notificationId: string;
  title: string;
  body: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export interface WinnerPayoutChoiceItem {
  id: string;
  choiceId: string;
  userId: string;
  drawId?: string;
  cardId?: string;
  prizeTitle: string;
  prizeType: string;
  prizeValueNgn: number;
  choice?: 'money' | 'item' | null;
  status:
    | 'pending_confirmation'
    | 'money_payout_requested'
    | 'appointment_needed'
    | 'scheduled'
    | 'delivered'
    | 'completed'
    | 'money_credited';
  appointmentDate?: string | null;
  deliveryNotes?: string | null;
  adminNotes?: string | null;
  contactDetails?: string | null;
  winnerContactJson?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface HelpCentreChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface DailyPostItem {
  id: string;
  postId: string;
  title: string;
  content: string;
  postType: 'daily_update' | 'reminder' | 'announcement' | 'featured_card' | 'winner_highlight' | 'promo' | string;
  status: 'published' | 'draft' | 'archived' | string;
  authorUserId?: string;
  scheduledDate?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface AiActivityLogItem {
  id: string;
  logId: string;
  action: string;
  prompt?: string;
  response?: string;
  userId?: string;
  status: string;
  createdAt: string;
}

export type MobileScreen =
  | 'splash'
  | 'onboarding'
  | 'login'
  | 'signup'
  | 'home'
  | 'games'
  | 'detail'
  | 'checkout'
  | 'wallet'
  | 'deposit'
  | 'withdraw'
  | 'notifications'
  | 'winners'
  | 'profile'
  | 'settings'
  | 'support'
  | 'chat'
  | 'admin';
