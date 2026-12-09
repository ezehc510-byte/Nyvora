import crypto from 'crypto';
import { getPaymentService } from './payments/paymentService.ts';
import { listPaystackBanks } from './paystackBanks.ts';
import {
  getPaystackPayoutState,
  notePaystackPayoutFailure,
  PAYSTACK_WITHDRAWALS_UPGRADE_MESSAGE,
} from './paystackPayoutGuard.ts';
import { writeAuditLog } from './reservationService.ts';

/**
 * Constant-time safe string / buffer hex comparison.
 * Prevents timing attacks while handling length mismatches without throwing.
 */
export function timingSafeEqualHex(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const cleanA = a.trim().toLowerCase();
  const cleanB = b.trim().toLowerCase();
  const bufA = Buffer.from(cleanA, 'hex');
  const bufB = Buffer.from(cleanB, 'hex');
  if (bufA.length === 0 || bufB.length === 0 || bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Formats an Afriex ECDSA P-384 public key into standard PEM format.
 * Afriex Dashboard provides either standard PEM or raw Base64 SPKI.
 */
export function formatAfriexPublicKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.includes('BEGIN PUBLIC KEY')) {
    return trimmed;
  }
  const clean = trimmed.replace(/\s+/g, '');
  const chunks = clean.match(/.{1,64}/g);
  return `-----BEGIN PUBLIC KEY-----\n${chunks ? chunks.join('\n') : clean}\n-----END PUBLIC KEY-----`;
}

/**
 * 1. PAYSTACK WEBHOOK SIGNATURE VERIFICATION
 *
 * - Uses header "Paystack-Signature" (or legacy "X-Paystack-Signature").
 * - Algorithm: HMAC-SHA512 (never HMAC-SHA256).
 * - Exact raw request body Buffer.
 * - Secret from PAYSTACK_WEBHOOK_SECRET (with fallback to PAYSTACK_SECRET_KEY).
 * - 300-second timestamp tolerance for t=<timestamp>,v1=<sig> scheme.
 * - Supports multiple v1 signatures during secret rotation.
 * - Constant-time comparison via crypto.timingSafeEqual.
 */
export function verifyPaystackSignature(
  rawBody: Buffer,
  headers: Record<string, string | string[] | undefined>,
  secretOverride?: string
): { valid: boolean; reason?: string } {
  const headerVal =
    headers['paystack-signature'] ||
    headers['Paystack-Signature'] ||
    headers['x-paystack-signature'] ||
    headers['X-Paystack-Signature'];

  const signatureHeader = Array.isArray(headerVal) ? headerVal[0] : headerVal;
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return { valid: false, reason: 'Missing Paystack-Signature or X-Paystack-Signature header' };
  }

  const primarySecret = secretOverride || process.env.PAYSTACK_WEBHOOK_SECRET || '';
  const fallbackSecret = process.env.PAYSTACK_SECRET_KEY || '';
  const secretsToTry = [primarySecret, fallbackSecret].filter((s): s is string => Boolean(s && s.trim()));

  if (secretsToTry.length === 0) {
    return { valid: false, reason: 'No Paystack webhook signing secret configured (PAYSTACK_WEBHOOK_SECRET)' };
  }

  const rawBodyStr = rawBody.toString('utf8');

  if (signatureHeader.includes('t=') && signatureHeader.includes('v1=')) {
    const parts = signatureHeader.split(',').map((p) => p.trim());
    let timestampSec = 0;
    const v1Signatures: string[] = [];

    for (const part of parts) {
      if (part.startsWith('t=')) {
        timestampSec = parseInt(part.slice(2), 10);
      } else if (part.startsWith('v1=')) {
        v1Signatures.push(part.slice(3).trim());
      }
    }

    if (!timestampSec || Number.isNaN(timestampSec)) {
      return { valid: false, reason: 'Malformed timestamp in Paystack-Signature header' };
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const ageSec = Math.abs(nowSec - timestampSec);
    if (ageSec > 300) {
      return { valid: false, reason: `Paystack timestamp tolerance exceeded (${ageSec}s > 300s limit)` };
    }

    if (v1Signatures.length === 0) {
      return { valid: false, reason: 'No v1 signatures found in Paystack-Signature header' };
    }

    for (const secret of secretsToTry) {
      const hmacWithTime = crypto.createHmac('sha512', secret).update(`${timestampSec}.${rawBodyStr}`).digest('hex');
      const hmacRaw = crypto.createHmac('sha512', secret).update(rawBody).digest('hex');

      for (const sig of v1Signatures) {
        if (timingSafeEqualHex(sig, hmacWithTime) || timingSafeEqualHex(sig, hmacRaw)) {
          return { valid: true };
        }
      }
    }

    return { valid: false, reason: 'None of the v1 signatures matched the computed HMAC-SHA512' };
  }

  const candidateSig = signatureHeader.trim();
  for (const secret of secretsToTry) {
    const computedHmac = crypto.createHmac('sha512', secret).update(rawBody).digest('hex');
    if (timingSafeEqualHex(candidateSig, computedHmac)) {
      return { valid: true };
    }
  }

  return { valid: false, reason: 'Paystack signature verification failed against configured secret(s)' };
}

/**
 * 2. AFRIEX WEBHOOK SIGNATURE VERIFICATION
 *
 * - Header: "x-webhook-signature" (case-insensitive).
 * - Algorithm: ECDSA with SHA-256 on curve P-384 (secp384r1), Base64-DER.
 * - Verified against exact raw request body Buffer.
 * - Public key from AFRIEX_WEBHOOK_PUBLIC_KEY (or AFRIEX_WEBHOOK_SECRET).
 */
export function verifyAfriexSignature(
  rawBody: Buffer,
  headers: Record<string, string | string[] | undefined>,
  publicKeyOverride?: string
): { valid: boolean; reason?: string } {
  const headerVal =
    headers['x-webhook-signature'] ||
    headers['X-Webhook-Signature'] ||
    headers['x-afriex-signature'] ||
    headers['X-Afriex-Signature'];

  const signatureHeader = Array.isArray(headerVal) ? headerVal[0] : headerVal;
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return { valid: false, reason: 'Missing x-webhook-signature header' };
  }

  const rawPublicKey =
    publicKeyOverride ||
    process.env.AFRIEX_WEBHOOK_PUBLIC_KEY ||
    process.env.AFRIEX_WEBHOOK_SECRET ||
    '';

  if (!rawPublicKey.trim()) {
    return { valid: false, reason: 'No Afriex webhook public key configured (AFRIEX_WEBHOOK_PUBLIC_KEY)' };
  }

  try {
    const publicKeyPem = formatAfriexPublicKey(rawPublicKey);
    const signatureBuffer = Buffer.from(signatureHeader.trim(), 'base64');
    if (signatureBuffer.length === 0) {
      return { valid: false, reason: 'Afriex signature is not valid base64' };
    }

    const verifier = crypto.createVerify('SHA256');
    verifier.update(rawBody);
    verifier.end();

    const isMatch = verifier.verify(publicKeyPem, signatureBuffer);
    if (!isMatch) {
      return { valid: false, reason: 'Afriex ECDSA P-384 signature verification failed' };
    }
    return { valid: true };
  } catch (err) {
    return {
      valid: false,
      reason: `Afriex cryptographic verification error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function resolveAfriexBaseUrl(): string {
  const configured = (process.env.AFRIEX_BASE_URL || '').trim().replace(/\/+$/, '');
  if (configured) {
    return configured.replace(/\/api\/v1$/i, '').replace(/\/v1$/i, '');
  }
  const key = (process.env.AFRIEX_API_KEY || '').trim().toLowerCase();
  if (
    key.startsWith('live_') ||
    key.startsWith('prod_') ||
    key.startsWith('sk_live_') ||
    key.includes('_live_') ||
    process.env.AFRIEX_ENV === 'production'
  ) {
    return 'https://api.afriex.com';
  }
  return 'https://sandbox.api.afriex.com';
}

export function resolveAfriexTransactionApiUrl(): string {
  const base = resolveAfriexBaseUrl();
  return `${base}/api/v1/transaction`;
}

/**
 * 3. REAL AFRIEX PAYOUT API INITIATION
 *
 * Calls Afriex POST /api/v1/transaction with type: 'WITHDRAW'.
 * Never marks a withdrawal 'paid' simply because the API accepted it.
 */
export interface AfriexPayoutParams {
  withdrawalId: string;
  amountNgn: number;
  destinationAccount: string;
  destinationId?: string;
  customerId?: string;
  sourceCurrency?: string;
  destinationCurrency?: string;
  idempotencyKey?: string;
  bankCode?: string;
  accountName?: string;
  userId?: string;
}

export interface AfriexPayoutResult {
  success: boolean;
  afriexReference?: string;
  processingStatus: 'processing' | 'failed';
  finalSettlementStatus: 'pending' | 'failed';
  providerResponse: Record<string, unknown>;
  errorMessage?: string;
}

export async function callAfriexPayoutApi(params: AfriexPayoutParams): Promise<AfriexPayoutResult> {
  const apiKey = (process.env.AFRIEX_API_KEY || '').trim();
  const outboundUrl = resolveAfriexTransactionApiUrl();

  if (!apiKey) {
    return {
      success: false,
      processingStatus: 'failed',
      finalSettlementStatus: 'failed',
      providerResponse: {
        error: 'AFRIEX_API_KEY is not configured on server. Live payout API call was not dispatched.',
        configured: false,
      },
      errorMessage: 'AFRIEX_API_KEY not set in server environment',
    };
  }

  const idempotencyKey = params.idempotencyKey || `wd_${params.withdrawalId}`;
  const payload = {
    type: 'WITHDRAW',
    customerId: params.customerId || params.userId || undefined,
    destinationId: params.destinationId || params.destinationAccount,
    sourceCurrency: (params.sourceCurrency || 'NGN').toUpperCase(),
    destinationCurrency: (params.destinationCurrency || 'NGN').toUpperCase(),
    amount: params.amountNgn,
    reference: params.withdrawalId,
    idempotencyKey,
    narration: `Nyvora withdrawal payout ${params.withdrawalId}`,
    meta: {
      withdrawalId: params.withdrawalId,
      accountNumber: params.destinationAccount,
      bankCode: params.bankCode || 'NG',
      accountName: params.accountName || 'Nyvora Recipient',
    },
  };

  try {
    console.log('[AfriexOutbound]', JSON.stringify({ url: outboundUrl, method: 'POST', authScheme: 'x-api-key', hasKey: Boolean(apiKey) }));
    const res = await fetch(outboundUrl, {
      method: 'POST',
              headers: {
          'x-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
      body: JSON.stringify(payload),
    });

    const resText = await res.clone().text().catch(() => '');
    console.log('[AfriexResponse]', JSON.stringify({ url: outboundUrl, method: 'POST', status: res.status, body: resText.slice(0, 500) }));
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const dataObj = (json.data && typeof json.data === 'object' ? json.data : json) as Record<string, unknown>;
    const afriexRef = String(dataObj.reference || dataObj.id || json.reference || json.id || params.withdrawalId);

    if (res.ok && !json.error) {
      return {
        success: true,
        afriexReference: afriexRef,
        processingStatus: 'processing', // Strictly 'processing' until signed webhook settlement arrives
        finalSettlementStatus: 'pending',
        providerResponse: json,
      };
    }

    return {
      success: false,
      afriexReference: afriexRef,
      processingStatus: 'failed',
      finalSettlementStatus: 'failed',
      providerResponse: json,
      errorMessage: String(json.message || json.error || `Afriex payout rejected (HTTP ${res.status})`),
    };
  } catch (err) {
    return {
      success: false,
      processingStatus: 'failed',
      finalSettlementStatus: 'failed',
      providerResponse: {
        error: err instanceof Error ? err.message : String(err),
      },
      errorMessage: err instanceof Error ? err.message : 'Network error calling Afriex transaction API',
    };
  }
}

/**
 * 4. DEPOSIT VERIFICATION & ATOMIC LEDGER CREDITING (Paystack)
 * Persists via the active PaymentService (SQLite ledger or FD53).
 */
export async function processPaystackWebhookEvent(
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: string; credited: boolean; message: string }> {
  const paymentService = getPaymentService();
  const event = String(payload.event || '');

  // Paystack Transfer webhook reconciliation. Every withdrawal uses Paystack Transfers.
  if (event.toLowerCase().startsWith('transfer.')) {
    const data = (payload.data && typeof payload.data === 'object' ? payload.data : {}) as Record<string, unknown>;
    const reference = String(data.reference || data.transfer_code || '').trim();
    const providerStatus = String(data.status || '').toLowerCase();
    const eventLower = event.toLowerCase();
    const isReversed = eventLower === 'transfer.reversed' || providerStatus === 'reversed';
    const isSuccess = eventLower === 'transfer.success' || ['success', 'successful'].includes(providerStatus);
    const isFailure =
      eventLower === 'transfer.failed' || isReversed || ['failed', 'reversed'].includes(providerStatus);
    const now = new Date().toISOString();

    if (!reference) {
      return {
        ok: false,
        status: 'missing_reference',
        credited: false,
        message: 'No reference in Paystack transfer webhook',
      };
    }

    const eventKey = `paystack:${eventLower}:${reference}`;
    if (await paymentService.hasProcessedWebhookEvent(eventKey)) {
      return {
        ok: true,
        status: 'duplicate_event_ignored',
        credited: false,
        message: `Paystack ${eventLower} for ${reference} was already processed.`,
      };
    }

    let ownerUpdated = false;
    let intentUpdated = false;
    let walletUpdated = false;
    let ledgerReversed = false;

    // Owner payouts: reconcile the owner_withdrawals row by its Paystack reference.
    try {
      const ownerWd = await paymentService.findOwnerWithdrawal(reference);
      if (ownerWd) {
        const basePatch = {
          reference,
          providerresponse: JSON.stringify(payload),
          updatedat: now,
        };
        if (isSuccess) {
          await paymentService.updateOwnerWithdrawal(ownerWd.id, {
            ...basePatch,
            status: 'paid',
            processingstatus: 'completed',
            finalsettlementstatus: 'settled',
          });
        } else if (isFailure) {
          await paymentService.updateOwnerWithdrawal(ownerWd.id, {
            ...basePatch,
            status: 'failed',
            processingstatus: isReversed ? 'reversed' : 'failed',
            finalsettlementstatus: 'failed',
          });
        }
        ownerUpdated = true;
      }
    } catch {
      // Owner reconciliation is best-effort; player reconciliation still runs.
    }

    // Player payouts: update the intent, the wallet transaction and the NGN ledger.
    try {
      const wdIntent = await paymentService.findPaymentIntentByIdOrRef(reference);
      if (wdIntent && wdIntent.purpose === 'withdraw') {
        const wdUser = String(wdIntent.userid || '');
        const wdAmt = Number(wdIntent.canonicalamountngn || 0);
        let walletTxId = '';
        if (wdUser) {
          const ledger = await paymentService.listLedgerEntries(wdUser).catch(() => []);
          const debit = ledger.find(
            (l) => l.idempotencykey === `wd_${String(wdIntent.idempotencykey || '')}`
          );
          walletTxId = String(debit?.txid || '');
        }

        if (isSuccess) {
          await paymentService.updatePaymentIntent(wdIntent.id, { status: 'settled', updatedat: now });
          if (walletTxId) {
            await paymentService.patchWalletTransaction(walletTxId, { status: 'completed' });
            walletUpdated = true;
          }
        } else if (isFailure) {
          await paymentService.updatePaymentIntent(wdIntent.id, {
            status: isReversed ? 'reversed' : 'failed',
            updatedat: now,
          });
          if (walletTxId) {
            await paymentService.patchWalletTransaction(walletTxId, { status: 'failed' });
            walletUpdated = true;
          }
          if (wdUser && wdAmt > 0) {
            // Same key as the immediate-failure reversal, so a later webhook cannot double-credit.
            const idempotencyKey = wdIntent.idempotencykey
              ? `rev_wd_${String(wdIntent.idempotencykey)}`
              : `rev_ps_${reference}`;
            const reversal = await paymentService.insertLedgerEntry({
              txid: `rev_${reference}`,
              userid: wdUser,
              entrytype: 'withdraw_reversal',
              canonicalcurrency: 'NGN',
              canonicalamount: wdAmt,
              displaycurrency: 'NGN',
              displayamount: wdAmt,
              fxrate: 1,
              idempotencykey: idempotencyKey,
              provider: 'paystack',
              providerreference: reference,
              description: `Reversal of ${isReversed ? 'reversed' : 'failed'} Paystack transfer ${reference}`,
              status: 'successful',
              createdat: now,
            });
            ledgerReversed = Boolean(reversal.ok && !reversal.duplicate);
          }
        }
        intentUpdated = true;
      }
    } catch (err) {
      await writeAuditLog({
        eventType: 'payment_failed',
        actorUserId: 'paystack_webhook',
        details: {
          provider: 'paystack',
          reference,
          event,
          providerStatus,
          error: err instanceof Error ? err.message : String(err),
        },
      }).catch(() => {});
      return {
        ok: false,
        status: 'reconciliation_failed',
        credited: false,
        message: `Paystack transfer ${reference} could not be reconciled: ${
          err instanceof Error ? err.message : String(err)
        }`,
      };
    }

    await paymentService.markWebhookEventProcessed(eventKey, 'paystack', reference);

    await writeAuditLog({
      eventType: isSuccess ? 'payout' : isFailure ? 'payment_failed' : 'withdraw',
      actorUserId: 'paystack_webhook',
      details: {
        provider: 'paystack',
        reference,
        isSuccess,
        isFailure,
        isReversed,
        event,
        providerStatus,
        ownerUpdated,
        intentUpdated,
        walletUpdated,
        ledgerReversed,
      },
    }).catch(() => {});

    return {
      ok: true,
      status: isSuccess ? 'payout_settled' : isFailure ? 'payout_failed_reversed' : 'event_acknowledged',
      credited: false,
      message: isSuccess
        ? `Paystack transfer ${reference} settled.`
        : isFailure
          ? `Paystack transfer ${reference} ${isReversed ? 'reversed' : 'failed'}; wallet funds reversed.`
          : `Paystack transfer webhook (${providerStatus || event}) acknowledged for ${reference}.`,
    };
  }
  const data = (payload.data && typeof payload.data === 'object' ? payload.data : {}) as Record<string, unknown>;
  const reference = String(data.reference || '');
  const providerStatus = String(data.status || '').toLowerCase();
  const rawAmount = Number(data.amount || 0); // kobo
  const amountNgn = rawAmount > 0 ? Math.round((rawAmount / 100) * 100) / 100 : 0;
  const currency = String(data.currency || 'NGN').toUpperCase();
  const customer = (data.customer && typeof data.customer === 'object' ? data.customer : {}) as Record<string, unknown>;
  const customerEmail = String(customer.email || '');
  const metadata = (data.metadata && typeof data.metadata === 'object' ? data.metadata : {}) as Record<string, unknown>;
  const userId = String(metadata.userId || metadata.user_id || '');
  const intentIdFromMeta = String(metadata.intentId || '');

  if (!reference) {
    return { ok: false, status: 'missing_reference', credited: false, message: 'No reference in Paystack webhook' };
  }

  const eventKey = `paystack:${event}:${reference}`;
  if (await paymentService.hasProcessedWebhookEvent(eventKey)) {
    return {
      ok: true,
      status: 'already_processed',
      credited: false,
      message: `Deposit reference ${reference} was already credited previously. Duplicate ignored.`,
    };
  }

  if (event === 'charge.failed' || providerStatus === 'failed') {
    await paymentService.markWebhookEventProcessed(eventKey, 'paystack', reference);
    try {
      const intentRow =
        (await paymentService.findPaymentIntentByIdOrRef(reference)) ||
        (intentIdFromMeta ? await paymentService.findPaymentIntentByIdOrRef(intentIdFromMeta) : null);
      if (intentRow?.id) {
        await paymentService.updatePaymentIntent(intentRow.id, { status: 'failed' });
      }
    } catch {
      // ignore non-fatal intent update issues
    }
    await writeAuditLog({
      eventType: 'payment_failed',
      actorUserId: userId || customerEmail || 'paystack_webhook',
      details: { provider: 'paystack', reference, amountNgn, currency, customerEmail },
    }).catch(() => {});
    return {
      ok: true,
      status: 'failed_acknowledged',
      credited: false,
      message: `Paystack charge ${reference} reported as failed. Recorded audit log.`,
    };
  }

  if (event !== 'charge.success' || providerStatus !== 'success') {
    return {
      ok: true,
      status: 'ignored_event',
      credited: false,
      message: `Event ${event} (status: ${providerStatus}) does not require wallet crediting.`,
    };
  }

  const secretKey = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  if (secretKey && !secretKey.startsWith('sk_test_mock') && !secretKey.startsWith('sk_test_legacy')) {
    try {
      const verifyRes = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
        headers: { Authorization: `Bearer ${secretKey}` },
      });
      if (verifyRes.ok) {
        const verifyData = (await verifyRes.json().catch(() => ({}))) as Record<string, unknown>;
        const vData = (verifyData.data && typeof verifyData.data === 'object' ? verifyData.data : {}) as Record<string, unknown>;
        if (String(vData.status).toLowerCase() !== 'success') {
          return {
            ok: false,
            status: 'provider_verification_failed',
            credited: false,
            message: `Paystack transaction verification endpoint rejected reference ${reference}`,
          };
        }
      } else if (verifyRes.status === 404) {
        return {
          ok: false,
          status: 'provider_reference_not_found',
          credited: false,
          message: `Paystack transaction verification could not find reference ${reference}`,
        };
      }
    } catch (err) {
      console.warn('[PaystackVerifyApiWarning]', err);
    }
  }

  let targetUserId = userId;
  const intentRow =
    (await paymentService.findPaymentIntentByIdOrRef(reference)) ||
    (intentIdFromMeta ? await paymentService.findPaymentIntentByIdOrRef(intentIdFromMeta) : null);

  if (!targetUserId && intentRow?.userid) {
    targetUserId = intentRow.userid;
  }
  if (!targetUserId) {
    targetUserId = customerEmail || 'anonymous_paystack_depositor';
  }

  const idempKey = `dep_paystack_${reference}`;
  const existingUserLedger = await paymentService.listLedgerEntries(targetUserId).catch(() => []);
  if (
    existingUserLedger.some(
      (l) => l.providerreference === reference || l.idempotencykey === idempKey
    )
  ) {
    await paymentService.markWebhookEventProcessed(eventKey, 'paystack', reference);
    return {
      ok: true,
      status: 'already_processed',
      credited: false,
      message: `Reference ${reference} already exists in persistent ledger.`,
    };
  }

  const now = new Date().toISOString();
  const wtx = await paymentService.insertWalletTransaction({
    userid: targetUserId,
    type: 'deposit',
    amount: amountNgn,
    status: 'completed',
    createdat: now,
  });

  const ledgerInsert = await paymentService.insertLedgerEntry({
    txid: wtx.id || `tx_${reference}`,
    userid: targetUserId,
    entrytype: 'deposit',
    canonicalcurrency: 'NGN',
    canonicalamount: amountNgn,
    displaycurrency: currency,
    displayamount: amountNgn,
    fxrate: 1,
    idempotencykey: idempKey,
    provider: 'paystack',
    providerreference: reference,
    status: 'successful',
    description: `Paystack verified deposit of ₦${amountNgn.toLocaleString()} (Ref: ${reference})`,
    metadata: {
      provider: 'paystack',
      reference,
      intentId: intentIdFromMeta || intentRow?.intentid || null,
      profileId:
        (metadata.profileId ? String(metadata.profileId) : null) ||
        (intentRow?.metadatajson?.profileId ? String(intentRow.metadatajson.profileId) : null),
      customerEmail,
    },
    createdat: now,
  });

  if (ledgerInsert.duplicate) {
    await paymentService.markWebhookEventProcessed(eventKey, 'paystack', reference);
    return {
      ok: true,
      status: 'already_processed',
      credited: false,
      message: `Reference ${reference} was already credited previously. Duplicate ignored.`,
    };
  }

  if (intentRow?.id) {
    await paymentService.updatePaymentIntent(intentRow.id, { status: 'settled', updatedat: now });
  }

  await paymentService.markWebhookEventProcessed(eventKey, 'paystack', reference);
  await writeAuditLog({
    eventType: 'deposit',
    actorUserId: targetUserId,
    details: { provider: 'paystack', reference, amountNgn, currency, customerEmail },
  }).catch(() => {});

  return {
    ok: true,
    status: 'credited',
    credited: true,
    message: `Successfully verified and credited ₦${amountNgn.toLocaleString()} to user ${targetUserId} (Ref: ${reference})`,
  };
}

/**
 * 5. AFRIEX TRANSACTION WEBHOOK (Deposits & Withdrawals via PaymentService)
 *
 * - Handles TRANSACTION.CREATED, TRANSACTION.UPDATED, and legacy payout events.
 * - Reads status from data.status (PENDING, PROCESSING, SUCCESS, COMPLETED, FAILED, REJECTED, CANCELLED).
 * - Never marks a withdrawal paid on intermediate status (PENDING/PROCESSING).
 * - Deduplicates by Afriex event ID and protects against out-of-order events using updatedAt.
 */
export async function processAfriexWebhookEvent(
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: string; settled: boolean; credited?: boolean; message: string }> {
  const paymentService = getPaymentService();
  const event = String(payload.event || payload.type || '').toLowerCase();
  const eventId = String(payload.id || payload.eventId || payload.event_id || '').trim();
  const data = (payload.data && typeof payload.data === 'object' ? payload.data : payload) as Record<string, unknown>;
  const metadata = (
    data.metadata && typeof data.metadata === 'object'
      ? data.metadata
      : data.meta && typeof data.meta === 'object'
        ? data.meta
        : {}
  ) as Record<string, unknown>;
  const reference = String(data.reference || data.idempotencyKey || data.id || payload.reference || '').trim();
  const providerStatus = String(data.status || '').trim().toLowerCase();
  const txType = String(data.type || '').trim().toUpperCase();
  const updatedAtRaw = String(data.updatedAt || data.updatedat || payload.updatedAt || '');
  const updatedAtMs = updatedAtRaw ? Date.parse(updatedAtRaw) : 0;

  if (!reference) {
    return {
      ok: false,
      status: 'missing_reference',
      settled: false,
      credited: false,
      message: 'No reference in Afriex webhook',
    };
  }

  const eventKey = eventId ? `afriex:${eventId}` : '';
  if (eventKey && (await paymentService.hasProcessedWebhookEvent(eventKey))) {
    return {
      ok: true,
      status: 'duplicate_event_ignored',
      settled: false,
      credited: false,
      message: `Afriex event ${eventId} was already processed.`,
    };
  }

  if (updatedAtMs > 0) {
    const prevMs = await paymentService.getLatestReferenceTimestamp(reference);
    if (prevMs > updatedAtMs) {
      return {
        ok: true,
        status: 'stale_event_ignored',
        settled: false,
        credited: false,
        message: `Stale out-of-order Afriex event ignored for reference ${reference}.`,
      };
    }
  }

  const isIntermediate = ['pending', 'processing', 'initiated', 'queued', 'in_progress'].includes(providerStatus);
  const isSuccess =
    !isIntermediate &&
    (['success', 'completed', 'settled', 'paid', 'succeeded'].includes(providerStatus) ||
      event === 'payout.completed' ||
      event === 'deposit.completed' ||
      event === 'transfer.success');
  const isFailure =
    !isIntermediate &&
    (['failed', 'rejected', 'cancelled', 'canceled', 'reversed', 'declined'].includes(providerStatus) ||
      event === 'payout.failed' ||
      event === 'deposit.failed' ||
      event === 'transfer.failed');

  if (eventKey || updatedAtMs > 0) {
    await paymentService.markWebhookEventProcessed(
      eventKey || `afriex_ref:${reference}:${updatedAtMs || Date.now()}`,
      'afriex',
      reference,
      updatedAtMs || undefined
    );
  }

  const now = new Date().toISOString();

  // Check if webhook corresponds to an Afriex deposit payment_intent OR an explicit deposit event
  let handledAsDepositIntent = false;
  try {
    const intentMatch = await paymentService.findPaymentIntentByIdOrRef(reference);
    const metaUserId = String(metadata.userId || metadata.user_id || '').trim();
    const looksLikeDepositEvent =
      Boolean(intentMatch && intentMatch.purpose === 'deposit') ||
      event.includes('deposit') ||
      txType === 'DEPOSIT';

    if (looksLikeDepositEvent) {
      handledAsDepositIntent = true;
      const targetUserId = String(intentMatch?.userid || metaUserId || '').trim();
      const amountNgn = Number(intentMatch?.canonicalamountngn || data.amount || 0);
      const idempKey = `dep_afriex_${String(intentMatch?.intentid || reference)}`;

      if (isSuccess && targetUserId && amountNgn > 0) {
        const existingUserLedger = await paymentService.listLedgerEntries(targetUserId).catch(() => []);
        if (
          existingUserLedger.some(
            (l) => l.idempotencykey === idempKey || l.providerreference === reference
          )
        ) {
          return {
            ok: true,
            status: 'already_processed',
            settled: false,
            credited: false,
            message: `Afriex deposit ${reference} was already credited previously.`,
          };
        }

        const wtx = await paymentService.insertWalletTransaction({
          userid: targetUserId,
          type: 'deposit',
          amount: amountNgn,
          status: 'completed',
          createdat: now,
        });
        const ledgerInsert = await paymentService.insertLedgerEntry({
          txid: wtx.id || `tx_dep_${reference}`,
          userid: targetUserId,
          entrytype: 'deposit',
          canonicalcurrency: 'NGN',
          canonicalamount: amountNgn,
          displaycurrency: String(intentMatch?.displaycurrency || data.currency || 'NGN').toUpperCase(),
          displayamount: Number(intentMatch?.displayamount || amountNgn),
          fxrate: Number(intentMatch?.fxrate || 1),
          idempotencykey: idempKey,
          provider: 'afriex',
          providerreference: reference,
          status: 'successful',
          description: `Afriex verified deposit of ₦${amountNgn.toLocaleString()} (Ref: ${reference})`,
          metadata: {
            provider: 'afriex',
            reference,
            intentId: intentMatch?.intentid || null,
            profileId:
              (metadata.profileId ? String(metadata.profileId) : null) ||
              (intentMatch?.metadatajson?.profileId
                ? String(intentMatch.metadatajson.profileId)
                : null),
          },
          createdat: now,
        });
        if (ledgerInsert.duplicate) {
          return {
            ok: true,
            status: 'already_processed',
            settled: false,
            credited: false,
            message: `Afriex deposit ${reference} was already credited previously.`,
          };
        }
        if (intentMatch?.id) {
          await paymentService.updatePaymentIntent(intentMatch.id, { status: 'settled', updatedat: now });
        }
        await writeAuditLog({
          eventType: 'afriex_deposit',
          actorUserId: targetUserId,
          intentId: intentMatch?.intentid || null,
          details: { provider: 'afriex', reference, amountNgn },
        }).catch(() => {});
        return {
          ok: true,
          status: 'deposit_settled',
          settled: true,
          credited: true,
          message: `Deposit intent ${reference} settled via Afriex webhook.`,
        };
      } else if (isFailure) {
        if (intentMatch?.id) {
          await paymentService.updatePaymentIntent(intentMatch.id, {
            status: providerStatus === 'cancelled' || providerStatus === 'canceled' ? 'cancelled' : 'failed',
            updatedat: now,
          });
        }
        return {
          ok: true,
          status: 'deposit_failed',
          settled: false,
          credited: false,
          message: `Deposit intent ${reference} marked ${providerStatus}.`,
        };
      }
    }
  } catch {
    // fall through to withdrawal checks
  }

  let userId = '';
  let amountNgn = 0;

  try {
    const match = await paymentService.findOwnerWithdrawal(reference);
    if (match) {
      userId = String(match.userid || '');
      amountNgn = Number(match.amountngn || 0);
      const currentFinal = String(match.finalsettlementstatus || '').toLowerCase();

      if (isIntermediate) {
        if (currentFinal !== 'settled' && currentFinal !== 'failed') {
          await paymentService.updateOwnerWithdrawal(match.id, {
            status: 'processing',
            processingstatus: providerStatus || 'processing',
            providerresponse: JSON.stringify(payload),
            updatedat: now,
          });
        }
      } else if (isSuccess) {
        await paymentService.updateOwnerWithdrawal(match.id, {
          status: 'paid',
          processingstatus: 'completed',
          finalsettlementstatus: 'settled',
          providerresponse: JSON.stringify(payload),
          updatedat: now,
        });
      } else if (isFailure) {
        await paymentService.updateOwnerWithdrawal(match.id, {
          status: 'failed',
          processingstatus: 'failed',
          finalsettlementstatus: 'failed',
          providerresponse: JSON.stringify(payload),
          updatedat: now,
        });

        if (amountNgn > 0 && userId) {
          await paymentService.insertLedgerEntry({
            txid: `rev_${reference}`,
            userid: userId,
            entrytype: 'withdraw_reversal',
            canonicalcurrency: 'NGN',
            canonicalamount: amountNgn,
            displaycurrency: 'NGN',
            displayamount: amountNgn,
            fxrate: 1,
            idempotencykey: `rev_afriex_${reference}`,
            description: `Reversal of failed Afriex payout ref ${reference}`,
            status: 'successful',
            createdat: now,
          });
        }
      }
    }

    // Reconcile player withdrawal intents if stored in payment_intents
    const wdIntent = await paymentService.findPaymentIntentByIdOrRef(reference);
    if (wdIntent && wdIntent.purpose === 'withdraw') {
      const wdUser = String(wdIntent.userid || '');
      const wdAmt = Number(wdIntent.canonicalamountngn || data.amount || 0);
      if (isSuccess) {
        await paymentService.updatePaymentIntent(wdIntent.id, { status: 'settled', updatedat: now });
      } else if (isFailure) {
        await paymentService.updatePaymentIntent(wdIntent.id, { status: 'failed', updatedat: now });
        if (wdUser && wdAmt > 0) {
          await paymentService.insertLedgerEntry({
            txid: `rev_${reference}`,
            userid: wdUser,
            entrytype: 'withdraw_reversal',
            canonicalcurrency: 'NGN',
            canonicalamount: wdAmt,
            displaycurrency: 'NGN',
            displayamount: wdAmt,
            fxrate: 1,
            idempotencykey: `rev_wd_intent_${reference}`,
            description: `Reversal of failed Afriex withdrawal ${reference}`,
            status: 'successful',
            createdat: now,
          });
        }
      }
    }
  } catch {
    // non-fatal
  }

  await writeAuditLog({
    eventType: isSuccess ? 'payout' : isFailure ? 'payment_failed' : 'afriex_withdraw',
    actorUserId: userId || 'afriex_webhook',
    details: { provider: 'afriex', eventId: eventId || null, reference, isSuccess, isFailure, isIntermediate, event, providerStatus },
  }).catch(() => {});

  return {
    ok: true,
    status: isSuccess
      ? 'payout_settled'
      : isFailure
        ? 'payout_failed_reversed'
        : handledAsDepositIntent
          ? 'deposit_pending'
          : 'event_acknowledged',
    settled: isSuccess,
    message: isSuccess
      ? `Withdrawal ${reference} marked paid and settled via Afriex webhook`
      : isFailure
        ? `Withdrawal ${reference} failed. Debited funds were reversed back to user wallet.`
        : `Afriex webhook (${providerStatus || event || 'pending'}) acknowledged for reference ${reference}.`,
  };
}

/**
 * 6. PAYSTACK TRANSFER PAYOUT (withdrawals)
 *
 * Creates a transfer recipient and initiates a Paystack transfer.
 * Keeps Afriex integration intact but withdrawals route here.
 */
export interface PaystackTransferParams {
  withdrawalId: string;
  amountNgn: number;
  destinationAccount: string;
  bankCode: string;
  accountName?: string;
  idempotencyKey?: string;
  userId?: string;
}

export interface PaystackTransferResult {
  success: boolean;
  reference?: string;
  transferCode?: string;
  recipientCode?: string;
  processingStatus: 'processing' | 'failed';
  finalSettlementStatus: 'pending' | 'failed';
  providerResponse: Record<string, unknown>;
  errorMessage?: string;
  errorCode?: 'withdrawals_unavailable';
}

const PAYSTACK_BANK_ALIASES: Record<string, string> = {
  gtbank: '058', gtb: '058', guarantytrust: '058', guarantytrustbank: '058',
  access: '044', accessbank: '044', zenith: '057', zenithbank: '057',
  uba: '033', unitedbankforafrica: '033', first: '011', firstbank: '011',
  opay: '999992', palmpay: '999991', moniepoint: '50515', kuda: '50211',
  wema: '035', wemabank: '035', fidelity: '070', fidelitybank: '070',
  union: '032', unionbank: '032', sterling: '232', stanbic: '221',
  stanbicibtc: '221', ecobank: '050', polaris: '076', providus: '101',
  fcmb: '214', unity: '215', unitybank: '215', heritage: '030',
  keystone: '082', suntrust: '100', jaiz: '301', citi: '023',
  globus: '103', parallax: '104', sparkle: '51310', fairmoney: '51318',
  carbon: '565', rubies: '125', titan: '102', vfd: '566', nownow: '583',
  pocketapp: '597', safehaven: '50517', premiumtrust: '105',
  standardchartered: '068', signature: '106', coronation: '559',
  optimus: '107', lotus: '303', nova: '590', paga: '100002',
};

function normalizePaystackBankName(value: string): string {
  return value
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/\b(bank|plc|ltd|limited|nigeria|ng)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function resolveBankFromDestination(destination: string): { accountNumber: string; bankName: string } {
  const raw = destination.trim();
  const match = raw.match(/^(.*?)[\s,;|/:\-]+(\d{6,20})$/);
  if (match) {
    return { bankName: match[1].trim(), accountNumber: match[2] };
  }
  return { bankName: '', accountNumber: raw.replace(/\s+/g, '') };
}

export async function callPaystackTransferApi(params: PaystackTransferParams): Promise<PaystackTransferResult> {
  const secretKey = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  if (!secretKey) {
    return {
      success: false,
      processingStatus: 'failed',
      finalSettlementStatus: 'failed',
      providerResponse: { error: 'PAYSTACK_SECRET_KEY is not configured.' },
      errorMessage: 'PAYSTACK_SECRET_KEY not set in server environment',
    };
  }

  const payoutState = getPaystackPayoutState();
  if (payoutState.blocked) {
    return {
      success: false,
      processingStatus: 'failed',
      finalSettlementStatus: 'failed',
      providerResponse: { error: 'paystack_starter_business', detectedAt: payoutState.detectedAt },
      errorCode: 'withdrawals_unavailable',
      errorMessage: PAYSTACK_WITHDRAWALS_UPGRADE_MESSAGE,
    };
  }

  const reference = params.idempotencyKey || params.withdrawalId;
  const amountKobo = Math.round(params.amountNgn * 100);
  const { accountNumber, bankName } = resolveBankFromDestination(params.destinationAccount);
  let bankCode = String(params.bankCode || '').trim();

  if (!/^\d{6,20}$/.test(accountNumber)) {
    return {
      success: false,
      processingStatus: 'failed',
      finalSettlementStatus: 'failed',
      providerResponse: { error: 'Invalid account number', destination: params.destinationAccount },
      errorMessage: 'Enter a valid bank account number. Example: GTBank 0123456789',
    };
  }

  if (!/^\d{3,6}$/.test(bankCode)) {
    const normalizedName = normalizePaystackBankName(bankName);
    bankCode = PAYSTACK_BANK_ALIASES[normalizedName] || '';
    if (!bankCode && normalizedName) {
      try {
        const { banks } = await listPaystackBanks();
        const exact = banks.find(
          (b) => normalizePaystackBankName(b.name) === normalizedName || b.code === bankName
        );
        const partial =
          exact ||
          banks.find((b) => {
            const candidate = normalizePaystackBankName(b.name);
            return candidate.length >= 4 && normalizedName.length >= 4 &&
              (candidate.includes(normalizedName) || normalizedName.includes(candidate));
          });
        bankCode = partial?.code || '';
      } catch {
        bankCode = '';
      }
    }
    if (!/^\d{3,6}$/.test(bankCode)) {
      return {
        success: false,
        processingStatus: 'failed',
        finalSettlementStatus: 'failed',
        providerResponse: { error: 'Unresolved bank', destination: params.destinationAccount },
        errorMessage: bankName
          ? `Could not resolve "${bankName}" to a Paystack bank code. Enter the bank name and account number, e.g. Access Bank 0123456789.`
          : 'Enter the bank name and account number, e.g. GTBank 0123456789.',
      };
    }
  }

  try {
    // 1. Create transfer recipient
    const recipientRes = await fetch('https://api.paystack.co/transferrecipient', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        type: 'nuban',
        name: params.accountName || 'Nyvora Recipient',
        account_number: accountNumber,
        bank_code: bankCode,
        currency: 'NGN',
      }),
    });
    const recipientJson = (await recipientRes.json().catch(() => ({}))) as Record<string, unknown>;
    if (!recipientRes.ok) {
      const recipientMessage = String(
        recipientJson.message || `Recipient creation failed (HTTP ${recipientRes.status})`
      );
      if (notePaystackPayoutFailure(recipientMessage)) {
        return {
          success: false,
          processingStatus: 'failed',
          finalSettlementStatus: 'failed',
          providerResponse: recipientJson,
          errorCode: 'withdrawals_unavailable',
          errorMessage: PAYSTACK_WITHDRAWALS_UPGRADE_MESSAGE,
        };
      }
      return {
        success: false,
        processingStatus: 'failed',
        finalSettlementStatus: 'failed',
        providerResponse: recipientJson,
        errorMessage: recipientMessage,
      };
    }
    const recipientData = (recipientJson.data && typeof recipientJson.data === 'object' ? recipientJson.data : {}) as Record<string, unknown>;
    const recipientCode = String(recipientData.recipient_code || '');
    if (!recipientCode) {
      return {
        success: false,
        processingStatus: 'failed',
        finalSettlementStatus: 'failed',
        providerResponse: recipientJson,
        errorMessage: 'Paystack did not return a recipient code.',
      };
    }

    // 2. Initiate transfer
    const transferRes = await fetch('https://api.paystack.co/transfer', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        source: 'balance',
        amount: amountKobo,
        recipient: recipientCode,
        reason: `Nyvora withdrawal ${params.withdrawalId}`,
        reference,
      }),
    });
    const transferJson = (await transferRes.json().catch(() => ({}))) as Record<string, unknown>;
    const transferData = (transferJson.data && typeof transferJson.data === 'object' ? transferJson.data : {}) as Record<string, unknown>;

    const paystackOk = transferRes.ok && (transferJson.status === true || transferJson.status === undefined);
    if (!paystackOk || transferJson.error) {
      const transferMessage = String(
        transferJson.message || transferData.message || `Paystack transfer rejected (HTTP ${transferRes.status})`
      );
      if (notePaystackPayoutFailure(transferMessage)) {
        return {
          success: false,
          processingStatus: 'failed',
          finalSettlementStatus: 'failed',
          providerResponse: transferJson,
          errorCode: 'withdrawals_unavailable',
          errorMessage: PAYSTACK_WITHDRAWALS_UPGRADE_MESSAGE,
        };
      }
      return {
        success: false,
        processingStatus: 'failed',
        finalSettlementStatus: 'failed',
        providerResponse: transferJson,
        errorMessage: transferMessage,
      };
    }

    return {
      success: true,
      reference,
      transferCode: String(transferData.transfer_code || transferData.id || reference),
      recipientCode,
      processingStatus: 'processing',
      finalSettlementStatus: 'pending',
      providerResponse: transferJson,
    };
  } catch (err) {
    return {
      success: false,
      processingStatus: 'failed',
      finalSettlementStatus: 'failed',
      providerResponse: { error: err instanceof Error ? err.message : String(err) },
      errorMessage: err instanceof Error ? err.message : 'Network error calling Paystack transfer API',
    };
  }
}
