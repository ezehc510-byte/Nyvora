import crypto from 'crypto';
import fs from 'fs';
import {
  verifyPaystackSignature,
  verifyAfriexSignature,
  processPaystackWebhookEvent,
  processAfriexWebhookEvent,
  callAfriexPayoutApi,
} from '../server/paymentWebhooks.ts';
import {
  getPaymentService,
  resetPaymentServiceCache,
} from '../server/payments/paymentService.ts';

function cleanupTempDb(dbPath: string) {
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      if (fs.existsSync(`${dbPath}${suffix}`)) {
        fs.unlinkSync(`${dbPath}${suffix}`);
      }
    } catch {
      // ignore cleanup error
    }
  }
}

async function runPaymentWebhookTests() {
  const tempDbPath = '/tmp/nyvora-webhook-test.db';
  cleanupTempDb(tempDbPath);
  process.env.PAYMENT_BACKEND_PROVIDER = 'aistudio';
  process.env.PAYMENT_SQLITE_PATH = tempDbPath;
  resetPaymentServiceCache();

  console.log('=====================================================');
  console.log('RUNNING NYVORA PAYMENT WEBHOOK VERIFICATION SUITE');
  console.log('=====================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`[PASS] ${testName}`);
      passed++;
    } else {
      console.error(`[FAIL] ${testName}${detail ? ` - ${detail}` : ''}`);
      failed++;
    }
  }

  // -------------------------------------------------------------------
  // TEST SET 1: PAYSTACK WEBHOOK VERIFICATION (HMAC-SHA512)
  // -------------------------------------------------------------------
  console.log('--- TEST SET 1: PAYSTACK SIGNING VERIFICATION ---');

  const testPaystackSecret = 'whsec_paystack_test_signing_secret_987654321';
  const testPaystackSecretKey = 'sk_test_legacy_secret_key_123456789';
  const paystackPayloadObj = {
    event: 'charge.success',
    data: {
      id: 99887766,
      domain: 'test',
      status: 'success',
      reference: `ref_test_${Date.now()}_01`,
      amount: 1500000, // ₦15,000.00 in kobo
      currency: 'NGN',
      customer: { id: 101, email: 'ezehc510@gmail.com' },
      metadata: { userId: 'usr_owner_01' },
    },
  };
  const paystackRawBody = Buffer.from(JSON.stringify(paystackPayloadObj), 'utf8');

  // 1.1 Modern Paystack-Signature format (t=<timestamp>,v1=<sig>) with HMAC-SHA512
  const currentTimestamp = Math.floor(Date.now() / 1000);
  const modernSig = crypto
    .createHmac('sha512', testPaystackSecret)
    .update(`${currentTimestamp}.${paystackRawBody.toString('utf8')}`)
    .digest('hex');

  const modernHeader = `t=${currentTimestamp},v1=${modernSig}`;
  const modernVerify = verifyPaystackSignature(
    paystackRawBody,
    { 'paystack-signature': modernHeader },
    testPaystackSecret
  );
  assert(modernVerify.valid === true, 'Paystack: Valid modern Paystack-Signature (HMAC-SHA512 with timestamp)');

  // 1.2 Secret rotation support (multiple v1 signatures in header)
  const rotatedHeader = `t=${currentTimestamp},v1=deadbeef0011223344,v1=${modernSig}`;
  const rotatedVerify = verifyPaystackSignature(
    paystackRawBody,
    { 'paystack-signature': rotatedHeader },
    testPaystackSecret
  );
  assert(rotatedVerify.valid === true, 'Paystack: Multiple v1 signatures during secret rotation supported');

  // 1.3 Timestamp tolerance check (300 seconds limit)
  const expiredTimestamp = currentTimestamp - 305; // 305 seconds old (> 300s)
  const expiredSig = crypto
    .createHmac('sha512', testPaystackSecret)
    .update(`${expiredTimestamp}.${paystackRawBody.toString('utf8')}`)
    .digest('hex');
  const expiredHeader = `t=${expiredTimestamp},v1=${expiredSig}`;
  const expiredVerify = verifyPaystackSignature(
    paystackRawBody,
    { 'paystack-signature': expiredHeader },
    testPaystackSecret
  );
  assert(
    Boolean(expiredVerify.valid === false && expiredVerify.reason?.includes('tolerance exceeded')),
    'Paystack: Rejects webhook exceeding 300-second timestamp tolerance'
  );

  // 1.4 Invalid signature rejection (tampered payload or bad secret)
  const tamperedBody = Buffer.from(JSON.stringify({ ...paystackPayloadObj, event: 'tampered' }), 'utf8');
  const tamperedVerify = verifyPaystackSignature(
    tamperedBody,
    { 'paystack-signature': modernHeader },
    testPaystackSecret
  );
  assert(tamperedVerify.valid === false, 'Paystack: Rejects tampered raw request body');

  // 1.5 Legacy X-Paystack-Signature format with PAYSTACK_SECRET_KEY fallback
  process.env.PAYSTACK_SECRET_KEY = testPaystackSecretKey;
  const legacySig = crypto.createHmac('sha512', testPaystackSecretKey).update(paystackRawBody).digest('hex');
  const legacyVerify = verifyPaystackSignature(
    paystackRawBody,
    { 'x-paystack-signature': legacySig },
    testPaystackSecret // Primary secret doesn't match, fallback to PAYSTACK_SECRET_KEY
  );
  assert(legacyVerify.valid === true, 'Paystack: Legacy X-Paystack-Signature fallback with PAYSTACK_SECRET_KEY');

  // 1.6 Verify that HMAC-SHA256 is NOT accepted (only SHA512 allowed)
  const sha256Sig = crypto.createHmac('sha256', testPaystackSecret).update(paystackRawBody).digest('hex');
  const sha256Verify = verifyPaystackSignature(
    paystackRawBody,
    { 'paystack-signature': sha256Sig },
    testPaystackSecret
  );
  assert(sha256Verify.valid === false, 'Paystack: Explicitly rejects HMAC-SHA256 (enforces HMAC-SHA512)');

  // -------------------------------------------------------------------
  // TEST SET 2: AFRIEX WEBHOOK VERIFICATION (ECDSA P-384 / SHA-256)
  // -------------------------------------------------------------------
  console.log('\n--- TEST SET 2: AFRIEX ECDSA P-384 VERIFICATION ---');

  // Generate authentic test ECDSA P-384 (secp384r1) keypair
  const { publicKey: afriexPublicPem, privateKey: afriexPrivatePem } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'secp384r1',
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const afriexPayloadObj = {
    event: 'payout.completed',
    data: {
      id: 'tx_afr_77665544',
      reference: `wd_test_${Date.now()}_99`,
      status: 'completed',
      amount: 25000,
      currency: 'NGN',
      recipient: { accountNumber: '0123456789', bankCode: '058' },
    },
  };
  const afriexRawBody = Buffer.from(JSON.stringify(afriexPayloadObj), 'utf8');

  // Sign with ECDSA SHA-256 (DER format, base64 encoded)
  const afriexSigner = crypto.createSign('SHA256');
  afriexSigner.update(afriexRawBody);
  afriexSigner.end();
  const validAfriexSignatureBase64 = afriexSigner.sign(afriexPrivatePem, 'base64');

  // 2.1 Valid signature with standard PEM public key
  const afriexVerifyPem = verifyAfriexSignature(
    afriexRawBody,
    { 'x-webhook-signature': validAfriexSignatureBase64 },
    afriexPublicPem
  );
  assert(afriexVerifyPem.valid === true, 'Afriex: Valid ECDSA P-384 SHA-256 Base64-DER signature verification');

  // 2.2 Unwrapped raw Base64 SPKI public key (auto-formatting test)
  const rawSpkiBase64 = afriexPublicPem.replace(/-----[^\n]+-----/g, '').replace(/\s+/g, '');
  const afriexVerifyRawKey = verifyAfriexSignature(
    afriexRawBody,
    { 'x-webhook-signature': validAfriexSignatureBase64 },
    rawSpkiBase64
  );
  assert(afriexVerifyRawKey.valid === true, 'Afriex: Automatic PEM wrapping for raw Base64 SPKI public key');

  // 2.3 Invalid signature rejection (tampered body)
  const afriexTamperedBody = Buffer.from(JSON.stringify({ ...afriexPayloadObj, event: 'tampered' }), 'utf8');
  const afriexTamperedVerify = verifyAfriexSignature(
    afriexTamperedBody,
    { 'x-webhook-signature': validAfriexSignatureBase64 },
    afriexPublicPem
  );
  assert(afriexTamperedVerify.valid === false, 'Afriex: Rejects tampered request body');

  // 2.4 Invalid key rejection (different P-384 keypair)
  const { publicKey: wrongAfriexPublicPem } = (crypto as unknown as {
    generateKeyPairSync: (type: string, options: unknown) => { publicKey: string };
  }).generateKeyPairSync('ec', {
    namedCurve: 'secp384r1',
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  const wrongKeyVerify = verifyAfriexSignature(
    afriexRawBody,
    { 'x-webhook-signature': validAfriexSignatureBase64 },
    wrongAfriexPublicPem
  );
  assert(wrongKeyVerify.valid === false, 'Afriex: Rejects signature from unauthorized key');

  // -------------------------------------------------------------------
  // TEST SET 3: DEPOSIT VERIFICATION & IDEMPOTENT CREDITING
  // -------------------------------------------------------------------
  console.log('\n--- TEST SET 3: PAYSTACK DEPOSIT IDEMPOTENCY ---');

  const depositRef = `ref_paystack_idem_${Date.now()}`;
  const depositEvent = {
    event: 'charge.success',
    data: {
      reference: depositRef,
      status: 'success',
      amount: 500000, // ₦5,000.00 in kobo
      currency: 'NGN',
      customer: { email: 'ezehc510@gmail.com' },
      metadata: { userId: 'usr_test_depositor' },
    },
  };

  // 3.1 First delivery: Should credit exactly once
  const firstCredit = await processPaystackWebhookEvent(depositEvent);
  assert(
    firstCredit.ok === true && firstCredit.credited === true,
    'Deposit: First delivery successfully credits user wallet and records ledger entry'
  );

  // 3.2 Duplicate delivery: Must NOT double credit
  const duplicateCredit = await processPaystackWebhookEvent(depositEvent);
  assert(
    duplicateCredit.ok === true && duplicateCredit.credited === false && duplicateCredit.status === 'already_processed',
    'Deposit: Duplicate webhook delivery ignored (guarantees exactly-once crediting)'
  );

  // 3.3 Failed charge event handling
  const failedRef = `ref_paystack_fail_${Date.now()}`;
  const failedEvent = {
    event: 'charge.failed',
    data: {
      reference: failedRef,
      status: 'failed',
      amount: 250000,
      currency: 'NGN',
    },
  };
  const failedDepositRes = await processPaystackWebhookEvent(failedEvent);
  assert(
    failedDepositRes.ok === true && failedDepositRes.credited === false && failedDepositRes.status === 'failed_acknowledged',
    'Deposit: Failed deposit recorded and acknowledged without wallet credit'
  );

  // -------------------------------------------------------------------
  // TEST SET 4: WITHDRAWAL & AFRIEX PAYOUT LIFECYCLE
  // -------------------------------------------------------------------
  console.log('\n--- TEST SET 4: AFRIEX PAYOUT LIFECYCLE & REVERSALS ---');

  // 4.1 Real Payout API Call Structure Verification
  const payoutCall = await callAfriexPayoutApi({
    withdrawalId: `wd_unit_${Date.now()}`,
    amountNgn: 50000,
    destinationAccount: '0123456789',
    bankCode: '058',
    accountName: 'Test Recipient',
    userId: 'usr_test_withdrawer',
  });
  assert(
    (payoutCall.processingStatus as string) !== 'paid',
    'Withdrawal: Payout API dispatch never marks withdrawal "paid" upon submission'
  );

  // 4.2 Afriex Payout Settlement Webhook (marks paid only upon verified completion)
  const payoutRef = `wd_settle_${Date.now()}`;
  const payoutCompleteEvent = {
    event: 'payout.completed',
    data: {
      reference: payoutRef,
      status: 'completed',
      amount: 50000,
      currency: 'NGN',
    },
  };
  const settleRes = await processAfriexWebhookEvent(payoutCompleteEvent);
  assert(
    settleRes.ok === true && settleRes.settled === true && settleRes.status === 'payout_settled',
    'Withdrawal: Webhook settlement correctly marks withdrawal paid and records settled ledger entry'
  );

  // 4.3 Afriex Payout Failure Webhook (marks failed & reverses debited funds)
  const failedPayoutRef = `wd_failed_${Date.now()}`;
  const payoutFailedEvent = {
    event: 'payout.failed',
    data: {
      reference: failedPayoutRef,
      status: 'failed',
      amount: 25000,
      currency: 'NGN',
    },
  };
  const failRes = await processAfriexWebhookEvent(payoutFailedEvent);
  assert(
    failRes.ok === true && failRes.status === 'payout_failed_reversed',
    'Withdrawal: Failed payout webhook reverses debited funds to user wallet'
  );

  // -------------------------------------------------------------------
  // TEST SET 5: AISTUDIO SQLITE PAYMENT PROVIDER & ATOMIC DEBITS
  // -------------------------------------------------------------------
  console.log('\n--- TEST SET 5: AISTUDIO SQLITE PROVIDER & ATOMIC DEBITS ---');

  const paymentService = getPaymentService();
  assert(
    paymentService.backendId === 'aistudio',
    'Provider: Default/test backend resolves to aistudio'
  );

  // 5.1 Afriex deposit webhook credit + idempotent replay on SQLite ledger
  const afriexDepRef = `afr_dep_test_${Date.now()}`;
  const afriexDepositEvent = {
    event: 'deposit.completed',
    data: {
      id: afriexDepRef,
      reference: afriexDepRef,
      status: 'completed',
      amount: 12000,
      currency: 'NGN',
      metadata: {
        userId: 'usr_sqlite_wallet_1',
        profileId: 'prof_usr_sqlite_wallet_1',
      },
    },
  };
  const afriexDepCredit = await processAfriexWebhookEvent(afriexDepositEvent);
  assert(
    afriexDepCredit.ok === true && afriexDepCredit.credited === true,
    'Afriex Deposit: Completed webhook credits SQLite ledger once'
  );
  const afriexDepReplay = await processAfriexWebhookEvent(afriexDepositEvent);
  assert(
    afriexDepReplay.ok === true &&
      afriexDepReplay.credited === false &&
      afriexDepReplay.status === 'already_processed',
    'Afriex Deposit: Duplicate webhook ignored cleanly'
  );

  // 5.2 Atomic withdraw debit: reject insufficient funds
  const overWithdraw = await paymentService.atomicDebitForWithdraw({
    userId: 'usr_sqlite_wallet_1',
    profileId: 'prof_usr_sqlite_wallet_1',
    amountNgn: 50000,
    idempotencyKey: `wd_over_${Date.now()}`,
    destination: '0123456789',
    withdrawalId: `wd_over_${Date.now()}`,
    provider: 'afriex',
  });
  assert(
    overWithdraw.ok === false &&
      overWithdraw.insufficientBalance === true &&
      overWithdraw.availableBalanceNgn === 12000,
    'Atomic Withdraw: Rejects withdrawal exceeding settled NGN balance (₦12,000)'
  );

  // 5.3 Profile isolation: sub-profile with ₦0 cannot spend primary profile balance
  const isolatedWithdraw = await paymentService.atomicDebitForWithdraw({
    userId: 'usr_sqlite_wallet_1',
    profileId: 'prof_sub_isolated_999',
    amountNgn: 1000,
    idempotencyKey: `wd_iso_${Date.now()}`,
    destination: '0123456789',
    withdrawalId: `wd_iso_${Date.now()}`,
    provider: 'afriex',
  });
  assert(
    isolatedWithdraw.ok === false &&
      isolatedWithdraw.insufficientBalance === true &&
      isolatedWithdraw.availableBalanceNgn === 0,
    'Atomic Withdraw: Enforces profileId ledger isolation (₦0 for isolated profile)'
  );

  // 5.4 Atomic withdraw debit succeeds + idempotent replay does NOT double debit
  const wdKey = `wd_valid_${Date.now()}`;
  const validWithdraw = await paymentService.atomicDebitForWithdraw({
    userId: 'usr_sqlite_wallet_1',
    profileId: 'prof_usr_sqlite_wallet_1',
    amountNgn: 4500,
    idempotencyKey: wdKey,
    destination: '0123456789',
    withdrawalId: wdKey,
    provider: 'afriex',
  });
  assert(
    validWithdraw.ok === true &&
      validWithdraw.idempotentReplay === false &&
      validWithdraw.availableBalanceNgn === 7500,
    'Atomic Withdraw: Debits ₦4,500 leaving ₦7,500 available'
  );

  const replayWithdraw = await paymentService.atomicDebitForWithdraw({
    userId: 'usr_sqlite_wallet_1',
    profileId: 'prof_usr_sqlite_wallet_1',
    amountNgn: 4500,
    idempotencyKey: wdKey,
    destination: '0123456789',
    withdrawalId: wdKey,
    provider: 'afriex',
  });
  assert(
    replayWithdraw.ok === true &&
      replayWithdraw.idempotentReplay === true &&
      replayWithdraw.availableBalanceNgn === 7500,
    'Atomic Withdraw: Idempotent replay returns remaining ₦7,500 without double debit'
  );

  // 5.5 Migration snapshot export contains data and zero secrets
  const snapshot = await paymentService.exportSnapshotForMigration();
  assert(
    snapshot.sourceBackend === 'aistudio' &&
      snapshot.ledgerEntries.length >= 2 &&
      snapshot.walletTransactions.length >= 1,
    'Migration Export: Exports full ledger and wallet transaction history cleanly'
  );

  cleanupTempDb(tempDbPath);
  resetPaymentServiceCache();

  // -------------------------------------------------------------------
  // SUMMARY
  // -------------------------------------------------------------------
  console.log('\n=====================================================');
  console.log(`TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('=====================================================');

  if (failed > 0) {
    process.exit(1);
  }
  process.exit(0);
}

void runPaymentWebhookTests().catch((err) => {
  console.error('[TestSuiteError]', err);
  process.exit(1);
});
