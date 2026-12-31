import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  fetchAdminStatus,
  loginAdmin,
  requestAdminPasswordReset,
  setupAdminAccount,
  type AdminStatus,
} from '../lib/inventoryApi';

interface AdminAuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (adminEmail: string) => void;
}

export function AdminAuthModal({ open, onClose, onAuthenticated }: AdminAuthModalProps) {
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [view, setView] = useState<'signin' | 'forgot'>('signin');
  const [email, setEmail] = useState('satinder0277@gmail.com');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [codeSent, setCodeSent] = useState(false);
  const onAuthenticatedRef = useRef(onAuthenticated);
  onAuthenticatedRef.current = onAuthenticated;

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoadingStatus(true);
    setView('signin');
    setError(null);
    setResetNotice(null);
    setCodeSent(false);
    setPassword('');
    setConfirmPassword('');

    fetchAdminStatus()
      .then((res) => {
        if (!active) return;
        setStatus(res);
        if (res.authenticated && res.adminEmail) {
          onAuthenticatedRef.current(res.adminEmail);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to reach the admin server right now. Please try again.',
        );
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });

    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isFirstRunSetup = Boolean(status && !status.envConfigured && !status.claimed);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isFirstRunSetup) {
      if (password.length < 6) {
        setError('Admin password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    } else if (!password) {
      setError('Please enter your admin password or passcode.');
      return;
    }

    setSubmitting(true);
    try {
      const result = isFirstRunSetup
        ? await setupAdminAccount(email.trim(), password)
        : await loginAdmin(email.trim(), password);
      onAuthenticated(result.adminEmail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetNotice(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your admin email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await requestAdminPasswordReset(trimmedEmail);
      setCodeSent(true);
      setResetNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset code right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const dialogTitle =
    view === 'forgot'
      ? 'Reset Admin Password'
      : isFirstRunSetup
        ? 'Set Up Admin Access'
        : 'Admin Sign In';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-[1px] animate-fade-in" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={dialogTitle}
        className="relative z-10 w-full max-w-md bg-white rounded-2xl p-6 sm:p-7 shadow-2xl border border-[#EFEAE4] animate-fade-up"
      >
        <button
          type="button"
          aria-label="Close admin sign in"
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 text-[#666] hover:text-[#111] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-5 pr-8">
          <div className="w-11 h-11 rounded-full bg-[#FFF5F8] border border-[#F2BFD2] flex items-center justify-center shrink-0">
            {view === 'forgot' ? (
              <Mail className="w-5 h-5 text-[#9C1B57]" />
            ) : isFirstRunSetup ? (
              <KeyRound className="w-5 h-5 text-[#9C1B57]" />
            ) : (
              <ShieldCheck className="w-5 h-5 text-[#9C1B57]" />
            )}
          </div>
          <div>
            <h2 className="font-serif text-2xl text-[#1E1E1E] leading-tight">
              {dialogTitle}
            </h2>
            <p className="text-xs text-[#666]">
              SM Aura Collection&apos;s · Inventory Management
            </p>
          </div>
        </div>

        {loadingStatus ? (
          <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-[#666]">
            <Loader2 className="w-5 h-5 animate-spin text-[#9C1B57]" />
            Checking admin access...
          </div>
        ) : view === 'forgot' ? (
          <form onSubmit={handleSendResetCode} className="space-y-4">
            <p className="text-xs leading-relaxed text-[#555] bg-[#FAF6F2] border border-[#E4D3B3] rounded-xl px-3.5 py-2.5">
              Enter your registered admin email ID. We will email you a new 8-character code that immediately becomes your new admin login password.
            </p>

            <div className="space-y-1.5">
              <label htmlFor="admin-reset-email" className="block text-xs font-medium text-[#444]">
                Admin Email
              </label>
              <input
                id="admin-reset-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#DED8D0] text-sm text-[#222] focus:outline-none focus:border-[#9C1B57]"
              />
            </div>

            {resetNotice && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-2.5 text-xs text-[#166534]"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{resetNotice}</span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-full bg-[#9C1B57] hover:bg-[#7A1E46] disabled:opacity-55 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Sending Code...
                </>
              ) : (
                <>
                  <Mail className="w-4 h-4" />
                  {codeSent ? 'Resend Reset Code' : 'Send Reset Code'}
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setView('signin');
                setError(null);
                setPassword('');
              }}
              className="w-full py-2 text-xs font-medium text-[#666] hover:text-[#9C1B57] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Sign In
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {isFirstRunSetup && (
              <p className="text-xs leading-relaxed text-[#5E2841] bg-[#FFF5F8] border border-[#F2BFD2] rounded-xl px-3.5 py-2.5">
                Create your store admin login to unlock stock tracking, returns logging, and sales reports. Once saved, the Inventory tab stays hidden until you sign in.
              </p>
            )}

            {status?.envConfigured && (
              <p className="text-xs leading-relaxed text-[#555] bg-[#FAF6F2] border border-[#E4D3B3] rounded-xl px-3.5 py-2.5">
                Enter your configured server admin passcode to unlock the Inventory tab.
              </p>
            )}

            {codeSent && resetNotice && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-2 text-xs text-[#166534]"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Check your email and enter the new code below as your password.</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="admin-email" className="block text-xs font-medium text-[#444]">
                {status?.envConfigured ? 'Admin Email (optional)' : 'Admin Email'}
              </label>
              <input
                id="admin-email"
                type="email"
                required={!status?.envConfigured}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#DED8D0] text-sm text-[#222] focus:outline-none focus:border-[#9C1B57]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="admin-password" className="block text-xs font-medium text-[#444]">
                  {status?.envConfigured ? 'Admin Passcode' : 'Password'}
                </label>
                {!isFirstRunSetup && !status?.envConfigured && (
                  <button
                    type="button"
                    onClick={() => {
                      setView('forgot');
                      setError(null);
                      setResetNotice(null);
                    }}
                    className="text-[11.5px] font-medium text-[#9C1B57] hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <input
                id="admin-password"
                type="password"
                required
                minLength={isFirstRunSetup ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={isFirstRunSetup ? 'new-password' : 'current-password'}
                placeholder={isFirstRunSetup ? 'Minimum 6 characters' : 'Enter password'}
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#DED8D0] text-sm text-[#222] focus:outline-none focus:border-[#9C1B57]"
              />
            </div>

            {isFirstRunSetup && (
              <div className="space-y-1.5">
                <label htmlFor="admin-confirm-password" className="block text-xs font-medium text-[#444]">
                  Confirm Password
                </label>
                <input
                  id="admin-confirm-password"
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Re-enter password"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#DED8D0] text-sm text-[#222] focus:outline-none focus:border-[#9C1B57]"
                />
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-full bg-[#9C1B57] hover:bg-[#7A1E46] disabled:opacity-55 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {isFirstRunSetup ? 'Creating Admin...' : 'Signing In...'}
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  {isFirstRunSetup ? 'Create Admin & Open Inventory' : 'Sign In to Inventory'}
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
