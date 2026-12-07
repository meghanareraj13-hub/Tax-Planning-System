import React, { useState } from 'react';
import { ArrowRight, Calculator, Check, ChevronRight, FileText, ShieldCheck } from 'lucide-react';
import { api } from '../services/api.ts';
import { TaxCalculationOutput } from '../tax_engine/types.ts';
import { formatInr } from '../utils/format.ts';

interface LandingPageProps {
  isAuthenticated: boolean;
  onNavigateAuth: (mode: 'login' | 'register') => void;
  onEnterWorkspace: () => void;
}

export default function LandingPage({
  isAuthenticated,
  onNavigateAuth,
  onEnterWorkspace,
}: LandingPageProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [layersImgFailed, setLayersImgFailed] = useState(false);

  // Interactive server-backed deterministic quick preview (no fabricated static figures)
  const [quickSalary, setQuickSalary] = useState<string>('1500000');
  const [quick80C, setQuick80C] = useState<string>('150000');
  const [quickFy, setQuickFy] = useState<'FY 2025-26' | 'FY 2024-25'>('FY 2025-26');
  const [previewResult, setPreviewResult] = useState<TaxCalculationOutput | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');

  async function handleQuickPreview(e: React.FormEvent) {
    e.preventDefault();
    setPreviewError('');
    setPreviewLoading(true);
    try {
      const res = await api.previewTax({
        financialYear: quickFy,
        employmentType: 'salaried',
        grossSalary: Number(quickSalary) || 0,
        sec80C: Number(quick80C) || 0,
      });
      setPreviewResult(res.calculation);
    } catch (err) {
      setPreviewError((err as Error).message);
    } finally {
      setPreviewLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Three-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Tax Saving Assistant
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#capabilities" className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#how-it-works" className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#regimes" className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0">
              Regimes
            </a>
            <a href="#ai-advisor" className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0">
              AI Advisor
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            {isAuthenticated ? (
              <button
                onClick={onEnterWorkspace}
                className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-indigo-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Workspace
              </button>
            ) : (
              <button
                onClick={() => onNavigateAuth('register')}
                className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-indigo-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Start Planning
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-xs font-medium tracking-wide text-indigo-800 mb-4">
                Indian Income Tax Planning · FY 2024-25 &amp; FY 2025-26
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-950 mb-6"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', lineHeight: 1.08, textWrap: 'balance' }}
              >
                Compare Old and New Tax Regimes with verified precision.
              </h1>
              <p className="text-base lg:text-lg text-slate-600 leading-relaxed max-w-2xl mb-8">
                A deterministic Indian tax calculation engine paired with Gemini AI advisory. Evaluate salary exemptions, HRA, housing loan interest, and Chapter VI-A deductions side by side, then export an audit-ready PDF summary.
              </p>
              <div className="flex flex-wrap items-center gap-4">
                <button
                  onClick={() => (isAuthenticated ? onEnterWorkspace() : onNavigateAuth('register'))}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-indigo-900 rounded-lg hover:bg-indigo-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isAuthenticated ? 'Go to Dashboard' : 'Create Free Account'}
                  <ArrowRight className="w-4 h-4" />
                </button>
                {!isAuthenticated && (
                  <button
                    onClick={() => onNavigateAuth('login')}
                    className="px-5 py-3 text-sm font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Sign In
                  </button>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 flex">
              <div className="w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100 min-h-[280px]">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/hero_tax_workspace_1796625749735.jpg"
                    alt="Modern financial advisory desk with navy ledger and laptop"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full min-h-[280px] flex flex-col items-center justify-center p-8 bg-gradient-to-br from-slate-900 to-indigo-950 text-white">
                    <Calculator className="w-10 h-10 text-indigo-300 mb-3" />
                    <p className="font-display font-semibold text-lg">Deterministic Tax Engine</p>
                    <p className="text-sm text-slate-300 mt-1 text-center">
                      FY 2024-25 &amp; FY 2025-26 Indian Income Tax Act Computations
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Interactive Server-Backed Quick Estimator Strip */}
          <div className="max-w-7xl mx-auto px-6 pb-14">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-5">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Live Regime Quick Check
                  </h2>
                  <p className="text-xs text-slate-600">
                    Calculated directly by the backend tax engine for salaried resident individuals under age 60.
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-500">
                  Deterministic Python &amp; Node Ruleset
                </span>
              </div>

              <form onSubmit={handleQuickPreview} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Financial Year
                  </label>
                  <select
                    value={quickFy}
                    onChange={(e) => setQuickFy(e.target.value as 'FY 2025-26' | 'FY 2024-25')}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-800"
                  >
                    <option value="FY 2025-26">FY 2025-26 (AY 2026-27)</option>
                    <option value="FY 2024-25">FY 2024-25 (AY 2025-26)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Annual Gross Salary (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={quickSalary}
                    onChange={(e) => setQuickSalary(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Section 80C Investments (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={quick80C}
                    onChange={(e) => setQuick80C(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-800"
                  />
                </div>
                <button
                  type="submit"
                  disabled={previewLoading}
                  className="h-10 px-5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-indigo-900 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  {previewLoading ? 'Computing...' : 'Compute Comparison'}
                </button>
              </form>

              {previewError && (
                <p className="mt-3 text-sm text-red-700">{previewError}</p>
              )}

              {previewResult && (
                <div className="mt-5 pt-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div>
                    <p className="text-xs text-slate-500">Old Regime Tax</p>
                    <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
                      {formatInr(previewResult.oldRegime.finalTaxLiability)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">New Regime Tax</p>
                    <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
                      {formatInr(previewResult.newRegime.finalTaxLiability)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Recommended</p>
                    <p className="text-base font-semibold text-indigo-900 mt-0.5">
                      {previewResult.recommendedRegime === 'new'
                        ? 'New Regime'
                        : previewResult.recommendedRegime === 'old'
                        ? 'Old Regime'
                        : 'Equal Liability'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Estimated Savings</p>
                    <p className="font-mono text-lg font-semibold text-emerald-700 tabular-nums mt-0.5">
                      {formatInr(previewResult.taxSavings)}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Capabilities Bento */}
        <section id="capabilities" className="max-w-7xl mx-auto px-6 py-20">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-medium text-indigo-800 mb-2">Core Architecture</p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-slate-950">
              Built around transparent Indian tax rules, not black-box estimates.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-8">
              <p className="text-xs font-mono text-slate-500 mb-3">01. Deterministic Computation Engine</p>
              <h3 className="font-display text-xl font-semibold text-slate-900 mb-3">
                Exact slab math, rebates, marginal relief, surcharge, and cess
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed mb-5">
                Every tax liability is computed deterministically using separated Financial Year rule configurations—never delegated to an LLM. Unsupported categories such as VDA/Crypto or Foreign Income are flagged explicitly rather than silently treated as zero.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-slate-700">
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-indigo-800 shrink-0" />
                  <span>HRA u/s 10(13A) &amp; LTA u/s 10(5)</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-indigo-800 shrink-0" />
                  <span>Section 87A Rebate &amp; Marginal Relief</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-indigo-800 shrink-0" />
                  <span>House Property u/s 24(a), 24(b), 71(3A)</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-indigo-800 shrink-0" />
                  <span>Age-based Old Regime slab brackets</span>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-8">
              <p className="text-xs font-mono text-slate-500 mb-3">02. Deduction Optimisation</p>
              <h3 className="font-display text-xl font-semibold text-slate-900 mb-3">
                Headroom tracking without forced product pitching
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Evaluate remaining statutory limits across 80C, 80D, 80CCD(1B), 80CCD(2), 24(b), and 80TTA/80TTB with clear liquidity and suitability notes.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-8">
              <p className="text-xs font-mono text-slate-500 mb-3">03. Financial Reports</p>
              <h3 className="font-display text-xl font-semibold text-slate-900 mb-3">
                Downloadable PDF tax summaries
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed mb-4">
                Export structured PDF advisory documents containing income breakdowns, regime comparisons, assumptions, and calculation history.
              </p>
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-900">
                <FileText className="w-4 h-4" />
                <span>Server-rendered A4 PDF output</span>
              </div>
            </div>

            <div className="md:col-span-2 bg-slate-900 text-white rounded-xl p-8">
              <p className="text-xs font-mono text-indigo-300 mb-3">04. Context-Aware Gemini Advisory</p>
              <h3 className="font-display text-xl font-semibold mb-3">
                Ask plain-language questions grounded in your saved numbers
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                The AI Tax Assistant reads your latest computed Old and New Regime breakdown from SQLite—explaining slab transitions, breakeven deductions, and section eligibility while flagging edge cases that need Chartered Accountant review.
              </p>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="bg-white border-y border-slate-200">
          <div className="max-w-7xl mx-auto px-6 py-20">
            <div className="max-w-2xl mb-12">
              <p className="text-xs font-medium text-indigo-800 mb-2">Workflow</p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-slate-950">
                Four structured steps from raw salary to tax clarity
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
              {[
                {
                  step: '01',
                  title: 'Configure Taxpayer Profile',
                  desc: 'Set age bracket, employment category, metro status, and Financial Year.',
                },
                {
                  step: '02',
                  title: 'Record Income Heads',
                  desc: 'Log salary components, HRA rent, house property, business profit, and capital gains.',
                },
                {
                  step: '03',
                  title: 'Run Regime Comparison',
                  desc: 'Compute Old vs New Regime liabilities, slab breakdowns, and breakeven thresholds.',
                },
                {
                  step: '04',
                  title: 'Optimise & Export PDF',
                  desc: 'Review remaining deduction headroom, consult the AI Advisor, and download PDF reports.',
                },
              ].map((item) => (
                <div key={item.step} className="pt-4 border-t border-slate-200">
                  <span className="font-mono text-xs font-semibold text-indigo-800">{item.step}</span>
                  <h3 className="font-display text-base font-semibold text-slate-900 mt-2 mb-2">
                    {item.title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Regime Comparison Overview */}
        <section id="regimes" className="max-w-7xl mx-auto px-6 py-20">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-medium text-indigo-800 mb-2">Statutory Rules Overview</p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-slate-950">
              FY 2025-26 New Regime vs Old Regime Key Rules
            </h2>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3.5 px-5">Provision</th>
                    <th className="py-3.5 px-5">Old Tax Regime (FY 2024-25 &amp; 2025-26)</th>
                    <th className="py-3.5 px-5">New Tax Regime (FY 2024-25)</th>
                    <th className="py-3.5 px-5">New Tax Regime (FY 2025-26)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm text-slate-700">
                  <tr>
                    <td className="py-3.5 px-5 font-medium text-slate-900">Standard Deduction (Salary)</td>
                    <td className="py-3.5 px-5 font-mono tabular-nums">₹50,000</td>
                    <td className="py-3.5 px-5 font-mono tabular-nums">₹75,000</td>
                    <td className="py-3.5 px-5 font-mono tabular-nums">₹75,000</td>
                  </tr>
                  <tr>
                    <td className="py-3.5 px-5 font-medium text-slate-900">Basic Exemption Limit</td>
                    <td className="py-3.5 px-5 font-mono tabular-nums">₹2.5L / ₹3L (60+) / ₹5L (80+)</td>
                    <td className="py-3.5 px-5 font-mono tabular-nums">₹3,00,000</td>
                    <td className="py-3.5 px-5 font-mono tabular-nums">₹4,00,000</td>
                  </tr>
                  <tr>
                    <td className="py-3.5 px-5 font-medium text-slate-900">Section 87A Rebate Limit</td>
                    <td className="py-3.5 px-5 font-mono tabular-nums">Up to ₹5,00,000 (Max ₹12,500)</td>
                    <td className="py-3.5 px-5 font-mono tabular-nums">Up to ₹7,00,000 (Max ₹25,000)</td>
                    <td className="py-3.5 px-5 font-mono tabular-nums">Up to ₹12,00,000 (Max ₹60,000)</td>
                  </tr>
                  <tr>
                    <td className="py-3.5 px-5 font-medium text-slate-900">HRA, 80C, 80D, 24(b) Self-Occupied</td>
                    <td className="py-3.5 px-5">Eligible within statutory limits</td>
                    <td className="py-3.5 px-5">Not deductible</td>
                    <td className="py-3.5 px-5">Not deductible</td>
                  </tr>
                  <tr>
                    <td className="py-3.5 px-5 font-medium text-slate-900">Employer NPS u/s 80CCD(2)</td>
                    <td className="py-3.5 px-5">Up to 10% (14% Govt) of Basic+DA</td>
                    <td className="py-3.5 px-5">Up to 14% of Basic+DA</td>
                    <td className="py-3.5 px-5">Up to 14% of Basic+DA</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* AI Assistant Intro */}
        <section id="ai-advisor" className="bg-white border-t border-slate-200">
          <div className="max-w-7xl mx-auto px-6 py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-5">
              <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-[4/3]">
                {!layersImgFailed ? (
                  <img
                    src="/src/assets/images/tax_regime_layers_1796625749363.jpg"
                    alt="Layered architectural planes representing Indian tax brackets"
                    referrerPolicy="no-referrer"
                    onError={() => setLayersImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-slate-900 text-white p-8">
                    <ShieldCheck className="w-12 h-12 text-indigo-300" />
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7">
              <p className="text-xs font-medium text-indigo-800 mb-2">Gemini AI Advisory</p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-slate-950 mb-4">
                Understand the why behind every rupee saved.
              </h2>
              <p className="text-base text-slate-600 leading-relaxed mb-6">
                Once your deterministic calculation is saved, our server-side Gemini advisor explains slab impacts, Section 87A marginal relief thresholds, and deduction trade-offs in plain English—asking clarifying questions whenever details are incomplete.
              </p>
              <button
                onClick={() => (isAuthenticated ? onEnterWorkspace() : onNavigateAuth('register'))}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-indigo-900 transition-colors cursor-pointer whitespace-nowrap"
              >
                {isAuthenticated ? 'Open AI Tax Assistant' : 'Launch Tax Planning Workspace'}
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="bg-slate-950 text-slate-400 py-12">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex flex-col md:flex-row justify-between gap-6 pb-8 border-b border-slate-800">
            <div>
              <p className="font-display text-base font-bold text-white">Tax Saving Assistant</p>
              <p className="text-xs text-slate-400 mt-1 max-w-md">
                AI-Powered Indian Tax Planning and Regime Optimisation Platform. Built for transparent financial analysis.
              </p>
            </div>
            <div className="flex flex-wrap gap-6 text-xs">
              <a href="#capabilities" className="hover:text-white transition-colors">Capabilities</a>
              <a href="#how-it-works" className="hover:text-white transition-colors">How It Works</a>
              <a href="#regimes" className="hover:text-white transition-colors">Regime Rules</a>
              <a href="#ai-advisor" className="hover:text-white transition-colors">AI Advisor</a>
            </div>
          </div>
          <div className="pt-6 text-xs text-slate-500 flex flex-col sm:flex-row justify-between gap-3">
            <p>
              Disclaimer: Calculations follow verified FY 2024-25 and FY 2025-26 provisions for planning and academic purposes. Verify final ITR liabilities with a Chartered Accountant or the Income Tax Department portal.
            </p>
            <p className="whitespace-nowrap shrink-0">© 2026 Tax Saving Assistant</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
