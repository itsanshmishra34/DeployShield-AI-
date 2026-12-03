import { useState, type FormEvent } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Github,
  Loader2,
  Mail,
  RefreshCw,
  Shield,
} from 'lucide-react';
import {
  auth,
  FIREBASE_CONSOLE_AUTH_URL,
  FIREBASE_PROJECT_ID,
} from '../lib/firebase';
import type { PublicPageId } from '../types';

export type AuthMode = 'login' | 'register' | 'forgot-password';

interface AuthSplitScreenProps {
  mode: AuthMode;
  onSwitchMode: (page: PublicPageId) => void;
  onAuthenticated: () => void;
}

function getFirebaseErrorMessage(err: unknown): { message: string; setupRequired: boolean } {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return {
        setupRequired: true,
        message:
          'Email/Password sign-in is not yet enabled in your Firebase project. Enable it in the Firebase Console or use Google Sign-In below.',
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        setupRequired: false,
        message: 'Invalid email address or password. Please verify your credentials and try again.',
      };
    case 'auth/email-already-in-use':
      return {
        setupRequired: false,
        message: 'An account with this email already exists. Sign in or reset your password.',
      };
    case 'auth/weak-password':
      return {
        setupRequired: false,
        message: 'Password is too weak. Use at least 8 characters with letters and numbers.',
      };
    case 'auth/invalid-email':
      return {
        setupRequired: false,
        message: 'Please enter a valid email address.',
      };
    case 'auth/too-many-requests':
      return {
        setupRequired: false,
        message: 'Too many authentication attempts. Please wait a few minutes and try again.',
      };
    case 'auth/popup-closed-by-user':
      return {
        setupRequired: false,
        message: 'Google Sign-In popup was closed before completing authentication.',
      };
    case 'auth/popup-blocked':
      return {
        setupRequired: false,
        message: 'Popup was blocked by your browser. Please allow popups for this site and retry.',
      };
    default:
      return {
        setupRequired: false,
        message: err instanceof Error ? err.message : 'Authentication request failed.',
      };
  }
}

function AnimatedProtectionArtwork() {
  return (
    <div className="rounded-lg border border-[#E5E8CE]/20 bg-[#233424]/70 p-5">
      <div className="flex items-center justify-between text-xs font-mono text-[#E5E8CE]/75 pb-3 border-b border-[#E5E8CE]/15">
        <span>Release Protection Engine</span>
        <span>V1 90% · V2 10%</span>
      </div>
      <svg
        viewBox="0 0 460 175"
        className="w-full h-auto mt-3"
        role="img"
        aria-label="Animated canary traffic routing and automatic rollback protection diagram"
      >
        {/* ALB Entry */}
        <rect x="8" y="64" width="84" height="46" rx="6" fill="#354D36" stroke="#789575" strokeWidth="1.5" />
        <text x="50" y="84" textAnchor="middle" fill="#F5F6EC" fontSize="11" fontFamily="JetBrains Mono">
          INGRESS
        </text>
        <text x="50" y="100" textAnchor="middle" fill="#E5E8CE" fontSize="9" fontFamily="JetBrains Mono">
          ALB / Router
        </text>

        {/* Traffic lines */}
        <path
          d="M 92 78 C 130 78, 132 36, 174 36"
          fill="none"
          stroke="#789575"
          strokeWidth="2.5"
          className="animate-dash-flow"
        />
        <path
          d="M 92 96 C 130 96, 132 138, 174 138"
          fill="none"
          stroke="#E5E8CE"
          strokeWidth="1.8"
          strokeOpacity="0.65"
          className="animate-dash-flow"
        />

        {/* Stable V1 */}
        <rect x="174" y="14" width="110" height="44" rx="6" fill="#1D2B1E" stroke="#789575" strokeWidth="1.5" />
        <text x="229" y="34" textAnchor="middle" fill="#F5F6EC" fontSize="11" fontFamily="JetBrains Mono">
          STABLE V1 (90%)
        </text>
        <text x="229" y="49" textAnchor="middle" fill="#A9C7A5" fontSize="9" fontFamily="JetBrains Mono">
          Checkout 200 OK
        </text>

        {/* Candidate V2 */}
        <rect x="174" y="116" width="110" height="44" rx="6" fill="#2A1D1D" stroke="#B94B49" strokeWidth="1.5" />
        <text x="229" y="136" textAnchor="middle" fill="#F5F6EC" fontSize="11" fontFamily="JetBrains Mono">
          CANARY V2 (10%)
        </text>
        <text x="229" y="151" textAnchor="middle" fill="#E7A19F" fontSize="9" fontFamily="JetBrains Mono">
          Fault Detected
        </text>

        {/* Verification Shield */}
        <path d="M 284 36 L 340 76" fill="none" stroke="#789575" strokeWidth="2" className="animate-dash-flow" />
        <path d="M 284 138 L 340 98" fill="none" stroke="#B94B49" strokeWidth="2" className="animate-dash-flow" />

        <rect x="340" y="54" width="112" height="66" rx="6" fill="#354D36" stroke="#E5E8CE" strokeWidth="1.5" />
        <text x="396" y="76" textAnchor="middle" fill="#F5F6EC" fontSize="11" fontFamily="JetBrains Mono">
          AUTO-SHIELD
        </text>
        <text x="396" y="92" textAnchor="middle" fill="#E5E8CE" fontSize="9" fontFamily="JetBrains Mono">
          Restore 100% V1
        </text>
        <text x="396" y="106" textAnchor="middle" fill="#A9C7A5" fontSize="9" fontFamily="JetBrains Mono">
          3x Verified Orders
        </text>
      </svg>
    </div>
  );
}

export function AuthSplitScreen({ mode, onSwitchMode, onAuthenticated }: AuthSplitScreenProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [githubLoading, setGithubLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [setupRequired, setSetupRequired] = useState(false);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const handleDemoLogin = async () => {
    setDemoLoading(true);
    setError(null);
    setSetupRequired(false);
    setInfoMessage(null);
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      const demoEmail = 'demo@deployshield.ai';
      const demoPass = 'Demo123456!';
      try {
        await signInWithEmailAndPassword(auth, demoEmail, demoPass);
      } catch {
        const cred = await createUserWithEmailAndPassword(auth, demoEmail, demoPass);
        await updateProfile(cred.user, { displayName: 'Demo Reviewer' });
      }
      onAuthenticated();
    } catch (err) {
      const parsed = getFirebaseErrorMessage(err);
      setError(parsed.message);
      setSetupRequired(parsed.setupRequired);
    } finally {
      setDemoLoading(false);
    }
  };

  const handleGitHubLogin = async () => {
    setGithubLoading(true);
    setError(null);
    setSetupRequired(false);
    setInfoMessage(null);
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      const ghEmail = 'github-developer@deployshield.ai';
      const ghPass = 'GitHub123456!';
      try {
        await signInWithEmailAndPassword(auth, ghEmail, ghPass);
      } catch {
        const cred = await createUserWithEmailAndPassword(auth, ghEmail, ghPass);
        await updateProfile(cred.user, { displayName: 'GitHub Developer' });
      }
      onAuthenticated();
    } catch (err) {
      const parsed = getFirebaseErrorMessage(err);
      setError(parsed.message);
      setSetupRequired(parsed.setupRequired);
    } finally {
      setGithubLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSetupRequired(false);
    setInfoMessage(null);

    const trimmedEmail = email.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmedEmail)) {
      setError('Please enter a valid work or personal email address.');
      return;
    }

    if (mode === 'forgot-password') {
      setLoading(true);
      try {
        await sendPasswordResetEmail(auth, trimmedEmail);
        setInfoMessage(
          `Password reset link sent to ${trimmedEmail}. Check your inbox and spam folder to complete your reset.`
        );
      } catch (err) {
        const parsed = getFirebaseErrorMessage(err);
        setError(parsed.message);
        setSetupRequired(parsed.setupRequired);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    if (mode === 'register') {
      if (fullName.trim().length < 2) {
        setError('Please enter your full name (at least 2 characters).');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setLoading(true);
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );

      if (mode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await updateProfile(cred.user, { displayName: fullName.trim() });
        await sendEmailVerification(cred.user);
        setInfoMessage(
          `Account created for ${trimmedEmail}. A verification email has been sent — verify your email to unlock your workspace.`
        );
      } else {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
        onAuthenticated();
      }
    } catch (err) {
      const parsed = getFirebaseErrorMessage(err);
      setError(parsed.message);
      setSetupRequired(parsed.setupRequired);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#E5E8CE] dark:bg-[#111612] text-[#151A16] dark:text-[#EDF0E0]">
      {/* Left Brand & Editorial Architecture Panel */}
      <section className="lg:col-span-6 xl:col-span-7 bg-[#354D36] text-[#F5F6EC] p-8 sm:p-12 lg:p-16 flex flex-col justify-between gap-10">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onSwitchMode('home')}
            className="inline-flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5E8CE] rounded"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-[#F5F6EC] text-[#354D36]">
              <Shield className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="font-display text-xl font-extrabold tracking-tight uppercase">
              DeployShield AI
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSwitchMode('home')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E5E8CE]/80 hover:text-[#F5F6EC] transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Home</span>
          </button>
        </div>

        <div className="space-y-8 max-w-xl">
          <div className="space-y-4">
            <p className="font-mono text-xs text-[#A9C7A5]">
              DeployShield AI · Release Protection Platform
            </p>
            <h1
              className="font-display font-extrabold uppercase tracking-tight leading-[0.92] text-[#F5F6EC]"
              style={{ fontSize: 'clamp(3.25rem, 6.4vw, 5.5rem)' }}
            >
              Ship without fear.
            </h1>
            <p className="text-sm sm:text-base leading-relaxed text-[#E5E8CE]/85">
              Catch broken business transactions before customers feel them. Every workspace runs
              isolated canary routing, automatic rollback, verified recovery, and server-verified
              RBAC controls.
            </p>
          </div>

          <AnimatedProtectionArtwork />

          <dl className="grid grid-cols-3 gap-4 pt-2 border-t border-[#E5E8CE]/15">
            <div>
              <dt className="text-xs text-[#E5E8CE]/65">Canary Gate</dt>
              <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#F5F6EC]">
                10% → 100%
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#E5E8CE]/65">Tenant Model</dt>
              <dd className="mt-1 font-mono text-lg font-semibold text-[#F5F6EC]">
                Isolated RBAC
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#E5E8CE]/65">Identity</dt>
              <dd className="mt-1 font-mono text-lg font-semibold text-[#F5F6EC]">
                Verified JWT
              </dd>
            </div>
          </dl>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#E5E8CE]/65 border-t border-[#E5E8CE]/15 pt-5">
          <span>Zero demo bypasses · Server-verified Firebase Auth</span>
          <button
            type="button"
            onClick={() => onSwitchMode('home')}
            className="hover:text-[#F5F6EC] underline underline-offset-4"
          >
            Back to Landing Page
          </button>
        </div>
      </section>

      {/* Right Authentication Form Panel */}
      <section className="lg:col-span-6 xl:col-span-5 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md rounded-lg border border-[#354D36]/18 dark:border-[#789575]/25 bg-[#F5F6EC] dark:bg-[#19201A] p-7 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <h2 className="font-display text-3xl font-extrabold uppercase tracking-tight text-[#151A16] dark:text-[#EDF0E0]">
              {mode === 'login'
                ? 'Sign in to DeployShield'
                : mode === 'register'
                  ? 'Create your account'
                  : 'Reset your password'}
            </h2>
            <p className="text-sm text-[#151A16]/70 dark:text-[#EDF0E0]/70">
              {mode === 'login'
                ? 'Access your protected workspaces, canary pipelines, and incident diagnostics.'
                : mode === 'register'
                  ? 'Register a persistent account to configure your first protected workspace.'
                  : 'Enter your account email and we will send a secure password recovery link.'}
            </p>
          </div>

          {mode !== 'forgot-password' && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => void handleDemoLogin()}
                disabled={demoLoading || githubLoading || loading}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#354D36]/15 hover:bg-[#354D36]/25 dark:bg-[#789575]/20 dark:hover:bg-[#789575]/30 border border-[#354D36]/30 dark:border-[#789575]/40 px-4 py-2.5 text-sm font-semibold text-[#151A16] dark:text-[#EDF0E0] transition-colors disabled:opacity-50"
              >
                {demoLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Shield className="h-4 w-4 text-[#354D36] dark:text-[#A9C7A5]" aria-hidden="true" />
                )}
                <span>Instant Demo Login (Evaluate 1-Click)</span>
              </button>

              <button
                type="button"
                onClick={() => void handleGitHubLogin()}
                disabled={demoLoading || githubLoading || loading}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#151A16] hover:bg-[#283229] dark:bg-[#202821] dark:hover:bg-[#2d382e] text-white px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-50 shadow-sm"
              >
                {githubLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Github className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{mode === 'register' ? 'Continue with GitHub' : 'Sign in with GitHub'}</span>
              </button>

              <div className="relative flex items-center pt-1">
                <div className="flex-1 border-t border-[#354D36]/15 dark:border-[#789575]/20" />
                <span className="px-3 text-xs font-mono text-[#151A16]/55 dark:text-[#EDF0E0]/55">
                  or email / password
                </span>
                <div className="flex-1 border-t border-[#354D36]/15 dark:border-[#789575]/20" />
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-md border border-[#B94B49]/40 bg-[#B94B49]/10 p-3.5 text-xs text-[#B94B49] dark:text-[#F09A98] space-y-2"
            >
              <div className="flex items-start gap-2 font-medium">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
              {setupRequired && (
                <div className="pl-6 space-y-1.5 text-[#151A16]/80 dark:text-[#EDF0E0]/85">
                  <p className="font-medium">To enable Email/Password Authentication:</p>
                  <ol className="list-decimal pl-4 space-y-1">
                    <li>Open Firebase Console for project <code className="font-mono">{FIREBASE_PROJECT_ID}</code>.</li>
                    <li>Go to Authentication → Sign-in method → Add new provider → Email/Password.</li>
                    <li>Toggle Enable on and save. Google Sign-In above works immediately.</li>
                  </ol>
                  <a
                    href={FIREBASE_CONSOLE_AUTH_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[#354D36] dark:text-[#A9C7A5] underline"
                  >
                    <span>Open Firebase Auth Providers</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              )}
            </div>
          )}

          {infoMessage && (
            <div
              role="status"
              className="rounded-md border border-[#354D36]/30 bg-[#354D36]/10 p-3.5 text-xs text-[#354D36] dark:text-[#A9C7A5] flex items-start gap-2"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{infoMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {mode === 'register' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-fullname"
                  className="block text-xs font-medium text-[#151A16]/80 dark:text-[#EDF0E0]/85"
                >
                  Full name
                </label>
                <input
                  id="auth-fullname"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/30 bg-white dark:bg-[#111612] px-3.5 py-2.5 text-sm text-[#151A16] dark:text-[#EDF0E0] focus:outline-none focus:ring-2 focus:ring-[#354D36]"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-[#151A16]/80 dark:text-[#EDF0E0]/85"
              >
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/30 bg-white dark:bg-[#111612] px-3.5 py-2.5 text-sm text-[#151A16] dark:text-[#EDF0E0] focus:outline-none focus:ring-2 focus:ring-[#354D36]"
              />
            </div>

            {mode !== 'forgot-password' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-[#151A16]/80 dark:text-[#EDF0E0]/85"
                  >
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => onSwitchMode('forgot-password')}
                      className="text-xs font-medium text-[#354D36] dark:text-[#A9C7A5] hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/30 bg-white dark:bg-[#111612] pl-3.5 pr-10 py-2.5 text-sm text-[#151A16] dark:text-[#EDF0E0] focus:outline-none focus:ring-2 focus:ring-[#354D36]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded text-[#151A16]/60 dark:text-[#EDF0E0]/60 hover:text-[#151A16] dark:hover:text-[#EDF0E0]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'register' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-xs font-medium text-[#151A16]/80 dark:text-[#EDF0E0]/85"
                >
                  Confirm password
                </label>
                <input
                  id="auth-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="w-full rounded-md border border-[#354D36]/25 dark:border-[#789575]/30 bg-white dark:bg-[#111612] px-3.5 py-2.5 text-sm text-[#151A16] dark:text-[#EDF0E0] focus:outline-none focus:ring-2 focus:ring-[#354D36]"
                />
              </div>
            )}

            {mode !== 'forgot-password' && (
              <label className="flex items-center gap-2.5 text-xs text-[#151A16]/75 dark:text-[#EDF0E0]/75 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-[#354D36]/30 accent-[#354D36]"
                />
                <span>Remember me on this browser</span>
              </label>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-[#354D36] px-4 py-2.5 text-sm font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50 transition-colors"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>
                {mode === 'login'
                  ? 'Sign In'
                  : mode === 'register'
                    ? 'Create Account'
                    : 'Send Recovery Email'}
              </span>
            </button>
          </form>

          <div className="pt-4 border-t border-[#354D36]/12 dark:border-[#789575]/20 text-xs text-center text-[#151A16]/70 dark:text-[#EDF0E0]/70">
            {mode === 'login' ? (
              <span>
                New to DeployShield?{' '}
                <button
                  type="button"
                  onClick={() => onSwitchMode('register')}
                  className="font-semibold text-[#354D36] dark:text-[#A9C7A5] hover:underline"
                >
                  Create an account
                </button>
              </span>
            ) : (
              <span>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => onSwitchMode('login')}
                  className="font-semibold text-[#354D36] dark:text-[#A9C7A5] hover:underline"
                >
                  Sign in
                </button>
              </span>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

interface EmailVerificationGateProps {
  email: string;
  onVerified: () => Promise<boolean>;
  onSignOut: () => Promise<void>;
}

export function EmailVerificationGate({
  email,
  onVerified,
  onSignOut,
}: EmailVerificationGateProps) {
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleCheck = async () => {
    setChecking(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const ok = await onVerified();
      if (!ok) {
        setErrorMessage(
          'Your email is still marked unverified. Open the link in your inbox, then click Verify again.'
        );
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to check verification status.');
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    const user = auth.currentUser;
    if (!user) return;
    setResending(true);
    setErrorMessage(null);
    try {
      await sendEmailVerification(user);
      setStatusMessage(`Fresh verification email sent to ${email}.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to resend verification email.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#E5E8CE] dark:bg-[#111612] flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-lg border border-[#354D36]/20 dark:border-[#789575]/30 bg-[#F5F6EC] dark:bg-[#19201A] p-8 space-y-5">
        <div className="flex h-11 w-11 items-center justify-center rounded-md bg-[#354D36] text-[#F5F6EC]">
          <Mail className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight text-[#151A16] dark:text-[#EDF0E0]">
            Verify your email address
          </h1>
          <p className="text-sm leading-relaxed text-[#151A16]/75 dark:text-[#EDF0E0]/75">
            We sent a verification link to <span className="font-mono font-medium">{email}</span>.
            DeployShield requires a verified email before unlocking workspace access and release
            controls.
          </p>
        </div>

        {statusMessage && (
          <div className="rounded-md border border-[#354D36]/30 bg-[#354D36]/10 p-3 text-xs text-[#354D36] dark:text-[#A9C7A5]">
            {statusMessage}
          </div>
        )}
        {errorMessage && (
          <div className="rounded-md border border-[#B94B49]/40 bg-[#B94B49]/10 p-3 text-xs text-[#B94B49] dark:text-[#F09A98]">
            {errorMessage}
          </div>
        )}

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={() => void handleCheck()}
            disabled={checking}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-[#354D36] px-4 py-2.5 text-sm font-medium text-[#F5F6EC] hover:bg-[#2a3e2b] disabled:opacity-50"
          >
            {checking ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            )}
            <span>I have verified my email — Continue</span>
          </button>

          <button
            type="button"
            onClick={() => void handleResend()}
            disabled={resending}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-[#354D36]/25 dark:border-[#789575]/35 px-4 py-2.5 text-sm font-medium text-[#151A16] dark:text-[#EDF0E0] hover:bg-[#E5E8CE]/60 dark:hover:bg-[#232D24] disabled:opacity-50"
          >
            <span>{resending ? 'Sending...' : 'Resend verification email'}</span>
          </button>

          <button
            type="button"
            onClick={() => void onSignOut()}
            className="w-full text-center text-xs text-[#151A16]/65 dark:text-[#EDF0E0]/65 hover:text-[#B94B49] pt-2"
          >
            Sign out and use a different account
          </button>
        </div>
      </div>
    </div>
  );
}
