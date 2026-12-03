import { Fd53PaymentProvider } from './fd53PaymentProvider.ts';
import type { PaymentBackendId, PaymentProvider } from './types.ts';

let cachedProvider: PaymentProvider | null = null;

export function resolvePaymentBackendId(): PaymentBackendId {
  return 'fd53';
}

export function getPaymentService(): PaymentProvider {
  if (cachedProvider) return cachedProvider;
  cachedProvider = new Fd53PaymentProvider();
  return cachedProvider;
}

export function resetPaymentServiceCache(): void {
  cachedProvider = null;
}

export * from './types.ts';
