import fs from 'fs';
import { getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

function loadFirebaseConfig(): { projectId?: string } {
  try {
    const raw = fs.readFileSync(new URL('../firebase-applet-config.json', import.meta.url), 'utf8');
    return JSON.parse(raw) as { projectId?: string };
  } catch {
    return { projectId: process.env.GOOGLE_CLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID };
  }
}

const firebaseConfig = loadFirebaseConfig();

let cachedAdminAuthApp: App | null = null;

function getFirebaseAuthAdminApp(): App | null {
  const projectId = String(firebaseConfig?.projectId || '').trim();
  if (!projectId || projectId === 'remixed-project-id') {
    return null;
  }
  if (cachedAdminAuthApp) return cachedAdminAuthApp;
  const appName = 'nyvora-auth-verifier';
  const existing = getApps().find((a) => a.name === appName);
  cachedAdminAuthApp = existing || initializeApp({ projectId }, appName);
  return cachedAdminAuthApp;
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

/**
 * Verifies a Firebase ID token using only projectId + public Google certs.
 * Uses single-argument verifyIdToken(token) (no checkRevoked=true), so zero IAM
 * roles are required and it works on both Starter Tier and billing-enabled projects.
 */
export async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseUser | null> {
  const cleanToken = String(token || '').trim();
  if (!cleanToken || cleanToken.split('.').length !== 3) {
    return null;
  }
  const app = getFirebaseAuthAdminApp();
  if (!app) return null;

  try {
    const decoded = await getAuth(app).verifyIdToken(cleanToken);
    if (!decoded?.uid) return null;
    const email = String(decoded.email || '').trim().toLowerCase();
    const name = String(decoded.name || (email ? email.split('@')[0] : 'NyvoraPlayer')).trim();
    return {
      uid: decoded.uid,
      email,
      emailVerified: Boolean(decoded.email_verified),
      name,
    };
  } catch {
    return null;
  }
}
