import React, { useState, useEffect, useCallback } from 'react';
import {
  FileText,
  Upload,
  Trash2,
  Download,
  Eye,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Clock,
  XCircle,
  Link2,
  Unlink,
  RefreshCw,
  Loader2,
  X
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import { useToast } from '../context/ToastContext';

interface VaultDocument {
  document_id: string;
  type: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  checksum: string;
  scan_status: string;
  verification_status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  issuer?: string | null;
  expiry?: string | null;
  is_expired?: boolean;
  expiring_soon?: boolean;
  created_at: string;
}

interface DigiLockerDoc {
  doc_type: string;
  name: string;
  issuer: string;
  issuer_id: string;
  uri: string;
  issued_date: string;
  expiry_date?: string;
  integration_mode: string;
}

const DOC_TYPES = [
  'INCOME_CERTIFICATE',
  'MARKS_MEMO',
  'RESIDENCE_PROOF',
  'RATION_CARD',
  'IDENTITY_PROOF',
  'CASTE_CERTIFICATE',
  'BANK_PASSBOOK',
  'OTHER'
];

export const DocumentVault: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<'vault' | 'digilocker'>('vault');

  // Vault State
  const [documents, setDocuments] = useState<VaultDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [docType, setDocType] = useState('INCOME_CERTIFICATE');
  const [issuer, setIssuer] = useState('');
  const [expiry, setExpiry] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  // Preview modal
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewMime, setPreviewMime] = useState('');

  // DigiLocker State
  const [dlConnected, setDlConnected] = useState(false);
  const [dlStatus, setDlStatus] = useState('DISCONNECTED');
  const [dlMode, setDlMode] = useState('MOCK_SIMULATION');
  const [dlConsent, setDlConsent] = useState(false);
  const [dlDocs, setDlDocs] = useState<DigiLockerDoc[]>([]);
  const [dlDisclaimer, setDlDisclaimer] = useState('');
  const [dlLoading, setDlLoading] = useState(false);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/documents');
      setDocuments(res.data.documents || []);
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Failed to load documents', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const loadDigiLockerStatus = useCallback(async () => {
    try {
      const res = await api.get('/documents/digilocker/status');
      setDlConnected(Boolean(res.data.connected));
      setDlStatus(res.data.status || 'DISCONNECTED');
      if (res.data.connection?.integration_mode) {
        setDlMode(res.data.connection.integration_mode);
      }
      if (res.data.connected) {
        const docsRes = await api.get('/documents/digilocker');
        setDlDocs(docsRes.data.documents || []);
        setDlDisclaimer(docsRes.data.disclaimer || '');
      } else {
        setDlDocs([]);
      }
    } catch {
      setDlConnected(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
    loadDigiLockerStatus();
  }, [loadDocuments, loadDigiLockerStatus]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      showToast('File Required', 'Select a PDF, JPG, or PNG file to upload.', 'warning');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('type', docType);
      formData.append('file', selectedFile);
      if (issuer.trim()) formData.append('issuer', issuer.trim());
      if (expiry) formData.append('expiry', expiry);

      await api.post('/documents', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      showToast('Uploaded', 'Document saved to your private vault (pending verification).', 'success');
      setSelectedFile(null);
      setIssuer('');
      setExpiry('');
      await loadDocuments();
    } catch (err: any) {
      showToast('Upload Rejected', err.response?.data?.error?.message || 'Upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (doc: VaultDocument) => {
    try {
      const res = await api.get(`/documents/${doc.document_id}/download`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.original_filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      showToast('Download Failed', err.response?.data?.error?.message || 'Unable to download file', 'error');
    }
  };

  const handlePreview = async (doc: VaultDocument) => {
    try {
      const res = await api.get(`/documents/${doc.document_id}/preview`, { responseType: 'blob' });
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(URL.createObjectURL(res.data));
      setPreviewTitle(doc.original_filename);
      setPreviewMime(doc.mime_type);
    } catch (err: any) {
      showToast('Preview Failed', err.response?.data?.error?.message || 'Unable to preview file', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Permanently remove this document from your private vault?')) return;
    try {
      await api.delete(`/documents/${id}`);
      showToast('Removed', 'Document removed from vault.', 'success');
      await loadDocuments();
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Delete failed', 'error');
    }
  };

  const handleConnectDigiLocker = async () => {
    if (!dlConsent) {
      showToast('Consent Required', 'Please confirm explicit consent before connecting.', 'warning');
      return;
    }
    setDlLoading(true);
    try {
      const res = await api.post('/documents/digilocker/connect', {
        consent_granted: true,
        scopes: ['documents.read', 'issuer.read']
      });
      showToast('Connected', res.data.message, 'success');
      await loadDigiLockerStatus();
    } catch (err: any) {
      showToast('Connection Failed', err.response?.data?.error?.message || 'Failed to connect', 'error');
    } finally {
      setDlLoading(false);
    }
  };

  const handleDisconnectDigiLocker = async () => {
    setDlLoading(true);
    try {
      await api.post('/documents/digilocker/disconnect');
      showToast('Disconnected', 'DigiLocker access revoked and tokens cleared.', 'success');
      setDlConsent(false);
      await loadDigiLockerStatus();
    } catch (err: any) {
      showToast('Error', err.response?.data?.error?.message || 'Failed to disconnect', 'error');
    } finally {
      setDlLoading(false);
    }
  };

  const renderStatusBadge = (status: VaultDocument['verification_status']) => {
    if (status === 'VERIFIED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3" /> VERIFIED
        </span>
      );
    }
    if (status === 'REJECTED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
          <XCircle className="w-3 h-3" /> REJECTED
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
        <Clock className="w-3 h-3" /> PENDING
      </span>
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#08234D]">{t('vault.title')}</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {t('vault.subtitle')}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('vault')}
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              activeTab === 'vault'
                ? 'bg-[#08234D] text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t('vault.myVault')} ({documents.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('digilocker')}
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              activeTab === 'digilocker'
                ? 'bg-[#08234D] text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            DigiLocker ({dlStatus})
          </button>
        </div>
      </div>

      {activeTab === 'vault' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Upload Panel */}
          <form
            onSubmit={handleUpload}
            className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4 h-fit"
          >
            <h2 className="font-extrabold text-[#08234D] flex items-center gap-2 text-sm">
              <Upload className="w-4 h-4" />
              {t('vault.uploadTitle')}
            </h2>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">{t('vault.docType')}</label>
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:ring-2 focus:ring-[#08234D]"
                >
                  {DOC_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Issuer (optional)</label>
                <input
                  type="text"
                  value={issuer}
                  onChange={(e) => setIssuer(e.target.value)}
                  placeholder="e.g. Revenue Department"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-[#08234D]"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Expiry Date (optional)</label>
                <input
                  type="date"
                  value={expiry}
                  onChange={(e) => setExpiry(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-[#08234D]"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">File (max 5 MB)</label>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="w-full text-xs file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-[#08234D]/10 file:text-[#08234D] file:font-bold"
                />
              </div>
              <button
                type="submit"
                disabled={uploading}
                className="w-full py-2.5 rounded-xl bg-[#08234D] hover:bg-[#0F346C] disabled:opacity-60 text-white font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                <span>{uploading ? t('vault.uploading') : t('vault.uploadBtn')}</span>
              </button>
            </div>
          </form>

          {/* Document List */}
          <div className="lg:col-span-2 space-y-3">
            {loading ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading vault...
              </div>
            ) : documents.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center space-y-2">
                <FileText className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-bold text-slate-700">{t('vault.emptyTitle')}</p>
                <p className="text-xs text-slate-500">{t('vault.emptySub')}</p>
              </div>
            ) : (
              documents.map((doc) => (
                <div
                  key={doc.document_id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-sm text-[#08234D] truncate">
                        {doc.type.replace(/_/g, ' ')}
                      </span>
                      {renderStatusBadge(doc.verification_status)}
                      {doc.is_expired && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                          <AlertTriangle className="w-3 h-3" /> EXPIRED
                        </span>
                      )}
                      {doc.expiring_soon && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                          <AlertTriangle className="w-3 h-3" /> EXPIRING SOON
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 truncate">
                      {doc.original_filename} • {(doc.size_bytes / 1024).toFixed(1)} KB
                      {doc.issuer ? ` • ${doc.issuer}` : ''}
                    </p>
                    <p className="text-[11px] text-slate-400 font-mono truncate">
                      SHA-256: {doc.checksum.slice(0, 24)}… • Scan: {doc.scan_status}
                      {doc.expiry ? ` • Expires: ${doc.expiry.slice(0, 10)}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handlePreview(doc)}
                      title="Preview"
                      className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownload(doc)}
                      title="Download"
                      className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(doc.document_id)}
                      title="Delete"
                      className="p-2 rounded-xl border border-rose-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="space-y-1">
              <h2 className="text-lg font-extrabold text-[#08234D] flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
                DigiLocker Integration
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                  {dlMode}
                </span>
              </h2>
              <p className="text-xs text-slate-500">
                Status: <strong>{dlStatus}</strong> — simulated environment unless authorized partner credentials are configured.
              </p>
            </div>
            {dlConnected ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={loadDigiLockerStatus}
                  disabled={dlLoading}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Refresh
                </button>
                <button
                  type="button"
                  onClick={handleDisconnectDigiLocker}
                  disabled={dlLoading}
                  className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Unlink className="w-3.5 h-3.5" /> Disconnect &amp; Revoke
                </button>
              </div>
            ) : null}
          </div>

          {!dlConnected ? (
            <div className="max-w-lg space-y-4">
              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dlConsent}
                  onChange={(e) => setDlConsent(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I explicitly consent to connect my DigiLocker session ({dlMode}) so SETU can read document metadata and issuer details.
                </span>
              </label>
              <button
                type="button"
                onClick={handleConnectDigiLocker}
                disabled={dlLoading}
                className="px-5 py-2.5 rounded-xl bg-[#08234D] hover:bg-[#0F346C] text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                <Link2 className="w-4 h-4" />
                <span>{dlLoading ? 'Connecting...' : 'Connect DigiLocker'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {dlDisclaimer && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                  {dlDisclaimer}
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {dlDocs.map((d) => (
                  <div key={d.uri} className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-1">
                    <div className="font-bold text-sm text-[#08234D]">{d.name}</div>
                    <div className="text-xs text-slate-600">Issuer: {d.issuer}</div>
                    <div className="text-[11px] font-mono text-slate-400">
                      Issued: {d.issued_date} {d.expiry_date ? `• Expires: ${d.expiry_date}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Preview Modal */}
      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="font-bold text-sm text-[#08234D] truncate">{previewTitle}</span>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(previewUrl);
                  setPreviewUrl(null);
                }}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-slate-100 flex items-center justify-center p-4">
              {previewMime === 'application/pdf' ? (
                <iframe src={previewUrl} title={previewTitle} className="w-full h-[65vh] rounded-lg bg-white" />
              ) : (
                <img src={previewUrl} alt={previewTitle} className="max-h-[65vh] rounded-lg object-contain" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
