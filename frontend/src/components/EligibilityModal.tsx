import React, { useState, useEffect } from 'react';
import { X, CheckCircle2, AlertTriangle, Calculator, Info, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import api from '../services/api';

interface EligibilityModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultSchemeCode?: string;
}

interface RuleOption {
  rule_id: string;
  scheme_code: string;
  scheme_title: string;
  benefit: string;
  version: number;
  criteria: Record<string, any>;
}

export const EligibilityModal: React.FC<EligibilityModalProps> = ({
  isOpen,
  onClose,
  defaultSchemeCode = 'SCH-POST-01'
}) => {
  const { t } = useTranslation();
  const [rules, setRules] = useState<RuleOption[]>([]);
  const [schemeCode, setSchemeCode] = useState(defaultSchemeCode);
  const [fields, setFields] = useState<Record<string, any>>({
    age: '',
    annual_income: '',
    category: '',
    gender: '',
    state: '',
    employment_status: '',
    education_level: '',
    college_attendance: '',
    marks_percentage: ''
  });
  const [loadingRules, setLoadingRules] = useState(false);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setLoadingRules(true);
    setResult(null);
    setErrorMsg('');
    api
      .get('/eligibility/rules')
      .then((res) => {
        const list: RuleOption[] = res.data.rules || [];
        setRules(list);
        if (list.length > 0 && !list.some((r) => r.scheme_code === schemeCode)) {
          setSchemeCode(list[0].scheme_code);
        }
      })
      .catch(() => {
        setErrorMsg('Unable to load eligibility rules from the server.');
      })
      .finally(() => setLoadingRules(false));
  }, [isOpen]);

  if (!isOpen) return null;

  const selectedRule = rules.find((r) => r.scheme_code === schemeCode);

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setChecking(true);
    setResult(null);
    setErrorMsg('');

    const payloadFields: Record<string, any> = {};
    for (const [key, val] of Object.entries(fields)) {
      if (val !== '' && val !== null && val !== undefined) {
        payloadFields[key] = ['age', 'annual_income', 'college_attendance', 'marks_percentage'].includes(key)
          ? Number(val)
          : val;
      }
    }

    try {
      const res = await api.post('/eligibility/check', {
        scheme_code: schemeCode,
        fields: payloadFields
      });
      setResult(res.data);
    } catch (err: any) {
      setErrorMsg(err.response?.data?.error?.message || 'Eligibility check failed');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white w-full max-w-xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[90vh] flex flex-col">
        <div className="bg-[#08234D] text-white px-6 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Calculator className="w-5 h-5 text-amber-400" />
            <div>
              <h3 className="font-extrabold text-sm">{t('eligibility.title')}</h3>
              <p className="text-[11px] text-amber-200">{t('eligibility.subtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close calculator"
            className="p-1.5 rounded-full hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4 text-xs">
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>{t('eligibility.disclaimer')}</span>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">{errorMsg}</div>
          )}

          {loadingRules ? (
            <div className="py-8 flex items-center justify-center gap-2 text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading rules...
            </div>
          ) : (
            <form onSubmit={handleCheck} className="space-y-4">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Select Scheme Rule</label>
                <select
                  value={schemeCode}
                  onChange={(e) => {
                    setSchemeCode(e.target.value);
                    setResult(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  {rules.map((r) => (
                    <option key={r.rule_id} value={r.scheme_code}>
                      {r.scheme_title} ({r.scheme_code} • v{r.version})
                    </option>
                  ))}
                </select>
                {selectedRule?.benefit && (
                  <p className="mt-1 text-[11px] text-slate-500">Benefit: {selectedRule.benefit}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="number"
                  min="0"
                  placeholder="Annual Family Income (Rs.)"
                  value={fields.annual_income}
                  onChange={(e) => setFields({ ...fields, annual_income: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200"
                />
                <input
                  type="number"
                  min="0"
                  max="120"
                  placeholder="Age (years)"
                  value={fields.age}
                  onChange={(e) => setFields({ ...fields, age: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200"
                />
                <select
                  value={fields.category}
                  onChange={(e) => setFields({ ...fields, category: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="">Category (optional)</option>
                  <option value="General">General</option>
                  <option value="EWS">EWS</option>
                  <option value="OBC">OBC</option>
                  <option value="BC">BC</option>
                  <option value="SC">SC</option>
                  <option value="ST">ST</option>
                </select>
                <select
                  value={fields.gender}
                  onChange={(e) => setFields({ ...fields, gender: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  <option value="">Gender (optional)</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
                <input
                  type="number"
                  min="0"
                  max="100"
                  placeholder="College Attendance %"
                  value={fields.college_attendance}
                  onChange={(e) => setFields({ ...fields, college_attendance: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200"
                />
                <input
                  type="text"
                  placeholder="State (optional)"
                  value={fields.state}
                  onChange={(e) => setFields({ ...fields, state: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <button
                type="submit"
                disabled={checking || rules.length === 0}
                className="w-full py-2.5 rounded-xl bg-[#08234D] hover:bg-[#0F346C] disabled:opacity-60 text-white font-bold cursor-pointer"
              >
                {checking ? '...' : t('eligibility.checkBtn')}
              </button>
            </form>
          )}

          {result && (
            <div
              className={`p-4 rounded-2xl border space-y-2 ${
                result.isEligible
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <div className="font-extrabold text-sm flex items-center gap-2">
                {result.isEligible ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                )}
                <span>
                  {result.isEligible ? 'Preliminarily Eligible' : 'Does Not Meet All Criteria / Incomplete'} (Rule v{result.ruleVersion})
                </span>
              </div>
              {result.reasons?.length > 0 && (
                <ul className="list-disc pl-5 space-y-1">
                  {result.reasons.map((r: string, idx: number) => (
                    <li key={idx}>{r}</li>
                  ))}
                </ul>
              )}
              {result.missingFields?.length > 0 && (
                <p className="text-[11px] font-semibold">
                  Missing fields: {result.missingFields.join(', ')}
                </p>
              )}
              <p className="text-[10px] opacity-80 pt-1">{result.disclaimer}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
