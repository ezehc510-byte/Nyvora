import React, { useMemo, useState } from 'react';
import { NyvoraLogo } from './NyvoraLogo';

type PageState =
  | { kind: 'form' }
  | { kind: 'saving' }
  | { kind: 'done'; message: string }
  | { kind: 'error'; message: string; canRetry: boolean };

/** Friendly copy for the typed errors FD53 returns from the confirm endpoint. */
function messageForCode(code: string, fallback: string): string {
  switch (code) {
    case 'token_expired':
      return 'This reset link has expired. Request a new one from the Nyvora sign-in screen.';
    case 'token_used':
      return 'This reset link was already used. Request a new one from the Nyvora sign-in screen.';
    case 'token_locked':
      return 'This reset link was locked after too many attempts. Request a new one from the Nyvora sign-in screen.';
    case 'invalid_token':
      return 'This reset link is not valid. Request a new one from the Nyvora sign-in screen.';
    case 'weak_password':
    case 'invalid_password':
      return fallback || 'Choose a password with at least 8 characters.';
    default:
      return fallback || 'We could not reset your password. Please try again.';
  }
}

/**
 * The page the reset email links to: `/reset-password?token=…`.
 *
 * It talks only to the Nyvora API (`/api/v1/auth/reset-password`), which hands
 * the token and the new password to FD53 for validation. Nothing here redirects
 * to Firebase or any other provider domain.
 */
export function ResetPasswordPage() {
  const token = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get('token')?.trim() || '';
    } catch {
      return '';
    }
  }, []);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [state, setState] = useState<PageState>({ kind: 'form' });
  const [showPassword, setShowPassword] = useState(false);

  const buttonLabel = state.kind === 'saving' ? 'Updating password…' : 'Set new password';

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (state.kind === 'saving') return;
    if (password.length < 8) {
      setState({ kind: 'error', message: 'Choose a password with at least 8 characters.', canRetry: true });
      return;
    }
    if (password !== confirm) {
      setState({ kind: 'error', message: 'Both passwords must match.', canRetry: true });
      return;
    }
    setState({ kind: 'saving' });
    try {
      const res = await fetch('/api/v1/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ token, newPassword: password }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: { code?: string; message?: string };
      };
      if (res.ok && body.ok !== false) {
        setState({
          kind: 'done',
          message: body.message || 'Your password was updated. Sign in with your new password.',
        });
        return;
      }
      const code = body.error?.code || `http_${res.status}`;
      setState({
        kind: 'error',
        message: messageForCode(code, body.error?.message || body.message || ''),
        canRetry: code !== 'token_expired' && code !== 'token_used' && code !== 'invalid_token' && code !== 'token_locked',
      });
    } catch {
      setState({
        kind: 'error',
        message: 'We could not reach Nyvora. Check your connection and try again.',
        canRetry: true,
      });
    }
  };

  return (
    <div className="min-h-screen bg-[#090B10] text-slate-100 flex flex-col">
      <header className="flex items-center justify-center px-6 h-20 border-b border-[#232A3B] bg-[#090B10]">
        <a href="/" className="inline-flex items-center hover:opacity-90 transition-opacity">
          <NyvoraLogo size="sm" showWordmark />
        </a>
      </header>

      <main className="flex-1 flex items-start justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-2xl border border-[#232A3B] bg-[#11151E] p-7 shadow-[0_24px_80px_rgba(0,0,0,0.55)]">
          {!token ? (
            <div className="space-y-4">
              <h1 className="text-xl font-extrabold text-white">This link is incomplete</h1>
              <p className="text-sm leading-6 text-slate-400">
                The reset link is missing its token. Open the newest password reset email from Nyvora, or
                request a fresh link from the sign-in screen.
              </p>
              <a
                href="/"
                className="inline-flex w-full items-center justify-center rounded-xl bg-amber-500 px-4 py-3 text-sm font-extrabold text-[#090B10] hover:bg-amber-400"
              >
                Back to Nyvora sign in
              </a>
            </div>
          ) : state.kind === 'done' ? (
            <div className="space-y-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-xl">
                ✓
              </div>
              <h1 className="text-xl font-extrabold text-white">Password updated</h1>
              <p className="text-sm leading-6 text-slate-400">{state.message}</p>
              <p className="text-xs leading-5 text-slate-500">
                For your security, every other device signed in to this account was signed out.
              </p>
              <a
                href="/"
                className="inline-flex w-full items-center justify-center rounded-xl bg-amber-500 px-4 py-3 text-sm font-extrabold text-[#090B10] hover:bg-amber-400"
              >
                Sign in to Nyvora
              </a>
            </div>
          ) : (
            <form className="space-y-5" onSubmit={submit}>
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-amber-500">Account security</p>
                <h1 className="text-2xl font-extrabold text-white">Reset your password</h1>
                <p className="text-sm leading-6 text-slate-400">
                  Choose a new password for your Nyvora account. This link works once and expires shortly
                  after it was sent.
                </p>
              </div>

              <label className="block space-y-2">
                <span className="text-xs font-semibold text-slate-300">New password</span>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete="new-password"
                    autoFocus
                    placeholder="At least 8 characters"
                    className="w-full rounded-xl border border-[#232A3B] bg-[#0D1017] px-4 py-3 pr-16 text-sm text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold uppercase tracking-wide text-slate-400 hover:text-amber-400"
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </label>

              <label className="block space-y-2">
                <span className="text-xs font-semibold text-slate-300">Confirm new password</span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  autoComplete="new-password"
                  placeholder="Re-enter the same password"
                  className="w-full rounded-xl border border-[#232A3B] bg-[#0D1017] px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </label>

              {state.kind === 'error' && (
                <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs leading-5 text-rose-200">
                  {state.message}
                </p>
              )}

              <button
                type="submit"
                disabled={state.kind === 'saving'}
                className="inline-flex w-full items-center justify-center rounded-xl bg-amber-500 px-4 py-3 text-sm font-extrabold text-[#090B10] hover:bg-amber-400 disabled:opacity-60"
              >
                {buttonLabel}
              </button>

              <p className="text-center text-xs leading-5 text-slate-500">
                Nyvora will never ask for your password by email, chat or phone.
              </p>
            </form>
          )}
        </div>
      </main>

      <footer className="px-6 py-6 text-center text-[11px] text-slate-600">
        Nyvora · nyvora.com.ng
      </footer>
    </div>
  );
}

export default ResetPasswordPage;
