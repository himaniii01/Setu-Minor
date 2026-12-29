import React, { useState, useEffect, useCallback } from 'react';
import {
  Save,
  ShieldCheck,
  KeyRound,
  MonitorSmartphone,
  LogOut,
  Trash2,
  CheckCircle2,
  Mail,
  Phone,
  AlertTriangle
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { useToast } from '../context/ToastContext';

interface SessionInfo {
  session_id: string;
  user_agent: string | null;
  ip_address: string | null;
  created_at: string;
  expires_at: string;
  is_current: boolean;
}

export const MyProfile: React.FC = () => {
  const { t } = useTranslation();
  const { user, refreshUser, logoutAll, logout } = useAuth();
  const { showToast } = useToast();

  // Profile fields (never hardcoded demo defaults)
  const [fullName, setFullName] = useState(user?.profile?.full_name || '');
  const [dob, setDob] = useState(user?.profile?.dob || '');
  const [gender, setGender] = useState(user?.profile?.gender || 'Not Specified');
  const [address, setAddress] = useState(user?.profile?.demo_address || '');
  const [district, setDistrict] = useState(user?.profile?.district || '');
  const [stateName, setStateName] = useState(user?.profile?.state || '');
  const [income, setIncome] = useState(
    user?.profile?.annual_income !== undefined && user?.profile?.annual_income !== null
      ? String(user.profile.annual_income)
      : ''
  );
  const [category, setCategory] = useState(user?.profile?.category || '');
  const [version, setVersion] = useState(user?.profile?.version || 1);
  const [saving, setSaving] = useState(false);

  // Password Change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPwd, setChangingPwd] = useState(false);

  // Verification
  const [emailCode, setEmailCode] = useState('');
  const [mobileCode, setMobileCode] = useState('');
  const [devEmailHint, setDevEmailHint] = useState('');
  const [devMobileHint, setDevMobileHint] = useState('');

  // Sessions
  const [sessions, setSessions] = useState<SessionInfo[]>([]);

  // Account Deactivation
  const [deletePassword, setDeletePassword] = useState('');

  const loadSessions = useCallback(async () => {
    try {
      const res = await api.get('/auth/sessions');
      setSessions(res.data.sessions || []);
    } catch {
      setSessions([]);
    }
  }, []);

  useEffect(() => {
    if (user) loadSessions();
  }, [user, loadSessions]);

  if (!user) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.patch('/profile', {
        full_name: fullName,
        dob,
        gender,
        demo_address: address,
        district,
        state: stateName,
        ...(income !== '' ? { annual_income: Number(income) } : {}),
        ...(category ? { category } : {})
      });
      setVersion(res.data.profile.version);
      await refreshUser();
      showToast('Profile Updated', `Saved as version v${res.data.profile.version}`, 'success');
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Failed to update profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangingPwd(true);
    try {
      const res = await api.post('/auth/change-password', {
        current_password: currentPassword,
        new_password: newPassword
      });
      showToast('Password Updated', res.data.message, 'success');
      setCurrentPassword('');
      setNewPassword('');
      await loadSessions();
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Failed to change password', 'error');
    } finally {
      setChangingPwd(false);
    }
  };

  const requestEmailVerify = async () => {
    try {
      const res = await api.post('/auth/verify-email/request');
      showToast('Verification Sent', res.data.message, 'success');
      if (res.data.dev_verification_code) setDevEmailHint(res.data.dev_verification_code);
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Request failed', 'error');
    }
  };

  const confirmEmailVerify = async () => {
    try {
      await api.post('/auth/verify-email/confirm', { code: emailCode.trim() });
      showToast('Verified', 'Email verified successfully.', 'success');
      setEmailCode('');
      setDevEmailHint('');
      await refreshUser();
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Invalid code', 'error');
    }
  };

  const requestMobileVerify = async () => {
    try {
      const res = await api.post('/auth/verify-mobile/request');
      showToast('OTP Sent', res.data.message, 'success');
      if (res.data.dev_verification_code) setDevMobileHint(res.data.dev_verification_code);
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Request failed', 'error');
    }
  };

  const confirmMobileVerify = async () => {
    try {
      await api.post('/auth/verify-mobile/confirm', { code: mobileCode.trim() });
      showToast('Verified', 'Mobile number verified successfully.', 'success');
      setMobileCode('');
      setDevMobileHint('');
      await refreshUser();
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Invalid OTP', 'error');
    }
  };

  const handleDeactivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!window.confirm('Deactivate your account and sign out of all devices?')) return;
    try {
      await api.delete('/auth/account', { data: { password: deletePassword } });
      showToast('Deactivated', 'Your account has been deactivated.', 'success');
      await logout();
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Deactivation failed', 'error');
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-200 pb-4 gap-2">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#08234D]">{t('profile.title')}</h1>
          <p className="text-xs text-slate-500 mt-1">{t('profile.subtitle')}</p>
        </div>
        <span className="text-xs font-bold font-mono bg-blue-50 text-[#08234D] px-3 py-1.5 rounded-full border border-blue-200 w-fit">
          Profile v{version}
        </span>
      </div>

      {/* Profile Form */}
      <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
        <h2 className="text-sm font-extrabold text-[#08234D] flex items-center gap-2">
          <ShieldCheck className="w-4 h-4" /> {t('profile.personalInfo')}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Full Name</label>
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Date of Birth</label>
            <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Gender</label>
            <select value={gender} onChange={(e) => setGender(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
              <option value="Not Specified">Not Specified</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Category</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
              <option value="">Select</option>
              <option value="General">General</option>
              <option value="EWS">EWS</option>
              <option value="OBC">OBC</option>
              <option value="BC">BC</option>
              <option value="SC">SC</option>
              <option value="ST">ST</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">State</label>
            <input value={stateName} onChange={(e) => setStateName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">District</label>
            <input value={district} onChange={(e) => setDistrict(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-700 mb-1">Address</label>
            <input value={address} onChange={(e) => setAddress(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Annual Income (Rs.)</label>
            <input type="number" min="0" value={income} onChange={(e) => setIncome(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-[#08234D] hover:bg-[#0F346C] text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? '...' : t('profile.saveProfile')}</span>
        </button>
      </form>

      {/* Email & Mobile Verification */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
        <div className="space-y-2">
          <div className="flex items-center justify-between font-bold text-slate-800">
            <span className="flex items-center gap-1.5"><Mail className="w-4 h-4" /> {user.email}</span>
            {(user as any).is_email_verified && (
              <span className="text-emerald-600 flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Verified</span>
            )}
          </div>
          {!(user as any).is_email_verified && (
            <div className="space-y-2">
              <button type="button" onClick={requestEmailVerify} className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold cursor-pointer">
                Send Verification Code
              </button>
              {devEmailHint && <p className="text-[11px] font-mono text-amber-700">Dev code: {devEmailHint}</p>}
              <div className="flex gap-2">
                <input value={emailCode} onChange={(e) => setEmailCode(e.target.value)} placeholder="6-digit code" className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200" />
                <button type="button" onClick={confirmEmailVerify} className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-bold cursor-pointer">
                  Confirm
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between font-bold text-slate-800">
            <span className="flex items-center gap-1.5"><Phone className="w-4 h-4" /> {user.mobile_number}</span>
            {(user as any).is_mobile_verified && (
              <span className="text-emerald-600 flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Verified</span>
            )}
          </div>
          {!(user as any).is_mobile_verified && (
            <div className="space-y-2">
              <button type="button" onClick={requestMobileVerify} className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold cursor-pointer">
                Send Mobile OTP
              </button>
              {devMobileHint && <p className="text-[11px] font-mono text-amber-700">Dev OTP: {devMobileHint}</p>}
              <div className="flex gap-2">
                <input value={mobileCode} onChange={(e) => setMobileCode(e.target.value)} placeholder="6-digit OTP" className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200" />
                <button type="button" onClick={confirmMobileVerify} className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-bold cursor-pointer">
                  Confirm
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Change Password */}
      <form onSubmit={handleChangePassword} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
        <h2 className="text-sm font-extrabold text-[#08234D] flex items-center gap-2">
          <KeyRound className="w-4 h-4" /> {t('profile.changePassword')}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Current password" required className="px-3 py-2 rounded-xl border border-slate-200" />
          <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New strong password" required className="px-3 py-2 rounded-xl border border-slate-200" />
        </div>
        <button type="submit" disabled={changingPwd} className="px-5 py-2.5 rounded-xl bg-[#08234D] text-white text-xs font-bold cursor-pointer">
          {changingPwd ? 'Updating...' : 'Update Password'}
        </button>
      </form>

      {/* Active Sessions */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-[#08234D] flex items-center gap-2">
            <MonitorSmartphone className="w-4 h-4" /> {t('profile.activeSessions')} ({sessions.length})
          </h2>
          <button type="button" onClick={logoutAll} className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-1.5 hover:bg-rose-50 cursor-pointer">
            <LogOut className="w-3.5 h-3.5" /> {t('profile.signOutAll')}
          </button>
        </div>
        <div className="space-y-2 text-xs">
          {sessions.map((s) => (
            <div key={s.session_id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-slate-800 truncate">
                  {s.user_agent || 'Unknown device'} {s.is_current && <span className="text-emerald-600">(Current)</span>}
                </div>
                <div className="text-[11px] text-slate-500">
                  IP: {s.ip_address || 'N/A'} • Expires: {new Date(s.expires_at).toLocaleString()}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Danger Zone: Deactivate Account */}
      <form onSubmit={handleDeactivate} className="bg-rose-50 border border-rose-200 rounded-2xl p-6 space-y-3 text-xs">
        <h2 className="text-sm font-extrabold text-rose-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" /> Deactivate Account
        </h2>
        <p className="text-rose-700">Enter your password to deactivate your account and revoke all active sessions.</p>
        <div className="flex flex-col sm:flex-row gap-2 max-w-md">
          <input type="password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} placeholder="Confirm password" required className="flex-1 px-3 py-2 rounded-xl border border-rose-200 bg-white" />
          <button type="submit" className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer">
            <Trash2 className="w-4 h-4" /> Deactivate
          </button>
        </div>
      </form>
    </div>
  );
};
