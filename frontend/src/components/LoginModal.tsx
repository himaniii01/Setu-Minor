import React, { useState } from 'react';
import { X, LogIn, AlertCircle, ShieldCheck, CheckCircle2, UserPlus, KeyRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type AuthMode = 'login' | 'register' | 'forgot';

export const LoginModal: React.FC<LoginModalProps> = ({ isOpen, onClose }) => {
  const { t } = useTranslation();
  const { login, register } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');

  // Form state (no hardcoded demo credentials)
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  if (!isOpen) return null;

  const resetMessages = () => {
    setErrorMsg('');
    setSuccessMsg('');
  };

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setResetStep('request');
    resetMessages();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    resetMessages();

    try {
      if (mode === 'login') {
        await login(identifier.trim(), password);
        setPassword('');
        onClose();
      } else if (mode === 'register') {
        await register({
          email: identifier.trim(),
          mobile_number: mobileNumber.trim(),
          password,
          full_name: fullName.trim()
        });
        setPassword('');
        onClose();
      } else if (mode === 'forgot') {
        if (resetStep === 'request') {
          const res = await api.post('/auth/forgot-password', { email: identifier.trim() });
          setSuccessMsg(
            res.data.message +
              (res.data.dev_reset_token ? ` (Dev token: ${res.data.dev_reset_token})` : '')
          );
          if (res.data.dev_reset_token) {
            setResetToken(res.data.dev_reset_token);
          }
          setResetStep('confirm');
        } else {
          const res = await api.post('/auth/reset-password', {
            token: resetToken.trim(),
            new_password: newPassword
          });
          setSuccessMsg(res.data.message);
          setNewPassword('');
          setResetToken('');
          setMode('login');
        }
      }
    } catch (err: any) {
      setErrorMsg(
        err.response?.data?.error?.message ||
          'Request failed. Please verify your details and try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="relative bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-slate-200 my-auto flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#08234D] via-[#0B2A5B] to-[#12397A] text-white p-5 flex items-center justify-between border-b border-amber-500/30 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-amber-400 bg-[#08234D] flex items-center justify-center shrink-0">
              <img
                src="/india_gov_emblem.jpg"
                alt="Government emblem"
                className="w-full h-full object-cover scale-[1.35]"
              />
            </div>
            <div>
              <h3 id="auth-modal-title" className="font-extrabold text-base text-white">
                {t('auth.gatewayTitle')}
              </h3>
              <p className="text-[11px] text-amber-300 font-medium">
                {t('auth.gatewaySub')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="p-1.5 rounded-full text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="p-4 bg-slate-50 border-b border-slate-100 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`flex-1 py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'login'
                ? 'bg-[#08234D] text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{t('auth.signIn')}</span>
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`flex-1 py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'register'
                ? 'bg-[#08234D] text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{t('auth.register')}</span>
          </button>
        </div>

        {/* Form Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-start gap-2 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-start gap-2 font-medium break-all">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {mode === 'register' && (
              <div>
                <label className="block font-bold text-slate-900 mb-1">
                  Full Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  required
                  autoComplete="name"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 focus:ring-2 focus:ring-[#08234D] outline-none"
                />
              </div>
            )}

            <div>
              <label className="block font-bold text-slate-900 mb-1">
                {mode === 'login' ? 'Email or Mobile Number' : 'Email Address'}{' '}
                <span className="text-rose-500">*</span>
              </label>
              <input
                type={mode === 'login' ? 'text' : 'email'}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={mode === 'login' ? 'you@example.com or 10-digit mobile' : 'you@example.com'}
                required
                autoComplete="email"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 focus:ring-2 focus:ring-[#08234D] outline-none"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label className="block font-bold text-slate-900 mb-1">
                  Mobile Number (10 digits) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="tel"
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="10-digit mobile number"
                  required
                  pattern="[6-9][0-9]{9}"
                  autoComplete="tel"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 focus:ring-2 focus:ring-[#08234D] outline-none"
                />
              </div>
            )}

            {mode !== 'forgot' && (
              <div>
                <label className="block font-bold text-slate-900 mb-1">
                  Password <span className="text-rose-500">*</span>
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  required
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 focus:ring-2 focus:ring-[#08234D] outline-none"
                />
                {mode === 'register' && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Min 8 chars with uppercase, lowercase, number, and special character.
                  </p>
                )}
              </div>
            )}

            {mode === 'forgot' && resetStep === 'confirm' && (
              <>
                <div>
                  <label className="block font-bold text-slate-900 mb-1">Reset Token</label>
                  <input
                    type="text"
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:ring-2 focus:ring-[#08234D] outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-900 mb-1">New Password</label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    autoComplete="new-password"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 focus:ring-2 focus:ring-[#08234D] outline-none"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#08234D] hover:bg-[#0F346C] disabled:opacity-60 text-white font-extrabold py-3 rounded-xl text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {mode === 'forgot' && <KeyRound className="w-3.5 h-3.5" />}
              <span>
                {loading
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In'
                    : mode === 'register'
                      ? 'Create Account'
                      : resetStep === 'request'
                        ? 'Request Reset Token'
                        : 'Reset Password'}
              </span>
            </button>

            <div className="flex items-center justify-between text-xs pt-1">
              {mode === 'login' ? (
                <button
                  type="button"
                  onClick={() => switchMode('forgot')}
                  className="text-[#08234D] hover:underline font-semibold cursor-pointer"
                >
                  Forgot password?
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-[#08234D] hover:underline font-semibold cursor-pointer"
                >
                  Back to Sign In
                </button>
              )}
            </div>
          </form>
        </div>

        <div className="px-6 py-3 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-500 text-center flex items-center justify-center gap-1.5 shrink-0">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>Protected by JWT session rotation &amp; strict user isolation</span>
        </div>
      </div>
    </div>
  );
};
