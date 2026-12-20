import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Check, Download } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { WorkspaceTab } from '../layouts/DashboardLayout.tsx';
import { api, getErrorMessage } from '../services/api.ts';
import { formatInr } from '../utils/format.ts';

interface RegimeComparisonPageProps {
  onNavigate: (tab: WorkspaceTab) => void;
}

export default function RegimeComparisonPage({ onNavigate }: RegimeComparisonPageProps) {
  const { calculations } = useApp();
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const latest = calculations[0] || null;

  if (!latest) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto mt-8">
        <h2 className="font-display text-xl font-bold text-slate-950">No calculation to compare yet</h2>
        <p className="text-sm text-slate-600 mt-2">
          Run a tax calculation first to see your side-by-side Old vs New Regime breakdown and breakeven threshold.
        </p>
        <button
          onClick={() => onNavigate('calculator')}
          className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-900 text-white text-sm font-semibold cursor-pointer"
        >
          Open Tax Calculator
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  const res = latest.result;
  const oldR = res.oldRegime;
  const newR = res.newRegime;

  const comparisonRows = [
    { label: 'Gross Income', oldVal: oldR.grossIncome, newVal: newR.grossIncome },
    { label: 'Salary Exemptions (HRA + LTA)', oldVal: oldR.exemptionsTotal, newVal: newR.exemptionsTotal },
    {
      label: 'Standard & Professional Tax Deduction',
      oldVal: oldR.standardDeduction + oldR.professionalTaxDeduction,
      newVal: newR.standardDeduction,
    },
    { label: 'House Property Net', oldVal: oldR.housePropertyNet, newVal: newR.housePropertyNet },
    { label: 'Chapter VI-A Deductions', oldVal: oldR.deductionsTotal, newVal: newR.deductionsTotal },
    { label: 'Total Taxable Income', oldVal: oldR.totalTaxableIncome, newVal: newR.totalTaxableIncome },
    { label: 'Slab Tax Before Rebate', oldVal: oldR.slabTaxBeforeRebate, newVal: newR.slabTaxBeforeRebate },
    {
      label: 'Section 87A Rebate & Marginal Relief',
      oldVal: oldR.rebate87A,
      newVal: newR.rebate87A + newR.marginalRelief87A,
    },
    { label: 'Special-Rate Capital Gains Tax', oldVal: oldR.specialRateCapGainsTax, newVal: newR.specialRateCapGainsTax },
    { label: 'Surcharge', oldVal: oldR.surcharge, newVal: newR.surcharge },
    { label: 'Health & Education Cess (4%)', oldVal: oldR.cess, newVal: newR.cess },
    { label: 'Final Estimated Tax Liability', oldVal: oldR.finalTaxLiability, newVal: newR.finalTaxLiability, bold: true },
  ];

  const chartData = [
    { stage: 'Taxable Income', Old: oldR.totalTaxableIncome, New: newR.totalTaxableIncome },
    { stage: 'Slab Tax', Old: oldR.slabTaxBeforeRebate, New: newR.slabTaxBeforeRebate },
    { stage: 'Final Liability', Old: oldR.finalTaxLiability, New: newR.finalTaxLiability },
  ];

  async function handleDownloadPdf() {
    if (!latest || downloading) return;
    setDownloadError('');
    setDownloading(true);
    try {
      await api.downloadCalculationPdf(latest.id, latest.title);
    } catch (err) {
      setDownloadError(getErrorMessage(err, 'Failed to download calculation PDF report.'));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs text-slate-500">
              {res.financialYear} ({res.assessmentYear}) · {latest.title}
              {res.ruleVersion ? ` · Rule ${res.ruleVersion}` : ''}
            </p>
            <h1 className="font-display text-2xl font-bold text-slate-950 mt-0.5">
              Side-by-Side Regime Comparison
            </h1>
          </div>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed self-start"
          >
            <Download className="w-3.5 h-3.5" />
            {downloading ? 'Preparing PDF...' : 'Download Calculation PDF'}
          </button>
        </div>
        {downloadError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {downloadError}
          </div>
        )}
      </div>

      {/* Recommendation Summary Card */}
      <div className="bg-slate-950 text-white rounded-xl p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-8">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-indigo-300 mb-2">
            <Check className="w-4 h-4" />
            <span>Recommended Regime</span>
          </div>
          <h2 className="font-display text-2xl font-bold">
            {res.recommendedRegime === 'old'
              ? 'Old Tax Regime'
              : res.recommendedRegime === 'new'
              ? 'New Tax Regime (u/s 115BAC)'
              : 'Both Regimes Result in Equal Tax'}
          </h2>
          <p className="text-sm text-slate-300 mt-2 leading-relaxed">{res.comparisonNarrative}</p>
          {res.breakevenDeductionsForOld !== null && (
            <p className="text-xs text-indigo-200 mt-3">
              Breakeven insight: To match New Regime tax under the Old Regime, your total Old Regime exemptions and Chapter VI-A deductions would need to reach approximately{' '}
              <span className="font-mono font-semibold text-white">
                {formatInr(res.breakevenDeductionsForOld)}
              </span>
              .
            </p>
          )}
        </div>

        <div className="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-400">Net Tax Difference</p>
          <p className="font-mono text-3xl font-bold text-emerald-400 tabular-nums mt-1">
            {formatInr(res.taxSavings)}
          </p>
          <div className="mt-4 pt-3 border-t border-slate-800 space-y-1 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-400">Old Effective Rate</span>
              <span className="font-mono">{oldR.effectiveTaxRate}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">New Effective Rate</span>
              <span className="font-mono">{newR.effectiveTaxRate}%</span>
            </div>
          </div>
        </div>
      </div>

      {/* Visual Chart + Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Line-by-Line Statutory Comparison
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-3 px-5 font-medium">Component</th>
                  <th className="py-3 px-4 font-medium text-right">Old Regime</th>
                  <th className="py-3 px-4 font-medium text-right">New Regime</th>
                  <th className="py-3 px-5 font-medium text-right">Diff (Old - New)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {comparisonRows.map((row) => {
                  const delta = row.oldVal - row.newVal;
                  return (
                    <tr key={row.label} className={row.bold ? 'bg-slate-50 font-semibold text-slate-950' : ''}>
                      <td className="py-3 px-5 text-slate-700">{row.label}</td>
                      <td className="py-3 px-4 font-mono text-right tabular-nums">{formatInr(row.oldVal)}</td>
                      <td className="py-3 px-4 font-mono text-right tabular-nums">{formatInr(row.newVal)}</td>
                      <td className="py-3 px-5 font-mono text-right tabular-nums text-slate-600">
                        {delta > 0 ? `+${formatInr(delta)}` : formatInr(delta)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-900 mb-4">
            Taxable Income vs Final Tax
          </h3>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="stage" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#475569' }}
                  tickFormatter={(v) => `₹${Math.round(v / 1000)}k`}
                />
                <Tooltip formatter={(value) => formatInr(Number(value || 0))} />
                <Bar dataKey="Old" name="Old Regime" fill="#0F172A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="New" name="New Regime" fill="#3730A3" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
