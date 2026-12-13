import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  AtSign,
  Bell,
  Car,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  Globe,
  Grid,
  HelpCircle,
  Home,
  Lock,
  LogOut,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Share2,
  Shield,
  Sparkles,
  Trophy,
  Upload,
  User as UserIcon,
  UserPlus,
  Users,
  Wallet,
  WifiOff,
  XCircle,
} from 'lucide-react';
import lexusExteriorImg from '../assets/images/lexus_rx350_exterior_1795162776713.jpg';
import { useLanguage } from '../i18n/LanguageProvider';
import { LanguagePicker } from './LanguagePicker';
import lexusInteriorImg from '../assets/images/lexus_rx350_interior_1795162777365.jpg';
import { NyvoraLogo } from './NyvoraLogo';
import { PaystackBankSelect, type PaystackBankOption } from './PaystackBankSelect';
import { OwnerDashboard } from './OwnerDashboard';
import { WorkerPortalPanel } from './WorkerPortalPanel';
import { isFirebaseBackend } from '../lib/backendConfig';
import { firebaseGoogleSignIn } from '../lib/firebaseBackendProvider';
import { auth as firebaseAuth } from '../lib/firebaseClient';
import { subscribeNyvoraRealtime } from '../lib/realtimeClient';
import {
  activateStoredAccountTokens,
  apiRequest,
  ApiRequestError,
  checkBackendReadiness,
  clearAllSessionStorage,
  generateIdempotencyKey,
  getCachedUser,
  getOnboardingSeen,
  getStoredAccounts,
  getStoredActiveProfileId,
  getStoredLocale,
  getStoredRefreshToken,
  getStoredToken,
  hasKnownDeviceAccount,
  invalidateApiCache,
  isBackendSleepingError,
  markStoredAccountSignedOut,
  removeStoredAccount,
  setCachedUser,
  setCurrentScreenName,
  setOnboardingSeen,
  setStoredActiveProfileId,
  setStoredLocale,
  setStoredRefreshToken,
  setStoredToken,
  upsertStoredAccountSession,
} from '../lib/api';
import type { StoredAccountSession } from '../lib/api';
import {
  AuthErrorSuppressor,
  parseAuthSuccessPayload,
} from '../lib/authContract';
import {
  CARD_MEDIA_ACCEPT,
  compressImageFileToDataUrl,
  extractImageIdFromUrl,
  fileToDataUrl,
  inferCardMediaType,
  normalizePrizeImageList,
  validateCardMediaFile,
} from '../lib/imageUtils';
import { CARD_TOTAL_SLOTS, getSymbolForNumber } from '../lib/numberSymbols';
import {
  getStaffRoleTemplate,
  isStaffRole,
  TEAM_CONDITION_CHECKLIST,
} from '../lib/staffRoleTemplates';
import type {
  AnnouncementItem,
  AppNotification,
  CardSlot,
  ChatMessage,
  CheckoutQuote,
  CountryComplianceStatus,
  DailyPostItem,
  DirectMessageItem,
  HelpCentreChatMessage,
  InvitedUserItem,
  MegaNumberPageResponse,
  MobileScreen,
  NyvoraCard,
  OpeningState,
  OwnerMessage,
  PaymentIntentRecord,
  PlatformConfigResponse,
  PlayerProfile,
  PrizeAwardItem,
  PrizeImageItem,
  PrizeImageSource,
  PrizeType,
  ReferralProfile,
  StaffInvitationItem,
  SupportTicket,
  SupportTicketMessage,
  User,
  WalletSummary,
  WinnerPayoutChoiceItem,
  WinnerRecord,
} from '../types/nyvora';

function isPaginatedCard(card: NyvoraCard | null | undefined): boolean {
  if (!card) return false;
  if (card.cardType === 'mega_jackpot' || card.isPaginated) return true;
  if (card.totalSlots > 200) return true;
  return Array.isArray(card.slots) && card.slots.length === 0 && card.totalSlots > 0;
}

function isShowcaseCard(card: NyvoraCard | null | undefined): boolean {
  if (!card) return false;
  return card.cardType === 'mega_jackpot' || card.showcaseStyle === 'mega_showcase';
}

function getCardImages(card: NyvoraCard | null | undefined): PrizeImageItem[] {
  if (!card) return [];
  const items: PrizeImageItem[] = [];
  const seen = new Set<string>();
  const pushImg = (img: { imageId?: string | null; imageUrl?: string | null; imageurl?: string | null; source?: PrizeImageSource | string | null; isPrimary?: boolean; caption?: string; mediaType?: string | null; mimeType?: string | null; posterUrl?: string | null }) => {
    const url = ((img.imageUrl || (img as any).imageurl || '') as string).trim();
    if (!url || seen.has(url)) return;
    seen.add(url);
    items.push({
      imageId: img.imageId || extractImageIdFromUrl(url),
      imageUrl: url,
      source: (img.source as PrizeImageItem['source']) || 'upload',
      isPrimary: Boolean(img.isPrimary),
      caption: img.caption,
      mediaType: (img.mediaType === 'video' || String(img.mimeType || '').startsWith('video/') || /\.(mp4|webm|mov|ogg)(\?|$)/.test(url) ? 'video' : 'image') as PrizeImageItem['mediaType'],
      mimeType: img.mimeType || null,
      posterUrl: img.posterUrl || null,
    });
  };
  if (Array.isArray(card.prizeSpec?.images)) {
    for (const img of card.prizeSpec.images) {
      if (img && ((img as any).imageUrl || (img as any).imageurl)) pushImg(img);
    }
  }
  if (card.prizeSpec?.imageUrl) {
    pushImg({
      imageId: card.prizeSpec.imageId || null,
      imageUrl: card.prizeSpec.imageUrl,
      source: card.prizeSpec.imageSource || 'upload',
      isPrimary: items.length === 0,
    });
  }
  if (card.imageUrl) {
    pushImg({ imageUrl: card.imageUrl, isPrimary: items.length === 0 });
  }
  if (card.coverImage) {
    pushImg({ imageUrl: card.coverImage });
  }
  if (card.thumbnail) {
    pushImg({ imageUrl: card.thumbnail });
  }
  if (Array.isArray(card.prizeImages)) {
    for (const img of card.prizeImages) {
      if (img && ((img as any).imageUrl || (img as any).imageurl)) pushImg(img);
    }
  }
  if (Array.isArray((card as any).prize_images)) {
    for (const img of (card as any).prize_images) {
      if (img && ((img as any).imageUrl || (img as any).imageurl)) pushImg(img);
    }
  }
  if (card.cardType === 'mega_jackpot' && items.length === 0) {
    pushImg({ imageUrl: lexusExteriorImg, caption: '2013 Lexus RX 350 Exterior', isPrimary: true });
    pushImg({ imageUrl: lexusInteriorImg, caption: '2013 Lexus RX 350 Interior', isPrimary: false });
  }
  const normalized = normalizePrizeImageList(items);
  // Ensure the primary photo comes first so array[0] matches the selected cover
  return normalized.sort((a, b) => Number(Boolean(b.isPrimary)) - Number(Boolean(a.isPrimary)));
}

interface NyvoraMobileShellProps {
  activeScreen: MobileScreen;
  onScreenChange: (screen: MobileScreen) => void;
  platformPreview?: 'ios' | 'android';
}

const PAYSTACK_WITHDRAWALS_UPGRADE_MESSAGE =
  'Withdrawals will be available after our payment account is upgraded.';
const PAYSTACK_BANKS_CACHE_KEY = 'nyvora_paystack_banks_v1';
const PAYSTACK_BANKS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

interface PaystackBankCacheEntry {
  fetchedAt: number;
  banks: PaystackBankOption[];
}

function readCachedPaystackBanks(): PaystackBankCacheEntry | null {
  try {
    const raw = window.localStorage.getItem(PAYSTACK_BANKS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PaystackBankCacheEntry>;
    if (!Array.isArray(parsed.banks) || typeof parsed.fetchedAt !== 'number') return null;
    const banks = parsed.banks.filter(
      (bank): bank is PaystackBankOption =>
        Boolean(bank && typeof bank.code === 'string' && typeof bank.name === 'string')
    );
    return banks.length > 0 ? { fetchedAt: parsed.fetchedAt, banks } : null;
  } catch {
    return null;
  }
}

function writeCachedPaystackBanks(banks: PaystackBankOption[]): void {
  try {
    const entry: PaystackBankCacheEntry = { fetchedAt: Date.now(), banks };
    window.localStorage.setItem(PAYSTACK_BANKS_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Storage can be blocked in embedded previews; the server cache still applies.
  }
}

export const NyvoraMobileShell: React.FC<NyvoraMobileShellProps> = ({
  activeScreen,
  onScreenChange,
  platformPreview = 'ios',
}) => {
  const { language, setLanguage, syncLanguage, t } = useLanguage();
  const [baseUser, setBaseUser] = useState<User | null>(null);
  const user = useMemo(() => {
    if (!baseUser) return null;
    const email = (baseUser.email || '').trim().toLowerCase();
    if (email === 'ezehc510@gmail.com') {
      return {
        ...baseUser,
        role: 'owner' as const,
        permissions: (baseUser.permissions?.length ? baseUser.permissions : ['manage_cards', 'manage_users', 'manage_wallets', 'manage_payouts', 'manage_staff', 'manage_announcements', 'manage_settings', 'view_audit_logs', 'view_earnings']) as any,
      };
    }
    return baseUser;
  }, [baseUser]);
  const setUser = setBaseUser;
  const [platformConfig, setPlatformConfig] = useState<PlatformConfigResponse | null>(null);
  const [selectedCountry, setSelectedCountry] = useState<string>(
    () => getStoredLocale().countryCode || ''
  );
  const [selectedCurrency, setSelectedCurrency] = useState<string>(
    () => getStoredLocale().currencyCode || ''
  );
  const [showLocaleModal, setShowLocaleModal] = useState(false);
  const [localeSearch, setLocaleSearch] = useState('');
  const [localeTab, setLocaleTab] = useState<'countries' | 'currencies'>('countries');

  const [cards, setCards] = useState<NyvoraCard[]>([]);
  const [selectedCardId, setSelectedCardId] = useState<string>('');
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [unreadAnnouncementsCount, setUnreadAnnouncementsCount] = useState<number>(0);
  const [urgentAnnouncementPopup, setUrgentAnnouncementPopup] = useState<AnnouncementItem | null>(null);
  const [expandedAnnouncementId, setExpandedAnnouncementId] = useState<string | null>(null);
  const [winners, setWinners] = useState<WinnerRecord[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [ownerMessages, setOwnerMessages] = useState<OwnerMessage[]>([]);

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [bootstrapping, setBootstrapping] = useState<boolean>(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Auth & private invitation states (no public staff portal)
  const [staffInviteId, setStaffInviteId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('staffInvite') || '';
    }
    return '';
  });
  const [staffInviteToken, setStaffInviteToken] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('token') || '';
    }
    return '';
  });
  const [staffInviteDetails, setStaffInviteDetails] = useState<StaffInvitationItem | null>(null);
  const [staffInviteLoading, setStaffInviteLoading] = useState(false);
  const [staffInviteError, setStaffInviteError] = useState<string | null>(null);
  const [staffInviteChecks, setStaffInviteChecks] = useState<Record<string, boolean>>({});
  const [staffInviteSubmitting, setStaffInviteSubmitting] = useState(false);
  const [staffWorkSubView, setStaffWorkSubView] = useState<'portal' | 'modules'>('portal');
  const [staffTargetModuleTab, setStaffTargetModuleTab] = useState<string>('overview');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [signupUsername, setSignupUsername] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPhone, setSignupPhone] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupLanguage, setSignupLanguage] = useState(() => language);
  const [signupInviteCode, setSignupInviteCode] = useState(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const queryCode = params.get('ref') || params.get('invite') || '';
      if (queryCode) return queryCode;
      const match = window.location.pathname.match(/^\/(?:invite|ref)\/([a-zA-Z0-9_\-]+)/);
      if (match && match[1]) return decodeURIComponent(match[1]);
    }
    return '';
  });
  const [signupAgeConfirmed, setSignupAgeConfirmed] = useState(true);
  const [signupDuplicateEmail, setSignupDuplicateEmail] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [passwordResetSending, setPasswordResetSending] = useState(false);
  const [passwordResetNotice, setPasswordResetNotice] = useState<string | null>(null);

  // Social & Referral features
  const [referralProfile, setReferralProfile] = useState<ReferralProfile | null>(null);
  const [referralLoading, setReferralLoading] = useState(false);
  const [copiedReferral, setCopiedReferral] = useState(false);
  const [directMessages, setDirectMessages] = useState<DirectMessageItem[]>([]);
  const [showDmModal, setShowDmModal] = useState(false);
  const [dmPartnerUserId, setDmPartnerUserId] = useState('');
  const [dmPartnerUsername, setDmPartnerUsername] = useState('');
  const [dmRecipientUsername, setDmRecipientUsername] = useState('');
  const [dmInputText, setDmInputText] = useState('');
  const [dmSending, setDmSending] = useState(false);

  // Multi-Account (Separate Logins on Device) & Sub-Accounts / Player Profiles
  const [deviceAccounts, setDeviceAccounts] = useState<StoredAccountSession[]>(() =>
    getStoredAccounts()
  );
  const [addingAccountMode, setAddingAccountMode] = useState(false);
  const [switchingAccountId, setSwitchingAccountId] = useState<string | null>(null);
  const [splashStatus, setSplashStatus] = useState('Starting secure services...');
  const [splashBackendDelayed, setSplashBackendDelayed] = useState(false);
  const [splashRetryNonce, setSplashRetryNonce] = useState(0);
  const [splashExiting, setSplashExiting] = useState(false);
  const [profiles, setProfiles] = useState<PlayerProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>(
    () => getStoredActiveProfileId() || ''
  );
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileEmoji, setNewProfileEmoji] = useState('🎮');
  const [profileSubmitting, setProfileSubmitting] = useState(false);

  // Onboarding
  const [slideIdx, setSlideIdx] = useState(0);

  // Filters, Mega Picker, Atomic Reservations & Checkout Quote Lock
  const [gameFilter, setGameFilter] = useState<'all' | 'open' | 'active_round'>('all');
  const [slotFilter, setSlotFilter] = useState<'all' | 'available' | 'mine'>('all');
  const [selectedSlots, setSelectedSlots] = useState<number[]>([]);
  const [megaPage, setMegaPage] = useState(1);
  const [megaJumpInput, setMegaJumpInput] = useState('1');
  const [megaSearchInput, setMegaSearchInput] = useState('');
  const [megaActiveSearch, setMegaActiveSearch] = useState('');
  const [megaPageData, setMegaPageData] = useState<MegaNumberPageResponse | null>(null);
  const [megaLoading, setMegaLoading] = useState(false);
  const [lexusPhotoView, setLexusPhotoView] = useState<'exterior' | 'interior'>('exterior');
  const [lockedQuote, setLockedQuote] = useState<CheckoutQuote | null>(null);
  const [reservationRemainingSec, setReservationRemainingSec] = useState<number>(0);
  const [quoteLocking, setQuoteLocking] = useState(false);
  const [releasingHold, setReleasingHold] = useState(false);
  const [selectedPaymentProvider, setSelectedPaymentProvider] = useState('wallet');
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [checkoutIdempotencyKey, setCheckoutIdempotencyKey] = useState(() =>
    generateIdempotencyKey('chk')
  );
  const [pendingCheckoutIntent, setPendingCheckoutIntent] =
    useState<PaymentIntentRecord | null>(null);
  const [intentConfirming, setIntentConfirming] = useState(false);
  const [watchingSubmitting, setWatchingSubmitting] = useState(false);
  const [showCreateCardForm, setShowCreateCardForm] = useState(false);

  // Wallet forms (in local currency)
  const [depositAmount, setDepositAmount] = useState('5000');
  const [depositMethod, setDepositMethod] = useState('paystack');
  const [depositIdempotencyKey, setDepositIdempotencyKey] = useState(() =>
    generateIdempotencyKey('dep')
  );
  const [pendingDepositIntent, setPendingDepositIntent] =
    useState<PaymentIntentRecord | null>(null);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawBank, setWithdrawBank] = useState<PaystackBankOption | null>(null);
  const [withdrawBanks, setWithdrawBanks] = useState<PaystackBankOption[]>([]);
  const [withdrawBanksLoading, setWithdrawBanksLoading] = useState(false);
  const [withdrawBanksError, setWithdrawBanksError] = useState<string | null>(null);
  const [withdrawBanksRefreshTick, setWithdrawBanksRefreshTick] = useState(0);
  const [withdrawAccountNumber, setWithdrawAccountNumber] = useState('');
  const [withdrawAccountName, setWithdrawAccountName] = useState('');
  const [accountResolveState, setAccountResolveState] = useState<
    'idle' | 'resolving' | 'resolved' | 'failed'
  >('idle');
  const [accountResolveError, setAccountResolveError] = useState<string | null>(null);
  const [withdrawBlockedMessage, setWithdrawBlockedMessage] = useState<string | null>(null);
  const [withdrawIdempotencyKey, setWithdrawIdempotencyKey] = useState(() =>
    generateIdempotencyKey('wd')
  );
  const [pendingWithdrawIntent, setPendingWithdrawIntent] =
    useState<PaymentIntentRecord | null>(null);
  const [walletSubmitting, setWalletSubmitting] = useState(false);

  // Load the Paystack-supported bank list (cached in localStorage for a day).
  useEffect(() => {
    if (activeScreen !== 'withdraw') return;
    let cancelled = false;
    const cached = readCachedPaystackBanks();
    if (cached) setWithdrawBanks(cached.banks);
    const cacheIsFresh = Boolean(
      cached && Date.now() - cached.fetchedAt < PAYSTACK_BANKS_CACHE_TTL_MS
    );
    if (cacheIsFresh) {
      setWithdrawBanksLoading(false);
      setWithdrawBanksError(null);
      return;
    }
    setWithdrawBanksLoading(true);
    setWithdrawBanksError(null);
    apiRequest<{ ok: boolean; banks: PaystackBankOption[] }>('/bank/banks', { skipCache: true })
      .then((res) => {
        if (cancelled) return;
        if (Array.isArray(res?.banks) && res.banks.length > 0) {
          setWithdrawBanks(res.banks);
          writeCachedPaystackBanks(res.banks);
        } else {
          setWithdrawBanksError('Could not load the bank list.');
        }
      })
      .catch(() => {
        if (!cancelled) setWithdrawBanksError('Could not load the bank list.');
      })
      .finally(() => {
        if (!cancelled) setWithdrawBanksLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeScreen, withdrawBanksRefreshTick]);

  // Ask the server whether Paystack payouts are available (Starter Business check).
  useEffect(() => {
    if (activeScreen !== 'withdraw') return;
    let cancelled = false;
    apiRequest<{ ok: boolean; blocked?: boolean; message?: string | null }>(
      '/payments/payout-capability',
      { skipCache: true }
    )
      .then((res) => {
        if (cancelled) return;
        setWithdrawBlockedMessage(
          res?.blocked ? res.message || PAYSTACK_WITHDRAWALS_UPGRADE_MESSAGE : null
        );
      })
      .catch(() => {
        // Keep the last known state; the withdrawal endpoint still guards payouts.
      });
    return () => {
      cancelled = true;
    };
  }, [activeScreen]);

  // Resolve the account name before enabling submission.
  useEffect(() => {
    if (!withdrawBank || withdrawAccountNumber.length !== 10) {
      setWithdrawAccountName('');
      setAccountResolveState('idle');
      setAccountResolveError(null);
      return;
    }
    let cancelled = false;
    setWithdrawAccountName('');
    setAccountResolveState('resolving');
    setAccountResolveError(null);
    const timer = setTimeout(() => {
      apiRequest<{ ok: boolean; accountName?: string }>(
        `/bank/resolve-account?accountNumber=${encodeURIComponent(
          withdrawAccountNumber
        )}&bankCode=${encodeURIComponent(withdrawBank.code)}`,
        { skipCache: true }
      )
        .then((res) => {
          if (cancelled) return;
          if (res?.ok && res.accountName) {
            setWithdrawAccountName(res.accountName);
            setAccountResolveState('resolved');
          } else {
            setAccountResolveState('failed');
            setAccountResolveError(
              'We could not verify this account. Check the number and selected bank.'
            );
          }
        })
        .catch((err) => {
          if (cancelled) return;
          setAccountResolveState('failed');
          setAccountResolveError(
            err instanceof ApiRequestError && err.status === 400
              ? 'We could not verify this account. Check the number and selected bank.'
              : 'Account verification is unavailable right now. Please try again.'
          );
        });
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [withdrawBank, withdrawAccountNumber]);

  // Chatroom & Opening Animation Stage
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const [activeChatDrawId, setActiveChatDrawId] = useState<string | null>(null);
  const activeChatDrawIdRef = useRef<string | null>(null);
  const [chatOpeningState, setChatOpeningState] = useState<OpeningState | null>(null);
  const [openingNowMs, setOpeningNowMs] = useState<number>(() => Date.now());
  const [shuffleTick, setShuffleTick] = useState<number>(0);
  const [detailPhotoIdx, setDetailPhotoIdx] = useState<number>(0);
  const [brokenImgUrls, setBrokenImgUrls] = useState<Record<string, boolean>>({});
  const markImgBroken = (url?: string | null) => {
    if (!url) return;
    setBrokenImgUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };
  const isImgValid = (url?: string | null): url is string => Boolean(url && !brokenImgUrls[url]);
  const [activeChatAds, setActiveChatAds] = useState<Array<{ id: string; title: string; mediaUrl: string; destinationUrl: string; networkType: string }>>([]);
  const [currentAdIndex, setCurrentAdIndex] = useState(0);

  // Advertiser Ad Submission (Profile)
  const [showAdSubmitModal, setShowAdSubmitModal] = useState(false);
  const [userAdTitle, setUserAdTitle] = useState('');
  const [userAdMediaType, setUserAdMediaType] = useState<'banner' | 'image' | 'video'>('banner');
  const [userAdMediaUrl, setUserAdMediaUrl] = useState('');
  const [userAdDestinationUrl, setUserAdDestinationUrl] = useState('');
  const [userAdBudgetNgn, setUserAdBudgetNgn] = useState('5000');
  const [userAdSubmitting, setUserAdSubmitting] = useState(false);
  const [myAdSubmissions, setMyAdSubmissions] = useState<any[]>([]);

  // Settings, Compliance & Help Center Support
  const [settingsUsername, setSettingsUsername] = useState('');
  const [kycFullNameInput, setKycFullNameInput] = useState('');
  const [supportSubject, setSupportSubject] = useState('');
  const [supportBody, setSupportBody] = useState('');
  const [supportUnreadCount, setSupportUnreadCount] = useState(0);
  const [supportAttachmentUrl, setSupportAttachmentUrl] = useState<string | null>(null);
  const [supportAttachmentName, setSupportAttachmentName] = useState<string | null>(null);
  const [supportUploading, setSupportUploading] = useState(false);
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [activeTicketMessages, setActiveTicketMessages] = useState<SupportTicketMessage[]>([]);
  const [activeTicketLoading, setActiveTicketLoading] = useState(false);
  const [ticketReplyInput, setTicketReplyInput] = useState('');
  const [ticketReplyAttachmentUrl, setTicketReplyAttachmentUrl] = useState<string | null>(null);
  const [ticketReplyAttachmentName, setTicketReplyAttachmentName] = useState<string | null>(null);
  const [ticketReplySending, setTicketReplySending] = useState(false);
  const [ticketStatusUpdating, setTicketStatusUpdating] = useState(false);
  const [helpChatMessages, setHelpChatMessages] = useState<HelpCentreChatMessage[]>([]);
  const [helpChatInput, setHelpChatInput] = useState('');
  const [helpChatSending, setHelpChatSending] = useState(false);
  const [winnerPayouts, setWinnerPayouts] = useState<WinnerPayoutChoiceItem[]>([]);
  const [payoutSubmittingId, setPayoutSubmittingId] = useState<string | null>(null);
  const [payoutContactMap, setPayoutContactMap] = useState<Record<string, string>>({});
  const [payoutNotesMap, setPayoutNotesMap] = useState<Record<string, string>>({});
  const [dailyPosts, setDailyPosts] = useState<DailyPostItem[]>([]);

  // Owner quick-launch card fields (Car / Item / Cash + Multi-Photo Upload)
  const [newCardNumber, setNewCardNumber] = useState('5');
  const [newCardEmoji, setNewCardEmoji] = useState(getSymbolForNumber(5));
  const [newCardTitle, setNewCardTitle] = useState('');
  const [newCardPrice, setNewCardPrice] = useState('2500');
  const [newCardTotalSlots, setNewCardTotalSlots] = useState('100');
  const [newCardWinnersCount, setNewCardWinnersCount] = useState('1');
  const [newCardPrizeTiers, setNewCardPrizeTiers] = useState('');
  const [newCardPrizeType, setNewCardPrizeType] = useState<PrizeType>('car');
  const [newCardShowcaseStyle, setNewCardShowcaseStyle] = useState<'standard' | 'mega_showcase'>('standard');
  const [newCardPrizeTitle, setNewCardPrizeTitle] = useState('');
  const [newCardPrizeBrand, setNewCardPrizeBrand] = useState('');
  const [newCardPrizeModel, setNewCardPrizeModel] = useState('');
  const [newCardPrizeYear, setNewCardPrizeYear] = useState('2022');
  const [newCardPrizeTrim, setNewCardPrizeTrim] = useState('');
  const [newCardPrizeColor, setNewCardPrizeColor] = useState('');
  const [newCardPrizeCondition, setNewCardPrizeCondition] = useState('Foreign Used (Clean Title)');
  const [newCardPrizeMileage, setNewCardPrizeMileage] = useState('');
  const [newCardPrizeSpecs, setNewCardPrizeSpecs] = useState('');
  const [newCardPrizeValueNgn, setNewCardPrizeValueNgn] = useState('');
  const [newCardPrizeDesc, setNewCardPrizeDesc] = useState('');
  const [newCardImages, setNewCardImages] = useState<PrizeImageItem[]>([]);
  const [newCardPhotoUrlInput, setNewCardPhotoUrlInput] = useState('');
  const [newCardPhotoBusy, setNewCardPhotoBusy] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const wsRefreshTimerRef = useRef<number | null>(null);
  const userRef = useRef<User | null>(null);
  const activeScreenRef = useRef<MobileScreen>(activeScreen);
  const authSuppressorRef = useRef<AuthErrorSuppressor>(new AuthErrorSuppressor());

  const syncDeviceAccountsState = () => {
    setDeviceAccounts(getStoredAccounts());
  };

  const resetUserScopedState = () => {
    setProfiles([]);
    setActiveProfileId('');
    setWallet(null);
    setNotifications([]);
    setUnreadAnnouncementsCount(0);
    setUrgentAnnouncementPopup(null);
    setTickets([]);
    setSupportUnreadCount(0);
    setActiveTicketId(null);
    setActiveTicketMessages([]);
    setOwnerMessages([]);
    setHelpChatMessages([]);
    setHelpChatInput('');
    setWinnerPayouts([]);
    setPayoutContactMap({});
    setPayoutNotesMap({});
    setReferralProfile(null);
    setDirectMessages([]);
    setMyAdSubmissions([]);
    setShowDmModal(false);
    setDmPartnerUserId('');
    setDmPartnerUsername('');
    setDmRecipientUsername('');
    setDmInputText('');
    setSelectedSlots([]);
    setLockedQuote(null);
    setPendingCheckoutIntent(null);
    setPendingDepositIntent(null);
    setPendingWithdrawIntent(null);
    setSettingsUsername('');
    setKycFullNameInput('');
    invalidateApiCache();
  };

  const wantsAdminFromLocation = () => {
    if (typeof window === 'undefined') return false;
    const h = window.location.hash.toLowerCase();
    const p = window.location.pathname.toLowerCase();
    return (
      h.includes('admin') ||
      h.includes('owner') ||
      h.includes('dashboard') ||
      p.includes('admin') ||
      p.includes('owner') ||
      p.includes('dashboard')
    );
  };

  useEffect(() => {
    activeChatDrawIdRef.current = activeChatDrawId;
  }, [activeChatDrawId]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // Adopt the language saved on the FD53 account as soon as the profile loads.
  // This is what makes the choice follow the user across apps and devices.
  useEffect(() => {
    if (user?.language) syncLanguage(user.language);
  }, [user?.language, syncLanguage]);

  useEffect(() => {
    activeScreenRef.current = activeScreen;
    setCurrentScreenName(activeScreen);
  }, [activeScreen]);


  useEffect(() => {
    const handleHashCheck = () => {
      if (wantsAdminFromLocation() && userRef.current && userRef.current.role !== 'player') {
        onScreenChange('admin');
      }
    };
    window.addEventListener('hashchange', handleHashCheck);
    return () => window.removeEventListener('hashchange', handleHashCheck);
  }, []);

  // Staff presence heartbeat (30s interval + visibilitychange) for active staff/workers
  useEffect(() => {
    if (!user || !isStaffRole(user.role)) return;
    let cancelled = false;
    const sendPresence = (overrideStatus?: 'online' | 'away') => {
      if (cancelled) return;
      const status = overrideStatus || (typeof document !== 'undefined' && document.hidden ? 'away' : 'online');
      const taskHint =
        activeScreenRef.current === 'admin'
          ? staffWorkSubView === 'modules'
            ? `Work Tools (${staffTargetModuleTab})`
            : 'Worker Portal'
          : `Screen: ${activeScreenRef.current}`;
      apiRequest('/staff/presence', {
        method: 'POST',
        body: JSON.stringify({
          status,
          currentTaskOrPage: taskHint,
          deviceHint: typeof navigator !== 'undefined' ? navigator.platform : 'Web',
        }),
      }).catch(() => {});
    };

    sendPresence();
    const timer = window.setInterval(() => sendPresence(), 30000);
    const onVisibility = () => sendPresence(document.hidden ? 'away' : 'online');
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user?.id, user?.role, activeScreen, staffWorkSubView, staffTargetModuleTab]);

  const selectedCard = useMemo(
    () => cards.find((c) => c.id === selectedCardId) || cards[0] || null,
    [cards, selectedCardId]
  );

  useEffect(() => {
    if (activeScreen === 'chat' && selectedCard) {
      apiRequest<{ ok: boolean; ads?: any[]; adSubmissions?: any[] }>('/api/v1/ads/active')
        .then((res) => {
          if (res.ok) {
            const all = [...(res.ads || []), ...(res.adSubmissions || [])];
            setActiveChatAds(all);
            if (all.length > 0 && all[0]?.id) {
              apiRequest(`/api/v1/ads/${all[0].id}/impression`, { method: 'POST' }).catch(() => {});
            }
          }
        })
        .catch(() => {});
    }
  }, [activeScreen, selectedCard?.id]);

  const activeCurrencyCode =
    selectedCurrency || platformConfig?.activeCurrency || 'NGN';
  const activeCountryCode =
    selectedCountry || platformConfig?.activeCountry || '';
  const activeCountryOption = useMemo(() => {
    if (!activeCountryCode) return undefined;
    const matched = platformConfig?.supportedCountries.find(
      (c) => c.countryCode === activeCountryCode
    );
    if (matched) return matched;
    const rule =
      platformConfig?.countryRule?.countryCode === activeCountryCode
        ? platformConfig.countryRule
        : undefined;
    return {
      countryCode: activeCountryCode,
      countryName: activeCountryCode,
      currencyCode: activeCurrencyCode,
      currencySymbol: activeCurrencyCode === 'NGN' ? '₦' : `${activeCurrencyCode} `,
      locale: 'en-US',
      decimals: 2,
      flag: '🌍',
      regulatoryBody: rule?.regulatoryBody || 'Local Authority',
      complianceNote:
        rule?.complianceNote ||
        `Real-money gaming is unavailable in ${activeCountryCode}. Browse & watch mode remains active.`,
      fxRateFromNgn: platformConfig?.fx?.rateFromNgn ?? null,
      fxAvailable: false,
      realMoneyEnabled: rule ? rule.realMoneyEnabled : false,
      complianceStatus: (rule?.complianceStatus || 'unsupported') as CountryComplianceStatus,
      minAge: rule?.minAge || 18,
    };
  }, [platformConfig, activeCountryCode, activeCurrencyCode]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4200);
  };

  // Android back button: navigate previous screen; on Home, double-back to exit.
  const skipHistoryPushRef = useRef<boolean>(false);
  const exitPromptTimerRef = useRef<number | null>(null);
  const [exitPromptActive, setExitPromptActive] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.history.replaceState(
      { screen: activeScreen, nyvora: true },
      '',
      window.location.href
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (activeScreen === 'home') {
      skipHistoryPushRef.current = false;
      window.history.replaceState(
        { screen: 'home', nyvora: true },
        '',
        window.location.href
      );
      return;
    }
    if (skipHistoryPushRef.current) {
      skipHistoryPushRef.current = false;
      return;
    }
    window.history.pushState(
      { screen: activeScreen, nyvora: true },
      '',
      window.location.href
    );
  }, [activeScreen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = (e: PopStateEvent) => {
      const state = (e.state || null) as
        | { screen?: MobileScreen; nyvora?: boolean; __exitGuard?: boolean }
        | null;
      if (state?.nyvora) {
        if (state.__exitGuard) {
          if (exitPromptActive) {
            if (exitPromptTimerRef.current) {
              window.clearTimeout(exitPromptTimerRef.current);
              exitPromptTimerRef.current = null;
            }
            setExitPromptActive(false);
            return;
          }
          setExitPromptActive(true);
          showToast('Press back again to exit');
          window.history.pushState(
            { screen: 'home', nyvora: true, __exitGuard: true },
            '',
            window.location.href
          );
          exitPromptTimerRef.current = window.setTimeout(() => {
            setExitPromptActive(false);
            exitPromptTimerRef.current = null;
          }, 2000);
          return;
        }
        if (state.screen) {
          skipHistoryPushRef.current = true;
          onScreenChange(state.screen);
          return;
        }
      }
      if (activeScreenRef.current === 'home') {
        setExitPromptActive(true);
        showToast('Press back again to exit');
        window.history.pushState(
          { screen: 'home', nyvora: true, __exitGuard: true },
          '',
          window.location.href
        );
        exitPromptTimerRef.current = window.setTimeout(() => {
          setExitPromptActive(false);
          exitPromptTimerRef.current = null;
        }, 2000);
      } else {
        skipHistoryPushRef.current = true;
        onScreenChange('home');
      }
    };
    window.addEventListener('popstate', handler);
    return () => window.removeEventListener('popstate', handler);
  }, [activeScreen, exitPromptActive, onScreenChange, showToast]);

  useEffect(() => {
    return () => {
      if (exitPromptTimerRef.current) {
        window.clearTimeout(exitPromptTimerRef.current);
      }
    };
  }, []);

  const reportErrorOnce = (err: unknown, fallback: string) => {
    if (activeScreenRef.current === 'splash' && isBackendSleepingError(err)) {
      return;
    }
    if (err instanceof ApiRequestError) {
      if (err.suppressNotice) return;
      setErrorBanner(err.message);
      return;
    }
    setErrorBanner(err instanceof Error ? err.message : fallback);
  };

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const safeNum = (v: unknown, fallback = 0): number => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };

  const formatLocalEstimate = (
    amountNgn: number,
    currencyCode: string,
    rateFromNgn: number | null | undefined,
    symbol: string,
    decimals = 2
  ): string => {
    const rate = currencyCode === 'NGN' ? 1 : Number(rateFromNgn || 1);
    const val = amountNgn * (rate > 0 ? rate : 1);
    const d = currencyCode === 'NGN' ? 0 : Math.min(2, decimals);
    return `${symbol}${val.toLocaleString('en-US', {
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    })}`;
  };

  const loadConfig = async (
    refreshFx = false,
    skipCache = false,
    overrides?: { countryCode?: string; currencyCode?: string }
  ) => {
    try {
      const qs = new URLSearchParams();
      if (refreshFx) qs.set('refreshFx', '1');
      const targetCountry = overrides?.countryCode ?? selectedCountry;
      const targetCurrency = overrides?.currencyCode ?? selectedCurrency;
      if (targetCountry) qs.set('country', targetCountry);
      if (targetCurrency) qs.set('currency', targetCurrency);
      const queryStr = qs.toString();
      const cfg = await apiRequest<PlatformConfigResponse>(
        `/config${queryStr ? `?${queryStr}` : ''}`,
        { skipCache }
      );
      setPlatformConfig(cfg);
      if (!selectedCountry || overrides?.countryCode) {
        setSelectedCountry(cfg.activeCountry);
        setSelectedCurrency(cfg.activeCurrency);
        setStoredLocale(cfg.activeCountry, cfg.activeCurrency);
      }
      if (cfg.userCompliance?.kycFullName) {
        setKycFullNameInput(cfg.userCompliance.kycFullName);
      }
      return cfg;
    } catch (err) {
      console.warn('[Nyvora Config Warning]', err);
      return null;
    }
  };

  const loadAnnouncements = async (skipCache = false) => {
    try {
      const res = await apiRequest<{
        ok?: boolean;
        announcements?: AnnouncementItem[];
        unreadCount?: number;
      }>('/announcements', { skipCache });
      const list = Array.isArray(res?.announcements) ? res.announcements : [];
      setAnnouncements(list);
      setUnreadAnnouncementsCount(
        typeof res?.unreadCount === 'number'
          ? res.unreadCount
          : list.filter((a) => !a.isRead).length
      );
    } catch {
      // non-fatal
    }
  };

  const handleMarkAnnouncementRead = async (announcementId: string) => {
    setAnnouncements((prev) => {
      const target = prev.find((a) => a.announcementId === announcementId || a.id === announcementId);
      if (!target || target.isRead) return prev;
      setUnreadAnnouncementsCount((c) => Math.max(0, c - 1));
      return prev.map((a) =>
        a.announcementId === announcementId || a.id === announcementId
          ? { ...a, isRead: true, readAt: new Date().toISOString() }
          : a
      );
    });
    if (getStoredToken()) {
      await apiRequest(`/announcements/${encodeURIComponent(announcementId)}/read`, {
        method: 'POST',
      }).catch(() => {});
    }
  };

  const handleMarkAllAnnouncementsRead = async () => {
    setAnnouncements((prev) =>
      prev.map((a) => ({ ...a, isRead: true, readAt: a.readAt || new Date().toISOString() }))
    );
    setUnreadAnnouncementsCount(0);
    if (getStoredToken()) {
      await apiRequest('/announcements/read-all', { method: 'POST' }).catch(() => {});
    }
  };

  const loadPublicData = async (
    skipCache = false,
    options?: { suppressErrors?: boolean }
  ) => {
    try {
      const [cardsRes, winnersRes, dailyPostsRes] = await Promise.all([
        apiRequest<{ cards?: NyvoraCard[] }>('/cards', { skipCache }),
        apiRequest<{ winners?: WinnerRecord[] }>('/winners', { skipCache }),
        apiRequest<{ posts?: DailyPostItem[] }>('/daily-posts', { skipCache }).catch(() => ({
          posts: [] as DailyPostItem[],
        })),
      ]);
      const loadedCards = Array.isArray(cardsRes?.cards) ? cardsRes.cards : [];
      setBrokenImgUrls({});
      setCards(loadedCards);
      if (loadedCards.length > 0) {
        setSelectedCardId((prev) =>
          loadedCards.some((c) => c.id === prev) ? prev : loadedCards[0].id
        );
      }
      setWinners(Array.isArray(winnersRes?.winners) ? winnersRes.winners : []);
      setDailyPosts(Array.isArray(dailyPostsRes?.posts) ? dailyPostsRes.posts : []);
      void loadAnnouncements(skipCache);
    } catch (err) {
      if (
        options?.suppressErrors ||
        (activeScreenRef.current === 'splash' && isBackendSleepingError(err))
      ) {
        return;
      }
      reportErrorOnce(err, String(err));
    }
  };

  const loadProfiles = async () => {
    try {
      const res = await apiRequest<{
        profiles?: PlayerProfile[];
        activeProfile?: PlayerProfile;
      }>('/profiles');
      const list = Array.isArray(res?.profiles) ? res.profiles : [];
      setProfiles(list);
      const nextActive = res?.activeProfile?.profileId || list.find((p) => p.isActive)?.profileId || '';
      if (nextActive) {
        setActiveProfileId(nextActive);
        setStoredActiveProfileId(nextActive);
      }
    } catch {
      // non-fatal if offline/rate-limited
    }
  };

  const loadPrivateData = async (currentUser: User, skipCache = false) => {
    try {
      const [walletRes, notifRes, ticketsRes, msgRes, payoutsRes, helpChatRes] = await Promise.all([
        apiRequest<WalletSummary>('/wallet', { skipCache }).catch(() => null),
        apiRequest<{ notifications?: AppNotification[] }>('/notifications', { skipCache }),
        apiRequest<{ tickets?: SupportTicket[]; unreadSupportCount?: number }>('/support/tickets', { skipCache }),
        apiRequest<{ messages?: OwnerMessage[] }>('/messages', { skipCache }).catch(() => ({
          messages: [] as OwnerMessage[],
        })),
        apiRequest<{ payouts?: WinnerPayoutChoiceItem[] }>('/winners/payouts', { skipCache }).catch(() => ({
          payouts: [] as WinnerPayoutChoiceItem[],
        })),
        apiRequest<{ messages?: HelpCentreChatMessage[] }>('/help-centre/chat', { skipCache }).catch(() => ({
          messages: [] as HelpCentreChatMessage[],
        })),
      ]);
      setWallet(walletRes || null);
      setNotifications(Array.isArray(notifRes?.notifications) ? notifRes.notifications : []);
      const loadedTickets = Array.isArray(ticketsRes?.tickets) ? ticketsRes.tickets : [];
      setTickets(loadedTickets);
      setSupportUnreadCount(
        typeof ticketsRes?.unreadSupportCount === 'number'
          ? ticketsRes.unreadSupportCount
          : loadedTickets.reduce((acc, t) => acc + (t.unreadCount || 0), 0)
      );
      setOwnerMessages(Array.isArray(msgRes?.messages) ? msgRes.messages : []);
      setWinnerPayouts(Array.isArray(payoutsRes?.payouts) ? payoutsRes.payouts : []);
      setHelpChatMessages(Array.isArray(helpChatRes?.messages) ? helpChatRes.messages : []);
      setSettingsUsername(currentUser.username);
      void loadAnnouncements(skipCache);
      void loadProfiles();
      void loadReferralProfile();
      void loadDirectMessages();
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 429 && !err.suppressNotice) {
        setErrorBanner(err.message);
      }
      console.warn('[Nyvora Private Data Warning]', err);
    }
  };

  const refreshCurrentUserContext = async () => {
    try {
      const meRes = await apiRequest<unknown>('/auth/me', { skipCache: true });
      const parsed = parseAuthSuccessPayload(meRes, {
        requireToken: false,
        endpointLabel: 'Refresh User Context',
      });
      if (parsed.ok && parsed.user) {
        setUser(parsed.user);
        setCachedUser(parsed.user);
        await loadPrivateData(parsed.user, true);
      }
    } catch {
      // non-fatal
    }
  };

  useEffect(() => {
    if (!staffInviteId || !user) {
      setStaffInviteDetails(null);
      setStaffInviteError(null);
      return;
    }
    let cancelled = false;
    setStaffInviteLoading(true);
    setStaffInviteError(null);
    apiRequest<{ ok?: boolean; invitation?: StaffInvitationItem }>(
      `/staff/invitations/${encodeURIComponent(staffInviteId)}`,
      { skipCache: true }
    )
      .then((res) => {
        if (cancelled) return;
        if (res?.invitation) {
          setStaffInviteDetails(res.invitation);
          setStaffInviteChecks((prev) => {
            if (Object.keys(prev).length > 0) return prev;
            const next: Record<string, boolean> = {};
            const existing = res.invitation?.acceptedChecks || [];
            TEAM_CONDITION_CHECKLIST.forEach((c) => {
              next[c.key] = existing.includes(c.key);
            });
            return next;
          });
        } else {
          setStaffInviteError('Invitation details unavailable.');
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setStaffInviteError(
          err instanceof Error ? err.message : 'Unable to load this private invitation.'
        );
      })
      .finally(() => {
        if (!cancelled) setStaffInviteLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [staffInviteId, user?.id, user?.email]);

  const dismissStaffInviteParams = () => {
    setStaffInviteId('');
    setStaffInviteToken('');
    setStaffInviteDetails(null);
    setStaffInviteError(null);
    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', `${window.location.pathname}${window.location.hash}`);
    }
  };

  const handleAcceptStaffInvite = async () => {
    if (!staffInviteId || staffInviteSubmitting) return;
    const acceptedKeys = TEAM_CONDITION_CHECKLIST.filter((c) => staffInviteChecks[c.key]).map(
      (c) => c.key
    );
    if (acceptedKeys.length !== TEAM_CONDITION_CHECKLIST.length) {
      setStaffInviteError('Please read and confirm all 7 team condition checkpoints.');
      return;
    }
    setStaffInviteSubmitting(true);
    setStaffInviteError(null);
    try {
      const res = await apiRequest<{ ok?: boolean; requiresOwnerApproval?: boolean }>(
        `/staff/invitations/${encodeURIComponent(staffInviteId)}/accept`,
        {
          method: 'POST',
          body: JSON.stringify({
            token: staffInviteToken,
            acceptedChecks: acceptedKeys,
            deviceHint: typeof navigator !== 'undefined' ? navigator.platform : 'Web',
          }),
        }
      );
      await refreshCurrentUserContext();
      dismissStaffInviteParams();
      if (res?.requiresOwnerApproval) {
        showToast('Conditions accepted! Owner will complete final approval.');
      } else {
        showToast('Team conditions accepted! Opening Worker Portal.');
        setStaffWorkSubView('portal');
        onScreenChange('admin');
      }
    } catch (err) {
      setStaffInviteError(
        err instanceof Error ? err.message : 'Unable to submit invitation acceptance.'
      );
    } finally {
      setStaffInviteSubmitting(false);
    }
  };

  const loadReferralProfile = async () => {
    try {
      const res = await apiRequest<{ ok: boolean } & ReferralProfile>('/user/referral-profile');
      if (res?.ok) {
        setReferralProfile(res);
      }
    } catch {
      // non-fatal
    }
  };

  const loadDirectMessages = async () => {
    try {
      const res = await apiRequest<{ ok: boolean; messages: DirectMessageItem[] }>('/messages/direct');
      if (res?.ok && Array.isArray(res.messages)) {
        setDirectMessages(res.messages);
      }
    } catch {
      // non-fatal
    }
  };

  const handleSendDirectMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !dmPartnerUserId || !dmInputText.trim() || dmSending) return;
    setDmSending(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: DirectMessageItem }>('/messages/direct', {
        method: 'POST',
        body: JSON.stringify({
          recipientUserId: dmPartnerUserId,
          body: dmInputText.trim(),
        }),
      });
      if (res?.ok && res.message) {
        setDirectMessages((prev) => [...prev, res.message]);
        setDmInputText('');
        showToast('Message sent');
      }
    } catch (err) {
      reportErrorOnce(err, 'Failed to send message');
    } finally {
      setDmSending(false);
    }
  };

  const openDirectMessageWithUser = (userId: string, username: string) => {
    setDmPartnerUserId(userId);
    setDmPartnerUsername(username);
    setShowDmModal(true);
    void loadDirectMessages();
  };

  const handleTagUserInChat = (username: string) => {
    const clean = username.replace(/^@/, '').trim();
    if (!clean) return;
    setChatInput((prev) => {
      const tag = `@${clean} `;
      if (prev.includes(tag)) return prev;
      return prev ? `${prev.trim()} ${tag}` : tag;
    });
    showToast(`Tagged @${clean}`);
  };

  const loadCardNumbersPage = async (
    cardId: string,
    page = megaPage,
    search = megaActiveSearch,
    filter = slotFilter
  ) => {
    setMegaLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: '100',
        filter,
      });
      if (search.trim()) params.set('search', search.trim());
      const res = await apiRequest<MegaNumberPageResponse>(
        `/cards/${cardId}/numbers?${params.toString()}`
      );
      setMegaPageData(res);
      if (res.page && res.page !== megaPage) {
        setMegaPage(res.page);
        setMegaJumpInput(String(res.page));
      }
    } catch (err) {
      console.warn('[Nyvora Numbers Page Error]', err);
    } finally {
      setMegaLoading(false);
    }
  };

  const handleSelectCountryAndCurrency = async (
    countryCode: string,
    currencyCode?: string
  ) => {
    const countrySpec = platformConfig?.supportedCountries.find(
      (c) => c.countryCode === countryCode
    );
    const nextCurrency = currencyCode || countrySpec?.currencyCode || 'USD';
    const nextRealMoneyAllowed = countrySpec ? countrySpec.realMoneyEnabled : false;
    const nextSymbol = countrySpec?.currencySymbol || nextCurrency;
    const nextRate = countrySpec?.fxRateFromNgn;
    const nextDecimals = countrySpec?.decimals ?? 2;

    // 1. Apply instant optimistic local state update across currency, prices, wallet & compliance
    setSelectedCountry(countryCode);
    setSelectedCurrency(nextCurrency);
    setStoredLocale(countryCode, nextCurrency);
    invalidateApiCache();
    setLockedQuote(null);
    setPendingCheckoutIntent(null);
    setShowLocaleModal(false);
    setErrorBanner(null);

    if (countrySpec) {
      setPlatformConfig((prev) =>
        prev
          ? {
              ...prev,
              activeCountry: countryCode,
              activeCurrency: nextCurrency,
              countryRule: {
                countryCode,
                realMoneyEnabled: countrySpec.realMoneyEnabled,
                complianceStatus: countrySpec.complianceStatus,
                minAge: countrySpec.minAge,
                kycThresholdNgn: countrySpec.kycThresholdNgn ?? prev.defaultKycThresholdNgn ?? 500000,
                regulatoryBody: countrySpec.regulatoryBody,
                complianceNote: countrySpec.complianceNote,
                updatedAt: new Date().toISOString(),
              },
            }
          : prev
      );
      setCards((prev) =>
        prev.map((c) => {
          if (c.isLegacyUsd) return c;
          const entryFmt = formatLocalEstimate(
            c.entryPriceNgn,
            nextCurrency,
            nextRate,
            nextSymbol,
            nextDecimals
          );
          const prizeFmt = formatLocalEstimate(
            c.prizePoolNgn,
            nextCurrency,
            nextRate,
            nextSymbol,
            nextDecimals
          );
          return {
            ...c,
            entryPriceDisplay: {
              ...c.entryPriceDisplay,
              displayCurrency: nextCurrency,
              currencySymbol: nextSymbol,
              formatted: entryFmt,
            },
            prizePoolDisplay: {
              ...c.prizePoolDisplay,
              displayCurrency: nextCurrency,
              currencySymbol: nextSymbol,
              formatted: prizeFmt,
            },
          };
        })
      );
      setWallet((prev) =>
        prev
          ? {
              ...prev,
              currency: nextCurrency,
              currencySymbol: nextSymbol,
              formattedBalance: formatLocalEstimate(
                prev.canonicalBalanceNgn,
                nextCurrency,
                nextRate,
                nextSymbol,
                nextDecimals
              ),
            }
          : prev
      );
    }

    if (user) {
      await apiRequest('/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ countryCode, currencyCode: nextCurrency }),
      }).catch(() => {});
    }

    await Promise.all([
      loadConfig(false, true, { countryCode, currencyCode: nextCurrency }),
      loadPublicData(true),
      user ? loadPrivateData(user, true) : Promise.resolve(),
    ]);

    // 2. Refresh checkout quote for new country automatically (or release holds if disallowed)
    if (activeScreen === 'checkout' && selectedCard && selectedSlots.length > 0 && user) {
      if (nextRealMoneyAllowed) {
        await handleLockCheckoutQuote(countryCode, nextCurrency);
      } else {
        await handleReleaseReservations(selectedCard.id);
      }
    }

    showToast(`Switched to ${countrySpec?.countryName || countryCode} (${nextCurrency})`);
  };

  // Bootstrap splash -> wait for sleeping FD53 cleanly (auto-retry every ~3.8s, preserve sessions) -> auto-route
  useEffect(() => {
    let active = true;
    const MIN_SPLASH_MS = 950;
    const WAKE_POLL_INTERVAL_MS = 3800;
    const DELAYED_THRESHOLD_ATTEMPTS = 6;
    const startedAt = Date.now();

    const waitRemainingSplash = async () => {
      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_SPLASH_MS) {
        await new Promise((resolve) => setTimeout(resolve, MIN_SPLASH_MS - elapsed));
      }
    };

    const navigateSmoothlyFromSplash = async (dest: MobileScreen) => {
      if (!active) return;
      await waitRemainingSplash();
      if (!active) return;
      setSplashExiting(true);
      await new Promise((resolve) => setTimeout(resolve, 180));
      if (!active) return;
      setSplashExiting(false);
      setBootstrapping(false);
      onScreenChange(dest);
    };

    (async () => {
      setBootstrapping(true);
      setSplashExiting(false);
      setSplashBackendDelayed(false);
      setSplashStatus('Starting secure services...');
      if (activeScreenRef.current === 'splash') {
        setErrorBanner(null);
      }

      let attempt = 0;

      while (active) {
        // 1. Probe backend / FD53 readiness before touching auth or showing errors
        const readiness = await checkBackendReadiness(30000);
        if (!active) return;

        if (!readiness.ready) {
          attempt += 1;
          setSplashStatus('Starting secure services...');
          if (attempt >= DELAYED_THRESHOLD_ATTEMPTS) {
            setSplashBackendDelayed(true);
          }
          await new Promise((resolve) => setTimeout(resolve, WAKE_POLL_INTERVAL_MS));
          continue;
        }

        // FD53 is online!
        setSplashBackendDelayed(false);
        setSplashStatus('Checking your account...');

        const publicLoadPromise = Promise.all([
          loadConfig(false),
          loadPublicData(false, { suppressErrors: true }),
        ]).catch(() => {});

        let token = getStoredToken();
        let refreshToken = getStoredRefreshToken();
        if (isFirebaseBackend()) {
          await firebaseAuth.authStateReady();
          if (firebaseAuth.currentUser) {
            token = await firebaseAuth.currentUser.getIdToken().catch(() => token);
            if (token) setStoredToken(token);
            refreshToken = firebaseAuth.currentUser.refreshToken || refreshToken;
          } else {
            token = null;
            refreshToken = null;
            clearAllSessionStorage();
          }
        }

        if (token || refreshToken) {
          setSplashStatus('Restoring your session...');
          try {
            const meRes = await apiRequest<unknown>('/auth/me', {
              skipCache: true,
              maxColdStartRetries: 1,
            });
            const parsedMe = parseAuthSuccessPayload(meRes, {
              requireToken: false,
              endpointLabel: 'Session Restore',
            });
            const resolvedUser = parsedMe.ok ? parsedMe.user : null;
            if (!active) return;

            if (resolvedUser) {
              const latestToken = getStoredToken() || token || '';
              const latestRefresh = getStoredRefreshToken() ?? refreshToken;
              upsertStoredAccountSession({
                user: resolvedUser,
                token: latestToken,
                refreshToken: latestRefresh,
                activeProfileId: resolvedUser.activeProfileId ?? getStoredActiveProfileId(),
                signedIn: true,
              });
              syncDeviceAccountsState();
              setUser(resolvedUser);
              setCachedUser(resolvedUser);
              setOnboardingSeen(true);
              await Promise.all([publicLoadPromise, loadPrivateData(resolvedUser, true)]);
              if (
                active &&
                (activeScreenRef.current === 'splash' ||
                  activeScreenRef.current === 'login' ||
                  activeScreenRef.current === 'signup')
              ) {
                const dest: MobileScreen =
                  wantsAdminFromLocation() && resolvedUser.role !== 'player' ? 'admin' : 'home';
                await navigateSmoothlyFromSplash(dest);
              } else if (active) {
                setBootstrapping(false);
              }
              return;
            }
          } catch (err) {
            if (!active) return;

            // If FD53 went back to sleep or timed out mid-check, preserve saved session & keep retrying smoothly
            if (isBackendSleepingError(err)) {
              attempt += 1;
              setSplashStatus('Starting secure services...');
              if (attempt >= DELAYED_THRESHOLD_ATTEMPTS) {
                setSplashBackendDelayed(true);
              }
              await new Promise((resolve) => setTimeout(resolve, WAKE_POLL_INTERVAL_MS));
              continue;
            }

            const status = err instanceof ApiRequestError ? err.status : 0;
            const cachedUser = getCachedUser();

            // Keep valid cached session alive across rate limits (429)
            if (status === 429 && cachedUser) {
              upsertStoredAccountSession({
                user: cachedUser,
                token: getStoredToken() || token || '',
                refreshToken: getStoredRefreshToken() ?? refreshToken,
                activeProfileId: cachedUser.activeProfileId ?? getStoredActiveProfileId(),
                signedIn: true,
              });
              syncDeviceAccountsState();
              setUser(cachedUser);
              setOnboardingSeen(true);
              await publicLoadPromise;
              if (active && activeScreenRef.current === 'splash') {
                const dest: MobileScreen =
                  wantsAdminFromLocation() && cachedUser.role !== 'player' ? 'admin' : 'home';
                await navigateSmoothlyFromSplash(dest);
              } else if (active) {
                setBootstrapping(false);
              }
              return;
            }

            // Real auth rejection while FD53 is genuinely online -> sign out safely & go to Login
            if (status === 401 || status === 403) {
              const fallbackIdentity = cachedUser?.id || cachedUser?.email || null;
              markStoredAccountSignedOut(fallbackIdentity);
              clearAllSessionStorage();
              resetUserScopedState();
              syncDeviceAccountsState();
              const knownEmail = cachedUser?.email || getStoredAccounts()[0]?.email || '';
              if (knownEmail) setLoginEmail(knownEmail);
              setErrorBanner('Your session expired. Please sign in again.');
            }
          }
        }

        await publicLoadPromise;
        if (!active) return;

        const savedAccounts = getStoredAccounts();
        syncDeviceAccountsState();
        const hasExistingAccount =
          hasKnownDeviceAccount() || savedAccounts.length > 0 || getOnboardingSeen();

        if (activeScreenRef.current === 'splash') {
          if (hasExistingAccount) {
            if (savedAccounts[0]?.email) {
              setLoginEmail((prev) => prev || savedAccounts[0].email);
            }
            await navigateSmoothlyFromSplash('login');
          } else {
            await navigateSmoothlyFromSplash('signup');
          }
        } else {
          setBootstrapping(false);
        }
        return;
      }
    })();

    return () => {
      active = false;
    };
  }, [splashRetryNonce]);

  // Load paginated 100-number grid whenever viewing any paginated card (>200 slots or mega) detail/checkout
  const selectedCardPaginated = isPaginatedCard(selectedCard);
  useEffect(() => {
    if (
      selectedCard &&
      selectedCardPaginated &&
      (activeScreen === 'detail' || activeScreen === 'checkout')
    ) {
      loadCardNumbersPage(selectedCard.id, megaPage, megaActiveSearch, slotFilter);
    }
  }, [selectedCard?.id, selectedCardPaginated, activeScreen, megaPage, megaActiveSearch, slotFilter]);

  useEffect(() => {
    setDetailPhotoIdx(0);
  }, [selectedCard?.id]);

  // Countdown + AI Shuffle animations during card opening stages
  useEffect(() => {
    const phase = chatOpeningState?.phase || selectedCard?.openingState?.phase;
    if (!phase || phase === 'idle' || phase === 'revealed') return;
    const id = window.setInterval(() => {
      setOpeningNowMs(Date.now());
      setShuffleTick((t) => (t + 1) % 10000);
    }, 180);
    return () => window.clearInterval(id);
  }, [chatOpeningState?.phase, selectedCard?.openingState?.phase]);

  // Invalidate locked quote & refresh idempotency key when selected slots or payment provider changes
  useEffect(() => {
    setLockedQuote(null);
    setPendingCheckoutIntent(null);
    setCheckoutIdempotencyKey(generateIdempotencyKey('chk'));
  }, [selectedSlots.join(','), selectedPaymentProvider, selectedCard?.id]);

  // Countdown timer for active slot reservation + FX quote lock
  useEffect(() => {
    if (!lockedQuote?.expiresAt) {
      setReservationRemainingSec(0);
      return;
    }
    const updateTimer = () => {
      const msLeft = Date.parse(lockedQuote.expiresAt) - Date.now();
      const secLeft = Math.max(0, Math.floor(msLeft / 1000));
      setReservationRemainingSec(secLeft);
      if (secLeft === 0) {
        setLockedQuote(null);
        showToast('Reservation timer expired — numbers released.');
        loadPublicData();
        if (isPaginatedCard(selectedCard)) {
          loadCardNumbersPage(selectedCard!.id, megaPage, megaActiveSearch, slotFilter);
        }
      }
    };
    updateTimer();
    const timer = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(timer);
  }, [lockedQuote?.quoteId, lockedQuote?.expiresAt]);

  // Listen for Google OAuth popup postMessage completion
  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      const payload = event.data as
        | { type?: string; ok?: boolean; handoffCode?: string; error?: string }
        | undefined;
      if (!payload || payload.type !== 'nyvora-google-auth') return;
      if (!payload.ok || !payload.handoffCode) {
        setGoogleSubmitting(false);
        setErrorBanner(payload.error || 'Google sign-in was cancelled.');
        return;
      }
      try {
        const res = await apiRequest<{
          ok: boolean;
          token: string;
          refreshToken?: string;
          user: User;
          activeProfile?: PlayerProfile;
        }>('/auth/google/exchange', {
          method: 'POST',
          body: JSON.stringify({ handoffCode: payload.handoffCode }),
        });
        setErrorBanner(null);
        resetUserScopedState();
        const nextProfileId = res.activeProfile?.profileId || res.user.activeProfileId || null;
        setStoredToken(res.token);
        if (res.refreshToken) setStoredRefreshToken(res.refreshToken);
        if (nextProfileId) {
          setActiveProfileId(nextProfileId);
          setStoredActiveProfileId(nextProfileId);
        }
        upsertStoredAccountSession({
          user: res.user,
          token: res.token,
          refreshToken: res.refreshToken ?? null,
          activeProfileId: nextProfileId,
          signedIn: true,
        });
        syncDeviceAccountsState();
        setAddingAccountMode(false);
        setUser(res.user);
        setCachedUser(res.user);
        setOnboardingSeen(true);
        await Promise.all([loadConfig(false, true), loadPublicData(true), loadPrivateData(res.user, true)]);
        showToast(`Signed in with Google as ${res.user.username}`);
        onScreenChange('home');
      } catch (err) {
        reportErrorOnce(err, 'Failed to complete Google sign-in');
      } finally {
        setGoogleSubmitting(false);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Connect global WebSocket for real-time announcements & round-isolated chatroom events
  useEffect(() => {
    let active = true;
    const roomKey = selectedCardId || 'global';
    const fetchRoundChat = async () => {
      if (!selectedCardId) return;
      try {
        const res = await apiRequest<{
          messages?: ChatMessage[];
          activeDrawId?: string | null;
          viewingDrawId?: string | null;
          openingState?: OpeningState | null;
        }>(`/cards/${selectedCardId}/chat`, { skipCache: true });
        if (!active) return;
        const drawId = res?.viewingDrawId || res?.activeDrawId || null;
        activeChatDrawIdRef.current = drawId;
        setActiveChatDrawId(drawId);
        setChatOpeningState(res?.openingState || null);
        setMessages(Array.isArray(res?.messages) ? res.messages : []);
      } catch {
        // ignore if card not ready
      }
    };
    if (selectedCardId) {
      void fetchRoundChat();
    }

    const scheduleDebouncedRefresh = () => {
      if (wsRefreshTimerRef.current) {
        window.clearTimeout(wsRefreshTimerRef.current);
      }
      wsRefreshTimerRef.current = window.setTimeout(() => {
        void loadPublicData(true);
        if (getStoredToken() && userRef.current) {
          void loadPrivateData(userRef.current, true);
        }
      }, 1200);
    };

    const unsubscribeRealtime = subscribeNyvoraRealtime({
      roomKey,
      selectedCardId,
      onEvent: (parsed) => {
        if (parsed.type === 'announcement:updated') {
          invalidateApiCache('/announcements');
          void loadAnnouncements(true);
          const ann = parsed.payload?.announcement as AnnouncementItem | undefined;
          if (ann && ann.status === 'published') {
            const aud = String(ann.audience || 'all').toLowerCase();
            const canSee = aud !== 'staff' || (userRef.current && userRef.current.role !== 'player');
            if (canSee && parsed.payload?.action !== 'archived') {
              showToast(`📢 ${ann.title}`);
            }
          }
        } else if (parsed.type === 'announcement:urgent') {
          invalidateApiCache('/announcements');
          void loadAnnouncements(true);
          const ann = parsed.payload?.announcement as AnnouncementItem | undefined;
          if (ann && ann.status === 'published') {
            const aud = String(ann.audience || 'all').toLowerCase();
            const canSee = aud !== 'staff' || (userRef.current && userRef.current.role !== 'player');
            if (canSee) {
              setUrgentAnnouncementPopup(ann);
              showToast(`🚨 ${ann.title}`);
            }
          }
        } else if (parsed.type === 'chat:message') {
          const incoming = parsed.payload as unknown as ChatMessage & { drawId?: string };
          if (incoming.cardId === selectedCardId) {
            const currentDraw = activeChatDrawIdRef.current;
            if (!incoming.drawId || !currentDraw || incoming.drawId === currentDraw) {
              setMessages((prev) =>
                prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
              );
            }
          }
        } else if (parsed.type === 'config:updated') {
          invalidateApiCache();
          void loadConfig(false, true).then(() => loadPublicData(true));
        } else if (parsed.type === 'card:full_scheduled') {
          if (parsed.payload.cardId === selectedCardId) {
            const os = (parsed.payload.openingState as OpeningState | undefined) || {
              phase: 'full_scheduled',
              roundNumber: Number(parsed.payload.roundNumber || 1),
              drawId: String(parsed.payload.drawId || ''),
              isFull: true,
              openAt: String(parsed.payload.openAt || ''),
              openAtFormatted: String(parsed.payload.openAtFormatted || ''),
            };
            setChatOpeningState(os);
            showToast(`🔔 Card is full! We will open it at ${os.openAtFormatted || 'shortly'}.`);
          }
          scheduleDebouncedRefresh();
        } else if (parsed.type === 'draw:opening_started') {
          if (parsed.payload.cardId === selectedCardId) {
            setChatOpeningState((prev) => ({
              ...(prev || { phase: 'ai_opening', roundNumber: Number(parsed.payload.roundNumber || 1) }),
              ...((parsed.payload.openingState as Partial<OpeningState>) || {}),
              phase: 'ai_opening',
            }));
          }
        } else if (parsed.type === 'draw:winner_step') {
          if (parsed.payload.cardId === selectedCardId) {
            const award = parsed.payload.award as NonNullable<OpeningState['revealedAwards']>[number] | undefined;
            setChatOpeningState((prev) => {
              const base = prev || {
                phase: 'revealing' as const,
                roundNumber: Number(parsed.payload.roundNumber || 1),
                revealedAwards: [],
                revealedRanks: [],
              };
              const osPayload = parsed.payload.openingState as Partial<OpeningState> | undefined;
              if (osPayload?.revealedAwards) {
                return { ...base, ...osPayload, phase: 'revealing' };
              }
              const existingAwards = base.revealedAwards || [];
              const nextAwards =
                award && !existingAwards.some((a) => a.rank === award.rank)
                  ? [...existingAwards, award]
                  : existingAwards;
              const nextRanks = award
                ? Array.from(new Set([...(base.revealedRanks || []), award.rank]))
                : base.revealedRanks || [];
              return {
                ...base,
                phase: 'revealing',
                revealedAwards: nextAwards,
                revealedRanks: nextRanks,
              };
            });
          }
        } else if (parsed.type === 'round:renewed') {
          if (parsed.payload.cardId === selectedCardId) {
            const newDrawId = parsed.payload.newDrawId ? String(parsed.payload.newDrawId) : null;
            activeChatDrawIdRef.current = newDrawId;
            setActiveChatDrawId(newDrawId);
            setMessages([]);
            setChatOpeningState(null);
            showToast(`🔄 Round #${parsed.payload.newRoundNumber || ''} is now open with a fresh chatroom!`);
            void fetchRoundChat();
          }
          invalidateApiCache();
          scheduleDebouncedRefresh();
        } else if (
          parsed.type === 'card:updated' ||
          parsed.type === 'round:opened' ||
          parsed.type === 'draw:revealed'
        ) {
          if (parsed.payload.cardId === selectedCardId && parsed.payload.openingState) {
            setChatOpeningState(parsed.payload.openingState as OpeningState);
          }
          scheduleDebouncedRefresh();
          if (parsed.type === 'draw:revealed') {
            if (parsed.payload.cardType === 'mega_jackpot') {
              showToast('🏆 NYVORA MEGA JACKPOT Draw Settled! Check winners inside chatroom.');
            } else {
              const winNum = parsed.payload.winningNumber ?? parsed.payload.winningSlot;
              const winSym = parsed.payload.winningSymbol || getSymbolForNumber(Number(winNum || 1));
              showToast(
                `🎉 Winners Revealed! #${winNum} ${winSym} — ${parsed.payload.winnerUsername}`
              );
            }
          }
        }
      },
    });

    return () => {
      active = false;
      if (wsRefreshTimerRef.current) {
        window.clearTimeout(wsRefreshTimerRef.current);
      }
      unsubscribeRealtime();
    };
  }, [selectedCardId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, activeScreen]);

  const openCardChatroom = (cardId: string) => {
    setSelectedCardId(cardId);
    setSelectedSlots([]);
    setLockedQuote(null);
    onScreenChange('chat');
  };

  const openCardDetail = (cardId: string) => {
    setSelectedCardId(cardId);
    setSelectedSlots([]);
    setMegaPage(1);
    setMegaJumpInput('1');
    setMegaSearchInput('');
    setMegaActiveSearch('');
    setLockedQuote(null);
    onScreenChange('detail');
  };

  const normalizeFd53User = (raw: unknown): User | null => {
    const parsed = parseAuthSuccessPayload(
      raw && typeof raw === 'object' ? { ok: true, data: { user: raw } } : raw,
      { requireToken: false, endpointLabel: 'Profile' }
    );
    return parsed.ok ? parsed.user : null;
  };

  const emitAuthErrorOnce = (message: string, attemptFingerprint: string) => {
    if (authSuppressorRef.current.shouldEmit(message, attemptFingerprint)) {
      setErrorBanner(message);
    }
  };

  const handleGoogleSignIn = async () => {
    if (googleSubmitting) return;
    setErrorBanner(null);
    setGoogleSubmitting(true);
    try {
      if (isFirebaseBackend()) {
        const res = await firebaseGoogleSignIn();
        setErrorBanner(null);
        resetUserScopedState();
        const nextProfileId = res.activeProfile?.profileId || res.user.activeProfileId || null;
        setStoredToken(res.token);
        if (res.refreshToken) setStoredRefreshToken(res.refreshToken);
        if (nextProfileId) {
          setActiveProfileId(nextProfileId);
          setStoredActiveProfileId(nextProfileId);
        }
        upsertStoredAccountSession({
          user: res.user,
          token: res.token,
          refreshToken: res.refreshToken ?? null,
          activeProfileId: nextProfileId,
          signedIn: true,
        });
        syncDeviceAccountsState();
        setAddingAccountMode(false);
        setUser(res.user);
        setCachedUser(res.user);
        setOnboardingSeen(true);
        await Promise.all([loadConfig(false, true), loadPublicData(true), loadPrivateData(res.user, true)]);
        showToast(`Signed in with Google as ${res.user.username}`);
        const destAfterGoogle: MobileScreen = staffInviteId
          ? 'home'
          : isStaffRole(res.user.role) && (res.user.mustChangePassword || res.user.conditionsAccepted === false)
            ? 'admin'
            : wantsAdminFromLocation() && res.user.role !== 'player'
              ? 'admin'
              : 'home';
        if (destAfterGoogle === 'admin' && isStaffRole(res.user.role)) {
          setStaffWorkSubView('portal');
        }
        onScreenChange(destAfterGoogle);
        setGoogleSubmitting(false);
        return;
      }

      const res = await apiRequest<{ ok: boolean; url: string }>('/auth/google/url');
      const popup = window.open(
        res.url,
        'nyvora_google_oauth',
        'width=520,height=660,menubar=no,toolbar=no'
      );
      if (!popup) {
        setGoogleSubmitting(false);
        setErrorBanner('Popup blocked by browser. Please allow popups for Google sign-in.');
      }
    } catch (err) {
      setGoogleSubmitting(false);
      reportErrorOnce(err, 'Google Sign-In is unavailable right now');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authSubmitting) return;
    const normalizedEmail = loginEmail.trim().toLowerCase();
    const attemptKey = `login:${normalizedEmail}:${loginPassword.length}`;
    setAuthSubmitting(true);
    try {
      const payload = { email: loginEmail.trim(), password: loginPassword };
      const res = await apiRequest<
        Record<string, unknown> & {
          refreshToken?: string;
          activeProfile?: PlayerProfile;
        }
      >('/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
        timeoutMs: 60000,
      });
      const parsed = parseAuthSuccessPayload(res, {
        requireToken: true,
        endpointLabel: 'Login',
      });
      if (!parsed.ok) {
        emitAuthErrorOnce(parsed.message, attemptKey);
        return;
      }
      authSuppressorRef.current.clear();
      setErrorBanner(null);
      setSignupDuplicateEmail(false);
      resetUserScopedState();
      const nextRefreshToken = typeof res.refreshToken === 'string' ? res.refreshToken : null;
      const nextProfileId = res.activeProfile?.profileId || parsed.user.activeProfileId || null;
      setStoredToken(parsed.token);
      setStoredRefreshToken(nextRefreshToken);
      if (nextProfileId) {
        setActiveProfileId(nextProfileId);
        setStoredActiveProfileId(nextProfileId);
      } else {
        setStoredActiveProfileId(null);
      }
      upsertStoredAccountSession({
        user: parsed.user,
        token: parsed.token,
        refreshToken: nextRefreshToken,
        activeProfileId: nextProfileId,
        signedIn: true,
      });
      syncDeviceAccountsState();
      setAddingAccountMode(false);
      setLoginPassword('');
      setUser(parsed.user);
      setCachedUser(parsed.user);
      setOnboardingSeen(true);
      await Promise.all([loadConfig(false, true), loadPublicData(true), loadPrivateData(parsed.user, true)]);
      let nextScreen: MobileScreen = 'home';
      if (staffInviteId) {
        nextScreen = 'home';
      } else if (
        isStaffRole(parsed.user.role) &&
        (parsed.user.mustChangePassword || parsed.user.conditionsAccepted === false)
      ) {
        setStaffWorkSubView('portal');
        nextScreen = 'admin';
      } else if (wantsAdminFromLocation() && parsed.user.role !== 'player') {
        if (isStaffRole(parsed.user.role)) setStaffWorkSubView('portal');
        nextScreen = 'admin';
      }
      onScreenChange(nextScreen);
    } catch (err) {
      const isTimeout =
        err instanceof ApiRequestError &&
        (err.status === 504 ||
          err.code === 'request_timeout' ||
          err.code === 'fd53_timeout');
      const msg = isTimeout
        ? 'Login timed out. Please try again.'
        : isBackendSleepingError(err)
          ? 'Nyvora services are starting. Please wait a moment and try again.'
          : err instanceof Error
            ? err.message
            : String(err);
      emitAuthErrorOnce(msg, attemptKey);
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handlePasswordReset = async () => {
    if (passwordResetSending) return;
    const email = loginEmail.trim();
    if (!email || !email.includes('@')) {
      setPasswordResetNotice(null);
      setErrorBanner('Enter your account email address first, then tap Forgot password.');
      return;
    }
    setErrorBanner(null);
    setPasswordResetNotice(null);
    setPasswordResetSending(true);
    try {
      const res = await apiRequest<{ ok?: boolean; message?: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      const msg =
        res?.message || 'If that email address has a Nyvora account, a reset link is on its way. Check your inbox and spam folder.';
      setPasswordResetNotice(msg);
      showToast('Password reset email sent');
    } catch (err) {
      const msg = isBackendSleepingError(err)
        ? 'Nyvora services are starting. Please try resetting again in a moment.'
        : err instanceof Error
          ? err.message
          : 'Unable to send password reset email.';
      setErrorBanner(msg);
    } finally {
      setPasswordResetSending(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authSubmitting) return;
    setSignupDuplicateEmail(false);
    const attemptKey = `signup:${signupEmail.trim().toLowerCase()}:${signupUsername.trim()}`;
    if (signupPassword.length < 8) {
      emitAuthErrorOnce('Password must be at least 8 characters.', attemptKey);
      return;
    }
    if (!signupAgeConfirmed) {
      emitAuthErrorOnce(
        'Confirm that you meet the minimum age requirement for your country.',
        attemptKey
      );
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await apiRequest<
        Record<string, unknown> & {
          refreshToken?: string;
          activeProfile?: PlayerProfile;
        }
      >('/auth/signup', {
        method: 'POST',
        body: JSON.stringify({
          username: signupUsername.trim(),
          name: signupUsername.trim(),
          email: signupEmail.trim(),
          phone: signupPhone.trim() || undefined,
          password: signupPassword,
          countryCode: activeCountryCode,
          ageVerified: signupAgeConfirmed,
          inviteCode: signupInviteCode.trim() || undefined,
          // Saved on the FD53 identity, so every FD53 app opens in this language.
          language: signupLanguage,
        }),
      });
      const parsed = parseAuthSuccessPayload(res, {
        requireToken: true,
        endpointLabel: 'Signup',
      });
      if (!parsed.ok) {
        emitAuthErrorOnce(parsed.message, attemptKey);
        return;
      }
      authSuppressorRef.current.clear();
      setErrorBanner(null);
      resetUserScopedState();
      const nextRefreshToken = typeof res.refreshToken === 'string' ? res.refreshToken : null;
      const nextProfileId = res.activeProfile?.profileId || parsed.user.activeProfileId || null;
      setStoredToken(parsed.token);
      setStoredRefreshToken(nextRefreshToken);
      if (nextProfileId) {
        setActiveProfileId(nextProfileId);
        setStoredActiveProfileId(nextProfileId);
      } else {
        setStoredActiveProfileId(null);
      }
      upsertStoredAccountSession({
        user: parsed.user,
        token: parsed.token,
        refreshToken: nextRefreshToken,
        activeProfileId: nextProfileId,
        signedIn: true,
      });
      syncDeviceAccountsState();
      setAddingAccountMode(false);
      setSignupUsername('');
      setSignupEmail('');
      setSignupPhone('');
      setSignupPassword('');
      setUser(parsed.user);
      setCachedUser(parsed.user);
      setOnboardingSeen(true);
      setLanguage(signupLanguage);
      await Promise.all([loadConfig(false, true), loadPublicData(true), loadPrivateData(parsed.user, true)]);
      showToast(`Account ready: ${parsed.user.username}`);
      onScreenChange('home');
    } catch (err) {
      if (err instanceof ApiRequestError && (err.status === 409 || err.code === 'email_already_exists')) {
        setSignupDuplicateEmail(true);
      }
      const msg = isBackendSleepingError(err)
        ? 'Nyvora services are starting. Please wait a moment and try again.'
        : err instanceof Error
          ? err.message
          : String(err);
      emitAuthErrorOnce(msg, attemptKey);
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    const refreshToken = getStoredRefreshToken();
    const loggingOutIdentity = user?.id || user?.email || null;
    const loggingOutEmail = user?.email || '';
    if (user && isStaffRole(user.role)) {
      await apiRequest('/staff/presence', {
        method: 'POST',
        body: JSON.stringify({ status: 'offline', currentTaskOrPage: 'Signed out' }),
      }).catch(() => {});
    }
    await apiRequest('/auth/logout', {
      method: 'POST',
      body: JSON.stringify(refreshToken ? { refreshToken } : {}),
    }).catch(() => {});
    markStoredAccountSignedOut(loggingOutIdentity);
    clearAllSessionStorage();
    resetUserScopedState();
    setUser(null);
    setAddingAccountMode(false);
    syncDeviceAccountsState();
    if (loggingOutEmail) {
      setLoginEmail(loggingOutEmail);
    }
    setLoginPassword('');
    onScreenChange('login');
  };

  const handleStartAddAccount = (targetScreen: 'login' | 'signup') => {
    const currentToken = getStoredToken();
    if (user && currentToken) {
      upsertStoredAccountSession({
        user,
        token: currentToken,
        refreshToken: getStoredRefreshToken(),
        activeProfileId: activeProfileId || getStoredActiveProfileId(),
        signedIn: true,
      });
      syncDeviceAccountsState();
    }
    authSuppressorRef.current.clear();
    setErrorBanner(null);
    setSignupDuplicateEmail(false);
    setAddingAccountMode(true);
    setLoginEmail('');
    setLoginPassword('');
    setSignupUsername('');
    setSignupEmail('');
    setSignupPhone('');
    setSignupPassword('');
    onScreenChange(targetScreen);
  };

  const handleCancelAddAccount = () => {
    authSuppressorRef.current.clear();
    setErrorBanner(null);
    setAddingAccountMode(false);
    onScreenChange(user ? 'profile' : 'login');
  };

  const handleSwitchAccount = async (target: StoredAccountSession) => {
    if (switchingAccountId || authSubmitting) return;
    if (user && target.userId === user.id) {
      showToast(`Already signed in as ${target.username}`);
      return;
    }

    if (
      !target.signedIn ||
      (!target.token && !target.refreshToken) ||
      (isFirebaseBackend() && firebaseAuth.currentUser?.uid !== target.userId)
    ) {
      authSuppressorRef.current.clear();
      setErrorBanner(null);
      setPasswordResetNotice(null);
      if (isFirebaseBackend() && target.userSnapshot?.authProvider === 'google.com') {
        showToast(`Select ${target.email} in Google Sign-In to switch account.`);
        void handleGoogleSignIn();
        return;
      }
      setAddingAccountMode(Boolean(user));
      setLoginEmail(target.email);
      setLoginPassword('');
      onScreenChange('login');
      showToast(`Enter password to switch to ${target.email}`);
      return;
    }

    const prevToken = getStoredToken();
    const prevRefresh = getStoredRefreshToken();
    const prevProfileId = getStoredActiveProfileId();
    const prevUser = user;

    if (prevUser && prevToken) {
      upsertStoredAccountSession({
        user: prevUser,
        token: prevToken,
        refreshToken: prevRefresh,
        activeProfileId: prevProfileId,
        signedIn: true,
      });
    }

    setSwitchingAccountId(target.userId);
    setErrorBanner(null);
    try {
      activateStoredAccountTokens({
        token: target.token,
        refreshToken: target.refreshToken,
        activeProfileId: target.activeProfileId,
        user: target.userSnapshot,
      });
      resetUserScopedState();

      const meRes = await apiRequest<unknown>('/auth/me', { skipCache: true });
      const parsedMe = parseAuthSuccessPayload(meRes, {
        requireToken: false,
        endpointLabel: 'Switch Account',
      });
      const resolvedUser = parsedMe.ok ? parsedMe.user : null;
      if (!resolvedUser) {
        throw new ApiRequestError({
          message: `Session for ${target.username} is no longer valid.`,
          status: 401,
          code: 'session_invalid',
        });
      }

      const activeTok = getStoredToken() || target.token;
      const activeRef = getStoredRefreshToken() ?? target.refreshToken ?? null;
      const nextProfId = resolvedUser.activeProfileId ?? target.activeProfileId ?? null;
      upsertStoredAccountSession({
        user: resolvedUser,
        token: activeTok,
        refreshToken: activeRef,
        activeProfileId: nextProfId,
        signedIn: true,
      });
      syncDeviceAccountsState();
      setAddingAccountMode(false);
      setUser(resolvedUser);
      setCachedUser(resolvedUser);
      setActiveProfileId(nextProfId || '');
      if (nextProfId) {
        setStoredActiveProfileId(nextProfId);
      }

      await Promise.all([loadConfig(false, true), loadPublicData(true), loadPrivateData(resolvedUser, true)]);
      showToast(`Switched to ${resolvedUser.username}`);
      onScreenChange('home');
    } catch (err) {
      const sleeping = isBackendSleepingError(err);
      const status = err instanceof ApiRequestError ? err.status : 0;
      if (!sleeping && (status === 401 || status === 403)) {
        markStoredAccountSignedOut(target.userId);
        syncDeviceAccountsState();
      }
      if (prevUser && (prevToken || prevRefresh)) {
        activateStoredAccountTokens({
          token: prevToken || '',
          refreshToken: prevRefresh,
          activeProfileId: prevProfileId,
          user: prevUser,
        });
        setUser(prevUser);
        setActiveProfileId(prevProfileId || '');
        void loadPrivateData(prevUser, true);
      }
      if (sleeping) {
        showToast('Nyvora services are starting. Please try switching again in a moment.');
        return;
      }
      setLoginEmail(target.email);
      setLoginPassword('');
      setAddingAccountMode(Boolean(prevUser));
      setErrorBanner(
        status === 401 || status === 403
          ? `Session for ${target.username} expired. Sign in to switch accounts.`
          : err instanceof Error
            ? err.message
            : `Unable to switch to ${target.username}.`
      );
      onScreenChange('login');
    } finally {
      setSwitchingAccountId(null);
    }
  };

  const handleRemoveStoredAccount = (targetUserId: string) => {
    if (user && targetUserId === user.id) return;
    removeStoredAccount(targetUserId);
    syncDeviceAccountsState();
    showToast('Removed account from this device');
  };

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || profileSubmitting) return;
    if (newProfileName.trim().length < 2) {
      setErrorBanner('Profile name must be at least 2 characters.');
      return;
    }
    setProfileSubmitting(true);
    try {
      const res = await apiRequest<{ profile: PlayerProfile; profiles: PlayerProfile[] }>(
        '/profiles',
        {
          method: 'POST',
          body: JSON.stringify({
            displayName: newProfileName.trim(),
            avatarEmoji: newProfileEmoji || '🎮',
            countryCode: activeCountryCode,
            currencyCode: activeCurrencyCode,
          }),
        }
      );
      setProfiles(res.profiles || []);
      setNewProfileName('');
      showToast(`Created player profile: ${res.profile.displayName}`);
    } catch (err) {
      reportErrorOnce(err, 'Failed to create sub-account profile');
    } finally {
      setProfileSubmitting(false);
    }
  };

  const handleSwitchProfile = async (profileId: string) => {
    if (!user || profileSubmitting) return;
    setProfileSubmitting(true);
    try {
      const res = await apiRequest<{
        activeProfile: PlayerProfile;
        profiles: PlayerProfile[];
        wallet: WalletSummary;
      }>(`/profiles/${profileId}/switch`, { method: 'POST' });
      setProfiles(res.profiles || []);
      setActiveProfileId(res.activeProfile.profileId);
      setStoredActiveProfileId(res.activeProfile.profileId);
      if (res.wallet) setWallet(res.wallet);
      setUser((prev) =>
        prev
          ? {
              ...prev,
              avatarEmoji: res.activeProfile.avatarEmoji,
              activeProfileId: res.activeProfile.profileId,
            }
          : prev
      );
      await loadPrivateData(user, true);
      showToast(`Active profile: ${res.activeProfile.avatarEmoji} ${res.activeProfile.displayName}`);
    } catch (err) {
      reportErrorOnce(err, 'Failed to switch profile');
    } finally {
      setProfileSubmitting(false);
    }
  };

  const handleWatchCard = async (cardId: string) => {
    if (!user) {
      onScreenChange('login');
      return;
    }
    setWatchingSubmitting(true);
    try {
      await apiRequest(`/cards/${cardId}/watch`, { method: 'POST' });
      await loadPublicData();
      showToast('Watching card — draw notifications enabled.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to watch card');
    } finally {
      setWatchingSubmitting(false);
    }
  };

  const handleReleaseReservations = async (cardId = selectedCard?.id) => {
    if (!cardId || !user) return;
    setReleasingHold(true);
    try {
      await apiRequest(`/cards/${cardId}/reservations/release`, {
        method: 'POST',
        body: JSON.stringify({
          quoteId: lockedQuote?.quoteId,
          slotNumbers: selectedSlots.length > 0 ? selectedSlots : undefined,
          reason: 'user_cancelled',
        }),
      });
      setLockedQuote(null);
      setPendingCheckoutIntent(null);
      setSelectedSlots([]);
      setCheckoutIdempotencyKey(generateIdempotencyKey('chk'));
      await loadPublicData();
      if (isPaginatedCard(selectedCard)) {
        await loadCardNumbersPage(cardId, megaPage, megaSearchInput, slotFilter);
      }
      showToast('Reserved numbers released immediately.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to release reservations');
    } finally {
      setReleasingHold(false);
    }
  };

  const handleLockCheckoutQuote = async (
    countryOverride?: string,
    currencyOverride?: string
  ): Promise<CheckoutQuote | null> => {
    if (!selectedCard || selectedSlots.length === 0) return null;
    if (!user) {
      onScreenChange('login');
      return null;
    }
    setErrorBanner(null);
    setQuoteLocking(true);
    try {
      const res = await apiRequest<{ quote: CheckoutQuote }>(
        `/cards/${selectedCard.id}/reserve`,
        {
          method: 'POST',
          body: JSON.stringify({
            slotNumbers: selectedSlots,
            paymentProvider: selectedPaymentProvider,
            countryCode: countryOverride || activeCountryCode,
            currencyCode: currencyOverride || activeCurrencyCode,
          }),
        }
      );
      setLockedQuote(res.quote);
      await loadPublicData();
      if (isPaginatedCard(selectedCard)) {
        await loadCardNumbersPage(selectedCard.id, megaPage, megaActiveSearch, slotFilter);
      }
      showToast(
        `Numbers reserved & FX locked (${res.quote.formattedLockedTotal})`
      );
      return res.quote;
    } catch (err) {
      reportErrorOnce(err, 'Unable to reserve selected numbers');
      await loadPublicData();
      return null;
    } finally {
      setQuoteLocking(false);
    }
  };

  const handlePurchaseSlots = async () => {
    if (!selectedCard || selectedSlots.length === 0) return;
    if (!user) {
      onScreenChange('login');
      return;
    }
    setErrorBanner(null);
    setCheckoutSubmitting(true);
    try {
      let quoteToUse = lockedQuote;
      if (!quoteToUse) {
        quoteToUse = await handleLockCheckoutQuote();
        if (!quoteToUse) {
          setCheckoutSubmitting(false);
          return;
        }
      }

      const res = await apiRequest<{
        ok?: boolean;
        requiresConfirmation?: boolean;
        status?: string;
        paymentIntent?: PaymentIntentRecord;
        card?: NyvoraCard;
        roundTriggered?: boolean;
        openingScheduled?: boolean;
        openAtFormatted?: string | null;
        winnerUsername?: string | null;
        winningSlot?: number | null;
        winningNumber?: number | null;
        winningSymbol?: string | null;
      }>(`/cards/${selectedCard.id}/purchase`, {
        method: 'POST',
        headers: { 'Idempotency-Key': checkoutIdempotencyKey },
        body: JSON.stringify({
          slotNumbers: selectedSlots,
          quoteId: quoteToUse.quoteId,
          paymentProvider: selectedPaymentProvider,
          countryCode: activeCountryCode,
          currencyCode: activeCurrencyCode,
          idempotencyKey: checkoutIdempotencyKey,
        }),
      });

      if (res.requiresConfirmation && res.paymentIntent) {
        setPendingCheckoutIntent(res.paymentIntent);
        showToast(
          `Numbers held! Complete ${res.paymentIntent.providerName || res.paymentIntent.provider} authorization.`
        );
        return;
      }

      setSelectedSlots([]);
      setLockedQuote(null);
      setPendingCheckoutIntent(null);
      setCheckoutIdempotencyKey(generateIdempotencyKey('chk'));
      await Promise.all([loadPublicData(), loadPrivateData(user)]);
      if (isPaginatedCard(selectedCard)) {
        await loadCardNumbersPage(selectedCard.id, megaPage, megaSearchInput, slotFilter);
      }
      if (res.openingScheduled) {
        showToast(`🔔 Card is full! Opening scheduled at ${res.openAtFormatted || 'shortly'} inside chatroom.`);
      } else if (res.roundTriggered) {
        if (selectedCard.cardType === 'mega_jackpot') {
          showToast('🏆 Mega Jackpot Complete! Watch the AI opening inside chatroom.');
        } else {
          const winNum = res.winningNumber ?? res.winningSlot ?? 1;
          const winSym = res.winningSymbol || getSymbolForNumber(winNum);
          showToast(
            `🏆 Card Full! Winning #${winNum} ${winSym} — Winner: ${res.winnerUsername}`
          );
        }
      } else {
        showToast('Numbers claimed! Entering card chatroom.');
      }
      onScreenChange('chat');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setCheckoutSubmitting(false);
    }
  };

  const handlePaymentIntentOutcome = async (
    intentId: string,
    outcome: 'confirm' | 'cancel' | 'fail',
    purpose: 'checkout' | 'deposit' | 'withdraw'
  ) => {
    if (!user) return;
    setErrorBanner(null);
    setIntentConfirming(true);
    try {
      const res = await apiRequest<{
        ok?: boolean;
        pending?: boolean;
        status?: string;
        message?: string;
        released?: boolean;
        refunded?: boolean;
        roundTriggered?: boolean;
        openingScheduled?: boolean;
        openAtFormatted?: string | null;
        winnerUsername?: string | null;
        winningSlot?: number | null;
        winningNumber?: number | null;
        winningSymbol?: string | null;
      }>(`/payments/intents/${intentId}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ outcome }),
      });

      if (outcome !== 'confirm') {
        if (purpose === 'checkout') {
          setPendingCheckoutIntent(null);
          setLockedQuote(null);
          setSelectedSlots([]);
          setCheckoutIdempotencyKey(generateIdempotencyKey('chk'));
          await loadPublicData();
          if (isPaginatedCard(selectedCard)) {
            await loadCardNumbersPage(selectedCard!.id, megaPage, megaSearchInput, slotFilter);
          }
          showToast('Payment cancelled — reserved numbers released.');
        } else if (purpose === 'withdraw') {
          setPendingWithdrawIntent(null);
          setWithdrawIdempotencyKey(generateIdempotencyKey('wd'));
          await loadPrivateData(user, true);
          showToast('Withdrawal cancelled — balance refunded.');
        } else {
          setPendingDepositIntent(null);
          setDepositIdempotencyKey(generateIdempotencyKey('dep'));
          showToast('Deposit cancelled.');
        }
        return;
      }

      if (res.pending || res.status === 'pending') {
        showToast(
          res.message ||
            'Awaiting live payment settlement from provider. Complete checkout first, then verify again.'
        );
        return;
      }

      if (purpose === 'checkout') {
        setPendingCheckoutIntent(null);
        setLockedQuote(null);
        setSelectedSlots([]);
        setCheckoutIdempotencyKey(generateIdempotencyKey('chk'));
        await Promise.all([loadPublicData(), loadPrivateData(user)]);
        if (isPaginatedCard(selectedCard)) {
          await loadCardNumbersPage(selectedCard!.id, megaPage, megaSearchInput, slotFilter);
        }
        if (res.openingScheduled) {
          showToast(`🔔 Card is full! Opening scheduled at ${res.openAtFormatted || 'shortly'} inside chatroom.`);
        } else if (res.roundTriggered) {
          const winNum = res.winningNumber ?? res.winningSlot ?? 1;
          const winSym = res.winningSymbol || getSymbolForNumber(winNum);
          showToast(`🏆 Card Full! Winning #${winNum} ${winSym} — ${res.winnerUsername}`);
        } else {
          showToast('Payment confirmed! Numbers permanently assigned.');
        }
        onScreenChange('chat');
      } else if (purpose === 'withdraw') {
        setPendingWithdrawIntent(null);
        setWithdrawAmount('');
        setWithdrawBank(null);
        setWithdrawAccountNumber('');
        setWithdrawAccountName('');
        setAccountResolveState('idle');
        setWithdrawIdempotencyKey(generateIdempotencyKey('wd'));
        await loadPrivateData(user, true);
        showToast('Withdrawal settled via FD53!');
        onScreenChange('wallet');
      } else {
        setPendingDepositIntent(null);
        setDepositIdempotencyKey(generateIdempotencyKey('dep'));
        await loadPrivateData(user);
        showToast('Deposit confirmed and credited to canonical NGN wallet!');
        onScreenChange('wallet');
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to process payment confirmation');
      await Promise.all([loadPublicData(), loadPrivateData(user, true)]);
    } finally {
      setIntentConfirming(false);
    }
  };

  const handleConfirmAge = async () => {
    if (!user) {
      onScreenChange('login');
      return;
    }
    try {
      await apiRequest('/preferences', {
        method: 'PATCH',
        body: JSON.stringify({
          ageVerified: true,
          complianceAccepted: true,
          countryCode: activeCountryCode,
          currencyCode: activeCurrencyCode,
        }),
      });
      await loadConfig(false);
      setErrorBanner(null);
      showToast(`Confirmed ${activeCountryOption?.minAge || 18}+ eligibility`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to confirm age');
    }
  };

  const checkPendingDepositStatus = async (intentId: string, silent = false) => {
    if (!user) return;
    if (!silent) {
      setErrorBanner(null);
      setIntentConfirming(true);
    }
    const providerLabel =
      pendingDepositIntent?.providerName ||
      'Paystack';
    try {
      const res = await apiRequest<{
        ok?: boolean;
        status?: string;
        paymentIntent?: PaymentIntentRecord;
        wallet?: WalletSummary;
      }>(`/payments/intents/${intentId}`);
      if (res.status === 'settled') {
        if (res.wallet) {
          setWallet(res.wallet);
        }
        setPendingDepositIntent(null);
        setDepositIdempotencyKey(generateIdempotencyKey('dep'));
        await loadPrivateData(user);
        showToast(`Live ${providerLabel} deposit confirmed and credited!`);
        onScreenChange('wallet');
        return;
      }
      if (res.status === 'failed' || res.status === 'cancelled' || res.status === 'reversed') {
        setPendingDepositIntent(null);
        setDepositIdempotencyKey(generateIdempotencyKey('dep'));
        setErrorBanner(`${providerLabel} deposit ${res.status}. Wallet was not credited.`);
        return;
      }
      if (!silent) {
        const confirmRes = await apiRequest<{
          message?: string;
          status?: string;
          wallet?: WalletSummary;
        }>(`/payments/intents/${intentId}/confirm`, {
          method: 'POST',
          body: JSON.stringify({ outcome: 'confirm' }),
        }).catch(() => null);
        if (confirmRes?.status === 'settled') {
          if (confirmRes.wallet) {
            setWallet(confirmRes.wallet);
          }
          setPendingDepositIntent(null);
          setDepositIdempotencyKey(generateIdempotencyKey('dep'));
          await loadPrivateData(user);
          showToast(`Live ${providerLabel} deposit verified and credited!`);
          onScreenChange('wallet');
          return;
        }
        showToast(
          confirmRes?.message || `Still awaiting ${providerLabel} webhook settlement...`
        );
      }
    } catch (err) {
      if (!silent) {
        setErrorBanner(err instanceof Error ? err.message : 'Unable to check deposit status');
      }
    } finally {
      if (!silent) setIntentConfirming(false);
    }
  };

  useEffect(() => {
    if (!pendingDepositIntent || !user) return;
    const timer = window.setInterval(() => {
      void checkPendingDepositStatus(pendingDepositIntent.intentId, true);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [pendingDepositIntent?.intentId, user?.id]);

  const handleDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    setWalletSubmitting(true);
    const allProviders = platformConfig?.paymentProviders || [];
    const depositProviders = allProviders.filter((p) => p.supportsDeposits && p.configured);
    const activeDepositRail =
      depositProviders.find((p) => p.id === depositMethod) ||
      depositProviders[0] ||
      allProviders.find((p) => p.id === depositMethod);
    const selectedMethod = activeDepositRail?.id || depositMethod || 'paystack';
    const selectedProviderLabel =
      activeDepositRail?.name || 'Paystack';

    try {
      const res = await apiRequest<
        WalletSummary & {
          requiresConfirmation?: boolean;
          depositIntent?: PaymentIntentRecord;
          checkoutUrl?: string;
          paymentUrl?: string;
          url?: string;
          intentId?: string;
          reference?: string;
          instructions?: string;
          status?: string;
          provider?: string;
          providerName?: string;
        }
      >('/wallet/deposit', {
        method: 'POST',
        headers: { 'Idempotency-Key': depositIdempotencyKey },
        body: JSON.stringify({
          amount: Number(depositAmount),
          currency: activeCurrencyCode,
          method: selectedMethod,
          countryCode: activeCountryCode,
          idempotencyKey: depositIdempotencyKey,
        }),
      });

      const resolvedProvider = res.depositIntent?.provider || res.provider || selectedMethod;
      const resolvedProviderName =
        res.depositIntent?.providerName || res.providerName || selectedProviderLabel;

      const resolvedIntent: PaymentIntentRecord | null =
        res.depositIntent ||
        (res.checkoutUrl || res.paymentUrl || res.url || res.intentId
          ? {
              id: String(res.intentId || res.reference || depositIdempotencyKey),
              intentId: String(res.intentId || res.reference || depositIdempotencyKey),
              idempotencyKey: depositIdempotencyKey,
              userId: user?.id || '',
              purpose: 'deposit',
              provider: resolvedProvider,
              providerName: resolvedProviderName,
              status: (res.status as PaymentIntentRecord['status']) || 'pending',
              canonicalAmountNgn: Number(depositAmount),
              displayCurrency: activeCurrencyCode,
              displayAmount: Number(depositAmount),
              fxRate: 1,
              reference: String(res.reference || res.intentId || depositIdempotencyKey),
              checkoutUrl: res.checkoutUrl || res.paymentUrl || res.url || null,
              instructions: res.instructions,
              createdAt: new Date().toISOString(),
            }
          : null);

      if (resolvedIntent && resolvedIntent.status !== 'settled') {
        setPendingDepositIntent(resolvedIntent);
        showToast(
          `Complete payment in ${resolvedProviderName} checkout. Wallet credits automatically once settled.`
        );
        return;
      }

      if (res.status === 'settled' && res.canonicalBalanceNgn !== undefined) {
        setWallet(res);
        setPendingDepositIntent(null);
        setDepositIdempotencyKey(generateIdempotencyKey('dep'));
        if (user) await loadPrivateData(user);
        showToast('Deposit confirmed and credited!');
        onScreenChange('wallet');
        return;
      }

      setErrorBanner('Unexpected deposit response from payment backend: missing checkout session.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Deposit failed');
    } finally {
      setWalletSubmitting(false);
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    if (!withdrawBank) {
      setErrorBanner('Select the bank that holds your account.');
      return;
    }
    if (withdrawAccountNumber.length !== 10) {
      setErrorBanner('Enter a valid 10-digit account number.');
      return;
    }
    if (accountResolveState !== 'resolved' || !withdrawAccountName) {
      setErrorBanner('Wait for your account name to be verified before submitting.');
      return;
    }
    setWalletSubmitting(true);
    try {
      const res = await apiRequest<
        WalletSummary & {
          requiresConfirmation?: boolean;
          withdrawIntent?: PaymentIntentRecord;
        }
      >('/wallet/withdraw', {
        method: 'POST',
        headers: { 'Idempotency-Key': withdrawIdempotencyKey },
        body: JSON.stringify({
          amount: Number(withdrawAmount),
          currency: activeCurrencyCode,
          method: 'paystack',
          destination: `${withdrawBank.name} ${withdrawAccountNumber}`,
          bankCode: withdrawBank.code,
          accountNumber: withdrawAccountNumber,
          accountName: withdrawAccountName,
          countryCode: activeCountryCode,
          idempotencyKey: withdrawIdempotencyKey,
        }),
      });
      if (res.canonicalBalanceNgn !== undefined) {
        setWallet(res);
      }
      if (res.requiresConfirmation && res.withdrawIntent) {
        setPendingWithdrawIntent(res.withdrawIntent);
        showToast(
          `Withdrawal queued via ${res.withdrawIntent.providerName || 'Paystack'}. Confirm or await settlement.`
        );
        return;
      }
      setPendingWithdrawIntent(null);
      setWithdrawAmount('');
      setWithdrawBank(null);
      setWithdrawAccountNumber('');
      setWithdrawAccountName('');
      setAccountResolveState('idle');
      setWithdrawIdempotencyKey(generateIdempotencyKey('wd'));
      showToast('Withdrawal processed');
      onScreenChange('wallet');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Withdrawal failed';
      const code = err instanceof ApiRequestError ? err.code : '';
      if (code === 'withdrawals_unavailable' || /starter business|third[- ]party payout/i.test(message)) {
        setWithdrawBlockedMessage(PAYSTACK_WITHDRAWALS_UPGRADE_MESSAGE);
        setErrorBanner(null);
      } else {
        setErrorBanner(message);
      }
    } finally {
      setWalletSubmitting(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || !selectedCard || chatSending) return;
    if (!user) {
      onScreenChange('login');
      return;
    }
    const text = chatInput.trim();
    setChatInput('');
    setChatSending(true);
    try {
      const res = await apiRequest<{ message: ChatMessage }>(
        `/cards/${selectedCard.id}/chat`,
        {
          method: 'POST',
          body: JSON.stringify({ message: text }),
        }
      );
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Message failed');
    } finally {
      setChatSending(false);
    }
  };

  const handleSubmitUserAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      showToast('Please log in to submit an ad');
      return;
    }
    if (!userAdTitle.trim() || !userAdMediaUrl.trim() || !userAdDestinationUrl.trim()) {
      showToast('Title, media URL, and destination URL are required');
      return;
    }
    setUserAdSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; submission?: any; error?: any }>('/ads/submit', {
        method: 'POST',
        body: JSON.stringify({
          title: userAdTitle.trim(),
          mediaType: userAdMediaType,
          mediaUrl: userAdMediaUrl.trim(),
          destinationUrl: userAdDestinationUrl.trim(),
          budgetNgn: Number(userAdBudgetNgn) || 5000,
        }),
      });
      if (res.ok) {
        showToast('Ad submitted for owner review!');
        setUserAdTitle('');
        setUserAdMediaUrl('');
        setUserAdDestinationUrl('');
        setShowAdSubmitModal(false);
      } else {
        showToast(res.error?.message || 'Failed to submit ad');
      }
    } catch {
      showToast('Error submitting ad');
    } finally {
      setUserAdSubmitting(false);
    }
  };

  /**
   * Instant language switch. The UI changes in the same tick, then the choice
   * is written to FD53 (account + preferences) so it syncs to every app and
   * device. No logout or reload is needed.
   */
  const handleChangeLanguage = async (next: string) => {
    const applied = setLanguage(next);
    setSignupLanguage(applied);
    if (!user) return;
    setUser((prev) => (prev ? { ...prev, language: applied } : prev));
    await Promise.all([
      apiRequest('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ language: applied }),
      }).catch(() => {}),
      apiRequest('/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ language: applied }),
      }).catch(() => {}),
    ]);
    showToast(t('common.saved'));
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      const [res] = await Promise.all([
        apiRequest<{ data?: { user: User }; user?: User }>('/auth/me', {
          method: 'PATCH',
          body: JSON.stringify({ username: settingsUsername, language }),
        }),
        apiRequest('/preferences', {
          method: 'PATCH',
          body: JSON.stringify({
            language,
            countryCode: activeCountryCode,
            currencyCode: activeCurrencyCode,
            ...(kycFullNameInput.trim().length >= 3
              ? { kycFullName: kycFullNameInput.trim() }
              : {}),
          }),
        }),
      ]);
      const updated = normalizeFd53User(res.data?.user || res.user);
      if (updated) setUser(updated);
      await loadConfig(false);
      showToast(t('settings.saved'));
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update settings');
    }
  };

  const handleTogglePush = async () => {
    if (!user) return;
    const res = await apiRequest<{ data?: { user: User }; user?: User }>('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify({ pushEnabled: !user.pushEnabled }),
    });
    const updated = normalizeFd53User(res.data?.user || res.user);
    if (updated) setUser(updated);
  };

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read image file'));
      reader.readAsDataURL(file);
    });

  const handleUploadSupportAttachment = async (
    file: File,
    target: 'create' | 'reply'
  ) => {
    setErrorBanner(null);
    setSupportUploading(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const res = await apiRequest<{
        ok: boolean;
        attachment: { attachmentUrl?: string; url?: string; filename?: string };
      }>('/support/attachments', {
        method: 'POST',
        body: JSON.stringify({
          mimeType: file.type || 'image/png',
          dataBase64: dataUrl,
          filename: file.name,
          ...(target === 'reply' && activeTicketId ? { ticketId: activeTicketId } : {}),
        }),
      });
      const resolvedAttachmentUrl = res.attachment.attachmentUrl || res.attachment.url || null;
      if (!resolvedAttachmentUrl) {
        throw new Error('Server did not return an attachment URL.');
      }
      if (target === 'create') {
        setSupportAttachmentUrl(resolvedAttachmentUrl);
        setSupportAttachmentName(res.attachment.filename || file.name);
      } else {
        setTicketReplyAttachmentUrl(resolvedAttachmentUrl);
        setTicketReplyAttachmentName(res.attachment.filename || file.name);
      }
      showToast('Screenshot attached');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to upload screenshot');
    } finally {
      setSupportUploading(false);
    }
  };

  const openSupportTicketThread = async (ticketId: string) => {
    if (activeTicketId === ticketId) {
      setActiveTicketId(null);
      return;
    }
    setActiveTicketId(ticketId);
    setActiveTicketLoading(true);
    setErrorBanner(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        ticket: SupportTicket;
        messages: SupportTicketMessage[];
      }>(`/support/tickets/${ticketId}`, { skipCache: true });
      setActiveTicketMessages(Array.isArray(res.messages) ? res.messages : []);
      setTickets((prev) => {
        const next = prev.map((t) =>
          t.id === ticketId ? { ...t, ...res.ticket, unreadCount: 0 } : t
        );
        setSupportUnreadCount(next.reduce((acc, t) => acc + (t.unreadCount || 0), 0));
        return next;
      });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load ticket thread');
    } finally {
      setActiveTicketLoading(false);
    }
  };

  const handleCreateSupportTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    try {
      const res = await apiRequest<{ ticket: SupportTicket }>('/support/tickets', {
        method: 'POST',
        body: JSON.stringify({
          subject: supportSubject,
          message: supportBody,
          ...(supportAttachmentUrl ? { attachmentUrl: supportAttachmentUrl } : {}),
          ...(supportAttachmentName ? { attachmentName: supportAttachmentName } : {}),
        }),
      });
      setTickets((prev) => [res.ticket, ...prev]);
      setSupportSubject('');
      setSupportBody('');
      setSupportAttachmentUrl(null);
      setSupportAttachmentName(null);
      showToast('Support ticket submitted');
      if (res.ticket?.id) {
        void openSupportTicketThread(res.ticket.id);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to submit ticket');
    }
  };

  const handleSendTicketReply = async (ticketId: string) => {
    if ((!ticketReplyInput.trim() && !ticketReplyAttachmentUrl) || ticketReplySending) return;
    setTicketReplySending(true);
    setErrorBanner(null);
    try {
      const res = await apiRequest<{ ok: boolean; message: SupportTicketMessage }>(
        `/support/tickets/${ticketId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            message: ticketReplyInput.trim(),
            ...(ticketReplyAttachmentUrl ? { attachmentUrl: ticketReplyAttachmentUrl } : {}),
            ...(ticketReplyAttachmentName ? { attachmentName: ticketReplyAttachmentName } : {}),
          }),
        }
      );
      if (res.message) {
        setActiveTicketMessages((prev) => [...prev, res.message]);
      }
      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticketId
            ? { ...t, status: 'open', messagesCount: (t.messagesCount || 1) + 1 }
            : t
        )
      );
      setTicketReplyInput('');
      setTicketReplyAttachmentUrl(null);
      setTicketReplyAttachmentName(null);
      showToast('Reply sent');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to send reply');
    } finally {
      setTicketReplySending(false);
    }
  };

  const handleUpdateTicketStatus = async (ticketId: string, nextStatus: 'open' | 'closed') => {
    setTicketStatusUpdating(true);
    setErrorBanner(null);
    try {
      const res = await apiRequest<{ ok: boolean; ticket: SupportTicket }>(
        `/support/tickets/${ticketId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      setTickets((prev) =>
        prev.map((t) => (t.id === ticketId ? { ...t, status: res.ticket?.status || nextStatus } : t))
      );
      showToast(nextStatus === 'closed' ? 'Ticket closed' : 'Ticket reopened');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update ticket status');
    } finally {
      setTicketStatusUpdating(false);
    }
  };

  const handleSendHelpAiMessage = async (customText?: string) => {
    const text = (customText ?? helpChatInput).trim();
    if (!text || helpChatSending) return;
    if (!user) {
      onScreenChange('login');
      return;
    }
    if (!customText) setHelpChatInput('');
    setHelpChatSending(true);
    setErrorBanner(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        reply?: string;
        messages?: HelpCentreChatMessage[];
      }>('/help-centre/chat', {
        method: 'POST',
        body: JSON.stringify({ message: text }),
      });
      if (Array.isArray(res?.messages)) {
        setHelpChatMessages(res.messages);
      } else if (res?.reply) {
        const now = new Date().toISOString();
        setHelpChatMessages((prev) => [
          ...prev,
          { role: 'user', content: text, timestamp: now },
          { role: 'assistant', content: res.reply!, timestamp: now },
        ]);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Nyvora AI is temporarily unavailable');
    } finally {
      setHelpChatSending(false);
    }
  };

  const handleSubmitWinnerPayoutChoice = async (choiceId: string, choice: 'money' | 'item') => {
    if (!user || payoutSubmittingId) return;
    setPayoutSubmittingId(choiceId);
    setErrorBanner(null);
    try {
      const contactDetails = (payoutContactMap[choiceId] || user.email || '').trim();
      const deliveryNotes = (payoutNotesMap[choiceId] || '').trim();
      await apiRequest(`/winners/payouts/${encodeURIComponent(choiceId)}/choice`, {
        method: 'POST',
        body: JSON.stringify({
          choice,
          ...(contactDetails ? { contactDetails } : {}),
          ...(deliveryNotes ? { deliveryNotes } : {}),
        }),
      });
      showToast(
        choice === 'money'
          ? 'Cash payout requested — queued for server-side settlement'
          : 'Physical item request sent — owner will schedule your appointment'
      );
      await loadPrivateData(user, true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to submit payout choice');
    } finally {
      setPayoutSubmittingId(null);
    }
  };

  const handleMobileCardPhotoUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setNewCardPhotoBusy(true);
    setErrorBanner(null);
    try {
      const uploaded: PrizeImageItem[] = [];
      for (const file of Array.from(fileList).slice(0, 16 - newCardImages.length)) {
        const validation = validateCardMediaFile(file);
        if (!validation.ok) {
          throw new Error(validation.message);
        }
        const dataUrl =
          validation.mediaType === 'video' ? await fileToDataUrl(file) : await compressImageFileToDataUrl(file);
        const res = await apiRequest<{
          ok: boolean;
          imageId: string;
          imageUrl: string;
          mimeType?: string;
          source: 'upload';
        }>('/owner/prize-images/upload', {
          method: 'POST',
          body: JSON.stringify({ dataUrl, prizeType: newCardPrizeType }),
        });
        if (!res?.imageUrl) {
          throw new Error('Upload succeeded without returning a valid image URL.');
        }
        uploaded.push({
          imageId: res.imageId || extractImageIdFromUrl(res.imageUrl),
          imageUrl: res.imageUrl,
          source: 'upload',
          isPrimary: newCardImages.length === 0 && uploaded.length === 0,
          mediaType: validation.mediaType,
          mimeType: res.mimeType || file.type || null,
        });
      }
      if (uploaded.length > 0) {
        setNewCardImages((prev) => normalizePrizeImageList([...prev, ...uploaded]).slice(0, 16));
        showToast(`Uploaded ${uploaded.length} prize photo(s)`);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to upload prize photo');
    } finally {
      setNewCardPhotoBusy(false);
    }
  };

  const handleMobileCardGeneratePhoto = async () => {
    setNewCardPhotoBusy(true);
    setErrorBanner(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        imageId: string;
        imageUrl: string;
        source: 'ai_generated' | 'fallback_placeholder';
      }>('/owner/prize-images/generate', {
        method: 'POST',
        body: JSON.stringify({
          prizeType: newCardPrizeType,
          title: newCardPrizeTitle || newCardTitle,
          carBrand: newCardPrizeBrand,
          carModel: newCardPrizeModel,
          carYear: Number(newCardPrizeYear) || undefined,
          carTrim: newCardPrizeTrim,
          carColor: newCardPrizeColor,
          carCondition: newCardPrizeCondition,
        }),
      });
      if (res?.imageUrl) {
        setNewCardImages((prev) =>
          normalizePrizeImageList([
            ...prev,
            {
              imageId: res.imageId || extractImageIdFromUrl(res.imageUrl),
              imageUrl: res.imageUrl,
              source: res.source,
              isPrimary: prev.length === 0,
            },
          ]).slice(0, 16)
        );
        showToast('Prize showcase photo generated');
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to generate prize photo');
    } finally {
      setNewCardPhotoBusy(false);
    }
  };

  const handleCreateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    const canManageCards =
      user && (user.role === 'owner' || Boolean(user.permissions?.includes('manage_cards')));
    if (!canManageCards) {
      setErrorBanner('Only authorized platform managers can launch new game cards.');
      return;
    }
    if (newCardPhotoBusy) {
      showToast('Please wait for photo upload to finish.');
      return;
    }
    setErrorBanner(null);
    try {
      const parsedTiers = newCardPrizeTiers
        .split(',')
        .map((v) => Number(v.trim()))
        .filter((v) => Number.isFinite(v) && v > 0);
      const isCar = newCardPrizeType === 'car';
      const isNonCash = newCardPrizeType !== 'cash';
      const normalizedImages = normalizePrizeImageList(newCardImages);
      const primaryImg = normalizedImages.find((i) => i.isPrimary) || normalizedImages[0] || null;
      const resolvedTitle =
        newCardTitle.trim() ||
        newCardPrizeTitle.trim() ||
        (isCar
          ? [newCardPrizeYear, newCardPrizeBrand, newCardPrizeModel, newCardPrizeTrim]
              .filter(Boolean)
              .join(' ') || `Car Card ${newCardNumber}`
          : `Card ${newCardNumber} ${newCardEmoji}`);
      const resolvedPrizeTitle =
        newCardPrizeTitle.trim() ||
        (isCar
          ? [newCardPrizeYear, newCardPrizeBrand, newCardPrizeModel, newCardPrizeTrim]
              .filter(Boolean)
              .join(' ') || resolvedTitle
          : resolvedTitle);
      const totalSlotsVal = Math.max(
        10,
        Math.min(600000, Number(newCardTotalSlots) || CARD_TOTAL_SLOTS)
      );
      const created = await apiRequest<{ card: NyvoraCard }>('/owner/cards', {
        method: 'POST',
        body: JSON.stringify({
          cardNumber: Number(newCardNumber) || 1,
          emoji: newCardEmoji || (isCar ? '🚗' : '🎁'),
          title: resolvedTitle,
          entryPriceNgn: Number(newCardPrice),
          totalSlots: totalSlotsVal,
          winnersCount: Math.max(1, Math.min(10, Number(newCardWinnersCount) || 1)),
          prizeType: newCardPrizeType,
          showcaseStyle: newCardShowcaseStyle,
          ...(normalizedImages.length > 0
            ? {
                prizeImages: normalizedImages,
                ...(primaryImg?.imageId ? { prizeImageId: primaryImg.imageId } : {}),
                ...(primaryImg?.imageUrl ? { prizeImageUrl: primaryImg.imageUrl } : {}),
                ...(primaryImg?.source ? { prizeImageSource: primaryImg.source } : {}),
              }
            : {}),
          ...(isNonCash
            ? {
                prizeTitle: resolvedPrizeTitle,
                prizeEstimatedValueNgn: Number(newCardPrizeValueNgn) || undefined,
                prizeDescription: newCardPrizeDesc.trim() || undefined,
              }
            : {}),
          ...(isCar
            ? {
                carBrand: newCardPrizeBrand.trim() || undefined,
                carModel: newCardPrizeModel.trim() || undefined,
                carYear: Number(newCardPrizeYear) || undefined,
                carTrim: newCardPrizeTrim.trim() || undefined,
                carColor: newCardPrizeColor.trim() || undefined,
                carCondition: newCardPrizeCondition.trim() || undefined,
                carMileage: newCardPrizeMileage.trim() || undefined,
                carEstimatedValueNgn: Number(newCardPrizeValueNgn) || undefined,
                carDescription: newCardPrizeDesc.trim() || undefined,
              }
            : isNonCash
              ? {
                  prizeBrand: newCardPrizeBrand.trim() || undefined,
                  prizeModel: newCardPrizeModel.trim() || undefined,
                  prizeColor: newCardPrizeColor.trim() || undefined,
                  prizeCondition: newCardPrizeCondition.trim() || undefined,
                  prizeSpecs: newCardPrizeSpecs.trim() || undefined,
                }
              : {}),
          ...(parsedTiers.length > 0 ? { prizeAmountsNgn: parsedTiers } : {}),
        }),
      });
      await loadPublicData(true);
      await loadPrivateData(user, true);
      if (created?.card?.id) {
        setSelectedCardId(created.card.id);
      }
      setNewCardTitle('');
      setNewCardPrizeTitle('');
      setNewCardPrizeBrand('');
      setNewCardPrizeModel('');
      setNewCardPrizeTrim('');
      setNewCardPrizeColor('');
      setNewCardPrizeMileage('');
      setNewCardPrizeSpecs('');
      setNewCardPrizeValueNgn('');
      setNewCardPrizeDesc('');
      setNewCardImages([]);
      setNewCardPhotoUrlInput('');
      setShowCreateCardForm(false);
      showToast(`Published ${resolvedTitle} (${newCardPrizeType.toUpperCase()})`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to create card');
    }
  };

  // Always evaluate real-money eligibility against the resolved active country (never stale fallback)
  const resolvedCountryRule =
    platformConfig?.countryRule?.countryCode === activeCountryCode
      ? platformConfig.countryRule
      : undefined;
  const realMoneyAllowed = resolvedCountryRule
    ? resolvedCountryRule.realMoneyEnabled
    : activeCountryOption && activeCountryOption.countryCode === activeCountryCode
      ? activeCountryOption.realMoneyEnabled
      : false;
  const activeComplianceStatus =
    resolvedCountryRule?.complianceStatus ||
    activeCountryOption?.complianceStatus ||
    'unsupported';
  const activeCountryLabel = activeCountryOption?.countryName || activeCountryCode || 'Selected Country';
  const activeComplianceNote =
    resolvedCountryRule?.complianceNote ||
    activeCountryOption?.complianceNote ||
    (activeComplianceStatus === 'unsupported'
      ? `${activeCountryLabel} is not configured for real-money play yet. Browse in watch-only mode or switch country in header.`
      : 'Real-money deposits, purchases, and withdrawals are paused until local regulatory clearance is confirmed.');
  const unreadCount = notifications.filter((n) => !n.isRead).length + unreadAnnouncementsCount;
  const showBottomTabs = ['home', 'games', 'wallet', 'winners', 'profile'].includes(
    activeScreen
  );
  const showcaseCards = useMemo(
    () => cards.filter((c) => isShowcaseCard(c)),
    [cards]
  );
  const regularCards = useMemo(
    () => cards.filter((c) => !isShowcaseCard(c)),
    [cards]
  );

  const depositPresetsLocal = useMemo(() => {
    const ngnPresets = [1000, 2500, 5000, 20000];
    const rate = platformConfig?.fx.rateFromNgn || 1;
    const dec = activeCountryOption?.decimals ?? 2;
    return ngnPresets.map((ngn) => {
      if (activeCurrencyCode === 'NGN') return String(ngn);
      const val = ngn * rate;
      return val >= 100
        ? String(Math.round(val))
        : val.toFixed(Math.min(2, dec));
    });
  }, [activeCurrencyCode, platformConfig?.fx.rateFromNgn, activeCountryOption?.decimals]);

  const onboardingSlides = [
    {
      center: '1 💐',
      title: 'Play in Your Local Currency',
      body: 'Live backend FX rates automatically convert every 1–100 card and the Mega Jackpot into Nigeria ₦, Ghana GH₵, Angola Kz, South Africa R, US $, and more.',
    },
    {
      center: '🏆 600K',
      title: 'Nyvora Mega Jackpot',
      body: 'Pick any number from 1 to 600,000 for 3 winners: massive cash top prizes plus a verified Foreign-Used 2013 Lexus RX 350.',
    },
    {
      center: '💬 🔒',
      title: 'Hidden Winners & Live Rooms',
      body: 'Winning numbers remain encrypted on FD53 until every slot fills, then reveal automatically in the live card chatroom.',
    },
  ];

  return (
    <div
      className={`relative flex flex-col bg-[#090B10] text-slate-100 overflow-hidden ${
        platformPreview === 'ios' ? 'rounded-[38px]' : 'rounded-[26px]'
      } w-full h-full`}
    >
      {/* Mobile Status Bar */}
      <div className="shrink-0 flex items-center justify-between px-6 pt-3 pb-2 text-[11px] font-semibold text-slate-300 bg-[#090B10]">
        <span className="tabular-nums">9:41</span>
        {platformPreview === 'ios' && (
          <div className="w-20 h-4 bg-black rounded-full border border-slate-800/70" />
        )}
        <button
          type="button"
          onClick={() => setShowLocaleModal(true)}
          className="inline-flex items-center gap-1 text-amber-400 font-bold hover:text-amber-300"
        >
          <span>{activeCountryOption?.flag || '🌍'}</span>
          <span>{activeCurrencyCode}</span>
        </button>
      </div>

      {/* Offline Banner */}
      {!isOnline && (
        <div className="shrink-0 flex items-center gap-2 px-4 py-2 bg-red-500/15 border-b border-red-500/30 text-xs text-red-200">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>Offline mode — changes sync when connection returns.</span>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="absolute top-12 left-4 right-4 z-50 px-4 py-3 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold shadow-xl">
          {toast}
        </div>
      )}

      {/* Urgent Real-Time Announcement Modal */}
      {urgentAnnouncementPopup && (
        <div className="absolute inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#11151E] border border-red-500/60 p-4 space-y-3 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <span className="inline-block px-2 py-0.5 rounded bg-red-500/20 border border-red-500/40 text-[10px] font-extrabold uppercase text-red-300">
                  Urgent Announcement
                </span>
                <h3 className="text-sm font-extrabold text-white">
                  {urgentAnnouncementPopup.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setUrgentAnnouncementPopup(null)}
                className="px-2 py-1 rounded-lg bg-[#181D29] text-[11px] font-bold text-slate-300"
              >
                Close
              </button>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
              {urgentAnnouncementPopup.body}
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const annId = urgentAnnouncementPopup.announcementId || urgentAnnouncementPopup.id;
                  void handleMarkAnnouncementRead(annId);
                  setUrgentAnnouncementPopup(null);
                  onScreenChange('notifications');
                }}
                className="flex-1 min-h-[38px] rounded-xl bg-amber-500 text-slate-950 text-xs font-bold"
              >
                Mark Read &amp; View
              </button>
              <button
                type="button"
                onClick={() => {
                  const annId = urgentAnnouncementPopup.announcementId || urgentAnnouncementPopup.id;
                  void handleMarkAnnouncementRead(annId);
                  setUrgentAnnouncementPopup(null);
                }}
                className="min-h-[38px] px-3 rounded-xl bg-[#181D29] border border-[#232A3B] text-xs font-semibold text-slate-300"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Searchable Global Country & Live FX Currency Selector Modal (All ISO 3166-1 & ISO 4217) */}
      {showLocaleModal && (
        <div className="absolute inset-0 z-50 bg-black/80 flex flex-col justify-end">
          <div className="bg-[#11151E] border-t border-[#232A3B] rounded-t-3xl p-4 h-[85%] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-[#232A3B]">
              <div>
                <h3 className="text-sm font-extrabold">Global Country & Currency</h3>
                <p className="text-[11px] text-slate-400">
                  {platformConfig?.countriesCount || platformConfig?.supportedCountries.length || 245} countries ·{' '}
                  {platformConfig?.currenciesCount || platformConfig?.supportedCurrencies?.length || 160}+ FX currencies
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLocaleModal(false)}
                className="min-h-[36px] px-3 rounded-lg bg-[#181D29] text-xs font-bold"
              >
                Close
              </button>
            </div>

            <div className="pt-2.5 space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                <input
                  value={localeSearch}
                  onChange={(e) => setLocaleSearch(e.target.value)}
                  placeholder="Search any country (e.g. Brazil, Japan) or currency (BRL, JPY)..."
                  className="w-full min-h-[38px] pl-8 pr-3 rounded-xl bg-[#181D29] border border-[#232A3B] text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0D1017] border border-[#232A3B]">
                <button
                  type="button"
                  onClick={() => setLocaleTab('countries')}
                  className={`min-h-[32px] rounded-lg text-[11px] font-bold ${
                    localeTab === 'countries'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400'
                  }`}
                >
                  Countries ({platformConfig?.supportedCountries.length || 0})
                </button>
                <button
                  type="button"
                  onClick={() => setLocaleTab('currencies')}
                  className={`min-h-[32px] rounded-lg text-[11px] font-bold ${
                    localeTab === 'currencies'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400'
                  }`}
                >
                  Live FX ({platformConfig?.supportedCurrencies?.length || 0})
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto py-2 space-y-1.5">
              {localeTab === 'countries' ? (
                (platformConfig?.supportedCountries || [])
                  .filter((c) => {
                    const q = localeSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      c.countryName.toLowerCase().includes(q) ||
                      c.countryCode.toLowerCase().includes(q) ||
                      c.currencyCode.toLowerCase().includes(q)
                    );
                  })
                  .map((c) => {
                    const active = c.countryCode === activeCountryCode;
                    return (
                      <button
                        key={c.countryCode}
                        type="button"
                        onClick={() =>
                          handleSelectCountryAndCurrency(c.countryCode, c.currencyCode)
                        }
                        className={`w-full p-3 rounded-xl border text-left flex items-center justify-between gap-2 ${
                          active
                            ? 'bg-amber-500/15 border-amber-500/60'
                            : 'bg-[#0D1017] border-[#232A3B] hover:border-amber-500/40'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white flex items-center gap-1.5">
                            <span>{c.flag}</span>
                            <span className="truncate">{c.countryName}</span>
                            <span className="text-amber-400 shrink-0">
                              {c.currencyCode} ({c.currencySymbol})
                            </span>
                          </p>
                          <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                            {c.realMoneyEnabled
                              ? `Real-money enabled · ${c.minAge}+`
                              : c.complianceStatus === 'unsupported'
                                ? `Unsupported (${c.countryName}) · Watch-only`
                                : `Watch-only mode (${c.regulatoryBody} pending)`}
                          </p>
                        </div>
                        <span className="text-[11px] font-mono text-slate-300 shrink-0">
                          {c.currencyCode === 'NGN'
                            ? 'Base'
                            : c.fxRateFromNgn
                              ? `1₦=${c.fxRateFromNgn.toFixed(5)}`
                              : 'Fallback'}
                        </span>
                      </button>
                    );
                  })
              ) : (
                (platformConfig?.supportedCurrencies || [])
                  .filter((cur) => {
                    const q = localeSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      cur.currencyCode.toLowerCase().includes(q) ||
                      (cur.sampleCountries || []).some((s) => s.toLowerCase().includes(q))
                    );
                  })
                  .map((cur) => {
                    const active = cur.currencyCode === activeCurrencyCode;
                    return (
                      <button
                        key={cur.currencyCode}
                        type="button"
                        onClick={() =>
                          handleSelectCountryAndCurrency(activeCountryCode, cur.currencyCode)
                        }
                        className={`w-full p-3 rounded-xl border text-left flex items-center justify-between gap-2 ${
                          active
                            ? 'bg-amber-500/15 border-amber-500/60'
                            : 'bg-[#0D1017] border-[#232A3B] hover:border-amber-500/40'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white">
                            {cur.currencyCode}{' '}
                            <span className="text-amber-400">({cur.currencySymbol})</span>
                          </p>
                          <p className="text-[10px] text-slate-400 truncate">
                            {cur.sampleCountries?.slice(0, 3).join(', ') || 'Discovered from FX feed'}
                          </p>
                        </div>
                        <span className="text-[11px] font-mono text-slate-300 shrink-0">
                          {cur.currencyCode === 'NGN'
                            ? 'Base'
                            : `1₦=${cur.fxRateFromNgn.toFixed(5)}`}
                        </span>
                      </button>
                    );
                  })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Advertiser / User Sponsored Ad Submission Modal */}
      {showAdSubmitModal && (
        <div className="absolute inset-0 z-50 bg-black/80 flex flex-col justify-end">
          <div className="bg-[#11151E] border-t border-[#232A3B] rounded-t-3xl p-4 h-[88%] flex flex-col overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#232A3B] shrink-0">
              <div>
                <h3 className="text-sm font-extrabold text-amber-400">Sponsored Ad Campaigns</h3>
                <p className="text-[11px] text-slate-400">Promote your brand in live card chatrooms</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAdSubmitModal(false)}
                className="min-h-[34px] px-3 rounded-lg bg-[#181D29] text-xs font-bold"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleSubmitUserAd} className="py-3 space-y-2.5 shrink-0">
              <div className="p-2.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-[10px] text-slate-400">
                Ads appear in dedicated banner slots inside card chatrooms. Campaigns use a pre-funded budget deducted per impression and click. All submissions undergo owner moderation.
              </div>

              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Campaign Title</label>
                <input
                  required
                  value={userAdTitle}
                  onChange={(e) => setUserAdTitle(e.target.value)}
                  placeholder="e.g. Paystack Payouts Promo"
                  className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Media Type</label>
                  <select
                    value={userAdMediaType}
                    onChange={(e) => setUserAdMediaType(e.target.value as any)}
                    className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  >
                    <option value="banner">Banner</option>
                    <option value="image">Image</option>
                    <option value="video">Video</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Pre-funded Budget (₦)</label>
                  <input
                    type="number"
                    min={1000}
                    value={userAdBudgetNgn}
                    onChange={(e) => setUserAdBudgetNgn(e.target.value)}
                    placeholder="5000"
                    className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Banner Image / Media URL</label>
                <input
                  required
                  value={userAdMediaUrl}
                  onChange={(e) => setUserAdMediaUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Destination URL / Web Link</label>
                <input
                  required
                  value={userAdDestinationUrl}
                  onChange={(e) => setUserAdDestinationUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={userAdSubmitting}
                className="w-full min-h-[38px] rounded-xl bg-amber-500 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {userAdSubmitting ? 'Submitting...' : 'Submit for Review'}
              </button>
            </form>

            <div className="pt-2 border-t border-[#232A3B] space-y-2">
              <h4 className="text-xs font-bold text-slate-200">Your Campaign Submissions ({myAdSubmissions.length})</h4>
              {myAdSubmissions.length === 0 ? (
                <p className="text-[11px] text-slate-400 py-2 text-center">No campaign submissions yet.</p>
              ) : (
                myAdSubmissions.map((sub: any) => (
                  <div key={sub.id} className="p-2.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-[11px] space-y-1">
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-slate-100 truncate">{sub.title}</p>
                      <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${sub.status === 'approved' ? 'bg-emerald-500/20 text-emerald-300' : sub.status === 'rejected' ? 'bg-red-500/20 text-red-300' : 'bg-amber-500/20 text-amber-300'}`}>
                        {sub.status}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 truncate">URL: {sub.destinationurl || sub.destinationUrl}</p>
                    <p className="text-[10px] text-slate-400">
                      Views: {sub.impressions || 0} · Clicks: {sub.clicks || 0}
                    </p>
                    {sub.rejectionreason && (
                      <p className="text-[10px] text-red-400">Reason: {sub.rejectionreason}</p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* DIRECT MESSAGES MODAL */}
      {showDmModal && user && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md bg-[#0F131C] border border-[#232A3B] rounded-t-3xl sm:rounded-2xl flex flex-col h-[85vh] sm:h-[600px] overflow-hidden shadow-2xl">
            {/* Header */}
            <div className="p-3.5 border-b border-[#232A3B] flex items-center justify-between gap-2 bg-[#141926]">
              <div className="flex items-center gap-2 min-w-0">
                {dmPartnerUserId ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDmPartnerUserId('');
                      setDmPartnerUsername('');
                    }}
                    className="p-1.5 rounded-lg bg-[#181D29] text-slate-300 hover:text-white"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                ) : null}
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white truncate flex items-center gap-1.5">
                    <MessageSquare className="w-4 h-4 text-amber-400" />
                    {dmPartnerUserId ? `@${dmPartnerUsername}` : 'Direct Messages'}
                  </h3>
                  <p className="text-[10px] text-slate-400 truncate">
                    {dmPartnerUserId ? 'Private chat between players' : 'Real-time player messaging'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowDmModal(false);
                  setDmPartnerUserId('');
                  setDmPartnerUsername('');
                }}
                className="p-1.5 rounded-lg bg-[#181D29] text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            {/* Conversation / Messages View */}
            {dmPartnerUserId ? (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
                  {directMessages
                    .filter(
                      (m) =>
                        (String(m.senderUserId) === user.id && String(m.recipientUserId) === dmPartnerUserId) ||
                        (String(m.senderUserId) === dmPartnerUserId && String(m.recipientUserId) === user.id)
                    )
                    .map((m) => {
                      const isMe = String(m.senderUserId) === user.id;
                      return (
                        <div
                          key={m.id || m.messageId}
                          className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[80%] px-3.5 py-2.5 rounded-2xl text-xs ${
                              isMe
                                ? 'bg-amber-500 text-slate-950 font-medium'
                                : 'bg-[#181D29] border border-[#232A3B] text-slate-100'
                            }`}
                          >
                            <p className="whitespace-pre-wrap break-words">{m.body}</p>
                            <span
                              className={`text-[9px] block text-right mt-1 ${
                                isMe ? 'text-slate-800' : 'text-slate-500'
                              }`}
                            >
                              {m.createdAt ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  {directMessages.filter(
                    (m) =>
                      (String(m.senderUserId) === user.id && String(m.recipientUserId) === dmPartnerUserId) ||
                      (String(m.senderUserId) === dmPartnerUserId && String(m.recipientUserId) === user.id)
                  ).length === 0 && (
                    <div className="text-center text-xs text-slate-500 py-12 space-y-1">
                      <p className="text-2xl">👋</p>
                      <p>Start a conversation with @{dmPartnerUsername}</p>
                    </div>
                  )}
                </div>

                <form
                  onSubmit={handleSendDirectMessage}
                  className="p-3 border-t border-[#232A3B] bg-[#141926] flex items-center gap-2"
                >
                  <input
                    value={dmInputText}
                    onChange={(e) => setDmInputText(e.target.value)}
                    placeholder={`Message @${dmPartnerUsername}...`}
                    className="flex-1 min-h-[40px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="submit"
                    disabled={!dmInputText.trim() || dmSending}
                    className="min-h-[40px] px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold flex items-center gap-1 transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            ) : (
              /* Conversations List */
              <div className="flex-1 flex flex-col min-h-0 p-3.5 space-y-3 overflow-y-auto">
                {/* Search or Start New Thread */}
                <div className="flex items-center gap-2">
                  <input
                    placeholder="Enter @username to message..."
                    value={dmRecipientUsername}
                    onChange={(e) => setDmRecipientUsername(e.target.value.replace(/^@/, ''))}
                    className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                  <button
                    type="button"
                    disabled={!dmRecipientUsername.trim()}
                    onClick={async () => {
                      const uname = dmRecipientUsername.trim();
                      if (!uname) return;
                      openDirectMessageWithUser(uname, uname);
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-amber-500 disabled:opacity-40 text-slate-950 text-xs font-bold shrink-0"
                  >
                    Chat
                  </button>
                </div>

                <div className="space-y-1.5 flex-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Recent Conversations
                  </span>
                  {(() => {
                    const threadMap = new Map<string, { partnerId: string; partnerName: string; lastMsg: string; time: string; unread: boolean }>();
                    for (const m of directMessages) {
                      const isMe = String(m.senderUserId) === user.id;
                      const partnerId = isMe ? String(m.recipientUserId) : String(m.senderUserId);
                      const partnerName = isMe ? (m.recipientUsername || partnerId) : (m.senderUsername || partnerId);
                      threadMap.set(partnerId, {
                        partnerId,
                        partnerName,
                        lastMsg: m.body,
                        time: m.createdAt,
                        unread: !isMe && !m.isRead,
                      });
                    }
                    const threads = Array.from(threadMap.values());
                    if (threads.length === 0) {
                      return (
                        <div className="text-center py-10 text-xs text-slate-500 space-y-1">
                          <p className="text-2xl">💬</p>
                          <p>No direct messages yet.</p>
                          <p className="text-[10px] text-slate-400">Tap "Message" on any winner or user in chat to begin!</p>
                        </div>
                      );
                    }
                    return threads.map((th) => (
                      <button
                        key={th.partnerId}
                        type="button"
                        onClick={() => openDirectMessageWithUser(th.partnerId, th.partnerName)}
                        className="w-full p-3 rounded-xl bg-[#11151E] border border-[#232A3B] hover:border-amber-500/40 text-left flex items-center justify-between gap-2.5 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-[#181D29] border border-amber-500/30 flex items-center justify-center text-sm font-bold shrink-0">
                            👤
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">@{th.partnerName}</p>
                            <p className="text-[11px] text-slate-400 truncate">{th.lastMsg}</p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-[9px] text-slate-500">
                            {th.time ? new Date(th.time).toLocaleDateString([], { month: 'short', day: 'numeric' }) : ''}
                          </p>
                          {th.unread && (
                            <span className="inline-block w-2 h-2 rounded-full bg-amber-400 mt-1" />
                          )}
                        </div>
                      </button>
                    ));
                  })()}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Screen Content */}
      <div className="flex-1 overflow-y-auto px-4 pb-6">
        {errorBanner && activeScreen !== 'splash' && (
          <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-300 flex items-center justify-between gap-2">
            <span>{errorBanner}</span>
            <button
              onClick={() => setErrorBanner(null)}
              className="text-red-200 font-semibold shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* 1. SPLASH */}
        {activeScreen === 'splash' && (
          <div
            className={`h-full min-h-[580px] bg-[#090B10] flex flex-col items-center justify-center py-12 px-6 text-center transition-opacity duration-300 ${
              splashExiting ? 'opacity-0' : 'opacity-100'
            }`}
          >
            <div className="flex flex-col items-center max-w-xs">
              <NyvoraLogo
                size="xl"
                showWordmark
                align="center"
                animateSplash
              />
              <div className="mt-8 flex flex-col items-center gap-3">
                <div
                  className="w-6 h-6 rounded-full border-2 border-amber-500/30 border-t-amber-400 animate-spin"
                  aria-label="Loading"
                />
                <p className="text-xs font-medium text-slate-300 leading-relaxed">
                  {splashBackendDelayed
                    ? 'Nyvora services are starting. Please wait a moment.'
                    : bootstrapping
                      ? splashStatus
                      : 'Starting secure services...'}
                </p>
                {splashBackendDelayed && (
                  <button
                    type="button"
                    onClick={() => {
                      setSplashBackendDelayed(false);
                      setSplashStatus('Starting secure services...');
                      setSplashRetryNonce((n) => n + 1);
                    }}
                    className="mt-1 min-h-[44px] px-6 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400 transition-colors flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 2. ONBOARDING */}
        {activeScreen === 'onboarding' && (
          <div className="h-full min-h-[540px] flex flex-col justify-between py-4">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowLocaleModal(true)}
                className="min-h-[40px] px-3 rounded-xl bg-[#11151E] border border-[#232A3B] text-xs font-semibold flex items-center gap-1.5"
              >
                <Globe className="w-3.5 h-3.5 text-amber-400" />
                {activeCountryOption?.flag} {activeCountryOption?.countryName || 'Nigeria'} ·{' '}
                {activeCurrencyCode}
              </button>
              <button
                onClick={() => {
                  setOnboardingSeen(true);
                  onScreenChange('login');
                }}
                className="min-h-[44px] px-3 text-xs font-semibold text-slate-400 hover:text-white"
              >
                Skip
              </button>
            </div>
            <div className="flex flex-col items-center text-center px-3">
              <div className="w-40 h-44 rounded-3xl bg-[#11151E] border border-[#232A3B] flex items-center justify-center text-4xl font-extrabold mb-6">
                {onboardingSlides[slideIdx].center}
              </div>
              <h2 className="text-2xl font-bold tracking-tight">
                {onboardingSlides[slideIdx].title}
              </h2>
              <p className="text-sm text-slate-400 mt-3 leading-relaxed">
                {onboardingSlides[slideIdx].body}
              </p>
            </div>
            <div className="space-y-4">
              <div className="flex justify-center gap-1.5">
                {onboardingSlides.map((_, idx) => (
                  <button
                    key={idx}
                    onClick={() => setSlideIdx(idx)}
                    aria-label={`Slide ${idx + 1}`}
                    className={`h-1.5 rounded-full transition-all ${
                      slideIdx === idx ? 'w-6 bg-amber-500' : 'w-2 bg-slate-700'
                    }`}
                  />
                ))}
              </div>
              <button
                onClick={() => {
                  if (slideIdx < onboardingSlides.length - 1) {
                    setSlideIdx(slideIdx + 1);
                  } else {
                    setOnboardingSeen(true);
                    onScreenChange('login');
                  }
                }}
                className="w-full min-h-[48px] rounded-xl bg-amber-500 text-slate-950 font-bold text-sm hover:bg-amber-400 transition-colors"
              >
                {slideIdx < onboardingSlides.length - 1 ? 'Next' : 'Get Started'}
              </button>
            </div>
          </div>
        )}

        {/* 3. LOGIN */}
        {activeScreen === 'login' && (
          <div className="py-5 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <NyvoraLogo size="md" showWordmark />
              {addingAccountMode && user && (
                <button
                  type="button"
                  onClick={handleCancelAddAccount}
                  className="min-h-[36px] px-3 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs font-semibold text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
              )}
            </div>

            {addingAccountMode && user && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200">
                Adding another account. <span className="font-bold">@{user.username}</span> stays saved on this device.
              </div>
            )}

            <div>
              <h2 className="text-2xl font-extrabold tracking-tight">
                {addingAccountMode && user ? 'Sign in to another account' : 'Welcome back'}
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Sign in to your NyvoraFD53 account · Prices in {activeCurrencyCode}.
              </p>
            </div>

            {staffInviteId && (
              <div className="p-3 rounded-2xl bg-indigo-500/15 border border-indigo-400/40 text-xs text-indigo-100 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-extrabold flex items-center gap-1.5 text-indigo-200">
                    <Shield className="w-3.5 h-3.5 text-indigo-300" />
                    Private Team Invitation Link
                  </p>
                  <button
                    type="button"
                    onClick={dismissStaffInviteParams}
                    className="text-[10px] text-slate-300 underline"
                  >
                    Dismiss
                  </button>
                </div>
                <p className="text-[11px] text-indigo-200/90 leading-snug">
                  Sign in below (or tap Create account if you do not have one yet) with the exact invited email address to review your role terms and accept the 7 team conditions.
                </p>
              </div>
            )}

            {deviceAccounts.length > 0 && (
              <div className="p-3 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
                <p className="text-[11px] font-semibold text-slate-400">
                  Saved accounts on this device
                </p>
                <div className="space-y-1.5">
                  {deviceAccounts.map((acc) => {
                    const isCurrent = user?.id === acc.userId;
                    const busy = switchingAccountId === acc.userId;
                    return (
                      <button
                        key={acc.userId}
                        type="button"
                        disabled={Boolean(switchingAccountId)}
                        onClick={() => {
                          if (acc.signedIn && (acc.token || acc.refreshToken) && !isCurrent) {
                            void handleSwitchAccount(acc);
                          } else {
                            setLoginEmail(acc.email);
                            setErrorBanner(null);
                          }
                        }}
                        className="w-full p-2.5 rounded-xl bg-[#181D29] border border-[#232A3B] hover:border-amber-500/40 text-left flex items-center justify-between gap-2 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-full bg-[#11151E] flex items-center justify-center text-sm shrink-0">
                            {acc.avatarEmoji || '✨'}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">{acc.username}</p>
                            <p className="text-[11px] text-slate-400 truncate">{acc.email}</p>
                          </div>
                        </div>
                        <span className="text-[11px] font-bold text-amber-400 shrink-0">
                          {busy
                            ? 'Switching...'
                            : isCurrent
                              ? 'Active'
                              : isFirebaseBackend() && firebaseAuth.currentUser?.uid !== acc.userId
                                ? acc.userSnapshot?.authProvider === 'google.com'
                                  ? 'Google →'
                                  : 'Sign in →'
                                : acc.signedIn && (acc.token || acc.refreshToken)
                                  ? 'Switch →'
                                  : 'Fill email'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={googleSubmitting}
              onClick={handleGoogleSignIn}
              className="w-full min-h-[46px] rounded-xl bg-white text-slate-900 font-bold text-xs flex items-center justify-center gap-2 hover:bg-slate-100 disabled:opacity-60"
            >
              <span className="text-base font-extrabold text-blue-600">G</span>
              {googleSubmitting ? 'Connecting Google...' : t('auth.continueWithGoogle')}
            </button>

            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              <div className="flex-1 h-px bg-[#232A3B]" />
              <span>or use email &amp; password</span>
              <div className="flex-1 h-px bg-[#232A3B]" />
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t('auth.email')}
                </label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => {
                    authSuppressorRef.current.clear();
                    setErrorBanner(null);
                    setPasswordResetNotice(null);
                    setLoginEmail(e.target.value);
                  }}
                  placeholder="player@nyvora.app"
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-sm focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Password
                  </label>
                  <button
                    type="button"
                    disabled={passwordResetSending}
                    onClick={() => void handlePasswordReset()}
                    className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 disabled:opacity-50"
                  >
                    {passwordResetSending ? 'Sending reset link...' : 'Forgot password?'}
                  </button>
                </div>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={loginPassword}
                  onChange={(e) => {
                    authSuppressorRef.current.clear();
                    setErrorBanner(null);
                    setLoginPassword(e.target.value);
                  }}
                  placeholder="••••••••"
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-sm focus:outline-none focus:border-amber-500"
                />
              </div>
              {passwordResetNotice && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-300">
                  {passwordResetNotice}
                </div>
              )}
              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full min-h-[48px] rounded-xl bg-amber-500 text-slate-950 font-bold text-sm hover:bg-amber-400 disabled:opacity-50"
              >
                {authSubmitting ? t('auth.signingIn') : t('auth.login')}
              </button>
            </form>

            <p className="text-center text-xs text-slate-400">
              New to NyvoraFD53?{' '}
              <button
                onClick={() => {
                  authSuppressorRef.current.clear();
                  setErrorBanner(null);
                  setSignupDuplicateEmail(false);
                  onScreenChange('signup');
                }}
                className="text-amber-400 font-semibold"
              >
                Create account
              </button>
            </p>
          </div>
        )}

        {/* 4. SIGN UP */}
        {activeScreen === 'signup' && (
          <div className="py-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                {addingAccountMode && user ? (
                  <button
                    type="button"
                    onClick={handleCancelAddAccount}
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-[#11151E] border border-[#232A3B]"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                ) : (
                  <NyvoraLogo size="md" showWordmark={false} />
                )}
                <div>
                  <h2 className="text-xl font-extrabold leading-tight">
                    {addingAccountMode && user ? 'Create 2nd account' : t('auth.createAccount')}
                  </h2>
                  <p className="text-[11px] text-slate-400">NyvoraFD53 Player Account</p>
                </div>
              </div>
              {addingAccountMode && user && (
                <button
                  type="button"
                  onClick={handleCancelAddAccount}
                  className="min-h-[36px] px-3 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs font-semibold text-slate-300"
                >
                  Cancel
                </button>
              )}
            </div>

            {addingAccountMode && user && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200">
                Creating a separate account. <span className="font-bold">@{user.username}</span> stays saved on this device.
              </div>
            )}

            <form onSubmit={handleSignup} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Country & Currency
                </label>
                <button
                  type="button"
                  onClick={() => setShowLocaleModal(true)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-sm flex items-center justify-between"
                >
                  <span>
                    {activeCountryOption?.flag} {activeCountryOption?.countryName || 'Nigeria'} (
                    {activeCurrencyCode})
                  </span>
                  <span className="text-xs text-amber-400 font-semibold">Change</span>
                </button>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {t('auth.languageLabel')}
                </label>
                <LanguagePicker
                  value={signupLanguage}
                  onChange={(code) => setSignupLanguage(setLanguage(code))}
                />
                <p className="text-[10px] text-slate-400 mt-1">{t('auth.languageHelp')}</p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {t('auth.username')}
                </label>
                <input
                  required
                  minLength={3}
                  value={signupUsername}
                  onChange={(e) => {
                    authSuppressorRef.current.clear();
                    setErrorBanner(null);
                    setSignupUsername(e.target.value);
                  }}
                  placeholder="AlexV"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {t('auth.email')}
                </label>
                <input
                  type="email"
                  required
                  value={signupEmail}
                  onChange={(e) => {
                    authSuppressorRef.current.clear();
                    setErrorBanner(null);
                    setSignupEmail(e.target.value);
                  }}
                  placeholder="alex@nyvora.app"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {t('auth.phone')}
                </label>
                <input
                  value={signupPhone}
                  onChange={(e) => {
                    authSuppressorRef.current.clear();
                    setErrorBanner(null);
                    setSignupPhone(e.target.value);
                  }}
                  placeholder="+234 800 000 0000"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={signupPassword}
                  onChange={(e) => {
                    authSuppressorRef.current.clear();
                    setErrorBanner(null);
                    setSignupPassword(e.target.value);
                  }}
                  placeholder="Min 8 characters"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {t('auth.inviteCode')}
                </label>
                <div className="relative">
                  <input
                    value={signupInviteCode}
                    onChange={(e) => setSignupInviteCode(e.target.value)}
                    placeholder="e.g. Winner42"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-sm text-amber-300 font-mono"
                  />
                  {signupInviteCode.trim() && (
                    <span className="absolute right-3 top-3 text-[10px] font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded">
                      Linked
                    </span>
                  )}
                </div>
              </div>
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#11151E] border border-[#232A3B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={signupAgeConfirmed}
                  onChange={(e) => setSignupAgeConfirmed(e.target.checked)}
                  className="mt-0.5 accent-amber-500"
                />
                <span className="text-[11px] text-slate-300 leading-snug">
                  {t('auth.ageConfirm', {
                    age: activeCountryOption?.minAge || 18,
                    country: activeCountryOption?.countryName || 'Nigeria',
                  })}
                </span>
              </label>
              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full min-h-[48px] rounded-xl bg-amber-500 text-slate-950 font-bold text-sm"
              >
                {authSubmitting ? t('auth.creating') : t('auth.createAccount')}
              </button>
            </form>

            {signupDuplicateEmail && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/40 text-xs space-y-2">
                <p className="text-amber-200 font-semibold">
                  An account already exists with {signupEmail.trim()}. Sign in to manage multiple player profiles or switch accounts.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setLoginEmail(signupEmail.trim());
                    setErrorBanner(null);
                    setSignupDuplicateEmail(false);
                    onScreenChange('login');
                  }}
                  className="w-full min-h-[38px] rounded-lg bg-amber-500 text-slate-950 font-bold text-xs"
                >
                  Sign in with {signupEmail.trim()}
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={googleSubmitting}
              onClick={handleGoogleSignIn}
              className="w-full min-h-[46px] rounded-xl bg-white text-slate-900 font-bold text-xs flex items-center justify-center gap-2 hover:bg-slate-100 disabled:opacity-60"
            >
              <span className="text-base font-extrabold text-blue-600">G</span>
              {googleSubmitting ? 'Connecting Google...' : t('auth.continueWithGoogle')}
            </button>

            <p className="text-center text-xs text-slate-400">
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => {
                  authSuppressorRef.current.clear();
                  setErrorBanner(null);
                  setSignupDuplicateEmail(false);
                  onScreenChange('login');
                }}
                className="text-amber-400 font-semibold"
              >
                Log in
              </button>
            </p>
          </div>
        )}

        {/* 5. HOME DASHBOARD */}
        {activeScreen === 'home' && (
          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <NyvoraLogo size="sm" showWordmark={false} />
                <div className="min-w-0">
                  <h2 className="text-lg font-extrabold tracking-tight leading-tight truncate">
                    Nyvora<span className="text-amber-400">FD53</span>
                  </h2>
                  <p className="text-xs text-slate-400 truncate">
                    {user ? `Hi ${user.username}` : 'Global Preview'} ·{' '}
                    {activeCountryOption?.flag} {activeCurrencyCode}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowLocaleModal(true)}
                  aria-label="Select country and currency"
                  className="min-h-[40px] px-2.5 rounded-xl bg-[#11151E] border border-[#232A3B] flex items-center gap-1 text-xs font-bold text-amber-400"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{activeCurrencyCode}</span>
                </button>
                {user && (user.role === 'owner' || isStaffRole(user.role)) && (
                  <button
                    onClick={() => {
                      if (isStaffRole(user.role)) setStaffWorkSubView('portal');
                      onScreenChange('admin');
                    }}
                    aria-label={user.role === 'owner' ? 'Owner Control Center' : 'Worker Portal'}
                    className="min-w-[40px] min-h-[40px] rounded-xl bg-[#11151E] border border-amber-500/40 flex items-center justify-center text-amber-400"
                  >
                    <Shield className="w-4 h-4" />
                  </button>
                )}
                <button
                  onClick={() => onScreenChange('notifications')}
                  aria-label="Notifications"
                  className="relative min-w-[40px] min-h-[40px] rounded-xl bg-[#11151E] border border-[#232A3B] flex items-center justify-center"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-500 text-slate-950 text-[10px] font-bold flex items-center justify-center tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Country Regulatory Eligibility Notice if real-money gaming disabled */}
            {!realMoneyAllowed && (
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                  {activeCountryOption?.flag || '🌍'} {activeCountryLabel}:{' '}
                  {activeComplianceStatus === 'unsupported' ? 'Unsupported Country · Watch-Only Mode' : 'Watch-Only Mode'}
                </p>
                <p className="text-slate-300 leading-snug">
                  {activeComplianceNote} Live converted prices & draw chatrooms remain accessible.
                </p>
              </div>
            )}

            {/* FX Fallback Clear Notice if requested currency is not yet covered by FX provider */}
            {platformConfig?.fx?.fallbackApplied && (
              <div className="p-3 rounded-2xl bg-[#181D29] border border-sky-500/40 text-[11px] text-sky-200">
                <p className="font-bold">
                  Currency Fallback Active ({platformConfig.fx.requestedCurrency} → {platformConfig.fx.activeCurrency})
                </p>
                <p className="text-slate-300 mt-0.5">
                  {platformConfig.fx.fallbackReason ||
                    'Selected currency is temporarily unavailable from FX provider; showing canonical fallback.'}
                </p>
              </div>
            )}

            {/* Age Confirmation Banner if logged in and not yet confirmed */}
            {user && platformConfig?.userCompliance && !platformConfig.userCompliance.ageVerified && (
              <div className="p-3 rounded-2xl bg-[#11151E] border border-amber-500/40 flex items-center justify-between gap-2">
                <p className="text-[11px] text-slate-200">
                  Confirm you are {activeCountryOption?.minAge || 18}+ to enter paid cards.
                </p>
                <button
                  type="button"
                  onClick={handleConfirmAge}
                  className="min-h-[34px] px-3 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-bold shrink-0"
                >
                  I am {activeCountryOption?.minAge || 18}+
                </button>
              </div>
            )}

            {/* Balance Card */}
            <div className="p-4 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs text-slate-400">Available Balance</p>
                  <p className="text-2xl font-extrabold tabular-nums mt-0.5">
                    {wallet?.formattedBalance ||
                      `${activeCountryOption?.currencySymbol || '₦'}0.00`}
                  </p>
                  {wallet && activeCurrencyCode !== 'NGN' && (
                    <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                      Canonical: ₦{wallet.canonicalBalanceNgn.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </p>
                  )}
                </div>
                <button
                  onClick={() =>
                    user ? onScreenChange('deposit') : onScreenChange('login')
                  }
                  className="min-h-[42px] px-4 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold shrink-0"
                >
                  {user ? 'Deposit' : 'Sign in'}
                </button>
              </div>
              {platformConfig?.fx && (
                <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-[#232A3B]/70">
                  <span>
                    FX ({platformConfig.fx.provider}):{' '}
                    {platformConfig.fx.fetchedAt
                      ? new Date(platformConfig.fx.fetchedAt).toLocaleTimeString()
                      : 'live'}
                  </span>
                  <button
                    type="button"
                    onClick={() => loadConfig(true).then(() => loadPublicData())}
                    className="inline-flex items-center gap-1 text-amber-400 font-semibold"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Refresh FX
                  </button>
                </div>
              )}
            </div>

            {/* LIVE PLATFORM ANNOUNCEMENTS BANNER */}
            {announcements.length > 0 && (() => {
              const topAnn = announcements[0];
              const topId = topAnn.announcementId || topAnn.id;
              const isExpanded = expandedAnnouncementId === topId;
              const isUrgent = topAnn.priority === 'urgent';
              const isImportant = topAnn.priority === 'important';
              return (
                <div
                  className={`p-3 rounded-2xl border space-y-2 ${
                    isUrgent
                      ? 'bg-red-500/10 border-red-500/45'
                      : isImportant || topAnn.pinned
                        ? 'bg-amber-500/10 border-amber-500/40'
                        : 'bg-[#11151E] border-[#232A3B]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase shrink-0 ${
                          isUrgent
                            ? 'bg-red-500 text-white'
                            : isImportant
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-[#181D29] text-amber-300 border border-[#232A3B]'
                        }`}
                      >
                        {isUrgent ? 'Urgent' : topAnn.pinned ? 'Pinned' : 'Notice'}
                      </span>
                      {!topAnn.isRead && user && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold shrink-0">
                          New
                        </span>
                      )}
                      <p className="text-xs font-bold text-white truncate">{topAnn.title}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onScreenChange('notifications')}
                      className="text-[10px] font-bold text-amber-400 shrink-0"
                    >
                      All ({announcements.length})
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedAnnouncementId(isExpanded ? null : topId);
                      if (!topAnn.isRead) {
                        void handleMarkAnnouncementRead(topId);
                      }
                    }}
                    className="w-full text-left text-[11px] text-slate-300 leading-snug"
                  >
                    <p className={isExpanded ? 'whitespace-pre-wrap' : 'line-clamp-2'}>
                      {topAnn.body}
                    </p>
                  </button>
                  {announcements.length > 1 && (
                    <div className="flex items-center justify-between pt-1 border-t border-[#232A3B]/60 text-[10px] text-slate-400">
                      <span className="truncate">
                        +{announcements.length - 1} more announcement{announcements.length - 1 === 1 ? '' : 's'}
                      </span>
                      {unreadAnnouncementsCount > 0 && user && (
                        <button
                          type="button"
                          onClick={() => void handleMarkAllAnnouncementsRead()}
                          className="text-amber-400 font-semibold shrink-0"
                        >
                          Mark all read ({unreadAnnouncementsCount})
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* DAILY NYVORA UPDATES FEED */}
            {dailyPosts.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    <span className="text-xs font-extrabold text-white">Daily Nyvora Updates</span>
                  </div>
                  <span className="text-[10px] font-semibold text-amber-300">
                    {dailyPosts.length} live
                  </span>
                </div>
                <div className="space-y-2">
                  {dailyPosts.slice(0, 3).map((post) => (
                    <div
                      key={post.id || post.postId}
                      className="p-2.5 rounded-xl bg-[#181D29] border border-[#232A3B]/80 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-amber-300 truncate">{post.title}</p>
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[9px] font-bold uppercase shrink-0">
                          {String(post.postType || 'update').replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 whitespace-pre-wrap leading-snug">
                        {post.content}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* LUXURY SHOWCASE CARDS (Mega Jackpot + any card configured as mega_showcase) */}
            {showcaseCards.map((sc) => {
              const scImages = getCardImages(sc);
              const validScImages = scImages.filter((img) => isImgValid(img.imageUrl));
              const heroUrl =
                validScImages[0]?.imageUrl ||
                (sc.cardType === 'mega_jackpot' && isImgValid(lexusExteriorImg) ? lexusExteriorImg : '');
              const scTotal = Math.max(safeNum(sc.totalSlots, 100), 1);
              const scFilled = safeNum(sc.filledSlots, 0);
              const scPct = Math.min(100, Math.round((scFilled / scTotal) * 100));
              return (
                <div
                  key={sc.id}
                  onClick={() => openCardDetail(sc.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') openCardDetail(sc.id);
                  }}
                  className="rounded-2xl bg-[#11151E] border border-amber-500/45 overflow-hidden cursor-pointer hover:border-amber-400 transition-colors"
                >
                  {isImgValid(heroUrl) ? (
                    <div className="relative h-40 bg-[#181D29]">
                      {inferCardMediaType(validScImages[0] || {}) === 'video' ? (
                        <video src={heroUrl} muted playsInline className="w-full h-full object-cover" />
                      ) : (
                        <img
                          src={heroUrl}
                          alt={sc.prizeSpec?.title || sc.title}
                          referrerPolicy="no-referrer"
                          onError={() => markImgBroken(heroUrl)}
                          className="w-full h-full object-cover"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#090B10] via-[#090B10]/35 to-transparent" />
                      {scImages.length > 1 && (
                        <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-black/75 text-[10px] font-bold text-white tabular-nums">
                          {scImages.length} photos
                        </span>
                      )}
                      <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                            {scTotal.toLocaleString()} Numbers · {sc.winnersCount || 1}{' '}
                            {(sc.winnersCount || 1) === 1 ? 'Winner' : 'Winners'}
                          </p>
                          <h3 className="text-base font-extrabold text-white leading-tight">
                            {sc.title}
                          </h3>
                        </div>
                        <span className="text-xs font-extrabold text-amber-400 tabular-nums shrink-0">
                          {sc.entryPriceDisplay.formatted}/slot
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3.5 bg-gradient-to-br from-[#181D29] to-[#11151E] flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                          {scTotal.toLocaleString()} Numbers · {sc.winnersCount || 1}{' '}
                          {(sc.winnersCount || 1) === 1 ? 'Winner' : 'Winners'}
                        </p>
                        <h3 className="text-base font-extrabold text-white leading-tight mt-0.5">
                          {sc.emoji} {sc.title}
                        </h3>
                      </div>
                      <span className="text-xs font-extrabold text-amber-400 tabular-nums shrink-0">
                        {sc.entryPriceDisplay.formatted}/slot
                      </span>
                    </div>
                  )}

                  <div className="p-3.5 space-y-2.5">
                    {sc.megaPrizes ? (
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="p-2 rounded-xl bg-[#0D1017] border border-[#232A3B]">
                          <p className="text-[10px] text-slate-400">1st Prize</p>
                          <p className="text-xs font-extrabold text-amber-400 tabular-nums truncate">
                            {sc.megaPrizes.firstPrizeDisplay.formatted}
                          </p>
                        </div>
                        <div className="p-2 rounded-xl bg-[#0D1017] border border-[#232A3B]">
                          <p className="text-[10px] text-slate-400">2nd Prize</p>
                          <p className="text-xs font-extrabold text-emerald-400 tabular-nums truncate">
                            {sc.megaPrizes.secondPrizeDisplay.formatted}
                          </p>
                        </div>
                        <div className="p-2 rounded-xl bg-[#0D1017] border border-[#232A3B]">
                          <p className="text-[10px] text-slate-400">3rd Prize</p>
                          <p className="text-[11px] font-extrabold text-white truncate">
                            {sc.megaPrizes.thirdPrizeVehicle.variant || '2013 Lexus RX 350'}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#0D1017] border border-[#232A3B] text-[11px]">
                        <div className="min-w-0">
                          <p className="text-slate-400 text-[10px] uppercase font-bold">
                            {sc.prizeSpec?.prizeType || sc.prizeType || 'Prize'} Pool
                          </p>
                          <p className="font-bold text-white truncate">
                            {sc.prizeSpec?.title || sc.title}
                          </p>
                        </div>
                        <span className="text-sm font-extrabold text-amber-400 tabular-nums shrink-0">
                          {sc.prizePoolDisplay.formatted}
                        </span>
                      </div>
                    )}

                    <div className="h-1.5 w-full bg-[#181D29] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-amber-500 transition-all"
                        style={{ width: `${scPct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-300">
                      <span className="tabular-nums">
                        {scFilled.toLocaleString()}/{scTotal.toLocaleString()} filled · Round #{sc.roundNumber}
                      </span>
                      <span className="text-amber-400 font-bold">
                        Pick 1–{scTotal.toLocaleString()} →
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}

            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Active Game Cards · Tap to Chat</h3>
              <button
                onClick={() => onScreenChange('games')}
                className="text-xs font-semibold text-amber-400"
              >
                All cards
              </button>
            </div>

            {regularCards.length === 0 ? (
              <div className="p-6 rounded-2xl bg-[#11151E] border border-[#232A3B] text-center flex flex-col items-center space-y-3">
                {bootstrapping ? (
                  <>
                    <NyvoraLogo size="md" showWordmark={false} animateSplash />
                    <div className="w-5 h-5 rounded-full border-2 border-amber-500/30 border-t-amber-400 animate-spin" />
                    <p className="text-sm font-bold text-white">Loading live cards...</p>
                  </>
                ) : (
                  <>
                    <NyvoraLogo size="md" showWordmark={false} />
                    <p className="text-sm font-bold text-white">No active game cards yet</p>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorBanner(null);
                        loadPublicData();
                      }}
                      className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold"
                    >
                      Retry Load
                    </button>
                  </>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {regularCards.map((card) => {
                  const totalSlots = Math.max(safeNum(card.totalSlots, 100), 1);
                  const filledSlots = safeNum(card.filledSlots, 0);
                  const progress = Math.min(100, Math.round((filledSlots / totalSlots) * 100));
                  const cardImages = getCardImages(card);
                  const validCardImages = cardImages.filter((img) => isImgValid(img.imageUrl));
                  const mainImgUrl = validCardImages[0]?.imageUrl || null;
                  const resolvedPrizeType = card.prizeSpec?.prizeType || card.prizeType || 'cash';
                  const isCarOrItem = resolvedPrizeType !== 'cash';
                  const prizeSubtitle =
                    resolvedPrizeType === 'car'
                      ? [card.prizeSpec?.year, card.prizeSpec?.brand, card.prizeSpec?.model, card.prizeSpec?.color]
                          .filter(Boolean)
                          .join(' ') || card.prizeSpec?.title
                      : card.prizeSpec?.title;
                  return (
                    <div
                      key={card.id}
                      onClick={() => openCardChatroom(card.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') openCardChatroom(card.id);
                      }}
                      className="rounded-2xl bg-[#11151E] border border-[#232A3B] hover:border-amber-500/50 transition-colors cursor-pointer flex flex-col justify-between overflow-hidden min-h-[210px]"
                    >
                      {isImgValid(mainImgUrl) ? (
                        <div className="relative h-28 bg-[#181D29] shrink-0">
                          {inferCardMediaType(validCardImages[0] || {}) === 'video' ? (
                            <video src={mainImgUrl!} muted playsInline className="w-full h-full object-cover" />
                          ) : (
                            <img
                              src={mainImgUrl}
                              alt={card.prizeSpec?.title || card.title}
                              referrerPolicy="no-referrer"
                              onError={() => markImgBroken(mainImgUrl)}
                              className="w-full h-full object-cover"
                            />
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-[#11151E] via-transparent to-transparent" />
                          {isCarOrItem && (
                            <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[9px] font-extrabold uppercase">
                              {resolvedPrizeType}
                            </span>
                          )}
                          {cardImages.length > 1 && (
                            <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-bold text-white tabular-nums">
                              {cardImages.length}📷
                            </span>
                          )}
                        </div>
                      ) : (
                        isCarOrItem && (
                          <div className="px-3 pt-2.5 flex items-center justify-between">
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-[9px] font-extrabold text-amber-300 uppercase">
                              {resolvedPrizeType}
                            </span>
                            <span className="text-[10px] text-slate-400">#{card.cardNumber}</span>
                          </div>
                        )
                      )}

                      <div className="p-3 flex-1 flex flex-col justify-between">
                        <div className="flex items-center justify-between gap-1 text-[11px]">
                          <span className="font-semibold text-slate-200 truncate">
                            {card.title}
                          </span>
                          <span className="font-bold text-amber-400 tabular-nums shrink-0">
                            {Math.max(0, totalSlots - filledSlots).toLocaleString()} left
                          </span>
                        </div>

                        {!isImgValid(mainImgUrl) ? (
                          <div className="my-2.5 text-center">
                            <div className="text-3xl font-extrabold tracking-tight leading-none">
                              {resolvedPrizeType === 'car'
                                ? '🚗'
                                : resolvedPrizeType !== 'cash'
                                  ? card.emoji || '🎁'
                                  : `${card.cardNumber} ${card.emoji}`}
                            </div>
                            {prizeSubtitle && prizeSubtitle !== card.title && (
                              <p className="text-[10px] font-semibold text-amber-300 truncate mt-1.5">
                                {prizeSubtitle}
                              </p>
                            )}
                            <p className="text-[11px] text-slate-300 font-semibold mt-1 tabular-nums">
                              {card.entryPriceDisplay?.formatted || `₦${card.entryPriceNgn}`} ·{' '}
                              {card.prizePoolDisplay?.formatted || `₦${card.prizePoolNgn}`}
                            </p>
                          </div>
                        ) : (
                          <div className="my-1.5 space-y-0.5">
                            {prizeSubtitle && prizeSubtitle !== card.title && (
                              <p className="text-[10px] font-semibold text-amber-300 truncate">
                                {prizeSubtitle}
                              </p>
                            )}
                            <p className="text-[11px] text-slate-300 font-semibold tabular-nums">
                              {card.entryPriceDisplay?.formatted || `₦${card.entryPriceNgn}`} ·{' '}
                              {card.prizePoolDisplay?.formatted || `₦${card.prizePoolNgn}`}
                            </p>
                          </div>
                        )}

                        <div>
                          <div className="h-1.5 w-full bg-[#181D29] rounded-full overflow-hidden mb-2">
                            <div
                              className="h-full bg-amber-500 transition-all"
                              style={{ width: `${progress}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-400 tabular-nums">
                              {filledSlots.toLocaleString()}/{totalSlots.toLocaleString()}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openCardDetail(card.id);
                              }}
                              className="text-amber-400 font-bold"
                            >
                              Buy →
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 6. GAME LIST */}
        {activeScreen === 'games' && (
          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-extrabold">Global Card Arena</h2>
              {(user?.role === 'owner' || user?.permissions?.includes('manage_cards')) && (
                <button
                  type="button"
                  onClick={() => setShowCreateCardForm((v) => !v)}
                  className="min-h-[36px] px-3 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {showCreateCardForm ? 'Close' : 'New Card'}
                </button>
              )}
            </div>

            {(user?.role === 'owner' || user?.permissions?.includes('manage_cards')) && showCreateCardForm && (
              <form
                onSubmit={handleCreateCard}
                className="p-3.5 rounded-2xl bg-[#11151E] border border-amber-500/40 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold">Launch Car / Item / Cash Game Card</p>
                  <span className="text-[10px] text-amber-400 font-semibold">
                    NGN Canonical
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Prize Type</label>
                    <select
                      value={newCardPrizeType}
                      onChange={(e) => setNewCardPrizeType(e.target.value as PrizeType)}
                      className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs font-semibold text-white"
                    >
                      <option value="car">Car Prize</option>
                      <option value="cash">Cash Prize</option>
                      <option value="phone">Phone</option>
                      <option value="laptop">Laptop</option>
                      <option value="gadget">Gadget</option>
                      <option value="motorcycle">Motorcycle</option>
                      <option value="house">House</option>
                      <option value="land">Land</option>
                      <option value="custom">Other Item</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Showcase Style</label>
                    <select
                      value={newCardShowcaseStyle}
                      onChange={(e) =>
                        setNewCardShowcaseStyle(e.target.value as 'standard' | 'mega_showcase')
                      }
                      className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs font-semibold text-white"
                    >
                      <option value="standard">Standard Card</option>
                      <option value="mega_showcase">Hero Showcase Banner</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={newCardNumber}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewCardNumber(val);
                      const n = Number(val);
                      if (n >= 1 && n <= 100) setNewCardEmoji(getSymbolForNumber(n));
                    }}
                    placeholder="Card #"
                    className="min-h-[38px] px-3 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                  <input
                    value={newCardEmoji}
                    onChange={(e) => setNewCardEmoji(e.target.value)}
                    placeholder="Symbol / Emoji"
                    className="min-h-[38px] px-3 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                </div>
                <input
                  required
                  value={newCardTitle}
                  onChange={(e) => setNewCardTitle(e.target.value)}
                  placeholder={
                    newCardPrizeType === 'car'
                      ? 'Card title (e.g. 2022 Mercedes-Benz C300)'
                      : 'Card title'
                  }
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    step="50"
                    min="50"
                    required
                    value={newCardPrice}
                    onChange={(e) => setNewCardPrice(e.target.value)}
                    placeholder="Entry (NGN)"
                    className="min-h-[38px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                  <input
                    type="number"
                    min="10"
                    max="600000"
                    required
                    value={newCardTotalSlots}
                    onChange={(e) => setNewCardTotalSlots(e.target.value)}
                    placeholder="Numbers (10-600k)"
                    className="min-h-[38px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                  <input
                    type="number"
                    min="1"
                    max="10"
                    required
                    value={newCardWinnersCount}
                    onChange={(e) => setNewCardWinnersCount(e.target.value)}
                    placeholder="Winners"
                    className="min-h-[38px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                </div>

                {newCardPrizeType !== 'cash' && (
                  <div className="p-2.5 rounded-xl bg-[#0D1017] border border-[#232A3B] space-y-2">
                    <p className="text-[11px] font-bold text-amber-400">
                      {newCardPrizeType === 'car' ? 'Car Prize Details' : 'Item Prize Details'}
                    </p>
                    <input
                      value={newCardPrizeTitle}
                      onChange={(e) => setNewCardPrizeTitle(e.target.value)}
                      placeholder={
                        newCardPrizeType === 'car'
                          ? 'Prize title (e.g. 2022 Mercedes-Benz C300 AMG)'
                          : 'Prize item title (e.g. iPhone 16 Pro Max 512GB)'
                      }
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={newCardPrizeBrand}
                        onChange={(e) => setNewCardPrizeBrand(e.target.value)}
                        placeholder={newCardPrizeType === 'car' ? 'Brand (Toyota, Lexus)' : 'Brand'}
                        className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                      />
                      <input
                        value={newCardPrizeModel}
                        onChange={(e) => setNewCardPrizeModel(e.target.value)}
                        placeholder="Model (e.g. C300)"
                        className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                      />
                    </div>
                    {newCardPrizeType === 'car' ? (
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="number"
                          value={newCardPrizeYear}
                          onChange={(e) => setNewCardPrizeYear(e.target.value)}
                          placeholder="Year"
                          className="min-h-[36px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                        />
                        <input
                          value={newCardPrizeTrim}
                          onChange={(e) => setNewCardPrizeTrim(e.target.value)}
                          placeholder="Trim"
                          className="min-h-[36px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                        />
                        <input
                          value={newCardPrizeColor}
                          onChange={(e) => setNewCardPrizeColor(e.target.value)}
                          placeholder="Color"
                          className="min-h-[36px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                        />
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          value={newCardPrizeColor}
                          onChange={(e) => setNewCardPrizeColor(e.target.value)}
                          placeholder="Color"
                          className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                        />
                        <input
                          value={newCardPrizeSpecs}
                          onChange={(e) => setNewCardPrizeSpecs(e.target.value)}
                          placeholder="Specs (e.g. 512GB / M3)"
                          className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                        />
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={newCardPrizeCondition}
                        onChange={(e) => setNewCardPrizeCondition(e.target.value)}
                        placeholder="Condition"
                        className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                      />
                      {newCardPrizeType === 'car' ? (
                        <input
                          value={newCardPrizeMileage}
                          onChange={(e) => setNewCardPrizeMileage(e.target.value)}
                          placeholder="Mileage (e.g. 42,000 km)"
                          className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                        />
                      ) : (
                        <input
                          type="number"
                          value={newCardPrizeValueNgn}
                          onChange={(e) => setNewCardPrizeValueNgn(e.target.value)}
                          placeholder="Est. Value (NGN)"
                          className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                        />
                      )}
                    </div>
                    {newCardPrizeType === 'car' && (
                      <input
                        type="number"
                        value={newCardPrizeValueNgn}
                        onChange={(e) => setNewCardPrizeValueNgn(e.target.value)}
                        placeholder="Estimated Car Value (NGN)"
                        className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                      />
                    )}
                    <textarea
                      rows={2}
                      value={newCardPrizeDesc}
                      onChange={(e) => setNewCardPrizeDesc(e.target.value)}
                      placeholder="Description..."
                      className="w-full p-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />

                    {/* Photo upload / paste / AI generate */}
                    <div className="space-y-1.5 pt-1">
                      <div className="flex flex-wrap gap-1.5">
                        <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-bold cursor-pointer">
                          <Upload className="w-3 h-3" />
                          {newCardPhotoBusy ? 'Uploading...' : 'Upload Photos'}
                          <input
                            type="file"
                            accept={CARD_MEDIA_ACCEPT}
                            multiple
                            disabled={newCardPhotoBusy}
                            onChange={(e) => {
                              void handleMobileCardPhotoUpload(e.target.files);
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={newCardPhotoBusy}
                          onClick={handleMobileCardGeneratePhoto}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#181D29] border border-amber-500/40 text-amber-300 text-[11px] font-bold"
                        >
                          <Sparkles className="w-3 h-3" />
                          AI Photo
                        </button>
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          value={newCardPhotoUrlInput}
                          onChange={(e) => setNewCardPhotoUrlInput(e.target.value)}
                          placeholder="Or paste image URL..."
                          className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const url = newCardPhotoUrlInput.trim();
                            if (!url || newCardImages.length >= 16) return;
                            setNewCardImages((prev) => [
                              ...prev,
                              { imageUrl: url, source: 'upload', isPrimary: prev.length === 0 },
                            ]);
                            setNewCardPhotoUrlInput('');
                          }}
                          className="px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px] font-bold text-slate-200"
                        >
                          Add URL
                        </button>
                      </div>
                      {newCardImages.length > 0 && (
                        <div className="flex gap-2 overflow-x-auto pt-1">
                          {newCardImages.map((img, idx) => (
                            <div key={`${img.imageUrl}-${idx}`} className="relative shrink-0">
                              <img
                                src={img.imageUrl}
                                alt={`Upload ${idx + 1}`}
                                className="w-16 h-12 rounded-lg object-cover border border-amber-500/40"
                              />
                              <span className="absolute bottom-0.5 left-0.5 px-1 rounded bg-black/75 text-[8px] font-bold text-amber-300">
                                {idx === 0 ? 'Cover' : `#${idx + 1}`}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setNewCardImages((prev) =>
                                    prev
                                      .filter((_, i) => i !== idx)
                                      .map((item, i) => ({ ...item, isPrimary: i === 0 }))
                                  )
                                }
                                className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center"
                              >
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <input
                  value={newCardPrizeTiers}
                  onChange={(e) => setNewCardPrizeTiers(e.target.value)}
                  placeholder="Optional NGN cash tiers (e.g. 80000, 40000)"
                  className="w-full min-h-[36px] px-3 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                />
                <button
                  type="submit"
                  className="w-full min-h-[42px] rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
                >
                  Publish {newCardPrizeType === 'car' ? 'Car' : newCardPrizeType.toUpperCase()} Card
                </button>
              </form>
            )}

            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#11151E] border border-[#232A3B]">
              {(['all', 'open', 'active_round'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setGameFilter(tab)}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                    gameFilter === tab
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab === 'all' ? 'All' : tab === 'open' ? 'Open' : 'Live'}
                </button>
              ))}
            </div>

            {cards.length === 0 ? (
              <div className="p-6 rounded-2xl bg-[#11151E] border border-[#232A3B] text-center space-y-3">
                <p className="text-xs text-slate-400">No cards loaded yet.</p>
                <button
                  type="button"
                  onClick={() => loadPublicData(true)}
                  className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold"
                >
                  Refresh Cards
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {cards
                  .filter((c) => gameFilter === 'all' || c.status === gameFilter)
                  .map((card) => {
                    const cardImages = getCardImages(card);
                    const validCardImages = cardImages.filter((img) => isImgValid(img.imageUrl));
                    const thumbUrl = validCardImages[0]?.imageUrl || null;
                    const showcase = isShowcaseCard(card);
                    const resolvedPrizeType = card.prizeSpec?.prizeType || card.prizeType || 'cash';
                    const isCarOrItem = resolvedPrizeType !== 'cash';
                    const prizeSummary =
                      resolvedPrizeType === 'car'
                        ? [card.prizeSpec?.year, card.prizeSpec?.brand, card.prizeSpec?.model, card.prizeSpec?.color]
                            .filter(Boolean)
                            .join(' ') || card.prizeSpec?.title
                        : card.prizeSpec?.title;
                    return (
                      <div
                        key={card.id}
                        onClick={() => openCardDetail(card.id)}
                        className={`p-3.5 rounded-2xl bg-[#11151E] border cursor-pointer space-y-2.5 ${
                          showcase
                            ? 'border-amber-500/50'
                            : 'border-[#232A3B] hover:border-amber-500/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {isImgValid(thumbUrl) ? (
                              inferCardMediaType(validCardImages[0] || {}) === 'video' ? (
                                <video src={thumbUrl!} muted playsInline className="w-12 h-12 rounded-xl object-cover border border-[#232A3B] shrink-0" />
                              ) : (
                                <img
                                  src={thumbUrl}
                                  alt={card.prizeSpec?.title || card.title}
                                  referrerPolicy="no-referrer"
                                  onError={() => markImgBroken(thumbUrl)}
                                  className="w-12 h-12 rounded-xl object-cover border border-[#232A3B] shrink-0"
                                />
                              )
                            ) : (
                              <span className="text-2xl font-extrabold shrink-0">
                                {resolvedPrizeType === 'car'
                                  ? '🚗'
                                  : isCarOrItem
                                    ? card.emoji || '🎁'
                                    : card.cardType === 'mega_jackpot'
                                      ? card.emoji
                                      : `${card.cardNumber} ${card.emoji}`}
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="text-sm font-bold truncate">{card.title}</p>
                                {isCarOrItem && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-extrabold uppercase shrink-0">
                                    {resolvedPrizeType}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-400 tabular-nums truncate">
                                Entry {card.entryPriceDisplay.formatted} ·{' '}
                                {card.filledSlots.toLocaleString()}/
                                {card.totalSlots.toLocaleString()} filled
                              </p>
                              {prizeSummary && prizeSummary !== card.title && (
                                <p className="text-[10px] text-amber-300 truncate">
                                  Prize: {prizeSummary}
                                </p>
                              )}
                            </div>
                          </div>
                          <span className="text-xs font-extrabold text-amber-400 tabular-nums shrink-0">
                            {card.cardType === 'mega_jackpot'
                              ? card.megaPrizes?.firstPrizeDisplay.formatted
                              : card.prizePoolDisplay.formatted}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#232A3B]/60">
                          <span className="text-[11px] text-slate-400 truncate">
                            {card.cardType === 'mega_jackpot'
                              ? '3 Winners · Includes 2013 Lexus RX 350'
                              : `Round #${card.roundNumber} · ${card.winnersCount || 1} Winner${(card.winnersCount || 1) === 1 ? '' : 's'} · Fee ${card.commissionPercent ?? 10}%`}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openCardChatroom(card.id);
                              }}
                              className="text-xs font-semibold text-slate-300"
                            >
                              Chat
                            </button>
                            <span className="text-xs font-bold text-amber-400">
                              Pick →
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {/* 7. GAME DETAIL */}
        {activeScreen === 'detail' && !selectedCard && (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm font-bold">No card selected</p>
            <button
              type="button"
              onClick={() => onScreenChange('home')}
              className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold"
            >
              Back to Card Arena
            </button>
          </div>
        )}
        {activeScreen === 'detail' && selectedCard && (() => {
          const rawDetailImages = getCardImages(selectedCard);
          const detailImages = rawDetailImages.filter((img) => isImgValid(img.imageUrl));
          const safePhotoIdx = detailImages.length > 0 ? Math.min(detailPhotoIdx, detailImages.length - 1) : 0;
          const activePhotoUrl = detailImages[safePhotoIdx]?.imageUrl || null;
          const paginated = isPaginatedCard(selectedCard);
          const totalPagesDyn = Math.max(1, megaPageData?.totalPages ?? Math.ceil(Math.max(1, selectedCard.totalSlots) / 100));
          const cardFullOrOpening = selectedCard.status === 'opening' || selectedCard.filledSlots >= selectedCard.totalSlots;
          return (
          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between">
              <button
                onClick={() => onScreenChange('games')}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-[#11151E] flex items-center justify-center"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h2 className="text-base font-bold truncate px-2">
                {paginated
                  ? `Card 1–${selectedCard.totalSlots.toLocaleString()}`
                  : `Card 1–${selectedCard.totalSlots} Arena`}
              </h2>
              <button
                onClick={() => openCardChatroom(selectedCard.id)}
                className="text-xs font-bold text-amber-400 shrink-0"
              >
                Chatroom
              </button>
            </div>

            {/* Interactive Multi-Photo Gallery (supports 4-16 photos) */}
            {detailImages.length > 0 && isImgValid(activePhotoUrl) && (
              <div className="rounded-2xl bg-[#11151E] border border-amber-500/35 overflow-hidden space-y-2 p-3">
                <div className="relative h-52 rounded-xl overflow-hidden bg-[#181D29]">
                  {isImgValid(activePhotoUrl) && (
                    inferCardMediaType(detailImages[safePhotoIdx]) === 'video' ? (
                      <video
                        src={activePhotoUrl}
                        poster={detailImages[safePhotoIdx]?.posterUrl || undefined}
                        controls
                        playsInline
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={activePhotoUrl}
                        alt={selectedCard.prizeSpec?.title || selectedCard.title}
                        referrerPolicy="no-referrer"
                        onError={() => markImgBroken(activePhotoUrl)}
                        className="w-full h-full object-cover"
                      />
                    )
                  )}
                  <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-black/75 text-[10px] font-bold text-white tabular-nums">
                    {safePhotoIdx + 1} / {detailImages.length}
                  </span>
                  {detailImages.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setDetailPhotoIdx((i) => (i - 1 + detailImages.length) % detailImages.length)}
                        className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailPhotoIdx((i) => (i + 1) % detailImages.length)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
                {detailImages.length > 1 && (
                  <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                    {detailImages.map((img, idx) => (
                      <button
                        key={`${img.imageUrl}-${idx}`}
                        type="button"
                        onClick={() => setDetailPhotoIdx(idx)}
                        className={`w-14 h-11 rounded-lg overflow-hidden border shrink-0 transition-all ${
                          idx === safePhotoIdx ? 'border-amber-400 ring-1 ring-amber-400' : 'border-[#232A3B] opacity-65'
                        }`}
                      >
                        {inferCardMediaType(img) === 'video' ? (
                          <video src={img.imageUrl} muted playsInline className="w-full h-full object-cover" />
                        ) : (
                          <img
                            src={img.imageUrl}
                            alt={`Thumbnail ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="py-4 px-4 rounded-2xl bg-[#11151E] border border-[#232A3B] text-center space-y-2">
              {!activePhotoUrl && (
                <div className="text-4xl font-extrabold">
                  {paginated
                    ? `${selectedCard.emoji} 1–${selectedCard.totalSlots.toLocaleString()}`
                    : `${selectedCard.cardNumber} ${selectedCard.emoji}`}
                </div>
              )}
              <h3 className="text-lg font-bold">{selectedCard.title}</h3>
              <p className="text-xs text-slate-300 tabular-nums">
                Round #{selectedCard.roundNumber} · Entry{' '}
                {selectedCard.entryPriceDisplay.formatted} ·{' '}
                {selectedCard.filledSlots.toLocaleString()}/
                {selectedCard.totalSlots.toLocaleString()} filled
              </p>
              <p className="text-[11px] text-slate-400 tabular-nums">
                Prize Pool {selectedCard.prizePoolDisplay.formatted} · Platform Commission{' '}
                {selectedCard.commissionPercent ?? 10}% · {selectedCard.winnersCount || 1} Winner{(selectedCard.winnersCount || 1) === 1 ? '' : 's'}
              </p>
              <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px] text-amber-300 font-semibold">
                  <Lock className="w-3 h-3" />
                  Winners Hidden Until {selectedCard.totalSlots.toLocaleString()}/
                  {selectedCard.totalSlots.toLocaleString()}
                </span>
                <button
                  type="button"
                  disabled={watchingSubmitting}
                  onClick={() => handleWatchCard(selectedCard.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                    selectedCard.isWatching
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#181D29] border-[#232A3B] text-slate-300'
                  }`}
                >
                  <Eye className="w-3 h-3" />
                  {selectedCard.isWatching ? 'Watching' : 'Watch'} ({selectedCard.watchersCount})
                </button>
              </div>
            </div>

            {/* Universal Prize & Platform Share Breakdown (Owner/Admin Only).
                Server-authoritative: the API sets viewerCanViewFinancials and sends the share
                fields only to the owner or staff with financial/card permissions. Never render
                this from cached roles, guessed values, or a cached card payload. */}
            {selectedCard.viewerCanViewFinancials === true &&
              Boolean(getStoredToken()) &&
              (user?.role === 'owner' || user?.role === 'admin') &&
              (() => {
              const fb = selectedCard.financialBreakdown;
              if (!fb || typeof fb.platformShareNgn !== 'number') return null;
              const numCount = fb.numberCount ?? selectedCard.totalSlots;
              const priceNgn = fb.pricePerNumberNgn ?? selectedCard.entryPriceNgn;
              const collectedNgn = fb.totalCollectedNgn ?? numCount * priceNgn;
              const payoutNgn = fb.winnerPayoutNgn ?? Math.max(0, collectedNgn - fb.platformShareNgn);
              const shareNgn = fb.platformShareNgn;
              const mode = fb?.payoutMode ?? selectedCard.payoutMode ?? 'commission_percent';
              const fxRate = platformConfig?.fx?.rateFromNgn ?? null;
              const sym = activeCountryOption?.currencySymbol || '₦';
              const dec = activeCountryOption?.decimals ?? 2;
              const fmtLocal = (ngn: number) =>
                selectedCard.isLegacyUsd
                  ? `$${ngn.toLocaleString()}`
                  : formatLocalEstimate(ngn, activeCurrencyCode, fxRate, sym, dec);
              return (
                <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-white">
                      Prize &amp; Platform Share (Owner View)
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#181D29] border border-[#232A3B] text-[10px] font-semibold text-amber-300">
                      {mode === 'fixed_payout'
                        ? 'Fixed Payout Rule'
                        : `${fb?.platformSharePercent ?? selectedCard.commissionPercent ?? 10}% Platform Share`}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="p-2.5 rounded-xl bg-[#181D29] border border-[#232A3B]">
                      <p className="text-[10px] text-slate-400">Numbers × Price</p>
                      <p className="font-bold text-slate-100 tabular-nums mt-0.5">
                        {numCount.toLocaleString()} × {fb?.pricePerNumberDisplay?.formatted || selectedCard.entryPriceDisplay.formatted}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#181D29] border border-[#232A3B]">
                      <p className="text-[10px] text-slate-400">Total Collected</p>
                      <p className="font-bold text-white tabular-nums mt-0.5">
                        {fb?.totalCollectedDisplay?.formatted || fmtLocal(collectedNgn)}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#181D29] border border-emerald-500/35">
                      <p className="text-[10px] text-slate-400">Winner Payout</p>
                      <p className="font-extrabold text-emerald-400 tabular-nums mt-0.5">
                        {fb?.winnerPayoutDisplay?.formatted || fmtLocal(payoutNgn)}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#181D29] border border-amber-500/35">
                      <p className="text-[10px] text-slate-400">Platform Share</p>
                      <p className="font-extrabold text-amber-400 tabular-nums mt-0.5">
                        {fb?.platformShareDisplay?.formatted || fmtLocal(shareNgn)}
                      </p>
                    </div>
                  </div>
                  {activeCurrencyCode !== 'NGN' && !selectedCard.isLegacyUsd && (
                    <p className="text-[10px] text-slate-400 tabular-nums">
                      Canonical NGN: {numCount.toLocaleString()} × ₦{priceNgn.toLocaleString()} = ₦
                      {collectedNgn.toLocaleString()} · Winner ₦{payoutNgn.toLocaleString()} · Platform ₦
                      {shareNgn.toLocaleString()}
                    </p>
                  )}
                </div>
              );
            })()}

            {/* Mega Jackpot 2013 Lexus RX 350 & 3-Prize Breakdown */}
            {selectedCard.cardType === 'mega_jackpot' && selectedCard.megaPrizes && (
              <div className="rounded-2xl bg-[#11151E] border border-amber-500/35 overflow-hidden space-y-2.5 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-amber-400 flex items-center gap-1.5">
                    <Car className="w-4 h-4" />
                    3rd Prize: {selectedCard.megaPrizes.thirdPrizeVehicle.variant}
                  </span>
                </div>
                <div className="space-y-1.5 text-[11px]">
                  <p className="text-slate-200 font-semibold">
                    Condition: {selectedCard.megaPrizes.thirdPrizeVehicle.condition}
                  </p>
                  <p className="text-slate-400">
                    Mileage: {selectedCard.megaPrizes.thirdPrizeVehicle.estimatedMileage}
                  </p>
                  <p className="text-slate-400">
                    Inspection: {selectedCard.megaPrizes.thirdPrizeVehicle.inspectionStatus}
                  </p>
                  <p className="text-slate-400">
                    VIN: {selectedCard.megaPrizes.thirdPrizeVehicle.vin}
                  </p>
                  <p className="text-amber-300 font-bold tabular-nums">
                    Verified Appraisal:{' '}
                    {selectedCard.megaPrizes.thirdPrizeVehicle.estimatedLocalValue.formatted} (
                    {selectedCard.megaPrizes.thirdPrizeVehicle.estimatedLocalValue.formattedCanonical})
                  </p>
                </div>
              </div>
            )}

            {/* Physical Prize & Item Specs for Car / Phone / Laptop / House / Custom Cards */}
            {selectedCard.cardType !== 'mega_jackpot' && selectedCard.prizeSpec && (selectedCard.prizeType !== 'cash' || selectedCard.prizeSpec.title || selectedCard.prizeSpec.description) && (
              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-amber-500/35 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-amber-400 flex items-center gap-1.5">
                    {(selectedCard.prizeSpec.prizeType || selectedCard.prizeType) === 'car' && (
                      <Car className="w-4 h-4 shrink-0" />
                    )}
                    Featured Prize · {selectedCard.prizeSpec.title || selectedCard.title}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 text-[10px] font-extrabold uppercase text-amber-300 shrink-0">
                    {selectedCard.prizeSpec.prizeType || selectedCard.prizeType || 'prize'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-300">
                  {selectedCard.prizeSpec.brand && (
                    <p>
                      <span className="text-slate-400">Brand:</span> {selectedCard.prizeSpec.brand}
                    </p>
                  )}
                  {selectedCard.prizeSpec.model && (
                    <p>
                      <span className="text-slate-400">Model:</span> {selectedCard.prizeSpec.model}
                    </p>
                  )}
                  {selectedCard.prizeSpec.year && (
                    <p>
                      <span className="text-slate-400">Year:</span> {selectedCard.prizeSpec.year}
                    </p>
                  )}
                  {selectedCard.prizeSpec.trim && (
                    <p>
                      <span className="text-slate-400">Trim:</span> {selectedCard.prizeSpec.trim}
                    </p>
                  )}
                  {selectedCard.prizeSpec.color && (
                    <p>
                      <span className="text-slate-400">Color:</span> {selectedCard.prizeSpec.color}
                    </p>
                  )}
                  {selectedCard.prizeSpec.condition && (
                    <p>
                      <span className="text-slate-400">Condition:</span> {selectedCard.prizeSpec.condition}
                    </p>
                  )}
                  {selectedCard.prizeSpec.mileage && (
                    <p>
                      <span className="text-slate-400">Mileage:</span> {selectedCard.prizeSpec.mileage}
                    </p>
                  )}
                  {selectedCard.prizeSpec.inspectionStatus && (
                    <p>
                      <span className="text-slate-400">Inspection:</span> {selectedCard.prizeSpec.inspectionStatus}
                    </p>
                  )}
                </div>
                {selectedCard.prizeSpec.vin && (
                  <p className="text-[11px] text-slate-400">VIN: {selectedCard.prizeSpec.vin}</p>
                )}
                {selectedCard.prizeSpec.specs && (
                  <p className="text-[11px] text-slate-300">
                    <span className="text-slate-400">Details:</span> {selectedCard.prizeSpec.specs}
                  </p>
                )}
                {Number(selectedCard.prizeSpec.estimatedValueNgn) > 0 && (
                  <p className="text-xs text-amber-300 font-extrabold tabular-nums">
                    Estimated Value: ₦{Number(selectedCard.prizeSpec.estimatedValueNgn).toLocaleString()}
                  </p>
                )}
                {selectedCard.prizeSpec.description && (
                  <p className="text-[11px] text-slate-300 leading-snug pt-0.5">
                    {selectedCard.prizeSpec.description}
                  </p>
                )}
              </div>
            )}

            {selectedCard.lastCompletedDraw && (
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                      Last Draw Winner · Round #{selectedCard.lastCompletedDraw.roundNumber}
                    </p>
                    <p className="text-xs font-bold text-white truncate">
                      #{selectedCard.lastCompletedDraw.winningNumber}{' '}
                      {selectedCard.lastCompletedDraw.winningSymbol} ·{' '}
                      {selectedCard.lastCompletedDraw.winnerUsername}
                    </p>
                  </div>
                  <span className="text-xs font-extrabold text-emerald-400 tabular-nums shrink-0">
                    +
                    {selectedCard.lastCompletedDraw.payoutDisplay?.formatted ||
                      `${selectedCard.lastCompletedDraw.payoutAmount}`}
                  </span>
                </div>
                {selectedCard.lastCompletedDraw.awards &&
                  selectedCard.lastCompletedDraw.awards.length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-emerald-500/20">
                      {selectedCard.lastCompletedDraw.awards.map((aw) => (
                        <p key={aw.rank} className="text-[11px] text-slate-200">
                          {aw.rank === 1 ? '🥇' : aw.rank === 2 ? '🥈' : '🏆'} #{aw.winningNumber}{' '}
                          {aw.winnerUsername} —{' '}
                          {aw.prizeType === 'vehicle'
                            ? `${aw.vehicleModel} (${aw.claimStatus})`
                            : aw.cashDisplay?.formatted}
                        </p>
                      ))}
                    </div>
                  )}
              </div>
            )}

            {/* User-only view of their own purchased numbers */}
            <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-200">
                  Your Purchased Numbers ({selectedCard.myNumbers?.length || 0})
                </h4>
                <span className="text-[10px] text-slate-400">Private to you</span>
              </div>
              {!user ? (
                <p className="text-[11px] text-slate-400">
                  Log in to purchase numbers and track your tickets.
                </p>
              ) : !selectedCard.myNumbers || selectedCard.myNumbers.length === 0 ? (
                <p className="text-[11px] text-slate-400">
                  No purchased numbers in Round #{selectedCard.roundNumber} yet.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {selectedCard.myNumbers.map((item) => (
                    <div
                      key={item.slotNumber}
                      className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center gap-1.5"
                    >
                      {item.symbol && <span className="text-base leading-none">{item.symbol}</span>}
                      <span className="text-xs font-extrabold text-amber-300 tabular-nums">
                        #{item.slotNumber.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {!paginated ? (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-bold text-slate-300">
                    Numbers 1–{selectedCard.totalSlots} ({selectedCard.filledSlots} Purchased ·{' '}
                    {selectedCard.reservedCount || 0} Reserved)
                  </h4>
                  <span className="text-[10px] text-slate-500">Tap Buy to reserve</span>
                </div>
                <div className="flex flex-wrap gap-3 text-[10px] text-slate-400 mb-2">
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" /> Available
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-sky-400" /> Reserved by you
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-orange-400" /> Reserved
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-amber-400" /> Purchased
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {selectedCard.slots.map((slot) => {
                    const slotStatus =
                      slot.status ||
                      (slot.isReservedByMe
                        ? 'reserved_by_you'
                        : slot.isReserved
                          ? 'reserved'
                          : slot.isTaken
                            ? 'purchased'
                            : 'available');
                    const symbol = slot.symbol || getSymbolForNumber(slot.slotNumber);
                    return (
                      <div
                        key={slot.slotNumber}
                        className={`p-2 rounded-xl border text-center flex flex-col items-center justify-between min-h-[76px] ${
                          slotStatus === 'reserved_by_you'
                            ? 'bg-sky-500/15 border-sky-400/70'
                            : slotStatus === 'reserved'
                              ? 'bg-orange-500/10 border-orange-500/35 opacity-75'
                              : slotStatus === 'purchased' && slot.isMine
                                ? 'bg-amber-500/15 border-amber-500/60'
                                : slotStatus === 'purchased'
                                  ? 'bg-[#181D29] border-[#232A3B] opacity-55'
                                  : 'bg-[#11151E] border-[#232A3B]'
                        }`}
                      >
                        <span
                          className={`text-[10px] font-bold tabular-nums self-start ${
                            slotStatus === 'reserved_by_you'
                              ? 'text-sky-300'
                              : slotStatus === 'purchased' && slot.isMine
                                ? 'text-amber-300'
                                : 'text-slate-400'
                          }`}
                        >
                          {slot.slotNumber}
                        </span>
                        <div className="text-2xl leading-none my-1">{symbol}</div>
                        <span
                          className={`text-[9px] font-bold ${
                            slotStatus === 'reserved_by_you'
                              ? 'text-sky-300'
                              : slotStatus === 'reserved'
                                ? 'text-orange-300'
                                : slotStatus === 'purchased' && slot.isMine
                                  ? 'text-amber-300'
                                  : slotStatus === 'purchased'
                                    ? 'text-slate-500'
                                    : 'text-emerald-400'
                          }`}
                        >
                          {slotStatus === 'reserved_by_you'
                            ? 'Your Hold'
                            : slotStatus === 'reserved'
                              ? 'Reserved'
                              : slotStatus === 'purchased' && slot.isMine
                                ? 'Yours'
                                : slotStatus === 'purchased'
                                  ? 'Purchased'
                                  : 'Available'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-200">
                    Numbers Grid (1–{selectedCard.totalSlots.toLocaleString()} · 100/page)
                  </h4>
                  <span className="text-[10px] text-amber-400 font-semibold tabular-nums">
                    Page {(megaPageData?.page || megaPage).toLocaleString()} of{' '}
                    {totalPagesDyn.toLocaleString()}
                  </span>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setMegaActiveSearch(megaSearchInput.trim());
                  }}
                  className="flex gap-1.5"
                >
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                    <input
                      value={megaSearchInput}
                      onChange={(e) => setMegaSearchInput(e.target.value)}
                      placeholder="Search # or range (e.g. 500 or 100-199)"
                      className="w-full min-h-[38px] pl-8 pr-3 rounded-xl bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[38px] px-3 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold"
                  >
                    Search
                  </button>
                  {megaActiveSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setMegaSearchInput('');
                        setMegaActiveSearch('');
                      }}
                      className="min-h-[38px] px-2.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-[11px] font-bold text-slate-300"
                    >
                      Clear
                    </button>
                  )}
                </form>

                {/* Filter tabs in Detail */}
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#11151E] border border-[#232A3B]">
                  {(['all', 'available', 'mine'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => {
                        setSlotFilter(tab);
                        setMegaPage(1);
                        setMegaJumpInput('1');
                      }}
                      className={`min-h-[32px] rounded-lg text-[11px] font-semibold ${
                        slotFilter === tab
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {tab === 'all'
                        ? `All 1–${selectedCard.totalSlots.toLocaleString()}`
                        : tab === 'available'
                          ? 'Available'
                          : 'My Picks'}
                    </button>
                  ))}
                </div>

                {/* Top Pagination Bar */}
                <div className="p-2.5 rounded-xl bg-[#11151E] border border-[#232A3B] space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <button
                      type="button"
                      disabled={megaPage <= 1 || megaLoading}
                      onClick={() => {
                        const prevPage = Math.max(1, megaPage - 1);
                        setMegaSearchInput('');
                        setMegaActiveSearch('');
                        setMegaPage(prevPage);
                        setMegaJumpInput(String(prevPage));
                      }}
                      className="min-h-[32px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-slate-200 font-bold disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Prev
                    </button>
                    <span className="font-bold text-amber-300 tabular-nums text-center">
                      Page {(megaPageData?.page || megaPage).toLocaleString()} of{' '}
                      {totalPagesDyn.toLocaleString()}
                    </span>
                    <button
                      type="button"
                      disabled={megaLoading || megaPage >= totalPagesDyn}
                      onClick={() => {
                        const nextPage = Math.min(totalPagesDyn, megaPage + 1);
                        setMegaSearchInput('');
                        setMegaActiveSearch('');
                        setMegaPage(nextPage);
                        setMegaJumpInput(String(nextPage));
                      }}
                      className="min-h-[32px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-slate-200 font-bold disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      Next
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const parsed = Math.max(1, Math.min(totalPagesDyn, Math.trunc(Number(megaJumpInput) || 1)));
                      setMegaSearchInput('');
                      setMegaActiveSearch('');
                      setMegaPage(parsed);
                      setMegaJumpInput(String(parsed));
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <span className="text-[10px] text-slate-400 shrink-0">Jump to Page:</span>
                    <input
                      type="number"
                      min={1}
                      max={totalPagesDyn}
                      value={megaJumpInput}
                      onChange={(e) => setMegaJumpInput(e.target.value)}
                      placeholder={`1-${totalPagesDyn}`}
                      className="flex-1 min-h-[32px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs tabular-nums"
                    />
                    <button
                      type="submit"
                      className="min-h-[32px] px-3 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-bold"
                    >
                      Go
                    </button>
                  </form>
                </div>

                {megaLoading ? (
                  <p className="text-xs text-slate-400 py-8 text-center">
                    Loading numbers for Page {megaPage.toLocaleString()}...
                  </p>
                ) : (megaPageData?.items || []).length === 0 ? (
                  <p className="text-xs text-slate-400 py-8 text-center">
                    No numbers matched filter/search on this page.
                  </p>
                ) : (
                  <div className="grid grid-cols-4 gap-2">
                    {(megaPageData?.items || []).map((slot: CardSlot) => {
                      const slotStatus =
                        slot.status ||
                        (slot.isReservedByMe
                          ? 'reserved_by_you'
                          : slot.isReserved
                            ? 'reserved'
                            : slot.isTaken
                              ? 'purchased'
                              : 'available');
                      const isHighlighted = megaPageData?.highlightedNumber === slot.slotNumber;
                      const picked = selectedSlots.includes(slot.slotNumber);
                      const blocked = slotStatus === 'reserved' || slotStatus === 'purchased' || cardFullOrOpening;
                      const symbol = slot.symbol || getSymbolForNumber(slot.slotNumber);
                      return (
                        <button
                          key={slot.slotNumber}
                          type="button"
                          disabled={blocked || !realMoneyAllowed}
                          onClick={() =>
                            setSelectedSlots((prev) =>
                              picked
                                ? prev.filter((n) => n !== slot.slotNumber)
                                : [...prev, slot.slotNumber]
                            )
                          }
                          className={`min-h-[76px] p-2 rounded-xl border flex flex-col items-center justify-between transition-colors ${
                            isHighlighted ? 'ring-2 ring-amber-400 border-amber-400 ' : ''
                          }${
                            picked
                              ? 'bg-amber-500 border-amber-400 text-slate-950'
                              : slotStatus === 'reserved_by_you'
                                ? 'bg-sky-500/15 border-sky-400/70 text-sky-300'
                                : slotStatus === 'reserved'
                                  ? 'bg-orange-500/10 border-orange-500/35 text-orange-300 opacity-70 cursor-not-allowed'
                                  : slotStatus === 'purchased' && slot.isMine
                                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-300 cursor-not-allowed'
                                    : slotStatus === 'purchased'
                                      ? 'bg-[#181D29] border-[#232A3B] text-slate-600 opacity-50 cursor-not-allowed'
                                      : 'bg-[#11151E] border-[#232A3B] text-white hover:border-amber-500/50'
                          }`}
                        >
                          <span className="text-[10px] font-extrabold tabular-nums self-start">
                            #{slot.slotNumber.toLocaleString()}
                          </span>
                          <span className="text-xl leading-none">{symbol}</span>
                          <span className="text-[9px] font-bold">
                            {picked
                              ? 'Selected'
                              : slotStatus === 'reserved_by_you'
                                ? 'Your Hold'
                                : slotStatus === 'reserved'
                                  ? 'Reserved'
                                  : slotStatus === 'purchased' && slot.isMine
                                    ? 'Yours'
                                    : slotStatus === 'purchased'
                                      ? 'Purchased'
                                      : 'Available'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Bottom Pagination Bar */}
                <div className="p-2.5 rounded-xl bg-[#11151E] border border-[#232A3B] flex items-center justify-between gap-2 text-[11px]">
                  <button
                    type="button"
                    disabled={megaPage <= 1 || megaLoading}
                    onClick={() => {
                      const prevPage = Math.max(1, megaPage - 1);
                      setMegaSearchInput('');
                      setMegaActiveSearch('');
                      setMegaPage(prevPage);
                      setMegaJumpInput(String(prevPage));
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-slate-200 font-bold disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Prev
                  </button>
                  <span className="font-bold text-slate-300 tabular-nums text-center">
                    Page {(megaPageData?.page || megaPage).toLocaleString()} of{' '}
                    {totalPagesDyn.toLocaleString()}
                  </span>
                  <button
                    type="button"
                    disabled={megaLoading || megaPage >= totalPagesDyn}
                    onClick={() => {
                      const nextPage = Math.min(totalPagesDyn, megaPage + 1);
                      setMegaSearchInput('');
                      setMegaActiveSearch('');
                      setMegaPage(nextPage);
                      setMegaJumpInput(String(nextPage));
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-slate-200 font-bold disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2.5 pt-2">
              {!realMoneyAllowed && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200">
                  {activeComplianceStatus === 'unsupported'
                    ? `${activeCountryLabel} is not configured for real-money play yet. Browse in watch-only mode or change country in header.`
                    : `Ticket purchases are disabled in ${activeCountryLabel}. Switch country or use Chatroom / Watch mode.`}
                </div>
              )}
              <button
                disabled={!realMoneyAllowed || cardFullOrOpening}
                onClick={() =>
                  user ? onScreenChange('checkout') : onScreenChange('login')
                }
                className="w-full min-h-[48px] rounded-xl bg-amber-500 text-slate-950 font-bold text-sm disabled:opacity-40"
              >
                {cardFullOrOpening
                  ? 'Full · Opening in Chatroom'
                  : selectedSlots.length > 0
                    ? `Proceed to Checkout (${selectedSlots.length} selected)`
                    : `Buy Numbers (${selectedCard.entryPriceDisplay.formatted} / number)`}
              </button>
              <button
                onClick={() => openCardChatroom(selectedCard.id)}
                className="w-full min-h-[46px] rounded-xl bg-[#11151E] border border-[#232A3B] text-sm font-semibold flex items-center justify-center gap-2"
              >
                <MessageSquare className="w-4 h-4 text-amber-400" />
                Enter Card Chatroom
              </button>
            </div>
          </div>
          );
        })()}

        {/* 8. CHECKOUT (Quote Locking + Dynamic Providers + Standard & Mega Jackpot Picker) */}
        {activeScreen === 'checkout' && !selectedCard && (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm font-bold">Select a card first</p>
            <button
              type="button"
              onClick={() => onScreenChange('home')}
              className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold"
            >
              Browse Cards
            </button>
          </div>
        )}
        {activeScreen === 'checkout' && selectedCard && (() => {
          const checkoutPaginated = isPaginatedCard(selectedCard);
          const totalPagesDyn = Math.max(1, megaPageData?.totalPages ?? Math.ceil(Math.max(1, selectedCard.totalSlots) / 100));
          const checkoutImgs = getCardImages(selectedCard);
          const checkoutThumbUrl = checkoutImgs.find((img) => isImgValid(img.imageUrl))?.imageUrl || null;
          const cardFullOrOpening = selectedCard.status === 'opening' || selectedCard.filledSlots >= selectedCard.totalSlots;
          return (
          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  onClick={async () => {
                    if (lockedQuote) await handleReleaseReservations(selectedCard.id);
                    onScreenChange('detail');
                  }}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-[#11151E] flex items-center justify-center shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <h2 className="text-base font-bold truncate">
                    Pick Numbers (1–{selectedCard.totalSlots.toLocaleString()})
                  </h2>
                  <p className="text-[11px] text-slate-400 truncate">
                    {selectedCard.title} · {selectedCard.entryPriceDisplay.formatted}/slot · Round #
                    {selectedCard.roundNumber}
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-bold text-amber-400 flex items-center gap-1 shrink-0">
                <Lock className="w-3 h-3" /> Atomic Hold
              </span>
            </div>

            {(checkoutImgs.length > 0 || (selectedCard.prizeType && selectedCard.prizeType !== 'cash')) && (
              <div className="p-2.5 rounded-xl bg-[#11151E] border border-amber-500/35 flex items-center gap-3">
                {isImgValid(checkoutThumbUrl) ? (
                  <img
                    src={checkoutThumbUrl}
                    alt={selectedCard.prizeSpec?.title || selectedCard.title}
                    referrerPolicy="no-referrer"
                    onError={() => markImgBroken(checkoutThumbUrl)}
                    className="w-16 h-14 rounded-lg object-cover border border-[#232A3B] shrink-0"
                  />
                ) : (
                  <div className="w-14 h-12 rounded-lg bg-[#181D29] border border-[#232A3B] flex items-center justify-center text-xl shrink-0">
                    {(selectedCard.prizeSpec?.prizeType || selectedCard.prizeType) === 'car' ? '🚗' : selectedCard.emoji || '🎁'}
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-extrabold uppercase shrink-0">
                      {selectedCard.prizeSpec?.prizeType || selectedCard.prizeType || 'Prize'}
                    </span>
                    <p className="text-xs font-bold text-white truncate">
                      {selectedCard.prizeSpec?.title || selectedCard.title}
                    </p>
                  </div>
                  <p className="text-[10px] text-slate-300 truncate">
                    {[
                      selectedCard.prizeSpec?.year,
                      selectedCard.prizeSpec?.brand,
                      selectedCard.prizeSpec?.model,
                      selectedCard.prizeSpec?.trim,
                      selectedCard.prizeSpec?.color,
                    ]
                      .filter(Boolean)
                      .join(' · ') ||
                      [selectedCard.prizeSpec?.condition, selectedCard.prizeSpec?.specs]
                        .filter(Boolean)
                        .join(' · ') ||
                      `${selectedCard.filledSlots.toLocaleString()}/${selectedCard.totalSlots.toLocaleString()} slots filled`}
                  </p>
                  {(selectedCard.prizeSpec?.condition || selectedCard.prizeSpec?.mileage || Number(selectedCard.prizeSpec?.estimatedValueNgn) > 0) && (
                    <p className="text-[10px] text-amber-300 truncate">
                      {[
                        selectedCard.prizeSpec?.condition,
                        selectedCard.prizeSpec?.mileage,
                        Number(selectedCard.prizeSpec?.estimatedValueNgn) > 0
                          ? `Est. ₦${Number(selectedCard.prizeSpec?.estimatedValueNgn).toLocaleString()}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
              </div>
            )}

            {!realMoneyAllowed && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200">
                {activeComplianceStatus === 'unsupported'
                  ? `Unsupported country (${activeCountryLabel}): real-money checkout is unavailable. Change country in header or browse in watch-only mode.`
                  : `Real-money checkout is blocked for ${activeCountryLabel}. Change country in header or browse in watch-only mode.`}
              </div>
            )}

            {/* Pending External Payment Intent Authorization Card (Pending -> Confirmed -> Purchased) */}
            {pendingCheckoutIntent && (
              <div className="p-4 rounded-2xl bg-[#11151E] border border-amber-500/60 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-amber-400 uppercase tracking-wider">
                    Payment Authorization Pending
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {pendingCheckoutIntent.reference}
                  </span>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  {pendingCheckoutIntent.instructions ||
                    `Complete authorization with ${pendingCheckoutIntent.providerName || pendingCheckoutIntent.provider}. Your numbers remain locked during confirmation.`}
                </p>
                {pendingCheckoutIntent.checkoutUrl && (
                  <a
                    href={pendingCheckoutIntent.checkoutUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block w-full text-center py-2.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
                  >
                    Open Live Checkout
                  </a>
                )}
                <div className="p-2.5 rounded-xl bg-[#0D1017] border border-[#232A3B] text-[11px] flex items-center justify-between">
                  <span className="text-slate-400">
                    Numbers: {(pendingCheckoutIntent.slotNumbers || []).map((n) => `#${n}`).join(', ')}
                  </span>
                  <span className="font-bold text-white tabular-nums">
                    {pendingCheckoutIntent.displayCurrency}{' '}
                    {pendingCheckoutIntent.displayAmount.toLocaleString()}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={intentConfirming}
                    onClick={() =>
                      handlePaymentIntentOutcome(
                        pendingCheckoutIntent.intentId,
                        'confirm',
                        'checkout'
                      )
                    }
                    className="min-h-[42px] rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs disabled:opacity-50"
                  >
                    {intentConfirming ? 'Checking...' : 'Confirm Payment'}
                  </button>
                  <button
                    type="button"
                    disabled={intentConfirming}
                    onClick={() =>
                      handlePaymentIntentOutcome(
                        pendingCheckoutIntent.intentId,
                        'cancel',
                        'checkout'
                      )
                    }
                    className="min-h-[42px] rounded-xl bg-[#181D29] border border-red-500/40 text-red-300 font-bold text-xs flex items-center justify-center gap-1"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Cancel & Release
                  </button>
                </div>
              </div>
            )}

            {/* Search & Pagination Controls for all paginated cards (>200 slots or Mega) */}
            {checkoutPaginated && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setMegaActiveSearch(megaSearchInput.trim());
                }}
                className="flex gap-1.5"
              >
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3.5" />
                  <input
                    value={megaSearchInput}
                    onChange={(e) => setMegaSearchInput(e.target.value)}
                    placeholder="Search # or range (e.g. 500 or 100-199)"
                    className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[42px] px-3.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold"
                >
                  Search
                </button>
                {megaActiveSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setMegaSearchInput('');
                      setMegaActiveSearch('');
                    }}
                    className="min-h-[42px] px-3 rounded-xl bg-[#181D29] border border-[#232A3B] text-xs font-bold text-slate-300"
                  >
                    Clear
                  </button>
                )}
              </form>
            )}

            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#11151E] border border-[#232A3B]">
              {(['all', 'available', 'mine'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setSlotFilter(tab);
                    setMegaPage(1);
                    setMegaJumpInput('1');
                  }}
                  className={`min-h-[34px] rounded-lg text-[11px] font-semibold ${
                    slotFilter === tab
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab === 'all'
                    ? `All 1–${selectedCard.totalSlots.toLocaleString()}`
                    : tab === 'available'
                      ? 'Available'
                      : 'My Picks'}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-3 text-[10px] text-slate-400">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400" /> Available
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-sky-400" /> Reserved by you
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-orange-400" /> Reserved
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-400" /> Purchased
              </span>
            </div>

            {checkoutPaginated ? (
              <div className="space-y-2.5">
                {/* Top Pagination & Jump to Page Controls */}
                <div className="p-2.5 rounded-xl bg-[#11151E] border border-[#232A3B] space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <button
                      type="button"
                      disabled={megaPage <= 1 || megaLoading}
                      onClick={() => {
                        const prevPage = Math.max(1, megaPage - 1);
                        setMegaSearchInput('');
                        setMegaActiveSearch('');
                        setMegaPage(prevPage);
                        setMegaJumpInput(String(prevPage));
                      }}
                      className="min-h-[32px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-slate-200 font-bold disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Prev
                    </button>
                    <span className="font-bold text-amber-300 tabular-nums text-center">
                      Page {(megaPageData?.page || megaPage).toLocaleString()} of{' '}
                      {totalPagesDyn.toLocaleString()}
                    </span>
                    <button
                      type="button"
                      disabled={megaLoading || megaPage >= totalPagesDyn}
                      onClick={() => {
                        const nextPage = Math.min(totalPagesDyn, megaPage + 1);
                        setMegaSearchInput('');
                        setMegaActiveSearch('');
                        setMegaPage(nextPage);
                        setMegaJumpInput(String(nextPage));
                      }}
                      className="min-h-[32px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-slate-200 font-bold disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      Next
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const parsed = Math.max(1, Math.min(totalPagesDyn, Math.trunc(Number(megaJumpInput) || 1)));
                      setMegaSearchInput('');
                      setMegaActiveSearch('');
                      setMegaPage(parsed);
                      setMegaJumpInput(String(parsed));
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <span className="text-[10px] text-slate-400 shrink-0">Jump to Page:</span>
                    <input
                      type="number"
                      min={1}
                      max={totalPagesDyn}
                      value={megaJumpInput}
                      onChange={(e) => setMegaJumpInput(e.target.value)}
                      placeholder={`1-${totalPagesDyn}`}
                      className="flex-1 min-h-[32px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs tabular-nums"
                    />
                    <button
                      type="submit"
                      className="min-h-[32px] px-3 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-bold"
                    >
                      Go
                    </button>
                  </form>
                </div>

                {megaLoading ? (
                  <p className="text-xs text-slate-400 py-8 text-center">
                    Loading numbers...
                  </p>
                ) : (megaPageData?.items || []).length === 0 ? (
                  <p className="text-xs text-slate-400 py-8 text-center">
                    No numbers matched your filter/search on this page.
                  </p>
                ) : (
                  <div className="grid grid-cols-4 gap-2">
                    {(megaPageData?.items || []).map((slot: CardSlot) => {
                      const slotStatus =
                        slot.status ||
                        (slot.isReservedByMe
                          ? 'reserved_by_you'
                          : slot.isReserved
                            ? 'reserved'
                            : slot.isTaken
                              ? 'purchased'
                              : 'available');
                      const isHighlighted = megaPageData?.highlightedNumber === slot.slotNumber;
                      const blocked = slotStatus === 'reserved' || slotStatus === 'purchased' || cardFullOrOpening;
                      const picked = selectedSlots.includes(slot.slotNumber);
                      const symbol = slot.symbol || getSymbolForNumber(slot.slotNumber);
                      return (
                        <button
                          key={slot.slotNumber}
                          type="button"
                          disabled={blocked}
                          onClick={() =>
                            setSelectedSlots((prev) =>
                              picked
                                ? prev.filter((n) => n !== slot.slotNumber)
                                : [...prev, slot.slotNumber]
                            )
                          }
                          className={`min-h-[76px] p-2 rounded-xl border flex flex-col items-center justify-between transition-colors ${
                            isHighlighted ? 'ring-2 ring-amber-400 border-amber-400 ' : ''
                          }${
                            picked
                              ? 'bg-amber-500 border-amber-400 text-slate-950'
                              : slotStatus === 'reserved_by_you'
                                ? 'bg-sky-500/15 border-sky-400/70 text-sky-300'
                                : slotStatus === 'reserved'
                                  ? 'bg-orange-500/10 border-orange-500/35 text-orange-300 opacity-70 cursor-not-allowed'
                                  : slotStatus === 'purchased' && slot.isMine
                                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-300 cursor-not-allowed'
                                    : slotStatus === 'purchased'
                                      ? 'bg-[#181D29] border-[#232A3B] text-slate-600 opacity-50 cursor-not-allowed'
                                      : 'bg-[#11151E] border-[#232A3B] text-white hover:border-amber-500/50'
                          }`}
                        >
                          <span className="text-[10px] font-extrabold tabular-nums self-start">
                            #{slot.slotNumber.toLocaleString()}
                          </span>
                          <span className="text-xl leading-none">{symbol}</span>
                          <span className="text-[9px] font-bold">
                            {picked
                              ? 'Selected'
                              : slotStatus === 'reserved_by_you'
                                ? 'Your Hold'
                                : slotStatus === 'reserved'
                                  ? 'Reserved'
                                  : slotStatus === 'purchased' && slot.isMine
                                    ? 'Yours'
                                    : slotStatus === 'purchased'
                                      ? 'Purchased'
                                      : 'Available'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Bottom Pagination Bar */}
                <div className="p-2.5 rounded-xl bg-[#11151E] border border-[#232A3B] flex items-center justify-between gap-2 text-[11px]">
                  <button
                    type="button"
                    disabled={megaPage <= 1 || megaLoading}
                    onClick={() => {
                      const prevPage = Math.max(1, megaPage - 1);
                      setMegaSearchInput('');
                      setMegaActiveSearch('');
                      setMegaPage(prevPage);
                      setMegaJumpInput(String(prevPage));
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-slate-200 font-bold disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Prev
                  </button>
                  <span className="font-bold text-slate-300 tabular-nums text-center">
                    Page {(megaPageData?.page || megaPage).toLocaleString()} of{' '}
                    {totalPagesDyn.toLocaleString()}
                  </span>
                  <button
                    type="button"
                    disabled={megaLoading || megaPage >= totalPagesDyn}
                    onClick={() => {
                      const nextPage = Math.min(totalPagesDyn, megaPage + 1);
                      setMegaSearchInput('');
                      setMegaActiveSearch('');
                      setMegaPage(nextPage);
                      setMegaJumpInput(String(nextPage));
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-slate-200 font-bold disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {selectedCard.slots
                  .filter((slot) => {
                    const slotStatus =
                      slot.status ||
                      (slot.isReservedByMe
                        ? 'reserved_by_you'
                        : slot.isReserved
                          ? 'reserved'
                          : slot.isTaken
                            ? 'purchased'
                            : 'available');
                    if (slotFilter === 'available') return slotStatus === 'available';
                    if (slotFilter === 'mine') {
                      return slot.isMine || slotStatus === 'reserved_by_you';
                    }
                    return true;
                  })
                  .map((slot) => {
                    const slotStatus =
                      slot.status ||
                      (slot.isReservedByMe
                        ? 'reserved_by_you'
                        : slot.isReserved
                          ? 'reserved'
                          : slot.isTaken
                            ? 'purchased'
                            : 'available');
                    const blocked = slotStatus === 'reserved' || slotStatus === 'purchased';
                    const picked = selectedSlots.includes(slot.slotNumber);
                    const symbol = slot.symbol || getSymbolForNumber(slot.slotNumber);
                    return (
                      <button
                        key={slot.slotNumber}
                        type="button"
                        disabled={blocked}
                        onClick={() =>
                          setSelectedSlots((prev) =>
                            picked
                              ? prev.filter((n) => n !== slot.slotNumber)
                              : [...prev, slot.slotNumber]
                          )
                        }
                        className={`min-h-[76px] p-2 rounded-xl border flex flex-col items-center justify-between transition-colors ${
                          picked
                            ? 'bg-amber-500 border-amber-400 text-slate-950'
                            : slotStatus === 'reserved_by_you'
                              ? 'bg-sky-500/15 border-sky-400/70 text-sky-300'
                              : slotStatus === 'reserved'
                                ? 'bg-orange-500/10 border-orange-500/35 text-orange-300 opacity-70 cursor-not-allowed'
                                : slotStatus === 'purchased' && slot.isMine
                                  ? 'bg-amber-500/15 border-amber-500/50 text-amber-300 cursor-not-allowed'
                                  : slotStatus === 'purchased'
                                    ? 'bg-[#181D29] border-[#232A3B] text-slate-600 opacity-50 cursor-not-allowed'
                                    : 'bg-[#11151E] border-[#232A3B] text-white hover:border-amber-500/50'
                        }`}
                      >
                        <span className="text-[10px] font-extrabold tabular-nums self-start">
                          {slot.slotNumber}
                        </span>
                        <span className="text-2xl leading-none">{symbol}</span>
                        <span className="text-[9px] font-bold">
                          {picked
                            ? 'Selected'
                            : slotStatus === 'reserved_by_you'
                              ? 'Your Hold'
                              : slotStatus === 'reserved'
                                ? 'Reserved'
                                : slotStatus === 'purchased' && slot.isMine
                                  ? 'Yours'
                                  : slotStatus === 'purchased'
                                    ? 'Purchased'
                                    : 'Available'}
                        </span>
                      </button>
                    );
                  })}
              </div>
            )}

            {/* Locked Quote & Payment Provider Checkout Summary */}
            <div className="p-4 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Wallet Balance</span>
                <span className="tabular-nums text-white font-semibold">
                  {wallet?.formattedBalance ||
                    `${activeCountryOption?.currencySymbol || '₦'}0.00`}
                </span>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Payment Provider (Dynamic Backend Registry)
                </label>
                <select
                  value={selectedPaymentProvider}
                  onChange={(e) => setSelectedPaymentProvider(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#181D29] border border-[#232A3B] text-xs font-semibold"
                >
                  {(platformConfig?.paymentProviders || [])
                    .filter((p) => p.supportsDirectCheckout)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {p.subtitle}
                      </option>
                    ))}
                </select>
              </div>

              {selectedSlots.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedSlots
                    .slice()
                    .sort((a, b) => a - b)
                    .map((n) => (
                      <span
                        key={n}
                        className="px-2 py-0.5 rounded-md bg-[#181D29] text-[11px] font-bold text-amber-300"
                      >
                        #{n.toLocaleString()} {getSymbolForNumber(n)}
                      </span>
                    ))}
                </div>
              )}

              {lockedQuote ? (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between font-bold text-emerald-300">
                    <span className="flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Numbers Reserved & Quote Locked
                    </span>
                    <span className="tabular-nums">{lockedQuote.formattedLockedTotal}</span>
                  </div>
                  <p className="text-[11px] text-slate-300 tabular-nums">
                    Canonical: ₦{lockedQuote.canonicalGrossNgn.toLocaleString()} · Commission (
                    {lockedQuote.commissionPercent}%):{' '}
                    {lockedQuote.platformDeductionDisplay.formatted}
                  </p>
                  <div className="flex items-center justify-between text-[10px] text-slate-300">
                    <span className="flex items-center gap-1 font-mono text-amber-300">
                      <Clock className="w-3 h-3" />
                      Expires in {Math.floor(reservationRemainingSec / 60)}:
                      {String(reservationRemainingSec % 60).padStart(2, '0')}
                    </span>
                    <button
                      type="button"
                      disabled={releasingHold}
                      onClick={() => handleReleaseReservations(selectedCard.id)}
                      className="text-red-300 font-bold hover:underline"
                    >
                      {releasingHold ? 'Releasing...' : 'Cancel & Release'}
                    </button>
                  </div>
                </div>
              ) : (
                selectedSlots.length > 0 && (
                  <button
                    type="button"
                    disabled={quoteLocking || !realMoneyAllowed}
                    onClick={() => handleLockCheckoutQuote()}
                    className="w-full min-h-[40px] rounded-xl bg-[#181D29] border border-amber-500/40 text-amber-400 text-xs font-bold disabled:opacity-40"
                  >
                    {quoteLocking
                      ? 'Reserving Numbers Atomically...'
                      : `Reserve Numbers & Lock Quote (${Math.round((platformConfig?.reservationTimeoutSec || 600) / 60)}m)`}
                  </button>
                )
              )}

              <button
                disabled={
                  selectedSlots.length === 0 ||
                  checkoutSubmitting ||
                  !realMoneyAllowed ||
                  Boolean(pendingCheckoutIntent)
                }
                onClick={handlePurchaseSlots}
                className="w-full min-h-[48px] rounded-xl bg-amber-500 text-slate-950 font-bold text-sm disabled:opacity-40"
              >
                {checkoutSubmitting
                  ? 'Settling via FD53...'
                  : lockedQuote
                    ? `Confirm & Pay ${lockedQuote.formattedLockedTotal}`
                    : `Reserve & Buy ${selectedSlots.length} Number(s)`}
              </button>
            </div>
          </div>
          );
        })()}

        {/* 9. WALLET */}
        {activeScreen === 'wallet' && (
          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-extrabold">Wallet</h2>
              <button
                type="button"
                onClick={() => setShowLocaleModal(true)}
                className="text-xs font-bold text-amber-400 flex items-center gap-1"
              >
                <Globe className="w-3.5 h-3.5" />
                {activeCurrencyCode}
              </button>
            </div>
            <div className="p-5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-4">
              <div>
                <p className="text-xs text-slate-400">Available Balance</p>
                <p className="text-3xl font-extrabold tabular-nums mt-1">
                  {wallet?.formattedBalance ||
                    `${activeCountryOption?.currencySymbol || '₦'}0.00`}{' '}
                  <span className="text-xs font-semibold text-slate-400">
                    {wallet?.currency || activeCurrencyCode}
                  </span>
                </p>
                {wallet && (
                  <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                    Canonical NGN Ledger: ₦
                    {wallet.canonicalBalanceNgn.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                    })}
                    {wallet.fxFetchedAt
                      ? ` · FX ${new Date(wallet.fxFetchedAt).toLocaleTimeString()}`
                      : ''}
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() =>
                    user ? onScreenChange('deposit') : onScreenChange('login')
                  }
                  className="min-h-[44px] rounded-xl bg-amber-500 text-slate-950 text-xs font-bold"
                >
                  Deposit
                </button>
                <button
                  onClick={() =>
                    user ? onScreenChange('withdraw') : onScreenChange('login')
                  }
                  className="min-h-[44px] rounded-xl bg-[#181D29] border border-[#232A3B] text-xs font-bold"
                >
                  Withdraw
                </button>
              </div>
            </div>

            <h3 className="text-sm font-bold pt-1">Transaction History</h3>
            {!wallet || wallet.transactions.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No transactions yet.
              </p>
            ) : (
              <div className="space-y-2">
                {wallet.transactions.map((tx) => {
                  const isCredit =
                    tx.type === 'deposit' ||
                    tx.type === 'payout' ||
                    tx.type === 'withdraw_reversal' ||
                    tx.type === 'refund' ||
                    tx.type === 'referral_bonus' ||
                    tx.type === 'referral_commission';
                  return (
                    <div
                      key={tx.id}
                      className="p-3 rounded-xl bg-[#11151E] border border-[#232A3B] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">
                          {tx.description}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {tx.isLegacyUsd ? 'Legacy USD (Preserved)' : tx.type} ·{' '}
                          {new Date(tx.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-bold tabular-nums shrink-0 ${
                          tx.isLegacyUsd
                            ? 'text-slate-400'
                            : isCredit
                              ? 'text-emerald-400'
                              : 'text-slate-200'
                        }`}
                      >
                        {tx.isLegacyUsd ? '' : isCredit ? '+' : '-'}
                        {tx.formattedAmount}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 10. DEPOSIT */}
        {activeScreen === 'deposit' && (() => {
          const allProviders = platformConfig?.paymentProviders || [];
          const depositProviders = allProviders.filter((p) => p.supportsDeposits && p.configured);
          const paystackProvider = allProviders.find((p) => p.id === 'paystack');
          const depositsEnabled = depositProviders.length > 0;
          const activeDepositRail =
            depositProviders.find((p) => p.id === depositMethod) || depositProviders[0] || paystackProvider;
          const selectValue = activeDepositRail?.id || depositMethod || 'paystack';
          return (
          <form onSubmit={handleDeposit} className="space-y-4 pt-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onScreenChange('wallet')}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-[#11151E] flex items-center justify-center"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h2 className="text-lg font-extrabold">Deposit ({activeCurrencyCode})</h2>
            </div>

            {!depositsEnabled && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200 space-y-1">
                <p className="font-bold">Real-Money Deposits Temporarily Disabled</p>
                <p>
                  {paystackProvider?.subtitle ||
                    'Deposits are temporarily unavailable until Paystack credentials and webhook verification are active.'}
                </p>
              </div>
            )}

            {!realMoneyAllowed && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200">
                {activeComplianceStatus === 'unsupported'
                  ? `Unsupported country (${activeCountryLabel}): real-money deposits are unavailable. Change country in header or browse in watch-only mode.`
                  : `Deposits are disabled in ${activeCountryLabel} until regulatory compliance is confirmed.`}
              </div>
            )}

            {pendingDepositIntent && (
              <div className="p-4 rounded-2xl bg-[#11151E] border border-amber-500/60 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-amber-400">
                    Awaiting Live Settlement
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {pendingDepositIntent.reference}
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  {pendingDepositIntent.instructions ||
                    `Complete your live ${pendingDepositIntent.providerName || 'payment'} of ${pendingDepositIntent.displayCurrency} ${pendingDepositIntent.displayAmount.toLocaleString()}.`}
                </p>
                {pendingDepositIntent.checkoutUrl && (
                  <a
                    href={pendingDepositIntent.checkoutUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block w-full text-center py-2.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
                  >
                    Open Live Paystack Checkout
                  </a>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={intentConfirming}
                    onClick={() =>
                      checkPendingDepositStatus(pendingDepositIntent.intentId, false)
                    }
                    className="min-h-[42px] rounded-xl bg-[#181D29] border border-emerald-500/40 text-emerald-300 font-bold text-xs"
                  >
                    {intentConfirming ? 'Checking...' : 'Refresh Deposit Status'}
                  </button>
                  <button
                    type="button"
                    disabled={intentConfirming}
                    onClick={() =>
                      handlePaymentIntentOutcome(
                        pendingDepositIntent.intentId,
                        'cancel',
                        'deposit'
                      )
                    }
                    className="min-h-[42px] rounded-xl bg-[#181D29] border border-red-500/40 text-red-300 font-bold text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">
                Amount ({activeCurrencyCode})
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                disabled={!depositsEnabled}
                value={depositAmount}
                onChange={(e) => {
                  setDepositAmount(e.target.value);
                  setDepositIdempotencyKey(generateIdempotencyKey('dep'));
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-base font-bold tabular-nums disabled:opacity-50"
              />
            </div>

            <div className="grid grid-cols-4 gap-2">
              {depositPresetsLocal.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  disabled={!depositsEnabled}
                  onClick={() => {
                    setDepositAmount(amt);
                    setDepositIdempotencyKey(generateIdempotencyKey('dep'));
                  }}
                  className="min-h-[40px] rounded-xl bg-[#11151E] border border-[#232A3B] text-xs font-bold tabular-nums hover:border-amber-500/50 disabled:opacity-50"
                >
                  {activeCountryOption?.currencySymbol}
                  {Number(amt).toLocaleString()}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">
                Payment Rail
              </label>
              <select
                value={selectValue}
                disabled={!depositsEnabled}
                onChange={(e) => {
                  setDepositMethod(e.target.value);
                  setDepositIdempotencyKey(generateIdempotencyKey('dep'));
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-sm disabled:opacity-50"
              >
                {depositProviders.length > 0 ? (
                  depositProviders.map((prov) => (
                    <option key={prov.id} value={prov.id}>
                      {prov.name}
                    </option>
                  ))
                ) : (
                  <option value="paystack">Paystack (Disabled)</option>
                )}
              </select>
            </div>

            <button
              type="submit"
              disabled={
                !depositsEnabled ||
                walletSubmitting ||
                !realMoneyAllowed ||
                Boolean(pendingDepositIntent)
              }
              className="w-full min-h-[48px] rounded-xl bg-amber-500 text-slate-950 font-bold text-sm disabled:opacity-40"
            >
              {!depositsEnabled
                ? 'Deposits Disabled Pending Server Integration'
                : walletSubmitting
                  ? 'Connecting...'
                  : 'Proceed to Paystack Deposit'}
            </button>
          </form>
          );
        })()}

        {/* 11. WITHDRAW */}
        {activeScreen === 'withdraw' && (() => {
          const paystackProvider = (platformConfig?.paymentProviders || []).find((p) => p.id === 'paystack');
          const withdrawalsBlocked = Boolean(withdrawBlockedMessage);
          const providerWithdrawalsEnabled = Boolean(
            (platformConfig?.paymentProviders || []).some((p) => p.supportsWithdrawals && p.configured)
          );
          const withdrawalsEnabled = providerWithdrawalsEnabled && !withdrawalsBlocked;
          return (
          <form onSubmit={handleWithdraw} className="space-y-4 pt-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onScreenChange('wallet')}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-[#11151E] flex items-center justify-center"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h2 className="text-lg font-extrabold">Withdraw ({activeCurrencyCode})</h2>
            </div>

            {withdrawalsBlocked && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200 space-y-1">
                <p className="font-bold">Withdrawals temporarily unavailable</p>
                <p>{withdrawBlockedMessage || PAYSTACK_WITHDRAWALS_UPGRADE_MESSAGE}</p>
              </div>
            )}

            {!withdrawalsEnabled && !withdrawalsBlocked && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200 space-y-1">
                <p className="font-bold">Real-Money Withdrawals Temporarily Disabled</p>
                <p>
                  {paystackProvider?.subtitle ||
                    'Withdrawals are disabled until Paystack Transfers, keys and signed webhook verification are active.'}
                </p>
              </div>
            )}

            {!realMoneyAllowed && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200">
                {activeComplianceStatus === 'unsupported'
                  ? `Unsupported country (${activeCountryLabel}): real-money withdrawals are unavailable.`
                  : `Withdrawals are disabled in ${activeCountryLabel} until local regulatory compliance is confirmed.`}
              </div>
            )}

            <p className="text-xs text-slate-400 tabular-nums">
              Available balance: {wallet?.formattedBalance || '₦0.00'}
            </p>

            {pendingWithdrawIntent && (
              <div className="p-4 rounded-2xl bg-[#11151E] border border-amber-500/60 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-amber-400">
                    Pending Withdrawal Settlement
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {pendingWithdrawIntent.reference}
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  {pendingWithdrawIntent.instructions ||
                    `Queued ${pendingWithdrawIntent.providerName || pendingWithdrawIntent.provider} payout of ${pendingWithdrawIntent.displayCurrency} ${pendingWithdrawIntent.displayAmount.toLocaleString()}.`}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={intentConfirming}
                    onClick={() =>
                      handlePaymentIntentOutcome(
                        pendingWithdrawIntent.intentId,
                        'confirm',
                        'withdraw'
                      )
                    }
                    className="min-h-[42px] rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs"
                  >
                    {intentConfirming ? 'Checking...' : 'Verify Paystack Transfer'}
                  </button>
                  <button
                    type="button"
                    disabled={intentConfirming}
                    onClick={() =>
                      handlePaymentIntentOutcome(
                        pendingWithdrawIntent.intentId,
                        'cancel',
                        'withdraw'
                      )
                    }
                    className="min-h-[42px] rounded-xl bg-[#181D29] border border-red-500/40 text-red-300 font-bold text-xs"
                  >
                    Cancel & Refund
                  </button>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">
                Bank
              </label>
              <PaystackBankSelect
                banks={withdrawBanks}
                value={withdrawBank}
                onChange={(bank) => {
                  setWithdrawBank(bank);
                  setWithdrawAccountNumber('');
                  setWithdrawAccountName('');
                  setAccountResolveState('idle');
                  setAccountResolveError(null);
                  setWithdrawIdempotencyKey(generateIdempotencyKey('wd'));
                }}
                disabled={!withdrawalsEnabled}
                loading={withdrawBanksLoading}
                error={withdrawBanksError}
                onRetry={() => setWithdrawBanksRefreshTick((tick) => tick + 1)}
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Nigerian banks supported by Paystack
              </p>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">
                Withdrawal amount ({activeCurrencyCode})
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                disabled={!withdrawalsEnabled}
                value={withdrawAmount}
                onChange={(e) => {
                  setWithdrawAmount(e.target.value);
                  setWithdrawIdempotencyKey(generateIdempotencyKey('wd'));
                }}
                placeholder="1000"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-base font-bold tabular-nums disabled:opacity-50"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">
                Account number
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                required
                minLength={10}
                maxLength={10}
                disabled={!withdrawalsEnabled || !withdrawBank}
                value={withdrawAccountNumber}
                onChange={(e) => {
                  setWithdrawAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10));
                  setWithdrawAccountName('');
                  setWithdrawIdempotencyKey(generateIdempotencyKey('wd'));
                }}
                placeholder="0123456789"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-base font-bold tabular-nums tracking-wider disabled:opacity-50"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                {withdrawBank
                  ? `Enter your 10-digit ${withdrawBank.name} account number`
                  : 'Select your bank first'}
              </p>
            </div>

            {accountResolveState === 'resolving' && (
              <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/35 text-[11px] text-blue-200">
                <p className="font-bold">Verifying account name…</p>
              </div>
            )}

            {accountResolveState === 'resolved' && withdrawAccountName && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-[11px] text-emerald-200">
                <p className="font-bold">Account name verified</p>
                <p className="uppercase tracking-wide">{withdrawAccountName}</p>
              </div>
            )}

            {accountResolveState === 'failed' && accountResolveError && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/35 text-[11px] text-red-200">
                <p>{accountResolveError}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={
                !withdrawalsEnabled ||
                walletSubmitting ||
                !realMoneyAllowed ||
                Boolean(pendingWithdrawIntent) ||
                !withdrawBank ||
                withdrawAccountNumber.length !== 10 ||
                accountResolveState === 'resolving' ||
                !withdrawAccountName
              }
              className="w-full min-h-[48px] rounded-xl bg-amber-500 text-slate-950 font-bold text-sm disabled:opacity-40"
            >
              {withdrawalsBlocked
                ? 'Withdrawals unavailable'
                : !withdrawalsEnabled
                  ? 'Withdrawals Disabled Pending Server Integration'
                  : walletSubmitting
                    ? 'Processing...'
                    : accountResolveState === 'resolving'
                      ? 'Verifying account...'
                      : !withdrawAccountName
                        ? 'Verify account to continue'
                        : 'Submit Withdrawal'}
            </button>
          </form>
          );
        })()}

        {/* 12. NOTIFICATIONS */}
        {activeScreen === 'notifications' && (
          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => onScreenChange('home')}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-[#11151E] flex items-center justify-center"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <h2 className="text-lg font-extrabold">Notifications</h2>
              </div>
              {notifications.length > 0 && (
                <button
                  onClick={async () => {
                    await apiRequest('/notifications/read-all', { method: 'POST' });
                    setNotifications((prev) =>
                      prev.map((n) => ({ ...n, isRead: true }))
                    );
                  }}
                  className="text-xs font-semibold text-amber-400"
                >
                  Mark read
                </button>
              )}
            </div>

            {/* Platform Announcements Section */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-amber-400">
                  Platform Announcements ({announcements.length})
                </h3>
                {unreadAnnouncementsCount > 0 && user && (
                  <button
                    type="button"
                    onClick={() => void handleMarkAllAnnouncementsRead()}
                    className="text-[11px] font-semibold text-amber-400"
                  >
                    Mark all read ({unreadAnnouncementsCount})
                  </button>
                )}
              </div>
              {announcements.length === 0 ? (
                <p className="text-[11px] text-slate-500 p-3 rounded-xl bg-[#11151E] border border-[#232A3B]">
                  No announcements right now.
                </p>
              ) : (
                <div className="space-y-2">
                  {announcements.map((ann) => {
                    const annId = ann.announcementId || ann.id;
                    const isUrgent = ann.priority === 'urgent';
                    const isImportant = ann.priority === 'important';
                    return (
                      <div
                        key={annId}
                        className={`p-3 rounded-xl border space-y-1.5 ${
                          isUrgent
                            ? 'bg-red-500/10 border-red-500/50'
                            : !ann.isRead
                              ? 'bg-[#11151E] border-amber-500/60'
                              : 'bg-[#11151E] border-[#232A3B]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase shrink-0 ${
                                isUrgent
                                  ? 'bg-red-500 text-white'
                                  : isImportant
                                    ? 'bg-amber-500 text-slate-950'
                                    : 'bg-[#181D29] text-slate-300'
                              }`}
                            >
                              {ann.priority || 'normal'}
                            </span>
                            {ann.pinned && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[9px] font-bold uppercase shrink-0">
                                Pinned
                              </span>
                            )}
                            <p className="text-xs font-bold text-white truncate">{ann.title}</p>
                          </div>
                          {!ann.isRead && user && (
                            <button
                              type="button"
                              onClick={() => void handleMarkAnnouncementRead(annId)}
                              className="text-[10px] font-bold text-amber-400 shrink-0"
                            >
                              Mark Read
                            </button>
                          )}
                        </div>
                        <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
                          {ann.body}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {new Date(ann.publishedAt || ann.createdAt).toLocaleString()}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {ownerMessages.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-amber-400">
                  Direct Messages from Nyvora ({ownerMessages.length})
                </h3>
                {ownerMessages.map((msg) => (
                  <div
                    key={msg.messageId}
                    className={`p-3 rounded-xl bg-[#11151E] border ${
                      msg.isRead ? 'border-[#232A3B]' : 'border-amber-500/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-white">{msg.subject}</p>
                      {!msg.isRead && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/messages/${msg.messageId}/read`, { method: 'POST' });
                            setOwnerMessages((prev) =>
                              prev.map((m) =>
                                m.messageId === msg.messageId ? { ...m, isRead: true } : m
                              )
                            );
                          }}
                          className="text-[10px] font-bold text-amber-400"
                        >
                          Mark Read
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 mt-1">{msg.body}</p>
                    <p className="text-[10px] text-slate-500 mt-1">
                      {new Date(msg.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {notifications.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-10">
                No notifications yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => n.cardId && openCardChatroom(n.cardId)}
                    className={`p-3.5 rounded-xl bg-[#11151E] border cursor-pointer ${
                      n.isRead ? 'border-[#232A3B]' : 'border-amber-500/50'
                    }`}
                  >
                    <p className="text-xs font-bold">{n.title}</p>
                    <p className="text-xs text-slate-400 mt-1">{n.body}</p>
                    <p className="text-[10px] text-slate-500 mt-1.5">
                      {new Date(n.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 13. WINNERS */}
        {activeScreen === 'winners' && (
          <div className="space-y-4 pt-2">
            <h2 className="text-xl font-extrabold">Winners History</h2>

            {user && winnerPayouts.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-amber-500/45 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    <h3 className="text-xs font-extrabold text-amber-300">
                      My Prize Payout Choices ({winnerPayouts.length})
                    </h3>
                  </div>
                  <span className="text-[10px] text-slate-400">Nyvora AI Fulfillment</span>
                </div>
                <div className="space-y-2.5">
                  {winnerPayouts.map((p) => {
                    const cId = p.choiceId || p.id;
                    const isPendingChoice = p.status === 'pending_confirmation';
                    const isBusy = payoutSubmittingId === cId;
                    return (
                      <div
                        key={cId}
                        className="p-3 rounded-xl bg-[#181D29] border border-[#232A3B] space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">{p.prizeTitle}</p>
                            <p className="text-[11px] text-emerald-400 font-bold tabular-nums">
                              Value: ₦{Number(p.prizeValueNgn || 0).toLocaleString()} ({p.prizeType})
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded text-[9px] font-extrabold uppercase shrink-0 ${
                              p.status === 'completed' || p.status === 'delivered' || p.status === 'money_credited'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : p.status === 'scheduled'
                                  ? 'bg-sky-500/20 text-sky-300'
                                  : 'bg-amber-500/20 text-amber-300'
                            }`}
                          >
                            {p.status.replace(/_/g, ' ')}
                          </span>
                        </div>

                        {isPendingChoice ? (
                          <div className="space-y-2 pt-1 border-t border-[#232A3B]/80">
                            <p className="text-[11px] text-slate-300">
                              Nyvora AI: Would you like to claim your win as <strong>Money</strong> or as a{' '}
                              <strong>Physical Item</strong> (with owner fulfillment appointment)?
                            </p>
                            <input
                              value={payoutContactMap[cId] ?? user.email}
                              onChange={(e) =>
                                setPayoutContactMap((prev) => ({ ...prev, [cId]: e.target.value }))
                              }
                              placeholder="Phone / contact email for delivery"
                              className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#11151E] border border-[#232A3B] text-[11px]"
                            />
                            <input
                              value={payoutNotesMap[cId] ?? ''}
                              onChange={(e) =>
                                setPayoutNotesMap((prev) => ({ ...prev, [cId]: e.target.value }))
                              }
                              placeholder="Delivery / collection notes (optional)"
                              className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#11151E] border border-[#232A3B] text-[11px]"
                            />
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                disabled={Boolean(payoutSubmittingId)}
                                onClick={() => void handleSubmitWinnerPayoutChoice(cId, 'money')}
                                className="min-h-[38px] rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold disabled:opacity-50"
                              >
                                {isBusy ? 'Saving...' : 'Choose Money'}
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(payoutSubmittingId)}
                                onClick={() => void handleSubmitWinnerPayoutChoice(cId, 'item')}
                                className="min-h-[38px] rounded-xl bg-amber-500 text-slate-950 text-xs font-extrabold disabled:opacity-50"
                              >
                                {isBusy ? 'Saving...' : 'Choose Physical Item'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-300 space-y-1 pt-1 border-t border-[#232A3B]/80">
                            <p>
                              Selected: <strong className="text-amber-300 uppercase">{p.choice || 'pending'}</strong>
                            </p>
                            {p.appointmentDate && (
                              <p className="text-sky-300 font-semibold">
                                Appointment: {p.appointmentDate}
                              </p>
                            )}
                            {p.deliveryNotes && (
                              <p className="text-slate-400">Notes: {p.deliveryNotes}</p>
                            )}
                            {p.adminNotes && (
                              <p className="text-emerald-300">Owner Update: {p.adminNotes}</p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {winners.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-10">
                No settled rounds yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {winners.map((w) => {
                  const winNum = w.winningNumber ?? w.winningSlot;
                  const winSym = w.winningSymbol || getSymbolForNumber(winNum);
                  const matchedCard = cards.find((c) => c.id === w.cardId);
                  const winnerPrizeSpec = w.prizeSpec || matchedCard?.prizeSpec;
                  const winnerPrizeType =
                    w.prizeType || winnerPrizeSpec?.prizeType || matchedCard?.prizeType;
                  const winnerImageCandidates = [
                    w.prizeImageUrl,
                    winnerPrizeSpec?.imageUrl,
                    ...(winnerPrizeSpec?.images?.map((i) => i.imageUrl) || []),
                    ...(matchedCard ? getCardImages(matchedCard).map((i) => i.imageUrl) : []),
                  ];
                  const winnerPrizeImg = winnerImageCandidates.find((u) => isImgValid(u)) || null;
                  const winnerPrizeTitle =
                    w.prizeTitle || winnerPrizeSpec?.title || w.cardTitle;
                  const winnerCarSummary = [
                    winnerPrizeSpec?.year,
                    winnerPrizeSpec?.brand,
                    winnerPrizeSpec?.model,
                    winnerPrizeSpec?.trim,
                    winnerPrizeSpec?.color,
                    winnerPrizeSpec?.condition,
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <div
                      key={w.id}
                      onClick={() => w.cardId && openCardChatroom(w.cardId)}
                      className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2 cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-xl bg-[#181D29] border border-amber-500/30 flex flex-col items-center justify-center shrink-0">
                          <span className="text-xl leading-none">{winSym}</span>
                          <span className="text-[10px] font-extrabold text-amber-400 mt-0.5 tabular-nums">
                            #{winNum}
                          </span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold truncate">
                            {w.winnerUsername}
                          </p>
                          <p className="text-[11px] text-slate-400 tabular-nums truncate">
                            {w.cardType === 'mega_jackpot'
                              ? 'NYVORA MEGA JACKPOT'
                              : w.cardTitle || `Card ${w.cardNumber} ${w.emoji}`}{' '}
                            · Round #{w.roundNumber}
                          </p>
                        </div>
                        <span className="text-sm font-extrabold text-emerald-400 tabular-nums shrink-0">
                          +
                          {w.isLegacyUsd
                            ? `$${w.payoutAmount.toFixed(2)} USD`
                            : w.payoutDisplay?.formatted ||
                              `₦${(w.payoutNgn || w.payoutAmount).toLocaleString()}`}
                        </span>
                      </div>
                      {(winnerPrizeImg || (winnerPrizeType && winnerPrizeType !== 'cash')) && (
                        <div className="pt-2 border-t border-[#232A3B] flex items-center gap-2.5">
                          {isImgValid(winnerPrizeImg) ? (
                            <img
                              src={winnerPrizeImg}
                              alt={winnerPrizeTitle || 'Won Prize'}
                              referrerPolicy="no-referrer"
                              onError={() => markImgBroken(winnerPrizeImg)}
                              className="w-14 h-11 rounded-lg object-cover bg-[#181D29] shrink-0"
                            />
                          ) : (
                            <div className="w-12 h-10 rounded-lg bg-[#181D29] flex items-center justify-center text-lg shrink-0">
                              {winnerPrizeType === 'car' ? '🚗' : '🎁'}
                            </div>
                          )}
                          <div className="min-w-0 text-[11px] flex-1">
                            <div className="flex items-center gap-1.5">
                              {winnerPrizeType && winnerPrizeType !== 'cash' && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-extrabold uppercase shrink-0">
                                  {winnerPrizeType}
                                </span>
                              )}
                              <p className="font-bold text-amber-300 truncate">
                                {winnerPrizeTitle || 'Featured Prize'}
                              </p>
                            </div>
                            <p className="text-[10px] text-slate-400 truncate">
                              {winnerCarSummary ||
                                winnerPrizeSpec?.description ||
                                'Prize awarded to winner'}
                            </p>
                          </div>
                        </div>
                      )}
                      {w.awards && w.awards.length > 0 && (
                        <div className="pt-2 border-t border-[#232A3B] space-y-1 text-[11px]">
                          {w.awards.map((aw: PrizeAwardItem) => (
                            <div
                              key={aw.rank}
                              className="flex items-center justify-between text-slate-300"
                            >
                              <span>
                                {aw.rank === 1 ? '🥇' : aw.rank === 2 ? '🥈' : '🚗'}{' '}
                                {aw.winnerUsername} (#{aw.winningNumber.toLocaleString()})
                              </span>
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-amber-300">
                                  {aw.prizeType === 'vehicle'
                                    ? `${aw.vehicleModel} (${aw.claimStatus})`
                                    : aw.cashDisplay?.formatted}
                                </span>
                                {aw.winnerUsername && aw.winnerUsername !== user?.username && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openDirectMessageWithUser(aw.winnerUserId || aw.winnerUsername, aw.winnerUsername);
                                    }}
                                    className="p-1 rounded bg-[#181D29] border border-[#232A3B] text-[9px] text-amber-300"
                                  >
                                    💬
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="pt-2 border-t border-[#232A3B] flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (w.cardId) {
                              openCardChatroom(w.cardId);
                              setChatInput(`@${w.winnerUsername} congrats on Round #${w.roundNumber}! 🏆 `);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold flex items-center gap-1 hover:bg-amber-500/25 transition-colors"
                        >
                          <AtSign className="w-3 h-3" />
                          Tag @{w.winnerUsername} in Chat
                        </button>
                        {w.winnerUsername !== user?.username && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openDirectMessageWithUser(w.winnerUserId || w.winnerUsername, w.winnerUsername);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#181D29] border border-[#232A3B] hover:border-amber-500/40 text-slate-200 text-[10px] font-bold flex items-center gap-1 transition-colors"
                          >
                            <MessageSquare className="w-3 h-3 text-amber-400" />
                            Direct Message
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 14. PROFILE */}
        {activeScreen === 'profile' && (
          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-extrabold">Profile</h2>
              <NyvoraLogo size="xs" showWordmark />
            </div>
            <div className="p-4 rounded-2xl bg-[#11151E] border border-[#232A3B] flex items-center gap-3.5">
              <div className="w-14 h-14 rounded-full bg-[#181D29] flex items-center justify-center text-2xl">
                {user?.avatarEmoji || '✨'}
              </div>
              <div className="min-w-0">
                <p className="text-base font-bold truncate">
                  {user?.username || 'Guest'}
                </p>
                <p className="text-xs text-slate-400 truncate">
                  {user?.email || 'Not signed in'} · {activeCountryOption?.flag}{' '}
                  {activeCurrencyCode}
                </p>
              </div>
            </div>

            {/* ACCOUNTS ON THIS DEVICE (MULTI-ACCOUNT SWITCHER & ADD ACCOUNT) */}
            <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-amber-400" />
                    Accounts on This Device
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Switch between separate NyvoraFD53 accounts with isolated wallets & data.
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-slate-400 tabular-nums shrink-0">
                  {deviceAccounts.length || (user ? 1 : 0)}
                </span>
              </div>

              <div className="space-y-1.5">
                {(deviceAccounts.length > 0
                  ? deviceAccounts
                  : user
                    ? [
                        {
                          userId: user.id,
                          email: user.email,
                          username: user.username,
                          role: user.role,
                          avatarEmoji: user.avatarEmoji || '✨',
                          token: getStoredToken() || '',
                          refreshToken: getStoredRefreshToken(),
                          activeProfileId: activeProfileId || null,
                          userSnapshot: user,
                          signedIn: true,
                          lastActiveAt: new Date().toISOString(),
                        },
                      ]
                    : []
                ).map((acc) => {
                  const isCurrent = user?.id === acc.userId;
                  const isSwitching = switchingAccountId === acc.userId;
                  const isActiveFirebaseAccount = !isFirebaseBackend() || firebaseAuth.currentUser?.uid === acc.userId;
                  const canSwitchSession = acc.signedIn && Boolean(acc.token || acc.refreshToken) && isActiveFirebaseAccount;

                  return (
                    <div
                      key={acc.userId}
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                        isCurrent
                          ? 'bg-amber-500/12 border-amber-500/50'
                          : 'bg-[#181D29] border-[#232A3B]'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={Boolean(switchingAccountId) || isCurrent}
                        onClick={() => void handleSwitchAccount(acc)}
                        className="flex-1 min-w-0 flex items-center gap-2.5 text-left"
                      >
                        <div className="w-9 h-9 rounded-full bg-[#11151E] flex items-center justify-center text-base shrink-0">
                          {acc.avatarEmoji || '✨'}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">
                            {acc.username}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {acc.email} · {isCurrent ? 'Active now' : canSwitchSession ? 'Signed in' : isFirebaseBackend() ? 'Saved on device' : 'Signed out'}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isCurrent ? (
                          <span className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 text-[10px] font-extrabold">
                            Active
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(switchingAccountId)}
                            onClick={() => void handleSwitchAccount(acc)}
                            className="min-h-[34px] px-2.5 rounded-lg bg-[#11151E] border border-[#232A3B] hover:border-amber-500/50 text-[11px] font-bold text-amber-400"
                          >
                            {isSwitching ? 'Switching...' : canSwitchSession ? 'Switch' : acc.userSnapshot?.authProvider === 'google.com' ? 'Google' : 'Sign in'}
                          </button>
                        )}
                        {!isCurrent && (
                          <button
                            type="button"
                            onClick={() => handleRemoveStoredAccount(acc.userId)}
                            aria-label={`Remove ${acc.username} from device`}
                            className="min-w-[32px] min-h-[34px] rounded-lg bg-[#11151E] border border-[#232A3B] flex items-center justify-center text-slate-400 hover:text-red-400"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleStartAddAccount('login')}
                  className="min-h-[42px] px-3 rounded-xl bg-[#181D29] border border-[#232A3B] hover:border-amber-500/45 text-xs font-bold text-slate-100 flex items-center justify-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5 text-amber-400" />
                  Add another account
                </button>
                <button
                  type="button"
                  onClick={() => handleStartAddAccount('signup')}
                  className="min-h-[42px] px-3 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-amber-400"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create 2nd account
                </button>
              </div>
            </div>

            {user && (
              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-amber-400">
                    Sub-Profiles under @{user.username} ({profiles.length})
                  </p>
                  <span className="text-[10px] text-slate-400">Player Wallets</span>
                </div>
                <div className="space-y-1.5">
                  {profiles.map((prof) => {
                    const isActive = prof.profileId === (activeProfileId || profiles[0]?.profileId);
                    return (
                      <button
                        key={prof.profileId}
                        type="button"
                        disabled={profileSubmitting}
                        onClick={() => handleSwitchProfile(prof.profileId)}
                        className={`w-full p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 ${
                          isActive
                            ? 'bg-amber-500/15 border-amber-500/60'
                            : 'bg-[#181D29] border-[#232A3B] hover:border-amber-500/40'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-lg shrink-0">{prof.avatarEmoji}</span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">
                              {prof.displayName}{' '}
                              {prof.isPrimary && (
                                <span className="text-[9px] text-amber-400 font-semibold">(Primary)</span>
                              )}
                            </p>
                            <p className="text-[10px] text-slate-400 tabular-nums">
                              Balance: {prof.formattedBalance || '₦0'}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-1 rounded-lg ${
                            isActive ? 'bg-amber-500 text-slate-950' : 'text-slate-400'
                          }`}
                        >
                          {isActive ? 'Active' : 'Switch'}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <form onSubmit={handleCreateProfile} className="flex gap-1.5 pt-1">
                  <input
                    value={newProfileEmoji}
                    onChange={(e) => setNewProfileEmoji(e.target.value)}
                    maxLength={4}
                    className="w-11 min-h-[36px] text-center rounded-lg bg-[#181D29] border border-[#232A3B] text-sm"
                  />
                  <input
                    value={newProfileName}
                    onChange={(e) => setNewProfileName(e.target.value)}
                    placeholder="Add sub-profile (e.g. VIP Picks)"
                    className="flex-1 min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                  <button
                    type="submit"
                    disabled={profileSubmitting}
                    className="min-h-[36px] px-3 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold"
                  >
                    Add
                  </button>
                </form>
              </div>
            )}

            {/* INVITE & REFERRALS SECTION */}
            {user && (
              <div className="p-4 rounded-2xl bg-gradient-to-br from-[#141926] via-[#10141E] to-[#161C2B] border border-amber-500/40 space-y-3.5 shadow-lg">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">🎁</span>
                    <div>
                      <h3 className="text-sm font-extrabold text-white flex items-center gap-1.5">
                        Invite Friends & Earn
                        <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[9px] font-extrabold uppercase">
                          2% Win Commission
                        </span>
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        Earn a one-time 2% cash bonus into your wallet whenever an invited friend wins their first prize!
                      </p>
                    </div>
                  </div>
                </div>

                {/* Referral Code & Link Box */}
                <div className="p-3 rounded-xl bg-[#0B0E14] border border-[#232A3B] space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400 text-[10px] font-bold uppercase tracking-wider">Your Unique Invite Code</span>
                    <span className="font-mono font-extrabold text-amber-400 text-sm">{referralProfile?.inviteCode || user.username}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      readOnly
                      value={
                        referralProfile?.referralLink ||
                        (typeof window !== 'undefined' && !(window.location.origin.includes('localhost') || window.location.origin.includes('127.0.0.1') || window.location.origin.includes('[::1]') || window.location.origin.includes('.fly.dev'))
                          ? `${window.location.origin}/invite/${user.username}`
                          : `https://nyvora.com.ng/invite/${user.username}`)
                      }
                      className="flex-1 min-h-[36px] px-3 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px] text-slate-300 font-mono truncate select-all"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const link =
                          referralProfile?.referralLink ||
                          (typeof window !== 'undefined' && !(window.location.origin.includes('localhost') || window.location.origin.includes('127.0.0.1') || window.location.origin.includes('[::1]') || window.location.origin.includes('.fly.dev'))
                            ? `${window.location.origin}/invite/${user.username}`
                            : `https://nyvora.com.ng/invite/${user.username}`);
                        if (typeof navigator !== 'undefined' && navigator.clipboard) {
                          navigator.clipboard.writeText(link);
                        }
                        setCopiedReferral(true);
                        setTimeout(() => setCopiedReferral(false), 2000);
                        showToast('Invite link copied to clipboard!');
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1 shrink-0 transition-colors"
                    >
                      {copiedReferral ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedReferral ? 'Copied' : 'Copy'}
                    </button>
                    {typeof navigator !== 'undefined' && 'share' in navigator && (
                      <button
                        type="button"
                        onClick={() => {
                          const link =
                            referralProfile?.referralLink ||
                            (typeof window !== 'undefined' && !(window.location.origin.includes('localhost') || window.location.origin.includes('127.0.0.1') || window.location.origin.includes('[::1]') || window.location.origin.includes('.fly.dev'))
                              ? `${window.location.origin}/invite/${user.username}`
                              : `https://nyvora.com.ng/invite/${user.username}`);
                          navigator.share({
                            title: 'Join me on Nyvora!',
                            text: `Use my invite code ${referralProfile?.inviteCode || user.username} on Nyvora to play 1-100 cards & Mega Jackpots!`,
                            url: link,
                          }).catch(() => {});
                        }}
                        className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] hover:border-amber-500 text-slate-200 text-xs font-bold flex items-center justify-center shrink-0"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Referral Metrics */}
                <div className="grid grid-cols-3 gap-2 text-center text-[10px]">
                  <div className="p-2.5 rounded-xl bg-[#0D1017] border border-[#232A3B]">
                    <span className="text-slate-400 block font-semibold">Invited Friends</span>
                    <span className="text-sm font-extrabold text-white tabular-nums">
                      {referralProfile?.invitedCount || 0}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#0D1017] border border-[#232A3B]">
                    <span className="text-slate-400 block font-semibold">Total Earned</span>
                    <span className="text-sm font-extrabold text-emerald-400 tabular-nums">
                      ₦{(referralProfile?.referralEarningsNgn || 0).toLocaleString()}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#0D1017] border border-[#232A3B]">
                    <span className="text-slate-400 block font-semibold">Reward Rate</span>
                    <span className="text-xs font-extrabold text-amber-400">
                      2% 1-Time
                    </span>
                  </div>
                </div>

                {/* Joined Friends List */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-slate-300">Invited Users ({(referralProfile?.invitedUsers || []).length})</span>
                    <span className="text-[10px] text-slate-400">One-Time Commission</span>
                  </div>
                  {(referralProfile?.invitedUsers || []).length === 0 ? (
                    <div className="p-3 rounded-xl bg-[#0B0E14] border border-[#232A3B] text-center text-[11px] text-slate-400">
                      No invited friends have joined yet. Share your link above to invite friends!
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                      {referralProfile!.invitedUsers.map((inv) => (
                        <div
                          key={inv.userId}
                          className="p-2.5 rounded-xl bg-[#0B0E14] border border-[#232A3B] flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-base">👤</span>
                            <div className="min-w-0">
                              <p className="font-bold text-white truncate">{inv.username}</p>
                              <p className="text-[9px] text-slate-500">
                                Joined {inv.joinedAt ? new Date(inv.joinedAt).toLocaleDateString() : 'recently'}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              inv.commissionPaid
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                            }`}
                          >
                            {inv.commissionPaid
                              ? `Paid ₦${(inv.commissionAmountNgn || 0).toLocaleString()} ✅`
                              : 'Joined · Awaiting Win ⏳'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="space-y-2">
              {[
                {
                  label: 'Direct Messages & Chats',
                  icon: MessageSquare,
                  badge: directMessages.filter((m) => m.recipientUserId === user?.id && !m.isRead).length,
                  action: () => {
                    setShowDmModal(true);
                    void loadDirectMessages();
                  },
                },
                { label: 'Country & Local Currency', icon: Globe, action: () => setShowLocaleModal(true) },
                { label: 'Notifications', icon: Bell, action: () => onScreenChange('notifications') },
                {
                  label: 'Submit Sponsored Ad Campaign',
                  icon: Sparkles,
                  action: () => {
                    setShowAdSubmitModal(true);
                    if (user) {
                      apiRequest<{ ok: boolean; submissions?: any[] }>('/user/ads/submissions')
                        .then((r) => {
                          if (r.ok && r.submissions) setMyAdSubmissions(r.submissions);
                        })
                        .catch(() => {});
                    }
                  },
                },
                { label: 'Settings & KYC Compliance', icon: Settings, action: () => onScreenChange('settings') },
                {
                  label: 'Support & Help',
                  icon: HelpCircle,
                  badge: supportUnreadCount,
                  action: () => onScreenChange('support'),
                },
                ...(user && (user.role === 'owner' || isStaffRole(user.role))
                  ? [{
                      label: user.role === 'owner'
                        ? 'Owner Control Center (Dashboard)'
                        : `Worker Portal (${getStaffRoleTemplate(user.role).label})`,
                      icon: Shield,
                      action: () => {
                        if (isStaffRole(user.role)) setStaffWorkSubView('portal');
                        onScreenChange('admin');
                      },
                      highlight: true,
                    }]
                  : []),
              ].map((item) => (
                <button
                  key={item.label}
                  onClick={item.action}
                  className={`w-full min-h-[50px] px-4 rounded-xl border flex items-center justify-between text-sm font-semibold ${
                    item.highlight
                      ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                      : 'bg-[#11151E] border-[#232A3B]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <item.icon className="w-4 h-4 text-amber-400" />
                    {item.label}
                    {typeof (item as { badge?: number }).badge === 'number' &&
                      ((item as { badge?: number }).badge || 0) > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-extrabold">
                          {(item as { badge?: number }).badge} new
                        </span>
                      )}
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-500" />
                </button>
              ))}
            </div>

            {user ? (
              <button
                onClick={handleLogout}
                className="w-full min-h-[48px] rounded-xl border border-red-500/40 text-red-400 font-bold text-sm flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                Log out
              </button>
            ) : (
              <button
                onClick={() => onScreenChange('login')}
                className="w-full min-h-[48px] rounded-xl bg-amber-500 text-slate-950 font-bold text-sm"
              >
                Log in
              </button>
            )}
          </div>
        )}

        {/* 15. SETTINGS & KYC */}
        {activeScreen === 'settings' && (
          <form onSubmit={handleSaveSettings} className="space-y-4 pt-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onScreenChange('profile')}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-[#11151E] flex items-center justify-center"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <h2 className="text-lg font-extrabold">{t('settings.title')}</h2>
              </div>
              <NyvoraLogo size="xs" showWordmark={false} />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">
                {t('settings.countryCurrency')}
              </label>
              <button
                type="button"
                onClick={() => setShowLocaleModal(true)}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-sm flex items-center justify-between"
              >
                <span>
                  {activeCountryOption?.flag} {activeCountryOption?.countryName} ·{' '}
                  {activeCurrencyCode}
                </span>
                <span className="text-xs text-amber-400 font-bold">Switch</span>
              </button>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">
                {t('settings.language')}
              </label>
              <div className="flex items-center gap-2">
                <span className="text-lg">🌐</span>
                <LanguagePicker
                  value={language}
                  onChange={(code) => void handleChangeLanguage(code)}
                />
              </div>
              <p className="text-[11px] text-slate-400 mt-1.5">
                {t('settings.languageHelp')}
              </p>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">
                {t('settings.displayUsername')}
              </label>
              <input
                value={settingsUsername}
                onChange={(e) => setSettingsUsername(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">
                {t('settings.kycName')}
              </label>
              <input
                value={kycFullNameInput}
                onChange={(e) => setKycFullNameInput(e.target.value)}
                placeholder={t('settings.kycPlaceholder')}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-sm"
              />
              {platformConfig?.userCompliance && (
                <p className="text-[11px] text-slate-400 mt-1">
                  KYC Status: {platformConfig.userCompliance.kycStatus} · Age Gate:{' '}
                  {platformConfig.userCompliance.ageVerified ? 'Confirmed' : 'Pending'}
                </p>
              )}
            </div>

            <div className="p-4 rounded-xl bg-[#11151E] border border-[#232A3B] flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">{t('settings.push')}</p>
                <p className="text-[11px] text-slate-400">
                  {t('settings.pushHelp')}
                </p>
              </div>
              <button
                type="button"
                onClick={handleTogglePush}
                className={`w-12 h-7 rounded-full transition-colors p-1 ${
                  user?.pushEnabled ? 'bg-amber-500' : 'bg-slate-700'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white transition-transform ${
                    user?.pushEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-amber-500 text-slate-950 font-bold text-sm"
            >
              Save Changes
            </button>

            <div className="p-5 rounded-2xl bg-[#11151E] border border-[#232A3B] flex flex-col items-center text-center gap-2">
              <NyvoraLogo size="lg" showWordmark align="center" />
              <p className="text-[11px] text-slate-400 mt-1">
                Version 1.0.0 · Official FD53 Global Platform
              </p>
            </div>
          </form>
        )}

        {/* 16. SUPPORT */}
        {activeScreen === 'support' && (
          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => onScreenChange('profile')}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-[#11151E] flex items-center justify-center"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <h2 className="text-lg font-extrabold">Help Center</h2>
              </div>
              {supportUnreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-extrabold">
                  {supportUnreadCount} unread
                </span>
              )}
            </div>

            {/* NYVORA AI HELP CENTRE ASSISTANT */}
            <div className="p-3.5 rounded-2xl bg-[#11151E] border border-amber-500/45 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  <p className="text-xs font-extrabold text-amber-300">Nyvora AI Help Centre</p>
                </div>
                <span className="text-[10px] text-slate-400">24/7 Instant Support</span>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug">
                Ask Nyvora AI about login, wallet balances, prize wins, money vs physical item payouts, card rules, announcements, or switching accounts.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  'How do game cards work?',
                  'Money vs Physical Item payout',
                  'Why are deposits disabled?',
                  'How do I switch accounts?',
                ].map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={helpChatSending}
                    onClick={() => void handleSendHelpAiMessage(q)}
                    className="px-2 py-1 rounded-lg bg-[#181D29] border border-[#232A3B] text-[10px] font-semibold text-amber-200 hover:border-amber-500/50 disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>

              {helpChatMessages.length > 0 && (
                <div className="space-y-2 max-h-56 overflow-y-auto p-2 rounded-xl bg-[#0D1017] border border-[#232A3B]">
                  {helpChatMessages.map((msg, idx) => (
                    <div
                      key={`${msg.timestamp}-${idx}`}
                      className={`p-2 rounded-xl text-[11px] space-y-0.5 ${
                        msg.role === 'assistant'
                          ? 'bg-amber-500/12 border border-amber-500/30 text-slate-100'
                          : 'bg-[#181D29] border border-[#232A3B] text-slate-200 ml-4'
                      }`}
                    >
                      <span className="text-[9px] font-extrabold uppercase text-amber-400 block">
                        {msg.role === 'assistant' ? 'Nyvora AI' : 'You'}
                      </span>
                      <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex gap-2">
                <input
                  value={helpChatInput}
                  onChange={(e) => setHelpChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSendHelpAiMessage();
                    }
                  }}
                  placeholder="Ask Nyvora AI anything..."
                  className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#181D29] border border-[#232A3B] text-xs"
                />
                <button
                  type="button"
                  disabled={helpChatSending || !helpChatInput.trim()}
                  onClick={() => void handleSendHelpAiMessage()}
                  className="px-3.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs flex items-center gap-1 disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" />
                  {helpChatSending ? '...' : 'Ask'}
                </button>
              </div>
            </div>

            <form onSubmit={handleCreateSupportTicket} className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2.5">
              <p className="text-xs font-bold text-slate-200">Create Support Ticket</p>
              <input
                required
                minLength={3}
                value={supportSubject}
                onChange={(e) => setSupportSubject(e.target.value)}
                placeholder="Subject (e.g. Deposit confirmation or prize question)"
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-xs"
              />
              <textarea
                required
                minLength={5}
                rows={3}
                value={supportBody}
                onChange={(e) => setSupportBody(e.target.value)}
                placeholder="Describe your question or issue..."
                className="w-full p-3 rounded-xl bg-[#181D29] border border-[#232A3B] text-xs"
              />
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px] font-semibold text-slate-300 cursor-pointer">
                  <Paperclip className="w-3.5 h-3.5 text-amber-400" />
                  {supportUploading ? 'Uploading...' : 'Attach Screenshot'}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={supportUploading}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadSupportAttachment(f, 'create');
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
                {supportAttachmentUrl && (
                  <div className="flex items-center gap-2 text-[11px] text-amber-300">
                    <span className="truncate max-w-[140px]">
                      {supportAttachmentName || 'Screenshot attached'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSupportAttachmentUrl(null);
                        setSupportAttachmentName(null);
                      }}
                      className="text-red-400 font-bold"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>
              <button
                type="submit"
                disabled={supportUploading}
                className="w-full min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
              >
                Submit Support Ticket
              </button>
            </form>

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-400">
                  Your Tickets ({tickets.length})
                </h3>
                <span className="text-[10px] text-slate-500">Tap a ticket to view replies</span>
              </div>
              {tickets.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  No support tickets yet.
                </p>
              ) : (
                tickets.map((t) => {
                  const isOpenThread = activeTicketId === t.id;
                  return (
                    <div
                      key={t.id}
                      className={`rounded-xl bg-[#11151E] border overflow-hidden ${
                        isOpenThread ? 'border-amber-500/60' : 'border-[#232A3B]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void openSupportTicketThread(t.id)}
                        className="w-full p-3 text-left space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-bold">
                          <span className="truncate text-white">{t.subject}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {(t.unreadCount || 0) > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[9px] font-extrabold">
                                {t.unreadCount} new
                              </span>
                            )}
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] uppercase font-extrabold ${
                                t.status === 'resolved'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : t.status === 'closed'
                                    ? 'bg-slate-700 text-slate-300'
                                    : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {t.status}
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-slate-400 line-clamp-2">{t.message}</p>
                        <div className="flex items-center justify-between text-[10px] text-slate-500">
                          <span>{t.messagesCount || 1} message(s)</span>
                          <span>{isOpenThread ? 'Hide thread ▲' : 'Open thread ▼'}</span>
                        </div>
                      </button>

                      {isOpenThread && (
                        <div className="p-3 pt-2 border-t border-[#232A3B] bg-[#0D1017] space-y-2.5">
                          {activeTicketLoading ? (
                            <p className="text-[11px] text-slate-400 py-2">Loading messages...</p>
                          ) : (
                            <div className="space-y-2 max-h-60 overflow-y-auto">
                              {activeTicketMessages.map((msg) => {
                                const isOwnerMsg = msg.senderRole === 'owner';
                                return (
                                  <div
                                    key={msg.id || msg.messageId}
                                    className={`p-2.5 rounded-xl text-xs space-y-1 ${
                                      isOwnerMsg
                                        ? 'bg-amber-500/15 border border-amber-500/40'
                                        : 'bg-[#181D29] border border-[#232A3B]'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between text-[10px]">
                                      <span className="font-bold text-amber-300">
                                        {isOwnerMsg ? 'Nyvora Support' : msg.senderName || 'You'}
                                      </span>
                                      <span className="text-slate-500">
                                        {msg.createdAt
                                          ? new Date(msg.createdAt).toLocaleString()
                                          : ''}
                                      </span>
                                    </div>
                                    <p className="text-slate-200 whitespace-pre-wrap">{msg.body}</p>
                                    {msg.attachmentUrl && (
                                      <a
                                        href={msg.attachmentUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="block pt-1"
                                      >
                                        <img
                                          src={msg.attachmentUrl}
                                          alt={msg.attachmentName || 'Screenshot'}
                                          className="max-h-32 rounded-lg border border-[#232A3B]"
                                        />
                                      </a>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          <div className="space-y-2 pt-1 border-t border-[#232A3B]">
                            <div className="flex gap-1.5">
                              <input
                                value={ticketReplyInput}
                                onChange={(e) => setTicketReplyInput(e.target.value)}
                                placeholder="Write a reply..."
                                className="flex-1 min-h-[38px] px-3 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                              />
                              <button
                                type="button"
                                disabled={ticketReplySending}
                                onClick={() => void handleSendTicketReply(t.id)}
                                className="px-3 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold"
                              >
                                Send
                              </button>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <label className="inline-flex items-center gap-1 text-[10px] text-slate-300 cursor-pointer">
                                <Paperclip className="w-3 h-3 text-amber-400" />
                                {ticketReplyAttachmentName || 'Attach screenshot'}
                                <input
                                  type="file"
                                  accept="image/*"
                                  disabled={supportUploading}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) void handleUploadSupportAttachment(f, 'reply');
                                    e.target.value = '';
                                  }}
                                  className="hidden"
                                />
                              </label>
                              <button
                                type="button"
                                disabled={ticketStatusUpdating}
                                onClick={() =>
                                  void handleUpdateTicketStatus(
                                    t.id,
                                    t.status === 'closed' ? 'open' : 'closed'
                                  )
                                }
                                className="text-[11px] font-bold text-amber-400"
                              >
                                {t.status === 'closed' ? 'Reopen Ticket' : 'Close Ticket'}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {ownerMessages.length > 0 && (
              <div className="space-y-2 pt-2">
                <h3 className="text-xs font-bold text-amber-400">Owner Replies & Notices</h3>
                {ownerMessages.map((m) => (
                  <div
                    key={m.messageId}
                    className="p-3 rounded-xl bg-[#11151E] border border-amber-500/35"
                  >
                    <p className="text-xs font-bold">{m.subject}</p>
                    <p className="text-xs text-slate-300 mt-1">{m.body}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 17. CARD CHATROOM */}
        {activeScreen === 'chat' && !selectedCard && (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm font-bold">Card room unavailable</p>
            <p className="text-xs text-slate-400">Pick a card to join its live chatroom.</p>
            <button
              type="button"
              onClick={() => onScreenChange('home')}
              className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold"
            >
              Back to Home
            </button>
          </div>
        )}
        {activeScreen === 'chat' && selectedCard && (() => {
          const opening = chatOpeningState || selectedCard.openingState || null;
          const phase = opening?.phase || 'idle';
          const chatCardImgs = getCardImages(selectedCard);
          const chatThumbUrl = chatCardImgs.find((img) => isImgValid(img.imageUrl))?.imageUrl || null;
          const countdownSec = opening?.openAt
            ? Math.max(0, Math.ceil((Date.parse(opening.openAt) - openingNowMs) / 1000))
            : Math.max(0, opening?.countdownSec || 0);
          const cardFullOrOpening = selectedCard.status === 'opening' || selectedCard.filledSlots >= selectedCard.totalSlots;
          return (
          <div className="flex flex-col h-[565px]">
            <div className="shrink-0 flex items-center justify-between py-2 border-b border-[#232A3B]">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  onClick={() => onScreenChange('home')}
                  className="min-w-[38px] min-h-[38px] rounded-xl bg-[#11151E] flex items-center justify-center shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                {isImgValid(chatThumbUrl) ? (
                  <img
                    src={chatThumbUrl}
                    alt={selectedCard.title}
                    referrerPolicy="no-referrer"
                    onError={() => markImgBroken(chatThumbUrl)}
                    className="w-10 h-10 rounded-lg object-cover border border-amber-500/40 shrink-0"
                  />
                ) : (
                  <div className="text-2xl font-extrabold shrink-0">
                    {(selectedCard.prizeSpec?.prizeType || selectedCard.prizeType) === 'car'
                      ? '🚗'
                      : selectedCard.cardType === 'mega_jackpot'
                        ? selectedCard.emoji
                        : `${selectedCard.cardNumber} ${selectedCard.emoji}`}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs font-bold truncate">{selectedCard.title}</p>
                    {(selectedCard.prizeSpec?.prizeType || selectedCard.prizeType || 'cash') !== 'cash' && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[8px] font-extrabold uppercase shrink-0">
                        {selectedCard.prizeSpec?.prizeType || selectedCard.prizeType}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 tabular-nums truncate">
                    {selectedCard.filledSlots.toLocaleString()}/
                    {selectedCard.totalSlots.toLocaleString()} · Round #{selectedCard.roundNumber}
                    {selectedCard.prizeSpec?.title && selectedCard.prizeSpec.title !== selectedCard.title
                      ? ` · ${selectedCard.prizeSpec.title}`
                      : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={watchingSubmitting}
                  onClick={() => handleWatchCard(selectedCard.id)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold border flex items-center gap-1 ${
                    selectedCard.isWatching
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#11151E] border-[#232A3B] text-slate-300'
                  }`}
                >
                  <Eye className="w-3 h-3" />
                  {selectedCard.watchersCount}
                </button>
                <button
                  disabled={cardFullOrOpening}
                  onClick={() =>
                    user ? onScreenChange('checkout') : onScreenChange('login')
                  }
                  className="min-h-[34px] px-3 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold shrink-0 disabled:opacity-40"
                >
                  {cardFullOrOpening ? 'Full' : 'Buy #'}
                </button>
              </div>
            </div>

            <div className="shrink-0 flex items-center justify-between py-1.5 text-[11px] text-slate-400 border-b border-[#232A3B]/60">
              <span className="tabular-nums flex items-center gap-1.5 truncate">
                <Lock className="w-3 h-3 text-amber-400 shrink-0" />
                {selectedCard.prizeSpec?.prizeType === 'car'
                  ? `Prize: ${[selectedCard.prizeSpec.year, selectedCard.prizeSpec.brand, selectedCard.prizeSpec.model, selectedCard.prizeSpec.color].filter(Boolean).join(' ') || selectedCard.prizeSpec.title}`
                  : `Pool ${selectedCard.prizePoolDisplay.formatted} · ${selectedCard.winnersCount || 1} Winner${(selectedCard.winnersCount || 1) === 1 ? '' : 's'}`}
              </span>
              <button
                onClick={() => onScreenChange('detail')}
                className="text-amber-400 font-semibold shrink-0 ml-2"
              >
                1–{selectedCard.totalSlots.toLocaleString()} Grid →
              </button>
            </div>

            {/* Dedicated Compact Sponsor Ad Container */}
            {activeChatAds.length > 0 && (
              <div className="shrink-0 my-1.5 p-2 rounded-xl bg-gradient-to-r from-[#181D29] to-[#121620] border border-amber-500/30 flex items-center justify-between gap-2.5 shadow-sm">
                <div className="flex items-center gap-2 min-w-0">
                  {activeChatAds[currentAdIndex]?.mediaUrl ? (
                    <img
                      src={activeChatAds[currentAdIndex].mediaUrl}
                      alt="Ad banner"
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-lg object-cover border border-amber-500/30 shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0 text-amber-300 font-bold text-[10px]">
                      AD
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 uppercase">
                        {activeChatAds[currentAdIndex]?.networkType || 'Sponsored'}
                      </span>
                      <p className="text-[11px] font-bold text-slate-100 truncate">
                        {activeChatAds[currentAdIndex]?.title || 'Sponsored Advertisement'}
                      </p>
                    </div>
                    <p className="text-[10px] text-slate-400 truncate">
                      {activeChatAds[currentAdIndex]?.destinationUrl || 'Explore partner offer'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const ad = activeChatAds[currentAdIndex];
                    if (ad?.id) {
                      apiRequest(`/api/v1/ads/${ad.id}/click`, { method: 'POST' }).catch(() => {});
                    }
                    if (ad?.destinationUrl) {
                      window.open(ad.destinationUrl, '_blank', 'noopener,noreferrer');
                    }
                  }}
                  className="min-h-[28px] px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold shrink-0 shadow transition-colors"
                >
                  Visit
                </button>
              </div>
            )}

            {/* Dedicated Card Opening Container / Stage (Present in Every Card Chatroom) */}
            <div className="shrink-0 my-1.5 rounded-2xl border border-amber-500/40 bg-gradient-to-br from-[#141926] via-[#0F131D] to-[#11151E] p-3 space-y-2">
              {phase === 'idle' && (
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
                      <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-bold text-amber-300 truncate">
                        Nyvora AI Opening Stage · Round #{selectedCard.roundNumber}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">
                        {selectedCard.filledSlots.toLocaleString()}/{selectedCard.totalSlots.toLocaleString()} filled · Automated opening begins once full
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold text-emerald-400 tabular-nums shrink-0">
                    {Math.max(0, selectedCard.totalSlots - selectedCard.filledSlots).toLocaleString()} left
                  </span>
                </div>
              )}

              {phase === 'full_scheduled' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-8 h-8 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0 animate-pulse">
                        <Clock className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-amber-300">
                          🔔 This card is full!
                        </p>
                        <p className="text-[11px] text-slate-200 truncate">
                          We will open it at {opening?.openAtFormatted || 'shortly'}
                        </p>
                      </div>
                    </div>
                    <div className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/50 text-amber-300 font-extrabold text-sm tabular-nums shrink-0">
                      {countdownSec}s
                    </div>
                  </div>
                </div>
              )}

              {phase === 'ai_opening' && (
                <div className="space-y-2.5 py-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full border-2 border-amber-400 border-t-transparent animate-spin flex items-center justify-center shrink-0" />
                      <div>
                        <p className="text-xs font-extrabold text-amber-300">
                          ✨ Nyvora AI Card Opener Active
                        </p>
                        <p className="text-[10px] text-slate-300">
                          {opening?.aiMessage || 'Scanning verified round tickets & sealing result...'}
                        </p>
                      </div>
                    </div>
                    <span className="text-[10px] font-bold text-amber-400 uppercase animate-pulse">
                      Opening
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[0, 1, 2, 3].map((i) => {
                      const rollingNum =
                        ((shuffleTick * (i + 3) * 17 + i * 29) % Math.max(2, selectedCard.totalSlots)) + 1;
                      return (
                        <div
                          key={i}
                          className="py-1.5 px-2 rounded-lg bg-[#090B10] border border-amber-500/35 text-center"
                        >
                          <p className="text-[11px] font-extrabold text-amber-300 tabular-nums">
                            #{rollingNum.toLocaleString()}
                          </p>
                          <p className="text-sm leading-none mt-0.5">
                            {getSymbolForNumber(rollingNum)}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {(phase === 'revealing' || phase === 'revealed') && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
                      <Trophy className="w-4 h-4 text-amber-400" />
                      {phase === 'revealed'
                        ? `Round #${opening?.roundNumber || selectedCard.roundNumber} Results Revealed!`
                        : 'Live Winner Reveal In Progress...'}
                    </p>
                    {phase === 'revealing' && (
                      <span className="text-[10px] font-bold text-amber-300 animate-pulse">
                        Revealing next...
                      </span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {(opening?.revealedAwards || []).map((aw) => (
                      <div
                        key={aw.rank}
                        className="p-2 rounded-xl bg-[#0D1017] border border-amber-500/40 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {aw.isPhysicalPrize && isImgValid(chatThumbUrl) ? (
                            <img
                              src={chatThumbUrl}
                              alt={aw.prizeTitle || selectedCard.title}
                              referrerPolicy="no-referrer"
                              onError={() => markImgBroken(chatThumbUrl)}
                              className="w-8 h-8 rounded-lg object-cover border border-amber-500/40 shrink-0"
                            />
                          ) : (
                            <span className="text-base shrink-0">
                              {aw.rank === 1 ? '🥇' : aw.rank === 2 ? '🥈' : aw.rank === 3 ? '🥉' : '🏆'}
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="font-extrabold text-white truncate">
                              #{aw.winningNumber.toLocaleString()} {aw.winningSymbol || getSymbolForNumber(aw.winningNumber)} · {aw.winnerUsername}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              Rank {aw.rank} Winner
                            </p>
                          </div>
                        </div>
                        <span className="font-extrabold text-amber-400 tabular-nums shrink-0 text-[11px]">
                          {aw.isPhysicalPrize && aw.prizeTitle
                            ? aw.prizeTitle
                            : aw.payoutDisplay?.formatted ||
                              aw.cashDisplay?.formatted ||
                              `₦${Number(aw.payoutAmountNgn || aw.cashAmountNgn || 0).toLocaleString()}`}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto py-2 space-y-2.5">
              {messages.map((m) => {
                if (m.messageType !== 'text') {
                  const isNyvoraBot =
                    m.username === 'Nyvora' ||
                    m.message.startsWith('🔔') ||
                    m.message.startsWith('✨') ||
                    m.message.startsWith('🎉') ||
                    m.message.startsWith('🏆') ||
                    m.message.startsWith('🔄');
                  return (
                    <div
                      key={m.id}
                      className={`text-center text-[11px] font-semibold px-3 py-2 rounded-xl whitespace-pre-line ${
                        isNyvoraBot
                          ? 'bg-amber-500/10 border border-amber-500/30 text-amber-300'
                          : 'text-amber-400'
                      }`}
                    >
                      {m.message}
                    </div>
                  );
                }
                const isMine = user && m.userId === user.id;
                return (
                  <div
                    key={m.id}
                    className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[82%] px-3.5 py-2.5 rounded-2xl text-xs ${
                        isMine
                          ? 'bg-amber-500 text-slate-950 font-medium'
                          : 'bg-[#11151E] border border-[#232A3B] text-slate-100'
                      }`}
                    >
                      {!isMine && (
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <button
                            type="button"
                            onClick={() => handleTagUserInChat(m.username)}
                            className="text-[10px] font-bold text-amber-400 hover:underline flex items-center gap-0.5"
                          >
                            <span>{m.avatarEmoji}</span>
                            <span>@{m.username}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openDirectMessageWithUser(m.userId, m.username)}
                            className="text-[9px] text-slate-400 hover:text-white px-1.5 py-0.5 rounded bg-[#181D29] border border-[#232A3B]"
                            title="Direct Message"
                          >
                            DM
                          </button>
                        </div>
                      )}
                      <p className="whitespace-pre-wrap break-words">
                        {m.message.split(/(@[a-zA-Z0-9_]+)/g).map((part, idx) =>
                          part.startsWith('@') ? (
                            <span
                              key={idx}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleTagUserInChat(part.slice(1));
                              }}
                              className="font-bold text-amber-300 bg-amber-500/20 px-1 py-0.5 rounded cursor-pointer hover:underline"
                            >
                              {part}
                            </span>
                          ) : (
                            part
                          )
                        )}
                      </p>
                    </div>
                  </div>
                );
              })}
              <div ref={chatEndRef} />
            </div>

            {/* Quick Tag Suggestion Chips */}
            {((opening?.revealedAwards && opening.revealedAwards.length > 0) || messages.filter((m) => m.userId !== user?.id && m.username !== 'Nyvora').length > 0) && (
              <div className="shrink-0 flex items-center gap-1.5 overflow-x-auto py-1 text-[10px]">
                <span className="text-slate-400 shrink-0 font-medium flex items-center gap-0.5">
                  <AtSign className="w-3 h-3 text-amber-400" />
                  Tag:
                </span>
                {(opening?.revealedAwards || []).map((aw) => (
                  <button
                    key={`tag-win-${aw.rank}-${aw.winnerUsername}`}
                    type="button"
                    onClick={() => handleTagUserInChat(aw.winnerUsername)}
                    className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 font-bold hover:bg-amber-500/25 shrink-0"
                  >
                    🏆 @{aw.winnerUsername}
                  </button>
                ))}
                {Array.from(new Set(messages.filter((m) => m.userId !== user?.id && m.username !== 'Nyvora' && m.messageType === 'text').map((m) => m.username))).slice(0, 5).map((uname) => (
                  <button
                    key={`tag-user-${uname}`}
                    type="button"
                    onClick={() => handleTagUserInChat(uname)}
                    className="px-2 py-0.5 rounded-full bg-[#181D29] border border-[#232A3B] text-slate-300 font-medium hover:border-amber-400 shrink-0"
                  >
                    @{uname}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={handleSendChat}
              className="shrink-0 flex items-center gap-2 pt-2 border-t border-[#232A3B]"
            >
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={user ? 'Message this round chatroom...' : 'Log in to chat...'}
                className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-xs"
              />
              <button
                type="submit"
                disabled={chatSending}
                aria-label="Send message"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
          );
        })()}

        {/* 18. OWNER & STAFF CONTROL CENTER */}
        {activeScreen === 'admin' && (
          user && user.role === 'owner' ? (
            <OwnerDashboard
              user={user}
              cards={cards}
              platformConfig={platformConfig}
              activeCurrencyCode={activeCurrencyCode}
              onBackHome={() => onScreenChange('home')}
              onRefreshAll={async () => {
                await Promise.all([
                  loadConfig(false, true),
                  loadPublicData(true),
                  user ? loadPrivateData(user, true) : Promise.resolve(),
                ]);
              }}
              onOpenCardDetail={(cardId) => openCardDetail(cardId)}
              showToast={showToast}
              setErrorBanner={setErrorBanner}
            />
          ) : user && isStaffRole(user.role) ? (() => {
            const canOpenWorkTools =
              (user.staffStatus || 'active') === 'active' &&
              !user.mustChangePassword &&
              (user.requireTermsApproval === false || user.conditionsAccepted === true);

            return (
              <div className="space-y-3 py-2">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#232A3B]">
                  <button
                    type="button"
                    onClick={() => onScreenChange('home')}
                    className="min-h-[36px] px-3 rounded-xl bg-[#11151E] border border-[#232A3B] text-xs font-bold text-slate-300 flex items-center gap-1.5"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Home
                  </button>
                  {canOpenWorkTools && (
                    <div className="flex items-center gap-1 p-1 rounded-xl bg-[#11151E] border border-[#232A3B]">
                      <button
                        type="button"
                        onClick={() => setStaffWorkSubView('portal')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                          staffWorkSubView === 'portal'
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Worker Portal
                      </button>
                      <button
                        type="button"
                        onClick={() => setStaffWorkSubView('modules')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                          staffWorkSubView === 'modules'
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Work Tools
                      </button>
                    </div>
                  )}
                </div>

                {!canOpenWorkTools || staffWorkSubView === 'portal' ? (
                  <WorkerPortalPanel
                    user={user}
                    onRefreshUser={refreshCurrentUserContext}
                    onOpenAdminModule={(modKey) => {
                      setStaffTargetModuleTab(modKey);
                      setStaffWorkSubView('modules');
                    }}
                    onNotify={(msg, tone) => {
                      if (tone === 'error') setErrorBanner(msg);
                      else showToast(msg);
                    }}
                  />
                ) : (
                  <OwnerDashboard
                    user={user}
                    cards={cards}
                    platformConfig={platformConfig}
                    activeCurrencyCode={activeCurrencyCode}
                    initialTab={staffTargetModuleTab}
                    onBackHome={() => setStaffWorkSubView('portal')}
                    onRefreshAll={async () => {
                      await Promise.all([
                        loadConfig(false, true),
                        loadPublicData(true),
                        user ? loadPrivateData(user, true) : Promise.resolve(),
                      ]);
                    }}
                    onOpenCardDetail={(cardId) => openCardDetail(cardId)}
                    showToast={showToast}
                    setErrorBanner={setErrorBanner}
                  />
                )}
              </div>
            );
          })() : (
            <div className="py-16 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto text-2xl text-red-400">
                🔒
              </div>
              <h2 className="text-lg font-bold text-white">403 Forbidden · Staff or Owner Access Required</h2>
              <p className="text-xs text-slate-400 max-w-xs mx-auto">
                The Control Center is restricted to authorized platform owners and staff members. Normal player accounts do not have permission to view or manage platform configuration.
              </p>
              <button
                type="button"
                onClick={() => onScreenChange('home')}
                className="px-5 py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold"
              >
                Return to Home
              </button>
            </div>
          )
        )}

        {/* Private URL-Based Staff Invitation & Team Conditions Modal (authenticated invited user) */}
        {staffInviteId && user && activeScreen !== 'splash' && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-[#11151E] border border-indigo-500/50 p-4 space-y-3 shadow-2xl">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-300">
                    Private Staff Invitation
                  </p>
                  <h3 className="text-base font-extrabold text-white">
                    Review Role &amp; Team Conditions
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={dismissStaffInviteParams}
                  className="text-xs text-slate-400 hover:text-white px-2 py-1"
                >
                  ✕
                </button>
              </div>

              {staffInviteLoading ? (
                <p className="text-xs text-slate-400 py-6 text-center">
                  Loading invitation details...
                </p>
              ) : staffInviteError && !staffInviteDetails ? (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-200">
                    {staffInviteError}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      className="flex-1 min-h-[40px] rounded-xl bg-amber-500 text-slate-950 text-xs font-bold"
                    >
                      Switch Account
                    </button>
                    <button
                      type="button"
                      onClick={dismissStaffInviteParams}
                      className="px-4 min-h-[40px] rounded-xl bg-[#181D29] border border-[#232A3B] text-xs font-semibold text-slate-300"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ) : staffInviteDetails ? (
                <div className="space-y-3 text-xs">
                  <div className="p-3 rounded-xl bg-[#0D1017] border border-[#232A3B] space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-white">
                        {staffInviteDetails.name}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-[10px] font-bold">
                        {getStaffRoleTemplate(staffInviteDetails.role).badgeEmoji}{' '}
                        {getStaffRoleTemplate(staffInviteDetails.role).label}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">{staffInviteDetails.email}</p>
                    {staffInviteDetails.jobDescription && (
                      <p className="text-[11px] text-slate-200 pt-1">
                        {staffInviteDetails.jobDescription}
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-2 pt-1.5 text-[11px]">
                      <div className="p-2 rounded-lg bg-[#141926] border border-[#232A3B]">
                        <span className="text-slate-400 block text-[10px]">Monthly Salary</span>
                        <span className="font-bold text-amber-300">
                          {staffInviteDetails.salaryCurrency || 'NGN'}{' '}
                          {Number(staffInviteDetails.salaryNgn || 0).toLocaleString()}
                        </span>
                      </div>
                      <div className="p-2 rounded-lg bg-[#141926] border border-[#232A3B]">
                        <span className="text-slate-400 block text-[10px]">Schedule &amp; Payday</span>
                        <span className="font-semibold text-white truncate block">
                          {staffInviteDetails.workSchedule || 'Standard'}
                        </span>
                        <span className="text-[10px] text-slate-400 block">
                          {staffInviteDetails.paydayRule || '28th monthly'} (
                          {staffInviteDetails.firstMonthRule === 'next_cycle'
                            ? 'Starts next cycle'
                            : 'Pro-rated 1st month'}
                          )
                        </span>
                      </div>
                    </div>
                  </div>

                  {staffInviteDetails.teamConditions && (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-100 whitespace-pre-wrap">
                      <p className="font-bold text-amber-300 mb-1">Team Terms &amp; Guidelines</p>
                      {staffInviteDetails.teamConditions}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold text-slate-200">
                      Confirm all {TEAM_CONDITION_CHECKLIST.length} mandatory checkpoints:
                    </p>
                    {TEAM_CONDITION_CHECKLIST.map((item) => (
                      <label
                        key={item.key}
                        className="flex items-start gap-2 p-2 rounded-lg bg-[#0D1017] border border-[#232A3B] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(staffInviteChecks[item.key])}
                          onChange={(e) =>
                            setStaffInviteChecks((prev) => ({
                              ...prev,
                              [item.key]: e.target.checked,
                            }))
                          }
                          className="mt-0.5 accent-amber-500 shrink-0"
                        />
                        <span className="text-[11px] text-slate-200 leading-snug">
                          <span className="font-bold text-white">{item.label}:</span>{' '}
                          {item.description}
                        </span>
                      </label>
                    ))}
                  </div>

                  {staffInviteError && (
                    <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-500/40 text-[11px] text-red-200">
                      {staffInviteError}
                    </div>
                  )}

                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      disabled={
                        staffInviteSubmitting ||
                        !TEAM_CONDITION_CHECKLIST.every((c) => staffInviteChecks[c.key])
                      }
                      onClick={() => void handleAcceptStaffInvite()}
                      className="flex-1 min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-extrabold text-xs disabled:opacity-40"
                    >
                      {staffInviteSubmitting ? 'Submitting...' : 'Accept Conditions & Join Team'}
                    </button>
                    <button
                      type="button"
                      onClick={dismissStaffInviteParams}
                      className="px-4 min-h-[44px] rounded-xl bg-[#181D29] border border-[#232A3B] text-xs font-semibold text-slate-300"
                    >
                      Later
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Tab Navigation */}
      {showBottomTabs && (
        <nav className="shrink-0 grid grid-cols-5 h-16 bg-[#11151E] border-t border-[#232A3B] px-1">
          {[
            { id: 'home' as MobileScreen, label: t('nav.home'), icon: Home },
            { id: 'games' as MobileScreen, label: t('nav.games'), icon: Grid },
            { id: 'wallet' as MobileScreen, label: t('nav.wallet'), icon: Wallet },
            { id: 'winners' as MobileScreen, label: 'Winners', icon: Trophy },
            { id: 'profile' as MobileScreen, label: t('nav.profile'), icon: UserIcon },
          ].map((tab) => {
            const active = activeScreen === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onScreenChange(tab.id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] ${
                  active ? 'text-amber-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <tab.icon className="w-4 h-4" />
                <span className="text-[10px] font-semibold">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
};
