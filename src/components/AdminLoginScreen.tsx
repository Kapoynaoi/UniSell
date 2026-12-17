import { useState, type FormEvent } from 'react';
import { ArrowLeft, Lock, ShieldCheck } from 'lucide-react';
import { adminApi, setAdminToken } from '../adminApiClient';
import type { AdminAuthStatus, AdminIdentity } from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';

interface AdminLoginScreenProps {
  authStatus: AdminAuthStatus;
  onAuthenticated: (admin: AdminIdentity) => void;
  onRefreshStatus: () => Promise<void>;
}

export function AdminLoginScreen({
  authStatus,
  onAuthenticated,
  onRefreshStatus,
}: AdminLoginScreenProps) {
  const isSetupMode = authStatus.requiresSetup;

  const [name, setName] = useState('UniSell Administrator');
  const [email, setEmail] = useState(authStatus.adminEmail ?? '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleGoogleCredential(idToken: string) {
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const result = await adminApi.loginWithGoogle(idToken);
      setAdminToken(result.token);
      await onRefreshStatus().catch(() => undefined);
      onAuthenticated(result.admin);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Google Sign-In is not authorized for this account.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      setError('Enter a valid administrator email address.');
      return;
    }

    if (isSetupMode) {
      if (password.length < 8) {
        setError('Administrator password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Password confirmation does not match.');
        return;
      }
    } else if (!password) {
      setError('Enter your administrator password.');
      return;
    }

    setSubmitting(true);
    try {
      const result = isSetupMode
        ? await adminApi.setupAdmin({
            name: name.trim() || 'UniSell Administrator',
            email: normalizedEmail,
            password,
          })
        : await adminApi.login({
            email: normalizedEmail,
            password,
          });

      setAdminToken(result.token);
      await onRefreshStatus().catch(() => undefined);
      onAuthenticated(result.admin);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between px-4 py-8">
      <div className="max-w-md w-full mx-auto flex items-center justify-between">
        <a
          href="/"
          aria-label="Go to Student Marketplace"
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 hover:text-slate-900 rounded-lg transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Student Marketplace
        </a>
        <span className="text-xs font-medium text-slate-500">UniSell · DOrSU</span>
      </div>

      <div className="max-w-md w-full mx-auto my-8 bg-white border border-slate-200 rounded-xl p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-lg bg-[#0E6A5F] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              {isSetupMode ? 'Initialize Admin Account' : 'Administrator Sign In'}
            </h1>
            <p className="text-sm text-slate-500">
              {isSetupMode
                ? 'Set up the dedicated administrator credential for UniSell.'
                : 'Restricted to authorized UniSell marketplace administrators.'}
            </p>
          </div>
        </div>

        {error ? (
          <div
            role="alert"
            className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700"
          >
            {error}
          </div>
        ) : null}

        <div className="mb-6 space-y-3">
          <div className="text-xs font-medium text-slate-700">
            Authorized Administrator Google Sign-In
          </div>
          {authStatus.googleEnabled && authStatus.googleClientId ? (
            <>
              <GoogleSignInButton
                clientId={authStatus.googleClientId}
                disabled={submitting}
                onCredential={(token) => void handleGoogleCredential(token)}
                onError={(msg) => setError(msg)}
              />
              <p className="text-xs text-slate-500 text-center">
                {authStatus.allowlistConfigured
                  ? 'Personal Gmail or custom emails on the server allowlist are accepted.'
                  : 'Set ADMIN_ALLOWED_EMAILS on the server to authorize administrator Google accounts.'}
              </p>
            </>
          ) : (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed">
              Google Sign-In is ready once <code className="font-mono">GOOGLE_CLIENT_ID</code> and{' '}
              <code className="font-mono">ADMIN_ALLOWED_EMAILS</code> are set on the server.
            </div>
          )}
        </div>

        <div className="relative mb-5">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-slate-200" />
          </div>
          <div className="relative flex justify-center text-xs">
            <span className="px-2.5 bg-white text-slate-400">or use administrator password</span>
          </div>
        </div>

        {isSetupMode ? (
          <div className="mb-5 p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed">
            First-run setup: create a dedicated administrator login (separate from student
            accounts). Password is salted and hashed on the server.
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          {isSetupMode ? (
            <div>
              <label
                htmlFor="admin-name"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Administrator Name
              </label>
              <input
                id="admin-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E6A5F]/20 focus:border-[#0E6A5F]"
                placeholder="UniSell Administrator"
              />
            </div>
          ) : null}

          <div>
            <label
              htmlFor="admin-email"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Administrator Email
            </label>
            <input
              id="admin-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E6A5F]/20 focus:border-[#0E6A5F]"
              placeholder="admin@dorsu.edu.ph"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Password
            </label>
            <input
              id="admin-password"
              type="password"
              required
              autoComplete={isSetupMode ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E6A5F]/20 focus:border-[#0E6A5F]"
              placeholder={isSetupMode ? 'Minimum 8 characters' : 'Enter administrator password'}
            />
          </div>

          {isSetupMode ? (
            <div>
              <label
                htmlFor="admin-password-confirm"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Confirm Password
              </label>
              <input
                id="admin-password-confirm"
                type="password"
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0E6A5F]/20 focus:border-[#0E6A5F]"
                placeholder="Re-enter administrator password"
              />
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0E6A5F] hover:bg-[#0B574E] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            {submitting
              ? isSetupMode
                ? 'Creating Administrator...'
                : 'Verifying...'
              : isSetupMode
                ? 'Create Administrator Account'
                : 'Sign In to Admin Dashboard'}
          </button>
        </form>

        <p className="mt-5 text-xs text-slate-500 text-center">
          Ordinary student accounts are strictly blocked from administrator access.
        </p>
      </div>

      <div className="max-w-md w-full mx-auto text-center text-xs text-slate-400">
        UniSell DOrSU Student Marketplace · Administration Console
      </div>
    </div>
  );
}
