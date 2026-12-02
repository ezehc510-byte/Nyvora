import crypto from 'crypto';
import type { Fd53Row } from './fd53Client.ts';

export type StaffRole =
  | 'worker'
  | 'support'
  | 'moderator'
  | 'payments_assistant'
  | 'game_manager'
  | 'content_manager'
  | 'admin'
  | 'owner';
export type UserRole = 'player' | StaffRole;
export type StaffStatus = 'active' | 'pending' | 'suspended' | 'disabled';

export const DELEGATABLE_STAFF_PERMISSIONS = [
  'view_overview',
  'manage_cards',
  'manage_pricing',
  'manage_draws',
  'manage_announcements',
  'manage_users',
  'manage_support',
  'manage_modules',
  'view_financials',
  'manage_ads',
  'view_audit',
] as const;

export const OWNER_ONLY_PERMISSIONS = [
  'manage_staff',
  'owner_withdrawals',
  'manage_platform_config',
  'manage_migration',
] as const;

export const ALL_STAFF_PERMISSIONS = [
  ...DELEGATABLE_STAFF_PERMISSIONS,
  ...OWNER_ONLY_PERMISSIONS,
] as const;

export type StaffPermission = (typeof ALL_STAFF_PERMISSIONS)[number];
export type DelegatableStaffPermission = (typeof DELEGATABLE_STAFF_PERMISSIONS)[number];

const DELEGATABLE_SET = new Set<string>(DELEGATABLE_STAFF_PERMISSIONS);
const VALID_STAFF_ROLES = new Set<StaffRole>([
  'worker',
  'support',
  'moderator',
  'payments_assistant',
  'game_manager',
  'content_manager',
  'admin',
  'owner',
]);

export const ROLE_DEFAULT_PERMISSIONS: Record<StaffRole, StaffPermission[]> = {
  worker: ['view_overview', 'manage_support', 'manage_modules'],
  support: ['view_overview', 'manage_support', 'manage_announcements'],
  moderator: ['view_overview', 'manage_users', 'manage_support', 'manage_announcements', 'manage_ads'],
  payments_assistant: ['view_overview', 'view_financials', 'view_audit', 'manage_support'],
  game_manager: ['view_overview', 'manage_cards', 'manage_draws', 'manage_pricing'],
  content_manager: ['view_overview', 'manage_announcements', 'manage_ads', 'manage_modules'],
  admin: [
    'view_overview',
    'manage_cards',
    'manage_pricing',
    'manage_draws',
    'manage_announcements',
    'manage_users',
    'manage_support',
    'manage_modules',
    'view_financials',
    'manage_ads',
    'view_audit',
  ],
  owner: [...ALL_STAFF_PERMISSIONS],
};

export interface StaffMemberPublic {
  id: string;
  staffId: string;
  userId: string;
  email: string;
  username: string;
  role: StaffRole;
  permissions: StaffPermission[];
  status: StaffStatus;
  invitedBy: string;
  createdAt: string;
  updatedAt: string;
}

export function normalizeStaffRole(raw: unknown): StaffRole {
  const s = String(raw || 'worker').trim().toLowerCase() as StaffRole;
  return VALID_STAFF_ROLES.has(s) ? s : 'worker';
}

export function normalizeAssignableStaffRole(raw: unknown): Exclude<StaffRole, 'owner'> {
  const s = normalizeStaffRole(raw);
  return s === 'owner' ? 'admin' : s;
}

export function normalizeStaffStatus(raw: unknown): StaffStatus {
  const s = String(raw || 'active').trim().toLowerCase();
  return s === 'disabled' ? 'disabled' : 'active';
}

export function normalizeDelegatablePermissions(
  raw: unknown,
  fallbackRole: Exclude<StaffRole, 'owner'> = 'worker'
): DelegatableStaffPermission[] {
  let list: string[] = [];
  if (Array.isArray(raw)) {
    list = raw.map((item) => String(item || '').trim());
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        list = parsed.map((item) => String(item || '').trim());
      }
    } catch {
      list = raw.split(',').map((item) => item.trim());
    }
  } else {
    list = ROLE_DEFAULT_PERMISSIONS[fallbackRole] || [];
  }

  const unique = Array.from(
    new Set(list.filter((perm) => DELEGATABLE_SET.has(perm)))
  ) as DelegatableStaffPermission[];

  if (!unique.includes('view_overview')) {
    unique.unshift('view_overview');
  }
  return unique;
}

export function hashStaffPassword(plainPassword: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyStaffPassword(plainPassword: string, storedHash: string): boolean {
  try {
    const parts = String(storedHash || '').split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const [, salt, expectedHex] = parts;
    if (!salt || !expectedHex) return false;
    const derived = crypto.scryptSync(plainPassword, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function parseStaffPermissionsFromRow(row: Fd53Row): StaffPermission[] {
  const role = normalizeStaffRole(row.role);
  if (role === 'owner') return [...ALL_STAFF_PERMISSIONS];
  return normalizeDelegatablePermissions(
    row.permissionsjson,
    role
  );
}

export function sanitizeStaffMemberRow(row: Fd53Row): StaffMemberPublic {
  const role = normalizeStaffRole(row.role);
  return {
    id: String(row.id || ''),
    staffId: String(row.staffid || row.id || ''),
    userId: String(row.userid || ''),
    email: String(row.email || '').trim().toLowerCase(),
    username: String(row.username || 'Staff'),
    role,
    permissions: parseStaffPermissionsFromRow(row),
    status: normalizeStaffStatus(row.status),
    invitedBy: String(row.invitedby || ''),
    createdAt: String(row.createdat || ''),
    updatedAt: String(row.updatedat || ''),
  };
}

export function findMatchingStaffRow(
  rows: Fd53Row[],
  userId: string,
  email: string
): Fd53Row | undefined {
  const emailLower = email.trim().toLowerCase();
  return rows.find(
    (s) =>
      (userId && (String(s.userid || '') === userId || String(s.staffid || '') === userId)) ||
      (emailLower && String(s.email || '').trim().toLowerCase() === emailLower)
  );
}
