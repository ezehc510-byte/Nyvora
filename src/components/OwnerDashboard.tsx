import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Ban,
  Briefcase,
  Building2,
  Calendar,
  Car,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  CreditCard,
  Database,
  DollarSign,
  Edit3,
  FileText,
  Gamepad2,
  Gift,
  Globe,
  Image,
  KeyRound,
  Laptop,
  Layers,
  Lock,
  Mail,
  Megaphone,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Star,
  Ticket,
  Trash2,
  Trophy,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  CARD_MEDIA_ACCEPT,
  compressImageFileToDataUrl,
  extractImageIdFromUrl,
  fileToDataUrl,
  inferCardMediaType,
  isVideoFile,
  normalizePrizeImageList,
  validateCardMediaFile,
} from '../lib/imageUtils';
import { DEFAULT_GAME_TYPES } from '../lib/firebaseGameRestoration';
import { CARD_TOTAL_SLOTS, getSymbolForNumber } from '../lib/numberSymbols';
import {
  ASSIGNABLE_STAFF_ROLES,
  STAFF_ROLE_TEMPLATES,
  getStaffRoleTemplate,
  isStaffRole,
} from '../lib/staffRoleTemplates';
import type {
  AnnouncementItem,
  CardRoundAccountingItem,
  CardShowcaseStyle,
  CardVisibility,
  DailyPostItem,
  DrawRuleMode,
  FinancialLedgerSummary,
  NyvoraCard,
  OwnerDashboardData,
  OwnerUserSummary,
  PayoutMode,
  PayrollFirstMonthRule,
  PlatformConfigResponse,
  PrizeImageItem,
  PrizeItem,
  PrizeSpec,
  PrizeType,
  StaffIdentityVerificationItem,
  StaffInvitationItem,
  StaffMemberItem,
  StaffPayoutAccountItem,
  StaffPayrollRecordItem,
  StaffPermission,
  StaffRole,
  StaffWarningItem,
  User,
  WinnerPayoutChoiceItem,
} from '../types/nyvora';

interface OwnerDashboardProps {
  user: User | null;
  cards: NyvoraCard[];
  platformConfig: PlatformConfigResponse | null;
  activeCurrencyCode: string;
  initialTab?: string;
  onBackHome: () => void;
  onRefreshAll: () => Promise<void>;
  onOpenCardDetail: (cardId: string) => void;
  showToast: (msg: string) => void;
  setErrorBanner: (msg: string | null) => void;
}

type OwnerTab =
  | 'overview'
  | 'games'
  | 'announcements'
  | 'staff'
  | 'users'
  | 'payments'
  | 'numbers'
  | 'support'
  | 'modules'
  | 'audit'
  | 'withdrawals'
  | 'splits'
  | 'ads';

const DELEGATABLE_PERMISSION_LABELS: Array<{ key: StaffPermission; label: string }> = [
  { key: 'view_overview', label: 'View Overview' },
  { key: 'manage_cards', label: 'Manage Cards & Prizes' },
  { key: 'manage_pricing', label: 'Manage Pricing & Splits' },
  { key: 'manage_draws', label: 'Manage Draws & Winners' },
  { key: 'manage_announcements', label: 'Manage Announcements' },
  { key: 'manage_users', label: 'Manage Users & Bans' },
  { key: 'manage_support', label: 'Manage Support Inbox' },
  { key: 'manage_modules', label: 'Manage Work Modules' },
  { key: 'view_financials', label: 'View Financials & Payments' },
  { key: 'manage_ads', label: 'Manage Ads' },
  { key: 'view_audit', label: 'View Audit & FX' },
];

const ROLE_DEFAULT_PERMISSIONS_MAP: Record<Exclude<StaffRole, 'owner'>, StaffPermission[]> = {
  worker: STAFF_ROLE_TEMPLATES.worker.defaultPermissions,
  support: STAFF_ROLE_TEMPLATES.support.defaultPermissions,
  ambassador: STAFF_ROLE_TEMPLATES.ambassador.defaultPermissions,
  moderator: STAFF_ROLE_TEMPLATES.moderator.defaultPermissions,
  payments_assistant: STAFF_ROLE_TEMPLATES.payments_assistant.defaultPermissions,
  game_manager: STAFF_ROLE_TEMPLATES.game_manager.defaultPermissions,
  content_manager: STAFF_ROLE_TEMPLATES.content_manager.defaultPermissions,
  admin: STAFF_ROLE_TEMPLATES.admin.defaultPermissions,
};

function computeLiveCardBreakdown(params: {
  totalSlots: number;
  priceNgn: number;
  payoutMode: PayoutMode;
  commissionPct: number;
  ownerPct?: number;
  fixedWinnerPayoutNgn: number;
}) {
  const numberCount = Math.max(1, Math.trunc(Number(params.totalSlots) || 0));
  const pricePerNumberNgn = Math.max(0, Number(params.priceNgn) || 0);
  const totalCollectedNgn = Number((numberCount * pricePerNumberNgn).toFixed(2));
  const clampedCommPct = Math.max(0, Math.min(95, Number(params.commissionPct) || 0));
  const clampedOwnerPct = Math.max(0, Math.min(95 - clampedCommPct, Number(params.ownerPct) || 0));
  const winnerPayoutNgn =
    params.payoutMode === 'fixed_payout' && Number.isFinite(params.fixedWinnerPayoutNgn) && params.fixedWinnerPayoutNgn > 0
      ? Number(Math.min(totalCollectedNgn, params.fixedWinnerPayoutNgn).toFixed(2))
      : Number((totalCollectedNgn * (1 - (clampedCommPct + clampedOwnerPct) / 100)).toFixed(2));
  const remainingPool = Math.max(0, totalCollectedNgn - winnerPayoutNgn);
  const ownerShareNgn =
    params.payoutMode === 'fixed_payout'
      ? Number(Math.min(remainingPool, totalCollectedNgn * (clampedOwnerPct / 100)).toFixed(2))
      : Number((totalCollectedNgn * (clampedOwnerPct / 100)).toFixed(2));
  const platformShareNgn = Number(Math.max(0, remainingPool - ownerShareNgn).toFixed(2));
  const effectiveCommissionPct =
    totalCollectedNgn > 0 ? Number(((platformShareNgn / totalCollectedNgn) * 100).toFixed(2)) : clampedCommPct;
  const effectiveOwnerPct =
    totalCollectedNgn > 0 ? Number(((ownerShareNgn / totalCollectedNgn) * 100).toFixed(2)) : clampedOwnerPct;
  return {
    numberCount,
    pricePerNumberNgn,
    totalCollectedNgn,
    winnerPayoutNgn,
    platformShareNgn,
    ownerShareNgn,
    effectiveCommissionPct,
    effectiveOwnerPct,
  };
}

interface UserActivityResponse {
  ok: boolean;
  userId: string;
  wallet: {
    canonicalBalanceNgn: number;
    displayBalance?: string;
    transactions?: Array<{
      id: string;
      type: string;
      formattedAmount: string;
      description: string;
      createdAt: string;
    }>;
  };
  tickets: Array<{
    cardId: string;
    number: number;
    roundNumber: number;
    amountNgn: number;
    createdAt: string;
  }>;
  paymentIntents: Array<Record<string, unknown>>;
  messages: Array<Record<string, unknown>>;
  auditLogs: Array<{ id: string; eventType: string; createdAt: string; details: Record<string, unknown> }>;
}

export const OwnerDashboard: React.FC<OwnerDashboardProps> = ({
  user,
  cards,
  platformConfig,
  initialTab,
  onBackHome,
  onRefreshAll,
  onOpenCardDetail,
  showToast,
  setErrorBanner,
}) => {
  const ownerEmail = (user?.email || '').trim().toLowerCase();
  const isOwner = user?.role === 'owner' || ownerEmail === 'ezehc510@gmail.com';
  const hasDashboardAccess = Boolean(user && (isStaffRole(user.role) || ownerEmail === 'ezehc510@gmail.com'));

  const [tab, setTab] = useState<OwnerTab>('overview');
  const [data, setData] = useState<OwnerDashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [gamesErrorBanner, setGamesErrorBanner] = useState<string | null>(null);
  const [restoringFd53, setRestoringFd53] = useState(false);
  const [restoreSummary, setRestoreSummary] = useState<{
    restoredCards: Array<{ cardId: string; title: string; totalSlots: number; entryPriceNgn: number }>;
    skippedCards: Array<{ cardId: string; title: string; reason: string }>;
    restoredGameTypes: string[];
    unrecoverableNotice: string;
  } | null>(null);

  const viewerPermissions = useMemo<StaffPermission[]>(
    () => (data?.viewerPermissions && data.viewerPermissions.length > 0 ? data.viewerPermissions : user?.permissions || []),
    [data?.viewerPermissions, user?.permissions]
  );

  const hasPerm = useCallback(
    (perm: StaffPermission) => isOwner || viewerPermissions.includes(perm),
    [isOwner, viewerPermissions]
  );

  const reportGamesError = (msg: string) => {
    setGamesErrorBanner(msg);
    setErrorBanner(msg);
  };

  // Users tab state
  const [userSearch, setUserSearch] = useState('');
  const [activityUser, setActivityUser] = useState<OwnerUserSummary | null>(null);
  const [activityDetail, setActivityDetail] = useState<UserActivityResponse | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);
  const [messageTarget, setMessageTarget] = useState<OwnerUserSummary | null>(null);
  const [messageSubject, setMessageSubject] = useState('Notice from Nyvora Owner');
  const [messageBody, setMessageBody] = useState('');
  const [messageCategory, setMessageCategory] = useState('owner_notice');
  const [banReasonMap, setBanReasonMap] = useState<Record<string, string>>({});

  // Payments tab state
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<
    'all' | 'pending' | 'settled' | 'failed' | 'cancelled' | 'reversed'
  >('all');
  const [paymentProviderFilter, setPaymentProviderFilter] = useState<string>('all');
  const [paymentSearch, setPaymentSearch] = useState('');

  // Numbers & Winners tab state
  const [numberSearch, setNumberSearch] = useState('');

  // Future Game Builder tab state
  const [newCardNumber, setNewCardNumber] = useState('5');
  const [newCardEmoji, setNewCardEmoji] = useState(getSymbolForNumber(5));
  const [newCardTitle, setNewCardTitle] = useState('Royal Crown ₦1,500');
  const [newCardPrice, setNewCardPrice] = useState('1500');
  const [newCardSlots, setNewCardSlots] = useState('100');
  const [newCardWinnersCount, setNewCardWinnersCount] = useState('1');
  const [newCardPrizeTiers, setNewCardPrizeTiers] = useState('');
  const [newCardPayoutMode, setNewCardPayoutMode] = useState<PayoutMode>('commission_percent');
  const [newCardCommissionPct, setNewCardCommissionPct] = useState('10');
  const [newCardOwnerPct, setNewCardOwnerPct] = useState('0');
  const [newCardAdRevPct, setNewCardAdRevPct] = useState('100');
  const [newCardWinnerPayoutNgn, setNewCardWinnerPayoutNgn] = useState('');
  const [newCardGameType, setNewCardGameType] = useState('standard_100');
  const [newCardShowcaseStyle, setNewCardShowcaseStyle] = useState<CardShowcaseStyle>('standard');

  // Announcements Tab state
  const [annEditingId, setAnnEditingId] = useState<string | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annPriority, setAnnPriority] = useState<'normal' | 'important' | 'urgent'>('normal');
  const [annAudience, setAnnAudience] = useState<'all' | 'players' | 'verified_players' | 'staff'>('all');
  const [annScheduledAt, setAnnScheduledAt] = useState('');
  const [annPinned, setAnnPinned] = useState(false);
  const [annSendPush, setAnnSendPush] = useState(true);
  const [annSaving, setAnnSaving] = useState(false);

  // Daily Nyvora Posts state
  const [dpEditingId, setDpEditingId] = useState<string | null>(null);
  const [dpTitle, setDpTitle] = useState('');
  const [dpContent, setDpContent] = useState('');
  const [dpPostType, setDpPostType] = useState('daily_update');
  const [dpSaving, setDpSaving] = useState(false);
  const [dpAiBusy, setDpAiBusy] = useState(false);

  // Winner Payout Fulfillment state
  const [payoutAppointmentMap, setPayoutAppointmentMap] = useState<Record<string, string>>({});
  const [payoutStatusMap, setPayoutStatusMap] = useState<Record<string, string>>({});
  const [payoutAdminNoteMap, setPayoutAdminNoteMap] = useState<Record<string, string>>({});
  const [payoutSavingId, setPayoutSavingId] = useState<string | null>(null);

  // Staff & Workers Hub state (Owner Only)
  const [staffSubTab, setStaffSubTab] = useState<'roster' | 'invite' | 'approvals' | 'kyc_payout' | 'payroll'>('roster');
  const [staffUsername, setStaffUsername] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<Exclude<StaffRole, 'owner'>>('worker');
  const [staffPermissions, setStaffPermissions] = useState<StaffPermission[]>(ROLE_DEFAULT_PERMISSIONS_MAP.worker);
  const [staffSaving, setStaffSaving] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [editStaffRole, setEditStaffRole] = useState<Exclude<StaffRole, 'owner'>>('worker');
  const [editStaffPermissions, setEditStaffPermissions] = useState<StaffPermission[]>([]);
  const [editStaffPassword, setEditStaffPassword] = useState('');

  // Staff Invitation Form state
  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invRole, setInvRole] = useState<Exclude<StaffRole, 'owner'>>('support');
  const [invSalaryNgn, setInvSalaryNgn] = useState(String(STAFF_ROLE_TEMPLATES.support.defaultSalaryNgn));
  const [invSalaryCurrency, setInvSalaryCurrency] = useState('NGN');
  const [invPaydayRule, setInvPaydayRule] = useState('28th of every month');
  const [invFirstMonthRule, setInvFirstMonthRule] = useState<PayrollFirstMonthRule>('prorate');
  const [invSchedule, setInvSchedule] = useState(STAFF_ROLE_TEMPLATES.support.defaultSchedule);
  const [invJobDesc, setInvJobDesc] = useState(STAFF_ROLE_TEMPLATES.support.defaultJobDescription);
  const [invConditions, setInvConditions] = useState(STAFF_ROLE_TEMPLATES.support.teamConditions);
  const [invInitialStatus, setInvInitialStatus] = useState<'active' | 'pending'>('active');
  const [invRequireTerms, setInvRequireTerms] = useState(true);
  const [invCredentialMode, setInvCredentialMode] = useState<'setup_link' | 'temp_password'>('temp_password');
  const [invPermissions, setInvPermissions] = useState<StaffPermission[]>(STAFF_ROLE_TEMPLATES.support.defaultPermissions);
  const [oneTimeReveal, setOneTimeReveal] = useState<{
    email: string;
    role: string;
    setupLink: string;
    tempPassword: string | null;
  } | null>(null);

  // Staff Roster Modals / Drawers state
  const [salaryEditStaffId, setSalaryEditStaffId] = useState<string | null>(null);
  const [salaryDraftNgn, setSalaryDraftNgn] = useState('');
  const [salaryDraftCurr, setSalaryDraftCurr] = useState('NGN');
  const [salaryDraftPayday, setSalaryDraftPayday] = useState('28th of every month');
  const [salaryDraftFirstMonth, setSalaryDraftFirstMonth] = useState<PayrollFirstMonthRule>('prorate');
  const [salaryDraftSchedule, setSalaryDraftSchedule] = useState('');

  const [taskTargetStaffId, setTaskTargetStaffId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskPriority, setTaskPriority] = useState<'low' | 'normal' | 'high' | 'urgent'>('normal');
  const [taskDeadline, setTaskDeadline] = useState('');

  const [warnTargetStaffId, setWarnTargetStaffId] = useState<string | null>(null);
  const [warnSeverity, setWarnSeverity] = useState<'notice' | 'warning' | 'final_warning' | 'suspension'>('warning');
  const [warnReason, setWarnReason] = useState('');

  const [activityStaffEmail, setActivityStaffEmail] = useState<string | null>(null);
  const [kycNoteMap, setKycNoteMap] = useState<Record<string, string>>({});
  const [payoutNoteMap, setPayoutNoteMap] = useState<Record<string, string>>({});
  const [payrollCycleMonth, setPayrollCycleMonth] = useState(() => {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
  const [payrollRefMap, setPayrollRefMap] = useState<Record<string, string>>({});
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  // Prize configuration
  const [newCardPrizeType, setNewCardPrizeType] = useState<PrizeType>('cash');
  const [carBrand, setCarBrand] = useState('Lexus');
  const [carModel, setCarModel] = useState('RX 350');
  const [carYear, setCarYear] = useState('2013');
  const [carTrim, setCarTrim] = useState('Tokunbo AWD');
  const [carCondition, setCarCondition] = useState('Foreign-used (Tokunbo), professionally inspected before delivery');
  const [carEstimatedValueNgn, setCarEstimatedValueNgn] = useState('28500000');
  const [carMileage, setCarMileage] = useState('Est. 68,000 – 85,000 mi');
  const [carColor, setCarColor] = useState('Silver');
  const [carInspectionStatus, setCarInspectionStatus] = useState('Multi-point mechanical, diagnostic & title inspection');
  const [carVin, setCarVin] = useState('2T2BK1BA4DC089421');
  const [carDescription, setCarDescription] = useState('Foreign-used Tokunbo luxury SUV inspected before handover');

  const [prizeTitle, setPrizeTitle] = useState('');
  const [prizeBrand, setPrizeBrand] = useState('');
  const [prizeModel, setPrizeModel] = useState('');
  const [prizeCondition, setPrizeCondition] = useState('Brand New Sealed');
  const [prizeSpecs, setPrizeSpecs] = useState('');
  const [prizeColor, setPrizeColor] = useState('');
  const [prizeEstimatedValueNgn, setPrizeEstimatedValueNgn] = useState('');
  const [prizeDescription, setPrizeDescription] = useState('');

  // Prize Image upload & AI generation (>3 photos supported, up to 16)
  const [prizeImageId, setPrizeImageId] = useState<string | null>(null);
  const [prizeImageUrl, setPrizeImageUrl] = useState<string | null>(null);
  const [prizeImageSource, setPrizeImageSource] = useState<string | null>(null);
  const [prizeImages, setPrizeImages] = useState<PrizeImageItem[]>([]);
  const [prizePhotoUrlInput, setPrizePhotoUrlInput] = useState('');
  const [generatingPrizeImage, setGeneratingPrizeImage] = useState(false);
  const [uploadingPrizeImage, setUploadingPrizeImage] = useState(false);

  // Draw Rules, Automation & Visibility
  const [drawRuleMode, setDrawRuleMode] = useState<DrawRuleMode>('auto_when_full');
  const [autoDrawWhenFull, setAutoDrawWhenFull] = useState(true);
  const [drawRulesText, setDrawRulesText] = useState('');
  const [cardTimeoutSec, setCardTimeoutSec] = useState('600');
  const [autoRenew, setAutoRenew] = useState(true);
  const [cardVisibility, setCardVisibility] = useState<CardVisibility>('public');
  const [allowedCountries, setAllowedCountries] = useState<string[]>([]);
  const [inviteCode, setInviteCode] = useState('');

  // Active Card Edit Modal state
  const [editingCard, setEditingCard] = useState<NyvoraCard | null>(null);
  const [editCardTitle, setEditCardTitle] = useState('');
  const [editCardPrice, setEditCardPrice] = useState('');
  const [editCardSlots, setEditCardSlots] = useState('');
  const [editCardWinnersCount, setEditCardWinnersCount] = useState('1');
  const [editCardPayoutMode, setEditCardPayoutMode] = useState<PayoutMode>('commission_percent');
  const [editCardCommissionPct, setEditCardCommissionPct] = useState('10');
  const [editCardOwnerPct, setEditCardOwnerPct] = useState('0');
  const [editCardWinnerPayoutNgn, setEditCardWinnerPayoutNgn] = useState('');
  const [editCardPrizeType, setEditCardPrizeType] = useState<PrizeType>('cash');
  const [editCardGameType, setEditCardGameType] = useState('');
  const [editCardShowcaseStyle, setEditCardShowcaseStyle] = useState<CardShowcaseStyle>('standard');
  const [editCarBrand, setEditCarBrand] = useState('');
  const [editCarModel, setEditCarModel] = useState('');
  const [editCarYear, setEditCarYear] = useState('');
  const [editCarTrim, setEditCarTrim] = useState('');
  const [editCarCondition, setEditCarCondition] = useState('');
  const [editCarColor, setEditCarColor] = useState('');
  const [editCarEstimatedValueNgn, setEditCarEstimatedValueNgn] = useState('');
  const [editCarMileage, setEditCarMileage] = useState('');
  const [editCarInspectionStatus, setEditCarInspectionStatus] = useState('');
  const [editCarVin, setEditCarVin] = useState('');
  const [editCarDescription, setEditCarDescription] = useState('');
  const [editPrizeTitle, setEditPrizeTitle] = useState('');
  const [editPrizeBrand, setEditPrizeBrand] = useState('');
  const [editPrizeModel, setEditPrizeModel] = useState('');
  const [editPrizeCondition, setEditPrizeCondition] = useState('');
  const [editPrizeSpecs, setEditPrizeSpecs] = useState('');
  const [editPrizeColor, setEditPrizeColor] = useState('');
  const [editPrizeEstimatedValueNgn, setEditPrizeEstimatedValueNgn] = useState('');
  const [editPrizeDescription, setEditPrizeDescription] = useState('');
  const [editPrizeImageId, setEditPrizeImageId] = useState<string | null>(null);
  const [editPrizeImageUrl, setEditPrizeImageUrl] = useState<string | null>(null);
  const [editPrizeImageSource, setEditPrizeImageSource] = useState<string | null>(null);
  const [editPrizeImages, setEditPrizeImages] = useState<PrizeImageItem[]>([]);
  const [editPrizePhotoUrlInput, setEditPrizePhotoUrlInput] = useState('');
  const [editDrawRuleMode, setEditDrawRuleMode] = useState<DrawRuleMode>('auto_when_full');
  const [editAutoDrawWhenFull, setEditAutoDrawWhenFull] = useState(true);
  const [editDrawRulesText, setEditDrawRulesText] = useState('');
  const [editTimeoutSec, setEditTimeoutSec] = useState('600');
  const [editAutoRenew, setEditAutoRenew] = useState(true);
  const [editVisibility, setEditVisibility] = useState<CardVisibility>('public');
  const [editAllowedCountries, setEditAllowedCountries] = useState<string[]>([]);
  const [editInviteCode, setEditInviteCode] = useState('');

  // Prize Library state
  const [prizeSearch, setPrizeSearch] = useState('');
  const [prizeStatusFilter, setPrizeStatusFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [selectedLibraryPrizeId, setSelectedLibraryPrizeId] = useState('');
  const [showPrizeForm, setShowPrizeForm] = useState(false);
  const [editingPrizeItem, setEditingPrizeItem] = useState<PrizeItem | null>(null);
  const [libPrizeName, setLibPrizeName] = useState('');
  const [libPrizeCategory, setLibPrizeCategory] = useState('Vehicles');
  const [libPrizeType, setLibPrizeType] = useState<PrizeType>('car');
  const [libPrizeValueNgn, setLibPrizeValueNgn] = useState('28500000');
  const [libPrizeCurrency, setLibPrizeCurrency] = useState('NGN');
  const [libPrizeDesc, setLibPrizeDesc] = useState('');
  const [libPrizeImageUrl, setLibPrizeImageUrl] = useState('');
  const [libPrizeImageSource, setLibPrizeImageSource] = useState('upload');
  const [libPrizeImages, setLibPrizeImages] = useState<PrizeImageItem[]>([]);
  const [libPrizeUrlInput, setLibPrizeUrlInput] = useState('');
  const [libCarBrand, setLibCarBrand] = useState('');
  const [libCarModel, setLibCarModel] = useState('');
  const [libCarYear, setLibCarYear] = useState('2024');
  const [libCarTrim, setLibCarTrim] = useState('');
  const [libCarCondition, setLibCarCondition] = useState('Foreign-used (Tokunbo)');
  const [libCarMileage, setLibCarMileage] = useState('');
  const [libCarColor, setLibCarColor] = useState('');
  const [libCarVin, setLibCarVin] = useState('');
  const [libUploadingImage, setLibUploadingImage] = useState(false);
  const [libGeneratingImage, setLibGeneratingImage] = useState(false);

  const [newGameTypeKey, setNewGameTypeKey] = useState('');
  const [newGameTypeName, setNewGameTypeName] = useState('');
  const [newGameTypeDesc, setNewGameTypeDesc] = useState('');
  const [newGameTypeMinSlots, setNewGameTypeMinSlots] = useState('10');
  const [newGameTypeMaxSlots, setNewGameTypeMaxSlots] = useState('1000');
  const [newGameTypeMultiWinner, setNewGameTypeMultiWinner] = useState(true);
  const [newGameTypeVehicle, setNewGameTypeVehicle] = useState(false);

  // Work Modules tab state
  const [activeModuleKey, setActiveModuleKey] = useState('help_centre');
  const [showNewModuleForm, setShowNewModuleForm] = useState(false);
  const [newModTitle, setNewModTitle] = useState('');
  const [newModCategory, setNewModCategory] = useState('operations');
  const [newModDesc, setNewModDesc] = useState('');
  const [newModFields, setNewModFields] = useState('notes,owner');
  const [newRecTitle, setNewRecTitle] = useState('');
  const [newRecPriority, setNewRecPriority] = useState('normal');
  const [newRecAssignedTo, setNewRecAssignedTo] = useState('');
  const [newRecNotes, setNewRecNotes] = useState('');
  const [ticketReplyMap, setTicketReplyMap] = useState<Record<string, string>>({});
  const [supportStatusFilter, setSupportStatusFilter] = useState<'all' | 'open' | 'pending' | 'resolved' | 'closed'>('all');
  const [expandedSupportId, setExpandedSupportId] = useState<string | null>(null);

  // Withdrawals state & handlers
  const [wdPayoutRail, setWdPayoutRail] = useState<'bank_transfer' | 'crypto'>('bank_transfer');
  const [wdAmount, setWdAmount] = useState('');
  const [wdBankCode, setWdBankCode] = useState('044');
  const [wdAccountNumber, setWdAccountNumber] = useState('');
  const [wdAccountName, setWdAccountName] = useState('Platform Owner');
  const [wdCryptoNetwork, setWdCryptoNetwork] = useState('USDT_TRC20');
  const [wdCryptoAddress, setWdCryptoAddress] = useState('');
  const [submittingWd, setSubmittingWd] = useState(false);
  const [wdPurchaseSearch, setWdPurchaseSearch] = useState('');
  const [wdRoundFilter, setWdRoundFilter] = useState<'all' | 'active' | 'completed'>('all');

  const handleRequestWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(wdAmount);
    if (!Number.isFinite(amt) || amt <= 1000) {
      showToast('Enter valid amount (>₦1,000)');
      return;
    }
    const available = data?.financialLedger?.availableWithdrawalBalanceNgn ?? data?.earningsSummary?.withdrawalReadyBalanceNgn ?? 0;
    if (amt > available) {
      showToast(`Amount (₦${amt.toLocaleString()}) exceeds available balance (₦${available.toLocaleString()})`);
      return;
    }
    if (wdPayoutRail === 'bank_transfer' && !wdAccountNumber.trim()) {
      showToast('Enter bank account number');
      return;
    }
    if (wdPayoutRail === 'crypto' && !wdCryptoAddress.trim()) {
      showToast('Enter crypto wallet address');
      return;
    }
    setSubmittingWd(true);
    try {
      const res = await apiRequest<{ ok: boolean; withdrawal?: any; error?: any }>('/api/v1/owner/withdrawals/request', {
        method: 'POST',
        body: JSON.stringify({
          payoutRail: wdPayoutRail,
          amountNgn: amt,
          bankCode: wdBankCode,
          accountNumber: wdAccountNumber.trim(),
          accountName: wdAccountName.trim(),
          cryptoNetwork: wdCryptoNetwork,
          cryptoAddress: wdCryptoAddress.trim(),
        }),
      });
      if (res.ok) {
        showToast('Withdrawal requested successfully');
        setWdAmount('');
        setWdAccountNumber('');
        setWdCryptoAddress('');
        void loadDashboard(true);
      } else {
        showToast(res.error?.message || 'Failed to request withdrawal');
      }
    } catch {
      showToast('Error requesting withdrawal');
    } finally {
      setSubmittingWd(false);
    }
  };

  const handleUpdateWithdrawalStatus = async (id: string, status: string) => {
    try {
      const res = await apiRequest<{ ok: boolean; error?: any }>(`/api/v1/owner/withdrawals/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        showToast(`Withdrawal status updated to ${status}`);
        void loadDashboard(true);
      } else {
        showToast('Failed to update status');
      }
    } catch {
      showToast('Error updating status');
    }
  };

  // Ads Manager & Revenue Share state & handlers
  const [adTitle, setAdTitle] = useState('');
  const [adMediaType, setAdMediaType] = useState<'banner' | 'interstitial' | 'sponsored_card' | 'native'>('banner');
  const [adMediaUrl, setAdMediaUrl] = useState('');
  const [adDestinationUrl, setAdDestinationUrl] = useState('');
  const [adNetworkType, setAdNetworkType] = useState<'direct' | 'adsense' | 'admob' | 'sponsor'>('direct');
  const [adRevenueInput, setAdRevenueInput] = useState('0');
  const [submittingAd, setSubmittingAd] = useState(false);

  const [adOwnerSharePct, setAdOwnerSharePct] = useState('70');
  const [adPlacementRules, setAdPlacementRules] = useState('Home banner + card detail footer (max 1 sponsored slot per view)');
  const [adEstimatedCpm, setAdEstimatedCpm] = useState('1500');
  const [adEstimatedCpc, setAdEstimatedCpc] = useState('35');
  const [savingAdConfig, setSavingAdConfig] = useState(false);

  // Controlled state for Card Revenue Splits tab
  const [splitDrafts, setSplitDrafts] = useState<
    Record<
      string,
      {
        payoutMode: PayoutMode;
        commissionPct: string;
        ownerPct: string;
        adRevenuePct: string;
        winnerPayoutNgn: string;
      }
    >
  >({});

  const handleCreateAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adTitle.trim() || !adMediaUrl.trim() || !adDestinationUrl.trim()) {
      showToast('Title, media URL and destination URL are required');
      return;
    }
    setSubmittingAd(true);
    try {
      const res = await apiRequest<{ ok: boolean; ad?: any; error?: any }>('/api/v1/owner/ads', {
        method: 'POST',
        body: JSON.stringify({
          title: adTitle.trim(),
          mediaType: adMediaType,
          mediaUrl: adMediaUrl.trim(),
          destinationUrl: adDestinationUrl.trim(),
          networkType: adNetworkType,
          revenueNgn: Math.max(0, Number(adRevenueInput) || 0),
          status: 'active',
        }),
      });
      if (res.ok) {
        showToast('Ad created successfully');
        setAdTitle('');
        setAdMediaUrl('');
        setAdDestinationUrl('');
        setAdRevenueInput('0');
        void loadDashboard(true);
      } else {
        showToast('Failed to create ad');
      }
    } catch {
      showToast('Error creating ad');
    } finally {
      setSubmittingAd(false);
    }
  };

  const handleSaveAdRevenueConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAdConfig(true);
    try {
      const ownerPct = Math.max(0, Math.min(100, Number(adOwnerSharePct) || 70));
      const ownerBps = Math.round(ownerPct * 100);
      const platformBps = Math.max(0, 10000 - ownerBps);
      await apiRequest('/admin/config', {
        method: 'PATCH',
        body: JSON.stringify({
          adOwnerShareBps: ownerBps,
          adPlatformShareBps: platformBps,
          adPlacementRules: adPlacementRules.trim(),
          estimatedCpmNgn: Math.max(0, Number(adEstimatedCpm) || 0),
          estimatedCpcNgn: Math.max(0, Number(adEstimatedCpc) || 0),
        }),
      });
      showToast('Ad revenue split configuration saved');
      void loadDashboard(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save ad revenue config');
    } finally {
      setSavingAdConfig(false);
    }
  };

  const handleArchiveAd = async (id: string) => {
    try {
      await apiRequest<{ ok: boolean }>(`/api/v1/owner/ads/${id}/archive`, { method: 'POST' });
      showToast('Ad status toggled');
      void loadDashboard(true);
    } catch {
      showToast('Failed to toggle ad');
    }
  };

  const handleModerateSubmission = async (id: string, action: 'approve' | 'reject', rejectionReason = '') => {
    try {
      await apiRequest<{ ok: boolean }>(`/api/v1/owner/ad-submissions/${id}/moderate`, {
        method: 'POST',
        body: JSON.stringify({ action, rejectionReason }),
      });
      showToast(`Ad submission ${action}d`);
      void loadDashboard(true);
    } catch {
      showToast('Failed to moderate submission');
    }
  };

  const handleUpdateSplits = async (
    cardId: string,
    payload: {
      payoutMode: PayoutMode;
      commissionBps: number;
      ownerBps: number;
      adRevenueBps: number;
      winnerPayoutNgn?: number;
    }
  ) => {
    try {
      await apiRequest<{ ok: boolean }>(`/api/v1/owner/cards/${cardId}/splits`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      showToast('Card revenue splits updated');
      await Promise.all([loadDashboard(true), onRefreshAll()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update revenue splits');
    }
  };

  // Audit & Config tab state
  const [commissionPct, setCommissionPct] = useState('10');
  const [reservationTimeoutSec, setReservationTimeoutSec] = useState('600');
  const [maxReservationsPerUser, setMaxReservationsPerUser] = useState('20');
  const [defaultKycThresholdNgn, setDefaultKycThresholdNgn] = useState('500000');
  const [megaFirstPrizeNgn, setMegaFirstPrizeNgn] = useState('1000000000');
  const [megaSecondPrizeNgn, setMegaSecondPrizeNgn] = useState('30000000');
  const [lexusValueNgn, setLexusValueNgn] = useState('28500000');
  const [lexusMileage, setLexusMileage] = useState('');
  const [lexusInspection, setLexusInspection] = useState('');
  const [lexusVin, setLexusVin] = useState('');
  const [countrySearch, setCountrySearch] = useState('');
  const [savingAction, setSavingAction] = useState(false);

  const activeModuleKeyRef = useRef(activeModuleKey);
  activeModuleKeyRef.current = activeModuleKey;
  const newCardGameTypeRef = useRef(newCardGameType);
  newCardGameTypeRef.current = newCardGameType;

  const loadDashboard = useCallback(async (forceRefresh = true) => {
    if (!hasDashboardAccess) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiRequest<OwnerDashboardData & { ok?: boolean }>(
        forceRefresh === true ? '/owner/dashboard?refresh=1' : '/owner/dashboard',
        {
          skipCache: true,
          timeoutMs: 25000,
        }
      );
      setData(res);
      if (res.adRevenueConfig) {
        setAdOwnerSharePct(String(Math.round((res.adRevenueConfig.adOwnerShareBps ?? 7000) / 100)));
        if (res.adRevenueConfig.adPlacementRules) {
          setAdPlacementRules(res.adRevenueConfig.adPlacementRules);
        }
        if (typeof res.adRevenueConfig.estimatedCpmNgn === 'number') {
          setAdEstimatedCpm(String(res.adRevenueConfig.estimatedCpmNgn));
        }
        if (typeof res.adRevenueConfig.estimatedCpcNgn === 'number') {
          setAdEstimatedCpc(String(res.adRevenueConfig.estimatedCpcNgn));
        }
      }
      if (res.workModules?.length && !res.workModules.some((m) => m.moduleKey === activeModuleKeyRef.current)) {
        setActiveModuleKey(res.workModules[0].moduleKey);
      }
      if (res.gameTypes?.length && !res.gameTypes.some((g) => g.typeKey === newCardGameTypeRef.current)) {
        setNewCardGameType(res.gameTypes[0].typeKey);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load Control Center';
      setLoadError(msg);
      setErrorBanner(msg);
    } finally {
      setLoading(false);
    }
  }, [hasDashboardAccess, setErrorBanner]);

  useEffect(() => {
    void loadDashboard(false);
  }, [loadDashboard]);

  const visibleTabs = useMemo(
    () =>
      (
        [
          { id: 'overview', label: 'Overview', icon: Activity, allowed: hasPerm('view_overview') },
          { id: 'games', label: 'Games', icon: Gamepad2, allowed: hasPerm('manage_cards') || hasPerm('manage_draws') || hasPerm('manage_pricing') },
          { id: 'announcements', label: 'Announcements', icon: Megaphone, allowed: hasPerm('manage_announcements') },
          { id: 'staff', label: 'Staff & Workers', icon: KeyRound, allowed: isOwner },
          { id: 'users', label: 'Users', icon: Users, allowed: hasPerm('manage_users') },
          { id: 'payments', label: 'Payments', icon: CreditCard, allowed: hasPerm('view_financials') },
          { id: 'numbers', label: 'Numbers', icon: Trophy, allowed: hasPerm('manage_draws') || hasPerm('view_financials') },
          { id: 'support', label: 'Support', icon: Ticket, allowed: hasPerm('manage_support') },
          { id: 'modules', label: 'Modules', icon: Layers, allowed: hasPerm('manage_modules') },
          { id: 'withdrawals', label: 'Withdrawals', icon: CreditCard, allowed: isOwner },
          { id: 'splits', label: 'Revenue Splits', icon: Shield, allowed: hasPerm('manage_pricing') || hasPerm('view_financials') },
          { id: 'ads', label: 'Ads Manager', icon: Sparkles, allowed: hasPerm('manage_ads') },
          { id: 'audit', label: 'Audit & FX', icon: Database, allowed: hasPerm('view_audit') || hasPerm('manage_platform_config') },
        ] as const
      ).filter((t) => t.allowed),
    [hasPerm, isOwner]
  );

  useEffect(() => {
    if (!initialTab) return;
    const mapped =
      initialTab === 'winners' ? 'numbers' : initialTab === 'earnings' ? 'splits' : initialTab;
    if (visibleTabs.some((t) => t.id === mapped)) {
      setTab(mapped as OwnerTab);
    }
  }, [initialTab, visibleTabs]);

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.id === tab)) {
      setTab(visibleTabs[0].id);
    }
  }, [visibleTabs, tab]);

  useEffect(() => {
    if (!platformConfig) return;
    setCommissionPct(String(platformConfig.commissionPercent ?? 10));
    setReservationTimeoutSec(String(platformConfig.reservationTimeoutSec ?? 600));
    setMaxReservationsPerUser(String(platformConfig.maxReservationsPerUser ?? 20));
    setDefaultKycThresholdNgn(String(platformConfig.defaultKycThresholdNgn ?? 500000));
    setMegaFirstPrizeNgn(String(platformConfig.megaFirstPrizeNgn ?? 1000000000));
    setMegaSecondPrizeNgn(String(platformConfig.megaSecondPrizeNgn ?? 30000000));
    setLexusValueNgn(String(platformConfig.lexusPrize?.marketValueNgn ?? 28500000));
    setLexusMileage(platformConfig.lexusPrize?.estimatedMileage || '');
    setLexusInspection(platformConfig.lexusPrize?.inspectionStatus || '');
    setLexusVin(platformConfig.lexusPrize?.vin || '');
  }, [platformConfig]);

  const filteredUsers = useMemo(() => {
    const list = data?.users || [];
    const q = userSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
    );
  }, [data?.users, userSearch]);

  const filteredPayments = useMemo(() => {
    const list = data?.paymentHistory || [];
    const q = paymentSearch.trim().toLowerCase();
    return list.filter((p) => {
      if (paymentStatusFilter !== 'all' && p.status.toLowerCase() !== paymentStatusFilter) {
        return false;
      }
      if (paymentProviderFilter !== 'all' && p.provider.toLowerCase() !== paymentProviderFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.username.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.reference.toLowerCase().includes(q) ||
        p.intentId.toLowerCase().includes(q)
      );
    });
  }, [data?.paymentHistory, paymentStatusFilter, paymentProviderFilter, paymentSearch]);

  const filteredPurchases = useMemo(() => {
    const list = data?.numberPurchases || [];
    const q = numberSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (n) =>
        n.cardTitle.toLowerCase().includes(q) ||
        n.username.toLowerCase().includes(q) ||
        n.email.toLowerCase().includes(q) ||
        String(n.number).includes(q)
    );
  }, [data?.numberPurchases, numberSearch]);

  const activeModule = useMemo(
    () => (data?.workModules || []).find((m) => m.moduleKey === activeModuleKey) || null,
    [data?.workModules, activeModuleKey]
  );

  const activeModuleRecords = useMemo(
    () => (data?.workModuleRecords || []).filter((r) => r.moduleKey === activeModuleKey),
    [data?.workModuleRecords, activeModuleKey]
  );

  if (!hasDashboardAccess) {
    return (
      <div className="space-y-4 pt-6 text-center">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-red-500/15 border border-red-500/40 flex items-center justify-center text-red-400">
          <Lock className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-extrabold text-red-300">403 Restricted — Authorized Staff Only</h2>
          <p className="text-xs text-slate-400">
            This control center is reserved for the Nyvora platform owner and authorized staff members.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackHome}
          className="px-4 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
        >
          Back to Home
        </button>
      </div>
    );
  }

  const resetAnnouncementForm = () => {
    setAnnEditingId(null);
    setAnnTitle('');
    setAnnBody('');
    setAnnPriority('normal');
    setAnnAudience('all');
    setAnnScheduledAt('');
    setAnnPinned(false);
    setAnnSendPush(true);
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) {
      showToast('Announcement title and message are required');
      return;
    }
    setAnnSaving(true);
    setErrorBanner(null);
    try {
      const payload = {
        title: annTitle.trim(),
        body: annBody.trim(),
        priority: annPriority,
        audience: annAudience,
        scheduledAt: annScheduledAt ? new Date(annScheduledAt).toISOString() : null,
        pinned: annPinned,
        sendPush: annSendPush,
        status: annScheduledAt && Date.parse(annScheduledAt) > Date.now() ? 'scheduled' : 'published',
      };
      if (annEditingId) {
        await apiRequest(`/owner/announcements/${encodeURIComponent(annEditingId)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast('Announcement updated & broadcast live');
      } else {
        await apiRequest('/owner/announcements', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast(
          payload.status === 'scheduled'
            ? 'Announcement scheduled'
            : 'Announcement published to users live'
        );
      }
      resetAnnouncementForm();
      await Promise.all([loadDashboard(true), onRefreshAll()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save announcement');
    } finally {
      setAnnSaving(false);
    }
  };

  const handlePublishAnnouncement = async (id: string) => {
    setAnnSaving(true);
    try {
      await apiRequest(`/owner/announcements/${encodeURIComponent(id)}/publish`, { method: 'POST' });
      showToast('Announcement published live');
      await Promise.all([loadDashboard(true), onRefreshAll()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to publish announcement');
    } finally {
      setAnnSaving(false);
    }
  };

  const handlePinAnnouncement = async (id: string, nextPinned: boolean) => {
    setAnnSaving(true);
    try {
      await apiRequest(`/owner/announcements/${encodeURIComponent(id)}/pin`, {
        method: 'POST',
        body: JSON.stringify({ pinned: nextPinned }),
      });
      showToast(nextPinned ? 'Announcement pinned to top' : 'Announcement unpinned');
      await Promise.all([loadDashboard(true), onRefreshAll()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update pin');
    } finally {
      setAnnSaving(false);
    }
  };

  const handleArchiveAnnouncement = async (id: string) => {
    setAnnSaving(true);
    try {
      await apiRequest(`/owner/announcements/${encodeURIComponent(id)}/archive`, { method: 'POST' });
      showToast('Announcement status toggled');
      await Promise.all([loadDashboard(true), onRefreshAll()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to archive announcement');
    } finally {
      setAnnSaving(false);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    setAnnSaving(true);
    try {
      await apiRequest(`/owner/announcements/${encodeURIComponent(id)}`, { method: 'DELETE' });
      showToast('Announcement deleted');
      await Promise.all([loadDashboard(true), onRefreshAll()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to delete announcement');
    } finally {
      setAnnSaving(false);
    }
  };

  const resetDailyPostForm = () => {
    setDpEditingId(null);
    setDpTitle('');
    setDpContent('');
    setDpPostType('daily_update');
  };

  const handleGenerateDailyPostAi = async () => {
    setDpAiBusy(true);
    setErrorBanner(null);
    try {
      await apiRequest('/owner/daily-posts', {
        method: 'POST',
        body: JSON.stringify({
          autoAi: true,
          postType: dpPostType,
          status: 'draft',
          featuredCardTitle: cards[0]?.title,
        }),
      });
      showToast('Nyvora AI daily post draft generated — review & publish below');
      await Promise.all([loadDashboard(true), onRefreshAll()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to generate AI daily post');
    } finally {
      setDpAiBusy(false);
    }
  };

  const handleSaveDailyPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dpTitle.trim() || !dpContent.trim()) {
      showToast('Post title and content are required');
      return;
    }
    setDpSaving(true);
    setErrorBanner(null);
    try {
      if (dpEditingId) {
        await apiRequest(`/owner/daily-posts/${encodeURIComponent(dpEditingId)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: dpTitle.trim(),
            content: dpContent.trim(),
            postType: dpPostType,
          }),
        });
        showToast('Daily post updated');
      } else {
        await apiRequest('/owner/daily-posts', {
          method: 'POST',
          body: JSON.stringify({
            title: dpTitle.trim(),
            content: dpContent.trim(),
            postType: dpPostType,
            status: 'published',
          }),
        });
        showToast('Daily post published to home feed');
      }
      resetDailyPostForm();
      await Promise.all([loadDashboard(true), onRefreshAll()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save daily post');
    } finally {
      setDpSaving(false);
    }
  };

  const handleDailyPostStatus = async (postId: string, nextStatus: 'published' | 'draft' | 'archived') => {
    setDpSaving(true);
    setErrorBanner(null);
    try {
      await apiRequest(`/owner/daily-posts/${encodeURIComponent(postId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      showToast(`Post marked as ${nextStatus}`);
      await Promise.all([loadDashboard(true), onRefreshAll()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update post status');
    } finally {
      setDpSaving(false);
    }
  };

  const handleDeleteDailyPost = async (postId: string) => {
    setDpSaving(true);
    setErrorBanner(null);
    try {
      await apiRequest(`/owner/daily-posts/${encodeURIComponent(postId)}`, {
        method: 'DELETE',
      });
      showToast('Daily post deleted');
      await Promise.all([loadDashboard(true), onRefreshAll()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to delete daily post');
    } finally {
      setDpSaving(false);
    }
  };

  const handleSaveWinnerPayoutUpdate = async (item: WinnerPayoutChoiceItem) => {
    const cId = item.choiceId || item.id;
    setPayoutSavingId(cId);
    setErrorBanner(null);
    try {
      const nextStatus = payoutStatusMap[cId] || item.status;
      const appointmentDate = payoutAppointmentMap[cId] ?? item.appointmentDate ?? '';
      const adminNotes = payoutAdminNoteMap[cId] ?? item.adminNotes ?? '';
      await apiRequest(`/owner/winner-payouts/${encodeURIComponent(cId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          ...(appointmentDate ? { appointmentDate } : {}),
          ...(adminNotes ? { adminNotes } : {}),
        }),
      });
      showToast('Winner fulfillment status updated & winner notified');
      await Promise.all([loadDashboard(true), onRefreshAll()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update winner fulfillment');
    } finally {
      setPayoutSavingId(null);
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffEmail.trim() || staffPassword.length < 8) {
      showToast('Staff email and password (>= 8 chars) are required');
      return;
    }
    setStaffSaving(true);
    setErrorBanner(null);
    try {
      await apiRequest('/owner/staff', {
        method: 'POST',
        body: JSON.stringify({
          username: staffUsername.trim() || staffEmail.trim().split('@')[0],
          email: staffEmail.trim().toLowerCase(),
          password: staffPassword,
          role: staffRole,
          permissions: staffPermissions,
        }),
      });
      setStaffUsername('');
      setStaffEmail('');
      setStaffPassword('');
      setStaffRole('worker');
      setStaffPermissions(ROLE_DEFAULT_PERMISSIONS_MAP.worker);
      showToast('Staff account created & ready');
      await loadDashboard(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to create staff account');
    } finally {
      setStaffSaving(false);
    }
  };

  const handleInviteWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invEmail.trim() || !invName.trim()) {
      showToast('Full name and email address are required');
      return;
    }
    setStaffSaving(true);
    setErrorBanner(null);
    setOneTimeReveal(null);
    try {
      const tpl = getStaffRoleTemplate(invRole);
      const res = await apiRequest<{
        ok: boolean;
        invitationId: string;
        staffId: string;
        oneTimeSetupLink: string;
        oneTimeTempPassword: string | null;
      }>('/owner/staff-invitations', {
        method: 'POST',
        body: JSON.stringify({
          name: invName.trim(),
          email: invEmail.trim().toLowerCase(),
          role: invRole,
          permissions: invPermissions,
          salaryNgn: Math.max(0, Number(invSalaryNgn) || 0),
          salaryCurrency: invSalaryCurrency,
          paydayRule: invPaydayRule.trim() || '28th of every month',
          firstMonthRule: invFirstMonthRule,
          workSchedule: invSchedule.trim() || tpl.defaultSchedule,
          jobDescription: invJobDesc.trim() || tpl.defaultJobDescription,
          workDuties: tpl.defaultDuties,
          teamConditions: invConditions.trim() || tpl.teamConditions,
          initialStatus: invInitialStatus,
          requireTermsApproval: invRequireTerms,
          credentialMode: invCredentialMode,
        }),
      });
      setOneTimeReveal({
        email: invEmail.trim().toLowerCase(),
        role: tpl.label,
        setupLink: res.oneTimeSetupLink,
        tempPassword: res.oneTimeTempPassword || null,
      });
      setInvName('');
      setInvEmail('');
      showToast('Private staff invitation created! Copy credentials now.');
      await loadDashboard(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to send staff invitation');
    } finally {
      setStaffSaving(false);
    }
  };

  const handleResendInvitation = async (invitation: StaffInvitationItem) => {
    setStaffSaving(true);
    try {
      const res = await apiRequest<{ ok: boolean; oneTimeSetupLink: string }>(
        `/owner/staff-invitations/${encodeURIComponent(invitation.invitationId || invitation.id)}/resend`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      setOneTimeReveal({
        email: invitation.email,
        role: getStaffRoleTemplate(invitation.role).label,
        setupLink: res.oneTimeSetupLink,
        tempPassword: null,
      });
      setStaffSubTab('invite');
      showToast('Fresh one-time setup link generated');
      await loadDashboard(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to resend invitation');
    } finally {
      setStaffSaving(false);
    }
  };

  const handleReviewInvitation = async (invitationId: string, action: 'approve' | 'reject' | 'revoke') => {
    setStaffSaving(true);
    try {
      await apiRequest(`/owner/staff-invitations/${encodeURIComponent(invitationId)}/review`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      showToast(`Invitation ${action}d`);
      await loadDashboard(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : `Failed to ${action} invitation`);
    } finally {
      setStaffSaving(false);
    }
  };

  const handleReviewLoginRequest = async (requestId: string, action: 'approve' | 'reject') => {
    setStaffSaving(true);
    try {
      await apiRequest(`/owner/staff-login-requests/${encodeURIComponent(requestId)}/review`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      showToast(`Staff access request ${action}d`);
      await loadDashboard(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to review request');
    } finally {
      setStaffSaving(false);
    }
  };

  const handleReviewKyc = async (
    targetId: string,
    status: StaffIdentityVerificationItem['status']
  ) => {
    setStaffSaving(true);
    try {
      await apiRequest(`/owner/staff/${encodeURIComponent(targetId)}/verification`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          reviewerNote: kycNoteMap[targetId] || null,
        }),
      });
      showToast(`KYC updated -> ${status.replace(/_/g, ' ')}`);
      await loadDashboard(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to review KYC');
    } finally {
      setStaffSaving(false);
    }
  };

  const handleReviewPayoutAccount = async (
    targetId: string,
    status: StaffPayoutAccountItem['status']
  ) => {
    setStaffSaving(true);
    try {
      await apiRequest(`/owner/staff/${encodeURIComponent(targetId)}/payout-account`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          reviewerNote: payoutNoteMap[targetId] || null,
        }),
      });
      showToast(`Payout account ${status}`);
      await loadDashboard(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to review payout account');
    } finally {
      setStaffSaving(false);
    }
  };

  const handleSaveSalaryUpdate = async (staffId: string) => {
    setStaffSaving(true);
    try {
      await apiRequest(`/owner/staff/${encodeURIComponent(staffId)}/payroll`, {
        method: 'PATCH',
        body: JSON.stringify({
          salaryNgn: Math.max(0, Number(salaryDraftNgn) || 0),
          salaryCurrency: salaryDraftCurr,
          paydayRule: salaryDraftPayday,
          firstMonthRule: salaryDraftFirstMonth,
          workSchedule: salaryDraftSchedule,
        }),
      });
      setSalaryEditStaffId(null);
      showToast('Staff salary & schedule updated');
      await loadDashboard(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update salary');
    } finally {
      setStaffSaving(false);
    }
  };

  const handleGeneratePayroll = async () => {
    setStaffSaving(true);
    try {
      const res = await apiRequest<{ ok: boolean; generatedCount: number }>(
        '/owner/staff/payroll/generate',
        {
          method: 'POST',
          body: JSON.stringify({ cycleMonth: payrollCycleMonth }),
        }
      );
      showToast(`Payroll cycle ${payrollCycleMonth} generated (${res.generatedCount} record${res.generatedCount === 1 ? '' : 's'})`);
      await loadDashboard(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to generate payroll');
    } finally {
      setStaffSaving(false);
    }
  };

  const handlePayrollAction = async (payrollId: string, action: 'approve' | 'mark_paid' | 'hold') => {
    setStaffSaving(true);
    try {
      await apiRequest(`/owner/payroll/${encodeURIComponent(payrollId)}/action`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          ...(payrollRefMap[payrollId] ? { paymentRef: payrollRefMap[payrollId] } : {}),
        }),
      });
      showToast(`Payroll ${action.replace('_', ' ')} completed`);
      await loadDashboard(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Payroll action blocked');
    } finally {
      setStaffSaving(false);
    }
  };

  const handleAssignStaffTask = async (e: React.FormEvent, staffId: string) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setStaffSaving(true);
    try {
      await apiRequest(`/owner/staff/${encodeURIComponent(staffId)}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          title: taskTitle.trim(),
          description: taskDesc.trim(),
          priority: taskPriority,
          deadline: taskDeadline.trim() || null,
        }),
      });
      setTaskTargetStaffId(null);
      setTaskTitle('');
      setTaskDesc('');
      setTaskDeadline('');
      showToast('Task assigned & worker notified');
      await loadDashboard(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to assign task');
    } finally {
      setStaffSaving(false);
    }
  };

  const handleIssueWarning = async (e: React.FormEvent, staffId: string) => {
    e.preventDefault();
    if (!warnReason.trim()) return;
    setStaffSaving(true);
    try {
      await apiRequest(`/owner/staff/${encodeURIComponent(staffId)}/warnings`, {
        method: 'POST',
        body: JSON.stringify({
          severity: warnSeverity,
          reason: warnReason.trim(),
        }),
      });
      setWarnTargetStaffId(null);
      setWarnReason('');
      showToast(`Issued ${warnSeverity.replace(/_/g, ' ')}`);
      await loadDashboard(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to issue warning');
    } finally {
      setStaffSaving(false);
    }
  };

  const handleSuspendStaff = async (member: StaffMemberItem, suspend: boolean) => {
    setStaffSaving(true);
    try {
      await apiRequest(`/owner/staff/${encodeURIComponent(member.staffId || member.id)}/suspend`, {
        method: 'POST',
        body: JSON.stringify({
          suspend,
          reason: suspend ? 'Suspended by Platform Owner' : 'Reactivated by Platform Owner',
        }),
      });
      showToast(suspend ? `${member.username} suspended` : `${member.username} reactivated`);
      await loadDashboard(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update suspension');
    } finally {
      setStaffSaving(false);
    }
  };

  const handleSaveStaffEdit = async (staffId: string) => {
    if (editStaffPassword && editStaffPassword.length < 8) {
      showToast('New password must be at least 8 characters');
      return;
    }
    setStaffSaving(true);
    setErrorBanner(null);
    try {
      await apiRequest(`/owner/staff/${encodeURIComponent(staffId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          role: editStaffRole,
          permissions: editStaffPermissions,
          ...(editStaffPassword.trim() ? { password: editStaffPassword.trim() } : {}),
        }),
      });
      setEditingStaffId(null);
      setEditStaffPassword('');
      showToast('Staff role & permissions updated');
      await loadDashboard(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update staff');
    } finally {
      setStaffSaving(false);
    }
  };

  const handleToggleStaffStatus = async (member: StaffMemberItem) => {
    setStaffSaving(true);
    setErrorBanner(null);
    try {
      const nextStatus = member.status === 'active' ? 'disabled' : 'active';
      await apiRequest(`/owner/staff/${encodeURIComponent(member.staffId || member.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      showToast(
        nextStatus === 'disabled'
          ? `${member.username} disabled & active sessions revoked`
          : `${member.username} re-enabled`
      );
      await loadDashboard(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to change staff status');
    } finally {
      setStaffSaving(false);
    }
  };

  const handleDeleteStaff = async (member: StaffMemberItem) => {
    setStaffSaving(true);
    setErrorBanner(null);
    try {
      await apiRequest(`/owner/staff/${encodeURIComponent(member.staffId || member.id)}`, {
        method: 'DELETE',
      });
      showToast(`Removed staff account ${member.username}`);
      await loadDashboard(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to delete staff member');
    } finally {
      setStaffSaving(false);
    }
  };

  const handleOpenUserActivity = async (target: OwnerUserSummary) => {
    setActivityUser(target);
    setActivityDetail(null);
    setActivityLoading(true);
    try {
      const detail = await apiRequest<UserActivityResponse>(`/owner/users/${target.id}/activity`, {
        skipCache: true,
      });
      setActivityDetail(detail);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to load user activity');
    } finally {
      setActivityLoading(false);
    }
  };

  const handleBanToggle = async (target: OwnerUserSummary) => {
    setSavingAction(true);
    setErrorBanner(null);
    try {
      if (target.banned) {
        await apiRequest(`/owner/users/${target.id}/unban`, { method: 'POST' });
        showToast(`Unbanned ${target.username}`);
      } else {
        const reason = (banReasonMap[target.id] || '').trim() || 'Suspended by platform owner';
        await apiRequest(`/owner/users/${target.id}/ban`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        });
        showToast(`Banned ${target.username} and revoked active sessions`);
      }
      await loadDashboard();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update ban state');
    } finally {
      setSavingAction(false);
    }
  };

  const handleSendDirectMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageTarget || !messageBody.trim()) return;
    setSavingAction(true);
    setErrorBanner(null);
    try {
      await apiRequest(`/owner/users/${messageTarget.id}/message`, {
        method: 'POST',
        body: JSON.stringify({
          subject: messageSubject.trim() || 'Notice from Nyvora Owner',
          body: messageBody.trim(),
          category: messageCategory,
        }),
      });
      showToast(`Message sent to ${messageTarget.username}`);
      setMessageTarget(null);
      setMessageBody('');
      await loadDashboard();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to send message');
    } finally {
      setSavingAction(false);
    }
  };

  const handleReconcilePayment = async (
    intentId: string,
    status: 'settled' | 'failed' | 'cancelled' | 'reversed'
  ) => {
    setSavingAction(true);
    setErrorBanner(null);
    try {
      await apiRequest(`/owner/payments/${intentId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status, reason: `owner_dashboard_${status}` }),
      });
      showToast(`Payment intent -> ${status}`);
      await Promise.all([loadDashboard(), onRefreshAll()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update payment status');
    } finally {
      setSavingAction(false);
    }
  };

  const applyGamePreset = (key: string) => {
    if (key === 'lexus_mega') {
      setNewCardTitle('NYVORA MEGA JACKPOT — 2013 Lexus RX 350');
      setNewCardEmoji('🏆');
      setNewCardPrice('100');
      setNewCardSlots('600000');
      setNewCardWinnersCount('3');
      setNewCardPrizeType('car');
      setNewCardGameType('mega_jackpot_600k');
      setNewCardShowcaseStyle('mega_showcase');
      setCarBrand('Lexus');
      setCarModel('RX 350');
      setCarYear('2013');
      setCarTrim('Tokunbo AWD');
      setCarCondition('Foreign-used (Tokunbo), professionally inspected before delivery');
      setCarEstimatedValueNgn('28500000');
      setCarMileage('Est. 68,000 – 85,000 mi');
      setCarInspectionStatus('Multi-point mechanical, diagnostic & title inspection');
      setCarVin('2T2BK1BA4DC089421');
      setCarDescription('Foreign-used Tokunbo luxury SUV inspected before handover');
      setCardTimeoutSec('600');
      setAutoRenew(true);
      setCardVisibility('public');
      showToast('Loaded 2013 Lexus RX 350 Mega Showcase preset');
    } else if (key === 'land_cruiser') {
      setNewCardTitle('Toyota Land Cruiser 300 VXR');
      setNewCardEmoji('🚙');
      setNewCardPrice('2500');
      setNewCardSlots('50000');
      setNewCardWinnersCount('1');
      setNewCardPrizeType('car');
      setNewCardGameType('vehicle_draw');
      setNewCardShowcaseStyle('mega_showcase');
      setCarBrand('Toyota');
      setCarModel('Land Cruiser 300');
      setCarYear('2024');
      setCarTrim('VXR Twin-Turbo V6');
      setCarCondition('Brand New 2024');
      setCarEstimatedValueNgn('95000000');
      setCarMileage('0 mi (Delivery Miles)');
      setCarInspectionStatus('Brand New Showroom Verified');
      setCarVin('JTMAC05J8P4009123');
      setCarDescription('Brand new 2024 Toyota Land Cruiser 300 VXR with zero mileage');
      setCardTimeoutSec('600');
      setAutoRenew(true);
      setCardVisibility('public');
      showToast('Loaded Land Cruiser 300 VXR Showcase preset');
    } else if (key === 'iphone_16') {
      setNewCardTitle('iPhone 16 Pro Max 1TB');
      setNewCardEmoji('📱');
      setNewCardPrice('5000');
      setNewCardSlots('500');
      setNewCardWinnersCount('1');
      setNewCardPrizeType('phone');
      setNewCardGameType('gadget_card');
      setNewCardShowcaseStyle('standard');
      setPrizeTitle('iPhone 16 Pro Max 1TB');
      setPrizeBrand('Apple');
      setPrizeModel('iPhone 16 Pro Max');
      setPrizeCondition('Brand New Sealed');
      setPrizeSpecs('1TB NVMe, Natural Titanium, A18 Pro Bionic, 48MP Fusion Camera');
      setPrizeEstimatedValueNgn('2650000');
      setPrizeDescription('Brand new sealed Apple flagship smartphone with warranty');
      setCardTimeoutSec('300');
      setAutoRenew(true);
      setCardVisibility('public');
      showToast('Loaded iPhone 16 Pro Max preset');
    } else if (key === 'macbook') {
      setNewCardTitle('MacBook Pro 16" M3 Max');
      setNewCardEmoji('💻');
      setNewCardPrice('4500');
      setNewCardSlots('1000');
      setNewCardWinnersCount('1');
      setNewCardPrizeType('gadget');
      setNewCardGameType('gadget_card');
      setNewCardShowcaseStyle('standard');
      setPrizeTitle('MacBook Pro 16" M3 Max');
      setPrizeBrand('Apple');
      setPrizeModel('MacBook Pro 16"');
      setPrizeCondition('Brand New Sealed');
      setPrizeSpecs('16-core CPU, 40-core GPU, 64GB Unified RAM, 2TB SSD, Space Black');
      setPrizeEstimatedValueNgn('4800000');
      setPrizeDescription('Ultimate powerhouse workstation laptop with Apple Care');
      setCardTimeoutSec('300');
      setAutoRenew(true);
      setCardVisibility('public');
      showToast('Loaded MacBook Pro M3 Max preset');
    } else if (key === 'cash_pool') {
      setNewCardTitle('Royal Crown ₦1,500');
      setNewCardEmoji('👑');
      setNewCardPrice('1500');
      setNewCardSlots('100');
      setNewCardWinnersCount('1');
      setNewCardPrizeType('cash');
      setNewCardGameType('standard_100');
      setNewCardShowcaseStyle('standard');
      setCardTimeoutSec('600');
      setAutoRenew(true);
      setCardVisibility('public');
      showToast('Loaded Standard 100 Cash preset');
    }
  };

  const syncPrimaryCardPhoto = (items: PrizeImageItem[], isEdit: boolean) => {
    const normalized = normalizePrizeImageList(items);
    const primary = normalized.find((i) => i.isPrimary) || normalized[0] || null;
    if (isEdit) {
      setEditPrizeImages(normalized);
      setEditPrizeImageId(primary?.imageId || null);
      setEditPrizeImageUrl(primary?.imageUrl || null);
      setEditPrizeImageSource(primary?.source || null);
    } else {
      setPrizeImages(normalized);
      setPrizeImageId(primary?.imageId || null);
      setPrizeImageUrl(primary?.imageUrl || null);
      setPrizeImageSource(primary?.source || null);
    }
  };

  const handleUploadMultiplePrizeImages = async (files: FileList | null, isEdit = false) => {
    if (!files || files.length === 0) return;
    const current = isEdit ? editPrizeImages : prizeImages;
    const remaining = Math.max(0, 16 - current.length);
    if (remaining === 0) {
      showToast('Maximum 16 photos per card reached');
      return;
    }
    const selectedFiles = Array.from(files).slice(0, remaining);
    setUploadingPrizeImage(true);
    setGamesErrorBanner(null);
    setErrorBanner(null);
    try {
      const uploadedItems: PrizeImageItem[] = [];
      for (const file of selectedFiles) {
        const validation = validateCardMediaFile(file);
        if (!validation.ok) {
          throw new Error(validation.message);
        }
        const base64Data =
          validation.mediaType === 'video'
            ? await fileToDataUrl(file)
            : await compressImageFileToDataUrl(file);
        const res = await apiRequest<{ ok: boolean; imageId: string; imageUrl: string; mimeType?: string }>(
          '/owner/prize-images/upload',
          {
            method: 'POST',
            body: JSON.stringify({
              dataUrl: base64Data,
              prizeType: isEdit ? editCardPrizeType : newCardPrizeType,
              cardId: isEdit ? editingCard?.id || null : null,
            }),
          }
        );
        if (!res?.imageUrl) {
          throw new Error('Upload succeeded without returning a valid image URL.');
        }
        uploadedItems.push({
          imageId: res.imageId || extractImageIdFromUrl(res.imageUrl),
          imageUrl: res.imageUrl,
          source: 'upload',
          isPrimary: current.length === 0 && uploadedItems.length === 0,
          mediaType: validation.mediaType,
          mimeType: res.mimeType || file.type || null,
        });
      }
      const combined = [...current, ...uploadedItems].slice(0, 16);
      syncPrimaryCardPhoto(combined, isEdit);
      showToast(`Uploaded ${uploadedItems.length} photo(s) (${combined.length}/16 total)`);
    } catch (err) {
      reportGamesError(err instanceof Error ? err.message : 'Failed to upload prize images');
    } finally {
      setUploadingPrizeImage(false);
    }
  };

  const handleAddPrizePhotoUrl = (isEdit = false) => {
    const rawUrl = (isEdit ? editPrizePhotoUrlInput : prizePhotoUrlInput).trim();
    if (!rawUrl) return;
    const current = isEdit ? editPrizeImages : prizeImages;
    if (current.length >= 16) {
      showToast('Maximum 16 photos per card reached');
      return;
    }
    if (current.some((img) => img.imageUrl === rawUrl)) {
      showToast('Photo already added');
      return;
    }
    const next: PrizeImageItem[] = [
      ...current,
      { imageId: null, imageUrl: rawUrl, source: 'upload', isPrimary: current.length === 0 },
    ];
    syncPrimaryCardPhoto(next, isEdit);
    if (isEdit) setEditPrizePhotoUrlInput('');
    else setPrizePhotoUrlInput('');
  };

  const handleSetPrimaryCardPhoto = (index: number, isEdit = false) => {
    const current = isEdit ? editPrizeImages : prizeImages;
    const next = current.map((img, idx) => ({ ...img, isPrimary: idx === index }));
    syncPrimaryCardPhoto(next, isEdit);
  };

  const handleRemoveCardPhoto = (index: number, isEdit = false) => {
    const current = isEdit ? editPrizeImages : prizeImages;
    const next = current.filter((_, idx) => idx !== index);
    if (next.length > 0 && !next.some((i) => i.isPrimary)) {
      next[0] = { ...next[0], isPrimary: true };
    }
    syncPrimaryCardPhoto(next, isEdit);
  };

  const handleGeneratePrizeImage = async (isEdit = false) => {
    setGeneratingPrizeImage(true);
    setGamesErrorBanner(null);
    setErrorBanner(null);
    try {
      const pType = isEdit ? editCardPrizeType : newCardPrizeType;
      const title = isEdit ? editCardTitle : newCardTitle;
      const payload: Record<string, unknown> = {
        prizeType: pType,
        title,
        ...(isEdit && editingCard?.id ? { cardId: editingCard.id } : {}),
      };
      if (pType === 'car') {
        payload.carBrand = isEdit ? editCarBrand : carBrand;
        payload.carModel = isEdit ? editCarModel : carModel;
        payload.carYear = Number(isEdit ? editCarYear : carYear) || 2024;
        payload.carTrim = isEdit ? editCarTrim : carTrim;
        payload.carCondition = isEdit ? editCarCondition : carCondition;
        payload.carDescription = isEdit ? editCarDescription : carDescription;
      } else {
        payload.prizeTitle = isEdit ? editPrizeTitle : prizeTitle;
        payload.prizeBrand = isEdit ? editPrizeBrand : prizeBrand;
        payload.prizeModel = isEdit ? editPrizeModel : prizeModel;
        payload.prizeCondition = isEdit ? editPrizeCondition : prizeCondition;
        payload.prizeSpecs = isEdit ? editPrizeSpecs : prizeSpecs;
        payload.prizeDescription = isEdit ? editPrizeDescription : prizeDescription;
      }
      const res = await apiRequest<{
        ok: boolean;
        imageId: string;
        imageUrl: string;
        source: 'upload' | 'ai_generated' | 'fallback_placeholder';
        message: string;
      }>('/owner/prize-images/generate', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res?.imageUrl) {
        throw new Error('Image generator did not return an image URL.');
      }
      const current = isEdit ? editPrizeImages : prizeImages;
      const next: PrizeImageItem[] = [
        ...current,
        {
          imageId: res.imageId || extractImageIdFromUrl(res.imageUrl),
          imageUrl: res.imageUrl,
          source: res.source || 'ai_generated',
          isPrimary: current.length === 0,
        },
      ].slice(0, 16);
      syncPrimaryCardPhoto(next, isEdit);
      showToast(res.message || 'Prize image generated');
    } catch (err) {
      reportGamesError(err instanceof Error ? err.message : 'Failed to generate prize image');
    } finally {
      setGeneratingPrizeImage(false);
    }
  };

  const resetPrizeLibraryForm = () => {
    setEditingPrizeItem(null);
    setLibPrizeName('');
    setLibPrizeCategory('Vehicles');
    setLibPrizeType('car');
    setLibPrizeValueNgn('28500000');
    setLibPrizeCurrency('NGN');
    setLibPrizeDesc('');
    setLibPrizeImageUrl('');
    setLibPrizeImageSource('upload');
    setLibPrizeImages([]);
    setLibPrizeUrlInput('');
    setLibCarBrand('');
    setLibCarModel('');
    setLibCarYear('2024');
    setLibCarTrim('');
    setLibCarCondition('Foreign-used (Tokunbo)');
    setLibCarMileage('');
    setLibCarColor('');
    setLibCarVin('');
  };

  const syncPrimaryLibPhoto = (items: PrizeImageItem[]) => {
    const normalized = normalizePrizeImageList(items);
    const primary = normalized.find((i) => i.isPrimary) || normalized[0] || null;
    setLibPrizeImages(normalized);
    setLibPrizeImageUrl(primary?.imageUrl || '');
    setLibPrizeImageSource(primary?.source || 'upload');
  };

  const startEditLibraryPrize = (p: PrizeItem) => {
    setEditingPrizeItem(p);
    setShowPrizeForm(true);
    setGamesErrorBanner(null);
    setLibPrizeName(p.prizeName);
    setLibPrizeCategory(p.prizeCategory || 'General');
    setLibPrizeType(p.prizeType);
    setLibPrizeValueNgn(String(p.estimatedValueNgn || 0));
    setLibPrizeCurrency(p.currency || 'NGN');
    setLibPrizeDesc(p.description || '');
    const initialImages: PrizeImageItem[] =
      Array.isArray(p.images) && p.images.length > 0
        ? p.images
        : p.imageUrl
          ? [{
              imageId: extractImageIdFromUrl(p.imageUrl),
              imageUrl: p.imageUrl,
              source: (p.imageSource as PrizeImageItem['source']) || 'upload',
              isPrimary: true,
            }]
          : [];
    syncPrimaryLibPhoto(initialImages);
    setLibCarBrand(p.carAttrs?.brand || '');
    setLibCarModel(p.carAttrs?.model || '');
    setLibCarYear(p.carAttrs?.year ? String(p.carAttrs.year) : '2024');
    setLibCarTrim(p.carAttrs?.trim || '');
    setLibCarCondition(p.carAttrs?.condition || '');
    setLibCarMileage(p.carAttrs?.mileage || '');
    setLibCarColor(p.carAttrs?.color || '');
    setLibCarVin(p.carAttrs?.vin || '');
  };

  const handleUploadLibraryPrizeImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const remaining = Math.max(0, 16 - libPrizeImages.length);
    if (remaining === 0) {
      showToast('Maximum 16 photos reached');
      e.target.value = '';
      return;
    }
    const selectedFiles = Array.from(files).slice(0, remaining);
    e.target.value = '';
    setLibUploadingImage(true);
    setGamesErrorBanner(null);
    setErrorBanner(null);
    try {
      const added: PrizeImageItem[] = [];
      for (const file of selectedFiles) {
        const validation = validateCardMediaFile(file);
        if (!validation.ok) {
          throw new Error(validation.message);
        }
        const base64Data =
          validation.mediaType === 'video' ? await fileToDataUrl(file) : await compressImageFileToDataUrl(file);
        const res = await apiRequest<{ ok: boolean; imageId?: string; imageUrl: string; mimeType?: string }>('/owner/prize-images/upload', {
          method: 'POST',
          body: JSON.stringify({ dataUrl: base64Data, prizeType: libPrizeType }),
        });
        if (!res?.imageUrl) {
          throw new Error('Upload succeeded without returning a valid image URL.');
        }
        added.push({
          imageId: res.imageId || extractImageIdFromUrl(res.imageUrl),
          imageUrl: res.imageUrl,
          source: 'upload',
          isPrimary: libPrizeImages.length === 0 && added.length === 0,
          mediaType: validation.mediaType,
          mimeType: res.mimeType || file.type || null,
        });
      }
      const next = [...libPrizeImages, ...added].slice(0, 16);
      syncPrimaryLibPhoto(next);
      showToast(`Uploaded ${added.length} prize photo(s)`);
    } catch (err) {
      reportGamesError(err instanceof Error ? err.message : 'Failed to upload image');
    } finally {
      setLibUploadingImage(false);
    }
  };

  const handleGenerateLibraryPrizeImage = async () => {
    setLibGeneratingImage(true);
    setGamesErrorBanner(null);
    setErrorBanner(null);
    try {
      const payload: Record<string, unknown> = {
        prizeType: libPrizeType,
        title: libPrizeName || `${libCarYear} ${libCarBrand} ${libCarModel}`.trim(),
        ...(libPrizeType === 'car'
          ? {
              carBrand: libCarBrand,
              carModel: libCarModel,
              carYear: Number(libCarYear) || 2024,
              carTrim: libCarTrim,
              carCondition: libCarCondition,
              carDescription: libPrizeDesc,
            }
          : {
              prizeTitle: libPrizeName,
              prizeDescription: libPrizeDesc,
            }),
      };
      const res = await apiRequest<{ ok: boolean; imageId?: string; imageUrl: string; source: 'upload' | 'ai_generated' | 'fallback_placeholder'; message: string }>(
        '/owner/prize-images/generate',
        { method: 'POST', body: JSON.stringify(payload) }
      );
      if (!res?.imageUrl) {
        throw new Error('Image generator did not return an image URL.');
      }
      const next: PrizeImageItem[] = [
        ...libPrizeImages,
        {
          imageId: res.imageId || extractImageIdFromUrl(res.imageUrl),
          imageUrl: res.imageUrl,
          source: res.source || 'ai_generated',
          isPrimary: libPrizeImages.length === 0,
        },
      ].slice(0, 16);
      syncPrimaryLibPhoto(next);
      showToast(res.message || 'Prize image generated');
    } catch (err) {
      reportGamesError(err instanceof Error ? err.message : 'Failed to generate image');
    } finally {
      setLibGeneratingImage(false);
    }
  };

  const handleSaveLibraryPrize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (libUploadingImage || libGeneratingImage) {
      showToast('Please wait for image upload to finish before saving.');
      return;
    }
    setSavingAction(true);
    setGamesErrorBanner(null);
    setErrorBanner(null);
    try {
      const carAttrs =
        libPrizeType === 'car'
          ? {
              brand: libCarBrand.trim(),
              model: libCarModel.trim(),
              year: Number(libCarYear) || 2024,
              trim: libCarTrim.trim(),
              condition: libCarCondition.trim(),
              mileage: libCarMileage.trim(),
              color: libCarColor.trim(),
              vin: libCarVin.trim(),
            }
          : {
              ...(editingPrizeItem?.carAttrs || {}),
              ...(libCarBrand.trim() ? { brand: libCarBrand.trim() } : {}),
              ...(libCarModel.trim() ? { model: libCarModel.trim() } : {}),
              ...(libCarCondition.trim() ? { condition: libCarCondition.trim() } : {}),
              ...(libCarColor.trim() ? { color: libCarColor.trim() } : {}),
            };
      const rawImages = libPrizeImages.length > 0
        ? libPrizeImages
        : libPrizeImageUrl.trim()
          ? [{
              imageId: extractImageIdFromUrl(libPrizeImageUrl.trim()),
              imageUrl: libPrizeImageUrl.trim(),
              source: (libPrizeImageSource as PrizeImageItem['source']) || 'upload',
              isPrimary: true,
            }]
          : [];
      const finalImages = normalizePrizeImageList(rawImages);
      const primaryImg = finalImages.find((i) => i.isPrimary) || finalImages[0] || null;
      const primaryUrl = primaryImg?.imageUrl || '';
      const body = {
        prizeName: libPrizeName.trim(),
        prizeCategory: libPrizeCategory.trim() || 'General',
        prizeType: libPrizeType,
        description: libPrizeDesc.trim(),
        estimatedValue: Number(libPrizeValueNgn) || 0,
        currency: libPrizeCurrency.trim().toUpperCase() || 'NGN',
        imageId: primaryImg?.imageId || extractImageIdFromUrl(primaryUrl) || undefined,
        imageUrl: primaryUrl,
        imageSource: primaryUrl ? (primaryImg?.source || libPrizeImageSource || 'upload') : 'fallback_placeholder',
        images: finalImages,
        carAttrs,
      };
      if (editingPrizeItem) {
        await apiRequest(`/owner/prizes/${editingPrizeItem.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
        showToast('Prize updated in Library');
      } else {
        await apiRequest('/owner/prizes', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        showToast('Prize added to Library');
      }
      setShowPrizeForm(false);
      resetPrizeLibraryForm();
      await Promise.all([loadDashboard(), onRefreshAll()]);
    } catch (err) {
      reportGamesError(err instanceof Error ? err.message : 'Failed to save prize');
    } finally {
      setSavingAction(false);
    }
  };

  const handleDuplicateLibraryPrize = async (id: string) => {
    setSavingAction(true);
    setGamesErrorBanner(null);
    setErrorBanner(null);
    try {
      await apiRequest(`/owner/prizes/${id}/duplicate`, { method: 'POST' });
      showToast('Prize duplicated in Library');
      await loadDashboard();
    } catch (err) {
      reportGamesError(err instanceof Error ? err.message : 'Failed to duplicate prize');
    } finally {
      setSavingAction(false);
    }
  };

  const handleArchiveLibraryPrize = async (id: string) => {
    setSavingAction(true);
    setGamesErrorBanner(null);
    setErrorBanner(null);
    try {
      const res = await apiRequest<{ ok: boolean; status: string }>(`/owner/prizes/${id}/archive`, {
        method: 'POST',
      });
      showToast(`Prize status -> ${res.status}`);
      await loadDashboard();
    } catch (err) {
      reportGamesError(err instanceof Error ? err.message : 'Failed to update prize status');
    } finally {
      setSavingAction(false);
    }
  };

  const handleAttachLibraryPrizeToCard = (prizeRowId: string, isEdit = false) => {
    if (!isEdit) setSelectedLibraryPrizeId(prizeRowId);
    if (!prizeRowId) return;
    const found = (data?.prizes || []).find((p) => p.id === prizeRowId || p.prizeId === prizeRowId);
    if (!found) return;
    const foundImages: PrizeImageItem[] = normalizePrizeImageList(
      Array.isArray(found.images) && found.images.length > 0
        ? found.images
        : found.imageUrl
          ? [{
              imageId: extractImageIdFromUrl(found.imageUrl),
              imageUrl: found.imageUrl,
              source: (found.imageSource as PrizeImageItem['source']) || 'upload',
              isPrimary: true,
            }]
          : []
    );

    if (isEdit) {
      setEditCardPrizeType(found.prizeType);
      if (found.prizeType === 'car') {
        setEditCarBrand(found.carAttrs?.brand || '');
        setEditCarModel(found.carAttrs?.model || '');
        setEditCarYear(found.carAttrs?.year ? String(found.carAttrs.year) : '2024');
        setEditCarTrim(found.carAttrs?.trim || '');
        setEditCarCondition(found.carAttrs?.condition || 'Foreign-used (Tokunbo)');
        setEditCarColor(found.carAttrs?.color || '');
        setEditCarMileage(found.carAttrs?.mileage || '');
        setEditCarVin(found.carAttrs?.vin || '');
        setEditCarEstimatedValueNgn(String(found.estimatedValueNgn || 0));
        setEditCarDescription(found.description || found.prizeName);
      } else if (found.prizeType !== 'cash') {
        setEditPrizeTitle(found.prizeName);
        setEditPrizeBrand(found.carAttrs?.brand || found.prizeCategory);
        setEditPrizeModel(found.carAttrs?.model || '');
        setEditPrizeCondition(found.carAttrs?.condition || 'Brand New');
        setEditPrizeColor(found.carAttrs?.color || '');
        setEditPrizeEstimatedValueNgn(String(found.estimatedValueNgn || 0));
        setEditPrizeDescription(found.description || found.prizeName);
      }
      if (foundImages.length > 0) {
        syncPrimaryCardPhoto(foundImages, true);
      }
      showToast(`Applied "${found.prizeName}" (${foundImages.length} photo${foundImages.length === 1 ? '' : 's'}) to edit form`);
      return;
    }

    setNewCardPrizeType(found.prizeType);
    setNewCardTitle((prev) =>
      !prev.trim() || prev.trim() === 'Royal Crown ₦1,500' ? found.prizeName : prev
    );
    const prizeEmojiMap: Record<string, string> = {
      car: '🚗',
      phone: '📱',
      laptop: '💻',
      gadget: '🎁',
      house: '🏠',
      land: '🏞️',
      motorcycle: '🏍️',
      cash: '👑',
      custom: '🎁',
    };
    if (prizeEmojiMap[found.prizeType]) {
      setNewCardEmoji(prizeEmojiMap[found.prizeType]);
    }
    if (found.prizeType === 'car') {
      setCarBrand(found.carAttrs?.brand || '');
      setCarModel(found.carAttrs?.model || '');
      setCarYear(found.carAttrs?.year ? String(found.carAttrs.year) : '2024');
      setCarTrim(found.carAttrs?.trim || '');
      setCarCondition(found.carAttrs?.condition || 'Foreign-used (Tokunbo)');
      setCarColor(found.carAttrs?.color || '');
      setCarMileage(found.carAttrs?.mileage || '');
      setCarVin(found.carAttrs?.vin || '');
      setCarEstimatedValueNgn(String(found.estimatedValueNgn || 0));
      setCarDescription(found.description || found.prizeName);
    } else if (found.prizeType !== 'cash') {
      setPrizeTitle(found.prizeName);
      setPrizeBrand(found.carAttrs?.brand || found.prizeCategory);
      setPrizeModel(found.carAttrs?.model || '');
      setPrizeCondition(found.carAttrs?.condition || 'Brand New');
      setPrizeColor(found.carAttrs?.color || '');
      setPrizeEstimatedValueNgn(String(found.estimatedValueNgn || 0));
      setPrizeDescription(found.description || found.prizeName);
    } else if (found.estimatedValueNgn > 0) {
      setNewCardPrizeTiers(String(found.estimatedValueNgn));
    }
    if (foundImages.length > 0) {
      syncPrimaryCardPhoto(foundImages, false);
    }
    showToast(`Attached "${found.prizeName}" (${foundImages.length} photo${foundImages.length === 1 ? '' : 's'})`);
  };

  const handleDuplicateCard = async (cardId: string) => {
    setSavingAction(true);
    setErrorBanner(null);
    try {
      await apiRequest(`/owner/cards/${cardId}/duplicate`, { method: 'POST' });
      showToast('Game duplicated as a new round');
      await Promise.all([onRefreshAll(), loadDashboard()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to duplicate game');
    } finally {
      setSavingAction(false);
    }
  };

  const handleArchiveCard = async (cardId: string) => {
    if (!window.confirm('Archive this game? Players will no longer be able to buy tickets.')) return;
    setSavingAction(true);
    setErrorBanner(null);
    try {
      await apiRequest(`/owner/cards/${cardId}/archive`, { method: 'POST' });
      showToast('Game archived');
      await Promise.all([onRefreshAll(), loadDashboard()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to archive game');
    } finally {
      setSavingAction(false);
    }
  };

  const startEditCard = (c: NyvoraCard) => {
    setEditingCard(c);
    setEditCardTitle(c.title);
    setEditCardPrice(String(c.entryPriceNgn));
    setEditCardSlots(String(c.totalSlots));
    setEditCardWinnersCount(String(c.winnersCount || 1));
    const cardPayoutMode: PayoutMode =
      c.financialBreakdown?.payoutMode || c.payoutMode || 'commission_percent';
    setEditCardPayoutMode(cardPayoutMode);
    setEditCardCommissionPct(
      String(c.financialBreakdown?.platformSharePercent ?? c.commissionPercent ?? 10)
    );
    setEditCardOwnerPct(
      String(c.financialBreakdown?.ownerSharePercent ?? (typeof c.financialBreakdown?.ownerBps === 'number' ? c.financialBreakdown.ownerBps / 100 : 0))
    );
    setEditCardWinnerPayoutNgn(
      String(c.financialBreakdown?.winnerPayoutNgn ?? c.prizePoolNgn ?? '')
    );
    setEditCardPrizeType(c.prizeType || 'cash');
    setEditCardGameType(c.gameType || (c.cardType === 'mega_jackpot' ? 'mega_jackpot_600k' : 'standard_100'));
    setEditCardShowcaseStyle(c.showcaseStyle || (c.cardType === 'mega_jackpot' ? 'mega_showcase' : 'standard'));
    setEditCarBrand(c.prizeSpec?.brand || '');
    setEditCarModel(c.prizeSpec?.model || '');
    setEditCarYear(c.prizeSpec?.year ? String(c.prizeSpec.year) : '');
    setEditCarTrim(c.prizeSpec?.trim || '');
    setEditCarCondition(c.prizeSpec?.condition || '');
    setEditCarColor(c.prizeSpec?.color || '');
    setEditCarEstimatedValueNgn(c.prizeSpec?.estimatedValueNgn ? String(c.prizeSpec.estimatedValueNgn) : '');
    setEditCarMileage(c.prizeSpec?.mileage || '');
    setEditCarInspectionStatus(c.prizeSpec?.inspectionStatus || '');
    setEditCarVin(c.prizeSpec?.vin || '');
    setEditCarDescription(c.prizeSpec?.description || '');
    setEditPrizeTitle(c.prizeSpec?.title || '');
    setEditPrizeBrand(c.prizeSpec?.brand || '');
    setEditPrizeModel(c.prizeSpec?.model || '');
    setEditPrizeCondition(c.prizeSpec?.condition || '');
    setEditPrizeSpecs(c.prizeSpec?.specs || '');
    setEditPrizeColor(c.prizeSpec?.color || '');
    setEditPrizeEstimatedValueNgn(c.prizeSpec?.estimatedValueNgn ? String(c.prizeSpec.estimatedValueNgn) : '');
    setEditPrizeDescription(c.prizeSpec?.description || '');
    const existingImages: PrizeImageItem[] =
      Array.isArray(c.prizeSpec?.images) && c.prizeSpec.images.length > 0
        ? c.prizeSpec.images
        : c.prizeSpec?.imageUrl
          ? [{
              imageId: c.prizeSpec?.imageId || null,
              imageUrl: c.prizeSpec.imageUrl,
              source: c.prizeSpec?.imageSource || 'upload',
              isPrimary: true,
            }]
          : [];
    syncPrimaryCardPhoto(existingImages, true);
    setEditDrawRuleMode(c.drawRules?.mode || 'auto_when_full');
    setEditAutoDrawWhenFull(c.drawRules?.autoDrawWhenFull ?? true);
    setEditDrawRulesText(c.drawRules?.rulesText || '');
    setEditTimeoutSec(String(c.reservationTimeoutSec || 600));
    setEditAutoRenew(c.autoRenew ?? true);
    setEditVisibility(c.visibility || 'public');
    setEditAllowedCountries(c.allowedCountries || []);
    setEditInviteCode(c.inviteCode || '');
  };

  const handleSaveCardEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCard) return;
    if (uploadingPrizeImage || generatingPrizeImage) {
      showToast('Please wait for photo upload to finish before saving changes.');
      return;
    }
    setSavingAction(true);
    setGamesErrorBanner(null);
    setErrorBanner(null);
    try {
      const normalizedImages = normalizePrizeImageList(editPrizeImages);
      const primaryImg = normalizedImages.find((i) => i.isPrimary) || normalizedImages[0] || null;
      const payload: Record<string, unknown> = {
        title: editCardTitle.trim(),
        entryPriceNgn: Number(editCardPrice),
        totalSlots: Math.max(10, Math.min(600000, Number(editCardSlots) || 100)),
        winnersCount: Math.max(1, Math.min(10, Number(editCardWinnersCount) || 1)),
        payoutMode: editCardPayoutMode,
        ...(editCardPayoutMode === 'fixed_payout'
          ? { winnerPayoutNgn: Math.max(0, Number(editCardWinnerPayoutNgn) || 0) }
          : { commissionPercent: Math.max(0, Math.min(95, Number(editCardCommissionPct) || 10)) }),
        ownerPercent: Math.max(0, Math.min(95, Number(editCardOwnerPct) || 0)),
        gameType: editCardGameType.trim(),
        showcaseStyle: editCardShowcaseStyle,
        prizeType: editCardPrizeType,
        reservationTimeoutSec: Math.max(60, Math.min(3600, Number(editTimeoutSec) || 600)),
        autoRenew: editAutoRenew,
        visibility: editVisibility,
        allowedCountries: editAllowedCountries,
        inviteCode: editInviteCode.trim() || null,
        drawRules: {
          mode: editDrawRuleMode,
          autoDrawWhenFull: editAutoDrawWhenFull,
          rulesText: editDrawRulesText,
        },
        prizeImages: normalizedImages,
      };

      if (editCardPrizeType === 'car') {
        payload.carBrand = editCarBrand.trim();
        payload.carModel = editCarModel.trim();
        payload.carYear = Number(editCarYear) || 2024;
        payload.carTrim = editCarTrim.trim();
        payload.carCondition = editCarCondition.trim();
        payload.carColor = editCarColor.trim();
        payload.carEstimatedValueNgn = Number(editCarEstimatedValueNgn) || 0;
        payload.carMileage = editCarMileage.trim();
        payload.carInspectionStatus = editCarInspectionStatus.trim();
        payload.carVin = editCarVin.trim();
        payload.carDescription = editCarDescription.trim();
      } else if (editCardPrizeType !== 'cash') {
        payload.prizeTitle = editPrizeTitle.trim();
        payload.prizeBrand = editPrizeBrand.trim();
        payload.prizeModel = editPrizeModel.trim();
        payload.prizeCondition = editPrizeCondition.trim();
        payload.prizeSpecs = editPrizeSpecs.trim();
        payload.prizeColor = editPrizeColor.trim();
        payload.prizeEstimatedValueNgn = Number(editPrizeEstimatedValueNgn) || 0;
        payload.prizeDescription = editPrizeDescription.trim();
      }

      if (primaryImg?.imageId || primaryImg?.imageUrl || editPrizeImageId || editPrizeImageUrl) {
        const resolvedImgUrl = primaryImg?.imageUrl || editPrizeImageUrl || '';
        const resolvedImgId =
          primaryImg?.imageId || editPrizeImageId || extractImageIdFromUrl(resolvedImgUrl);
        if (resolvedImgId) payload.prizeImageId = resolvedImgId;
        if (resolvedImgUrl) payload.prizeImageUrl = resolvedImgUrl;
        payload.prizeImageSource = primaryImg?.source || editPrizeImageSource || 'upload';
      }

      await apiRequest(`/owner/cards/${editingCard.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setEditingCard(null);
      showToast('Game card and prize specifications updated');
      await Promise.all([onRefreshAll(), loadDashboard()]);
    } catch (err) {
      reportGamesError(err instanceof Error ? err.message : 'Failed to update card');
    } finally {
      setSavingAction(false);
    }
  };

  const handleCreateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingPrizeImage || generatingPrizeImage) {
      showToast('Please wait for photo upload to finish before launching the card.');
      return;
    }
    setSavingAction(true);
    setGamesErrorBanner(null);
    setErrorBanner(null);
    try {
      const parsedTiers = newCardPrizeTiers
        .split(',')
        .map((v) => Number(v.trim()))
        .filter((v) => Number.isFinite(v) && v > 0);
      const totalSlots = Math.max(10, Math.min(600000, Number(newCardSlots) || CARD_TOTAL_SLOTS));
      const normalizedImages = normalizePrizeImageList(prizeImages);
      const primaryImg = normalizedImages.find((i) => i.isPrimary) || normalizedImages[0] || null;
      const payload: Record<string, unknown> = {
        cardNumber: Number(newCardNumber),
        emoji: newCardEmoji,
        title: newCardTitle,
        entryPriceNgn: Number(newCardPrice),
        totalSlots,
        winnersCount: Math.max(1, Math.min(10, Number(newCardWinnersCount) || 1)),
        payoutMode: newCardPayoutMode,
        ...(newCardPayoutMode === 'fixed_payout' && Number(newCardWinnerPayoutNgn) > 0
          ? { winnerPayoutNgn: Number(newCardWinnerPayoutNgn) }
          : { commissionPercent: Math.max(0, Math.min(95, Number(newCardCommissionPct) || 10)) }),
        ownerPercent: Math.max(0, Math.min(95, Number(newCardOwnerPct) || 0)),
        adRevenueBps: Math.round(Math.max(0, Math.min(100, Number(newCardAdRevPct) || 100)) * 100),
        gameType: newCardGameType,
        showcaseStyle: newCardShowcaseStyle,
        prizeType: newCardPrizeType,
        reservationTimeoutSec: Math.max(60, Math.min(3600, Number(cardTimeoutSec) || 600)),
        autoRenew,
        visibility: cardVisibility,
        ...(allowedCountries.length > 0 ? { allowedCountries } : {}),
        ...(inviteCode.trim() ? { inviteCode: inviteCode.trim() } : {}),
        drawRules: {
          mode: drawRuleMode,
          autoDrawWhenFull,
          rulesText: drawRulesText,
        },
        ...(parsedTiers.length > 0 ? { prizeAmountsNgn: parsedTiers } : {}),
        ...(normalizedImages.length > 0 ? { prizeImages: normalizedImages } : {}),
        ...(selectedLibraryPrizeId ? { prizeLibraryId: selectedLibraryPrizeId } : {}),
      };

      if (newCardPrizeType === 'car') {
        payload.carBrand = carBrand;
        payload.carModel = carModel;
        payload.carYear = Number(carYear) || 2024;
        payload.carTrim = carTrim;
        payload.carCondition = carCondition;
        payload.carEstimatedValueNgn = Number(carEstimatedValueNgn) || 0;
        payload.carDescription = carDescription;
        payload.carColor = carColor;
        payload.carMileage = carMileage;
        payload.carInspectionStatus = carInspectionStatus;
        payload.carVin = carVin;
      } else if (newCardPrizeType !== 'cash') {
        payload.prizeTitle = prizeTitle;
        payload.prizeBrand = prizeBrand;
        payload.prizeModel = prizeModel;
        payload.prizeCondition = prizeCondition;
        payload.prizeSpecs = prizeSpecs;
        payload.prizeColor = prizeColor;
        payload.prizeEstimatedValueNgn = Number(prizeEstimatedValueNgn) || 0;
        payload.prizeDescription = prizeDescription;
      }

      if (primaryImg?.imageId || primaryImg?.imageUrl || prizeImageId || prizeImageUrl) {
        const resolvedImgUrl = primaryImg?.imageUrl || prizeImageUrl || '';
        const resolvedImgId =
          primaryImg?.imageId || prizeImageId || extractImageIdFromUrl(resolvedImgUrl);
        if (resolvedImgId) payload.prizeImageId = resolvedImgId;
        if (resolvedImgUrl) payload.prizeImageUrl = resolvedImgUrl;
        payload.prizeImageSource = primaryImg?.source || prizeImageSource || 'upload';
      }

      await apiRequest('/owner/cards', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setPrizeImages([]);
      setPrizeImageId(null);
      setPrizeImageUrl(null);
      setPrizeImageSource(null);
      setPrizePhotoUrlInput('');
      setSelectedLibraryPrizeId('');
      showToast(`Created ${newCardTitle}`);
      await Promise.all([onRefreshAll(), loadDashboard()]);
    } catch (err) {
      reportGamesError(err instanceof Error ? err.message : 'Failed to create card');
    } finally {
      setSavingAction(false);
    }
  };

  const handleToggleCardStatus = async (cardId: string, currentStatus: string) => {
    setSavingAction(true);
    setErrorBanner(null);
    try {
      const nextStatus = currentStatus === 'paused' ? 'open' : 'paused';
      await apiRequest(`/owner/cards/${cardId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      showToast(`Card status -> ${nextStatus}`);
      await Promise.all([onRefreshAll(), loadDashboard()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update card status');
    } finally {
      setSavingAction(false);
    }
  };

  const handleToggleAutoRenew = async (cardId: string, currentAutoRenew: boolean | undefined) => {
    setSavingAction(true);
    setErrorBanner(null);
    try {
      const nextAutoRenew = !(currentAutoRenew ?? true);
      await apiRequest(`/owner/cards/${cardId}`, {
        method: 'PATCH',
        body: JSON.stringify({ autoRenew: nextAutoRenew }),
      });
      showToast(nextAutoRenew ? 'Auto-Renew enabled for next round' : 'Auto-Renew stopped manually');
      await Promise.all([onRefreshAll(), loadDashboard()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to toggle auto-renew');
    } finally {
      setSavingAction(false);
    }
  };

  const handleToggleCardVisibility = async (
    cardId: string,
    currentVisibility: CardVisibility | undefined
  ) => {
    setSavingAction(true);
    setErrorBanner(null);
    try {
      const nextVisibility: CardVisibility =
        currentVisibility === 'private' ? 'public' : 'private';
      await apiRequest(`/owner/cards/${cardId}`, {
        method: 'PATCH',
        body: JSON.stringify({ visibility: nextVisibility }),
      });
      showToast(
        nextVisibility === 'public'
          ? 'Game published to player lobby'
          : 'Game hidden from public lobby (Owner-only)'
      );
      await Promise.all([onRefreshAll(), loadDashboard()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update visibility');
    } finally {
      setSavingAction(false);
    }
  };

  const handleRestoreFd53Games = async () => {
    setRestoringFd53(true);
    setGamesErrorBanner(null);
    setErrorBanner(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        restoredCards: Array<{ cardId: string; title: string; totalSlots: number; entryPriceNgn: number }>;
        skippedCards: Array<{ cardId: string; title: string; reason: string }>;
        restoredGameTypes: string[];
        unrecoverableNotice: string;
      }>('/owner/restore-fd53-games', { method: 'POST' });
      setRestoreSummary({
        restoredCards: res.restoredCards || [],
        skippedCards: res.skippedCards || [],
        restoredGameTypes: res.restoredGameTypes || [],
        unrecoverableNotice: res.unrecoverableNotice || '',
      });
      showToast(
        res.restoredCards?.length
          ? `Restored ${res.restoredCards.length} FD53 game(s) into Firebase`
          : 'All FD53 games & currency rules are already synced'
      );
      await Promise.all([onRefreshAll(), loadDashboard()]);
    } catch (err) {
      reportGamesError(err instanceof Error ? err.message : 'Failed to restore FD53 games');
    } finally {
      setRestoringFd53(false);
    }
  };

  const handleManualDraw = async (cardId: string) => {
    setSavingAction(true);
    setErrorBanner(null);
    try {
      await apiRequest(`/owner/cards/${cardId}/draw`, { method: 'POST' });
      showToast('✨ AI Opening sequence started! Watch reveal inside card chatroom.');
      await Promise.all([onRefreshAll(), loadDashboard()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Cannot draw card');
    } finally {
      setSavingAction(false);
    }
  };

  const handleAddGameType = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAction(true);
    setErrorBanner(null);
    try {
      await apiRequest('/owner/game-types', {
        method: 'POST',
        body: JSON.stringify({
          typeKey: newGameTypeKey || newGameTypeName,
          name: newGameTypeName,
          description: newGameTypeDesc,
          minSlots: Number(newGameTypeMinSlots) || 10,
          maxSlots: Number(newGameTypeMaxSlots) || 1000,
          supportsMultiWinner: newGameTypeMultiWinner,
          supportsVehiclePrize: newGameTypeVehicle,
        }),
      });
      setNewGameTypeKey('');
      setNewGameTypeName('');
      setNewGameTypeDesc('');
      showToast('Future game type registered on FD53');
      await loadDashboard();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to add game type');
    } finally {
      setSavingAction(false);
    }
  };

  const handleToggleModuleEnabled = async (moduleKey: string, currentEnabled: boolean) => {
    setSavingAction(true);
    try {
      await apiRequest(`/owner/modules/${moduleKey}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !currentEnabled }),
      });
      showToast(`${moduleKey} -> ${!currentEnabled ? 'enabled' : 'disabled'}`);
      await loadDashboard();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to toggle module');
    } finally {
      setSavingAction(false);
    }
  };

  const handleCreateWorkModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newModTitle.trim()) return;
    setSavingAction(true);
    setErrorBanner(null);
    try {
      const res = await apiRequest<{ module?: { moduleKey?: string } }>('/owner/modules', {
        method: 'POST',
        body: JSON.stringify({
          title: newModTitle.trim(),
          category: newModCategory,
          description: newModDesc.trim(),
          fields: newModFields
            .split(',')
            .map((f) => f.trim())
            .filter(Boolean),
        }),
      });
      setNewModTitle('');
      setNewModDesc('');
      setShowNewModuleForm(false);
      if (res.module?.moduleKey) setActiveModuleKey(res.module.moduleKey);
      showToast('Custom work module created');
      await loadDashboard();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to create work module');
    } finally {
      setSavingAction(false);
    }
  };

  const handleCreateModuleRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRecTitle.trim()) return;
    setSavingAction(true);
    setErrorBanner(null);
    try {
      await apiRequest(`/owner/modules/${activeModuleKey}/records`, {
        method: 'POST',
        body: JSON.stringify({
          title: newRecTitle.trim(),
          priority: newRecPriority,
          assignedTo: newRecAssignedTo.trim() || undefined,
          payload: newRecNotes.trim() ? { notes: newRecNotes.trim() } : {},
        }),
      });
      setNewRecTitle('');
      setNewRecAssignedTo('');
      setNewRecNotes('');
      showToast('Module record saved');
      await loadDashboard();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save module record');
    } finally {
      setSavingAction(false);
    }
  };

  const handleUpdateRecordStatus = async (recordId: string, status: string) => {
    setSavingAction(true);
    try {
      await apiRequest(`/owner/modules/${activeModuleKey}/records/${recordId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast(`Record -> ${status}`);
      await loadDashboard();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update record');
    } finally {
      setSavingAction(false);
    }
  };

  const handleTicketReply = async (ticketId: string, status: string) => {
    setSavingAction(true);
    try {
      const reply = (ticketReplyMap[ticketId] || '').trim();
      await apiRequest(`/owner/support/tickets/${ticketId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, ...(reply ? { reply } : {}) }),
      });
      setTicketReplyMap((prev) => ({ ...prev, [ticketId]: '' }));
      showToast(`Ticket marked ${status}`);
      await loadDashboard();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update ticket');
    } finally {
      setSavingAction(false);
    }
  };

  const handleSavePlatformConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAction(true);
    setErrorBanner(null);
    try {
      await apiRequest('/admin/config', {
        method: 'PATCH',
        body: JSON.stringify({
          commissionPercent: Number(commissionPct),
          reservationTimeoutSec: Math.max(60, Number(reservationTimeoutSec) || 600),
          maxReservationsPerUser: Math.max(1, Number(maxReservationsPerUser) || 20),
          defaultKycThresholdNgn: Math.max(1000, Number(defaultKycThresholdNgn) || 500000),
          megaFirstPrizeNgn: Math.max(1000, Number(megaFirstPrizeNgn) || 1000000000),
          megaSecondPrizeNgn: Math.max(1000, Number(megaSecondPrizeNgn) || 30000000),
          lexusMarketValueNgn: Number(lexusValueNgn),
          lexusMileage,
          lexusInspection,
          lexusVin,
        }),
      });
      showToast('Owner configuration saved');
      await Promise.all([onRefreshAll(), loadDashboard()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save configuration');
    } finally {
      setSavingAction(false);
    }
  };

  const handleUpdateCountryStatus = async (
    countryCode: string,
    nextStatus: 'real_money_enabled' | 'compliance_pending' | 'watch_only' | 'blocked'
  ) => {
    try {
      await apiRequest('/admin/config', {
        method: 'PATCH',
        body: JSON.stringify({
          countryRules: {
            [countryCode]: {
              realMoneyEnabled: nextStatus === 'real_money_enabled',
              complianceStatus: nextStatus,
            },
          },
        }),
      });
      showToast(`${countryCode} -> ${nextStatus.replace(/_/g, ' ')}`);
      await Promise.all([onRefreshAll(), loadDashboard()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update country status');
    }
  };

  const handleUpdateAwardStatus = async (awardId: string, claimStatus: string) => {
    try {
      await apiRequest(`/admin/awards/${awardId}`, {
        method: 'PATCH',
        body: JSON.stringify({ claimStatus }),
      });
      showToast(`Award -> ${claimStatus}`);
      await Promise.all([onRefreshAll(), loadDashboard()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update award');
    }
  };

  const handleCreateBackup = async () => {
    setSavingAction(true);
    try {
      await apiRequest('/admin/migration/backup', { method: 'POST' });
      showToast('FD53 state snapshot backed up');
      await loadDashboard();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Backup failed');
    } finally {
      setSavingAction(false);
    }
  };

  const m = data?.metrics;

  return (
    <div className="space-y-3.5 pt-2 pb-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBackHome}
            className="min-w-[38px] min-h-[38px] rounded-xl bg-[#11151E] border border-[#232A3B] flex items-center justify-center shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold flex items-center gap-1.5 truncate">
              <Shield className="w-4 h-4 text-amber-400 shrink-0" />
              {isOwner ? 'Owner Control Center' : `Staff Control Center (${user?.role})`}
            </h2>
            <p className="text-[10px] text-slate-400 truncate">
              FD53 Authoritative Role · {user?.email}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadDashboard(true)}
          className="min-h-[34px] px-2.5 rounded-lg bg-[#11151E] border border-[#232A3B] text-[11px] font-bold text-amber-400 flex items-center gap-1 shrink-0"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          Sync
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1 no-scrollbar">
        {visibleTabs.map((t) => {
          const unreadBadge =
            t.id === 'support' ? m?.unreadSupportCount || m?.openSupportTicketsCount || 0 : 0;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 shrink-0 border ${
                tab === t.id
                  ? 'bg-amber-500 text-slate-950 border-amber-500'
                  : 'bg-[#11151E] text-slate-300 border-[#232A3B]'
              }`}
            >
              <t.icon className="w-3 h-3" />
              {t.label}
              {unreadBadge > 0 && (
                <span
                  className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-extrabold tabular-nums ${
                    tab === t.id ? 'bg-slate-950 text-amber-400' : 'bg-amber-500 text-slate-950'
                  }`}
                >
                  {unreadBadge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {!data && loading ? (
        <div className="p-6 rounded-2xl bg-[#11151E] border border-[#232A3B] text-center space-y-2">
          <div className="w-6 h-6 border-2 border-amber-400 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-semibold text-slate-200">Loading authoritative FD53 metrics...</p>
          <p className="text-[11px] text-slate-400">Syncing users, ledger metrics, cards & compliance state</p>
        </div>
      ) : !data ? (
        <div className="p-6 rounded-2xl bg-[#11151E] border border-red-500/30 text-center space-y-3">
          <p className="text-xs font-semibold text-red-300">
            {loadError || 'Unable to load Owner Control Center metrics.'}
          </p>
          <button
            type="button"
            onClick={() => void loadDashboard(true)}
            className="min-h-[36px] px-4 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry Sync
          </button>
        </div>
      ) : (
        <>
          {/* 1. OVERVIEW */}
          {tab === 'overview' && m && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-3 rounded-xl bg-[#11151E] border border-[#232A3B]">
                  <p className="text-[10px] text-slate-400">Total Users</p>
                  <p className="text-lg font-extrabold tabular-nums">{m.totalUsers}</p>
                  <p className="text-[10px] text-emerald-400 tabular-nums">
                    {m.activeUsers} active · +{m.newUsersToday} today
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#11151E] border border-[#232A3B]">
                  <p className="text-[10px] text-slate-400">Wallet Liability</p>
                  <p className="text-sm font-extrabold tabular-nums text-amber-400 truncate">
                    {m.totalWalletBalanceFormatted}
                  </p>
                  <p className="text-[10px] text-slate-400 tabular-nums">
                    Banned: {m.bannedUsersCount}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#11151E] border border-[#232A3B]">
                  <p className="text-[10px] text-slate-400">Total Deposits</p>
                  <p className="text-sm font-extrabold tabular-nums text-emerald-400 truncate">
                    {m.totalDepositsFormatted}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#11151E] border border-[#232A3B]">
                  <p className="text-[10px] text-slate-400">Total Withdrawals</p>
                  <p className="text-sm font-extrabold tabular-nums text-sky-300 truncate">
                    {m.totalWithdrawalsFormatted}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#11151E] border border-[#232A3B]">
                  <p className="text-[10px] text-slate-400">Ticket Volume</p>
                  <p className="text-sm font-extrabold tabular-nums truncate">
                    {m.totalVolumeFormatted}
                  </p>
                  <p className="text-[10px] text-slate-400 tabular-nums">
                    {m.totalPurchasesCount} numbers · {m.totalRounds} draws
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#11151E] border border-[#232A3B]">
                  <p className="text-[10px] text-slate-400">Open Support</p>
                  <p className="text-lg font-extrabold tabular-nums text-amber-300">
                    {m.openSupportTicketsCount}
                  </p>
                  <p className="text-[10px] text-slate-400">Tickets awaiting action</p>
                </div>
              </div>

              {/* Owner Withdrawal Balance & Split Earnings Summary (Owner or view_financials only) */}
              {(isOwner || hasPerm('view_financials')) && (
                <div className="space-y-2">
                  <div
                    onClick={() => isOwner && setTab('withdrawals')}
                    className={`${isOwner ? 'cursor-pointer hover:border-emerald-500/60' : ''} p-3.5 rounded-2xl bg-gradient-to-r from-emerald-950/40 via-[#11151E] to-[#181D29] border border-emerald-500/30 flex items-center justify-between transition-colors`}
                  >
                    <div className="space-y-0.5">
                      <p className="text-[10px] uppercase font-bold tracking-wider text-emerald-400">Available Owner Withdrawal Balance</p>
                      <p className="text-xl font-extrabold text-emerald-300 tabular-nums font-mono">
                        ₦{(data?.financialLedger?.availableWithdrawalBalanceNgn ?? data?.earningsSummary?.withdrawalReadyBalanceNgn ?? 0).toLocaleString()}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        Gross revenue ₦{(data?.financialLedger?.totalRevenueFromPurchasesNgn ?? data?.earningsSummary?.totalRevenueFromPurchasesNgn ?? 0).toLocaleString()} · ₦{(data?.financialLedger?.reservedWinnerPayoutBalanceNgn ?? 0).toLocaleString()} held for winners
                      </p>
                    </div>
                    {isOwner && (
                      <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold shrink-0">
                        <span>Manage Payouts</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-3 rounded-xl bg-[#11151E] border border-[#232A3B]">
                      <p className="text-[10px] text-slate-400">Card Owner Profit vs Platform Fee</p>
                      <p className="text-xs font-extrabold text-emerald-300 tabular-nums">
                        Owner: ₦{(data?.earningsSummary?.cardOwnerProfitNgn ?? 0).toLocaleString()}
                      </p>
                      <p className="text-[10px] text-amber-300 tabular-nums">
                        Platform Hosting: ₦{(data?.earningsSummary?.cardCommissionEarningsNgn ?? 0).toLocaleString()}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-[#11151E] border border-[#232A3B]">
                      <p className="text-[10px] text-slate-400">Ad Revenue Split (Owner vs Platform)</p>
                      <p className="text-xs font-extrabold text-sky-300 tabular-nums">
                        Owner Ads: ₦{(data?.earningsSummary?.ownerAdEarningsNgn ?? 0).toLocaleString()}
                      </p>
                      <p className="text-[10px] text-slate-300 tabular-nums">
                        Platform Ads: ₦{(data?.earningsSummary?.platformAdEarningsNgn ?? 0).toLocaleString()}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* FD53 Payment & Ledger Architecture */}
              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">FD53 Payment & Ledger Engine</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300">
                    100% FD53 Managed
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  All deposits, Paystack keys, webhook signature secrets, wallet credits, withdrawals, and ledger updates are handled exclusively by FD53.
                </p>
              </div>

              {/* Suspicious Activity Signals */}
              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
                <h3 className="text-xs font-bold flex items-center gap-1.5 text-amber-400">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Suspicious Behavior & Risk Signals ({data?.suspiciousActivity.length || 0})
                </h3>
                {!data?.suspiciousActivity.length ? (
                  <p className="text-[11px] text-slate-500">No suspicious activity detected.</p>
                ) : (
                  <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                    {data.suspiciousActivity.slice(0, 20).map((sig) => (
                      <div
                        key={sig.id}
                        className="p-2 rounded-xl bg-[#181D29] border border-[#232A3B] text-[10px] space-y-0.5"
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`font-bold uppercase ${
                              sig.severity === 'high'
                                ? 'text-red-400'
                                : sig.severity === 'medium'
                                  ? 'text-amber-400'
                                  : 'text-slate-300'
                            }`}
                          >
                            {sig.severity} · {sig.category}
                          </span>
                          <span className="text-slate-500">
                            {new Date(sig.createdAt).toLocaleTimeString()}
                          </span>
                        </div>
                        <p className="text-slate-200 font-semibold">{sig.username}</p>
                        <p className="text-slate-400">{sig.summary}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. USERS */}
          {tab === 'users' && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                <input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search user by username, email, or ID..."
                  className="w-full min-h-[38px] pl-8 pr-3 rounded-xl bg-[#11151E] border border-[#232A3B] text-xs"
                />
              </div>

              {/* Message Composer Modal/Box */}
              {messageTarget && (
                <form
                  onSubmit={handleSendDirectMessage}
                  className="p-3.5 rounded-2xl bg-[#11151E] border border-amber-500/50 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-400">
                      Message {messageTarget.username} ({messageTarget.email})
                    </span>
                    <button
                      type="button"
                      onClick={() => setMessageTarget(null)}
                      className="text-[11px] text-slate-400"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      value={messageSubject}
                      onChange={(e) => setMessageSubject(e.target.value)}
                      placeholder="Subject"
                      className="col-span-2 min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                    <select
                      value={messageCategory}
                      onChange={(e) => setMessageCategory(e.target.value)}
                      className="min-h-[36px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px]"
                    >
                      <option value="owner_notice">Notice</option>
                      <option value="kyc_request">KYC</option>
                      <option value="payout_update">Payout</option>
                      <option value="support_reply">Support</option>
                    </select>
                  </div>
                  <textarea
                    required
                    rows={3}
                    value={messageBody}
                    onChange={(e) => setMessageBody(e.target.value)}
                    placeholder="Write direct message to player..."
                    className="w-full p-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                  <button
                    type="submit"
                    disabled={savingAction}
                    className="w-full min-h-[38px] rounded-xl bg-amber-500 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send Direct Message
                  </button>
                </form>
              )}

              {/* Activity Drilldown Drawer */}
              {activityUser && (
                <div className="p-3.5 rounded-2xl bg-[#11151E] border border-sky-500/40 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-sky-300">
                        User Activity · {activityUser.username}
                      </p>
                      <p className="text-[10px] text-slate-400">{activityUser.email}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActivityUser(null)}
                      className="text-[11px] text-slate-400"
                    >
                      Close
                    </button>
                  </div>
                  {activityLoading ? (
                    <p className="text-[11px] text-slate-400">Loading FD53 user activity...</p>
                  ) : activityDetail ? (
                    <div className="space-y-2 text-[11px]">
                      <div className="p-2 rounded-lg bg-[#181D29] flex items-center justify-between">
                        <span className="text-slate-400">Wallet Balance</span>
                        <span className="font-bold text-amber-400">
                          {activityDetail.wallet.displayBalance ||
                            `₦${activityDetail.wallet.canonicalBalanceNgn.toLocaleString()}`}
                        </span>
                      </div>
                      <p className="text-[10px] font-bold text-slate-400">
                        Tickets Purchased ({activityDetail.tickets.length})
                      </p>
                      <div className="max-h-28 overflow-y-auto space-y-1">
                        {activityDetail.tickets.slice(0, 15).map((t, idx) => (
                          <div
                            key={`${t.cardId}_${t.number}_${idx}`}
                            className="flex items-center justify-between px-2 py-1 rounded bg-[#181D29] text-[10px]"
                          >
                            <span>
                              #{t.number} · Round #{t.roundNumber}
                            </span>
                            <span className="text-slate-400">₦{t.amountNgn.toLocaleString()}</span>
                          </div>
                        ))}
                      </div>
                      <p className="text-[10px] font-bold text-slate-400">
                        Audit Events ({activityDetail.auditLogs.length})
                      </p>
                      <div className="max-h-28 overflow-y-auto space-y-1">
                        {activityDetail.auditLogs.slice(0, 10).map((a) => (
                          <div key={a.id} className="px-2 py-1 rounded bg-[#181D29] text-[10px]">
                            <span className="text-amber-300 font-bold">{a.eventType}</span> ·{' '}
                            {new Date(a.createdAt).toLocaleString()}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              )}

              {/* User Cards */}
              <div className="space-y-2">
                {filteredUsers.map((u) => (
                  <div
                    key={u.id}
                    className={`p-3 rounded-2xl bg-[#11151E] border space-y-2 ${
                      u.banned ? 'border-red-500/45' : 'border-[#232A3B]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate flex items-center gap-1.5">
                          <span>{u.username}</span>
                          {u.role === 'owner' && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px]">
                              OWNER
                            </span>
                          )}
                          {u.banned && (
                            <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 text-[9px]">
                              BANNED
                            </span>
                          )}
                          {!u.banned && u.isActive && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px]">
                              ACTIVE
                            </span>
                          )}
                        </p>
                        <p className="text-[10px] text-slate-400 truncate">{u.email}</p>
                      </div>
                      <span className="text-xs font-extrabold text-amber-400 tabular-nums shrink-0">
                        {u.balanceFormatted}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1 text-[10px] text-slate-400 bg-[#181D29] p-2 rounded-xl tabular-nums">
                      <div>Dep: ₦{u.depositsNgn.toLocaleString()}</div>
                      <div>Wd: ₦{u.withdrawalsNgn.toLocaleString()}</div>
                      <div>Tickets: {u.ticketsBought}</div>
                      <div>Wins: {u.winsCount}</div>
                    </div>

                    {u.banned && u.banReason && (
                      <p className="text-[10px] text-red-300">Reason: {u.banReason}</p>
                    )}

                    {u.role !== 'owner' && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => void handleOpenUserActivity(u)}
                          className="min-h-[30px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-[10px] font-bold text-sky-300"
                        >
                          Activity
                        </button>
                        <button
                          type="button"
                          onClick={() => setMessageTarget(u)}
                          className="min-h-[30px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-[10px] font-bold text-amber-300 flex items-center gap-1"
                        >
                          <Mail className="w-3 h-3" />
                          Message
                        </button>
                        {!u.banned && (
                          <input
                            value={banReasonMap[u.id] || ''}
                            onChange={(e) =>
                              setBanReasonMap((prev) => ({ ...prev, [u.id]: e.target.value }))
                            }
                            placeholder="Ban reason..."
                            className="flex-1 min-w-[90px] min-h-[30px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[10px]"
                          />
                        )}
                        <button
                          type="button"
                          disabled={savingAction}
                          onClick={() => void handleBanToggle(u)}
                          className={`min-h-[30px] px-2.5 rounded-lg text-[10px] font-bold flex items-center gap-1 ${
                            u.banned
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : 'bg-red-500/20 text-red-300 border border-red-500/40'
                          }`}
                        >
                          <Ban className="w-3 h-3" />
                          {u.banned ? 'Unban' : 'Ban'}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. PAYMENTS */}
          {tab === 'payments' && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                <input
                  value={paymentSearch}
                  onChange={(e) => setPaymentSearch(e.target.value)}
                  placeholder="Search reference, email, intent..."
                  className="w-full min-h-[38px] pl-8 pr-3 rounded-xl bg-[#11151E] border border-[#232A3B] text-xs"
                />
              </div>

              <div className="flex items-center gap-1 overflow-x-auto pb-1">
                {(['all', 'pending', 'settled', 'failed', 'cancelled', 'reversed'] as const).map(
                  (st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setPaymentStatusFilter(st)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase shrink-0 ${
                        paymentStatusFilter === st
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-[#11151E] text-slate-400 border border-[#232A3B]'
                      }`}
                    >
                      {st}
                    </button>
                  )
                )}
                <select
                  value={paymentProviderFilter}
                  onChange={(e) => setPaymentProviderFilter(e.target.value)}
                  className="px-2 py-1 rounded-lg bg-[#11151E] border border-[#232A3B] text-[10px] font-bold text-slate-200 shrink-0"
                >
                  <option value="all">All Rails</option>
                  <option value="wallet">Wallet</option>
                  <option value="paystack">Paystack</option>
                  <option value="stripe">Stripe</option>
                </select>
              </div>

              {filteredPayments.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">No matching payments.</p>
              ) : (
                <div className="space-y-2">
                  {filteredPayments.map((p) => (
                    <div
                      key={p.intentId}
                      className="p-3 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold uppercase truncate">
                            {p.purpose} · {p.provider} ·{' '}
                            <span
                              className={
                                p.status === 'settled'
                                  ? 'text-emerald-400'
                                  : p.status === 'pending'
                                    ? 'text-amber-400'
                                    : 'text-red-400'
                              }
                            >
                              {p.status}
                            </span>
                          </p>
                          <p className="text-[10px] text-slate-300 truncate">
                            {p.username} ({p.email})
                          </p>
                          <p className="text-[10px] font-mono text-slate-500 truncate">
                            {p.reference}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs font-extrabold tabular-nums">
                            ₦{p.canonicalAmountNgn.toLocaleString()}
                          </p>
                          <p className="text-[10px] text-slate-400 tabular-nums">
                            {p.displayCurrency} {p.displayAmount.toLocaleString()}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {p.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              disabled={savingAction}
                              onClick={() => void handleReconcilePayment(p.intentId, 'settled')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 text-[10px] font-bold"
                            >
                              Settle
                            </button>
                            <button
                              type="button"
                              disabled={savingAction}
                              onClick={() => void handleReconcilePayment(p.intentId, 'failed')}
                              className="px-2.5 py-1 rounded-lg bg-red-500/20 text-red-300 text-[10px] font-bold"
                            >
                              Fail / Refund
                            </button>
                          </>
                        )}
                        {p.status === 'settled' && p.purpose !== 'checkout' && (
                          <button
                            type="button"
                            disabled={savingAction}
                            onClick={() => void handleReconcilePayment(p.intentId, 'reversed')}
                            className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 text-[10px] font-bold"
                          >
                            Reverse Ledger
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 4. NUMBERS & WINNERS */}
          {tab === 'numbers' && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                <input
                  value={numberSearch}
                  onChange={(e) => setNumberSearch(e.target.value)}
                  placeholder="Filter by card, username, or slot #..."
                  className="w-full min-h-[38px] pl-8 pr-3 rounded-xl bg-[#11151E] border border-[#232A3B] text-xs"
                />
              </div>

              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
                <h3 className="text-xs font-bold text-amber-400">
                  Who Bought Which Number ({filteredPurchases.length})
                </h3>
                {filteredPurchases.length === 0 ? (
                  <p className="text-[11px] text-slate-500">No number purchases recorded.</p>
                ) : (
                  <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                    {filteredPurchases.map((np) => (
                      <div
                        key={np.id}
                        className="p-2 rounded-xl bg-[#181D29] flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <p className="font-bold truncate">
                            #{np.number} {np.symbol} · {np.username}
                          </p>
                          <p className="text-[10px] text-slate-400 truncate">
                            {np.cardTitle} · Round #{np.roundNumber}
                          </p>
                        </div>
                        <span className="text-xs font-bold text-emerald-400 tabular-nums shrink-0">
                          ₦{np.amountPaidNgn.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
                <h3 className="text-xs font-bold text-emerald-400">
                  Who Won Each Game ({data?.gameWinners.length || 0})
                </h3>
                {!data?.gameWinners.length ? (
                  <p className="text-[11px] text-slate-500">No completed game draws yet.</p>
                ) : (
                  <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                    {data.gameWinners.map((w) => (
                      <div
                        key={w.drawId}
                        className="p-2 rounded-xl bg-[#181D29] flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <p className="font-bold truncate">
                            🏆 {w.winnerUsername} · #{w.winningNumber}
                          </p>
                          <p className="text-[10px] text-slate-400 truncate">
                            {w.cardTitle} · Round #{w.roundNumber}
                          </p>
                        </div>
                        <span className="text-xs font-extrabold text-amber-400 tabular-nums shrink-0">
                          ₦{w.payoutNgn.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 5. GAMES & FUTURE GAME TYPES */}
          {tab === 'games' && (
            <div className="space-y-3">
              {gamesErrorBanner && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/50 text-red-200 text-xs flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <span className="break-words">{gamesErrorBanner}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGamesErrorBanner(null)}
                    className="text-red-300 hover:text-white shrink-0"
                    aria-label="Dismiss error"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {isOwner && (
                <div className="p-3.5 rounded-2xl bg-[#11151E] border border-amber-500/35 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                        <Database className="w-3.5 h-3.5" />
                        Restore FD53 Games &amp; Currency Config
                      </h3>
                      <p className="text-[10px] text-slate-400">
                        Sync Mega Jackpot (600K slots + ₦1B / ₦30M / Lexus 350), Standard NGN cards (₦1,000–₦100), &amp; multi-country FX rules without duplicating active rounds.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={restoringFd53}
                      onClick={() => void handleRestoreFd53Games()}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-[10px] font-bold flex items-center gap-1 shrink-0 disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${restoringFd53 ? 'animate-spin' : ''}`} />
                      {restoringFd53 ? 'Restoring...' : 'Sync FD53'}
                    </button>
                  </div>
                  {restoreSummary && (
                    <div className="p-2.5 rounded-xl bg-[#0D1017] border border-[#232A3B] text-[10px] space-y-1">
                      <p className="text-emerald-300 font-semibold">
                        Restored Cards ({restoreSummary.restoredCards.length}):{' '}
                        {restoreSummary.restoredCards.length > 0
                          ? restoreSummary.restoredCards
                              .map((c) => `${c.title} (${c.totalSlots.toLocaleString()} slots)`)
                              .join(', ')
                          : 'None needed'}
                      </p>
                      <p className="text-slate-300">
                        Already Present ({restoreSummary.skippedCards.length}):{' '}
                        {restoreSummary.skippedCards.length > 0
                          ? restoreSummary.skippedCards
                              .map((c) => `${c.title} (${c.reason})`)
                              .join(' · ')
                          : 'None'}
                      </p>
                      {restoreSummary.restoredGameTypes.length > 0 && (
                        <p className="text-sky-300">
                          Game Types Synced: {restoreSummary.restoredGameTypes.join(', ')}
                        </p>
                      )}
                      {restoreSummary.unrecoverableNotice && (
                        <p className="text-amber-300/90 leading-relaxed">
                          {restoreSummary.unrecoverableNotice}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Prize Library Management */}
              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                      <Gift className="w-3.5 h-3.5" />
                      Prize Library ({data?.prizes?.length || 0})
                    </h3>
                    <p className="text-[10px] text-slate-400">
                      Reusable cash, car, tech, property & custom prizes across game cards
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (showPrizeForm) {
                        setShowPrizeForm(false);
                        resetPrizeLibraryForm();
                      } else {
                        resetPrizeLibraryForm();
                        setShowPrizeForm(true);
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-[10px] font-bold flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3 h-3" />
                    {showPrizeForm ? 'Close' : 'New Prize'}
                  </button>
                </div>

                {showPrizeForm && (
                  <form
                    onSubmit={handleSaveLibraryPrize}
                    className="p-3 rounded-xl bg-[#0D1017] border border-amber-500/40 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-amber-300">
                        {editingPrizeItem ? `Edit Prize (${editingPrizeItem.prizeId})` : 'Create Library Prize'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowPrizeForm(false);
                          resetPrizeLibraryForm();
                        }}
                        className="text-[10px] text-slate-400"
                      >
                        Cancel
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        required
                        value={libPrizeName}
                        onChange={(e) => setLibPrizeName(e.target.value)}
                        placeholder="Prize Name (e.g. 2024 Lexus RX 350)"
                        className="col-span-2 min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                      />
                      <select
                        value={libPrizeType}
                        onChange={(e) => setLibPrizeType(e.target.value as PrizeType)}
                        className="min-h-[34px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                      >
                        <option value="cash">Cash</option>
                        <option value="car">Car</option>
                        <option value="phone">Phone</option>
                        <option value="laptop">Laptop</option>
                        <option value="gadget">Gadget</option>
                        <option value="house">House</option>
                        <option value="land">Land</option>
                        <option value="motorcycle">Motorcycle</option>
                        <option value="custom">Custom Prize</option>
                      </select>
                      <input
                        value={libPrizeCategory}
                        onChange={(e) => setLibPrizeCategory(e.target.value)}
                        placeholder="Category (e.g. Vehicles)"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                      />
                      <input
                        type="number"
                        min={0}
                        required
                        value={libPrizeValueNgn}
                        onChange={(e) => setLibPrizeValueNgn(e.target.value)}
                        placeholder="Estimated Value"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs tabular-nums"
                      />
                      <input
                        value={libPrizeCurrency}
                        onChange={(e) => setLibPrizeCurrency(e.target.value.toUpperCase())}
                        placeholder="Currency (NGN)"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs uppercase"
                      />
                    </div>

                    {libPrizeType === 'car' && (
                      <div className="p-2.5 rounded-lg bg-[#11151E] border border-[#232A3B] space-y-2">
                        <p className="text-[10px] font-bold text-amber-300 flex items-center gap-1">
                          <Car className="w-3 h-3" /> Car Specifications
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            value={libCarBrand}
                            onChange={(e) => setLibCarBrand(e.target.value)}
                            placeholder="Brand (Lexus)"
                            className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                          />
                          <input
                            value={libCarModel}
                            onChange={(e) => setLibCarModel(e.target.value)}
                            placeholder="Model (RX 350)"
                            className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                          />
                          <input
                            value={libCarYear}
                            onChange={(e) => setLibCarYear(e.target.value)}
                            placeholder="Year (2024)"
                            className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                          />
                          <input
                            value={libCarTrim}
                            onChange={(e) => setLibCarTrim(e.target.value)}
                            placeholder="Trim (F-Sport)"
                            className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                          />
                          <input
                            value={libCarCondition}
                            onChange={(e) => setLibCarCondition(e.target.value)}
                            placeholder="Condition"
                            className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                          />
                          <input
                            value={libCarMileage}
                            onChange={(e) => setLibCarMileage(e.target.value)}
                            placeholder="Mileage"
                            className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                          />
                          <input
                            value={libCarColor}
                            onChange={(e) => setLibCarColor(e.target.value)}
                            placeholder="Color (Obsidian)"
                            className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                          />
                          <input
                            value={libCarVin}
                            onChange={(e) => setLibCarVin(e.target.value)}
                            placeholder="VIN (optional)"
                            className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px] font-mono"
                          />
                        </div>
                      </div>
                    )}

                    <textarea
                      rows={2}
                      value={libPrizeDesc}
                      onChange={(e) => setLibPrizeDesc(e.target.value)}
                      placeholder="Prize description..."
                      className="w-full p-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />

                    {/* Prize Images Upload / URL / Server AI Generate (up to 16 photos) */}
                    <div className="p-2.5 rounded-lg bg-[#11151E] border border-[#232A3B] space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] font-bold text-slate-300 flex items-center gap-1">
                          <Image className="w-3 h-3 text-amber-400" /> Prize Photos ({libPrizeImages.length}/16)
                        </p>
                        <span className="text-[9px] text-slate-400">Upload 4+ photos & pick cover</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          value={libPrizeUrlInput}
                          onChange={(e) => setLibPrizeUrlInput(e.target.value)}
                          placeholder="Paste image URL (https://...)"
                          className="flex-1 min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const url = libPrizeUrlInput.trim();
                            if (!url || libPrizeImages.length >= 16) return;
                            syncPrimaryLibPhoto([
                              ...libPrizeImages,
                              { imageUrl: url, source: 'upload', isPrimary: libPrizeImages.length === 0 },
                            ]);
                            setLibPrizeUrlInput('');
                          }}
                          className="min-h-[32px] px-2.5 rounded bg-[#181D29] border border-[#232A3B] text-[10px] font-bold text-slate-200"
                        >
                          Add URL
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="flex-1 min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer">
                          <Upload className="w-3 h-3 text-sky-400" />
                          {libUploadingImage ? 'Uploading...' : 'Upload Photos (Multiple)'}
                          <input
                            type="file"
                            multiple
                            accept={CARD_MEDIA_ACCEPT}
                            className="hidden"
                            onChange={(e) => void handleUploadLibraryPrizeImage(e)}
                          />
                        </label>
                        <button
                          type="button"
                          disabled={libGeneratingImage}
                          onClick={() => void handleGenerateLibraryPrizeImage()}
                          className="flex-1 min-h-[32px] px-2 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-bold flex items-center justify-center gap-1"
                        >
                          <Sparkles className="w-3 h-3" />
                          {libGeneratingImage ? 'Generating...' : 'AI Generate'}
                        </button>
                      </div>
                      {libPrizeImages.length > 0 && (
                        <div className="grid grid-cols-4 gap-1.5 pt-1">
                          {libPrizeImages.map((img, idx) => (
                            <div
                              key={`${img.imageUrl}-${idx}`}
                              className={`relative h-16 rounded-lg overflow-hidden bg-[#181D29] border ${
                                img.isPrimary ? 'border-amber-400' : 'border-[#232A3B]'
                              }`}
                            >
                              {inferCardMediaType(img) === 'video' ? (
                                <video
                                  src={img.imageUrl}
                                  poster={img.posterUrl || undefined}
                                  muted
                                  playsInline
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <img
                                  src={img.imageUrl}
                                  alt={`Lib prize ${idx + 1}`}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              )}
                              <button
                                type="button"
                                title="Set Cover"
                                onClick={() =>
                                  syncPrimaryLibPhoto(
                                    libPrizeImages.map((item, i) => ({ ...item, isPrimary: i === idx }))
                                  )
                                }
                                className={`absolute bottom-0.5 left-0.5 px-1 py-0.5 rounded text-[8px] font-bold ${
                                  img.isPrimary ? 'bg-amber-500 text-slate-950' : 'bg-black/70 text-white'
                                }`}
                              >
                                {img.isPrimary ? 'Cover' : `#${idx + 1}`}
                              </button>
                              <button
                                type="button"
                                title="Remove"
                                onClick={() => {
                                  const next = libPrizeImages.filter((_, i) => i !== idx);
                                  if (next.length > 0 && !next.some((x) => x.isPrimary)) next[0].isPrimary = true;
                                  syncPrimaryLibPhoto(next);
                                }}
                                className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/75 text-white flex items-center justify-center"
                              >
                                <X className="w-2.5 h-2.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={savingAction || libUploadingImage || libGeneratingImage}
                      className="w-full min-h-[36px] rounded-lg bg-amber-500 text-slate-950 font-bold text-xs disabled:opacity-50"
                    >
                      {libUploadingImage
                        ? 'Uploading photo...'
                        : savingAction
                          ? 'Saving...'
                          : editingPrizeItem
                            ? 'Update Prize'
                            : 'Save Prize to Library'}
                    </button>
                  </form>
                )}

                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      value={prizeSearch}
                      onChange={(e) => setPrizeSearch(e.target.value)}
                      placeholder="Search prizes by name, category, or ID..."
                      className="w-full min-h-[34px] pl-8 pr-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                  </div>
                  <select
                    value={prizeStatusFilter}
                    onChange={(e) => setPrizeStatusFilter(e.target.value as 'active' | 'archived' | 'all')}
                    className="min-h-[34px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px]"
                  >
                    <option value="active">Active</option>
                    <option value="archived">Archived</option>
                    <option value="all">All</option>
                  </select>
                </div>

                <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
                  {(data?.prizes || [])
                    .filter((p) => {
                      if (prizeStatusFilter !== 'all' && p.status !== prizeStatusFilter) return false;
                      const q = prizeSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        p.prizeName.toLowerCase().includes(q) ||
                        p.prizeCategory.toLowerCase().includes(q) ||
                        p.prizeType.toLowerCase().includes(q) ||
                        p.prizeId.toLowerCase().includes(q) ||
                        p.id.toLowerCase().includes(q)
                      );
                    })
                    .map((p) => (
                      <div
                        key={p.id}
                        className="p-2.5 rounded-xl bg-[#181D29] border border-[#232A3B] flex items-center gap-2.5"
                      >
                        <div className="w-11 h-11 rounded-lg bg-[#11151E] border border-[#232A3B] overflow-hidden shrink-0 flex items-center justify-center text-slate-500">
                          {p.imageUrl ? (
                            <img
                              src={p.imageUrl}
                              alt={p.prizeName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : p.prizeType === 'car' ? (
                            <Car className="w-4 h-4 text-amber-400" />
                          ) : p.prizeType === 'phone' ? (
                            <Smartphone className="w-4 h-4 text-amber-400" />
                          ) : p.prizeType === 'laptop' ? (
                            <Laptop className="w-4 h-4 text-amber-400" />
                          ) : (
                            <Gift className="w-4 h-4 text-amber-400" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold truncate">
                            {p.prizeName}{' '}
                            <span className="text-[10px] font-mono text-slate-400">
                              [{p.prizeType}]
                            </span>
                          </p>
                          <p className="text-[10px] text-slate-400 truncate tabular-nums">
                            {p.prizeCategory} · {p.currency} {p.estimatedValueNgn.toLocaleString()} · {p.status}
                          </p>
                          <p className="text-[9px] font-mono text-slate-500 truncate">
                            ID: {p.prizeId}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleAttachLibraryPrizeToCard(p.id)}
                            title="Use in New Game Card"
                            className="px-2 py-1 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold"
                          >
                            Use
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditLibraryPrize(p)}
                            title="Edit Prize"
                            className="p-1.5 rounded bg-[#11151E] text-sky-300"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={savingAction}
                            onClick={() => void handleDuplicateLibraryPrize(p.id)}
                            title="Duplicate Prize"
                            className="p-1.5 rounded bg-[#11151E] text-slate-300"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={savingAction}
                            onClick={() => void handleArchiveLibraryPrize(p.id)}
                            title={p.status === 'archived' ? 'Restore Prize' : 'Archive Prize'}
                            className="p-1.5 rounded bg-[#11151E] text-amber-400"
                          >
                            <Archive className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  {(data?.prizes || []).length === 0 && (
                    <p className="text-[11px] text-slate-500 text-center py-3">
                      No prizes saved in the Prize Library yet. Create one above to reuse across future games.
                    </p>
                  )}
                </div>
              </div>

              {/* Create Game Card */}
              <form
                onSubmit={handleCreateCard}
                className="p-3.5 rounded-2xl bg-[#11151E] border border-amber-500/40 space-y-2.5"
              >
                <h3 className="text-xs font-bold text-amber-400">Create New Game Card</h3>

                {(data?.prizes || []).some((p) => p.status === 'active') && (
                  <div className="space-y-1">
                    <label className="text-[10px] font-semibold text-slate-400">
                      Reuse Prize from Library (Optional)
                    </label>
                    <select
                      value={selectedLibraryPrizeId}
                      onChange={(e) => handleAttachLibraryPrizeToCard(e.target.value)}
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-amber-500/35 text-xs"
                    >
                      <option value="">-- Configure prize manually --</option>
                      {(data?.prizes || [])
                        .filter((p) => p.status === 'active')
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            [{p.prizeType.toUpperCase()}] {p.prizeName} ({p.currency} {p.estimatedValueNgn.toLocaleString()})
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                <div className="flex flex-wrap gap-1">
                  {[
                    { key: 'lexus_mega', label: '🏆 Lexus Showcase' },
                    { key: 'land_cruiser', label: '🚙 SUV Showcase' },
                    { key: 'iphone_16', label: '📱 iPhone 16' },
                    { key: 'macbook', label: '💻 MacBook' },
                    { key: 'cash_pool', label: '👑 Cash Pool' },
                  ].map((preset) => (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => applyGamePreset(preset.key)}
                      className="px-2 py-1 rounded bg-[#181D29] border border-[#232A3B] hover:border-amber-500/50 text-[10px] font-semibold text-slate-300"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newCardGameType}
                    onChange={(e) => {
                      const gt = e.target.value;
                      setNewCardGameType(gt);
                      if (gt === 'car_prize_raffle') {
                        setNewCardPrizeType('car');
                      } else if (gt === 'gadget_drop') {
                        setNewCardPrizeType((prev) => (prev === 'cash' || prev === 'car' ? 'phone' : prev));
                      } else if (gt === 'mega_jackpot_600k') {
                        setNewCardShowcaseStyle('mega_showcase');
                      }
                    }}
                    className="col-span-2 min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  >
                    {(data?.gameTypes?.length ? data.gameTypes : DEFAULT_GAME_TYPES).map((gt) => (
                      <option key={gt.typeKey} value={gt.typeKey}>
                        {gt.name} ({gt.typeKey})
                      </option>
                    ))}
                  </select>
                  <select
                    value={newCardShowcaseStyle}
                    onChange={(e) => setNewCardShowcaseStyle(e.target.value as CardShowcaseStyle)}
                    className="col-span-2 min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-amber-500/35 text-xs font-semibold text-amber-200"
                  >
                    <option value="standard">Display Style: Standard Card</option>
                    <option value="mega_showcase">Display Style: Mega / Billion / Luxury Showcase</option>
                  </select>
                  <select
                    value={newCardPrizeType}
                    onChange={(e) => setNewCardPrizeType(e.target.value as PrizeType)}
                    className="col-span-2 min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  >
                    <option value="cash">Prize Type: Cash</option>
                    <option value="car">Prize Type: Car / Vehicle</option>
                    <option value="phone">Prize Type: Phone</option>
                    <option value="laptop">Prize Type: Laptop</option>
                    <option value="gadget">Prize Type: Gadget</option>
                    <option value="house">Prize Type: House / Property</option>
                    <option value="land">Prize Type: Land</option>
                    <option value="motorcycle">Prize Type: Motorcycle</option>
                    <option value="custom">Prize Type: Custom Prize</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={newCardNumber}
                    onChange={(e) => {
                      setNewCardNumber(e.target.value);
                      const n = Number(e.target.value);
                      if (n >= 1 && n <= 100) setNewCardEmoji(getSymbolForNumber(n));
                    }}
                    placeholder="Card #"
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                  <input
                    value={newCardEmoji}
                    onChange={(e) => setNewCardEmoji(e.target.value)}
                    placeholder="Symbol"
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                  <input
                    required
                    value={newCardTitle}
                    onChange={(e) => setNewCardTitle(e.target.value)}
                    placeholder="Game title"
                    className="col-span-2 min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                  <input
                    type="number"
                    min={50}
                    required
                    value={newCardPrice}
                    onChange={(e) => setNewCardPrice(e.target.value)}
                    placeholder="Entry NGN"
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                  <input
                    type="number"
                    min={10}
                    max={600000}
                    required
                    value={newCardSlots}
                    onChange={(e) => setNewCardSlots(e.target.value)}
                    placeholder="Slots"
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    max={10}
                    required
                    value={newCardWinnersCount}
                    onChange={(e) => setNewCardWinnersCount(e.target.value)}
                    placeholder="Winners"
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                  <input
                    value={newCardPrizeTiers}
                    onChange={(e) => setNewCardPrizeTiers(e.target.value)}
                    placeholder="Prize tiers (50000,25000)"
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                </div>

                {/* Configurable Prize Rule & Live Collection/Platform/Owner Share Preview */}
                {(() => {
                  const preview = computeLiveCardBreakdown({
                    totalSlots: Number(newCardSlots) || 100,
                    priceNgn: Number(newCardPrice) || 0,
                    payoutMode: newCardPayoutMode,
                    commissionPct: Number(newCardCommissionPct) || 10,
                    ownerPct: Number(newCardOwnerPct) || 0,
                    fixedWinnerPayoutNgn: Number(newCardWinnerPayoutNgn) || 0,
                  });
                  return (
                    <div className="p-2.5 rounded-xl bg-[#0D1017] border border-amber-500/30 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold text-amber-300">
                          Card Prize, Platform &amp; Owner Revenue Split
                        </span>
                        <span className="text-[10px] text-slate-400 tabular-nums">
                          {preview.numberCount.toLocaleString()} × ₦{preview.pricePerNumberNgn.toLocaleString()}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        <select
                          value={newCardPayoutMode}
                          onChange={(e) => setNewCardPayoutMode(e.target.value as PayoutMode)}
                          className="min-h-[34px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px] font-semibold"
                        >
                          <option value="commission_percent">Commission % Rule</option>
                          <option value="fixed_payout">Fixed Winner Payout (₦)</option>
                        </select>
                        {newCardPayoutMode === 'fixed_payout' ? (
                          <input
                            type="number"
                            min={0}
                            value={newCardWinnerPayoutNgn}
                            onChange={(e) => setNewCardWinnerPayoutNgn(e.target.value)}
                            placeholder="Winner Payout (₦)"
                            className="min-h-[34px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px] tabular-nums"
                          />
                        ) : (
                          <input
                            type="number"
                            min={0}
                            max={95}
                            step="0.5"
                            value={newCardCommissionPct}
                            onChange={(e) => setNewCardCommissionPct(e.target.value)}
                            placeholder="Platform Share %"
                            className="min-h-[34px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px] tabular-nums"
                          />
                        )}
                        <input
                          type="number"
                          min={0}
                          max={95}
                          step="0.5"
                          value={newCardOwnerPct}
                          onChange={(e) => setNewCardOwnerPct(e.target.value)}
                          placeholder="Owner Share %"
                          className="min-h-[34px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px] tabular-nums"
                        />
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 text-[10px]">
                        <div className="p-2 rounded-lg bg-[#11151E] border border-[#232A3B]">
                          <span className="text-slate-400 block">Total</span>
                          <span className="font-bold text-white tabular-nums">
                            ₦{preview.totalCollectedNgn.toLocaleString()}
                          </span>
                        </div>
                        <div className="p-2 rounded-lg bg-[#11151E] border border-emerald-500/30">
                          <span className="text-slate-400 block">Winner</span>
                          <span className="font-bold text-emerald-400 tabular-nums">
                            ₦{preview.winnerPayoutNgn.toLocaleString()}
                          </span>
                        </div>
                        <div className="p-2 rounded-lg bg-[#11151E] border border-amber-500/30">
                          <span className="text-slate-400 block">Platform ({preview.effectiveCommissionPct}%)</span>
                          <span className="font-bold text-amber-400 tabular-nums">
                            ₦{preview.platformShareNgn.toLocaleString()}
                          </span>
                        </div>
                        <div className="p-2 rounded-lg bg-[#11151E] border border-sky-500/30">
                          <span className="text-slate-400 block">Owner ({preview.effectiveOwnerPct}%)</span>
                          <span className="font-bold text-sky-400 tabular-nums">
                            ₦{preview.ownerShareNgn.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {newCardPrizeType === 'car' && (
                  <div className="p-2.5 rounded-xl bg-[#0D1017] border border-[#232A3B] space-y-1.5">
                    <p className="text-[10px] font-bold text-amber-300">Car Prize Details</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        value={carBrand}
                        onChange={(e) => setCarBrand(e.target.value)}
                        placeholder="Brand"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={carModel}
                        onChange={(e) => setCarModel(e.target.value)}
                        placeholder="Model"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={carYear}
                        onChange={(e) => setCarYear(e.target.value)}
                        placeholder="Year"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={carTrim}
                        onChange={(e) => setCarTrim(e.target.value)}
                        placeholder="Trim"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={carColor}
                        onChange={(e) => setCarColor(e.target.value)}
                        placeholder="Exterior Color"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={carMileage}
                        onChange={(e) => setCarMileage(e.target.value)}
                        placeholder="Mileage"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={carEstimatedValueNgn}
                        onChange={(e) => setCarEstimatedValueNgn(e.target.value)}
                        placeholder="Est. Value NGN"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={carVin}
                        onChange={(e) => setCarVin(e.target.value)}
                        placeholder="VIN / Chassis (optional)"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={carCondition}
                        onChange={(e) => setCarCondition(e.target.value)}
                        placeholder="Condition"
                        className="col-span-2 min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={carDescription}
                        onChange={(e) => setCarDescription(e.target.value)}
                        placeholder="Car description & delivery notes"
                        className="col-span-2 min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                    </div>
                  </div>
                )}

                {newCardPrizeType !== 'cash' && newCardPrizeType !== 'car' && (
                  <div className="p-2.5 rounded-xl bg-[#0D1017] border border-[#232A3B] grid grid-cols-2 gap-1.5">
                    <input
                      value={prizeTitle}
                      onChange={(e) => setPrizeTitle(e.target.value)}
                      placeholder="Prize Item Name"
                      className="col-span-2 min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                    />
                    <input
                      value={prizeBrand}
                      onChange={(e) => setPrizeBrand(e.target.value)}
                      placeholder="Brand / Category"
                      className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                    />
                    <input
                      value={prizeColor}
                      onChange={(e) => setPrizeColor(e.target.value)}
                      placeholder="Color / Edition"
                      className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                    />
                    <input
                      value={prizeEstimatedValueNgn}
                      onChange={(e) => setPrizeEstimatedValueNgn(e.target.value)}
                      placeholder="Est. Value NGN"
                      className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                    />
                    <input
                      value={prizeCondition}
                      onChange={(e) => setPrizeCondition(e.target.value)}
                      placeholder="Condition (Brand New, Sealed...)"
                      className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                    />
                    <input
                      value={prizeSpecs}
                      onChange={(e) => setPrizeSpecs(e.target.value)}
                      placeholder="Specs (e.g. 1TB, Titanium, Warranty)"
                      className="col-span-2 min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                    />
                    <input
                      value={prizeDescription}
                      onChange={(e) => setPrizeDescription(e.target.value)}
                      placeholder="Prize description"
                      className="col-span-2 min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                    />
                  </div>
                )}

                {/* Card & Prize Multi-Photo Uploader (>3 photos, up to 16) */}
                <div className="p-2.5 rounded-xl bg-[#0D1017] border border-[#232A3B] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-300 flex items-center gap-1">
                      <Image className="w-3 h-3 text-amber-400" />
                      Card & Prize Photos ({prizeImages.length}/16)
                    </span>
                    <span className="text-[9px] text-slate-400">Cover = Main Card Image</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      value={prizePhotoUrlInput}
                      onChange={(e) => setPrizePhotoUrlInput(e.target.value)}
                      placeholder="Paste photo URL (https://...)"
                      className="flex-1 min-h-[32px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddPrizePhotoUrl(false)}
                      className="min-h-[32px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-[10px] font-bold text-slate-200"
                    >
                      Add URL
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label className="flex-1 min-h-[32px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer">
                      <Upload className="w-3 h-3 text-sky-400" />
                      {uploadingPrizeImage ? 'Uploading...' : 'Upload Photos (Multiple)'}
                      <input
                        type="file"
                        multiple
                        accept={CARD_MEDIA_ACCEPT}
                        className="hidden"
                        onChange={(e) => {
                          void handleUploadMultiplePrizeImages(e.target.files, false);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={generatingPrizeImage}
                      onClick={() => void handleGeneratePrizeImage(false)}
                      className="flex-1 min-h-[32px] px-2 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-bold flex items-center justify-center gap-1"
                    >
                      <Sparkles className="w-3 h-3" />
                      {generatingPrizeImage ? 'Generating...' : 'AI Generate'}
                    </button>
                  </div>
                  {prizeImages.length > 0 && (
                    <div className="grid grid-cols-4 gap-1.5 pt-1">
                      {prizeImages.map((img, idx) => (
                        <div
                          key={`${img.imageUrl}-${idx}`}
                          className={`relative h-16 rounded-lg overflow-hidden bg-[#181D29] border ${
                            img.isPrimary ? 'border-amber-400' : 'border-[#232A3B]'
                          }`}
                        >
                          {inferCardMediaType(img) === 'video' ? (
                            <video
                              src={img.imageUrl}
                              poster={img.posterUrl || undefined}
                              muted
                              playsInline
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <img
                              src={img.imageUrl}
                              alt={`Card prize ${idx + 1}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => handleSetPrimaryCardPhoto(idx, false)}
                            title="Set as Main Card Image"
                            className={`absolute bottom-0.5 left-0.5 px-1 py-0.5 rounded text-[8px] font-bold flex items-center gap-0.5 ${
                              img.isPrimary ? 'bg-amber-500 text-slate-950' : 'bg-black/75 text-white'
                            }`}
                          >
                            {img.isPrimary && <Star className="w-2.5 h-2.5 fill-current" />}
                            {img.isPrimary ? 'Cover' : `#${idx + 1}`}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveCardPhoto(idx, false)}
                            title="Remove photo"
                            className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/75 text-white flex items-center justify-center"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <label className="flex items-center justify-between p-2.5 rounded-xl bg-[#0D1017] border border-[#232A3B] text-[11px] text-slate-200 cursor-pointer">
                  <span>Auto-Renew Round &amp; Fresh Chatroom When Full</span>
                  <input
                    type="checkbox"
                    checked={autoRenew}
                    onChange={(e) => setAutoRenew(e.target.checked)}
                    className="accent-amber-500 w-4 h-4"
                  />
                </label>

                <button
                  type="submit"
                  disabled={savingAction || uploadingPrizeImage || generatingPrizeImage}
                  className="w-full min-h-[38px] rounded-xl bg-amber-500 text-slate-950 font-bold text-xs disabled:opacity-50"
                >
                  {uploadingPrizeImage ? 'Uploading photos...' : savingAction ? 'Launching...' : 'Launch Game Card'}
                </button>
              </form>

              {/* Edit Card Modal Inline */}
              {editingCard && (
                <form
                  onSubmit={handleSaveCardEdit}
                  className="p-3.5 rounded-2xl bg-[#11151E] border border-sky-500/50 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-sky-300">
                      Edit Game Card · Round #{editingCard.roundNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingCard(null)}
                      className="text-[11px] text-slate-400"
                    >
                      Cancel
                    </button>
                  </div>
                  <input
                    value={editCardTitle}
                    onChange={(e) => setEditCardTitle(e.target.value)}
                    placeholder="Card title"
                    className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={50}
                      value={editCardPrice}
                      onChange={(e) => setEditCardPrice(e.target.value)}
                      placeholder="Entry NGN"
                      className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                    <input
                      type="number"
                      min={10}
                      max={600000}
                      value={editCardSlots}
                      onChange={(e) => setEditCardSlots(e.target.value)}
                      placeholder="Total Slots"
                      className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={editCardWinnersCount}
                      onChange={(e) => setEditCardWinnersCount(e.target.value)}
                      placeholder="Winners Count"
                      className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                    <select
                      value={editCardGameType}
                      onChange={(e) => setEditCardGameType(e.target.value)}
                      className="min-h-[36px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    >
                      {(data?.gameTypes?.length ? data.gameTypes : DEFAULT_GAME_TYPES).map((gt) => (
                        <option key={gt.typeKey} value={gt.typeKey}>
                          {gt.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={editCardShowcaseStyle}
                      onChange={(e) => setEditCardShowcaseStyle(e.target.value as CardShowcaseStyle)}
                      className="col-span-2 min-h-[36px] px-2 rounded-lg bg-[#181D29] border border-amber-500/35 text-xs text-amber-200"
                    >
                      <option value="standard">Display Style: Standard Card</option>
                      <option value="mega_showcase">Display Style: Mega / Billion / Luxury Showcase</option>
                    </select>
                    <select
                      value={editCardPrizeType}
                      onChange={(e) => setEditCardPrizeType(e.target.value as PrizeType)}
                      className="col-span-2 min-h-[36px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    >
                      <option value="cash">Prize Type: Cash</option>
                      <option value="car">Prize Type: Car / Vehicle</option>
                      <option value="phone">Prize Type: Phone</option>
                      <option value="laptop">Prize Type: Laptop</option>
                      <option value="gadget">Prize Type: Gadget</option>
                      <option value="house">Prize Type: House / Property</option>
                      <option value="land">Prize Type: Land</option>
                      <option value="motorcycle">Prize Type: Motorcycle</option>
                      <option value="custom">Prize Type: Custom Prize</option>
                    </select>
                  </div>

                  {/* Edit Prize Rule & Live Breakdown */}
                  {(() => {
                    const editPreview = computeLiveCardBreakdown({
                      totalSlots: Number(editCardSlots) || 100,
                      priceNgn: Number(editCardPrice) || 0,
                      payoutMode: editCardPayoutMode,
                      commissionPct: Number(editCardCommissionPct) || 10,
                      ownerPct: Number(editCardOwnerPct) || 0,
                      fixedWinnerPayoutNgn: Number(editCardWinnerPayoutNgn) || 0,
                    });
                    return (
                      <div className="p-2.5 rounded-xl bg-[#0D1017] border border-sky-500/30 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-sky-300">
                            Prize, Platform &amp; Owner Revenue Split
                          </span>
                          <span className="text-[10px] text-slate-400 tabular-nums">
                            {editPreview.numberCount.toLocaleString()} × ₦{editPreview.pricePerNumberNgn.toLocaleString()}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          <select
                            value={editCardPayoutMode}
                            onChange={(e) => setEditCardPayoutMode(e.target.value as PayoutMode)}
                            className="min-h-[34px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px] font-semibold"
                          >
                            <option value="commission_percent">Commission % Rule</option>
                            <option value="fixed_payout">Fixed Winner Payout (₦)</option>
                          </select>
                          {editCardPayoutMode === 'fixed_payout' ? (
                            <input
                              type="number"
                              min={0}
                              value={editCardWinnerPayoutNgn}
                              onChange={(e) => setEditCardWinnerPayoutNgn(e.target.value)}
                              placeholder="Winner Payout (₦)"
                              className="min-h-[34px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px] tabular-nums"
                            />
                          ) : (
                            <input
                              type="number"
                              min={0}
                              max={95}
                              step="0.5"
                              value={editCardCommissionPct}
                              onChange={(e) => setEditCardCommissionPct(e.target.value)}
                              placeholder="Platform Share %"
                              className="min-h-[34px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px] tabular-nums"
                            />
                          )}
                          <input
                            type="number"
                            min={0}
                            max={95}
                            step="0.5"
                            value={editCardOwnerPct}
                            onChange={(e) => setEditCardOwnerPct(e.target.value)}
                            placeholder="Owner Share %"
                            className="min-h-[34px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px] tabular-nums"
                          />
                        </div>
                        <div className="grid grid-cols-4 gap-1.5 text-[10px]">
                          <div className="p-2 rounded-lg bg-[#11151E] border border-[#232A3B]">
                            <span className="text-slate-400 block">Total</span>
                            <span className="font-bold text-white tabular-nums">
                              ₦{editPreview.totalCollectedNgn.toLocaleString()}
                            </span>
                          </div>
                          <div className="p-2 rounded-lg bg-[#11151E] border border-emerald-500/30">
                            <span className="text-slate-400 block">Winner</span>
                            <span className="font-bold text-emerald-400 tabular-nums">
                              ₦{editPreview.winnerPayoutNgn.toLocaleString()}
                            </span>
                          </div>
                          <div className="p-2 rounded-lg bg-[#11151E] border border-amber-500/30">
                            <span className="text-slate-400 block">Platform</span>
                            <span className="font-bold text-amber-400 tabular-nums">
                              ₦{editPreview.platformShareNgn.toLocaleString()}
                            </span>
                          </div>
                          <div className="p-2 rounded-lg bg-[#11151E] border border-sky-500/30">
                            <span className="text-slate-400 block">Owner</span>
                            <span className="font-bold text-sky-400 tabular-nums">
                              ₦{editPreview.ownerShareNgn.toLocaleString()}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {(data?.prizes || []).some((p) => p.status === 'active') && (
                    <div className="space-y-1">
                      <label className="text-[10px] font-semibold text-slate-400">
                        Apply Prize &amp; Photos from Library
                      </label>
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) handleAttachLibraryPrizeToCard(e.target.value, true);
                        }}
                        className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-sky-500/35 text-xs"
                      >
                        <option value="">-- Keep current prize or pick from Library --</option>
                        {(data?.prizes || [])
                          .filter((p) => p.status === 'active')
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              [{p.prizeType.toUpperCase()}] {p.prizeName} ({p.images?.length || (p.imageUrl ? 1 : 0)} photos)
                            </option>
                          ))}
                      </select>
                    </div>
                  )}

                  {editCardPrizeType === 'car' && (
                    <div className="p-2.5 rounded-xl bg-[#0D1017] border border-[#232A3B] grid grid-cols-2 gap-1.5">
                      <input
                        value={editCarBrand}
                        onChange={(e) => setEditCarBrand(e.target.value)}
                        placeholder="Brand"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={editCarModel}
                        onChange={(e) => setEditCarModel(e.target.value)}
                        placeholder="Model"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={editCarYear}
                        onChange={(e) => setEditCarYear(e.target.value)}
                        placeholder="Year"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={editCarTrim}
                        onChange={(e) => setEditCarTrim(e.target.value)}
                        placeholder="Trim"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={editCarColor}
                        onChange={(e) => setEditCarColor(e.target.value)}
                        placeholder="Color"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={editCarMileage}
                        onChange={(e) => setEditCarMileage(e.target.value)}
                        placeholder="Mileage"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={editCarEstimatedValueNgn}
                        onChange={(e) => setEditCarEstimatedValueNgn(e.target.value)}
                        placeholder="Est. Value NGN"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={editCarCondition}
                        onChange={(e) => setEditCarCondition(e.target.value)}
                        placeholder="Condition"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={editCarDescription}
                        onChange={(e) => setEditCarDescription(e.target.value)}
                        placeholder="Car description"
                        className="col-span-2 min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                    </div>
                  )}

                  {editCardPrizeType !== 'cash' && editCardPrizeType !== 'car' && (
                    <div className="p-2.5 rounded-xl bg-[#0D1017] border border-[#232A3B] grid grid-cols-2 gap-1.5">
                      <input
                        value={editPrizeTitle}
                        onChange={(e) => setEditPrizeTitle(e.target.value)}
                        placeholder="Prize Item Name"
                        className="col-span-2 min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={editPrizeBrand}
                        onChange={(e) => setEditPrizeBrand(e.target.value)}
                        placeholder="Brand"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={editPrizeColor}
                        onChange={(e) => setEditPrizeColor(e.target.value)}
                        placeholder="Color / Edition"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={editPrizeCondition}
                        onChange={(e) => setEditPrizeCondition(e.target.value)}
                        placeholder="Condition"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={editPrizeEstimatedValueNgn}
                        onChange={(e) => setEditPrizeEstimatedValueNgn(e.target.value)}
                        placeholder="Est. Value NGN"
                        className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={editPrizeSpecs}
                        onChange={(e) => setEditPrizeSpecs(e.target.value)}
                        placeholder="Specs"
                        className="col-span-2 min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <input
                        value={editPrizeDescription}
                        onChange={(e) => setEditPrizeDescription(e.target.value)}
                        placeholder="Description"
                        className="col-span-2 min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                    </div>
                  )}

                  {/* Multi-Photo Gallery Editor (>3 photos) */}
                  <div className="p-2.5 rounded-xl bg-[#0D1017] border border-[#232A3B] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-slate-300 flex items-center gap-1">
                        <Image className="w-3 h-3 text-sky-400" />
                        Card Photos ({editPrizeImages.length}/16)
                      </span>
                      <span className="text-[9px] text-slate-400">Main Cover = #1 Photo</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        value={editPrizePhotoUrlInput}
                        onChange={(e) => setEditPrizePhotoUrlInput(e.target.value)}
                        placeholder="Paste photo URL (https://...)"
                        className="flex-1 min-h-[32px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddPrizePhotoUrl(true)}
                        className="min-h-[32px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-[10px] font-bold text-slate-200"
                      >
                        Add URL
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <label className="flex-1 min-h-[32px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer">
                        <Upload className="w-3 h-3 text-sky-400" />
                        {uploadingPrizeImage ? 'Uploading...' : 'Upload Photos'}
                        <input
                          type="file"
                          multiple
                          accept={CARD_MEDIA_ACCEPT}
                          className="hidden"
                          onChange={(e) => {
                            void handleUploadMultiplePrizeImages(e.target.files, true);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={generatingPrizeImage}
                        onClick={() => void handleGeneratePrizeImage(true)}
                        className="flex-1 min-h-[32px] px-2 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-bold flex items-center justify-center gap-1"
                      >
                        <Sparkles className="w-3 h-3" />
                        {generatingPrizeImage ? 'Generating...' : 'AI Generate'}
                      </button>
                    </div>
                    {editPrizeImages.length > 0 && (
                      <div className="grid grid-cols-4 gap-1.5 pt-1">
                        {editPrizeImages.map((img, idx) => (
                          <div
                            key={`${img.imageUrl}-${idx}`}
                            className={`relative h-16 rounded-lg overflow-hidden bg-[#181D29] border ${
                              img.isPrimary ? 'border-amber-400' : 'border-[#232A3B]'
                            }`}
                          >
                            {inferCardMediaType(img) === 'video' ? (
                              <video
                                src={img.imageUrl}
                                poster={img.posterUrl || undefined}
                                muted
                                playsInline
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <img
                                src={img.imageUrl}
                                alt={`Edit card ${idx + 1}`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            )}
                            <button
                              type="button"
                              onClick={() => handleSetPrimaryCardPhoto(idx, true)}
                              className={`absolute bottom-0.5 left-0.5 px-1 py-0.5 rounded text-[8px] font-bold ${
                                img.isPrimary ? 'bg-amber-500 text-slate-950' : 'bg-black/75 text-white'
                              }`}
                            >
                              {img.isPrimary ? 'Cover' : `#${idx + 1}`}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveCardPhoto(idx, true)}
                              className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/75 text-white flex items-center justify-center"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={editVisibility}
                      onChange={(e) => setEditVisibility(e.target.value as CardVisibility)}
                      className="min-h-[34px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px]"
                    >
                      <option value="public">Visibility: Public Lobby</option>
                      <option value="private">Visibility: Hidden (Private)</option>
                      <option value="compliance_limited">Visibility: Compliance Limited</option>
                    </select>
                    <input
                      value={editInviteCode}
                      onChange={(e) => setEditInviteCode(e.target.value)}
                      placeholder="Invite code (optional)"
                      className="min-h-[34px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px]"
                    />
                    <input
                      value={editDrawRulesText}
                      onChange={(e) => setEditDrawRulesText(e.target.value)}
                      placeholder="Rules & draw details shown to players"
                      className="col-span-2 min-h-[34px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px]"
                    />
                  </div>

                  <label className="flex items-center justify-between p-2 rounded-lg bg-[#0D1017] border border-[#232A3B] text-[11px] text-slate-200 cursor-pointer">
                    <span>Auto-Renew Round Automatically</span>
                    <input
                      type="checkbox"
                      checked={editAutoRenew}
                      onChange={(e) => setEditAutoRenew(e.target.checked)}
                      className="accent-sky-400 w-4 h-4"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={savingAction || uploadingPrizeImage || generatingPrizeImage}
                    className="w-full min-h-[36px] rounded-xl bg-sky-500 text-slate-950 font-bold text-xs disabled:opacity-50"
                  >
                    {uploadingPrizeImage ? 'Uploading photos...' : savingAction ? 'Saving...' : 'Save Card Changes'}
                  </button>
                </form>
              )}

              {/* Active Cards */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-400">Active Games ({cards.length})</h3>
                {cards.map((c) => {
                  const thumb = c.prizeSpec?.imageUrl || c.prizeSpec?.images?.[0]?.imageUrl || null;
                  const photoCount = c.prizeSpec?.images?.length || (thumb ? 1 : 0);
                  const isAutoRenew = c.autoRenew ?? true;
                  return (
                    <div
                      key={c.id}
                      className="p-3 rounded-xl bg-[#11151E] border border-[#232A3B] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        <button
                          type="button"
                          onClick={() => onOpenCardDetail(c.id)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                        >
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={c.title}
                              referrerPolicy="no-referrer"
                              className="w-11 h-11 rounded-lg object-cover border border-[#232A3B] shrink-0"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-lg bg-[#181D29] border border-[#232A3B] flex items-center justify-center text-lg shrink-0">
                              {c.emoji}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate">
                              {c.cardType === 'mega_jackpot'
                                ? c.emoji
                                : `${c.cardNumber} ${c.emoji}`}{' '}
                              · {c.title}
                            </p>
                            <p className="text-[10px] text-slate-400 tabular-nums truncate">
                              {c.filledSlots.toLocaleString()}/{c.totalSlots.toLocaleString()} ·{' '}
                              ₦{c.entryPriceNgn.toLocaleString()} · R#{c.roundNumber} · {c.status}
                              {c.showcaseStyle === 'mega_showcase' ? ' · Showcase' : ''}
                              {photoCount > 1 ? ` · ${photoCount} photos` : ''}
                            </p>
                            {(() => {
                              const fb = c.financialBreakdown;
                              const collected = fb?.totalCollectedNgn ?? c.totalSlots * c.entryPriceNgn;
                              const payout = fb?.winnerPayoutNgn ?? c.prizePoolNgn;
                              const share = fb?.platformShareNgn ?? Math.max(0, collected - payout);
                              return (
                                <p className="text-[10px] text-slate-300 tabular-nums truncate mt-0.5">
                                  Collected ₦{collected.toLocaleString()} · Winner{' '}
                                  <span className="text-emerald-400 font-semibold">
                                    ₦{payout.toLocaleString()}
                                  </span>{' '}
                                  · Platform{' '}
                                  <span className="text-amber-400 font-semibold">
                                    ₦{share.toLocaleString()}
                                  </span>
                                </p>
                              );
                            })()}
                          </div>
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#232A3B]/60">
                        <button
                          type="button"
                          onClick={() => startEditCard(c)}
                          className="min-h-[28px] px-2 rounded-lg bg-[#181D29] text-sky-300 text-[10px] font-bold flex items-center gap-1"
                        >
                          <Edit3 className="w-3 h-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={savingAction}
                          onClick={() => void handleToggleAutoRenew(c.id, c.autoRenew)}
                          className={`min-h-[28px] px-2 rounded-lg text-[10px] font-bold flex items-center gap-1 border ${
                            isAutoRenew
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                              : 'bg-red-500/10 border-red-500/35 text-red-300'
                          }`}
                        >
                          <RefreshCw className="w-3 h-3" />
                          Auto-Renew: {isAutoRenew ? 'ON' : 'OFF'}
                        </button>
                        <button
                          type="button"
                          disabled={savingAction}
                          onClick={() => void handleToggleCardStatus(c.id, c.status)}
                          className="min-h-[28px] px-2 rounded-lg bg-[#181D29] text-slate-300 text-[10px] font-bold"
                        >
                          {c.status === 'paused' ? 'Open' : 'Pause'}
                        </button>
                        <button
                          type="button"
                          disabled={savingAction}
                          onClick={() => void handleToggleCardVisibility(c.id, c.visibility)}
                          className={`min-h-[28px] px-2 rounded-lg text-[10px] font-bold border ${
                            c.visibility === 'private'
                              ? 'bg-slate-800 border-slate-600 text-slate-300'
                              : 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                          }`}
                        >
                          {c.visibility === 'private' ? 'Publish' : 'Unpublish'}
                        </button>
                        <button
                          type="button"
                          disabled={savingAction}
                          onClick={() => void handleManualDraw(c.id)}
                          className="min-h-[28px] px-2 rounded-lg bg-[#181D29] text-amber-400 text-[10px] font-bold"
                        >
                          Draw
                        </button>
                        <button
                          type="button"
                          disabled={savingAction}
                          onClick={() => void handleDuplicateCard(c.id)}
                          className="min-h-[28px] px-2 rounded-lg bg-[#181D29] text-slate-300 text-[10px] font-bold"
                        >
                          Duplicate
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Future Game Types Registry */}
              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2.5">
                <h3 className="text-xs font-bold text-amber-400">
                  Future Game Types ({(data?.gameTypes?.length ? data.gameTypes : DEFAULT_GAME_TYPES).length})
                </h3>
                <div className="space-y-1.5">
                  {(data?.gameTypes?.length ? data.gameTypes : DEFAULT_GAME_TYPES).map((gt) => (
                    <div
                      key={gt.typeKey}
                      className="p-2 rounded-xl bg-[#181D29] text-[11px] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-bold truncate">
                          {gt.name} <span className="text-slate-400 font-mono">({gt.typeKey})</span>
                        </p>
                        <p className="text-[10px] text-slate-400 truncate">
                          {gt.minSlots}–{gt.maxSlots.toLocaleString()} slots ·{' '}
                          {gt.supportsMultiWinner ? 'Multi-winner' : 'Single winner'}
                          {gt.supportsVehiclePrize ? ' · Vehicle prize' : ''}
                        </p>
                      </div>
                      <span className="text-[10px] font-bold text-emerald-400 shrink-0">
                        {gt.enabled ? 'Active' : 'Disabled'}
                      </span>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleAddGameType} className="pt-2 border-t border-[#232A3B] space-y-2">
                  <p className="text-[11px] font-bold text-slate-300">Add New Game Type</p>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={newGameTypeKey}
                      onChange={(e) => setNewGameTypeKey(e.target.value)}
                      placeholder="Key (e.g. flash_50)"
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                    <input
                      required
                      value={newGameTypeName}
                      onChange={(e) => setNewGameTypeName(e.target.value)}
                      placeholder="Display name"
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                    <input
                      type="number"
                      min={2}
                      value={newGameTypeMinSlots}
                      onChange={(e) => setNewGameTypeMinSlots(e.target.value)}
                      placeholder="Min slots"
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                    <input
                      type="number"
                      min={2}
                      value={newGameTypeMaxSlots}
                      onChange={(e) => setNewGameTypeMaxSlots(e.target.value)}
                      placeholder="Max slots"
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                  </div>
                  <input
                    value={newGameTypeDesc}
                    onChange={(e) => setNewGameTypeDesc(e.target.value)}
                    placeholder="Rules description"
                    className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                  <div className="flex items-center gap-4 text-[11px] text-slate-300">
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={newGameTypeMultiWinner}
                        onChange={(e) => setNewGameTypeMultiWinner(e.target.checked)}
                      />
                      Multi-Winner
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={newGameTypeVehicle}
                        onChange={(e) => setNewGameTypeVehicle(e.target.checked)}
                      />
                      Vehicle Prize
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={savingAction}
                    className="w-full min-h-[36px] rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
                  >
                    Register Game Type
                  </button>
                </form>
              </div>

              {/* Winner Payouts & Physical Item Fulfillment Appointments */}
              {hasPerm('manage_draws') && (
                <div className="p-3.5 rounded-2xl bg-[#11151E] border border-amber-500/40 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                      <Gift className="w-3.5 h-3.5" />
                      Winner Payouts & Item Appointments ({(data?.winnerPayoutChoices || []).length})
                    </h3>
                    <span className="text-[10px] text-slate-400">Nyvora AI Fulfillment</span>
                  </div>
                  <p className="text-[10px] text-slate-400 leading-snug">
                    Manage winner choices (Money vs Physical Item), schedule handover appointments, and send live updates to the winner. Cash wallet credits require trusted server-side Cloud Functions.
                  </p>
                  {(data?.winnerPayoutChoices || []).length === 0 ? (
                    <p className="text-[11px] text-slate-500 text-center py-3">
                      No winner payout requests recorded yet.
                    </p>
                  ) : (
                    <div className="space-y-2.5 max-h-[28rem] overflow-y-auto pr-0.5">
                      {(data?.winnerPayoutChoices || []).map((item) => {
                        const cId = item.choiceId || item.id;
                        const currentStatus = payoutStatusMap[cId] ?? item.status;
                        const currentAppt = payoutAppointmentMap[cId] ?? item.appointmentDate ?? '';
                        const currentNote = payoutAdminNoteMap[cId] ?? item.adminNotes ?? '';
                        const isBusy = payoutSavingId === cId;
                        return (
                          <div
                            key={cId}
                            className="p-3 rounded-xl bg-[#181D29] border border-[#232A3B] space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-white truncate">
                                  {item.prizeTitle} · ₦{Number(item.prizeValueNgn || 0).toLocaleString()}
                                </p>
                                <p className="text-[10px] text-slate-400 truncate">
                                  Winner UID: {item.userId} · Choice: {item.choice || 'awaiting'}
                                </p>
                                {item.contactDetails && (
                                  <p className="text-[10px] text-sky-300 truncate">
                                    Contact: {item.contactDetails}
                                  </p>
                                )}
                                {item.deliveryNotes && (
                                  <p className="text-[10px] text-slate-300">
                                    Winner Notes: {item.deliveryNotes}
                                  </p>
                                )}
                              </div>
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold uppercase shrink-0">
                                {item.status.replace(/_/g, ' ')}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <select
                                value={currentStatus}
                                onChange={(e) =>
                                  setPayoutStatusMap((prev) => ({ ...prev, [cId]: e.target.value }))
                                }
                                className="min-h-[34px] px-2 rounded-lg bg-[#11151E] border border-[#232A3B] text-[11px]"
                              >
                                <option value="pending_confirmation">pending confirmation</option>
                                <option value="money_payout_requested">money payout requested</option>
                                <option value="appointment_needed">appointment needed</option>
                                <option value="scheduled">scheduled</option>
                                <option value="delivered">delivered</option>
                                <option value="completed">completed</option>
                              </select>
                              <input
                                value={currentAppt}
                                onChange={(e) =>
                                  setPayoutAppointmentMap((prev) => ({ ...prev, [cId]: e.target.value }))
                                }
                                placeholder="Appointment date/time"
                                className="min-h-[34px] px-2.5 rounded-lg bg-[#11151E] border border-[#232A3B] text-[11px]"
                              />
                            </div>

                            <div className="flex gap-2">
                              <input
                                value={currentNote}
                                onChange={(e) =>
                                  setPayoutAdminNoteMap((prev) => ({ ...prev, [cId]: e.target.value }))
                                }
                                placeholder="Admin fulfillment note for winner..."
                                className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-[#11151E] border border-[#232A3B] text-[11px]"
                              />
                              <button
                                type="button"
                                disabled={Boolean(payoutSavingId)}
                                onClick={() => void handleSaveWinnerPayoutUpdate(item)}
                                className="px-3 rounded-lg bg-amber-500 text-slate-950 font-bold text-[11px] shrink-0 disabled:opacity-50"
                              >
                                {isBusy ? 'Saving...' : 'Save & Notify'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* SUPPORT INBOX TAB */}
          {tab === 'support' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                      <Ticket className="w-3.5 h-3.5" />
                      Help Center Support Inbox ({data?.supportTickets.length || 0})
                    </h3>
                    <p className="text-[10px] text-slate-400">
                      Open: {m?.openSupportTicketsCount || 0} · Unread messages: {m?.unreadSupportCount || 0}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {(['all', 'open', 'pending', 'resolved', 'closed'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setSupportStatusFilter(st)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase border shrink-0 ${
                        supportStatusFilter === st
                          ? 'bg-amber-500 text-slate-950 border-amber-500'
                          : 'bg-[#181D29] text-slate-300 border-[#232A3B]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {(data?.supportTickets || [])
                .filter((t) => supportStatusFilter === 'all' || t.status.toLowerCase() === supportStatusFilter)
                .map((t) => {
                  const threadMsgs = t.messages || [];
                  const isExpanded = expandedSupportId === t.id || (t.unreadCount || 0) > 0;
                  return (
                    <div
                      key={t.id}
                      className={`p-3 rounded-2xl bg-[#11151E] border space-y-2 text-[11px] ${
                        (t.unreadCount || 0) > 0 ? 'border-amber-500/60' : 'border-[#232A3B]'
                      }`}
                    >
                      <div
                        onClick={() => setExpandedSupportId(isExpanded && expandedSupportId === t.id ? null : t.id)}
                        className="flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-white truncate">{t.subject}</span>
                            {(t.unreadCount || 0) > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[9px] font-extrabold">
                                {t.unreadCount} new
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-400 truncate">
                            {t.username} ({t.email}) · {threadMsgs.length || 1} message(s) ·{' '}
                            {new Date(t.updatedAt || t.createdAt).toLocaleString()}
                          </p>
                        </div>
                        <select
                          value={t.status}
                          disabled={savingAction}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => void handleTicketReply(t.id, e.target.value)}
                          className="px-2 py-1 rounded-lg bg-[#181D29] border border-[#232A3B] text-[10px] uppercase font-bold text-amber-300 shrink-0"
                        >
                          <option value="open">Open</option>
                          <option value="pending">Pending</option>
                          <option value="resolved">Resolved</option>
                          <option value="closed">Closed</option>
                        </select>
                      </div>

                      {threadMsgs.length > 0 ? (
                        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1 pt-1 border-t border-[#232A3B]/60">
                          {threadMsgs.map((msg) => (
                            <div
                              key={msg.id}
                              className={`p-2 rounded-xl text-[10px] ${
                                msg.senderRole === 'owner'
                                  ? 'bg-amber-500/10 border border-amber-500/35 ml-5'
                                  : 'bg-[#181D29] border border-[#232A3B] mr-5'
                              }`}
                            >
                              <div className="flex items-center justify-between text-[9px] text-slate-400 mb-0.5">
                                <span className="font-bold text-slate-200">
                                  {msg.senderRole === 'owner' ? 'You (Owner Support)' : msg.senderName}
                                </span>
                                <span>{new Date(msg.createdAt).toLocaleString()}</span>
                              </div>
                              <p className="text-slate-100 whitespace-pre-wrap">{msg.body}</p>
                              {msg.attachmentUrl && (
                                <a
                                  href={msg.attachmentUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-block mt-1.5"
                                >
                                  <img
                                    src={msg.attachmentUrl}
                                    alt={msg.attachmentName || 'Ticket screenshot'}
                                    className="max-h-28 rounded-lg border border-[#232A3B]"
                                  />
                                </a>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-slate-200 pt-1 border-t border-[#232A3B]/60">{t.message}</p>
                      )}

                      <div className="flex items-center gap-1.5 pt-1">
                        <input
                          value={ticketReplyMap[t.id] || ''}
                          onChange={(e) =>
                            setTicketReplyMap((prev) => ({ ...prev, [t.id]: e.target.value }))
                          }
                          placeholder="Write reply to player..."
                          className="flex-1 min-h-[32px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px]"
                        />
                        <button
                          type="button"
                          disabled={savingAction}
                          onClick={() => void handleTicketReply(t.id, 'pending')}
                          className="min-h-[32px] px-2.5 rounded-lg bg-amber-500 text-slate-950 font-bold text-[10px]"
                        >
                          Reply
                        </button>
                        <button
                          type="button"
                          disabled={savingAction}
                          onClick={() => void handleTicketReply(t.id, 'resolved')}
                          className="min-h-[32px] px-2.5 rounded-lg bg-emerald-500 text-slate-950 font-bold text-[10px]"
                        >
                          Resolve
                        </button>
                        <button
                          type="button"
                          disabled={savingAction}
                          onClick={() => void handleTicketReply(t.id, 'closed')}
                          className="min-h-[32px] px-2 rounded-lg bg-slate-700 text-slate-200 font-bold text-[10px]"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                  );
                })}
              {(data?.supportTickets || []).filter(
                (t) => supportStatusFilter === 'all' || t.status.toLowerCase() === supportStatusFilter
              ).length === 0 && (
                <div className="p-6 rounded-2xl bg-[#11151E] border border-[#232A3B] text-center text-xs text-slate-400">
                  No support tickets matching filter.
                </div>
              )}
            </div>
          )}

          {/* 6. WORK MODULES (Help Centre, Attendance, Tasks, Support Tickets, Announcements, Moderation + Custom) */}
          {tab === 'modules' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-amber-400">
                  Work Modules ({data?.workModules.length || 0})
                </h3>
                <button
                  type="button"
                  onClick={() => setShowNewModuleForm((v) => !v)}
                  className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 text-[10px] font-bold flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  {showNewModuleForm ? 'Close' : 'Custom Module'}
                </button>
              </div>

              {showNewModuleForm && (
                <form
                  onSubmit={handleCreateWorkModule}
                  className="p-3.5 rounded-2xl bg-[#11151E] border border-amber-500/40 space-y-2"
                >
                  <input
                    required
                    value={newModTitle}
                    onChange={(e) => setNewModTitle(e.target.value)}
                    placeholder="Module title (e.g. Shift Roster)"
                    className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={newModCategory}
                      onChange={(e) => setNewModCategory(e.target.value)}
                      placeholder="Category"
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                    <input
                      value={newModFields}
                      onChange={(e) => setNewModFields(e.target.value)}
                      placeholder="Fields comma-separated"
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                  </div>
                  <input
                    value={newModDesc}
                    onChange={(e) => setNewModDesc(e.target.value)}
                    placeholder="Module description"
                    className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                  <button
                    type="submit"
                    disabled={savingAction}
                    className="w-full min-h-[36px] rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
                  >
                    Save Work Module
                  </button>
                </form>
              )}

              {/* Module selector pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {(data?.workModules || []).map((mod) => (
                  <button
                    key={mod.moduleKey}
                    type="button"
                    onClick={() => setActiveModuleKey(mod.moduleKey)}
                    className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold shrink-0 border ${
                      activeModuleKey === mod.moduleKey
                        ? 'bg-amber-500 text-slate-950 border-amber-500'
                        : 'bg-[#11151E] text-slate-300 border-[#232A3B]'
                    }`}
                  >
                    {mod.title}
                  </button>
                ))}
              </div>

              {activeModule && (
                <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{activeModule.title}</p>
                      <p className="text-[10px] text-slate-400 truncate">
                        {activeModule.description || activeModule.category}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={savingAction}
                      onClick={() =>
                        void handleToggleModuleEnabled(activeModule.moduleKey, activeModule.enabled)
                      }
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0 ${
                        activeModule.enabled
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-700 text-slate-300'
                      }`}
                    >
                      {activeModule.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>

                  {/* Support Tickets queue inside Support module */}
                  {activeModuleKey === 'support_tickets' && (
                    <div className="space-y-2.5 pt-1 border-t border-[#232A3B]">
                      <div className="flex items-center justify-between">
                        <p className="text-[11px] font-bold text-amber-300 flex items-center gap-1">
                          <Ticket className="w-3.5 h-3.5" />
                          Support Inbox ({data?.supportTickets.length || 0})
                        </p>
                        <button
                          type="button"
                          onClick={() => setTab('support')}
                          className="text-[10px] font-bold text-sky-400"
                        >
                          Open Full Inbox →
                        </button>
                      </div>
                      {(data?.supportTickets || []).map((t) => {
                        const threadMsgs = t.messages || [];
                        return (
                          <div
                            key={t.id}
                            className="p-2.5 rounded-xl bg-[#181D29] border border-[#232A3B] space-y-2 text-[11px]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold truncate">{t.subject}</span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {(t.unreadCount || 0) > 0 && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[9px] font-extrabold">
                                    {t.unreadCount} unread
                                  </span>
                                )}
                                <select
                                  value={t.status}
                                  disabled={savingAction}
                                  onChange={(e) => void handleTicketReply(t.id, e.target.value)}
                                  className="px-1.5 py-0.5 rounded bg-[#11151E] border border-[#232A3B] text-[10px] uppercase text-amber-300 font-bold"
                                >
                                  <option value="open">Open</option>
                                  <option value="pending">Pending</option>
                                  <option value="resolved">Resolved</option>
                                  <option value="closed">Closed</option>
                                </select>
                              </div>
                            </div>
                            <p className="text-[10px] text-slate-400">
                              {t.username} ({t.email}) · {threadMsgs.length || 1} message(s)
                            </p>
                            {threadMsgs.length > 0 ? (
                              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                                {threadMsgs.map((msg) => (
                                  <div
                                    key={msg.id}
                                    className={`p-2 rounded-lg text-[10px] ${
                                      msg.senderRole === 'owner'
                                        ? 'bg-amber-500/10 border border-amber-500/30 ml-4'
                                        : 'bg-[#11151E] border border-[#232A3B] mr-4'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between text-[9px] text-slate-400 mb-0.5">
                                      <span className="font-bold text-slate-200">
                                        {msg.senderRole === 'owner' ? 'Owner Support' : msg.senderName}
                                      </span>
                                      <span>{new Date(msg.createdAt).toLocaleString()}</span>
                                    </div>
                                    <p className="text-slate-200 whitespace-pre-wrap">{msg.body}</p>
                                    {msg.attachmentUrl && (
                                      <a
                                        href={msg.attachmentUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-block mt-1"
                                      >
                                        <img
                                          src={msg.attachmentUrl}
                                          alt={msg.attachmentName || 'Attachment'}
                                          className="max-h-24 rounded border border-[#232A3B]"
                                        />
                                      </a>
                                    )}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-slate-200">{t.message}</p>
                            )}
                            <div className="flex items-center gap-1.5">
                              <input
                                value={ticketReplyMap[t.id] || ''}
                                onChange={(e) =>
                                  setTicketReplyMap((prev) => ({ ...prev, [t.id]: e.target.value }))
                                }
                                placeholder="Reply to player..."
                                className="flex-1 min-h-[30px] px-2 rounded-lg bg-[#11151E] border border-[#232A3B] text-[10px]"
                              />
                              <button
                                type="button"
                                disabled={savingAction}
                                onClick={() => void handleTicketReply(t.id, 'pending')}
                                className="min-h-[30px] px-2.5 rounded-lg bg-amber-500 text-slate-950 font-bold text-[10px]"
                              >
                                Reply
                              </button>
                              <button
                                type="button"
                                disabled={savingAction}
                                onClick={() => void handleTicketReply(t.id, 'resolved')}
                                className="min-h-[30px] px-2.5 rounded-lg bg-emerald-500 text-slate-950 font-bold text-[10px]"
                              >
                                Resolve
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Add Record Form */}
                  <form onSubmit={handleCreateModuleRecord} className="space-y-2 pt-2 border-t border-[#232A3B]">
                    <p className="text-[11px] font-bold text-slate-300">
                      Add {activeModule.title} Entry
                    </p>
                    <input
                      required
                      value={newRecTitle}
                      onChange={(e) => setNewRecTitle(e.target.value)}
                      placeholder="Entry title"
                      className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={newRecPriority}
                        onChange={(e) => setNewRecPriority(e.target.value)}
                        className="min-h-[34px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                      >
                        <option value="low">Low Priority</option>
                        <option value="normal">Normal Priority</option>
                        <option value="high">High Priority</option>
                      </select>
                      <input
                        value={newRecAssignedTo}
                        onChange={(e) => setNewRecAssignedTo(e.target.value)}
                        placeholder="Assignee (optional)"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                      />
                    </div>
                    <input
                      value={newRecNotes}
                      onChange={(e) => setNewRecNotes(e.target.value)}
                      placeholder="Details / notes"
                      className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                    <button
                      type="submit"
                      disabled={savingAction}
                      className="w-full min-h-[36px] rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
                    >
                      Save Entry
                    </button>
                  </form>

                  {/* Records List */}
                  <div className="space-y-1.5 pt-2 border-t border-[#232A3B]">
                    <p className="text-[10px] font-bold text-slate-400">
                      Records ({activeModuleRecords.length})
                    </p>
                    {activeModuleRecords.length === 0 ? (
                      <p className="text-[11px] text-slate-500">No entries yet.</p>
                    ) : (
                      activeModuleRecords.map((rec) => (
                        <div
                          key={rec.recordId}
                          className="p-2.5 rounded-xl bg-[#181D29] flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <p className="font-bold truncate">{rec.title}</p>
                            <p className="text-[10px] text-slate-400 truncate">
                              {rec.priority} · {rec.status}
                              {rec.assignedTo ? ` · ${rec.assignedTo}` : ''}
                            </p>
                          </div>
                          <select
                            value={rec.status}
                            onChange={(e) => void handleUpdateRecordStatus(rec.recordId, e.target.value)}
                            className="bg-[#11151E] border border-[#232A3B] rounded px-2 py-1 text-[10px] shrink-0"
                          >
                            <option value="open">open</option>
                            <option value="in_progress">in_progress</option>
                            <option value="completed">completed</option>
                            <option value="closed">closed</option>
                          </select>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 7. AUDIT, COUNTRIES & CONFIG */}
          {tab === 'audit' && (
            <div className="space-y-3">
              {/* Platform Rules */}
              <form
                onSubmit={handleSavePlatformConfig}
                className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2.5"
              >
                <h3 className="text-xs font-bold text-amber-400">
                  Platform Rules & 2013 Lexus RX 350
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Commission (%)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="50"
                      value={commissionPct}
                      onChange={(e) => setCommissionPct(e.target.value)}
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Hold TTL (sec)</label>
                    <input
                      type="number"
                      min="60"
                      value={reservationTimeoutSec}
                      onChange={(e) => setReservationTimeoutSec(e.target.value)}
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Max Holds</label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={maxReservationsPerUser}
                      onChange={(e) => setMaxReservationsPerUser(e.target.value)}
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">KYC Limit (NGN)</label>
                    <input
                      type="number"
                      min="1000"
                      value={defaultKycThresholdNgn}
                      onChange={(e) => setDefaultKycThresholdNgn(e.target.value)}
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Mega 1st (NGN)</label>
                    <input
                      type="number"
                      min="1000"
                      value={megaFirstPrizeNgn}
                      onChange={(e) => setMegaFirstPrizeNgn(e.target.value)}
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Mega 2nd (NGN)</label>
                    <input
                      type="number"
                      min="1000"
                      value={megaSecondPrizeNgn}
                      onChange={(e) => setMegaSecondPrizeNgn(e.target.value)}
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                  </div>
                </div>
                <input
                  type="number"
                  min="100000"
                  value={lexusValueNgn}
                  onChange={(e) => setLexusValueNgn(e.target.value)}
                  placeholder="Lexus Market Value (NGN)"
                  className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                />
                <input
                  value={lexusMileage}
                  onChange={(e) => setLexusMileage(e.target.value)}
                  placeholder="Lexus estimated mileage"
                  className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                />
                <input
                  value={lexusInspection}
                  onChange={(e) => setLexusInspection(e.target.value)}
                  placeholder="Inspection status"
                  className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                />
                <input
                  value={lexusVin}
                  onChange={(e) => setLexusVin(e.target.value)}
                  placeholder="Vehicle VIN"
                  className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                />
                <button
                  type="submit"
                  disabled={savingAction}
                  className="w-full min-h-[38px] rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
                >
                  Save Owner Configuration
                </button>
              </form>

              {/* Vehicle Awards */}
              {(data?.awards || []).length > 0 && (
                <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
                  <h3 className="text-xs font-bold">Prize & Vehicle Awards</h3>
                  {(data?.awards || []).map((aw) => (
                    <div
                      key={String(aw.id)}
                      className="p-2.5 rounded-xl bg-[#181D29] text-[11px] flex items-center justify-between gap-2"
                    >
                      <span className="truncate">
                        Rank #{String(aw.rank)} · {String(aw.winnerusername)} ({String(aw.prizetype)})
                      </span>
                      <select
                        value={String(aw.claimstatus)}
                        onChange={(e) => void handleUpdateAwardStatus(String(aw.id), e.target.value)}
                        className="bg-[#11151E] border border-[#232A3B] rounded px-2 py-1 text-[10px]"
                      >
                        <option value="pending_kyc">pending_kyc</option>
                        <option value="approved">approved</option>
                        <option value="inspection_verified">inspection_verified</option>
                        <option value="dispatched">dispatched</option>
                        <option value="delivered">delivered</option>
                      </select>
                    </div>
                  ))}
                </div>
              )}

              {/* ISO Countries Compliance */}
              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
                <h3 className="text-xs font-bold">
                  Country Compliance ({platformConfig?.supportedCountries.length || 0})
                </h3>
                <input
                  value={countrySearch}
                  onChange={(e) => setCountrySearch(e.target.value)}
                  placeholder="Filter ISO country..."
                  className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                />
                <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                  {(platformConfig?.supportedCountries || [])
                    .filter((c) => {
                      const q = countrySearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        c.countryName.toLowerCase().includes(q) ||
                        c.countryCode.toLowerCase().includes(q) ||
                        c.currencyCode.toLowerCase().includes(q)
                      );
                    })
                    .slice(0, 60)
                    .map((c) => {
                      const norm =
                        c.complianceStatus === 'confirmed' ||
                        c.complianceStatus === 'real_money_enabled'
                          ? 'real_money_enabled'
                          : c.complianceStatus === 'restricted' ||
                              c.complianceStatus === 'blocked'
                            ? 'blocked'
                            : c.complianceStatus === 'watch_only'
                              ? 'watch_only'
                              : 'compliance_pending';
                      return (
                        <div
                          key={c.countryCode}
                          className="flex items-center justify-between text-[11px] py-1 border-b border-[#232A3B]/40 gap-2"
                        >
                          <span className="truncate">
                            {c.flag} {c.countryName} ({c.currencyCode})
                          </span>
                          <select
                            value={norm}
                            onChange={(e) =>
                              void handleUpdateCountryStatus(
                                c.countryCode,
                                e.target.value as
                                  | 'real_money_enabled'
                                  | 'compliance_pending'
                                  | 'watch_only'
                                  | 'blocked'
                              )
                            }
                            className="px-2 py-1 rounded bg-[#181D29] border border-[#232A3B] text-[10px]"
                          >
                            <option value="real_money_enabled">Real-Money Enabled</option>
                            <option value="compliance_pending">Compliance Pending</option>
                            <option value="watch_only">Watch Only</option>
                            <option value="blocked">Blocked</option>
                          </select>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Audit Trail & FX History */}
              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold flex items-center gap-1.5 text-amber-400">
                    <FileText className="w-3.5 h-3.5" />
                    Audit Trail ({data?.auditLogs.length || 0})
                  </h3>
                  <button
                    type="button"
                    disabled={savingAction}
                    onClick={() => void handleCreateBackup()}
                    className="px-2.5 py-1 rounded-lg bg-[#181D29] border border-[#232A3B] text-[10px] font-bold text-emerald-300 flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    Snapshot Backup
                  </button>
                </div>
                <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                  {(data?.auditLogs || []).map((log) => (
                    <div
                      key={log.id}
                      className="p-2 rounded-lg bg-[#181D29] text-[10px] space-y-0.5"
                    >
                      <div className="flex items-center justify-between font-bold text-amber-300">
                        <span>{log.eventType}</span>
                        <span className="text-slate-400 font-normal">
                          {new Date(log.createdAt).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="text-slate-300 truncate">{JSON.stringify(log.details)}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
                <h3 className="text-xs font-bold text-emerald-400">
                  FX Rate Snapshots ({data?.fxHistory.length || 0})
                </h3>
                <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                  {(data?.fxHistory || []).map((h) => (
                    <div
                      key={h.id}
                      className="p-2 rounded-lg bg-[#181D29] text-[10px] flex items-center justify-between"
                    >
                      <div>
                        <p className="font-bold">
                          {h.provider} ({h.ratesCount} currencies)
                        </p>
                        <p className="text-slate-400">{new Date(h.fetchedAt).toLocaleString()}</p>
                      </div>
                      <span className="font-mono text-emerald-300">
                        USD {h.sampleRates?.USD ? h.sampleRates.USD.toFixed(5) : '-'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* WITHDRAWALS & FINANCIAL LEDGER */}
          {tab === 'withdrawals' && (
            <div className="space-y-4">
              {/* Header Badge */}
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                    <span className="p-1 rounded bg-amber-500/20 text-amber-400">💼</span>
                    Financial Ledger & Owner Withdrawals
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Authoritative platform revenue from all number purchases, reserved winner prize pools, and owner payouts.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadDashboard(true)}
                  className="px-2.5 py-1 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px] font-bold text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors"
                >
                  <RefreshCw className="w-3 h-3" />
                  Refresh
                </button>
              </div>

              {/* 6 Core Financial Ledger Figures */}
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                {/* 1. Total Gross Revenue from Purchases */}
                <div className="p-3 rounded-xl bg-[#11151E] border border-amber-500/30 space-y-1">
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-amber-400">Total Purchase Revenue</p>
                    <span className="text-[10px] text-amber-400/80">🎟️ Inflow</span>
                  </div>
                  <p className="text-lg font-extrabold text-amber-300 tabular-nums font-mono">
                    ₦{(data?.financialLedger?.totalRevenueFromPurchasesNgn ?? data?.earningsSummary?.totalRevenueFromPurchasesNgn ?? 0).toLocaleString()}
                  </p>
                  <p className="text-[10px] text-slate-400 leading-tight">
                    Gross revenue from all numbers purchased by players
                  </p>
                </div>

                {/* 2. Available Withdrawal Balance */}
                <div className="p-3 rounded-xl bg-[#11151E] border border-emerald-500/40 bg-gradient-to-b from-emerald-950/20 to-transparent space-y-1">
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">Available Balance</p>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">Withdrawable</span>
                  </div>
                  <p className="text-lg font-extrabold text-emerald-300 tabular-nums font-mono">
                    ₦{(data?.financialLedger?.availableWithdrawalBalanceNgn ?? data?.earningsSummary?.withdrawalReadyBalanceNgn ?? 0).toLocaleString()}
                  </p>
                  <p className="text-[10px] text-emerald-400/80 leading-tight">
                    Platform revenue available for instant payout
                  </p>
                </div>

                {/* 3. Reserved Winner Payout Balance */}
                <div className="p-3 rounded-xl bg-[#11151E] border border-cyan-500/30 space-y-1">
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-400">Reserved for Winners</p>
                    <span className="text-[10px] text-cyan-400/80">🔒 Held</span>
                  </div>
                  <p className="text-lg font-extrabold text-cyan-300 tabular-nums font-mono">
                    ₦{(data?.financialLedger?.reservedWinnerPayoutBalanceNgn ?? data?.earningsSummary?.reservedWinnerPayoutBalanceNgn ?? 0).toLocaleString()}
                  </p>
                  <p className="text-[10px] text-slate-400 leading-tight">
                    Held securely for upcoming active round draws
                  </p>
                </div>

                {/* 4. Paid Winner Amounts */}
                <div className="p-3 rounded-xl bg-[#11151E] border border-purple-500/30 space-y-1">
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-purple-400">Paid to Winners</p>
                    <span className="text-[10px] text-purple-400/80">🏆 Payouts</span>
                  </div>
                  <p className="text-lg font-extrabold text-purple-300 tabular-nums font-mono">
                    ₦{(data?.financialLedger?.paidWinnerAmountsNgn ?? data?.earningsSummary?.paidWinnerAmountsNgn ?? 0).toLocaleString()}
                  </p>
                  <p className="text-[10px] text-slate-400 leading-tight">
                    Deducted from owner balance & credited to winners
                  </p>
                </div>

                {/* 5. Withdrawn Amount */}
                <div className="p-3 rounded-xl bg-[#11151E] border border-slate-700/60 space-y-1">
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-300">Total Withdrawn</p>
                    <span className="text-[10px] text-slate-400">🏦 Settled</span>
                  </div>
                  <p className="text-lg font-extrabold text-slate-200 tabular-nums font-mono">
                    ₦{(data?.financialLedger?.withdrawnAmountNgn ?? data?.earningsSummary?.paidBalanceNgn ?? 0).toLocaleString()}
                  </p>
                  <p className="text-[10px] text-slate-400 leading-tight">
                    Processed payouts to owner bank & crypto
                  </p>
                </div>

                {/* 6. Remaining Net Balance */}
                <div className="p-3 rounded-xl bg-[#11151E] border border-blue-500/30 space-y-1">
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-blue-400">Remaining Balance</p>
                    <span className="text-[10px] text-blue-400/80">📊 Net</span>
                  </div>
                  <p className="text-lg font-extrabold text-blue-300 tabular-nums font-mono">
                    ₦{(data?.financialLedger?.remainingBalanceNgn ?? data?.financialLedger?.availableWithdrawalBalanceNgn ?? 0).toLocaleString()}
                  </p>
                  <p className="text-[10px] text-slate-400 leading-tight">
                    Net withdrawable balance in treasury
                  </p>
                </div>
              </div>

              {/* Secondary Inflows/Outflows Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                <div className="p-2.5 rounded-xl bg-[#181D29] border border-[#232A3B] flex items-center justify-between">
                  <span className="text-slate-400">Pending Owner Payouts:</span>
                  <span className="font-bold text-amber-300 tabular-nums font-mono">
                    ₦{(data?.financialLedger?.pendingWithdrawalsNgn ?? data?.earningsSummary?.pendingBalanceNgn ?? 0).toLocaleString()}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-[#181D29] border border-[#232A3B] flex items-center justify-between">
                  <span className="text-slate-400">Ad Monetization Earnings:</span>
                  <span className="font-bold text-sky-300 tabular-nums font-mono">
                    ₦{(data?.financialLedger?.adRevenueNgn ?? data?.earningsSummary?.adEarningsNgn ?? 0).toLocaleString()}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-[#181D29] border border-[#232A3B] flex items-center justify-between">
                  <span className="text-slate-400">Referral Commissions (2%):</span>
                  <span className="font-bold text-purple-300 tabular-nums font-mono">
                    ₦{(data?.financialLedger?.referralCommissionsPaidNgn ?? 0).toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Request Payout Form */}
              <form onSubmit={handleRequestWithdrawal} className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                    <Send className="w-3.5 h-3.5" />
                    Request Owner Revenue Withdrawal
                  </h3>
                  <span className="text-[11px] text-emerald-400 font-mono font-bold">
                    Available: ₦{(data?.financialLedger?.availableWithdrawalBalanceNgn ?? data?.earningsSummary?.withdrawalReadyBalanceNgn ?? 0).toLocaleString()}
                  </span>
                </div>

                {/* Preset Quick Fill Buttons */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] text-slate-400 mr-1">Quick Select:</span>
                  {[10000, 50000, 100000].map((amt) => {
                    const avail = data?.financialLedger?.availableWithdrawalBalanceNgn ?? data?.earningsSummary?.withdrawalReadyBalanceNgn ?? 0;
                    return (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setWdAmount(String(amt))}
                        disabled={amt > avail}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-colors ${
                          amt <= avail
                            ? 'bg-[#181D29] border-[#232A3B] text-slate-200 hover:border-amber-500/50'
                            : 'bg-[#11151E] border-transparent text-slate-600 cursor-not-allowed'
                        }`}
                      >
                        ₦{amt.toLocaleString()}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      const avail = data?.financialLedger?.availableWithdrawalBalanceNgn ?? data?.earningsSummary?.withdrawalReadyBalanceNgn ?? 0;
                      if (avail > 0) setWdAmount(String(Math.floor(avail)));
                    }}
                    className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-500/10 border border-amber-500/30 text-amber-300 hover:bg-amber-500/20 transition-colors"
                  >
                    Max Available
                  </button>
                </div>
                
                {/* Payout Rail Selector */}
                <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#181D29] border border-[#232A3B]">
                  <button
                    type="button"
                    onClick={() => setWdPayoutRail('bank_transfer')}
                    className={`flex-1 min-h-[30px] rounded-lg text-xs font-bold transition-colors ${wdPayoutRail === 'bank_transfer' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'}`}
                  >
                    Nigerian Bank Transfer (NUBAN)
                  </button>
                  <button
                    type="button"
                    onClick={() => setWdPayoutRail('crypto')}
                    className={`flex-1 min-h-[30px] rounded-lg text-xs font-bold transition-colors ${wdPayoutRail === 'crypto' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'}`}
                  >
                    Crypto Payout (USDT)
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Amount (₦)</label>
                    <input
                      type="number"
                      min={1001}
                      required
                      value={wdAmount}
                      onChange={(e) => setWdAmount(e.target.value)}
                      placeholder="e.g. 50000"
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  {wdPayoutRail === 'bank_transfer' ? (
                    <>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Bank Code</label>
                        <input
                          value={wdBankCode}
                          onChange={(e) => setWdBankCode(e.target.value)}
                          placeholder="044"
                          className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[10px] text-slate-400 mb-1">Account Number (10-digit NUBAN)</label>
                        <input
                          value={wdAccountNumber}
                          onChange={(e) => setWdAccountNumber(e.target.value)}
                          placeholder="e.g. 0123456789"
                          className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[10px] text-slate-400 mb-1">Account Holder Name</label>
                        <input
                          value={wdAccountName}
                          onChange={(e) => setWdAccountName(e.target.value)}
                          placeholder="e.g. Ezeh Collins"
                          className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Network</label>
                        <select
                          value={wdCryptoNetwork}
                          onChange={(e) => setWdCryptoNetwork(e.target.value)}
                          className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs text-white focus:outline-none focus:border-amber-500"
                        >
                          <option value="USDT_TRC20">USDT (TRC20)</option>
                          <option value="USDT_ERC20">USDT (ERC20)</option>
                          <option value="BTC">Bitcoin (BTC)</option>
                        </select>
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[10px] text-slate-400 mb-1">Wallet Address</label>
                        <input
                          value={wdCryptoAddress}
                          onChange={(e) => setWdCryptoAddress(e.target.value)}
                          placeholder="e.g. T..."
                          className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </>
                  )}
                </div>

                {/* Overdraw Warning */}
                {Number(wdAmount) > (data?.financialLedger?.availableWithdrawalBalanceNgn ?? data?.earningsSummary?.withdrawalReadyBalanceNgn ?? 0) && (
                  <div className="p-2 rounded-lg bg-red-950/40 border border-red-500/30 text-[11px] text-red-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Requested ₦{Number(wdAmount).toLocaleString()} exceeds available balance of ₦{(data?.financialLedger?.availableWithdrawalBalanceNgn ?? data?.earningsSummary?.withdrawalReadyBalanceNgn ?? 0).toLocaleString()}. Money reserved for round winners cannot be withdrawn.
                    </span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submittingWd || (Number(wdAmount) > (data?.financialLedger?.availableWithdrawalBalanceNgn ?? data?.earningsSummary?.withdrawalReadyBalanceNgn ?? 0))}
                  className="w-full min-h-[38px] rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  {submittingWd ? 'Submitting...' : 'Submit Withdrawal Request'}
                </button>
              </form>

              {/* Card & Round Accounting Breakdown */}
              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <div>
                    <h3 className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                      <span>📊</span> Card & Round Accounting Ledger
                    </h3>
                    <p className="text-[10px] text-slate-400">
                      Per-round revenue tracking: numbers sold, gross collected, commission fee, reserved winner pool, and owner withdrawable balance.
                    </p>
                  </div>
                  <div className="flex items-center gap-1 self-start sm:self-auto">
                    {(['all', 'active', 'completed'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setWdRoundFilter(mode)}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase transition-colors ${
                          wdRoundFilter === mode
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-[#181D29] text-slate-400 hover:text-white'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
                  {((data?.cardRoundAccounting || []) as CardRoundAccountingItem[])
                    .filter((r) => {
                      if (wdRoundFilter === 'active') return r.status === 'active' || r.status === 'opening';
                      if (wdRoundFilter === 'completed') return r.status === 'completed';
                      return true;
                    })
                    .map((item) => (
                      <div
                        key={`${item.cardId}:${item.roundNumber}`}
                        className="p-3 rounded-xl bg-[#181D29] border border-[#232A3B] space-y-2 text-[11px]"
                      >
                        <div className="flex items-center justify-between">
                          <div className="min-w-0">
                            <span className="font-bold text-slate-100 truncate block">
                              {item.cardTitle} · Round #{item.roundNumber}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {item.numbersSold.toLocaleString()} / {item.totalSlots.toLocaleString()} numbers sold
                            </span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              item.status === 'completed'
                                ? 'bg-purple-500/20 text-purple-300'
                                : item.status === 'opening'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-[#232A3B]/60 text-[10px]">
                          <div>
                            <span className="text-slate-400 block">Gross Revenue</span>
                            <span className="font-bold text-amber-300 font-mono tabular-nums">
                              ₦{item.totalRevenueCollectedNgn.toLocaleString()}
                            </span>
                            {typeof item.expectedTotalCollectedNgn === 'number' && (
                              <span className="text-[9px] text-slate-400 block tabular-nums">
                                Full Target: ₦{item.expectedTotalCollectedNgn.toLocaleString()}
                              </span>
                            )}
                          </div>
                          <div>
                            <span className="text-slate-400 block">Platform Fee ({(item.platformCommissionBps / 100)}%)</span>
                            <span className="font-bold text-slate-200 font-mono tabular-nums">
                              ₦{item.platformCommissionNgn.toLocaleString()}
                            </span>
                            {typeof item.expectedPlatformShareNgn === 'number' && (
                              <span className="text-[9px] text-amber-400 block tabular-nums">
                                Target Share: ₦{item.expectedPlatformShareNgn.toLocaleString()}
                              </span>
                            )}
                          </div>
                          <div>
                            <span className="text-slate-400 block">
                              {item.status === 'completed' ? 'Winner Paid' : 'Winner Reserved'}
                            </span>
                            <span
                              className={`font-bold font-mono tabular-nums ${
                                item.status === 'completed' ? 'text-purple-300' : 'text-cyan-300'
                              }`}
                            >
                              ₦{(item.status === 'completed' ? item.payoutAmountPaidNgn : item.payoutAmountReservedNgn).toLocaleString()}
                            </span>
                            {typeof item.expectedWinnerPayoutNgn === 'number' && (
                              <span className="text-[9px] text-emerald-400 block tabular-nums">
                                Target Payout: ₦{item.expectedWinnerPayoutNgn.toLocaleString()}
                              </span>
                            )}
                          </div>
                          <div>
                            <span className="text-slate-400 block">Owner Withdrawable</span>
                            <span className="font-bold text-emerald-400 font-mono tabular-nums">
                              +₦{item.amountAvailableForOwnerNgn.toLocaleString()}
                            </span>
                          </div>
                        </div>

                        {item.status === 'completed' && item.winnerUsername && (
                          <div className="pt-1 text-[10px] text-slate-400 flex items-center justify-between border-t border-[#232A3B]/40">
                            <span>
                              Winner: <strong className="text-purple-300 font-bold">@{item.winnerUsername}</strong> (Ticket #{item.winningNumber})
                            </span>
                            {item.settledAt && (
                              <span className="text-[9px] text-slate-500 font-mono">
                                Settled: {new Date(item.settledAt).toLocaleDateString()}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  {(!data?.cardRoundAccounting || data.cardRoundAccounting.length === 0) && (
                    <p className="text-[11px] text-slate-400 text-center py-4">No round accounting data available yet.</p>
                  )}
                </div>
              </div>

              {/* Number Purchases Revenue Breakdown */}
              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <div>
                    <h3 className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                      <span>🎟️</span> Number Purchase Revenue Log
                    </h3>
                    <p className="text-[10px] text-slate-400">
                      Individual numbers purchased by users credited to platform withdrawal balance.
                    </p>
                  </div>
                  <div className="relative">
                    <input
                      value={wdPurchaseSearch}
                      onChange={(e) => setWdPurchaseSearch(e.target.value)}
                      placeholder="Search card, number, user..."
                      className="min-h-[28px] pl-6 pr-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[10px] text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                    />
                    <Search className="w-3 h-3 text-slate-500 absolute left-2 top-2" />
                  </div>
                </div>

                <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
                  {(data?.numberPurchases || [])
                    .filter((p) => {
                      if (!wdPurchaseSearch.trim()) return true;
                      const q = wdPurchaseSearch.toLowerCase();
                      return (
                        p.cardTitle.toLowerCase().includes(q) ||
                        p.username.toLowerCase().includes(q) ||
                        p.email.toLowerCase().includes(q) ||
                        String(p.number).includes(q)
                      );
                    })
                    .slice(0, 100)
                    .map((p) => {
                      const commFee = p.platformFeeNgn ?? Number((p.amountPaidNgn * 0.1).toFixed(2));
                      return (
                        <div
                          key={p.id}
                          className="p-2.5 rounded-xl bg-[#181D29] border border-[#232A3B] flex items-center justify-between text-[11px] gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-200 truncate">
                              {p.cardTitle} · Round #{p.roundNumber} · <span className="text-amber-400 font-mono">Number #{p.number} {p.symbol}</span>
                            </p>
                            <p className="text-[10px] text-slate-400 truncate">
                              Buyer: @{p.username} ({p.email || p.userId}) · {new Date(p.purchasedAt).toLocaleString()}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="font-bold text-amber-300 font-mono block">
                              +₦{p.amountPaidNgn.toLocaleString()}
                            </span>
                            <span className="text-[9px] text-emerald-400 font-mono block">
                              Fee: +₦{commFee.toLocaleString()}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  {(!data?.numberPurchases || data.numberPurchases.length === 0) && (
                    <p className="text-[11px] text-slate-400 text-center py-4">No number purchases recorded yet.</p>
                  )}
                </div>
              </div>

              {/* Withdrawal History Table */}
              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
                <h3 className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  <span>📋</span> Withdrawal History & Audit
                </h3>
                <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
                  {(data?.withdrawals || []).length === 0 ? (
                    <p className="text-[11px] text-slate-400 text-center py-3">No withdrawals recorded yet.</p>
                  ) : (
                    (data?.withdrawals || []).map((w) => (
                      <div key={w.id} className="p-2.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-[11px] flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-amber-300">
                            ₦{w.amountNgn.toLocaleString()} · {w.bankCode.startsWith('crypto:') ? w.bankCode.replace('crypto:', '') : `Bank ${w.bankCode}`}
                          </p>
                          <p className="text-[10px] text-slate-400 truncate">
                            {w.accountNumber} · {w.reference}
                          </p>
                          <p className="text-[9px] text-slate-500 font-mono">{new Date(w.createdAt).toLocaleString()}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${w.status === 'paid' ? 'bg-emerald-500/20 text-emerald-300' : w.status === 'processing' ? 'bg-sky-500/20 text-sky-300' : 'bg-amber-500/20 text-amber-300'}`}>
                            {w.status}
                          </span>
                          {w.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => void handleUpdateWithdrawalStatus(w.id, 'paid')}
                              className="px-2 py-1 rounded bg-emerald-500 text-slate-950 text-[10px] font-bold hover:bg-emerald-400 transition-colors"
                            >
                              Mark Paid
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* REVENUE SPLITS */}
          {tab === 'splits' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-amber-400">
                      Card Revenue Splits (Winner + Platform + Owner + Ads)
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Configure how each card divides ticket sales between the Winner Prize Pool, Platform Hosting Fee, and Owner Profit Share.
                    </p>
                  </div>
                </div>
                <div className="space-y-2.5">
                  {cards.map((c) => {
                    const existingSplit = (data?.revenueSplits || []).find((s) => s.cardId === c.id);
                    const defaultCommPct = String(
                      existingSplit
                        ? existingSplit.platformCommissionBps / 100
                        : c.financialBreakdown?.platformSharePercent ?? c.commissionPercent ?? 10
                    );
                    const defaultOwnerPct = String(
                      existingSplit
                        ? existingSplit.ownerBps / 100
                        : c.financialBreakdown?.ownerSharePercent ??
                            (typeof c.financialBreakdown?.ownerBps === 'number'
                              ? c.financialBreakdown.ownerBps / 100
                              : 0)
                    );
                    const defaultAdPct = String(
                      existingSplit
                        ? existingSplit.adRevenueBps / 100
                        : typeof c.financialBreakdown?.adRevenueBps === 'number'
                          ? c.financialBreakdown.adRevenueBps / 100
                          : 100
                    );
                    const draft = splitDrafts[c.id] || {
                      payoutMode: c.financialBreakdown?.payoutMode || c.payoutMode || 'commission_percent',
                      commissionPct: defaultCommPct,
                      ownerPct: defaultOwnerPct,
                      adRevenuePct: defaultAdPct,
                      winnerPayoutNgn: String(c.financialBreakdown?.winnerPayoutNgn ?? c.prizePoolNgn ?? ''),
                    };
                    const setDraft = (patch: Partial<typeof draft>) =>
                      setSplitDrafts((prev) => ({
                        ...prev,
                        [c.id]: { ...draft, ...patch },
                      }));
                    const live = computeLiveCardBreakdown({
                      totalSlots: c.totalSlots,
                      priceNgn: c.entryPriceNgn,
                      payoutMode: draft.payoutMode,
                      commissionPct: Number(draft.commissionPct) || 0,
                      ownerPct: Number(draft.ownerPct) || 0,
                      fixedWinnerPayoutNgn: Number(draft.winnerPayoutNgn) || 0,
                    });
                    return (
                      <div key={c.id} className="p-3 rounded-xl bg-[#181D29] border border-[#232A3B] space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-slate-100 block truncate">
                              #{c.cardNumber} {c.emoji} {c.title}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {c.totalSlots.toLocaleString()} numbers × ₦{c.entryPriceNgn.toLocaleString()} = ₦{live.totalCollectedNgn.toLocaleString()} full round
                            </span>
                          </div>
                          <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-mono shrink-0">
                            Platform {live.effectiveCommissionPct}% · Owner {live.effectiveOwnerPct}%
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-0.5">Payout Rule</label>
                            <select
                              value={draft.payoutMode}
                              onChange={(e) => setDraft({ payoutMode: e.target.value as PayoutMode })}
                              className="w-full min-h-[32px] px-2 rounded bg-[#11151E] border border-[#232A3B] text-[11px]"
                            >
                              <option value="commission_percent">% Commission</option>
                              <option value="fixed_payout">Fixed Winner ₦</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-0.5">
                              {draft.payoutMode === 'fixed_payout' ? 'Winner Pool (₦)' : 'Platform Hosting %'}
                            </label>
                            {draft.payoutMode === 'fixed_payout' ? (
                              <input
                                type="number"
                                min={0}
                                value={draft.winnerPayoutNgn}
                                onChange={(e) => setDraft({ winnerPayoutNgn: e.target.value })}
                                className="w-full min-h-[32px] px-2 rounded bg-[#11151E] border border-[#232A3B] text-xs font-mono"
                              />
                            ) : (
                              <input
                                type="number"
                                min={0}
                                max={95}
                                step="0.5"
                                value={draft.commissionPct}
                                onChange={(e) => setDraft({ commissionPct: e.target.value })}
                                className="w-full min-h-[32px] px-2 rounded bg-[#11151E] border border-[#232A3B] text-xs font-mono"
                              />
                            )}
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-0.5">Owner Share %</label>
                            <input
                              type="number"
                              min={0}
                              max={95}
                              step="0.5"
                              value={draft.ownerPct}
                              onChange={(e) => setDraft({ ownerPct: e.target.value })}
                              className="w-full min-h-[32px] px-2 rounded bg-[#11151E] border border-[#232A3B] text-xs font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-0.5">Ad Revenue %</label>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="1"
                              value={draft.adRevenuePct}
                              onChange={(e) => setDraft({ adRevenuePct: e.target.value })}
                              className="w-full min-h-[32px] px-2 rounded bg-[#11151E] border border-[#232A3B] text-xs font-mono"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-[10px]">
                          <div className="p-2 rounded-lg bg-[#11151E] border border-emerald-500/30">
                            <span className="text-slate-400 block">Winner Payout</span>
                            <span className="font-bold text-emerald-300 font-mono">
                              ₦{live.winnerPayoutNgn.toLocaleString()}
                            </span>
                          </div>
                          <div className="p-2 rounded-lg bg-[#11151E] border border-amber-500/30">
                            <span className="text-slate-400 block">Platform Share</span>
                            <span className="font-bold text-amber-300 font-mono">
                              ₦{live.platformShareNgn.toLocaleString()}
                            </span>
                          </div>
                          <div className="p-2 rounded-lg bg-[#11151E] border border-sky-500/30">
                            <span className="text-slate-400 block">Owner Share</span>
                            <span className="font-bold text-sky-300 font-mono">
                              ₦{live.ownerShareNgn.toLocaleString()}
                            </span>
                          </div>
                        </div>

                        {hasPerm('manage_pricing') && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateSplits(c.id, {
                                payoutMode: draft.payoutMode,
                                commissionBps: Math.round(Math.max(0, Math.min(95, Number(draft.commissionPct) || 0)) * 100),
                                ownerBps: Math.round(Math.max(0, Math.min(95, Number(draft.ownerPct) || 0)) * 100),
                                adRevenueBps: Math.round(Math.max(0, Math.min(100, Number(draft.adRevenuePct) || 100)) * 100),
                                ...(draft.payoutMode === 'fixed_payout'
                                  ? { winnerPayoutNgn: Math.max(0, Number(draft.winnerPayoutNgn) || 0) }
                                  : {}),
                              })
                            }
                            className="w-full min-h-[34px] rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
                          >
                            Save Split Rule
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ADS MANAGER */}
          {tab === 'ads' && (
            <div className="space-y-3">
              {/* Ad Earnings Summary & Revenue Share Config */}
              <div className="grid grid-cols-3 gap-2">
                <div className="p-3 rounded-xl bg-[#11151E] border border-[#232A3B]">
                  <p className="text-[10px] text-slate-400">Total Ad Revenue</p>
                  <p className="text-sm font-extrabold text-white font-mono">
                    ₦{(data?.earningsSummary?.adEarningsNgn ?? 0).toLocaleString()}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#11151E] border border-emerald-500/30">
                  <p className="text-[10px] text-slate-400">Owner Ad Share</p>
                  <p className="text-sm font-extrabold text-emerald-300 font-mono">
                    ₦{(data?.earningsSummary?.ownerAdEarningsNgn ?? 0).toLocaleString()}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#11151E] border border-amber-500/30">
                  <p className="text-[10px] text-slate-400">Platform Ad Share</p>
                  <p className="text-sm font-extrabold text-amber-300 font-mono">
                    ₦{(data?.earningsSummary?.platformAdEarningsNgn ?? 0).toLocaleString()}
                  </p>
                </div>
              </div>

              {isOwner && (
                <form
                  onSubmit={handleSaveAdRevenueConfig}
                  className="p-3.5 rounded-2xl bg-[#11151E] border border-sky-500/30 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-sky-300">Ad Revenue Share Configuration</h3>
                    <span className="text-[10px] text-slate-400">
                      Owner {Math.max(0, Math.min(100, Number(adOwnerSharePct) || 70))}% · Platform{' '}
                      {Math.max(0, 100 - Math.max(0, Math.min(100, Number(adOwnerSharePct) || 70)))}%
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">Owner Ad Share %</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={adOwnerSharePct}
                        onChange={(e) => setAdOwnerSharePct(e.target.value)}
                        className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">Est. CPM (₦)</label>
                      <input
                        type="number"
                        min={0}
                        value={adEstimatedCpm}
                        onChange={(e) => setAdEstimatedCpm(e.target.value)}
                        className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">Est. CPC (₦)</label>
                      <input
                        type="number"
                        min={0}
                        value={adEstimatedCpc}
                        onChange={(e) => setAdEstimatedCpc(e.target.value)}
                        className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Ad Placement Rules</label>
                    <input
                      value={adPlacementRules}
                      onChange={(e) => setAdPlacementRules(e.target.value)}
                      className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingAdConfig}
                    className="w-full min-h-[34px] rounded-xl bg-sky-500 text-slate-950 text-xs font-bold disabled:opacity-50"
                  >
                    {savingAdConfig ? 'Saving Ad Split...' : 'Save Ad Revenue Share Rules'}
                  </button>
                </form>
              )}

              <form onSubmit={handleCreateAd} className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2.5">
                <h3 className="text-xs font-bold text-amber-400">Upload / Add New Sponsored Ad</h3>
                <div className="grid grid-cols-2 gap-2">
                  <div className="col-span-2">
                    <label className="block text-[10px] text-slate-400 mb-1">Ad Title</label>
                    <input
                      required
                      value={adTitle}
                      onChange={(e) => setAdTitle(e.target.value)}
                      placeholder="e.g. Nyvora Partner Campaign"
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Media Type</label>
                    <select
                      value={adMediaType}
                      onChange={(e) => setAdMediaType(e.target.value as typeof adMediaType)}
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    >
                      <option value="banner">Banner</option>
                      <option value="interstitial">Interstitial</option>
                      <option value="sponsored_card">Sponsored Card</option>
                      <option value="native">Native</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Network Type</label>
                    <select
                      value={adNetworkType}
                      onChange={(e) => setAdNetworkType(e.target.value as typeof adNetworkType)}
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    >
                      <option value="direct">Direct Partner</option>
                      <option value="adsense">Google AdSense</option>
                      <option value="admob">AdMob</option>
                      <option value="sponsor">Sponsor</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Initial Revenue (₦)</label>
                    <input
                      type="number"
                      min={0}
                      value={adRevenueInput}
                      onChange={(e) => setAdRevenueInput(e.target.value)}
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Media URL</label>
                    <input
                      required
                      value={adMediaUrl}
                      onChange={(e) => setAdMediaUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[10px] text-slate-400 mb-1">Destination URL / Link</label>
                    <input
                      required
                      value={adDestinationUrl}
                      onChange={(e) => setAdDestinationUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submittingAd}
                  className="w-full min-h-[38px] rounded-xl bg-amber-500 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {submittingAd ? 'Publishing...' : 'Publish Sponsored Ad'}
                </button>
              </form>

              {/* Active Ads List */}
              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
                <h3 className="text-xs font-bold text-slate-200">Active Ads & Performance</h3>
                <div className="space-y-1.5 max-h-52 overflow-y-auto">
                  {(data?.ads || []).length === 0 ? (
                    <p className="text-[11px] text-slate-400 text-center py-3">No active ads published.</p>
                  ) : (
                    (data?.ads || []).map((ad) => (
                      <div key={ad.id} className="p-2.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-[11px] flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-100 truncate">{ad.title}</p>
                          <p className="text-[10px] text-slate-400">
                            {ad.mediaType} · {ad.networkType} · Imp: {ad.impressions} · Clicks: {ad.clicks} · Rev: ₦{ad.revenueNgn.toLocaleString()}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleArchiveAd(ad.id)}
                          className="px-2.5 py-1 rounded bg-[#11151E] border border-[#232A3B] text-[10px] font-bold text-amber-300 shrink-0"
                        >
                          {ad.status === 'archived' ? 'Unarchive' : 'Archive'}
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* User Profile Submissions Moderation Queue */}
              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
                <h3 className="text-xs font-bold text-slate-200">
                  User Ad Submissions Moderation Queue ({(data?.adSubmissions || []).length})
                </h3>
                <div className="space-y-1.5 max-h-52 overflow-y-auto">
                  {(data?.adSubmissions || []).length === 0 ? (
                    <p className="text-[11px] text-slate-400 text-center py-3">No pending ad submissions from users.</p>
                  ) : (
                    (data?.adSubmissions || []).map((sub) => (
                      <div key={sub.id} className="p-2.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-[11px] space-y-2">
                        <div className="flex items-center justify-between">
                          <p className="font-bold text-slate-100">{sub.title} <span className="text-[10px] text-slate-400">by {sub.username}</span></p>
                          <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${sub.status === 'approved' ? 'bg-emerald-500/20 text-emerald-300' : sub.status === 'rejected' ? 'bg-red-500/20 text-red-300' : 'bg-amber-500/20 text-amber-300'}`}>
                            {sub.status}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400 truncate">URL: {sub.destinationUrl}</p>
                        {sub.status === 'pending' && (
                          <div className="flex items-center gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() => void handleModerateSubmission(sub.id, 'approve')}
                              className="flex-1 py-1 rounded bg-emerald-500 text-slate-950 text-[10px] font-bold"
                            >
                              Approve & Go Live
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleModerateSubmission(sub.id, 'reject', 'Does not meet platform guidelines')}
                              className="flex-1 py-1 rounded bg-red-500/20 border border-red-500/40 text-red-300 text-[10px] font-bold"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ANNOUNCEMENTS TAB */}
          {tab === 'announcements' && (
            <div className="space-y-3">
              <form
                onSubmit={handleSaveAnnouncement}
                className="p-3.5 rounded-2xl bg-[#11151E] border border-amber-500/40 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                    <Megaphone className="w-3.5 h-3.5" />
                    {annEditingId ? 'Edit Announcement' : 'Broadcast Real-Time Announcement'}
                  </h3>
                  {annEditingId && (
                    <button
                      type="button"
                      onClick={resetAnnouncementForm}
                      className="text-[10px] font-bold text-slate-400 hover:text-white"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Headline Title</label>
                  <input
                    required
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="e.g. Scheduled Maintenance or New Lexus Card Live"
                    className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Announcement Message</label>
                  <textarea
                    required
                    rows={3}
                    value={annBody}
                    onChange={(e) => setAnnBody(e.target.value)}
                    placeholder="Write clear, helpful details for users..."
                    className="w-full p-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Priority</label>
                    <select
                      value={annPriority}
                      onChange={(e) => setAnnPriority(e.target.value as 'normal' | 'important' | 'urgent')}
                      className="w-full min-h-[36px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    >
                      <option value="normal">Normal</option>
                      <option value="important">Important</option>
                      <option value="urgent">Urgent (Live Popup + Alert)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Target Audience</label>
                    <select
                      value={annAudience}
                      onChange={(e) =>
                        setAnnAudience(e.target.value as 'all' | 'players' | 'verified_players' | 'staff')
                      }
                      className="w-full min-h-[36px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    >
                      <option value="all">All Users</option>
                      <option value="players">Players</option>
                      <option value="verified_players">Verified Players</option>
                      <option value="staff">Staff Only</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">
                    Schedule Publish Time (Optional — leave empty to publish immediately)
                  </label>
                  <input
                    type="datetime-local"
                    value={annScheduledAt}
                    onChange={(e) => setAnnScheduledAt(e.target.value)}
                    className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <label className="flex items-center justify-between p-2 rounded-lg bg-[#181D29] border border-[#232A3B] cursor-pointer">
                    <span className="text-slate-200">Pin to Top</span>
                    <input
                      type="checkbox"
                      checked={annPinned}
                      onChange={(e) => setAnnPinned(e.target.checked)}
                      className="accent-amber-500 w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between p-2 rounded-lg bg-[#181D29] border border-[#232A3B] cursor-pointer">
                    <span className="text-slate-200">Real-Time Push</span>
                    <input
                      type="checkbox"
                      checked={annSendPush}
                      onChange={(e) => setAnnSendPush(e.target.checked)}
                      className="accent-amber-500 w-4 h-4"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={annSaving}
                  className="w-full min-h-[38px] rounded-xl bg-amber-500 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Megaphone className="w-3.5 h-3.5" />
                  {annSaving
                    ? 'Saving...'
                    : annEditingId
                      ? 'Save Announcement Changes'
                      : annScheduledAt
                        ? 'Schedule Announcement'
                        : 'Publish Announcement Live'}
                </button>
              </form>

              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
                <h3 className="text-xs font-bold text-slate-200">
                  All Announcements ({(data?.announcements || []).length})
                </h3>
                {(data?.announcements || []).length === 0 ? (
                  <p className="text-[11px] text-slate-400 text-center py-4">
                    No announcements created yet.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-96 overflow-y-auto pr-0.5">
                    {(data?.announcements || []).map((ann: AnnouncementItem) => {
                      const annId = ann.announcementId || ann.id;
                      const isUrgent = ann.priority === 'urgent';
                      const isImportant = ann.priority === 'important';
                      return (
                        <div
                          key={annId}
                          className={`p-3 rounded-xl bg-[#181D29] border space-y-2 ${
                            isUrgent
                              ? 'border-red-500/45'
                              : ann.pinned
                                ? 'border-amber-500/45'
                                : 'border-[#232A3B]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                                    isUrgent
                                      ? 'bg-red-500 text-white'
                                      : isImportant
                                        ? 'bg-amber-500 text-slate-950'
                                        : 'bg-[#11151E] text-slate-300'
                                  }`}
                                >
                                  {ann.priority}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-[#11151E] text-[9px] font-bold uppercase text-sky-300">
                                  {ann.audience}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                    ann.status === 'published'
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : ann.status === 'scheduled'
                                        ? 'bg-amber-500/20 text-amber-300'
                                        : 'bg-slate-700 text-slate-300'
                                  }`}
                                >
                                  {ann.status}
                                </span>
                                {ann.pinned && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold uppercase">
                                    Pinned
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-bold text-white">{ann.title}</p>
                            </div>
                          </div>
                          <p className="text-[11px] text-slate-300 whitespace-pre-wrap">{ann.body}</p>
                          <p className="text-[10px] text-slate-500">
                            {ann.status === 'scheduled' && ann.scheduledAt
                              ? `Scheduled: ${new Date(ann.scheduledAt).toLocaleString()}`
                              : `Updated: ${new Date(ann.updatedAt || ann.createdAt).toLocaleString()}`}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#232A3B]">
                            <button
                              type="button"
                              disabled={annSaving}
                              onClick={() => void handlePinAnnouncement(annId, !ann.pinned)}
                              className="px-2 py-1 rounded bg-[#11151E] text-[10px] font-bold text-amber-300 flex items-center gap-1"
                            >
                              <Pin className="w-3 h-3" />
                              {ann.pinned ? 'Unpin' : 'Pin'}
                            </button>
                            {ann.status !== 'published' && (
                              <button
                                type="button"
                                disabled={annSaving}
                                onClick={() => void handlePublishAnnouncement(annId)}
                                className="px-2 py-1 rounded bg-emerald-500 text-slate-950 text-[10px] font-bold"
                              >
                                Publish Now
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setAnnEditingId(annId);
                                setAnnTitle(ann.title);
                                setAnnBody(ann.body);
                                setAnnPriority(
                                  ann.priority === 'urgent'
                                    ? 'urgent'
                                    : ann.priority === 'important'
                                      ? 'important'
                                      : 'normal'
                                );
                                setAnnAudience(
                                  (['all', 'players', 'verified_players', 'staff'].includes(ann.audience)
                                    ? ann.audience
                                    : 'all') as 'all' | 'players' | 'verified_players' | 'staff'
                                );
                                setAnnPinned(Boolean(ann.pinned));
                                setAnnSendPush(ann.sendPush ?? true);
                                setAnnScheduledAt(
                                  ann.scheduledAt ? new Date(ann.scheduledAt).toISOString().slice(0, 16) : ''
                                );
                              }}
                              className="px-2 py-1 rounded bg-[#11151E] text-[10px] font-bold text-sky-300"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={annSaving}
                              onClick={() => void handleArchiveAnnouncement(annId)}
                              className="px-2 py-1 rounded bg-[#11151E] text-[10px] font-bold text-slate-300"
                            >
                              {ann.status === 'archived' ? 'Restore' : 'Archive'}
                            </button>
                            <button
                              type="button"
                              disabled={annSaving}
                              onClick={() => void handleDeleteAnnouncement(annId)}
                              className="px-2 py-1 rounded bg-red-500/15 text-[10px] font-bold text-red-300 flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              Delete
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* DAILY NYVORA POSTS (AI & MANUAL) */}
              <div className="p-3.5 rounded-2xl bg-[#11151E] border border-sky-500/35 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="text-xs font-bold text-sky-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      Daily Nyvora Posts ({(data?.dailyPosts || []).length})
                    </h3>
                    <p className="text-[10px] text-slate-400">
                      Generate AI drafts or write manual daily updates. Automated daily cron requires Firebase Cloud Scheduler (Blaze).
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={dpAiBusy || dpSaving}
                    onClick={() => void handleGenerateDailyPostAi()}
                    className="px-2.5 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-[11px] font-extrabold flex items-center gap-1 disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3" />
                    {dpAiBusy ? 'Generating...' : 'Generate AI Draft'}
                  </button>
                </div>

                <form onSubmit={handleSaveDailyPost} className="space-y-2 pt-1 border-t border-[#232A3B]">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-200">
                      {dpEditingId ? 'Edit Daily Post' : 'Create & Publish Manual Post'}
                    </span>
                    {dpEditingId && (
                      <button
                        type="button"
                        onClick={resetDailyPostForm}
                        className="text-[10px] font-bold text-slate-400 hover:text-white"
                      >
                        Cancel Edit
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      required
                      value={dpTitle}
                      onChange={(e) => setDpTitle(e.target.value)}
                      placeholder="Daily post headline"
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    />
                    <select
                      value={dpPostType}
                      onChange={(e) => setDpPostType(e.target.value)}
                      className="min-h-[34px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                    >
                      <option value="daily_update">Daily Update</option>
                      <option value="featured_card">Featured Card</option>
                      <option value="winner_highlight">Winner Highlight</option>
                      <option value="reminder">Reminder</option>
                      <option value="promo">Promo</option>
                    </select>
                  </div>
                  <textarea
                    required
                    rows={2}
                    value={dpContent}
                    onChange={(e) => setDpContent(e.target.value)}
                    placeholder="Write daily post message for players..."
                    className="w-full p-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                  />
                  <button
                    type="submit"
                    disabled={dpSaving}
                    className="w-full min-h-[36px] rounded-xl bg-sky-500 text-slate-950 font-bold text-xs disabled:opacity-50"
                  >
                    {dpSaving ? 'Saving...' : dpEditingId ? 'Save Post Changes' : 'Publish Daily Post'}
                  </button>
                </form>

                {(data?.dailyPosts || []).length === 0 ? (
                  <p className="text-[11px] text-slate-500 text-center py-3">
                    No daily posts created yet.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
                    {(data?.dailyPosts || []).map((post: DailyPostItem) => {
                      const pId = post.postId || post.id;
                      return (
                        <div
                          key={pId}
                          className="p-2.5 rounded-xl bg-[#181D29] border border-[#232A3B] space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-bold text-white truncate">{post.title}</p>
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="px-1.5 py-0.5 rounded bg-[#11151E] text-sky-300 text-[9px] font-bold uppercase">
                                {String(post.postType || 'update').replace(/_/g, ' ')}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                  post.status === 'published'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : post.status === 'archived'
                                      ? 'bg-slate-700 text-slate-300'
                                      : 'bg-amber-500/20 text-amber-300'
                                }`}
                              >
                                {post.status}
                              </span>
                            </div>
                          </div>
                          <p className="text-[11px] text-slate-300 whitespace-pre-wrap">{post.content}</p>
                          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#232A3B]">
                            {post.status !== 'published' && (
                              <button
                                type="button"
                                disabled={dpSaving}
                                onClick={() => void handleDailyPostStatus(pId, 'published')}
                                className="px-2 py-1 rounded bg-emerald-500 text-slate-950 text-[10px] font-bold"
                              >
                                Approve & Publish
                              </button>
                            )}
                            {post.status === 'published' && (
                              <button
                                type="button"
                                disabled={dpSaving}
                                onClick={() => void handleDailyPostStatus(pId, 'archived')}
                                className="px-2 py-1 rounded bg-[#11151E] text-slate-300 text-[10px] font-bold"
                              >
                                Disable
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setDpEditingId(pId);
                                setDpTitle(post.title);
                                setDpContent(post.content);
                                setDpPostType(post.postType || 'daily_update');
                              }}
                              className="px-2 py-1 rounded bg-[#11151E] text-sky-300 text-[10px] font-bold"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={dpSaving}
                              onClick={() => void handleDeleteDailyPost(pId)}
                              className="px-2 py-1 rounded bg-red-500/15 text-red-300 text-[10px] font-bold"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STAFF & WORKERS HUB (OWNER ONLY) */}
          {tab === 'staff' && isOwner && (
            <div className="space-y-3">
              {/* Sub-Navigation */}
              <div className="flex items-center gap-1 overflow-x-auto pb-1 no-scrollbar">
                {(
                  [
                    { id: 'roster', label: `Roster (${(data?.staffMembers || []).length})`, icon: Users },
                    { id: 'invite', label: 'Invite Worker', icon: UserPlus },
                    {
                      id: 'approvals',
                      label: `Approvals (${(data?.staffInvitations || []).filter((i) => i.status === 'accepted' || i.status === 'pending').length + (data?.staffLoginRequests || []).filter((r) => r.status === 'pending').length})`,
                      icon: UserCheck,
                    },
                    {
                      id: 'kyc_payout',
                      label: `KYC & Payout (${(data?.staffVerifications || []).filter((v) => v.status === 'verification_pending' || v.status === 'needs_review').length + (data?.staffPayoutAccounts || []).filter((p) => p.status === 'pending_review').length})`,
                      icon: BadgeCheck,
                    },
                    { id: 'payroll', label: 'Payroll', icon: DollarSign },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setStaffSubTab(sub.id)}
                    className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 shrink-0 border ${
                      staffSubTab === sub.id
                        ? 'bg-amber-500 text-slate-950 border-amber-500'
                        : 'bg-[#11151E] text-slate-300 border-[#232A3B]'
                    }`}
                  >
                    <sub.icon className="w-3 h-3" />
                    {sub.label}
                  </button>
                ))}
              </div>

              {/* Photo Zoom Preview Modal */}
              {previewPhotoUrl && (
                <div
                  onClick={() => setPreviewPhotoUrl(null)}
                  className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
                >
                  <div className="max-w-md w-full bg-[#11151E] border border-[#232A3B] rounded-2xl p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-200">Verification Document Preview</span>
                      <button
                        type="button"
                        onClick={() => setPreviewPhotoUrl(null)}
                        className="text-xs text-slate-400"
                      >
                        Close
                      </button>
                    </div>
                    <img src={previewPhotoUrl} alt="KYC document" className="w-full max-h-[65vh] object-contain rounded-xl" />
                  </div>
                </div>
              )}

              {/* SUB-TAB 1: ROSTER & LIVE STATUS */}
              {staffSubTab === 'roster' && (
                <div className="space-y-3">
                  {/* Live Team Stats */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="p-2.5 rounded-xl bg-[#11151E] border border-[#232A3B]">
                      <p className="text-[10px] text-slate-400">Online Now</p>
                      <p className="text-base font-extrabold text-emerald-400 tabular-nums">
                        {(data?.staffPresence || []).filter((p) => p.status === 'online').length}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#11151E] border border-[#232A3B]">
                      <p className="text-[10px] text-slate-400">KYC Verified</p>
                      <p className="text-base font-extrabold text-sky-400 tabular-nums">
                        {(data?.staffMembers || []).filter((m) => m.verificationStatus === 'verified').length} / {(data?.staffMembers || []).length}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#11151E] border border-[#232A3B]">
                      <p className="text-[10px] text-slate-400">Monthly Payroll</p>
                      <p className="text-xs font-extrabold text-amber-300 tabular-nums font-mono mt-1">
                        ₦{(data?.staffMembers || []).filter((m) => m.status === 'active').reduce((s, m) => s + Number(m.salaryNgn || 0), 0).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {/* Staff Directory */}
                  <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold text-slate-200">
                        Staff Roster, Live Presence &amp; Controls ({(data?.staffMembers || []).length})
                      </h3>
                      <button
                        type="button"
                        onClick={() => setStaffSubTab('invite')}
                        className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 text-[10px] font-bold flex items-center gap-1"
                      >
                        <UserPlus className="w-3 h-3" />
                        Invite New
                      </button>
                    </div>

                    {(data?.staffMembers || []).length === 0 ? (
                      <p className="text-[11px] text-slate-400 text-center py-4">
                        No staff members added yet. Use “Invite Worker” to onboard your team privately.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {(data?.staffMembers || []).map((member: StaffMemberItem) => {
                          const stfId = member.staffId || member.id;
                          const isEditing = editingStaffId === stfId;
                          const isEditingSalary = salaryEditStaffId === stfId;
                          const isAssigningTask = taskTargetStaffId === stfId;
                          const isIssuingWarning = warnTargetStaffId === stfId;
                          const presence = (data?.staffPresence || []).find(
                            (p) =>
                              (member.userId && p.userId === member.userId) ||
                              p.email.toLowerCase() === member.email.toLowerCase()
                          );
                          const memberTasks = (data?.staffTasks || []).filter(
                            (t) =>
                              (member.userId && t.assignedToUserId === member.userId) ||
                              t.assignedToEmail.toLowerCase() === member.email.toLowerCase()
                          );
                          const tpl = getStaffRoleTemplate(member.role);

                          return (
                            <div
                              key={stfId}
                              className={`p-3 rounded-xl bg-[#181D29] border space-y-2 ${
                                member.status === 'disabled' || member.status === 'suspended'
                                  ? 'border-red-500/40 opacity-85'
                                  : 'border-[#232A3B]'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <p className="text-xs font-bold text-white truncate">
                                      {member.fullName || member.username}
                                    </p>
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                                        presence?.status === 'online'
                                          ? 'bg-emerald-500/20 text-emerald-300'
                                          : presence?.status === 'away'
                                            ? 'bg-amber-500/20 text-amber-300'
                                            : 'bg-slate-700/60 text-slate-400'
                                      }`}
                                    >
                                      ● {presence?.status || 'offline'}
                                    </span>
                                  </div>
                                  <p className="text-[10px] text-slate-400 truncate">{member.email}</p>
                                  <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-extrabold uppercase">
                                      {tpl.label}
                                    </span>
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                                        member.status === 'active'
                                          ? 'bg-emerald-500/20 text-emerald-300'
                                          : member.status === 'pending'
                                            ? 'bg-sky-500/20 text-sky-300'
                                            : 'bg-red-500/20 text-red-300'
                                      }`}
                                    >
                                      {member.status}
                                    </span>
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                        member.verificationStatus === 'verified'
                                          ? 'bg-emerald-500/15 text-emerald-300'
                                          : 'bg-amber-500/15 text-amber-300'
                                      }`}
                                    >
                                      KYC: {(member.verificationStatus || 'pending').replace(/_/g, ' ')}
                                    </span>
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                        member.payoutStatus === 'approved'
                                          ? 'bg-emerald-500/15 text-emerald-300'
                                          : 'bg-slate-800 text-slate-300'
                                      }`}
                                    >
                                      Payout: {(member.payoutStatus || 'not_submitted').replace(/_/g, ' ')}
                                    </span>
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  <p className="text-xs font-extrabold text-amber-300 font-mono">
                                    {member.salaryCurrency || 'NGN'} {Number(member.salaryNgn || 0).toLocaleString()}
                                  </p>
                                  <p className="text-[9px] text-slate-400">{member.paydayRule || '28th monthly'}</p>
                                </div>
                              </div>

                              <div className="text-[10px] text-slate-400 flex flex-wrap gap-x-3 gap-y-0.5">
                                {member.workSchedule && <span>🕒 {member.workSchedule}</span>}
                                {presence?.lastActiveAt && (
                                  <span>Last active: {new Date(presence.lastActiveAt).toLocaleString()}</span>
                                )}
                                {presence?.currentTaskOrPage && <span>Active view: {presence.currentTaskOrPage}</span>}
                                <span>
                                  Terms: {member.conditionsAccepted ? '✅ Accepted' : '⏳ Pending'}
                                </span>
                                {memberTasks.length > 0 && (
                                  <span>
                                    Tasks: {memberTasks.filter((t) => t.status === 'completed').length}/{memberTasks.length} done
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap gap-1">
                                {member.permissions.map((p) => (
                                  <span
                                    key={p}
                                    className="px-1.5 py-0.5 rounded bg-[#11151E] border border-[#232A3B] text-[9px] text-slate-300"
                                  >
                                    {p.replace(/_/g, ' ')}
                                  </span>
                                ))}
                              </div>

                              {/* Inline Role & Permissions Editor */}
                              {isEditing && (
                                <div className="p-2.5 rounded-xl bg-[#0D1017] border border-sky-500/40 space-y-2">
                                  <div className="grid grid-cols-2 gap-1.5">
                                    <select
                                      value={editStaffRole}
                                      onChange={(e) => {
                                        const nr = e.target.value as Exclude<StaffRole, 'owner'>;
                                        setEditStaffRole(nr);
                                        setEditStaffPermissions(ROLE_DEFAULT_PERMISSIONS_MAP[nr] || ['view_overview']);
                                      }}
                                      className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                                    >
                                      {ASSIGNABLE_STAFF_ROLES.map((r) => (
                                        <option key={r.role} value={r.role}>
                                          {r.label}
                                        </option>
                                      ))}
                                    </select>
                                    <input
                                      type="password"
                                      value={editStaffPassword}
                                      onChange={(e) => setEditStaffPassword(e.target.value)}
                                      placeholder="Reset password (optional)"
                                      className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                                    />
                                  </div>
                                  <div className="grid grid-cols-2 gap-1">
                                    {DELEGATABLE_PERMISSION_LABELS.map((perm) => (
                                      <label
                                        key={perm.key}
                                        className="flex items-center gap-1.5 text-[10px] text-slate-200 cursor-pointer"
                                      >
                                        <input
                                          type="checkbox"
                                          checked={editStaffPermissions.includes(perm.key)}
                                          disabled={perm.key === 'view_overview'}
                                          onChange={(e) => {
                                            setEditStaffPermissions((prev) =>
                                              e.target.checked
                                                ? Array.from(new Set([...prev, perm.key]))
                                                : prev.filter((x) => x !== perm.key)
                                            );
                                          }}
                                          className="accent-sky-400"
                                        />
                                        <span className="truncate">{perm.label}</span>
                                      </label>
                                    ))}
                                  </div>
                                  <div className="flex gap-1.5">
                                    <button
                                      type="button"
                                      disabled={staffSaving}
                                      onClick={() => void handleSaveStaffEdit(stfId)}
                                      className="flex-1 min-h-[32px] rounded-lg bg-sky-500 text-slate-950 text-[10px] font-bold"
                                    >
                                      Save Role &amp; Permissions
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingStaffId(null);
                                        setEditStaffPassword('');
                                      }}
                                      className="px-3 min-h-[32px] rounded-lg bg-[#181D29] text-slate-300 text-[10px] font-bold"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              )}

                              {/* Inline Salary & Schedule Editor */}
                              {isEditingSalary && (
                                <div className="p-2.5 rounded-xl bg-[#0D1017] border border-emerald-500/40 space-y-2">
                                  <p className="text-[10px] font-bold text-emerald-300">Salary &amp; Schedule Settings</p>
                                  <div className="grid grid-cols-2 gap-1.5">
                                    <input
                                      type="number"
                                      min={0}
                                      value={salaryDraftNgn}
                                      onChange={(e) => setSalaryDraftNgn(e.target.value)}
                                      placeholder="Monthly Salary"
                                      className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px] font-mono"
                                    />
                                    <select
                                      value={salaryDraftCurr}
                                      onChange={(e) => setSalaryDraftCurr(e.target.value)}
                                      className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                                    >
                                      <option value="NGN">NGN</option>
                                      <option value="USD">USD</option>
                                      <option value="GBP">GBP</option>
                                      <option value="EUR">EUR</option>
                                      <option value="GHS">GHS</option>
                                      <option value="KES">KES</option>
                                      <option value="ZAR">ZAR</option>
                                    </select>
                                    <input
                                      value={salaryDraftPayday}
                                      onChange={(e) => setSalaryDraftPayday(e.target.value)}
                                      placeholder="Payday rule"
                                      className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                                    />
                                    <select
                                      value={salaryDraftFirstMonth}
                                      onChange={(e) => setSalaryDraftFirstMonth(e.target.value as PayrollFirstMonthRule)}
                                      className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                                    >
                                      <option value="prorate">Prorate first month</option>
                                      <option value="next_cycle">Start next full cycle</option>
                                    </select>
                                  </div>
                                  <input
                                    value={salaryDraftSchedule}
                                    onChange={(e) => setSalaryDraftSchedule(e.target.value)}
                                    placeholder="Working hours / schedule"
                                    className="w-full min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                                  />
                                  <div className="flex gap-1.5">
                                    <button
                                      type="button"
                                      disabled={staffSaving}
                                      onClick={() => void handleSaveSalaryUpdate(stfId)}
                                      className="flex-1 min-h-[32px] rounded-lg bg-emerald-500 text-slate-950 text-[10px] font-bold"
                                    >
                                      Save Salary &amp; Schedule
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setSalaryEditStaffId(null)}
                                      className="px-3 min-h-[32px] rounded-lg bg-[#181D29] text-slate-300 text-[10px] font-bold"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              )}

                              {/* Inline Assign Task Form */}
                              {isAssigningTask && (
                                <form
                                  onSubmit={(e) => void handleAssignStaffTask(e, stfId)}
                                  className="p-2.5 rounded-xl bg-[#0D1017] border border-amber-500/40 space-y-2"
                                >
                                  <p className="text-[10px] font-bold text-amber-300">Assign Work Task</p>
                                  <input
                                    required
                                    value={taskTitle}
                                    onChange={(e) => setTaskTitle(e.target.value)}
                                    placeholder="Task title..."
                                    className="w-full min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                                  />
                                  <textarea
                                    rows={2}
                                    value={taskDesc}
                                    onChange={(e) => setTaskDesc(e.target.value)}
                                    placeholder="Instructions..."
                                    className="w-full p-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                                  />
                                  <div className="grid grid-cols-2 gap-1.5">
                                    <select
                                      value={taskPriority}
                                      onChange={(e) => setTaskPriority(e.target.value as typeof taskPriority)}
                                      className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                                    >
                                      <option value="low">Low Priority</option>
                                      <option value="normal">Normal Priority</option>
                                      <option value="high">High Priority</option>
                                      <option value="urgent">Urgent</option>
                                    </select>
                                    <input
                                      value={taskDeadline}
                                      onChange={(e) => setTaskDeadline(e.target.value)}
                                      placeholder="Deadline (e.g. Friday 5pm)"
                                      className="min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                                    />
                                  </div>
                                  <div className="flex gap-1.5">
                                    <button
                                      type="submit"
                                      disabled={staffSaving}
                                      className="flex-1 min-h-[32px] rounded-lg bg-amber-500 text-slate-950 text-[10px] font-bold"
                                    >
                                      Assign Task
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setTaskTargetStaffId(null)}
                                      className="px-3 min-h-[32px] rounded-lg bg-[#181D29] text-slate-300 text-[10px] font-bold"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </form>
                              )}

                              {/* Inline Warning Form */}
                              {isIssuingWarning && (
                                <form
                                  onSubmit={(e) => void handleIssueWarning(e, stfId)}
                                  className="p-2.5 rounded-xl bg-[#0D1017] border border-red-500/40 space-y-2"
                                >
                                  <p className="text-[10px] font-bold text-red-300">Issue Staff Warning / Action</p>
                                  <select
                                    value={warnSeverity}
                                    onChange={(e) => setWarnSeverity(e.target.value as StaffWarningItem['severity'])}
                                    className="w-full min-h-[32px] px-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                                  >
                                    <option value="notice">Notice</option>
                                    <option value="warning">Formal Warning</option>
                                    <option value="final_warning">Final Warning</option>
                                    <option value="suspension">Suspension (Immediate Access Revocation)</option>
                                  </select>
                                  <textarea
                                    required
                                    rows={2}
                                    value={warnReason}
                                    onChange={(e) => setWarnReason(e.target.value)}
                                    placeholder="Reason and corrective action required..."
                                    className="w-full p-2 rounded bg-[#181D29] border border-[#232A3B] text-[11px]"
                                  />
                                  <div className="flex gap-1.5">
                                    <button
                                      type="submit"
                                      disabled={staffSaving}
                                      className="flex-1 min-h-[32px] rounded-lg bg-red-500 text-white text-[10px] font-bold"
                                    >
                                      Issue Warning
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setWarnTargetStaffId(null)}
                                      className="px-3 min-h-[32px] rounded-lg bg-[#181D29] text-slate-300 text-[10px] font-bold"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </form>
                              )}

                              {/* Action Buttons */}
                              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#232A3B]">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingStaffId(isEditing ? null : stfId);
                                    setEditStaffRole(member.role === 'owner' ? 'admin' : member.role);
                                    setEditStaffPermissions(member.permissions);
                                    setEditStaffPassword('');
                                  }}
                                  className="px-2 py-1 rounded bg-[#11151E] text-[10px] font-bold text-sky-300"
                                >
                                  {isEditing ? 'Close Perms' : 'Role & Perms'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSalaryEditStaffId(isEditingSalary ? null : stfId);
                                    setSalaryDraftNgn(String(member.salaryNgn || 0));
                                    setSalaryDraftCurr(member.salaryCurrency || 'NGN');
                                    setSalaryDraftPayday(member.paydayRule || '28th of every month');
                                    setSalaryDraftFirstMonth(member.firstMonthRule || 'prorate');
                                    setSalaryDraftSchedule(member.workSchedule || tpl.defaultSchedule);
                                  }}
                                  className="px-2 py-1 rounded bg-[#11151E] text-[10px] font-bold text-emerald-300"
                                >
                                  Salary
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setTaskTargetStaffId(isAssigningTask ? null : stfId)}
                                  className="px-2 py-1 rounded bg-[#11151E] text-[10px] font-bold text-amber-300"
                                >
                                  Assign Task
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setWarnTargetStaffId(isIssuingWarning ? null : stfId)}
                                  className="px-2 py-1 rounded bg-[#11151E] text-[10px] font-bold text-orange-300"
                                >
                                  Warn
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setActivityStaffEmail(
                                      activityStaffEmail === member.email ? null : member.email
                                    )
                                  }
                                  className="px-2 py-1 rounded bg-[#11151E] text-[10px] font-bold text-indigo-300"
                                >
                                  Activity
                                </button>
                                <button
                                  type="button"
                                  disabled={staffSaving}
                                  onClick={() => void handleSuspendStaff(member, member.status !== 'suspended')}
                                  className="px-2 py-1 rounded bg-amber-500/15 text-[10px] font-bold text-amber-300"
                                >
                                  {member.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                                </button>
                                <button
                                  type="button"
                                  disabled={staffSaving}
                                  onClick={() => void handleToggleStaffStatus(member)}
                                  className={`px-2 py-1 rounded text-[10px] font-bold flex items-center gap-1 ${
                                    member.status === 'active'
                                      ? 'bg-red-500/15 text-red-300'
                                      : 'bg-emerald-500/15 text-emerald-300'
                                  }`}
                                >
                                  <UserX className="w-3 h-3" />
                                  {member.status === 'active' ? 'Disable' : 'Enable'}
                                </button>
                                <button
                                  type="button"
                                  disabled={staffSaving}
                                  onClick={() => void handleDeleteStaff(member)}
                                  className="px-2 py-1 rounded bg-red-500/15 text-[10px] font-bold text-red-300 flex items-center gap-1"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  Delete
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Staff Activity Feed (Filtered or Recent) */}
                  <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold text-indigo-300 flex items-center gap-1.5">
                        <ClipboardList className="w-3.5 h-3.5" />
                        {activityStaffEmail ? `Activity History · ${activityStaffEmail}` : 'Recent Team Activity'}
                      </h3>
                      {activityStaffEmail && (
                        <button
                          type="button"
                          onClick={() => setActivityStaffEmail(null)}
                          className="text-[10px] text-slate-400"
                        >
                          Show All
                        </button>
                      )}
                    </div>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {(data?.staffActivity || [])
                        .filter((a) => !activityStaffEmail || a.email.toLowerCase() === activityStaffEmail.toLowerCase())
                        .slice(0, 30)
                        .map((act) => (
                          <div key={act.id} className="p-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[10px] flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-bold text-indigo-300 mr-1.5">{act.actionType}</span>
                              <span className="text-slate-200">{act.summary}</span>
                              <p className="text-[9px] text-slate-400">{act.email}</p>
                            </div>
                            <span className="text-[9px] text-slate-500 shrink-0">
                              {new Date(act.createdAt).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      {(!data?.staffActivity || data.staffActivity.length === 0) && (
                        <p className="text-[11px] text-slate-400 text-center py-3">No staff activity recorded yet.</p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* SUB-TAB 2: INVITE WORKER (PRIVATE EMAIL INVITATION + ONE-TIME CREDENTIAL REVEAL) */}
              {staffSubTab === 'invite' && (
                <div className="space-y-3">
                  {oneTimeReveal && (
                    <div className="p-3.5 rounded-2xl bg-emerald-950/35 border border-emerald-500/50 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
                            <KeyRound className="w-3.5 h-3.5" />
                            One-Time Private Staff Credentials ({oneTimeReveal.email})
                          </p>
                          <p className="text-[10px] text-amber-200 mt-0.5">
                            Copy and share privately now. For security, Nyvora hashes credentials immediately and will NEVER show this password or token again.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setOneTimeReveal(null)}
                          className="text-[10px] text-slate-400"
                        >
                          Dismiss
                        </button>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#0D1017] border border-[#232A3B] space-y-1.5 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">Private Setup Link:</span>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(oneTimeReveal.setupLink);
                              showToast('Setup link copied');
                            }}
                            className="px-2 py-0.5 rounded bg-emerald-500 text-slate-950 text-[10px] font-bold flex items-center gap-1"
                          >
                            <Copy className="w-3 h-3" />
                            Copy Link
                          </button>
                        </div>
                        <p className="font-mono text-[10px] text-emerald-300 break-all">{oneTimeReveal.setupLink}</p>
                        {oneTimeReveal.tempPassword && (
                          <div className="pt-1.5 border-t border-[#232A3B] flex items-center justify-between gap-2">
                            <div>
                              <span className="text-slate-400 block">Temporary Password (forced change on 1st login):</span>
                              <span className="font-mono font-bold text-amber-300">{oneTimeReveal.tempPassword}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(oneTimeReveal.tempPassword || '');
                                showToast('Temporary password copied');
                              }}
                              className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-bold flex items-center gap-1"
                            >
                              <Copy className="w-3 h-3" />
                              Copy Password
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <form
                    onSubmit={handleInviteWorker}
                    className="p-3.5 rounded-2xl bg-[#11151E] border border-amber-500/40 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5" />
                        Send Private Staff Invitation
                      </h3>
                      <span className="text-[10px] text-slate-400">No Public Staff Login</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        required
                        value={invName}
                        onChange={(e) => setInvName(e.target.value)}
                        placeholder="Full name (e.g. Amaka Obi)"
                        className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                      />
                      <input
                        type="email"
                        required
                        value={invEmail}
                        onChange={(e) => setInvEmail(e.target.value)}
                        placeholder="worker@example.com"
                        className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                      />
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Staff Role</label>
                        <select
                          value={invRole}
                          onChange={(e) => {
                            const nextRole = e.target.value as Exclude<StaffRole, 'owner'>;
                            const tpl = getStaffRoleTemplate(nextRole);
                            setInvRole(nextRole);
                            setInvSalaryNgn(String(tpl.defaultSalaryNgn));
                            setInvSchedule(tpl.defaultSchedule);
                            setInvJobDesc(tpl.defaultJobDescription);
                            setInvConditions(tpl.teamConditions);
                            setInvPermissions(tpl.defaultPermissions);
                          }}
                          className="w-full min-h-[36px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs font-semibold"
                        >
                          {ASSIGNABLE_STAFF_ROLES.map((r) => (
                            <option key={r.role} value={r.role}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Credential Mode</label>
                        <select
                          value={invCredentialMode}
                          onChange={(e) => setInvCredentialMode(e.target.value as 'setup_link' | 'temp_password')}
                          className="w-full min-h-[36px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs font-semibold"
                        >
                          <option value="temp_password">Temp Password + Setup Link</option>
                          <option value="setup_link">Private Setup Link Only</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Monthly Salary</label>
                        <input
                          type="number"
                          min={0}
                          value={invSalaryNgn}
                          onChange={(e) => setInvSalaryNgn(e.target.value)}
                          className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Currency &amp; 1st Month</label>
                        <div className="grid grid-cols-2 gap-1">
                          <select
                            value={invSalaryCurrency}
                            onChange={(e) => setInvSalaryCurrency(e.target.value)}
                            className="min-h-[36px] px-1.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                          >
                            <option value="NGN">NGN</option>
                            <option value="USD">USD</option>
                            <option value="GBP">GBP</option>
                            <option value="EUR">EUR</option>
                            <option value="GHS">GHS</option>
                            <option value="KES">KES</option>
                            <option value="ZAR">ZAR</option>
                          </select>
                          <select
                            value={invFirstMonthRule}
                            onChange={(e) => setInvFirstMonthRule(e.target.value as PayrollFirstMonthRule)}
                            className="min-h-[36px] px-1.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px]"
                          >
                            <option value="prorate">Prorate</option>
                            <option value="next_cycle">Next Cycle</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Payday Rule</label>
                        <input
                          value={invPaydayRule}
                          onChange={(e) => setInvPaydayRule(e.target.value)}
                          className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Initial Status</label>
                        <select
                          value={invInitialStatus}
                          onChange={(e) => setInvInitialStatus(e.target.value as 'active' | 'pending')}
                          className="w-full min-h-[36px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                        >
                          <option value="active">Active (after terms)</option>
                          <option value="pending">Pending Owner Approval</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">Work Schedule</label>
                      <input
                        value={invSchedule}
                        onChange={(e) => setInvSchedule(e.target.value)}
                        className="w-full min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">Job Description</label>
                      <textarea
                        rows={2}
                        value={invJobDesc}
                        onChange={(e) => setInvJobDesc(e.target.value)}
                        className="w-full p-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">Role-Specific Team Conditions</label>
                      <textarea
                        rows={3}
                        value={invConditions}
                        onChange={(e) => setInvConditions(e.target.value)}
                        className="w-full p-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-[11px]"
                      />
                    </div>

                    <label className="flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={invRequireTerms}
                        onChange={(e) => setInvRequireTerms(e.target.checked)}
                        className="accent-amber-500"
                      />
                      Require worker to accept 7-point Team Conditions before accessing tools
                    </label>

                    <div className="p-2.5 rounded-xl bg-[#0D1017] border border-[#232A3B] space-y-1.5">
                      <p className="text-[10px] font-bold text-slate-300">
                        Assigned Access Permissions ({invPermissions.length} selected)
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {DELEGATABLE_PERMISSION_LABELS.map((perm) => (
                          <label
                            key={perm.key}
                            className="flex items-center gap-1.5 text-[10px] text-slate-200 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={invPermissions.includes(perm.key)}
                              disabled={perm.key === 'view_overview'}
                              onChange={(e) => {
                                setInvPermissions((prev) =>
                                  e.target.checked
                                    ? Array.from(new Set([...prev, perm.key]))
                                    : prev.filter((p) => p !== perm.key)
                                );
                              }}
                              className="accent-amber-500"
                            />
                            <span className="truncate">{perm.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={staffSaving}
                      className="w-full min-h-[38px] rounded-xl bg-amber-500 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {staffSaving ? 'Creating Invitation...' : 'Create Private Staff Invitation'}
                    </button>
                  </form>

                  {/* Quick Direct Staff Provisioning */}
                  <form
                    onSubmit={handleCreateStaff}
                    className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2"
                  >
                    <h4 className="text-[11px] font-bold text-slate-300">Direct Quick-Add Staff Account (Optional)</h4>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        required
                        value={staffUsername}
                        onChange={(e) => setStaffUsername(e.target.value)}
                        placeholder="Staff name"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                      />
                      <input
                        type="email"
                        required
                        value={staffEmail}
                        onChange={(e) => setStaffEmail(e.target.value)}
                        placeholder="worker@nyvora.app"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                      />
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={staffPassword}
                        onChange={(e) => setStaffPassword(e.target.value)}
                        placeholder="Initial password (min 8 chars)"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs"
                      />
                      <select
                        value={staffRole}
                        onChange={(e) => {
                          const nextRole = e.target.value as Exclude<StaffRole, 'owner'>;
                          setStaffRole(nextRole);
                          setStaffPermissions(ROLE_DEFAULT_PERMISSIONS_MAP[nextRole] || ['view_overview']);
                        }}
                        className="min-h-[34px] px-2 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs font-semibold"
                      >
                        {ASSIGNABLE_STAFF_ROLES.map((r) => (
                          <option key={r.role} value={r.role}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={staffSaving}
                      className="w-full min-h-[34px] rounded-xl bg-[#181D29] border border-[#232A3B] text-amber-300 font-bold text-xs"
                    >
                      {staffSaving ? 'Creating...' : 'Create Direct Staff Account'}
                    </button>
                  </form>
                </div>
              )}

              {/* SUB-TAB 3: INVITATIONS & ACCESS APPROVALS */}
              {staffSubTab === 'approvals' && (
                <div className="space-y-3">
                  {(data?.staffLoginRequests || []).length > 0 && (
                    <div className="p-3.5 rounded-2xl bg-[#11151E] border border-amber-500/40 space-y-2">
                      <h3 className="text-xs font-bold text-amber-400">
                        Pending Access Requests ({(data?.staffLoginRequests || []).filter((r) => r.status === 'pending').length})
                      </h3>
                      {(data?.staffLoginRequests || []).map((req) => (
                        <div key={req.id} className="p-2.5 rounded-xl bg-[#181D29] border border-[#232A3B] space-y-1.5 text-[11px]">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-white">{req.username} ({req.email})</span>
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] uppercase font-bold">
                              {req.status}
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-400">
                            Role: {req.role} · Device: {req.deviceInfo || 'Browser'}
                          </p>
                          {req.status === 'pending' && (
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                disabled={staffSaving}
                                onClick={() => void handleReviewLoginRequest(req.requestId, 'approve')}
                                className="flex-1 py-1 rounded bg-emerald-500 text-slate-950 text-[10px] font-bold"
                              >
                                Approve Access
                              </button>
                              <button
                                type="button"
                                disabled={staffSaving}
                                onClick={() => void handleReviewLoginRequest(req.requestId, 'reject')}
                                className="flex-1 py-1 rounded bg-red-500/20 text-red-300 text-[10px] font-bold"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
                    <h3 className="text-xs font-bold text-slate-200">
                      Staff Invitations ({(data?.staffInvitations || []).length})
                    </h3>
                    {(data?.staffInvitations || []).length === 0 ? (
                      <p className="text-[11px] text-slate-400 text-center py-4">No staff invitations yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {(data?.staffInvitations || []).map((inv) => (
                          <div key={inv.id} className="p-3 rounded-xl bg-[#181D29] border border-[#232A3B] space-y-1.5 text-[11px]">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-bold text-white">{inv.name} ({inv.email})</p>
                                <p className="text-[10px] text-slate-400">
                                  {getStaffRoleTemplate(inv.role).label} · {inv.salaryCurrency || 'NGN'} {Number(inv.salaryNgn || 0).toLocaleString()}/mo
                                </p>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                                  inv.status === 'approved'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : inv.status === 'accepted'
                                      ? 'bg-sky-500/20 text-sky-300'
                                      : inv.status === 'pending'
                                        ? 'bg-amber-500/20 text-amber-300'
                                        : 'bg-red-500/20 text-red-300'
                                }`}
                              >
                                {inv.status}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {inv.acceptedAt ? (
                                <span className="text-emerald-300">
                                  ✅ Conditions accepted ({inv.acceptedChecks?.length || 7}/7) · {new Date(inv.acceptedAt).toLocaleString()} ({inv.acceptedDeviceHint || 'Device'})
                                </span>
                              ) : (
                                <span>Expires: {new Date(inv.expiresAt).toLocaleDateString()}</span>
                              )}
                              {inv.onboarding?.stageLabel ? (
                                <span className="ml-2 text-amber-300">· Onboarding: {inv.onboarding.stageLabel}</span>
                              ) : null}
                            </div>
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {(inv.status === 'pending' || inv.status === 'accepted') && (
                                <>
                                  <button
                                    type="button"
                                    disabled={staffSaving}
                                    onClick={() => void handleReviewInvitation(inv.invitationId, 'approve')}
                                    className="px-2.5 py-1 rounded bg-emerald-500 text-slate-950 text-[10px] font-bold"
                                  >
                                    Approve Access
                                  </button>
                                  <button
                                    type="button"
                                    disabled={staffSaving}
                                    onClick={() => void handleResendInvitation(inv)}
                                    className="px-2.5 py-1 rounded bg-sky-500/20 text-sky-300 text-[10px] font-bold"
                                  >
                                    Resend Link
                                  </button>
                                  <button
                                    type="button"
                                    disabled={staffSaving}
                                    onClick={() => void handleReviewInvitation(inv.invitationId, 'reject')}
                                    className="px-2.5 py-1 rounded bg-red-500/20 text-red-300 text-[10px] font-bold"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                              {inv.status === 'approved' && (
                                <button
                                  type="button"
                                  disabled={staffSaving}
                                  onClick={() => void handleReviewInvitation(inv.invitationId, 'revoke')}
                                  className="px-2.5 py-1 rounded bg-red-500/20 text-red-300 text-[10px] font-bold"
                                >
                                  Revoke Access
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* SUB-TAB 4: KYC & PAYOUT REVIEW */}
              {staffSubTab === 'kyc_payout' && (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2.5">
                    <h3 className="text-xs font-bold text-amber-400">
                      Staff Identity Verification Queue ({(data?.staffVerifications || []).length})
                    </h3>
                    {(data?.staffVerifications || []).length === 0 ? (
                      <p className="text-[11px] text-slate-400 text-center py-3">No staff KYC submissions yet.</p>
                    ) : (
                      (data?.staffVerifications || []).map((v) => (
                        <div key={v.id} className="p-3 rounded-xl bg-[#181D29] border border-[#232A3B] space-y-2 text-[11px]">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-bold text-white">{v.legalName}</p>
                              <p className="text-[10px] text-slate-400">
                                {v.email} · {v.country} · DOB: {v.dateOfBirth}
                              </p>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                                v.status === 'verified'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : v.status === 'rejected'
                                    ? 'bg-red-500/20 text-red-300'
                                    : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {v.status.replace(/_/g, ' ')}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            {[
                              { label: 'Profile Photo', url: v.profilePhotoUrl },
                              { label: 'Government ID', url: v.govIdPhotoUrl },
                              { label: 'Live Selfie', url: v.selfiePhotoUrl },
                            ].map((docImg) => (
                              <div key={docImg.label} className="p-1.5 rounded bg-[#11151E] border border-[#232A3B] text-center">
                                <span className="text-[9px] text-slate-400 block mb-1">{docImg.label}</span>
                                {docImg.url ? (
                                  <button
                                    type="button"
                                    onClick={() => setPreviewPhotoUrl(docImg.url || null)}
                                    className="w-full"
                                  >
                                    <img
                                      src={docImg.url}
                                      alt={docImg.label}
                                      className="w-full h-14 object-cover rounded"
                                    />
                                  </button>
                                ) : (
                                  <span className="text-[9px] text-slate-500">Not uploaded</span>
                                )}
                              </div>
                            ))}
                          </div>
                          <input
                            value={kycNoteMap[v.userId] ?? v.reviewerNote ?? ''}
                            onChange={(e) => setKycNoteMap((prev) => ({ ...prev, [v.userId]: e.target.value }))}
                            placeholder="Reviewer note (optional)..."
                            className="w-full min-h-[32px] px-2 rounded bg-[#11151E] border border-[#232A3B] text-[11px]"
                          />
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              disabled={staffSaving}
                              onClick={() => void handleReviewKyc(v.userId, 'verified')}
                              className="flex-1 py-1.5 rounded bg-emerald-500 text-slate-950 text-[10px] font-bold"
                            >
                              Verify KYC
                            </button>
                            <button
                              type="button"
                              disabled={staffSaving}
                              onClick={() => void handleReviewKyc(v.userId, 'needs_review')}
                              className="flex-1 py-1.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold"
                            >
                              Needs Review
                            </button>
                            <button
                              type="button"
                              disabled={staffSaving}
                              onClick={() => void handleReviewKyc(v.userId, 'rejected')}
                              className="flex-1 py-1.5 rounded bg-red-500/20 text-red-300 text-[10px] font-bold"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2.5">
                    <h3 className="text-xs font-bold text-sky-300">
                      Staff Payout Account Approvals ({(data?.staffPayoutAccounts || []).length})
                    </h3>
                    {(data?.staffPayoutAccounts || []).length === 0 ? (
                      <p className="text-[11px] text-slate-400 text-center py-3">No staff payout accounts submitted yet.</p>
                    ) : (
                      (data?.staffPayoutAccounts || []).map((acc) => (
                        <div key={acc.id} className="p-3 rounded-xl bg-[#181D29] border border-[#232A3B] space-y-2 text-[11px]">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-bold text-white">
                                {acc.bankName} · {acc.accountNumber}
                              </p>
                              <p className="text-[10px] text-slate-400">
                                {acc.accountName} ({acc.email}) · {acc.currency} · {acc.paymentMethodType.replace(/_/g, ' ')}
                              </p>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                                acc.status === 'approved'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : acc.status === 'rejected'
                                    ? 'bg-red-500/20 text-red-300'
                                    : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {acc.status.replace(/_/g, ' ')}
                            </span>
                          </div>
                          <input
                            value={payoutNoteMap[acc.userId] ?? acc.reviewerNote ?? ''}
                            onChange={(e) => setPayoutNoteMap((prev) => ({ ...prev, [acc.userId]: e.target.value }))}
                            placeholder="Review note..."
                            className="w-full min-h-[32px] px-2 rounded bg-[#11151E] border border-[#232A3B] text-[11px]"
                          />
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              disabled={staffSaving}
                              onClick={() => void handleReviewPayoutAccount(acc.userId, 'approved')}
                              className="flex-1 py-1.5 rounded bg-emerald-500 text-slate-950 text-[10px] font-bold"
                            >
                              Approve Payout Account
                            </button>
                            <button
                              type="button"
                              disabled={staffSaving}
                              onClick={() => void handleReviewPayoutAccount(acc.userId, 'rejected')}
                              className="flex-1 py-1.5 rounded bg-red-500/20 text-red-300 text-[10px] font-bold"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* SUB-TAB 5: MONTHLY PAYROLL MANAGER */}
              {staffSubTab === 'payroll' && (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-2xl bg-[#11151E] border border-amber-500/40 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-bold text-amber-400">Monthly Staff Payroll Cycle</h3>
                        <p className="text-[10px] text-slate-400">
                          Salaries require Active status + Accepted Conditions + Verified KYC + Approved Payout Account + explicit Owner approval.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="month"
                        value={payrollCycleMonth}
                        onChange={(e) => setPayrollCycleMonth(e.target.value)}
                        className="min-h-[36px] px-2.5 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs font-mono"
                      />
                      <button
                        type="button"
                        disabled={staffSaving}
                        onClick={() => void handleGeneratePayroll()}
                        className="flex-1 min-h-[36px] rounded-xl bg-amber-500 text-slate-950 text-xs font-bold"
                      >
                        {staffSaving ? 'Generating...' : `Generate ${payrollCycleMonth} Payroll`}
                      </button>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-[#11151E] border border-[#232A3B] space-y-2">
                    <h3 className="text-xs font-bold text-slate-200">
                      Payroll Records ({(data?.staffPayroll || []).length})
                    </h3>
                    {(data?.staffPayroll || []).length === 0 ? (
                      <p className="text-[11px] text-slate-400 text-center py-4">
                        No payroll records generated yet. Choose a month above to generate calculations.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {(data?.staffPayroll || []).map((rec) => (
                          <div key={rec.id} className="p-3 rounded-xl bg-[#181D29] border border-[#232A3B] space-y-2 text-[11px]">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-bold text-white">
                                  {rec.staffName} · <span className="text-amber-300 font-mono">{rec.cycleMonth}</span>
                                </p>
                                <p className="text-[10px] text-slate-400">
                                  {rec.email || rec.staffEmail} · Base: {rec.currency} {rec.baseSalaryNgn.toLocaleString()}
                                </p>
                              </div>
                              <div className="text-right">
                                <p className="font-extrabold text-emerald-300 font-mono">
                                  {rec.currency} {rec.proratedAmountNgn.toLocaleString()}
                                </p>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                                    rec.status === 'paid'
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : rec.status === 'approved'
                                        ? 'bg-sky-500/20 text-sky-300'
                                        : rec.status === 'held'
                                          ? 'bg-red-500/20 text-red-300'
                                          : 'bg-amber-500/20 text-amber-300'
                                  }`}
                                >
                                  {rec.status.replace(/_/g, ' ')}
                                </span>
                              </div>
                            </div>
                            <p className={`text-[10px] ${rec.eligibleForPayout ? 'text-emerald-300' : 'text-amber-300'}`}>
                              {rec.eligibleForPayout ? '✅ Eligible' : '⚠ Held'}: {rec.eligibilityReason || rec.notes}
                            </p>
                            {rec.status !== 'paid' && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {rec.status !== 'approved' && (
                                  <button
                                    type="button"
                                    disabled={staffSaving || !rec.eligibleForPayout}
                                    onClick={() => void handlePayrollAction(rec.payrollId, 'approve')}
                                    className="px-2.5 py-1 rounded bg-sky-500 text-slate-950 text-[10px] font-bold disabled:opacity-40"
                                  >
                                    Approve
                                  </button>
                                )}
                                <input
                                  value={payrollRefMap[rec.payrollId] || ''}
                                  onChange={(e) =>
                                    setPayrollRefMap((prev) => ({ ...prev, [rec.payrollId]: e.target.value }))
                                  }
                                  placeholder="Payment ref (optional)"
                                  className="flex-1 min-w-[120px] min-h-[28px] px-2 rounded bg-[#11151E] border border-[#232A3B] text-[10px] font-mono"
                                />
                                <button
                                  type="button"
                                  disabled={staffSaving || !rec.eligibleForPayout}
                                  onClick={() => void handlePayrollAction(rec.payrollId, 'mark_paid')}
                                  className="px-2.5 py-1 rounded bg-emerald-500 text-slate-950 text-[10px] font-bold disabled:opacity-40"
                                >
                                  Mark Paid
                                </button>
                                <button
                                  type="button"
                                  disabled={staffSaving}
                                  onClick={() => void handlePayrollAction(rec.payrollId, 'hold')}
                                  className="px-2.5 py-1 rounded bg-red-500/20 text-red-300 text-[10px] font-bold"
                                >
                                  Hold
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
