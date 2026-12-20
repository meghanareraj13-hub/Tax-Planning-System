import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Info, Play } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { api, getErrorMessage } from '../services/api.ts';
import { AgeGroup, EmploymentType, FinancialYear, TaxCalculationOutput } from '../tax_engine/types.ts';
import { formatInr } from '../utils/format.ts';

export default function TaxCalculatorPage() {
  const {
    activeDraft,
    setActiveDraft,
    calculations,
    incomeRecords,
    deductionRecords,
    refreshWorkspace,
  } = useApp();

  const [title, setTitle] = useState(`${activeDraft.financialYear} Tax Calculation`);
  const [result, setResult] = useState<TaxCalculationOutput | null>(
    calculations[0]?.result || null
  );
  const [savedCalcId, setSavedCalcId] = useState<number | null>(calculations[0]?.id || null);
  const [calculating, setCalculating] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [error, setError] = useState('');
  const [pdfError, setPdfError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  function updateNum(key: keyof typeof activeDraft, val: string) {
    const parsed = Math.max(0, Number(val) || 0);
    setActiveDraft((prev) => ({ ...prev, [key]: parsed }));
  }

  function applySavedIncome(idStr: string) {
    const rec = incomeRecords.find((r) => String(r.id) === idStr);
    if (!rec) return;
    setActiveDraft((prev) => ({
      ...prev,
      financialYear: rec.financial_year,
      grossSalary: rec.gross_salary,
      basicPlusDa: rec.basic_plus_da,
      hraReceived: rec.hra_received,
      rentPaid: rec.rent_paid,
      ltaClaimed: rec.lta_claimed,
      professionalTax: rec.professional_tax,
      selfOccupiedLoanInterest: rec.self_occupied_loan_interest,
      rentalIncome: rec.rental_income,
      municipalTaxesPaid: rec.municipal_taxes_paid,
      letOutLoanInterest: rec.let_out_loan_interest,
      businessNetProfit: rec.business_net_profit,
      stcg111A: rec.stcg_111a,
      ltcg112A: rec.ltcg_112a,
      otherStcg: rec.other_stcg,
      savingsInterest: rec.savings_interest,
      fdOtherInterest: rec.fd_other_interest,
      dividendIncome: rec.dividend_income,
      unsupportedIncomeAmount: rec.unsupported_income_amount,
      unsupportedIncomeCategory: rec.unsupported_income_category,
    }));
  }

  function applySavedDeduction(idStr: string) {
    const rec = deductionRecords.find((r) => String(r.id) === idStr);
    if (!rec) return;
    setActiveDraft((prev) => ({
      ...prev,
      sec80C: rec.sec_80c,
      sec80CCD1B: rec.sec_80ccd_1b,
      sec80CCD2: rec.sec_80ccd_2,
      sec80DSelf: rec.sec_80d_self,
      sec80DParents: rec.sec_80d_parents,
      parentsSenior: Boolean(rec.parents_senior),
      sec80E: rec.sec_80e,
      sec80G: rec.sec_80g,
      sec80TT: rec.sec_80tt,
    }));
  }

  async function handleCalculate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setPdfError('');
    setSavedNotice('');
    setCalculating(true);
    try {
      const res = await api.calculateTax({
        ...activeDraft,
        title: title.trim() || `${activeDraft.financialYear} Assessment`,
        save: true,
      });
      setResult(res.calculation);
      setSavedCalcId(res.calculationId);
      await refreshWorkspace();
      setSavedNotice('Calculation computed deterministically and saved to history.');
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to compute tax calculation.'));
    } finally {
      setCalculating(false);
    }
  }

  async function handleDownloadPdf() {
    if (!savedCalcId || downloadingPdf) return;
    setPdfError('');
    setDownloadingPdf(true);
    try {
      await api.downloadCalculationPdf(savedCalcId, title || `tax_calculation_${savedCalcId}`);
    } catch (err) {
      setPdfError(getErrorMessage(err, 'Failed to download calculation PDF report.'));
    } finally {
      setDownloadingPdf(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950">Tax Calculator</h1>
          <p className="text-sm text-slate-600 mt-1">
            Deterministic Old &amp; New Regime slab breakdown, rebates, marginal relief, surcharge, and cess.
          </p>
        </div>
        {(incomeRecords.length > 0 || deductionRecords.length > 0) && (
          <div className="flex flex-wrap gap-2">
            {incomeRecords.length > 0 && (
              <select
                defaultValue=""
                onChange={(e) => applySavedIncome(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-700"
              >
                <option value="" disabled>
                  Load Saved Income...
                </option>
                {incomeRecords.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label} ({r.financial_year})
                  </option>
                ))}
              </select>
            )}
            {deductionRecords.length > 0 && (
              <select
                defaultValue=""
                onChange={(e) => applySavedDeduction(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-700"
              >
                <option value="" disabled>
                  Load Saved Deductions...
                </option>
                {deductionRecords.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      <form onSubmit={handleCalculate} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Calculation Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Financial Year</label>
            <select
              value={activeDraft.financialYear}
              onChange={(e) =>
                setActiveDraft((p) => ({ ...p, financialYear: e.target.value as FinancialYear }))
              }
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="FY 2025-26">FY 2025-26 (AY 2026-27)</option>
              <option value="FY 2024-25">FY 2024-25 (AY 2025-26)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Age Category</label>
            <select
              value={activeDraft.ageGroup}
              onChange={(e) =>
                setActiveDraft((p) => ({ ...p, ageGroup: e.target.value as AgeGroup }))
              }
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="below60">Below 60 years</option>
              <option value="senior">Senior Citizen (60–79)</option>
              <option value="super_senior">Super Senior (80+)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Employment Type</label>
            <select
              value={activeDraft.employmentType}
              onChange={(e) =>
                setActiveDraft((p) => ({ ...p, employmentType: e.target.value as EmploymentType }))
              }
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="salaried">Salaried</option>
              <option value="pensioner">Pensioner</option>
              <option value="self_employed">Self-Employed / Professional</option>
              <option value="business">Business Owner</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pt-4 cursor-pointer">
            <input
              type="checkbox"
              checked={activeDraft.isMetro}
              onChange={(e) => setActiveDraft((p) => ({ ...p, isMetro: e.target.checked }))}
              className="rounded border-slate-300"
            />
            Metro City Resident (50% HRA Cap)
          </label>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pt-4 cursor-pointer">
            <input
              type="checkbox"
              checked={activeDraft.parentsSenior}
              onChange={(e) => setActiveDraft((p) => ({ ...p, parentsSenior: e.target.checked }))}
              className="rounded border-slate-300"
            />
            Parents are Senior Citizens (60+)
          </label>
        </div>

        {/* Income & Exemptions Grid */}
        <div className="pt-4 border-t border-slate-200">
          <h2 className="font-display text-sm font-semibold text-slate-900 mb-3">
            Income &amp; Salary Exemptions
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {(
              [
                ['Gross Salary (₹)', 'grossSalary'],
                ['Basic + DA (₹)', 'basicPlusDa'],
                ['HRA Received (₹)', 'hraReceived'],
                ['Rent Paid (₹)', 'rentPaid'],
                ['LTA Claimed (₹)', 'ltaClaimed'],
                ['Professional Tax (₹)', 'professionalTax'],
                ['Self-Occupied Home Loan Int.', 'selfOccupiedLoanInterest'],
                ['Business Net Profit (₹)', 'businessNetProfit'],
                ['STCG 111A (₹)', 'stcg111A'],
                ['LTCG 112A (₹)', 'ltcg112A'],
                ['Savings Bank Interest (₹)', 'savingsInterest'],
                ['FD / Other Interest (₹)', 'fdOtherInterest'],
              ] as const
            ).map(([labelText, fieldKey]) => (
              <div key={fieldKey}>
                <label className="block text-xs text-slate-600 mb-1">{labelText}</label>
                <input
                  type="number"
                  min={0}
                  value={activeDraft[fieldKey]}
                  onChange={(e) => updateNum(fieldKey, e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Chapter VI-A Deductions */}
        <div className="pt-4 border-t border-slate-200">
          <h2 className="font-display text-sm font-semibold text-slate-900 mb-3">
            Chapter VI-A Deductions
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {(
              [
                ['Section 80C (Cap ₹1.5L)', 'sec80C'],
                ['Section 80CCD(1B) Self NPS', 'sec80CCD1B'],
                ['Section 80CCD(2) Employer NPS', 'sec80CCD2'],
                ['Section 80D Self & Family', 'sec80DSelf'],
                ['Section 80D Parents', 'sec80DParents'],
                ['Section 80E Education Loan', 'sec80E'],
                ['Section 80G Donations', 'sec80G'],
                ['Section 80TTA / 80TTB', 'sec80TT'],
              ] as const
            ).map(([labelText, fieldKey]) => (
              <div key={fieldKey}>
                <label className="block text-xs text-slate-600 mb-1">{labelText}</label>
                <input
                  type="number"
                  min={0}
                  value={activeDraft[fieldKey]}
                  onChange={(e) => updateNum(fieldKey, e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
            ))}
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {error}
          </div>
        )}
        {savedNotice && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedNotice}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={calculating}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-indigo-900 text-white text-sm font-semibold hover:bg-indigo-800 cursor-pointer disabled:opacity-60"
          >
            <Play className="w-4 h-4" />
            {calculating ? 'Calculating...' : 'Compute & Save Tax Liability'}
          </button>
        </div>
      </form>

      {/* Detailed Deterministic Breakdown */}
      {result && (
        <div className="space-y-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-5 py-3 text-xs">
              <div className="text-slate-600">
                Tax Year: <span className="font-semibold text-slate-900">{result.financialYear}</span> ({result.assessmentYear})
                {result.ruleVersion && (
                  <span className="ml-3 font-mono text-slate-500">Rule: {result.ruleVersion}</span>
                )}
              </div>
              {savedCalcId && (
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={downloadingPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Download className="w-3.5 h-3.5" />
                  {downloadingPdf ? 'Preparing PDF...' : 'Download Calculation PDF'}
                </button>
              )}
            </div>
            {pdfError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                {pdfError}
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {[result.oldRegime, result.newRegime].map((reg) => (
              <div key={reg.regime} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-950">
                      {reg.regimeLabel}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Effective Rate: <span className="font-mono">{reg.effectiveTaxRate}%</span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-500">Final Liability</p>
                    <p className="font-mono text-xl font-bold text-indigo-950 tabular-nums">
                      {formatInr(reg.finalTaxLiability)}
                    </p>
                  </div>
                </div>

                {/* Waterfall Summary */}
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Gross Income</span>
                    <span className="font-mono font-medium tabular-nums">{formatInr(reg.grossIncome)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Exemptions (HRA + LTA)</span>
                    <span className="font-mono text-emerald-700 tabular-nums">-{formatInr(reg.exemptionsTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Standard &amp; Prof. Tax Deduction</span>
                    <span className="font-mono text-emerald-700 tabular-nums">
                      -{formatInr(reg.standardDeduction + reg.professionalTaxDeduction)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">House Property Net Impact</span>
                    <span className="font-mono tabular-nums">{formatInr(reg.housePropertyNet)}</span>
                  </div>
                  <div className="flex justify-between font-medium text-slate-900 pt-1 border-t border-slate-100">
                    <span>Gross Total Income</span>
                    <span className="font-mono tabular-nums">{formatInr(reg.grossTotalIncome)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Eligible Chapter VI-A Deductions</span>
                    <span className="font-mono text-emerald-700 tabular-nums">-{formatInr(reg.deductionsTotal)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-slate-950 pt-1 border-t border-slate-100">
                    <span>Total Taxable Income</span>
                    <span className="font-mono tabular-nums">{formatInr(reg.totalTaxableIncome)}</span>
                  </div>
                </div>

                {/* Slab-by-Slab Table */}
                <div>
                  <h4 className="text-xs font-semibold text-slate-800 mb-2">Slab Computation</h4>
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                          <th className="py-2 px-3 font-medium">Slab</th>
                          <th className="py-2 px-2 font-medium text-right">Rate</th>
                          <th className="py-2 px-2 font-medium text-right">Taxable</th>
                          <th className="py-2 px-3 font-medium text-right">Tax</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {reg.slabBreakdown.map((s) => (
                          <tr key={s.rangeLabel}>
                            <td className="py-2 px-3 text-slate-700">{s.rangeLabel}</td>
                            <td className="py-2 px-2 font-mono text-right">{s.ratePercent}%</td>
                            <td className="py-2 px-2 font-mono text-right tabular-nums">
                              {formatInr(s.taxableInSlab)}
                            </td>
                            <td className="py-2 px-3 font-mono text-right tabular-nums font-medium">
                              {formatInr(s.taxAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Post-Slab Adjustments */}
                <div className="space-y-1.5 text-xs pt-2 border-t border-slate-100">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Slab Tax Before Rebate</span>
                    <span className="font-mono tabular-nums">{formatInr(reg.slabTaxBeforeRebate)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Section 87A Rebate / Marginal Relief</span>
                    <span className="font-mono text-emerald-700 tabular-nums">
                      -{formatInr(reg.rebate87A + reg.marginalRelief87A)}
                    </span>
                  </div>
                  {reg.specialRateCapGainsTax > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-600">Special-Rate Capital Gains Tax</span>
                      <span className="font-mono tabular-nums">{formatInr(reg.specialRateCapGainsTax)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-600">Surcharge (after Marginal Relief)</span>
                    <span className="font-mono tabular-nums">{formatInr(reg.surcharge)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Health &amp; Education Cess (4%)</span>
                    <span className="font-mono tabular-nums">{formatInr(reg.cess)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-950 text-sm pt-2 border-t border-slate-200">
                    <span>Final Tax Liability</span>
                    <span className="font-mono tabular-nums">{formatInr(reg.finalTaxLiability)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Transparency: Supported, Simplified, Unsupported, Assumptions */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 mb-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                Supported Deterministic Provisions
              </h3>
              <ul className="space-y-1.5 text-slate-600 list-disc pl-4">
                {result.supportedItems.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 mb-2 flex items-center gap-1.5">
                <Info className="w-4 h-4 text-indigo-800" />
                Simplified Estimates &amp; Assumptions
              </h3>
              <ul className="space-y-1.5 text-slate-600 list-disc pl-4">
                {[...result.simplifiedEstimates, ...result.assumptions].map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>

            {result.unsupportedCategories.length > 0 && (
              <div className="md:col-span-2 p-4 rounded-lg bg-amber-50 border border-amber-200">
                <h3 className="font-display text-sm font-semibold text-amber-950 mb-1 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700" />
                  Unsupported Categories Excluded from Automated Slabs
                </h3>
                {result.unsupportedCategories.map((u, idx) => (
                  <p key={idx} className="text-amber-900">
                    <strong>{u.category}</strong> ({formatInr(u.amount)}): {u.guidance}
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
