import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
} from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
} from 'lucide-react';
import { validateEmailPasswordCredentials } from '../../shared/logic';
import { auth, formatUserFacingError, googleProvider } from '../lib/firebase';
import { BrandLogo } from './BrandLogo';

export type SignInPortal = 'student' | 'admin';
type AuthMode = 'login' | 'register';

interface LoginScreenProps {
  preferredPortal: SignInPortal;
  onSelectPortal: (portal: SignInPortal) => void;
  onBeforeRegister?: (role: SignInPortal | null) => void;
  externalError?: string | null;
}

const GoogleGlyph: React.FC<{ className?: string }> = ({ className = 'h-3.5 w-3.5' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.82z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3c-1.07.72-2.45 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.25v3.1A12 12 0 0 0 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.25 14.27A7.2 7.2 0 0 1 4.87 12c0-.79.14-1.56.38-2.27v-3.1h-4A12 12 0 0 0 0 12c0 1.94.46 3.77 1.25 5.37l4-3.1z"
    />
    <path
      fill="#EA4335"
      d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.25 6.63l4 3.1C6.2 6.88 8.86 4.76 12 4.76z"
    />
  </svg>
);

export const LoginScreen: React.FC<LoginScreenProps> = ({
  preferredPortal,
  onSelectPortal,
  onBeforeRegister,
  externalError,
}) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [registerRole, setRegisterRole] = useState<SignInPortal>(preferredPortal);
  const [showPassword, setShowPassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setNotice(null);
    setShowPassword(false);
    if (next === 'register') {
      setRegisterRole(preferredPortal);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const check = validateEmailPasswordCredentials({
      email,
      password,
      mode: 'signin',
    });
    if (!check.valid) {
      setError(check.error);
      return;
    }

    setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, check.email, password);
    } catch (err) {
      setError(
        formatUserFacingError(
          err,
          'Incorrect email or incorrect password. Please check your details and try again.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const check = validateEmailPasswordCredentials({
      email,
      password,
      mode: 'signup',
    });
    if (!check.valid) {
      setError(check.error);
      return;
    }

    onSelectPortal(registerRole);
    onBeforeRegister?.(registerRole);
    setBusy(true);
    try {
      await createUserWithEmailAndPassword(auth, check.email, password);
    } catch (err) {
      onBeforeRegister?.(null);
      setError(
        formatUserFacingError(
          err,
          'Unable to create your account right now. Please check your details and try again.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setError(null);
    setNotice(null);
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Enter your registered email address first, then click Forgot password.');
      return;
    }
    setResetBusy(true);
    try {
      await sendPasswordResetEmail(auth, trimmed);
      setNotice(`Password reset link sent to ${trimmed}. Check your inbox.`);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to send password reset email right now.'));
    } finally {
      setResetBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    onBeforeRegister?.(null);
    setGoogleBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to sign in with Google right now.'));
    } finally {
      setGoogleBusy(false);
    }
  };

  const displayError = error || externalError || null;
  const anyBusy = busy || googleBusy || resetBusy;
  const isStudentTab = preferredPortal === 'student';

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F9FC] px-4 py-10">
      <main className="flex w-full max-w-[380px] flex-col items-center">
        {/* Logo & App Name */}
        <BrandLogo size="xl" className="shadow-sm" />
        <h1 className="mt-3 font-display text-4xl font-bold tracking-tight text-[#0B2545]">
          RoomPulse
        </h1>

        {mode === 'login' ? (
          <>
            {/* Folder-tabbed Login Card (Student | Admin) */}
            <section
              className="mt-7 w-full overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-sm"
              aria-label="Login"
            >
              {/* Attached Top Tabs */}
              <div className="grid grid-cols-2" role="tablist" aria-label="Login role">
                <button
                  type="button"
                  role="tab"
                  aria-selected={isStudentTab}
                  onClick={() => {
                    onSelectPortal('student');
                    setError(null);
                  }}
                  className={`relative h-12 border-r border-slate-300 text-sm font-semibold transition-colors ${
                    isStudentTab
                      ? 'bg-white text-[#0B2545]'
                      : 'border-b bg-[#EEF2F7] text-[#4A5B70] hover:bg-[#E5EBF3] hover:text-[#0B2545]'
                  }`}
                >
                  {isStudentTab && (
                    <span
                      className="absolute inset-x-0 top-0 h-[3px] bg-[#0B2545]"
                      aria-hidden="true"
                    />
                  )}
                  <span>Student</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={!isStudentTab}
                  onClick={() => {
                    onSelectPortal('admin');
                    setError(null);
                  }}
                  className={`relative h-12 text-sm font-semibold transition-colors ${
                    !isStudentTab
                      ? 'bg-white text-[#0077B6]'
                      : 'border-b border-slate-300 bg-[#EEF2F7] text-[#4A5B70] hover:bg-[#E5EBF3] hover:text-[#0B2545]'
                  }`}
                >
                  {!isStudentTab && (
                    <span
                      className="absolute inset-x-0 top-0 h-[3px] bg-[#0077B6]"
                      aria-hidden="true"
                    />
                  )}
                  <span>Admin</span>
                </button>
              </div>

              {/* Login Form Body */}
              <div className="p-6">
                {displayError && (
                  <div
                    role="alert"
                    className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-800"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                    <span>{displayError}</span>
                  </div>
                )}

                {notice && (
                  <div
                    role="status"
                    className="mb-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-900"
                  >
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                      aria-hidden="true"
                    />
                    <span>{notice}</span>
                  </div>
                )}

                <form onSubmit={handleLoginSubmit} className="space-y-4" noValidate>
                  <div>
                    <label
                      htmlFor="login-email"
                      className="block text-sm font-semibold text-[#0B2545]"
                    >
                      Email
                    </label>
                    <input
                      id="login-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="you@tsec.edu"
                      className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-[#0B2545] placeholder:text-slate-400 focus:border-[#0077B6] focus:outline-none focus:ring-2 focus:ring-[#0077B6]/15"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="login-password"
                        className="block text-sm font-semibold text-[#0B2545]"
                      >
                        Password
                      </label>
                      <button
                        type="button"
                        disabled={anyBusy}
                        onClick={handleForgotPassword}
                        className="text-xs font-medium text-[#0077B6] hover:underline disabled:opacity-50"
                      >
                        {resetBusy ? 'Sending...' : 'Forgot password?'}
                      </button>
                    </div>
                    <div className="relative mt-1.5">
                      <input
                        id="login-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="Enter password"
                        className="h-11 w-full rounded-lg border border-slate-300 bg-white pl-3.5 pr-11 text-sm text-[#0B2545] placeholder:text-slate-400 focus:border-[#0077B6] focus:outline-none focus:ring-2 focus:ring-[#0077B6]/15"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-[#0B2545]"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex justify-center pt-1">
                    <button
                      type="submit"
                      disabled={anyBusy}
                      className={`inline-flex h-11 min-w-[152px] items-center justify-center rounded-lg px-7 text-sm font-semibold text-white transition-colors disabled:opacity-60 ${
                        isStudentTab
                          ? 'bg-[#0B2545] hover:bg-[#133661]'
                          : 'bg-[#0077B6] hover:bg-[#006196]'
                      }`}
                    >
                      {busy ? 'Logging in...' : 'Login'}
                    </button>
                  </div>
                </form>
              </div>
            </section>

            {/* Switch to Registration */}
            <p className="mt-5 text-center text-sm text-[#4A5B70]">
              Create an account?{' '}
              <button
                type="button"
                disabled={anyBusy}
                onClick={() => switchMode('register')}
                className="font-semibold text-[#0077B6] underline-offset-2 hover:underline disabled:opacity-50"
              >
                Register
              </button>
            </p>
          </>
        ) : (
          <>
            {/* Registration Card (Email, Password, Role dropdown, Register) */}
            <section
              className="mt-7 w-full rounded-2xl border border-slate-300 bg-white p-6 shadow-sm"
              aria-label="Registration"
            >
              <h2 className="text-center font-display text-xl font-bold text-[#0B2545]">
                Register
              </h2>

              {displayError && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                  <span>{displayError}</span>
                </div>
              )}

              <form onSubmit={handleRegisterSubmit} className="mt-5 space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="register-email"
                    className="block text-sm font-semibold text-[#0B2545]"
                  >
                    Email
                  </label>
                  <input
                    id="register-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="you@tsec.edu"
                    className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-[#0B2545] placeholder:text-slate-400 focus:border-[#0077B6] focus:outline-none focus:ring-2 focus:ring-[#0077B6]/15"
                  />
                </div>

                <div>
                  <label
                    htmlFor="register-password"
                    className="block text-sm font-semibold text-[#0B2545]"
                  >
                    Password
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="register-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="At least 6 characters"
                      className="h-11 w-full rounded-lg border border-slate-300 bg-white pl-3.5 pr-11 text-sm text-[#0B2545] placeholder:text-slate-400 focus:border-[#0077B6] focus:outline-none focus:ring-2 focus:ring-[#0077B6]/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-[#0B2545]"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="register-role"
                    className="block text-sm font-semibold text-[#0B2545]"
                  >
                    Role
                  </label>
                  <div className="relative mt-1.5">
                    <select
                      id="register-role"
                      name="role"
                      value={registerRole}
                      onChange={(e) => setRegisterRole(e.target.value as SignInPortal)}
                      className="h-11 w-full appearance-none rounded-lg border border-slate-300 bg-white pl-3.5 pr-10 text-sm font-medium text-[#0B2545] focus:border-[#0077B6] focus:outline-none focus:ring-2 focus:ring-[#0077B6]/15"
                    >
                      <option value="student">Student</option>
                      <option value="admin">Admin</option>
                    </select>
                    <ChevronDown
                      className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                      aria-hidden="true"
                    />
                  </div>
                  {registerRole === 'admin' && (
                    <p className="mt-1.5 text-xs text-[#4A5B70]">
                      Registers with Faculty / room-control access. Full user-management admin rights require approval.
                    </p>
                  )}
                </div>

                <div className="flex justify-center pt-1">
                  <button
                    type="submit"
                    disabled={anyBusy}
                    className="inline-flex h-11 min-w-[152px] items-center justify-center rounded-lg bg-[#0B2545] px-7 text-sm font-semibold text-white transition-colors hover:bg-[#133661] disabled:opacity-60"
                  >
                    {busy ? 'Registering...' : 'Register'}
                  </button>
                </div>
              </form>
            </section>

            {/* Switch back to Login */}
            <p className="mt-5 text-center text-sm text-[#4A5B70]">
              Already have an account?{' '}
              <button
                type="button"
                disabled={anyBusy}
                onClick={() => switchMode('login')}
                className="font-semibold text-[#0077B6] underline-offset-2 hover:underline disabled:opacity-50"
              >
                Login
              </button>
            </p>
          </>
        )}

        {/* Quiet fallback for Google Sign-In */}
        <button
          type="button"
          disabled={anyBusy}
          onClick={handleGoogleSignIn}
          className="mt-4 inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-[#4A5B70] transition-colors hover:bg-slate-200/60 hover:text-[#0B2545] disabled:opacity-50"
        >
          <GoogleGlyph className="h-3.5 w-3.5 shrink-0" />
          <span>{googleBusy ? 'Connecting...' : 'Continue with Google'}</span>
        </button>
      </main>
    </div>
  );
};
