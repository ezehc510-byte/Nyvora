import fs from 'node:fs';
import path from 'node:path';

/**
 * Shown to users instead of Paystack's raw
 * "You cannot initiate third party payouts as a starter business."
 */
export const PAYSTACK_WITHDRAWALS_UPGRADE_MESSAGE =
  'Withdrawals will be available after our payment account is upgraded.';

const PROBE_TIMEOUT_MS = 8_000;
const PROBE_TTL_MS = 12 * 60 * 60 * 1000;
const BLOCK_RECHECK_MS = 24 * 60 * 60 * 1000;

interface PayoutGuardState {
  blocked: boolean;
  detectedAt: string | null;
  lastProbeAtMs: number;
}

function resolveStateFile(): string {
  const dir = (process.env.NYVORA_STATE_DIR || path.join(process.cwd(), '.nyvora-state')).trim();
  return path.join(dir, 'paystack-payout-state.json');
}

let stateFile = resolveStateFile();
let state: PayoutGuardState = readState();
let inflightProbe: Promise<PayoutGuardState> | null = null;

function readState(): PayoutGuardState {
  try {
    const raw = JSON.parse(fs.readFileSync(stateFile, 'utf8')) as Record<string, unknown>;
    return {
      blocked: raw.blocked === true,
      detectedAt: typeof raw.detectedAt === 'string' ? raw.detectedAt : null,
      lastProbeAtMs: Number(raw.lastProbeAtMs) || 0,
    };
  } catch {
    return { blocked: false, detectedAt: null, lastProbeAtMs: 0 };
  }
}

function persistState(): void {
  try {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile, JSON.stringify(state), 'utf8');
  } catch {
    // Persistence is best-effort; in-memory state still protects this process.
  }
}

export function isPaystackStarterBusinessMessage(message: unknown): boolean {
  const text = String(message ?? '').toLowerCase();
  return (
    text.includes('starter business') ||
    text.includes('third party payout') ||
    text.includes('third-party payout')
  );
}

/** Records a Starter Business restriction reported by Paystack. */
export function notePaystackPayoutFailure(message: unknown): boolean {
  if (!isPaystackStarterBusinessMessage(message)) return false;
  if (!state.blocked) {
    state = { ...state, blocked: true, detectedAt: new Date().toISOString() };
    persistState();
  }
  return true;
}

export function getPaystackPayoutState(): {
  blocked: boolean;
  detectedAt: string | null;
} {
  if (!state.blocked) return { blocked: false, detectedAt: null };
  const detectedAtMs = state.detectedAt ? Date.parse(state.detectedAt) : 0;
  if (detectedAtMs && Date.now() - detectedAtMs > BLOCK_RECHECK_MS) {
    return { blocked: false, detectedAt: state.detectedAt };
  }
  return { blocked: true, detectedAt: state.detectedAt };
}

function setBlocked(blocked: boolean): void {
  state = {
    ...state,
    blocked,
    detectedAt: blocked ? new Date().toISOString() : null,
    lastProbeAtMs: Date.now(),
  };
  persistState();
}

/**
 * Paystack exposes no read-only business-type endpoint, so payout capability is
 * probed with a transfer request addressed to a placeholder recipient. That
 * never moves money: Starter businesses are rejected during request validation,
 * and registered businesses reject the unknown recipient.
 */
async function probePayoutCapability(): Promise<PayoutGuardState> {
  const secretKey = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  if (!secretKey) return state;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetch('https://api.paystack.co/transfer', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        source: 'balance',
        amount: 100,
        recipient: 'RCP_nyvora_capability_probe',
        reason: 'Nyvora payout capability check',
        reference: `probe_${Date.now()}`,
      }),
      signal: controller.signal,
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const message = String(json.message || '');

    if (isPaystackStarterBusinessMessage(message)) {
      setBlocked(true);
    } else if (!res.ok && message) {
      // Any other validation error means transfers are available to this business.
      setBlocked(false);
    } else {
      state = { ...state, lastProbeAtMs: Date.now() };
      persistState();
    }
  } catch {
    // Network failure: keep the current state and back off before probing again.
    state = { ...state, lastProbeAtMs: Date.now() };
    persistState();
  } finally {
    clearTimeout(timer);
  }
  return state;
}

export async function checkPaystackPayoutCapability(options: { force?: boolean } = {}): Promise<{
  blocked: boolean;
  message: string | null;
  detectedAt: string | null;
}> {
  const current = getPaystackPayoutState();
  const needsProbe =
    options.force === true ||
    (!current.blocked && Date.now() - state.lastProbeAtMs > PROBE_TTL_MS) ||
    (current.blocked && current.detectedAt
      ? Date.now() - Date.parse(current.detectedAt) > BLOCK_RECHECK_MS
      : false);

  if (needsProbe) {
    if (!inflightProbe) {
      inflightProbe = probePayoutCapability().finally(() => {
        inflightProbe = null;
      });
    }
    await inflightProbe;
  }

  const finalState = getPaystackPayoutState();
  return {
    blocked: finalState.blocked,
    message: finalState.blocked ? PAYSTACK_WITHDRAWALS_UPGRADE_MESSAGE : null,
    detectedAt: finalState.detectedAt,
  };
}

/** Test-only helpers. */
export function resetPaystackPayoutGuardForTests(options?: { stateDir?: string }): void {
  stateFile = options?.stateDir
    ? path.join(options.stateDir, 'paystack-payout-state.json')
    : resolveStateFile();
  state = { blocked: false, detectedAt: null, lastProbeAtMs: 0 };
  inflightProbe = null;
}
