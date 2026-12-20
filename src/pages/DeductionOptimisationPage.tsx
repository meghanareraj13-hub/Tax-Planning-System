import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info, Save, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { api, DeductionCatalogResponse, getErrorMessage } from '../services/api.ts';
import { calculateTaxes } from '../tax_engine/calculator.ts';
import { formatDateShort, formatInr } from '../utils/format.ts';

export default function DeductionOptimisationPage() {
  const { activeDraft, setActiveDraft, deductionRecords, refreshWorkspace } = useApp();

  const [label, setLabel] = useState(`${activeDraft.financialYear} Deduction Plan`);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [tableError, setTableError] = useState('');
  const [catalog, setCatalog] = useState<DeductionCatalogResponse | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getDeductionCatalog(activeDraft.financialYear)
      .then((res) => {
        if (active) setCatalog(res);
      })
      .catch(() => {
        // Fallback to local engine rule metadata if offline
      });
    return () => {
      active = false;
    };
  }, [activeDraft.financialYear]);

  const [sim80C, setSim80C] = useState(activeDraft.sec80C);
  const [sim80CCD1B, setSim80CCD1B] = useState(activeDraft.sec80CCD1B);
  const [sim80CCD2, setSim80CCD2] = useState(activeDraft.sec80CCD2);
  const [sim80DSelf, setSim80DSelf] = useState(activeDraft.sec80DSelf);
  const [sim80DParents, setSim80DParents] = useState(activeDraft.sec80DParents);
  const [sim80E, setSim80E] = useState(activeDraft.sec80E);
  const [sim80TT, setSim80TT] = useState(activeDraft.sec80TT);

  const baseline = useMemo(() => calculateTaxes(activeDraft), [activeDraft]);
  const simulated = useMemo(
    () =>
      calculateTaxes({
        ...activeDraft,
        sec80C: sim80C,
        sec80CCD1B: sim80CCD1B,
        sec80CCD2: sim80CCD2,
        sec80DSelf: sim80DSelf,
        sec80DParents: sim80DParents,
        sec80E: sim80E,
        sec80TT: sim80TT,
      }),
    [activeDraft, sim80C, sim80CCD1B, sim80CCD2, sim80DSelf, sim80DParents, sim80E, sim80TT]
  );

  const beforeAfterData = [
    {
      scenario: 'Current',
      OldRegime: baseline.oldRegime.finalTaxLiability,
      NewRegime: baseline.newRegime.finalTaxLiability,
    },
    {
      scenario: 'Optimised Simulation',
      OldRegime: simulated.oldRegime.finalTaxLiability,
      NewRegime: simulated.newRegime.finalTaxLiability,
    },
  ];

  async function handleSaveDeductionProfile(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await api.createDeduction({
        label: label.trim() || `${activeDraft.financialYear} Deductions`,
        financialYear: activeDraft.financialYear,
        sec80C: sim80C,
        sec80CCD1B: sim80CCD1B,
        sec80CCD2: sim80CCD2,
        sec80DSelf: sim80DSelf,
        sec80DParents: sim80DParents,
        parentsSenior: activeDraft.parentsSenior,
        sec80E: sim80E,
        sec80G: activeDraft.sec80G,
        sec80TT: sim80TT,
      });
      setActiveDraft((prev) => ({
        ...prev,
        sec80C: sim80C,
        sec80CCD1B: sim80CCD1B,
        sec80CCD2: sim80CCD2,
        sec80DSelf: sim80DSelf,
        sec80DParents: sim80DParents,
        sec80E: sim80E,
        sec80TT: sim80TT,
      }));
      await refreshWorkspace();
      setNotice('Deduction profile saved and synced to active calculator draft.');
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to save deduction profile.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteDeduction(id: number) {
    if (deletingId !== null) return;
    setTableError('');
    setDeletingId(id);
    try {
      await api.deleteDeduction(id);
      await refreshWorkspace();
    } catch (err) {
      setTableError(getErrorMessage(err, 'Failed to delete deduction profile.'));
    } finally {
      setDeletingId(null);
    }
  }

  const oldDelta = baseline.oldRegime.finalTaxLiability - simulated.oldRegime.finalTaxLiability;
  const newDelta = baseline.newRegime.finalTaxLiability - simulated.newRegime.finalTaxLiability;

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs text-slate-500">
          {baseline.financialYear} · Based on Gross Income {formatInr(baseline.incomeSummary.totalGrossIncome)}
          {catalog ? ` · Verified Rule ${catalog.rule_version}` : ''}
        </p>
        <h1 className="font-display text-2xl font-bold text-slate-950 mt-0.5">
          Deduction Optimisation
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Identify unused statutory deduction headroom across Chapter VI-A, HRA, and housing loan interest with before-and-after impact simulation.
        </p>
      </div>

      {/* Suitability Notice */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 flex items-start gap-3 text-xs text-slate-700">
        <Info className="w-4 h-4 text-indigo-800 shrink-0 mt-0.5" />
        <p>
          <strong>Financial Suitability Principle:</strong> Never purchase insurance, long-lock-in tax instruments, or take loans solely for tax reduction. Only claim deductions that align with your liquidity, emergency buffer, and asset allocation plan.
        </p>
      </div>

      {/* Interactive Simulator + Before/After Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSaveDeductionProfile}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Before &amp; After Deduction Simulator
            </h2>
            <span className="text-xs font-mono text-slate-500">{activeDraft.financialYear}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-600 mb-1">Profile Label</label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">80C (Cap ₹1,50,000 — Old)</label>
              <input
                type="number"
                min={0}
                value={sim80C}
                onChange={(e) => setSim80C(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">80CCD(1B) NPS Self (Cap ₹50,000 — Old)</label>
              <input
                type="number"
                min={0}
                value={sim80CCD1B}
                onChange={(e) => setSim80CCD1B(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">80CCD(2) Employer NPS (Both Regimes)</label>
              <input
                type="number"
                min={0}
                value={sim80CCD2}
                onChange={(e) => setSim80CCD2(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">80D Self &amp; Family (Old)</label>
              <input
                type="number"
                min={0}
                value={sim80DSelf}
                onChange={(e) => setSim80DSelf(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">80D Parents (Old)</label>
              <input
                type="number"
                min={0}
                value={sim80DParents}
                onChange={(e) => setSim80DParents(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">80E Education Loan Int. (Old)</label>
              <input
                type="number"
                min={0}
                value={sim80E}
                onChange={(e) => setSim80E(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">80TTA / 80TTB Interest (Old)</label>
              <input
                type="number"
                min={0}
                value={sim80TT}
                onChange={(e) => setSim80TT(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono tabular-nums"
              />
            </div>
          </div>

          {error && <p className="text-xs text-red-700">{error}</p>}
          {notice && <p className="text-xs text-emerald-800">{notice}</p>}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-900 text-white text-xs font-semibold hover:bg-indigo-800 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Deduction Profile'}
            </button>
          </div>
        </form>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 mb-1">
              Simulated Tax Impact
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Comparing baseline draft vs simulated deductions
            </p>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={beforeAfterData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="scenario" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(v) => formatInr(Number(v || 0))} />
                  <Bar dataKey="OldRegime" name="Old Regime" fill="#0F172A" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="NewRegime" name="New Regime" fill="#3730A3" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-4 border-t border-slate-100 text-xs">
            <div>
              <p className="text-slate-500">Old Regime Tax Change</p>
              <p className="font-mono text-base font-bold text-emerald-700 tabular-nums mt-0.5">
                {oldDelta >= 0 ? `Saves ${formatInr(oldDelta)}` : `+${formatInr(Math.abs(oldDelta))}`}
              </p>
            </div>
            <div>
              <p className="text-slate-500">New Regime Tax Change</p>
              <p className="font-mono text-base font-bold text-indigo-900 tabular-nums mt-0.5">
                {newDelta >= 0 ? `Saves ${formatInr(newDelta)}` : `+${formatInr(Math.abs(newDelta))}`}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Statutory Headroom Breakdown */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
          Eligible Deduction Headroom &amp; Suitability
        </h2>
        <div className="divide-y divide-slate-200">
          {baseline.optimisationOpportunities.map((opp) => (
            <div key={opp.section} className="py-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-4">
                <p className="font-display text-sm font-semibold text-slate-900">
                  {opp.section} — {opp.title}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Regimes: {opp.applicableRegimes.map((r) => r.toUpperCase()).join(' / ')}
                </p>
              </div>
              <div className="lg:col-span-4 grid grid-cols-3 gap-2 text-xs">
                <div>
                  <p className="text-slate-500">Claimed</p>
                  <p className="font-mono font-semibold tabular-nums">{formatInr(opp.currentClaimed)}</p>
                </div>
                <div>
                  <p className="text-slate-500">Cap</p>
                  <p className="font-mono font-semibold tabular-nums">{formatInr(opp.statutoryLimit)}</p>
                </div>
                <div>
                  <p className="text-slate-500">Remaining</p>
                  <p className="font-mono font-semibold text-indigo-900 tabular-nums">
                    {formatInr(opp.remainingHeadroom)}
                  </p>
                </div>
              </div>
              <div className="lg:col-span-4 text-xs text-slate-600">
                <p className="text-slate-900 font-medium">{opp.recommendation}</p>
                <p className="mt-1 text-slate-500">{opp.suitabilityNote}</p>
                {(opp.estimatedTaxSavingsOld > 0 || opp.estimatedTaxSavingsNew > 0) && (
                  <p className="mt-1 font-mono text-emerald-700">
                    Potential tax reduction: Old {formatInr(opp.estimatedTaxSavingsOld)} · New{' '}
                    {formatInr(opp.estimatedTaxSavingsNew)}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Saved Deduction Profiles */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 mb-3">
          Saved Deduction Profiles
        </h2>
        {tableError && (
          <div className="mb-3 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {tableError}
          </div>
        )}
        {deductionRecords.length === 0 ? (
          <p className="text-xs text-slate-500">No deduction profiles saved yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Label</th>
                  <th className="py-2 px-3 font-medium">FY</th>
                  <th className="py-2 px-3 font-medium text-right">80C</th>
                  <th className="py-2 px-3 font-medium text-right">80CCD(1B+2)</th>
                  <th className="py-2 px-3 font-medium text-right">80D</th>
                  <th className="py-2 px-3 font-medium">Saved</th>
                  <th className="py-2 pl-3 font-medium text-right">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {deductionRecords.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{r.label}</td>
                    <td className="py-2.5 px-3 font-mono">{r.financial_year}</td>
                    <td className="py-2.5 px-3 font-mono text-right tabular-nums">{formatInr(r.sec_80c)}</td>
                    <td className="py-2.5 px-3 font-mono text-right tabular-nums">
                      {formatInr(r.sec_80ccd_1b + r.sec_80ccd_2)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right tabular-nums">
                      {formatInr(r.sec_80d_self + r.sec_80d_parents)}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{formatDateShort(r.created_at)}</td>
                    <td className="py-2.5 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteDeduction(r.id)}
                        disabled={deletingId !== null}
                        className="text-slate-400 hover:text-red-700 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        aria-label="Delete deduction profile"
                      >
                        {deletingId === r.id ? (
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
