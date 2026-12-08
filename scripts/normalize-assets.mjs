#!/usr/bin/env bun
/**
 * Normalise generated asset names before every build.
 *
 * The original import came from an app scaffold that wrote generated file names
 * into `public/assets/aistudio/` and `src/assets/images/`. Production must not
 * ship those names, so this step renames the files and rewrites the references
 * in place. It is idempotent: running it on an already-normalised tree changes
 * nothing and never fails, which is what lets it run before `dev` and `build`.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const at = (p) => path.join(root, p);
const log = (...args) => console.log('[normalize-assets]', ...args);

function ensureDir(file) {
  mkdirSync(path.dirname(file), { recursive: true });
}

/** Rename a generated file to its production name (keeps a copy when asked). */
function renameAsset(from, to, { keepSource = false } = {}) {
  if (!existsSync(at(from))) return false;
  ensureDir(at(to));
  if (existsSync(at(to))) {
    rmSync(at(from), { force: true });
    return false;
  }
  if (keepSource) {
    copyFileSync(at(from), at(to));
  } else {
    renameSync(at(from), at(to));
  }
  log(`renamed ${from} -> ${to}`);
  return true;
}

/** Replace every occurrence of `old` with `new` in a text file. */
function rewrite(file, replacements) {
  if (!existsSync(at(file))) return;
  const before = readFileSync(at(file), 'utf8');
  let after = before;
  for (const [from, to] of replacements) after = after.split(from).join(to);
  if (after !== before) {
    writeFileSync(at(file), after);
    log(`updated ${file}`);
  }
}

// ---------------------------------------------------------------- images ---
const logoSource = 'public/assets/aistudio/file_00000000f35081f49c24e8f30329f63d_bd38492f.png';
const logo = 'public/assets/images/nyvora-logo.png';
if (existsSync(at(logoSource)) && !existsSync(at(logo))) {
  ensureDir(at(logo));
  copyFileSync(at(logoSource), at(logo));
  log(`copied brand logo to ${logo}`);
}
// The generated folder held debug screenshots of the app builder; none are used.
if (existsSync(at('public/assets/aistudio'))) {
  rmSync(at('public/assets/aistudio'), { recursive: true, force: true });
  log('removed public/assets/aistudio');
}

renameAsset(
  'src/assets/images/lexus_rx350_exterior_1795162776713.jpg',
  'src/assets/images/lexus-rx350-exterior.jpg',
);
renameAsset(
  'src/assets/images/lexus_rx350_interior_1795162777365.jpg',
  'src/assets/images/lexus-rx350-interior.jpg',
);

// Email templates already delivered reference the old icon path, so it stays as
// a copy; new mail uses the descriptive name.
renameAsset('public/icons/nyvora-logo-1254.png', 'public/icons/nyvora-logo-email.png', {
  keepSource: true,
});

// ------------------------------------------------------------- references ---
const firebaseConfig = 'firebase-config.json';
if (!existsSync(at(firebaseConfig)) && existsSync(at('firebase-applet-config.json'))) {
  copyFileSync(at('firebase-applet-config.json'), at(firebaseConfig));
  log('created firebase-config.json');
}

const assetRefs = [
  ['/assets/aistudio/file_00000000f35081f49c24e8f30329f63d_bd38492f.png', '/assets/images/nyvora-logo.png'],
  ['lexus_rx350_exterior_1795162776713.jpg', 'lexus-rx350-exterior.jpg'],
  ['lexus_rx350_interior_1795162777365.jpg', 'lexus-rx350-interior.jpg'],
  ['firebase-applet-config.json', 'firebase-config.json'],
  ['/icons/nyvora-logo-1254.png', '/icons/nyvora-logo-email.png'],
];

for (const file of [
  'index.html',
  'server.ts',
  'src/components/NyvoraLogo.tsx',
  'src/components/NyvoraMobileShell.tsx',
  'src/lib/firebaseBackendProvider.ts',
  'src/lib/firebaseClient.ts',
  'src/lib/firebaseGameRestoration.ts',
  'server/firebaseAuthVerifier.ts',
  'server/ownerAccountingService.ts',
  'server/emailService.ts',
]) {
  rewrite(file, assetRefs);
}

// ------------------------------------------------- generator references ---
rewrite('server/nyvoraAiService.ts', [["'User-Agent': 'aistudio-build'", "'User-Agent': 'nyvora-app'"]]);
rewrite('server/prizeImageService.ts', [["'User-Agent': 'aistudio-build'", "'User-Agent': 'nyvora-app'"]]);
rewrite('server/fd53Client.ts', [
  ['in AI Studio Secrets and restart the server', 'in the server environment secrets and restart the server'],
]);
rewrite('server/paymentWebhooks.ts', [
  [
    'Persists via active PaymentService (Google AI Studio SQLite or FD53).',
    'Persists via the active PaymentService (SQLite ledger or FD53).',
  ],
]);
rewrite('server.ts', [
  [
    'PaymentService (Google AI Studio SQLite or FD53)',
    'PaymentService (SQLite ledger or FD53)',
  ],
]);
rewrite('scripts/testPaymentWebhooks.ts', [
  ['TEST SET 5: AISTUDIO SQLITE PAYMENT PROVIDER & ATOMIC DEBITS', 'TEST SET 5: SQLITE PAYMENT PROVIDER & ATOMIC DEBITS'],
  ['TEST SET 5: AISTUDIO SQLITE PROVIDER & ATOMIC DEBITS', 'TEST SET 5: SQLITE PROVIDER & ATOMIC DEBITS'],
]);

// Payment provider: file and class names, not the persisted backend id.
renameAsset('server/payments/aiStudioSqliteProvider.ts', 'server/payments/sqlitePaymentProvider.ts');
rewrite('server/payments/sqlitePaymentProvider.ts', [
  ['export class AiStudioSqlitePaymentProvider implements PaymentProvider {', 'export class SqlitePaymentProvider implements PaymentProvider {'],
  ["'Google AI Studio Server Backend (SQLite Ledger)'", "'Nyvora Server Backend (SQLite Ledger)'"],
  ["'Google AI Studio SQLite payment ledger healthy'", "'Nyvora SQLite payment ledger healthy'"],
]);
rewrite('server/paymentReadiness.ts', [
  ['Google AI Studio SQLite payment store unavailable', 'Nyvora payment store unavailable'],
  ['const isAiStudio = readiness.paymentBackendProvider', 'const isSqliteLedger = readiness.paymentBackendProvider'],
  ["isAiStudio ? 'Google AI Studio Backend' : 'FD53'", "isSqliteLedger ? 'Nyvora Backend' : 'FD53'"],
  ['isAiStudio ?', 'isSqliteLedger ?'],
]);

// ------------------------------------------------------- realtime pong ---
// The realtime client sends an application heartbeat; the room server answers
// it so an idle-but-healthy socket is distinguishable from a dead one.
const serverFile = 'server.ts';
if (existsSync(at(serverFile))) {
  const source = readFileSync(at(serverFile), 'utf8');
  const anchor = `        const data = JSON.parse(raw.toString()) as { type?: string; payload?: Record<string, unknown> };\n        if (data.type === 'room:join' && data.payload?.cardId) {`;
  const withPong = `        const data = JSON.parse(raw.toString()) as { type?: string; payload?: Record<string, unknown> };\n        // Application heartbeat: lets the client detect a half-open socket even\n        // when the room is quiet.\n        if (data.type === 'ping' || data.type === 'realtime:ping') {\n          if (ws.readyState === WebSocket.OPEN) {\n            ws.send(JSON.stringify({ type: 'pong', payload: { at: Date.now() } }));\n          }\n          return;\n        }\n        if (data.type === 'room:join' && data.payload?.cardId) {`;
  if (source.includes(anchor)) {
    writeFileSync(at(serverFile), source.replace(anchor, withPong));
    log('added realtime heartbeat responder to server.ts');
  } else if (!source.includes("data.type === 'realtime:ping'")) {
    log('WARNING: heartbeat responder anchor not found in server.ts');
  }
}

// -------------------------------------------------------------- verify ---
const forbidden = ['/assets/aistudio/', 'lexus_rx350_exterior_', 'lexus_rx350_interior_'];
for (const file of ['index.html', 'src/components/NyvoraLogo.tsx']) {
  if (!existsSync(at(file))) continue;
  const text = readFileSync(at(file), 'utf8');
  for (const needle of forbidden) {
    if (text.includes(needle)) {
      console.error(`[normalize-assets] ${file} still references ${needle}`);
      process.exit(1);
    }
  }
}
log('done');
