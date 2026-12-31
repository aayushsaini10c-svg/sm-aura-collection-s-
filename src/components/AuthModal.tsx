import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Phone,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CustomerProfile } from '../types';
import {
  formatFirebaseAuthError,
  sendCustomerPasswordReset,
  signInCustomerWithEmail,
  signInCustomerWithGoogle,
  signUpCustomerWithEmail,
} from '../lib/customerFirebase';

export type AuthModalMode = 'signin' | 'signup';

interface AuthModalProps {
  open: boolean;
  initialMode?: AuthModalMode;
  onClose: () => void;
  onAuthenticated: (result: {
    user: User;
    profile: CustomerProfile | null;
    warning?: string;
    isNewUser: boolean;
  }) => void;
}

export function AuthModal({
  open,
  initialMode = 'signin',
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthModalMode | 'reset'>(initialMode);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError(null);
      setInfoMsg(null);
      setPassword('');
    }
  }, [open, initialMode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const busy = submitting || googleBusy;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setSubmitting(true);

    try {
      if (mode === 'reset') {
        await sendCustomerPasswordReset(email);
        setInfoMsg('Password reset link sent. Please check your inbox and spam folder.');
        return;
      }

      if (mode === 'signup') {
        const result = await signUpCustomerWithEmail({
          fullName,
          phone,
          email,
          password,
        });
        onAuthenticated({ ...result, isNewUser: true });
        return;
      }

      const result = await signInCustomerWithEmail({ email, password });
      onAuthenticated({ ...result, isNewUser: false });
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setInfoMsg(null);
    setGoogleBusy(true);
    try {
      const result = await signInCustomerWithGoogle();
      onAuthenticated({ ...result, isNewUser: false });
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] animate-fade-in" onClick={onClose} />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        className="relative z-10 w-full max-w-md bg-white rounded-2xl shadow-2xl border border-[#EFEAE4] overflow-hidden animate-fade-up max-h-[92vh] overflow-y-auto"
      >
        {/* Top Accent Banner */}
        <div className="relative px-6 pt-6 pb-5 bg-gradient-to-br from-[#FFF5F8] via-[#FCF8F5] to-white border-b border-[#EFEAE4]">
          <button
            type="button"
            aria-label="Close sign in dialog"
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 rounded-full text-[#666] hover:text-[#111] hover:bg-white/80 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9C1B57]">
            SM Aura Collection&apos;s
          </p>
          <h2
            id="auth-modal-title"
            className="font-serif text-[28px] sm:text-[31px] text-[#1E1E1E] leading-tight mt-1 pr-6"
          >
            {mode === 'signup'
              ? 'Create your account'
              : mode === 'reset'
              ? 'Reset password'
              : 'Welcome back'}
          </h2>
          <p className="text-xs text-[#666] mt-1.5">
            Sign in or create an account to save your SM Aura Collection&apos;s profile.
          </p>
        </div>

        <div className="p-6 space-y-4">
          {/* Sign In / Sign Up Switcher */}
          {mode !== 'reset' && (
            <div className="grid grid-cols-2 p-1 rounded-xl bg-[#FAF6F4] border border-[#EFEAE4]">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                  setInfoMsg(null);
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  mode === 'signin'
                    ? 'bg-white text-[#9C1B57] shadow-sm'
                    : 'text-[#666] hover:text-[#222]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                  setInfoMsg(null);
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-white text-[#9C1B57] shadow-sm'
                    : 'text-[#666] hover:text-[#222]'
                }`}
              >
                Sign Up
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-xs text-[#166534]"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{infoMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <>
                <div>
                  <label className="block text-[11.5px] font-medium text-[#444] mb-1">
                    Full Name
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-[#999] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g., Priya Sharma"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-[#E0DAD3] rounded-xl focus:outline-none focus:border-[#E91E73] transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11.5px] font-medium text-[#444] mb-1">
                    Mobile Number
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-[#999] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="tel"
                      required
                      maxLength={20}
                      pattern="[0-9+\-\s]{7,20}"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-[#E0DAD3] rounded-xl focus:outline-none focus:border-[#E91E73] transition-colors"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-[11.5px] font-medium text-[#444] mb-1">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#999] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  required
                  maxLength={120}
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-[#E0DAD3] rounded-xl focus:outline-none focus:border-[#E91E73] transition-colors"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11.5px] font-medium text-[#444]">
                    Password
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError(null);
                        setInfoMsg(null);
                      }}
                      className="text-[11px] font-medium text-[#9C1B57] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#999] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                    className="w-full pl-9 pr-10 py-2.5 text-sm border border-[#E0DAD3] rounded-xl focus:outline-none focus:border-[#E91E73] transition-colors"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#888] hover:text-[#222] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-full bg-[#9C1B57] hover:bg-[#7A1E46] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {mode === 'signup'
                ? 'Create Account & Continue'
                : mode === 'reset'
                ? 'Send Reset Link'
                : 'Sign In & Continue'}
            </button>
          </form>

          {mode === 'reset' ? (
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
                setInfoMsg(null);
              }}
              className="w-full text-center text-xs font-medium text-[#666] hover:text-[#9C1B57] cursor-pointer"
            >
              ← Back to Sign In
            </button>
          ) : (
            <>
              <div className="relative py-1 flex items-center gap-3">
                <div className="flex-1 border-t border-[#EFEAE4]" />
                <span className="text-[11px] text-[#999] uppercase tracking-wider">or</span>
                <div className="flex-1 border-t border-[#EFEAE4]" />
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleSignIn}
                className="w-full py-2.5 px-4 rounded-full border border-[#DCD6CF] bg-white hover:bg-[#FAF8F6] disabled:opacity-60 text-sm font-medium text-[#2A2A2A] flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
              >
                {googleBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#9C1B57]" />
                ) : (
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                )}
                <span>Continue with Google</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
