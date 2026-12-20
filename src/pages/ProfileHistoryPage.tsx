import React, { useEffect, useState } from 'react';
import { Check, Save, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { api, getErrorMessage } from '../services/api.ts';
import { AgeGroup, EmploymentType, FinancialYear } from '../tax_engine/types.ts';
import { formatDateShort, formatInr } from '../utils/format.ts';

export default function ProfileHistoryPage() {
  const { profile, calculations, refreshWorkspace } = useApp();

  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [ageGroup, setAgeGroup] = useState<AgeGroup>(profile?.ageGroup || 'below60');
  const [employmentType, setEmploymentType] = useState<EmploymentType>(
    profile?.employmentType || 'salaried'
  );
  const [isMetro, setIsMetro] = useState<boolean>(profile?.isMetro ?? true);
  const [isGovtEmployee, setIsGovtEmployee] = useState<boolean>(profile?.isGovtEmployee ?? false);
  const [defaultFy, setDefaultFy] = useState<FinancialYear>(profile?.defaultFy || 'FY 2025-26');
  const [panMasked, setPanMasked] = useState(profile?.panMasked || '');

  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [tableError, setTableError] = useState('');

  // Side-by-side historical comparison selector
  const [compareIds, setCompareIds] = useState<number[]>([]);

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName);
      setAgeGroup(profile.ageGroup);
      setEmploymentType(profile.employmentType);
      setIsMetro(profile.isMetro);
      setIsGovtEmployee(profile.isGovtEmployee);
      setDefaultFy(profile.defaultFy);
      setPanMasked(profile.panMasked);
    }
  }, [profile]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await api.updateProfile({
        fullName,
        ageGroup,
        employmentType,
        isMetro,
        isGovtEmployee,
        defaultFy,
        panMasked,
      });
      await refreshWorkspace();
      setNotice('Profile settings updated successfully.');
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to update profile settings.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCalculation(id: number) {
    if (deletingId !== null) return;
    setTableError('');
    setDeletingId(id);
    try {
      await api.deleteCalculation(id);
      setCompareIds((prev) => prev.filter((item) => item !== id));
      await refreshWorkspace();
    } catch (err) {
      setTableError(getErrorMessage(err, 'Failed to delete saved calculation.'));
    } finally {
      setDeletingId(null);
    }
  }

  function toggleCompare(id: number) {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  }

  const compareA = calculations.find((c) => c.id === compareIds[0]);
  const compareB = calculations.find((c) => c.id === compareIds[1]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-950">Profile &amp; Calculation History</h1>
        <p className="text-sm text-slate-600 mt-1">
          Manage your taxpayer defaults, compare historical assessments side by side, and remove saved records.
        </p>
      </div>

      {/* Profile Form */}
      <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <h2 className="font-display text-base font-semibold text-slate-900">Taxpayer Profile</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email (Read-Only)</label>
            <input
              type="email"
              disabled
              value={profile?.email || ''}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Reference PAN (Optional)</label>
            <input
              type="text"
              maxLength={10}
              placeholder="ABCDE1234F"
              value={panMasked}
              onChange={(e) => setPanMasked(e.target.value.toUpperCase())}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono uppercase"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Age Category</label>
            <select
              value={ageGroup}
              onChange={(e) => setAgeGroup(e.target.value as AgeGroup)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="below60">Below 60 years</option>
              <option value="senior">Senior Citizen (60–79)</option>
              <option value="super_senior">Super Senior (80+)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Employment Type</label>
            <select
              value={employmentType}
              onChange={(e) => setEmploymentType(e.target.value as EmploymentType)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="salaried">Salaried</option>
              <option value="pensioner">Pensioner</option>
              <option value="self_employed">Self-Employed / Professional</option>
              <option value="business">Business</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Default Financial Year</label>
            <select
              value={defaultFy}
              onChange={(e) => setDefaultFy(e.target.value as FinancialYear)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="FY 2025-26">FY 2025-26</option>
              <option value="FY 2024-25">FY 2024-25</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-6 text-xs font-medium text-slate-700">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={isMetro}
              onChange={(e) => setIsMetro(e.target.checked)}
              className="rounded border-slate-300"
            />
            Metro City Resident (Delhi, Mumbai, Kolkata, Chennai)
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={isGovtEmployee}
              onChange={(e) => setIsGovtEmployee(e.target.checked)}
              className="rounded border-slate-300"
            />
            Central / State Government Employee (14% Old Regime 80CCD(2))
          </label>
        </div>

        {error && <p className="text-xs text-red-700">{error}</p>}
        {notice && (
          <p className="text-xs text-emerald-800 flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5" />
            {notice}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-indigo-900 cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>

      {/* Historical Comparison Table */}
      {compareA && compareB && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Historical Calculation Comparison
            </h2>
            <button
              onClick={() => setCompareIds([])}
              className="text-xs text-indigo-800 hover:underline cursor-pointer"
            >
              Clear Selection
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4 font-medium">Metric</th>
                  <th className="py-2 px-4 font-medium text-right">{compareA.title}</th>
                  <th className="py-2 pl-4 font-medium text-right">{compareB.title}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-2.5 pr-4 text-slate-700">Financial Year</td>
                  <td className="py-2.5 px-4 font-mono text-right">{compareA.financialYear}</td>
                  <td className="py-2.5 pl-4 font-mono text-right">{compareB.financialYear}</td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-slate-700">Gross Income</td>
                  <td className="py-2.5 px-4 font-mono text-right tabular-nums">{formatInr(compareA.grossIncome)}</td>
                  <td className="py-2.5 pl-4 font-mono text-right tabular-nums">{formatInr(compareB.grossIncome)}</td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-slate-700">Old Regime Tax</td>
                  <td className="py-2.5 px-4 font-mono text-right tabular-nums">{formatInr(compareA.oldTax)}</td>
                  <td className="py-2.5 pl-4 font-mono text-right tabular-nums">{formatInr(compareB.oldTax)}</td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-slate-700">New Regime Tax</td>
                  <td className="py-2.5 px-4 font-mono text-right tabular-nums">{formatInr(compareA.newTax)}</td>
                  <td className="py-2.5 pl-4 font-mono text-right tabular-nums">{formatInr(compareB.newTax)}</td>
                </tr>
                <tr className="font-semibold text-slate-950">
                  <td className="py-2.5 pr-4">Recommended &amp; Savings</td>
                  <td className="py-2.5 px-4 font-mono text-right tabular-nums">
                    {compareA.recommendedRegime.toUpperCase()} ({formatInr(compareA.potentialSavings)})
                  </td>
                  <td className="py-2.5 pl-4 font-mono text-right tabular-nums">
                    {compareB.recommendedRegime.toUpperCase()} ({formatInr(compareB.potentialSavings)})
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Saved Calculations Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Saved Calculations ({calculations.length})
          </h2>
          <p className="text-xs text-slate-500">Select any two rows to compare side by side.</p>
        </div>

        {tableError && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {tableError}
          </div>
        )}

        {calculations.length === 0 ? (
          <p className="text-xs text-slate-500">No calculations saved yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-3 font-medium">Compare</th>
                  <th className="py-2.5 px-3 font-medium">Title</th>
                  <th className="py-2.5 px-3 font-medium">FY</th>
                  <th className="py-2.5 px-3 font-medium text-right">Gross Income</th>
                  <th className="py-2.5 px-3 font-medium text-right">Old Tax</th>
                  <th className="py-2.5 px-3 font-medium text-right">New Tax</th>
                  <th className="py-2.5 px-3 font-medium">Date</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {calculations.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-3">
                      <input
                        type="checkbox"
                        checked={compareIds.includes(c.id)}
                        onChange={() => toggleCompare(c.id)}
                        aria-label={`Select ${c.title} for comparison`}
                      />
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-900">{c.title}</td>
                    <td className="py-3 px-3 font-mono text-slate-600">{c.financialYear}</td>
                    <td className="py-3 px-3 font-mono text-right tabular-nums">
                      {formatInr(c.grossIncome)}
                    </td>
                    <td className="py-3 px-3 font-mono text-right tabular-nums">
                      {formatInr(c.oldTax)}
                    </td>
                    <td className="py-3 px-3 font-mono text-right tabular-nums">
                      {formatInr(c.newTax)}
                    </td>
                    <td className="py-3 px-3 text-slate-500">{formatDateShort(c.createdAt)}</td>
                    <td className="py-3 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteCalculation(c.id)}
                        disabled={deletingId !== null}
                        className="text-slate-400 hover:text-red-700 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        aria-label="Delete calculation"
                      >
                        {deletingId === c.id ? (
                          <span className="text-[11px] text-slate-500">Deleting...</span>
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
