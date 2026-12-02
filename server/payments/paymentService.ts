import { AiStudioSqlitePaymentProvider } from './aiStudioSqliteProvider.ts';
import { Fd53PaymentProvider } from './fd53PaymentProvider.ts';
import type { PaymentBackendId, PaymentProvider } from './types.ts';

let cachedBackendId: PaymentBackendId | null = null;
let cachedProvider: PaymentProvider | null = null;
let cachedSqlitePath: string | null = null;

export function resolvePaymentBackendId(): PaymentBackendId {
  const configured = (process.env.PAYMENT_BACKEND_PROVIDER || 'aistudio').trim().toLowerCase();
  if (configured === 'fd53') {
    return 'fd53';
  }
  return 'aistudio';
}

export function getPaymentService(): PaymentProvider {
  const targetBackend = resolvePaymentBackendId();
  const currentSqlitePath = (process.env.PAYMENT_SQLITE_PATH || '').trim();

  if (
    cachedProvider &&
    cachedBackendId === targetBackend &&
    (targetBackend !== 'aistudio' || cachedSqlitePath === currentSqlitePath)
  ) {
    return cachedProvider;
  }

  cachedBackendId = targetBackend;
  cachedSqlitePath = currentSqlitePath;
  cachedProvider =
    targetBackend === 'fd53'
      ? new Fd53PaymentProvider()
      : new AiStudioSqlitePaymentProvider(currentSqlitePath || undefined);

  return cachedProvider;
}

export function resetPaymentServiceCache(): void {
  cachedBackendId = null;
  cachedProvider = null;
  cachedSqlitePath = null;
}

export * from './types.ts';
