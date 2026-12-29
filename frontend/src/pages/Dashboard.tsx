import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  Shield,
  UserCheck,
  Bell,
  ArrowRight,
  RefreshCw,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Ban,
  Activity,
  Sparkles,
  CheckCheck,
  Loader2,
  Settings2
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { StatusBadge } from '../components/StatusBadge';
import { ConnectorChip } from '../components/ConnectorChip';

interface SummaryResponse {
  profile: any;
  profile_completion_pct: number;
  application_counts: {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
    draft: number;
  };
  recent_applications: any[];
  document_summary: {
    total: number;
    verified: number;
    pending: number;
    rejected: number;
  };
  recent_notifications: any[];
  recent_activity: any[];
  eligibility_summary: any[];
  recommended_schemes: any[];
}

export const Dashboard: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [showPrefs, setShowPrefs] = useState(false);
  const [prefs, setPrefs] = useState<Record<string, boolean>>({
    in_app_enabled: true,
    email_enabled: true,
    sms_enabled: false,
    security_alerts: true,
    application_alerts: true,
    document_alerts: true,
    consent_alerts: true
  });

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [sumRes, prefRes] = await Promise.all([
        api.get('/dashboard/summary'),
        api.get('/notifications/preferences')
      ]);
      setSummary(sumRes.data);
      if (prefRes.data?.preferences) {
        const p = prefRes.data.preferences;
        setPrefs({
          in_app_enabled: Boolean(p.in_app_enabled),
          email_enabled: Boolean(p.email_enabled),
          sms_enabled: Boolean(p.sms_enabled),
          security_alerts: Boolean(p.security_alerts),
          application_alerts: Boolean(p.application_alerts),
          document_alerts: Boolean(p.document_alerts),
          consent_alerts: Boolean(p.consent_alerts)
        });
      }
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Failed to load dashboard', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleCancelApp = async (appId: string) => {
    if (!window.confirm('Cancel this application?')) return;
    setActionId(appId);
    try {
      await api.post(`/applications/${appId}/cancel`, { reason: 'Cancelled by citizen from dashboard' });
      showToast('Cancelled', 'Application cancelled.', 'success');
      await loadDashboard();
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Could not cancel application', 'error');
    } finally {
      setActionId(null);
    }
  };

  const handleReapplyApp = async (appId: string) => {
    setActionId(appId);
    try {
      await api.post(`/applications/${appId}/reapply`);
      showToast('Draft Created', 'A new reapplication draft has been created.', 'success');
      await loadDashboard();
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Could not reapply', 'error');
    } finally {
      setActionId(null);
    }
  };

  const handleRefreshStatus = async (appId: string) => {
    setActionId(appId);
    try {
      await api.post(`/applications/${appId}/refresh-status`);
      showToast('Updated', 'Application status refreshed.', 'success');
      await loadDashboard();
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Refresh failed', 'error');
    } finally {
      setActionId(null);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.post('/notifications/read-all');
      showToast('Updated', 'All notifications marked as read.', 'success');
      await loadDashboard();
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Update failed', 'error');
    }
  };

  const handleTogglePref = async (key: string) => {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    try {
      await api.patch('/notifications/preferences', { [key]: next[key] });
      showToast('Saved', 'Notification preference updated.', 'success');
    } catch (err: any) {
      setPrefs(prefs);
      showToast('Error', err.response?.data?.error?.message || 'Failed to save preference', 'error');
    }
  };

  if (loading && !summary) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6 text-slate-600 text-sm font-semibold gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#08234D]" />
        Loading your dashboard...
      </div>
    );
  }

  const counts = summary?.application_counts || { total: 0, pending: 0, approved: 0, rejected: 0, draft: 0 };
  const docs = summary?.document_summary || { total: 0, verified: 0, pending: 0, rejected: 0 };
  const completion = summary?.profile_completion_pct ?? 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Personalized Welcome Banner */}
      <div className="bg-gradient-to-r from-[#08234D] via-[#0B2A5B] to-[#12397A] text-white rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6 border border-amber-400/25 shadow-lg">
        <div className="space-y-1.5">
          <p className="text-xs font-bold text-amber-300 uppercase tracking-wider">{t('dashboard.workspace')}</p>
          <h1 className="text-2xl sm:text-3xl font-black">
            {t('dashboard.welcome')}, {summary?.profile?.full_name || user?.email}
          </h1>
          <p className="text-xs text-slate-200 font-mono">
            ID: {summary?.profile?.prototype_cit_id || 'Pending'} • {t('dashboard.completion')}: {completion}%
          </p>
          <div className="w-full max-w-xs h-2 bg-white/15 rounded-full overflow-hidden mt-2">
            <div className="h-full bg-amber-400 rounded-full transition-all" style={{ width: `${completion}%` }} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/services" className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#08234D] font-extrabold text-xs flex items-center gap-1.5">
            {t('dashboard.exploreServices')} <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link to="/profile" className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5" /> {t('nav.myProfile')}
          </Link>
          <Link to="/vault" className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5" /> {t('nav.vault')}
          </Link>
          <Link to="/consents" className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5" /> {t('nav.consents')}
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {[
          { label: t('dashboard.totalApps'), value: counts.total, color: 'text-[#08234D]' },
          { label: t('dashboard.pending'), value: counts.pending, color: 'text-amber-600' },
          { label: t('dashboard.approved'), value: counts.approved, color: 'text-emerald-600' },
          { label: t('dashboard.rejected'), value: counts.rejected, color: 'text-rose-600' },
          { label: t('dashboard.drafts'), value: counts.draft, color: 'text-slate-600' },
          { label: t('dashboard.verifiedDocs'), value: `${docs.verified}/${docs.total}`, color: 'text-blue-700' }
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <div className="text-[11px] font-bold text-slate-500">{kpi.label}</div>
            <div className={`text-2xl font-black mt-1 ${kpi.color}`}>{kpi.value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Applications */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#08234D]">{t('dashboard.recentApps')}</h2>
            <Link to="/track" className="text-xs font-bold text-[#08234D] hover:underline">{t('dashboard.trackByRef')}</Link>
          </div>

          {!summary?.recent_applications?.length ? (
            <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
              {t('dashboard.noApps')}
            </div>
          ) : (
            <div className="space-y-3">
              {summary.recent_applications.map((app) => (
                <div key={app.application_id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-[#08234D]">{app.service?.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">{app.external_ref}</div>
                    </div>
                    <StatusBadge status={app.canonical_status} />
                  </div>
                  {app.rejection_reason && (
                    <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-1.5">
                      Rejection reason: {app.rejection_reason}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {!['APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED', 'DRAFT'].includes(app.canonical_status) && (
                      <button
                        type="button"
                        disabled={actionId === app.application_id}
                        onClick={() => handleRefreshStatus(app.application_id)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" /> Refresh
                      </button>
                    )}
                    {['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'ACTION_REQUIRED', 'FAILED_SYNC'].includes(app.canonical_status) && (
                      <button
                        type="button"
                        disabled={actionId === app.application_id}
                        onClick={() => handleCancelApp(app.application_id)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Ban className="w-3 h-3" /> Cancel
                      </button>
                    )}
                    {['REJECTED', 'CANCELLED'].includes(app.canonical_status) && (
                      <button
                        type="button"
                        disabled={actionId === app.application_id}
                        onClick={() => handleReapplyApp(app.application_id)}
                        className="px-2.5 py-1 rounded-lg bg-[#08234D] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" /> Reapply Draft
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Notifications + Preferences */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#08234D] flex items-center gap-1.5">
              <Bell className="w-4 h-4" /> {t('dashboard.notifications')}
            </h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleMarkAllRead}
                title="Mark all read"
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
              >
                <CheckCheck className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowPrefs(!showPrefs)}
                title="Notification preferences"
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
              >
                <Settings2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {showPrefs ? (
            <div className="space-y-2 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200">
              {Object.entries(prefs).map(([key, val]) => (
                <label key={key} className="flex items-center justify-between cursor-pointer">
                  <span className="capitalize text-slate-700 font-medium">{key.replace(/_/g, ' ')}</span>
                  <input type="checkbox" checked={val} onChange={() => handleTogglePref(key)} />
                </label>
              ))}
            </div>
          ) : null}

          {!summary?.recent_notifications?.length ? (
            <p className="text-xs text-slate-500 py-4 text-center">{t('dashboard.noNotifs')}</p>
          ) : (
            <div className="space-y-2.5">
              {summary.recent_notifications.map((n) => (
                <div
                  key={n.notification_id}
                  className={`p-3 rounded-xl border text-xs ${
                    n.is_read ? 'bg-slate-50 border-slate-200 text-slate-600' : 'bg-blue-50/70 border-blue-200 text-slate-800'
                  }`}
                >
                  <div className="font-bold">{n.title}</div>
                  <p className="mt-0.5 leading-relaxed">{n.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Activity, Eligibility History & Recommended Schemes */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-extrabold text-[#08234D] flex items-center gap-1.5">
            <Activity className="w-4 h-4" /> {t('dashboard.recentActivity')}
          </h2>
          {!summary?.recent_activity?.length ? (
            <p className="text-xs text-slate-500">{t('dashboard.noActivity')}</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {summary.recent_activity.slice(0, 6).map((act) => (
                <li key={act.activity_id} className="border-b border-slate-100 pb-2">
                  <div className="font-semibold text-slate-800">{act.summary}</div>
                  <div className="text-[10px] text-slate-400">{new Date(act.created_at).toLocaleString()}</div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-extrabold text-[#08234D]">{t('dashboard.eligibilityHistory')}</h2>
          {!summary?.eligibility_summary?.length ? (
            <p className="text-xs text-slate-500">{t('dashboard.noEligibility')}</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {summary.eligibility_summary.map((e) => (
                <li key={e.check_id} className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <div>
                    <div className="font-bold text-slate-800">{e.scheme_code} (v{e.rule_version})</div>
                    <div className="text-[10px] text-slate-400">{new Date(e.created_at).toLocaleDateString()}</div>
                  </div>
                  {e.is_eligible ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Eligible
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-rose-700 font-bold">
                      <XCircle className="w-3.5 h-3.5" /> Check Criteria
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-extrabold text-[#08234D] flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-amber-500" /> {t('dashboard.recommended')}
          </h2>
          <div className="space-y-2">
            {(summary?.recommended_schemes || []).map((svc) => (
              <Link
                key={svc.service_id}
                to={`/services/${svc.service_id}`}
                className="block p-3 rounded-xl border border-slate-200 hover:border-[#08234D] transition-colors space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-xs text-[#08234D] truncate">{svc.name}</span>
                  <ConnectorChip type={svc.integration_type} />
                </div>
                <div className="text-[11px] text-slate-500">{svc.category}</div>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
