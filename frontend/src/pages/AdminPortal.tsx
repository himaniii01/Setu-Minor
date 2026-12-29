import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  Users,
  FileCheck2,
  ClipboardList,
  ShieldCheck,
  Download,
  CheckCircle2,
  XCircle,
  Ban,
  RefreshCw,
  Calculator,
  Briefcase,
  Plus
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import { useToast } from '../context/ToastContext';

type Tab = 'overview' | 'citizens' | 'applications' | 'documents' | 'consents' | 'rules' | 'services';

export const AdminPortal: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [tab, setTab] = useState<Tab>('overview');
  const [kpis, setKpis] = useState<Record<string, number>>({});
  const [citizens, setCitizens] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [documents, setDocuments] = useState<any[]>([]);
  const [consents, setConsents] = useState<any[]>([]);
  const [rules, setRules] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // Create Rule form
  const [ruleCode, setRuleCode] = useState('');
  const [ruleTitle, setRuleTitle] = useState('');
  const [ruleBenefit, setRuleBenefit] = useState('');
  const [ruleMaxIncome, setRuleMaxIncome] = useState('');
  const [ruleMinAge, setRuleMinAge] = useState('');
  const [ruleMinAtt, setRuleMinAtt] = useState('');

  // Create Service form
  const [svcCode, setSvcCode] = useState('');
  const [svcName, setSvcName] = useState('');
  const [svcProvider, setSvcProvider] = useState('');
  const [svcCategory, setSvcCategory] = useState('Citizen Certificates');
  const [svcDocs, setSvcDocs] = useState('IDENTITY_PROOF, INCOME_CERTIFICATE');
  const [svcDesc, setSvcDesc] = useState('');

  const loadTab = useCallback(async (current: Tab) => {
    setLoading(true);
    try {
      if (current === 'overview') {
        const res = await api.get('/admin/overview');
        setKpis(res.data.kpis || {});
      } else if (current === 'citizens') {
        const res = await api.get('/admin/users');
        setCitizens(res.data.citizens || []);
      } else if (current === 'applications') {
        const res = await api.get('/admin/applications');
        setApplications(res.data.applications || []);
      } else if (current === 'documents') {
        const res = await api.get('/admin/documents');
        setDocuments(res.data.documents || []);
      } else if (current === 'consents') {
        const res = await api.get('/admin/consents');
        setConsents(res.data.consents || []);
      } else if (current === 'rules') {
        const res = await api.get('/admin/eligibility-rules');
        setRules(res.data.rules || []);
      } else if (current === 'services') {
        const res = await api.get('/services');
        setServices(res.data.services || []);
      }
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Failed to load admin data', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadTab(tab);
  }, [tab, loadTab]);

  const handleToggleSuspend = async (userId: string, currentlySuspended: boolean) => {
    try {
      await api.patch(`/admin/users/${userId}/suspend`, { is_suspended: !currentlySuspended });
      showToast('Updated', !currentlySuspended ? 'User suspended.' : 'Suspension lifted.', 'success');
      await loadTab('citizens');
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Action failed', 'error');
    }
  };

  const handleReviewApp = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    const rejectionReason =
      status === 'REJECTED' ? window.prompt('Enter rejection reason (required):') || '' : undefined;
    if (status === 'REJECTED' && !rejectionReason) return;

    try {
      await api.patch(`/admin/applications/${id}/review`, {
        status,
        message: status === 'APPROVED' ? 'Approved by administrator.' : `Rejected: ${rejectionReason}`,
        rejection_reason: rejectionReason
      });
      showToast('Reviewed', `Application marked ${status}.`, 'success');
      await loadTab('applications');
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Review failed', 'error');
    }
  };

  const handleReviewDoc = async (id: string, status: 'VERIFIED' | 'REJECTED') => {
    const remarks = window.prompt(`Optional remarks for marking ${status}:`) || undefined;
    try {
      await api.patch(`/admin/documents/${id}/review`, { status, remarks });
      showToast('Reviewed', `Document marked ${status}.`, 'success');
      await loadTab('documents');
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Review failed', 'error');
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const criteria: Record<string, number> = {};
    if (ruleMaxIncome) criteria.max_income = Number(ruleMaxIncome);
    if (ruleMinAge) criteria.min_age = Number(ruleMinAge);
    if (ruleMinAtt) criteria.min_attendance = Number(ruleMinAtt);

    try {
      await api.post('/admin/eligibility-rules', {
        scheme_code: ruleCode.trim(),
        scheme_title: ruleTitle.trim(),
        benefit: ruleBenefit.trim(),
        criteria,
        is_active: true
      });
      showToast('Rule Created', 'New versioned eligibility rule created.', 'success');
      setRuleCode('');
      setRuleTitle('');
      setRuleBenefit('');
      setRuleMaxIncome('');
      setRuleMinAge('');
      setRuleMinAtt('');
      await loadTab('rules');
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Failed to create rule', 'error');
    }
  };

  const handleToggleRule = async (id: string, currentActive: boolean) => {
    try {
      await api.patch(`/admin/eligibility-rules/${id}`, { is_active: !currentActive });
      showToast('Updated', 'Rule status updated.', 'success');
      await loadTab('rules');
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Update failed', 'error');
    }
  };

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/admin/services', {
        code: svcCode.trim(),
        name: svcName.trim(),
        provider: svcProvider.trim(),
        category: svcCategory,
        required_documents: svcDocs.trim(),
        description: svcDesc.trim(),
        integration_type: 'MOCK_SIMULATION'
      });
      showToast('Service Created', 'New government service added.', 'success');
      setSvcCode('');
      setSvcName('');
      setSvcProvider('');
      setSvcDesc('');
      await loadTab('services');
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Failed to create service', 'error');
    }
  };

  const handleExport = async (type: 'applications' | 'audit_logs') => {
    try {
      const res = await api.get(`/admin/reports/export?type=${type}&format=csv`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `setu_${type}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      showToast('Export Failed', err.response?.data?.error?.message || 'Unable to export report', 'error');
    }
  };

  const tabs: Array<{ id: Tab; label: string; icon: any }> = [
    { id: 'overview', label: t('admin.overview'), icon: LayoutDashboard },
    { id: 'citizens', label: t('admin.citizens'), icon: Users },
    { id: 'applications', label: t('admin.applications'), icon: ClipboardList },
    { id: 'documents', label: t('admin.documents'), icon: FileCheck2 },
    { id: 'consents', label: t('admin.consents'), icon: ShieldCheck },
    { id: 'rules', label: t('admin.rules'), icon: Calculator },
    { id: 'services', label: t('admin.services'), icon: Briefcase }
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#08234D]">{t('admin.title')}</h1>
          <p className="text-xs text-slate-500 mt-1">{t('admin.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => handleExport('applications')} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Applications CSV
          </button>
          <button type="button" onClick={() => handleExport('audit_logs')} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Audit CSV
          </button>
          <button type="button" onClick={() => loadTab(tab)} className="px-3 py-2 rounded-xl bg-[#08234D] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                tab === t.id ? 'bg-[#08234D] text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">Loading...</div>
      ) : tab === 'overview' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {[
            ['Citizens', kpis.total_citizens],
            ['Applications', kpis.total_applications],
            ['Pending Apps', kpis.pending_applications],
            ['Approved Apps', kpis.approved_applications],
            ['Rejected Apps', kpis.rejected_applications],
            ['Pending Docs', kpis.pending_documents],
            ['Active Consents', kpis.active_consents],
            ['Services', kpis.total_services],
            ['Healthy APIs', kpis.healthy_connectors],
            ['Total APIs', kpis.total_connectors]
          ].map(([label, value]) => (
            <div key={String(label)} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="text-xs font-bold text-slate-500">{label}</div>
              <div className="text-2xl font-black text-[#08234D] mt-1">{value ?? 0}</div>
            </div>
          ))}
        </div>
      ) : tab === 'citizens' ? (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 text-left">
              <tr>
                <th className="p-3">Citizen</th>
                <th className="p-3">Email</th>
                <th className="p-3">Apps / Docs</th>
                <th className="p-3">Status</th>
                <th className="p-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {citizens.map((c) => (
                <tr key={c.user_id}>
                  <td className="p-3 font-bold text-slate-800">{c.profile?.full_name || '—'}</td>
                  <td className="p-3 text-slate-600">{c.email}</td>
                  <td className="p-3">{c._count?.applications ?? 0} / {c._count?.documents ?? 0}</td>
                  <td className="p-3">{c.is_suspended ? <span className="text-rose-600 font-bold">Suspended</span> : <span className="text-emerald-600 font-bold">Active</span>}</td>
                  <td className="p-3">
                    <button type="button" onClick={() => handleToggleSuspend(c.user_id, c.is_suspended)} className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 font-bold flex items-center gap-1 cursor-pointer">
                      <Ban className="w-3 h-3" /> {c.is_suspended ? 'Unsuspend' : 'Suspend'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : tab === 'applications' ? (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 text-left">
              <tr>
                <th className="p-3">Reference</th>
                <th className="p-3">Service</th>
                <th className="p-3">Applicant</th>
                <th className="p-3">Status</th>
                <th className="p-3">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {applications.map((a) => (
                <tr key={a.application_id}>
                  <td className="p-3 font-mono font-bold text-[#08234D]">{a.external_ref}</td>
                  <td className="p-3">{a.service?.name}</td>
                  <td className="p-3">{a.user?.email}</td>
                  <td className="p-3 font-bold">{a.canonical_status}</td>
                  <td className="p-3 flex gap-1.5">
                    <button type="button" onClick={() => handleReviewApp(a.application_id, 'APPROVED')} className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold flex items-center gap-1 cursor-pointer">
                      <CheckCircle2 className="w-3 h-3" /> Approve
                    </button>
                    <button type="button" onClick={() => handleReviewApp(a.application_id, 'REJECTED')} className="px-2 py-1 rounded-lg bg-rose-600 text-white font-bold flex items-center gap-1 cursor-pointer">
                      <XCircle className="w-3 h-3" /> Reject
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : tab === 'documents' ? (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 text-left">
              <tr>
                <th className="p-3">Type</th>
                <th className="p-3">File</th>
                <th className="p-3">Owner</th>
                <th className="p-3">Status</th>
                <th className="p-3">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {documents.map((d) => (
                <tr key={d.document_id}>
                  <td className="p-3 font-bold">{d.type}</td>
                  <td className="p-3">{d.original_filename}</td>
                  <td className="p-3">{d.user?.email}</td>
                  <td className="p-3 font-bold">{d.verification_status}</td>
                  <td className="p-3 flex gap-1.5">
                    <button type="button" onClick={() => handleReviewDoc(d.document_id, 'VERIFIED')} className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer">Verify</button>
                    <button type="button" onClick={() => handleReviewDoc(d.document_id, 'REJECTED')} className="px-2 py-1 rounded-lg bg-rose-600 text-white font-bold cursor-pointer">Reject</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : tab === 'consents' ? (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 text-left">
              <tr>
                <th className="p-3">Citizen</th>
                <th className="p-3">Service</th>
                <th className="p-3">Purpose</th>
                <th className="p-3">Status</th>
                <th className="p-3">Expires</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {consents.map((c) => (
                <tr key={c.consent_id}>
                  <td className="p-3">{c.user?.email}</td>
                  <td className="p-3 font-bold">{c.service?.name}</td>
                  <td className="p-3">{c.purpose}</td>
                  <td className="p-3 font-bold">{c.status}</td>
                  <td className="p-3">{new Date(c.expires_at).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : tab === 'rules' ? (
        <div className="space-y-6">
          <form onSubmit={handleCreateRule} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
            <h3 className="font-extrabold text-[#08234D] flex items-center gap-1.5"><Plus className="w-4 h-4" /> Create New Rule Version</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input value={ruleCode} onChange={(e) => setRuleCode(e.target.value)} placeholder="Scheme Code (e.g. SCH-NEW-01)" required className="px-3 py-2 rounded-xl border border-slate-200" />
              <input value={ruleTitle} onChange={(e) => setRuleTitle(e.target.value)} placeholder="Scheme Title" required className="px-3 py-2 rounded-xl border border-slate-200" />
              <input value={ruleBenefit} onChange={(e) => setRuleBenefit(e.target.value)} placeholder="Benefit Description" required className="px-3 py-2 rounded-xl border border-slate-200" />
              <input type="number" value={ruleMaxIncome} onChange={(e) => setRuleMaxIncome(e.target.value)} placeholder="Max Income (optional)" className="px-3 py-2 rounded-xl border border-slate-200" />
              <input type="number" value={ruleMinAge} onChange={(e) => setRuleMinAge(e.target.value)} placeholder="Min Age (optional)" className="px-3 py-2 rounded-xl border border-slate-200" />
              <input type="number" value={ruleMinAtt} onChange={(e) => setRuleMinAtt(e.target.value)} placeholder="Min Attendance % (optional)" className="px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#08234D] text-white font-bold cursor-pointer">Save New Version</button>
          </form>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 text-left">
                <tr>
                  <th className="p-3">Scheme Code</th>
                  <th className="p-3">Title</th>
                  <th className="p-3">Version</th>
                  <th className="p-3">Criteria</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Toggle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rules.map((r) => (
                  <tr key={r.rule_id}>
                    <td className="p-3 font-mono font-bold text-[#08234D]">{r.scheme_code}</td>
                    <td className="p-3">{r.scheme_title}</td>
                    <td className="p-3">v{r.version}</td>
                    <td className="p-3 font-mono text-[11px]">{JSON.stringify(r.criteria)}</td>
                    <td className="p-3 font-bold">{r.is_active ? 'ACTIVE' : 'INACTIVE'}</td>
                    <td className="p-3">
                      <button type="button" onClick={() => handleToggleRule(r.rule_id, r.is_active)} className="px-2.5 py-1 rounded-lg border border-slate-200 font-bold cursor-pointer">
                        {r.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <form onSubmit={handleCreateService} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
            <h3 className="font-extrabold text-[#08234D] flex items-center gap-1.5"><Plus className="w-4 h-4" /> Add Government Service (Mock)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input value={svcCode} onChange={(e) => setSvcCode(e.target.value)} placeholder="Code (e.g. SVC-NEW-01)" required className="px-3 py-2 rounded-xl border border-slate-200" />
              <input value={svcName} onChange={(e) => setSvcName(e.target.value)} placeholder="Service Name" required className="px-3 py-2 rounded-xl border border-slate-200" />
              <input value={svcProvider} onChange={(e) => setSvcProvider(e.target.value)} placeholder="Provider / Dept" required className="px-3 py-2 rounded-xl border border-slate-200" />
              <input value={svcCategory} onChange={(e) => setSvcCategory(e.target.value)} placeholder="Category" required className="px-3 py-2 rounded-xl border border-slate-200" />
              <input value={svcDocs} onChange={(e) => setSvcDocs(e.target.value)} placeholder="Required Docs" required className="px-3 py-2 rounded-xl border border-slate-200 sm:col-span-2" />
              <input value={svcDesc} onChange={(e) => setSvcDesc(e.target.value)} placeholder="Description" required className="px-3 py-2 rounded-xl border border-slate-200 sm:col-span-3" />
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#08234D] text-white font-bold cursor-pointer">Create Service</button>
          </form>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 text-left">
                <tr>
                  <th className="p-3">Code</th>
                  <th className="p-3">Name</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Integration</th>
                  <th className="p-3">Availability</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {services.map((s) => (
                  <tr key={s.service_id}>
                    <td className="p-3 font-mono font-bold text-[#08234D]">{s.code}</td>
                    <td className="p-3 font-semibold">{s.name}</td>
                    <td className="p-3">{s.category}</td>
                    <td className="p-3">{s.integration_type}</td>
                    <td className="p-3 font-bold">{s.availability_status || 'AVAILABLE'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
