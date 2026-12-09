import { getActiveFd53Config } from './fd53SystemCheck.ts';
import {
  getPaystackPayoutState,
  PAYSTACK_WITHDRAWALS_UPGRADE_MESSAGE,
} from './paystackPayoutGuard.ts';
import { getPaymentService, resolvePaymentBackendId, type PaymentBackendId } from './payments/paymentService.ts';

export interface PaymentProviderStatusItem {
  id: 'wallet' | 'afriex' | 'paystack';
  name: string;
  subtitle: string;
  supportedCurrencies: string[];
  supportsDeposits: boolean;
  supportsDirectCheckout: boolean;
  supportsWithdrawals: boolean;
  configured: boolean;
  settlementMode: 'instant_internal' | 'rail_intent';
}

export interface PaymentRailReadinessReport {
  paymentBackendProvider: PaymentBackendId;
  storageHealthy: boolean;
  storageDetail: string;
  fd53Configured: boolean;
  fd53Reachable: boolean;
  fd53PaymentServiceUrl: string | null;
  afriexApiKeyConfigured: boolean;
  afriexWebhookKeyConfigured: boolean;
  paystackSecretConfigured: boolean;
  paystackWebhookConfigured: boolean;
  publicWebhookBaseUrl: string | null;
  publicWebhookHttpsReady: boolean;
  afriexReady: boolean;
  paystackReady: boolean;
  depositsEnabled: boolean;
  withdrawalsEnabled: boolean;
  withdrawalsBlocked: boolean;
  withdrawalsMessage: string | null;
  readinessIssues: string[];
  webhooks: {
    afriexUrl: string | null;
    paystackUrl: string | null;
  };
  checkedAt: string;
}

let cachedFd53Reachability: { expiresAtMs: number; reachable: boolean; detail: string } | null = null;

function isPrivateOrPreviewAuthHost(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return true;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local')
    ) {
      return true;
    }
    if (
      (host.startsWith('ais-dev-') || host.startsWith('ais-pre-')) &&
      host.endsWith('.run.app') &&
      process.env.PUBLIC_WEBHOOK_VERIFIED !== 'true'
    ) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

export function invalidatePaymentReadinessCache(): void {
  cachedFd53Reachability = null;
}

export async function evaluatePaymentRailReadiness(): Promise<PaymentRailReadinessReport> {
  const paymentBackendProvider = resolvePaymentBackendId();
  const paymentService = getPaymentService();
  const { apiKey } = getActiveFd53Config();
  const fd53PaymentServiceUrl =
    (process.env.FD53_PAYMENT_SERVICE_URL || '').trim().replace(/\/+$/, '') || null;
  const fd53Configured = Boolean(apiKey || fd53PaymentServiceUrl);

  let storageHealthy = false;
  let storageDetail = '';
  let fd53Reachable = false;

  if (paymentBackendProvider === 'fd53') {
    const now = Date.now();
    if (cachedFd53Reachability && cachedFd53Reachability.expiresAtMs > now) {
      fd53Reachable = cachedFd53Reachability.reachable;
      storageDetail = cachedFd53Reachability.detail;
    } else {
      const health = await paymentService.checkHealth();
      fd53Reachable = health.ok;
      storageDetail = health.detail;
      cachedFd53Reachability = {
        expiresAtMs: now + 15_000,
        reachable: health.ok,
        detail: health.detail,
      };
    }
    storageHealthy = fd53Reachable;
  } else {
    const health = await paymentService.checkHealth();
    storageHealthy = health.ok;
    storageDetail = health.detail;
    fd53Reachable = false;
  }

  const afriexApiKeyConfigured = Boolean((process.env.AFRIEX_API_KEY || '').trim());
  const afriexWebhookKeyConfigured = Boolean(
    (process.env.AFRIEX_WEBHOOK_PUBLIC_KEY || process.env.AFRIEX_WEBHOOK_SECRET || '').trim()
  );
  const paystackSecretConfigured = Boolean((process.env.PAYSTACK_SECRET_KEY || '').trim());
  const paystackWebhookConfigured = Boolean(
    (process.env.PAYSTACK_WEBHOOK_SECRET || process.env.PAYSTACK_SECRET_KEY || '').trim()
  );

  const paymentMode = String(process.env.PAYMENT_MODE || '').trim().toLowerCase();
  const isMockMode =
    paymentMode === 'mock' ||
    paymentMode === 'staging' ||
    paymentMode === 'test' ||
    (!afriexApiKeyConfigured && !paystackSecretConfigured);

  const candidateBaseUrl = (
    process.env.PUBLIC_WEBHOOK_BASE_URL ||
    process.env.APP_URL ||
    fd53PaymentServiceUrl ||
    'https://nyvora.com.ng'
  )
    .trim()
    .replace(/\/+$/, '');

  const publicWebhookBaseUrl = candidateBaseUrl || null;
  const publicWebhookHttpsReady = Boolean(
    candidateBaseUrl && !isPrivateOrPreviewAuthHost(candidateBaseUrl)
  );

  const webhookGatePassed = paymentBackendProvider === 'fd53' ? publicWebhookHttpsReady : true;

  // Afriex is permanently disabled: Paystack handles every deposit and withdrawal.
  const afriexReady = false;
  const paystackReady = isMockMode
    ? storageHealthy
    : Boolean(storageHealthy && paystackSecretConfigured && paystackWebhookConfigured && webhookGatePassed);

  // Paystack is the only live deposit and withdrawal rail. Afriex is disabled.
  // Deposits stay fully enabled; Starter Business payouts are blocked separately.
  const depositsEnabled = isMockMode ? storageHealthy : paystackReady;
  const payoutState = getPaystackPayoutState();
  const withdrawalsBlocked = !isMockMode && payoutState.blocked;
  const withdrawalsEnabled = (isMockMode ? storageHealthy : paystackReady) && !withdrawalsBlocked;

  const readinessIssues: string[] = [];
  // Deposit-related issues are collected first so deposit availability and its
  // error messages are never masked by the withdrawal (Transfers) upgrade notice.
  if (paymentBackendProvider === 'fd53') {
    if (!fd53Configured) readinessIssues.push('FD53_API_KEY is not configured');
    else if (!fd53Reachable) readinessIssues.push('FD53 payment backend /health is currently unreachable');
  } else if (!storageHealthy) {
    readinessIssues.push(`Nyvora payment store unavailable: ${storageDetail}`);
  }
  if (!afriexApiKeyConfigured && !paystackSecretConfigured) {
    readinessIssues.push('AFRIEX_API_KEY / PAYSTACK_SECRET_KEY not configured in server secrets');
  }
  if (!afriexWebhookKeyConfigured && !paystackWebhookConfigured) {
    readinessIssues.push('AFRIEX_WEBHOOK_PUBLIC_KEY / PAYSTACK_WEBHOOK_SECRET not configured');
  }
  if (paymentBackendProvider === 'fd53' && !publicWebhookHttpsReady) {
    readinessIssues.push(
      'Public unauthenticated HTTPS webhook URL (PUBLIC_WEBHOOK_BASE_URL or production APP_URL) is not active'
    );
  }
  // Withdrawal (Transfers) upgrade notice is appended LAST so it never masks
  // deposit availability or deposit error messages. Deposits do not depend on it.
  if (withdrawalsBlocked) {
    readinessIssues.push(PAYSTACK_WITHDRAWALS_UPGRADE_MESSAGE);
  }

  return {
    paymentBackendProvider,
    storageHealthy,
    storageDetail,
    fd53Configured,
    fd53Reachable,
    fd53PaymentServiceUrl,
    afriexApiKeyConfigured,
    afriexWebhookKeyConfigured,
    paystackSecretConfigured,
    paystackWebhookConfigured,
    publicWebhookBaseUrl,
    publicWebhookHttpsReady,
    afriexReady,
    paystackReady,
    depositsEnabled,
    withdrawalsEnabled,
    withdrawalsBlocked,
    withdrawalsMessage: withdrawalsBlocked ? PAYSTACK_WITHDRAWALS_UPGRADE_MESSAGE : null,
    readinessIssues,
    webhooks: {
      afriexUrl: publicWebhookBaseUrl ? `${publicWebhookBaseUrl}/api/v1/webhooks/afriex` : null,
      paystackUrl: publicWebhookBaseUrl ? `${publicWebhookBaseUrl}/api/v1/webhooks/paystack` : null,
    },
    checkedAt: new Date().toISOString(),
  };
}

export async function buildDynamicPaymentProviders(): Promise<{
  providers: PaymentProviderStatusItem[];
  readiness: PaymentRailReadinessReport;
}> {
  const readiness = await evaluatePaymentRailReadiness();
  const isSqliteLedger = readiness.paymentBackendProvider === 'aistudio';
  const backendLabel = isSqliteLedger ? 'Nyvora Backend' : 'FD53';
  const reasonText =
    readiness.readinessIssues.length > 0
      ? `Temporarily disabled (${readiness.readinessIssues[0]})`
      : `Live deposits & withdrawals via ${backendLabel}`;

  const providers: PaymentProviderStatusItem[] = [
    {
      id: 'wallet',
      name: isSqliteLedger ? 'Nyvora Wallet' : 'Nyvora Wallet (FD53)',
      subtitle: readiness.storageHealthy
        ? `Settled NGN balance managed securely via ${backendLabel}`
        : `Requires active ${backendLabel} ledger for wallet settlement`,
      supportedCurrencies: ['*'],
      supportsDeposits: false,
      supportsDirectCheckout: true,
      supportsWithdrawals: false,
      configured: readiness.storageHealthy,
      settlementMode: 'instant_internal',
    },
    {
      id: 'paystack',
      name: isSqliteLedger ? 'Paystack' : 'Paystack (FD53)',
      subtitle: readiness.paystackReady
        ? 'Verified Paystack deposits and Paystack Transfers withdrawals'
        : readiness.withdrawalsBlocked
          ? PAYSTACK_WITHDRAWALS_UPGRADE_MESSAGE
          : reasonText,
      supportedCurrencies: ['NGN'],
      supportsDeposits: readiness.paystackReady,
      supportsDirectCheckout: false,
      supportsWithdrawals: readiness.withdrawalsEnabled,
      configured: readiness.paystackReady,
      settlementMode: 'rail_intent',
    },
  ];

  // Afriex is disabled: it is deliberately not advertised to users.
  return { providers, readiness };
}
