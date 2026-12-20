import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowRight, Calculator, FileText } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { WorkspaceTab } from '../layouts/DashboardLayout.tsx';
import { formatDateShort, formatInr } from '../utils/format.ts';

interface DashboardPageProps {
  onNavigate: (tab: WorkspaceTab) => void;
}

const CHART_COLORS = ['#0F172A', '#3730A3', '#0284C7', '#059669', '#64748B'];

export default function DashboardPage({ onNavigate }: DashboardPageProps) {
  const { calculations, loadingWorkspace, setActiveDraft } = useApp();

  if (loadingWorkspace) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-28 rounded-xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
        <div className="h-80 rounded-xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  const latest = calculations[0] || null;

  if (!latest) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto mt-8">
        <Calculator className="w-10 h-10 text-indigo-900 mx-auto mb-4" />
        <h2 className="font-display text-2xl font-bold text-slate-950">
          No tax calculations saved yet
        </h2>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          Enter your salary, house property, or business income and eligible deductions to calculate estimated Old vs New Tax Regime liabilities. Dashboard figures are based on your saved inputs and are illustrative.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            onClick={() => onNavigate('income')}
            className="px-5 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            Log Income Sources
          </button>
          <button
            onClick={() => onNavigate('calculator')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-900 text-white text-sm font-semibold hover:bg-indigo-800 cursor-pointer"
          >
            Enter Income &amp; Calculate
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  const res = latest.result;
  const recommendedObj =
    res.recommendedRegime === 'old' ? res.oldRegime : res.newRegime;

  const regimeCompareData = [
    {
      metric: 'Taxable Income',
      Old: res.oldRegime.totalTaxableIncome,
      New: res.newRegime.totalTaxableIncome,
    },
    {
      metric: 'Deductions',
      Old:
        res.oldRegime.deductionsTotal +
        res.oldRegime.exemptionsTotal +
        res.oldRegime.standardDeduction +
        res.oldRegime.professionalTaxDeduction,
      New: res.newRegime.deductionsTotal + res.newRegime.standardDeduction,
    },
    {
      metric: 'Final Tax',
      Old: res.oldRegime.finalTaxLiability,
      New: res.newRegime.finalTaxLiability,
    },
  ];

  const incomeBreakdownData = [
    { name: 'Salary', value: res.incomeSummary.salaryGross },
    { name: 'House Property', value: Math.max(0, res.incomeSummary.housePropertyOld) },
    { name: 'Business', value: res.incomeSummary.businessNetProfit },
    { name: 'Capital Gains', value: res.incomeSummary.capitalGainsTotal },
    { name: 'Other Income', value: res.incomeSummary.otherIncomeTotal },
  ].filter((d) => d.value > 0);

  const activeDeductions = [
    ...res.oldRegime.deductionBreakdown
      .filter((d) => d.allowed > 0)
      .map((d) => ({
        section: d.section,
        allowed: d.allowed,
        limit: d.limit,
      })),
    {
      section: 'Standard Deduction',
      allowed: res.oldRegime.standardDeduction,
      limit: null,
    },
    {
      section: 'HRA Exemption',
      allowed: res.oldRegime.hraExemption,
      limit: null,
    },
    {
      section: 'LTA Exemption',
      allowed: res.oldRegime.ltaExemption,
      limit: null,
    },
    {
      section: 'Professional Tax',
      allowed: res.oldRegime.professionalTaxDeduction,
      limit: null,
    },
  ].filter((d) => d.allowed > 0);

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            Latest Saved Assessment · {res.financialYear} ({res.assessmentYear}) · {formatDateShort(latest.createdAt)}
          </p>
          <h1 className="font-display text-2xl font-bold text-slate-950 mt-0.5">
            {latest.title}
          </h1>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => onNavigate('calculator')}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            New Calculation
          </button>
          <button
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-indigo-900 cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      {res.unsupportedCategories.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-950">
            <p className="font-semibold">
              Unsupported Income Category Flagged: {res.unsupportedCategories[0].category} (
              {formatInr(res.unsupportedCategories[0].amount)})
            </p>
            <p className="mt-1 text-amber-900">{res.unsupportedCategories[0].guidance}</p>
          </div>
        </div>
      )}

      {/* Illustrative estimate notice */}
      <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
        Tax figures and savings shown here are estimates for planning and educational purposes. They are not an official tax computation or professional tax advice.
      </div>

      {/* 6 Primary Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Annual Gross Income</p>
          <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-2">
            {formatInr(res.incomeSummary.totalGrossIncome)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            Taxable Income ({recommendedObj.regime === 'old' ? 'Old' : 'New'} Regime)
          </p>
          <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-2">
            {formatInr(recommendedObj.totalTaxableIncome)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Potential Tax Savings</p>
          <p className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-2">
            {formatInr(res.taxSavings)}
          </p>
          <p className="text-xs text-slate-600 mt-1">
            Recommended:{' '}
            <span className="font-semibold text-indigo-900">
              {res.recommendedRegime === 'old'
                ? 'Old Tax Regime'
                : res.recommendedRegime === 'new'
                ? 'New Tax Regime'
                : 'Equal Liability'}
            </span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Old Regime Estimated Tax</p>
          <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-2">
            {formatInr(res.oldRegime.finalTaxLiability)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            Effective rate: {res.oldRegime.effectiveTaxRate}%
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">New Regime Estimated Tax</p>
          <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-2">
            {formatInr(res.newRegime.finalTaxLiability)}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            Effective rate: {res.newRegime.effectiveTaxRate}%
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Old Regime Deductions + Exemptions</p>
          <p className="font-mono text-2xl font-bold text-indigo-900 tabular-nums mt-2">
            {formatInr(
              res.oldRegime.deductionsTotal +
                res.oldRegime.exemptionsTotal +
                res.oldRegime.standardDeduction +
                res.oldRegime.professionalTaxDeduction
            )}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            New Regime allowed:{' '}
            <span className="font-mono">
              {formatInr(res.newRegime.deductionsTotal + res.newRegime.standardDeduction)}
            </span>
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Old vs New Regime Comparison
            </h2>
            <button
              onClick={() => onNavigate('comparison')}
              className="text-xs font-medium text-indigo-800 hover:underline cursor-pointer"
            >
              Detailed Comparison
            </button>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={regimeCompareData} margin={{ top: 10, right: 16, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="metric" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#475569' }}
                  tickFormatter={(v) => `₹${Math.round(v / 1000)}k`}
                />
                <Tooltip
                  formatter={(value) => formatInr(Number(value || 0))}
                  contentStyle={{ borderRadius: '8px', borderColor: '#CBD5E1', fontSize: '12px' }}
                />
                <Bar dataKey="Old" name="Old Regime" fill="#0F172A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="New" name="New Regime" fill="#3730A3" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
            Income Head Breakdown
          </h2>
          {incomeBreakdownData.length > 0 ? (
            <>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={incomeBreakdownData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={2}
                    >
                      {incomeBreakdownData.map((_entry, index) => (
                        <Cell key={index} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value) => formatInr(Number(value || 0))} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 mt-2">
                {incomeBreakdownData.map((item, idx) => (
                  <div key={item.name} className="flex items-center justify-between text-xs">
                    <span className="text-slate-600">
                      <span
                        className="inline-block w-2.5 h-2.5 rounded-xs mr-2"
                        style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                      />
                      {item.name}
                    </span>
                    <span className="font-mono font-medium text-slate-900 tabular-nums">
                      {formatInr(item.value)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-500">No positive income heads entered.</p>
          )}
        </div>
      </div>

      {/* Deduction Breakdown + Calculation History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Deductions &amp; Exemptions (Old Regime)
            </h2>
            <button
              onClick={() => onNavigate('optimisation')}
              className="text-xs font-medium text-indigo-800 hover:underline cursor-pointer"
            >
              Optimise
            </button>
          </div>
          {activeDeductions.length === 0 ? (
            <p className="text-xs text-slate-500">
              No deductions or exemptions have been recorded in this calculation.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {activeDeductions.map((d) => (
                <div key={d.section} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-medium text-slate-900">{d.section}</p>
                    <p className="text-slate-500">
                      {d.limit
                        ? `Limit: ${formatInr(d.limit)}`
                        : d.section === 'Standard Deduction'
                        ? 'Allowed amount'
                        : 'Recorded amount'}
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatInr(d.allowed)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Recent Calculation History
            </h2>
            <button
              onClick={() => onNavigate('profile')}
              className="text-xs font-medium text-indigo-800 hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2 pr-3 font-medium">Assessment</th>
                  <th className="py-2 px-3 font-medium">FY</th>
                  <th className="py-2 px-3 font-medium text-right">Old Tax</th>
                  <th className="py-2 px-3 font-medium text-right">New Tax</th>
                  <th className="py-2 pl-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {calculations.slice(0, 5).map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{c.title}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-600">{c.financialYear}</td>
                    <td className="py-2.5 px-3 font-mono text-right tabular-nums text-slate-800">
                      {formatInr(c.oldTax)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right tabular-nums text-slate-800">
                      {formatInr(c.newTax)}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <button
                        onClick={() => {
                          setActiveDraft(c.input);
                          onNavigate('calculator');
                        }}
                        className="text-indigo-800 font-medium hover:underline cursor-pointer"
                      >
                        Load
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
