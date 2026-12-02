import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'crypto';

const PORT = Number(process.env.PORT || 3000);
const FD53_BASE_URL = (process.env.FD53_BASE_URL || 'https://sparkly-tips-kick.freebuff.dev/v1').replace(/\/+$/, '');
const FD53_API_KEY = (process.env.FD53_API_KEY || '').trim();
const AFRIEX_BASE_URL = (process.env.AFRIEX_BASE_URL || 'https://api.afriex.co').replace(/\/+$/, '');
const AFRIEX_API_KEY = (process.env.AFRIEX_API_KEY || '').trim();
const AFRIEX_WEBHOOK_SECRET = (process.env.AFRIEX_WEBHOOK_SECRET || '').trim();
const OWNER_EMAILS = new Set(
  (process.env.OWNER_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
);

interface AuthedUser {
  id: string;
  email: string;
  username: string;
  role: string;
}

interface AuthedRequest extends Request {
  user?: AuthedUser;
  bearerToken?: string;
  rawBody?: Buffer;
}

interface Fd53Row {
  id: string;
  _id: string;
  [key: string]: unknown;
}

function unwrapRow(raw: Record<string, unknown>): Fd53Row {
  const nested = raw.data && typeof raw.data === 'object' ? (raw.data as Record<string, unknown>) : {};
  const id = String(raw.id || raw._id || '');
  return { ...raw, ...nested, id, _id: id };
}

async function callFd53(
  endpointPath: string,
  options: { method?: string; body?: unknown; bearerToken?: string } = {}
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  if (!FD53_API_KEY) {
    return {
      ok: false,
      status: 503,
      data: { ok: false, error: { code: 'fd53_not_configured', message: 'FD53_API_KEY is not configured on FD53 Hosting.' } },
    };
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-API-Key': FD53_API_KEY,
  };
  if (options.bearerToken) {
    headers.Authorization = `Bearer ${options.bearerToken}`;
  }
  const res = await fetch(`${FD53_BASE_URL}${endpointPath}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = { ok: false, error: { code: 'upstream_non_json', message: text.slice(0, 200) } };
  }
  return { ok: res.ok && json.ok !== false, status: res.status, data: json };
}

async function fd53List(table: string, maxRows = 1000): Promise<Fd53Row[]> {
  const pageSize = Math.min(200, maxRows);
  const items: Fd53Row[] = [];
  let offset = 0;
  while (items.length < maxRows) {
    const res = await callFd53(`/db/${encodeURIComponent(table)}?limit=${pageSize}&offset=${offset}`);
    if (!res.ok) break;
    const dataObj = (res.data.data as { items?: Array<Record<string, unknown>> } | undefined) || {};
    const page = Array.isArray(dataObj.items) ? dataObj.items : [];
    if (page.length === 0) break;
    items.push(...page.map(unwrapRow));
    if (page.length < pageSize) break;
    offset += page.length;
  }
  return items;
}

async function fd53Insert(table: string, row: Record<string, unknown>, bearerToken?: string) {
  return callFd53(`/db/${encodeURIComponent(table)}`, { method: 'POST', body: row, bearerToken });
}

async function fd53Patch(table: string, id: string, patch: Record<string, unknown>, bearerToken?: string) {
  return callFd53(`/db/${encodeURIComponent(table)}/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch, bearerToken });
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({ ok: false, error: { code: 'unauthorized', message: 'Bearer token is required.' } });
  }
  const meRes = await callFd53('/auth/me', { method: 'GET', bearerToken: token });
  if (!meRes.ok) {
    return res.status(401).json({ ok: false, error: { code: 'invalid_token', message: 'Invalid or expired FD53 session.' } });
  }
  const inner = (meRes.data.data as Record<string, unknown> | undefined) || meRes.data;
  const userObj = (inner.user as Record<string, unknown> | undefined) || inner;
  const userId = String(userObj.id || userObj._id || '');
  const email = String(userObj.email || '').trim().toLowerCase();
  const username = String(userObj.username || userObj.name || email.split('@')[0] || 'player');
  let role = String(userObj.role || 'user').toLowerCase();
  if (OWNER_EMAILS.has(email)) role = 'owner';

  if (role !== 'owner' && userId) {
    const roles = await fd53List('user_roles', 200);
    if (roles.some((r) => String(r.userid) === userId && String(r.role).toLowerCase() === 'owner')) {
      role = 'owner';
    }
  }
  if (!userId) {
    return res.status(401).json({ ok: false, error: { code: 'invalid_user', message: 'Unable to resolve user identity.' } });
  }
  req.user = { id: userId, email, username, role };
  req.bearerToken = token;
  return next();
}

function requireOwner(req: AuthedRequest, res: Response, next: NextFunction) {
  if (req.user?.role !== 'owner') {
    return res.status(403).json({ ok: false, error: { code: 'forbidden', message: 'Owner role required.' } });
  }
  return next();
}

function requireAfriexConfigured(res: Response, requireWebhook = false): boolean {
  if (!AFRIEX_API_KEY || (requireWebhook && !AFRIEX_WEBHOOK_SECRET)) {
    res.status(503).json({
      ok: false,
      error: {
        code: 'afriex_not_configured',
        message: 'Live Afriex credentials (AFRIEX_API_KEY / AFRIEX_WEBHOOK_SECRET) are missing on FD53 Hosting.',
      },
    });
    return false;
  }
  return true;
}

async function callAfriex(path: string, method = 'GET', body?: unknown) {
  const res = await fetch(`${AFRIEX_BASE_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'x-api-key': AFRIEX_API_KEY,
      Authorization: `Bearer ${AFRIEX_API_KEY}`,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = { message: text.slice(0, 200) };
  }
  return { ok: res.ok, status: res.status, data: json };
}

async function computeSettledNgnBalance(userId: string): Promise<number> {
  const ledger = await fd53List('ledger_entries', 10000);
  let balance = 0;
  for (const l of ledger) {
    if (String(l.userid) !== userId) continue;
    if (String(l.canonicalcurrency || 'NGN').toUpperCase() !== 'NGN') continue;
    const et = String(l.entrytype || '').toLowerCase();
    const amt = Math.abs(Number(l.canonicalamount || 0));
    if (['deposit', 'payout', 'withdraw_reversal', 'referral_commission', 'fx_migration_credit'].includes(et)) {
      balance += amt;
    } else if (['withdraw', 'purchase', 'deposit_reversal'].includes(et)) {
      balance -= amt;
    }
  }
  return Number(Math.max(0, balance).toFixed(2));
}

async function creditDepositOnce(params: {
  intentRow: Fd53Row;
  externalTxId?: string;
  source: 'webhook' | 'reconcile';
}) {
  const intentId = String(params.intentRow.intentid || params.intentRow.id);
  const userId = String(params.intentRow.userid || '');
  const amountNgn = Number(params.intentRow.canonicalamountngn || 0);
  if (!userId || amountNgn <= 0) {
    throw new Error('Invalid deposit intent amount or userId.');
  }

  const idempKey = `dep_${intentId}`;
  const ledger = await fd53List('ledger_entries', 10000);
  if (ledger.some((l) => String(l.idempotencykey) === idempKey)) {
    if (String(params.intentRow.status) !== 'settled') {
      await fd53Patch('payment_intents', params.intentRow.id, {
        status: 'settled',
        updatedat: new Date().toISOString(),
      });
    }
    return { alreadyCredited: true, balanceNgn: await computeSettledNgnBalance(userId) };
  }

  const now = new Date().toISOString();
  const txInsert = await fd53Insert('wallet_transactions', {
    userid: userId,
    type: 'deposit',
    amount: amountNgn,
    status: 'completed',
    createdat: now,
  });
  const txRow = unwrapRow((txInsert.data.data as Record<string, unknown>) || {});
  const txId = String(txRow.id || idempKey);

  await fd53Insert('ledger_entries', {
    txid: txId,
    userid: userId,
    entrytype: 'deposit',
    canonicalcurrency: 'NGN',
    canonicalamount: amountNgn,
    displaycurrency: String(params.intentRow.displaycurrency || 'NGN'),
    displayamount: Number(params.intentRow.displayamount || amountNgn),
    fxrate: Number(params.intentRow.fxrate || 1),
    idempotencykey: idempKey,
    metadata: {
      intentId,
      provider: 'afriex',
      externalTxId: params.externalTxId || null,
      settledVia: params.source,
    },
    createdat: now,
  });

  await fd53Patch('payment_intents', params.intentRow.id, {
    status: 'settled',
    updatedat: now,
  });

  return { alreadyCredited: false, balanceNgn: await computeSettledNgnBalance(userId) };
}

function verifyAfriexSignature(rawBody: Buffer, signatureHeader: string): boolean {
  if (!AFRIEX_WEBHOOK_SECRET || !signatureHeader) return false;
  const expected = crypto.createHmac('sha256', AFRIEX_WEBHOOK_SECRET).update(rawBody).digest('hex');
  const provided = signatureHeader.replace(/^sha256=/i, '').trim();
  if (expected.length !== provided.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(provided, 'utf8'));
}

const app = express();

// Capture raw bytes for Afriex HMAC webhook signature verification
app.use(
  express.json({
    verify: (req, _res, buf) => {
      (req as AuthedRequest).rawBody = buf;
    },
  })
);

app.use((req, res, next) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,Idempotency-Key');
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

app.get('/health', (_req, res) => {
  return res.json({
    ok: true,
    service: 'nyvora-fd53-payment-service',
    fd53Configured: Boolean(FD53_API_KEY),
    afriexConfigured: Boolean(AFRIEX_API_KEY),
    webhookSecretConfigured: Boolean(AFRIEX_WEBHOOK_SECRET),
    timestamp: new Date().toISOString(),
  });
});

app.get('/v1/health', (_req, res) => {
  return res.json({
    ok: true,
    service: 'nyvora-fd53-payment-service',
    fd53Configured: Boolean(FD53_API_KEY),
    afriexConfigured: Boolean(AFRIEX_API_KEY),
    webhookSecretConfigured: Boolean(AFRIEX_WEBHOOK_SECRET),
    timestamp: new Date().toISOString(),
  });
});

// 1. Live Afriex Deposit Checkout (Never credits wallet before webhook settlement)
app.post('/v1/wallet/deposit', requireAuth, async (req: AuthedRequest, res) => {
  if (!requireAfriexConfigured(res, true)) return;
  const amount = Number(req.body?.amount || 0);
  const currency = String(req.body?.currency || 'NGN').toUpperCase();
  const idempotencyKey = String(req.headers['idempotency-key'] || req.body?.idempotencyKey || `dep_${crypto.randomUUID()}`).trim();

  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ ok: false, error: { code: 'invalid_amount', message: 'Positive deposit amount is required.' } });
  }

  const intents = await fd53List('payment_intents', 1000);
  const existing = intents.find((i) => String(i.userid) === req.user!.id && String(i.idempotencykey) === idempotencyKey && String(i.purpose) === 'deposit');
  if (existing) {
    return res.json({ ok: true, idempotentReplay: true, status: existing.status, depositIntent: existing });
  }

  const intentId = `dep_${crypto.randomUUID()}`;
  const reference = `NYV-DEP-${Date.now()}`;
  const afriexRes = await callAfriex('/api/v1/payment-links', 'POST', {
    amount,
    currency,
    reference,
    customerEmail: req.user!.email,
    metadata: { intentId, userId: req.user!.id },
  });

  if (!afriexRes.ok) {
    return res.status(502).json({
      ok: false,
      error: {
        code: 'afriex_checkout_failed',
        message: String((afriexRes.data.message as string) || 'Live Afriex checkout initialization failed.'),
      },
    });
  }

  const dataObj = (afriexRes.data.data as Record<string, unknown> | undefined) || afriexRes.data;
  const checkoutUrl = String(dataObj.checkoutUrl || dataObj.paymentUrl || dataObj.url || '');
  if (!checkoutUrl) {
    return res.status(502).json({
      ok: false,
      error: { code: 'missing_checkout_url', message: 'Afriex did not return a live checkout URL.' },
    });
  }

  const now = new Date().toISOString();
  await fd53Insert('payment_intents', {
    intentid: intentId,
    idempotencykey: idempotencyKey,
    userid: req.user!.id,
    purpose: 'deposit',
    provider: 'afriex',
    status: 'pending',
    canonicalamountngn: amount,
    displaycurrency: currency,
    displayamount: amount,
    fxrate: 1,
    reference,
    checkouturl: checkoutUrl,
    createdat: now,
    updatedat: now,
  });

  return res.status(201).json({
    ok: true,
    intentId,
    reference,
    checkoutUrl,
    status: 'pending',
    requiresConfirmation: true,
  });
});

// 2. Afriex Signed Webhook Settlement (Idempotent Single Wallet Credit)
app.post('/v1/payments/webhooks/afriex', async (req: AuthedRequest, res) => {
  if (!requireAfriexConfigured(res, true)) return;
  const sig = String(req.headers['x-afriex-signature'] || req.headers['x-webhook-signature'] || '');
  if (!req.rawBody || !verifyAfriexSignature(req.rawBody, sig)) {
    return res.status(401).json({ ok: false, error: { code: 'invalid_webhook_signature', message: 'Invalid Afriex webhook signature.' } });
  }

  const eventData = (req.body?.data as Record<string, unknown> | undefined) || req.body || {};
  const reference = String(eventData.reference || eventData.intentId || '');
  const status = String(eventData.status || req.body?.event || '').toLowerCase();
  const intents = await fd53List('payment_intents', 1000);
  const intentRow = intents.find((i) => String(i.reference) === reference || String(i.intentid) === reference);

  if (!intentRow) {
    return res.status(404).json({ ok: false, error: { code: 'intent_not_found', message: 'Matching payment intent not found.' } });
  }

  if (['completed', 'settled', 'success', 'succeeded', 'paid'].includes(status)) {
    const result = await creditDepositOnce({
      intentRow,
      externalTxId: String(eventData.id || eventData.transactionId || ''),
      source: 'webhook',
    });
    return res.json({ ok: true, status: 'settled', ...result });
  }

  if (['failed', 'cancelled', 'reversed'].includes(status)) {
    await fd53Patch('payment_intents', intentRow.id, { status, updatedat: new Date().toISOString() });
    return res.json({ ok: true, status });
  }

  return res.json({ ok: true, status: intentRow.status });
});

// 3. Payment Intent Status & Confirm / Reconcile
app.get('/v1/payments/intents/:intentId', requireAuth, async (req: AuthedRequest, res) => {
  const intentId = String(req.params.intentId);
  const intents = await fd53List('payment_intents', 1000);
  const row = intents.find((i) => String(i.intentid) === intentId || String(i.id) === intentId || String(i.reference) === intentId);
  if (!row) {
    return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Payment intent not found.' } });
  }
  if (String(row.userid) !== req.user!.id && req.user!.role !== 'owner') {
    return res.status(403).json({ ok: false, error: { code: 'forbidden', message: 'Access denied.' } });
  }
  return res.json({ ok: true, status: row.status, paymentIntent: row });
});

app.post('/v1/payments/intents/:intentId/confirm', requireAuth, async (req: AuthedRequest, res) => {
  if (!requireAfriexConfigured(res, true)) return;
  const intentId = String(req.params.intentId);
  const outcome = String(req.body?.outcome || 'confirm').toLowerCase();
  const intents = await fd53List('payment_intents', 1000);
  const row = intents.find((i) => String(i.intentid) === intentId || String(i.id) === intentId);
  if (!row) {
    return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Payment intent not found.' } });
  }
  if (String(row.userid) !== req.user!.id && req.user!.role !== 'owner') {
    return res.status(403).json({ ok: false, error: { code: 'forbidden', message: 'Access denied.' } });
  }
  if (outcome === 'cancel' && String(row.status) === 'pending') {
    await fd53Patch('payment_intents', row.id, { status: 'cancelled', updatedat: new Date().toISOString() });
    return res.json({ ok: true, status: 'cancelled' });
  }
  if (String(row.status) === 'settled') {
    return res.json({ ok: true, status: 'settled', idempotentReplay: true });
  }

  const verifyRes = await callAfriex(`/api/v1/transactions/reference/${encodeURIComponent(String(row.reference))}`, 'GET');
  const remoteStatus = String(
    ((verifyRes.data.data as Record<string, unknown> | undefined)?.status || verifyRes.data.status || '')
  ).toLowerCase();
  if (verifyRes.ok && ['completed', 'settled', 'success', 'succeeded', 'paid'].includes(remoteStatus)) {
    const credited = await creditDepositOnce({ intentRow: row, source: 'reconcile' });
    return res.json({ ok: true, status: 'settled', ...credited });
  }

  return res.json({ ok: true, pending: true, status: row.status, message: 'Awaiting live Afriex settlement.' });
});

// 4. User Wallet Withdrawal (Idempotent Debit + Live Afriex Payout)
app.post('/v1/wallet/withdraw', requireAuth, async (req: AuthedRequest, res) => {
  if (!requireAfriexConfigured(res, false)) return;
  const amount = Number(req.body?.amount || 0);
  const destination = String(req.body?.destination || '').trim();
  const idempotencyKey = String(req.headers['idempotency-key'] || req.body?.idempotencyKey || `wd_${crypto.randomUUID()}`).trim();

  if (!Number.isFinite(amount) || amount <= 0 || !destination) {
    return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Valid amount and destination are required.' } });
  }

  const ledgerIdempKey = `wd_${idempotencyKey}`;
  const ledger = await fd53List('ledger_entries', 10000);
  if (ledger.some((l) => String(l.idempotencykey) === ledgerIdempKey)) {
    return res.json({ ok: true, idempotentReplay: true, balanceNgn: await computeSettledNgnBalance(req.user!.id) });
  }

  const availableNgn = await computeSettledNgnBalance(req.user!.id);
  if (availableNgn < amount) {
    return res.status(400).json({ ok: false, error: { code: 'insufficient_balance', message: 'Insufficient settled wallet balance.' } });
  }

  const now = new Date().toISOString();
  const txInsert = await fd53Insert('wallet_transactions', {
    userid: req.user!.id,
    type: 'withdraw',
    amount,
    status: 'pending',
    createdat: now,
  });
  const txRow = unwrapRow((txInsert.data.data as Record<string, unknown>) || {});
  const txId = String(txRow.id || ledgerIdempKey);

  await fd53Insert('ledger_entries', {
    txid: txId,
    userid: req.user!.id,
    entrytype: 'withdraw',
    canonicalcurrency: 'NGN',
    canonicalamount: -amount,
    displaycurrency: 'NGN',
    displayamount: -amount,
    fxrate: 1,
    idempotencykey: ledgerIdempKey,
    metadata: { destination, provider: 'afriex' },
    createdat: now,
  });

  const payoutRes = await callAfriex('/api/v1/payouts', 'POST', {
    amount,
    currency: 'NGN',
    destination,
    reference: `NYV-WD-${txId}`,
  });

  if (!payoutRes.ok) {
    await fd53Insert('ledger_entries', {
      txid: `rev_${txId}`,
      userid: req.user!.id,
      entrytype: 'withdraw_reversal',
      canonicalcurrency: 'NGN',
      canonicalamount: amount,
      displaycurrency: 'NGN',
      displayamount: amount,
      fxrate: 1,
      idempotencykey: `rev_${ledgerIdempKey}`,
      metadata: { reason: 'afriex_payout_failed' },
      createdat: new Date().toISOString(),
    });
    await fd53Patch('wallet_transactions', txId, { status: 'failed' });
    return res.status(502).json({ ok: false, error: { code: 'afriex_payout_failed', message: 'Live Afriex payout failed; wallet debit reversed.' } });
  }

  await fd53Patch('wallet_transactions', txId, { status: 'completed' });
  return res.json({ ok: true, status: 'settled', txId, balanceNgn: await computeSettledNgnBalance(req.user!.id) });
});

// 5. Card Number Purchase from Settled Wallet Balance
app.post('/v1/cards/:cardId/purchase', requireAuth, async (req: AuthedRequest, res) => {
  const cardId = String(req.params.cardId);
  const slotNumbers: number[] = Array.isArray(req.body?.slotNumbers)
    ? [...new Set((req.body.slotNumbers as unknown[]).map((n) => Number(n)))]
    : [];
  const idempotencyKey = String(req.headers['idempotency-key'] || req.body?.idempotencyKey || `chk_${crypto.randomUUID()}`).trim();
  if (slotNumbers.length === 0) {
    return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'slotNumbers array is required.' } });
  }

  const [cards, draws, purchases, ledger] = await Promise.all([
    fd53List('game_cards', 300),
    fd53List('draws', 500),
    fd53List('purchases', 5000),
    fd53List('ledger_entries', 10000),
  ]);

  const purIdempKey = `pur_${idempotencyKey}`;
  if (ledger.some((l) => String(l.idempotencykey) === purIdempKey)) {
    return res.json({ ok: true, idempotentReplay: true, balanceNgn: await computeSettledNgnBalance(req.user!.id) });
  }

  const card = cards.find((c) => c.id === cardId);
  if (!card) return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Card not found.' } });

  const openDraw = draws.find((d) => String(d.cardid) === cardId && String(d.status).toLowerCase() !== 'completed');
  const roundNumber = Number(card.currentround ?? 1);
  const taken = new Set(
    purchases
      .filter((p) => String(p.cardid) === cardId && (!openDraw || String(p.drawid) === openDraw.id))
      .map((p) => Number(p.slotnumber))
  );
  const conflict = slotNumbers.find((n) => taken.has(n));
  if (conflict !== undefined) {
    return res.status(409).json({ ok: false, error: { code: 'slot_taken', message: `Number #${conflict} is already purchased.` } });
  }

  const pricePerSlot = Number(card.price || 0);
  const totalCostNgn = Number((pricePerSlot * slotNumbers.length).toFixed(2));
  const availableNgn = await computeSettledNgnBalance(req.user!.id);
  if (availableNgn < totalCostNgn) {
    return res.status(400).json({ ok: false, error: { code: 'insufficient_balance', message: 'Insufficient settled wallet balance.' } });
  }

  const now = new Date().toISOString();
  const txInsert = await fd53Insert('wallet_transactions', {
    userid: req.user!.id,
    type: 'purchase',
    amount: totalCostNgn,
    status: 'completed',
    createdat: now,
  });
  const txId = String(unwrapRow((txInsert.data.data as Record<string, unknown>) || {}).id || purIdempKey);

  await fd53Insert('ledger_entries', {
    txid: txId,
    userid: req.user!.id,
    entrytype: 'purchase',
    canonicalcurrency: 'NGN',
    canonicalamount: -totalCostNgn,
    displaycurrency: 'NGN',
    displayamount: -totalCostNgn,
    fxrate: 1,
    idempotencykey: purIdempKey,
    metadata: { cardId, roundNumber, slotNumbers },
    createdat: now,
  });

  for (const num of slotNumbers) {
    await fd53Insert('purchases', {
      cardid: cardId,
      drawid: openDraw?.id || `${cardId}_round_${roundNumber}`,
      roundnumber: roundNumber,
      userid: req.user!.id,
      slotnumber: num,
      amountpaid: pricePerSlot,
      createdat: now,
    });
  }

  return res.json({ ok: true, cardId, roundNumber, slotNumbers, totalCostNgn, balanceNgn: await computeSettledNgnBalance(req.user!.id) });
});

// 6. Draw Settlement (Idempotent Winner Credit + Owner Balance Deduction + One-Time 2% Referral Commission)
app.post('/v1/draws/settle', requireAuth, requireOwner, async (req: AuthedRequest, res) => {
  const { drawId, cardId, roundNumber = 1, winnerUserId, payoutAmountNgn, winningNumber } = req.body as Record<string, unknown>;
  const prizeNgn = Number(payoutAmountNgn || 0);
  if (!drawId || !cardId || !winnerUserId || prizeNgn <= 0) {
    return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'drawId, cardId, winnerUserId, and positive payoutAmountNgn are required.' } });
  }

  const [ledger, referrals] = await Promise.all([
    fd53List('ledger_entries', 10000),
    fd53List('user_referrals', 2000),
  ]);
  const payoutIdemp = `draw_payout_${String(drawId)}`;
  if (ledger.some((l) => String(l.idempotencykey) === payoutIdemp)) {
    return res.json({ ok: true, idempotentReplay: true, drawId });
  }

  const now = new Date().toISOString();
  const txInsert = await fd53Insert('wallet_transactions', {
    userid: String(winnerUserId),
    type: 'payout',
    amount: prizeNgn,
    status: 'completed',
    createdat: now,
  });
  const txId = String(unwrapRow((txInsert.data.data as Record<string, unknown>) || {}).id || payoutIdemp);

  await fd53Insert('ledger_entries', {
    txid: txId,
    userid: String(winnerUserId),
    entrytype: 'payout',
    canonicalcurrency: 'NGN',
    canonicalamount: prizeNgn,
    displaycurrency: 'NGN',
    displayamount: prizeNgn,
    fxrate: 1,
    idempotencykey: payoutIdemp,
    metadata: { cardId, drawId, roundNumber, winningNumber },
    createdat: now,
  });

  await fd53Insert('ledger_entries', {
    txid: `deduct_${txId}`,
    userid: 'owner_platform_treasury',
    entrytype: 'owner_winner_payout_deduction',
    canonicalcurrency: 'NGN',
    canonicalamount: -prizeNgn,
    displaycurrency: 'NGN',
    displayamount: -prizeNgn,
    fxrate: 1,
    idempotencykey: `owner_deduct_${payoutIdemp}`,
    metadata: { cardId, drawId, roundNumber, winnerUserId },
    createdat: now,
  });

  // One-time 2% referral commission per invited user
  const refRow = referrals.find((r) => String(r.inviteeuserid) === String(winnerUserId) && !Boolean(r.commissionpaid));
  if (refRow && String(refRow.inviteruserid) !== String(winnerUserId)) {
    const commNgn = Number((prizeNgn * 0.02).toFixed(2));
    const commIdemp = `ref_comm_${refRow.id}`;
    if (commNgn > 0 && !ledger.some((l) => String(l.idempotencykey) === commIdemp)) {
      const cTx = await fd53Insert('wallet_transactions', {
        userid: String(refRow.inviteruserid),
        type: 'referral_bonus',
        amount: commNgn,
        status: 'completed',
        createdat: now,
      });
      const cTxId = String(unwrapRow((cTx.data.data as Record<string, unknown>) || {}).id || commIdemp);
      await fd53Insert('ledger_entries', {
        txid: cTxId,
        userid: String(refRow.inviteruserid),
        entrytype: 'referral_commission',
        canonicalcurrency: 'NGN',
        canonicalamount: commNgn,
        displaycurrency: 'NGN',
        displayamount: commNgn,
        fxrate: 1,
        idempotencykey: commIdemp,
        metadata: { inviteeUserId: winnerUserId, cardId, drawId, commissionPercent: 2 },
        createdat: now,
      });
      await fd53Patch('user_referrals', refRow.id, { commissionpaid: true, commissionamountngn: commNgn, updatedat: now });
    }
  }

  return res.json({ ok: true, drawId, winnerUserId, payoutAmountNgn: prizeNgn });
});

// 7. Owner Withdrawal Request
app.post('/v1/owner/withdrawals/request', requireAuth, requireOwner, async (req: AuthedRequest, res) => {
  if (!requireAfriexConfigured(res, false)) return;
  const amountNgn = Number(req.body?.amountNgn || 0);
  const destination = String(req.body?.accountNumber || req.body?.cryptoAddress || '').trim();
  if (!Number.isFinite(amountNgn) || amountNgn <= 1000 || !destination) {
    return res.status(400).json({ ok: false, error: { code: 'validation_error', message: 'Valid amount (>1000) and destination required.' } });
  }

  const [purchases, ledger, ownerWithdrawals] = await Promise.all([
    fd53List('purchases', 10000),
    fd53List('ledger_entries', 10000),
    fd53List('owner_withdrawals', 1000),
  ]);
  const grossSalesNgn = purchases.reduce((sum, p) => sum + Number(p.amountpaid || 0), 0);
  const winnerDeductionsNgn = ledger
    .filter((l) => String(l.entrytype) === 'owner_winner_payout_deduction')
    .reduce((sum, l) => sum + Math.abs(Number(l.canonicalamount || 0)), 0);
  const claimedWithdrawalsNgn = ownerWithdrawals
    .filter((w) => String(w.status) !== 'failed')
    .reduce((sum, w) => sum + Number(w.amountngn || 0), 0);

  const availableNgn = Number(Math.max(0, grossSalesNgn - winnerDeductionsNgn - claimedWithdrawalsNgn).toFixed(2));
  if (amountNgn > availableNgn) {
    return res.status(400).json({ ok: false, error: { code: 'insufficient_withdrawable_balance', message: `Requested ₦${amountNgn} exceeds available ₦${availableNgn}.` } });
  }

  const now = new Date().toISOString();
  const withdrawalId = `wd_${crypto.randomUUID()}`;
  const reference = `REF-WD-${Date.now()}`;
  const payoutRes = await callAfriex('/api/v1/payouts', 'POST', {
    amount: amountNgn,
    currency: 'NGN',
    destination,
    reference,
  });

  if (!payoutRes.ok) {
    return res.status(502).json({ ok: false, error: { code: 'afriex_payout_failed', message: 'Live Afriex owner payout failed.' } });
  }

  await fd53Insert('owner_withdrawals', {
    withdrawalid: withdrawalId,
    userid: req.user!.id,
    amountngn: amountNgn,
    status: 'processing',
    bankcode: String(req.body?.bankCode || 'afriex'),
    accountnumber: destination,
    accountname: String(req.body?.accountName || 'Platform Owner'),
    reference,
    createdat: now,
    updatedat: now,
  });

  return res.status(201).json({ ok: true, withdrawalId, reference, status: 'processing', availableBalanceAfterNgn: availableNgn - amountNgn });
});

app.use((_req, res) => {
  return res.status(404).json({ ok: false, error: { code: 'not_found', message: 'Endpoint not found.' } });
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[Nyvora FD53 Payment Service Error]', err);
  return res.status(500).json({ ok: false, error: { code: 'internal_error', message: 'Internal payment service error.' } });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Nyvora FD53 Payment Service] listening on port ${PORT}`);
});
