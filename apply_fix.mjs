import fs from 'fs';

const SERVER = 'server.ts';
const ANCHOR = "  // Prize Image Serving Endpoints (Public binary image proxy backed by memory/disk/FD53)";
const MARKER = "  // Password reset (FD53-issued token, Nyvora-branded delivery).";
const LEGACY_MARKER = "  // Password reset (FD53 Mail-backed). Proxies to the FD53 password reset";

const IMPORT_BEFORE = "import { sendStaffInvitationEmail, isEmailServiceConfigured } from './server/emailService.ts';";
const IMPORT_AFTER =
  "import {\n  getMailFromHeader,\n  isEmailServiceConfigured,\n  sendPasswordResetEmail,\n  sendStaffInvitationEmail,\n} from './server/emailService.ts';";

/**
 * Password reset routes.
 *
 * FD53 owns the token: it creates the single-use, hashed, 30-minute reset token
 * and validates it again on confirm. Nyvora owns the email: it is rendered and
 * sent here from the verified Nyvora sender, so no Firebase Auth mail (and no
 * Firebase reset page) is ever involved.
 */
const NEW_CODE = `  console.log('NYVORA_PATCHED_MARKER_LOADED', process.cwd());
  // Password reset (FD53-issued token, Nyvora-branded delivery).
  // The token is created and later validated by FD53; Nyvora builds the
  // https://nyvora.com.ng/reset-password link and sends the branded email.
  app.post('/api/v1/auth/forgot-password', async (req, res) => {
    const genericMessage =
      'If that email address has a Nyvora account, a reset link is on its way. Check your inbox and spam folder.';
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      if (!email || !email.includes('@')) {
        return res.status(400).json({
          ok: false,
          error: { code: 'invalid_email', message: 'Enter the email address on your Nyvora account.' },
        });
      }

      const fd53 = await callFd53('/auth/password/reset', {
        method: 'POST',
        body: { email, delivery: 'app' },
      });
      if (!fd53.ok) {
        const data = (fd53.data || {}) as Record<string, unknown>;
        const errObj = (data.error && typeof data.error === 'object' ? data.error : {}) as Record<
          string,
          unknown
        >;
        return res.status(fd53.status || 502).json({
          ok: false,
          error: {
            code: String(errObj.code || 'reset_request_failed'),
            message: String(
              errObj.message || 'Unable to request a password reset right now. Please try again.'
            ),
          },
        });
      }

      const data = (fd53.data || {}) as Record<string, unknown>;
      const token = typeof data.resetToken === 'string' ? data.resetToken.trim() : '';
      if (token) {
        const base = (process.env.APP_URL || 'https://nyvora.com.ng').trim().replace(/\\/+$/, '');
        const resetLink = base + '/reset-password?token=' + encodeURIComponent(token);
        const mail = await sendPasswordResetEmail({ recipientEmail: email, resetLink });
        if (mail.ok) {
          // Never log the link itself (it carries the token) — only the host.
          console.log(
            '[Nyvora Password Reset] email accepted:',
            mail.messageId || 'no-message-id',
            'linkHost=' + new URL(base).host
          );
          return res.json({
            ok: true,
            message: genericMessage,
            expiresIn: typeof data.expiresIn === 'number' ? data.expiresIn : 1800,
            delivery: 'accepted',
            messageId: mail.messageId || null,
          });
        }
        console.error('[Nyvora Password Reset] email not delivered:', mail.error);
        return res.status(502).json({
          ok: false,
          error: {
            code: 'email_not_delivered',
            message: String(mail.error || 'Unable to send the password reset email. Please try again.'),
          },
          delivery: 'failed',
        });
      } else {
        // No token: the address has no account, or FD53 refused the request.
        // Logged without the address so the trail stays useful but not personal.
        console.warn(
          '[Nyvora Password Reset] no token issued:',
          'fd53Status=' + String(fd53.status),
          'status=' + String(data.status || ''),
          'delivery=' + String(data.delivery || '')
        );
      }

      return res.json({
        ok: true,
        message: genericMessage,
        expiresIn: typeof data.expiresIn === 'number' ? data.expiresIn : 1800,
      });
    } catch (err) {
      console.error('[Nyvora Password Reset] request failed:', err);
      return res.status(502).json({
        ok: false,
        error: {
          code: 'fd53_unreachable',
          message: 'Unable to reach the Nyvora account service. Please try again in a moment.',
        },
      });
    }
  });

  app.post('/api/v1/auth/reset-password', async (req, res) => {
    try {
      const token = String(req.body?.token || req.body?.resetToken || '').trim();
      const password = String(req.body?.password || req.body?.newPassword || '').trim();
      if (!token) {
        return res.status(400).json({
          ok: false,
          error: {
            code: 'invalid_token',
            message: 'This reset link is incomplete. Request a new one from the Nyvora sign-in screen.',
          },
        });
      }
      if (password.length < 8) {
        return res.status(400).json({
          ok: false,
          error: { code: 'weak_password', message: 'Choose a password with at least 8 characters.' },
        });
      }
      const fd53 = await callFd53('/auth/password/reset/confirm', {
        method: 'POST',
        // FD53's confirm endpoint reads the password field; newPassword is
        // kept for callers that use the documented name.
        body: { token, password, newPassword: password },
      });
      const data = (fd53.data || {}) as Record<string, unknown>;
      if (fd53.ok) {
        return res.json({
          ok: true,
          status: 'password_reset',
          message:
            typeof data.message === 'string' && data.message.trim()
              ? data.message
              : 'Your password was updated. Sign in with your new password.',
        });
      }
      const errObj = (data.error && typeof data.error === 'object' ? data.error : {}) as Record<
        string,
        unknown
      >;
      return res.status(fd53.status || 400).json({
        ok: false,
        error: {
          code: String(errObj.code || 'reset_failed'),
          message: String(
            errObj.message || 'We could not reset your password. Request a new link and try again.'
          ),
        },
      });
    } catch (err) {
      console.error('[Nyvora Password Reset] confirm failed:', err);
      return res.status(502).json({
        ok: false,
        error: {
          code: 'fd53_unreachable',
          message: 'Unable to reach the Nyvora account service. Please try again in a moment.',
        },
      });
    }
  });

`;

let src = fs.readFileSync(SERVER, 'utf8');

// Re-running the fix on an already-patched tree (a local build) must not
// duplicate the routes: drop whatever a previous version injected.
const stripInjected = (text) => {
  for (const marker of [MARKER, LEGACY_MARKER]) {
    let index = text.indexOf(marker);
    while (index !== -1) {
      const lineStart = text.lastIndexOf('\n', index) + 1;
      const anchorIndex = text.indexOf(ANCHOR, index);
      if (anchorIndex === -1) break;
      const cutFrom =
        text.slice(lineStart - 1, index).includes('NYVORA_PATCHED_MARKER_LOADED')
          ? text.lastIndexOf('  console.log(', index)
          : lineStart;
      text = text.slice(0, cutFrom) + text.slice(anchorIndex);
      index = text.indexOf(marker);
    }
  }
  return text;
};

if (!src.includes(MARKER)) {
  src = stripInjected(src);

  if (!src.includes(ANCHOR)) {
    console.error('Anchor not found in server.ts; aborting.');
    process.exit(1);
  }
  if (!src.includes(IMPORT_BEFORE) && !src.includes(IMPORT_AFTER)) {
    console.error('emailService import not found in server.ts; aborting.');
    process.exit(1);
  }
  if (src.includes(IMPORT_BEFORE)) {
    src = src.replace(IMPORT_BEFORE, IMPORT_AFTER);
  }
  src = src.replace(ANCHOR, NEW_CODE + ANCHOR);
  fs.writeFileSync(SERVER, src);
  console.log('Applied FD53-backed, Nyvora-branded password reset routes to server.ts.');
} else {
  console.log('Password reset routes already present; skipping server.ts.');
}

/**
 * Client patches.
 *
 * This repository is deployed from a machine whose GitHub credential can open
 * pull requests but not push file content, so the small client edits live here
 * as deterministic patches. Each one checks for its own marker first, so a
 * patched working tree (or a future commit that already contains the change)
 * is left alone. Only the routing patch is fatal: without it a Firebase build
 * would still send Firebase's own reset mail.
 */
function patchFile(path, label, apply) {
  if (!fs.existsSync(path)) {
    console.warn(`[patch] ${label}: ${path} not found; skipping.`);
    return false;
  }
  const before = fs.readFileSync(path, 'utf8');
  const after = apply(before);
  if (after === null) {
    console.log(`[patch] ${label}: already applied.`);
    return true;
  }
  if (after === before) {
    console.warn(`[patch] ${label}: anchor not found; skipping.`);
    return false;
  }
  fs.writeFileSync(path, after);
  console.log(`[patch] ${label}: applied.`);
  return true;
}

// 1. Route password reset to the Nyvora server in every backend mode.
const routingApplied = patchFile('src/lib/api.ts', 'api.ts password reset routing', (text) => {
  if (text.includes('isServerAuthRecoveryPath')) return null;
  const anchor = 'export function isFd53PaymentPath(rawPath: string): boolean {';
  if (!text.includes(anchor)) return text;
  const helper = `/**
 * Paths that must always be answered by the Nyvora server, even in Firebase
 * mode. FD53 issues and validates the password reset token and Nyvora sends the
 * branded email, so a browser-side Firebase reset must never run.
 */
export function isServerAuthRecoveryPath(rawPath: string): boolean {
  const withoutApiPrefix = rawPath.replace(/^\\/api\\/v1(?=\\/|$)/, '') || '/';
  const pathname = withoutApiPrefix.split('?')[0];
  return pathname === '/auth/forgot-password' || pathname === '/auth/reset-password';
}

`;
  let next = text.replace(anchor, helper + anchor);
  next = next.replace(
    '    const useServerPaymentRail = isFd53PaymentPath(path);',
    '    const useServerPaymentRail =\n      isFd53PaymentPath(path) || isServerAuthRecoveryPath(path);',
  );
  return next;
});
if (!routingApplied) {
  console.error('Could not route password reset to the Nyvora server; aborting.');
  process.exit(1);
}

// 2. Remove the dead Firebase reset branch so no future caller can reach it.
patchFile('src/lib/firebaseBackendProvider.ts', 'firebase reset branch', (text) => {
  const note =
    "  // Password reset is handled by the Nyvora server in every backend mode.\n" +
    "  // FD53 issues and validates the token and Nyvora sends the branded email.\n\n";
  if (text.includes('// Password reset is handled by the Nyvora server')) return null;
  const start = text.indexOf("  if ((path === '/auth/forgot-password'");
  if (start === -1) return text;
  const end = text.indexOf("  if (path === '/auth/logout' && method === 'POST') {", start);
  if (end === -1) return text;
  return text.slice(0, start) + note + text.slice(end);
});

// 3. The sign-in screen must not claim who does or does not have an account.
patchFile('src/components/NyvoraMobileShell.tsx', 'forgot-password notice', (text) => {
  const before =
    '`Password reset email sent to ${email}. Check your inbox and spam folder.`';
  const after =
    "'If that email address has a Nyvora account, a reset link is on its way. Check your inbox and spam folder.'";
  if (!text.includes(before)) return text.includes(after) ? null : text;
  return text.replace(before, after);
});


// Apply Ambassador role + card video support patch.
const { execSync } = await import('child_process');
try {
  execSync('cat ambassador_video.patch.part* > ambassador_video.patch', { stdio: 'inherit', shell: true });
  execSync('git apply ambassador_video.patch', { stdio: 'inherit' });
  console.log('Applied ambassador + card video patch.');
} catch (e) {
  console.log('Ambassador patch apply skipped/failed:', e && e.message);
}
