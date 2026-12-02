export type BackendMode = 'firebase' | 'fd53';

const RAW_MODE = (
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_BACKEND_MODE) ||
  'firebase'
)
  .toString()
  .trim()
  .toLowerCase();

export const BACKEND_MODE: BackendMode = RAW_MODE === 'fd53' ? 'fd53' : 'firebase';

export const OWNER_BOOTSTRAP_EMAIL = 'ezehc510@gmail.com';

export function isFirebaseBackend(): boolean {
  return BACKEND_MODE === 'firebase';
}

export function isFd53Backend(): boolean {
  return BACKEND_MODE === 'fd53';
}
