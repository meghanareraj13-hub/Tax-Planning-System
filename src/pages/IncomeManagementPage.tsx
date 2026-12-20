import React, { useState } from 'react';
import { AlertCircle, Calculator, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { WorkspaceTab } from '../layouts/DashboardLayout.tsx';
import { api, getErrorMessage, SavedIncomeRecord } from '../services/api.ts';
import { FinancialYear } from '../tax_engine/types.ts';
import { formatDateShort, formatInr } from '../utils/format.ts';

interface IncomeManagementPageProps {
  onNavigate: (tab: WorkspaceTab) => void;
}

export default function IncomeManagementPage({ onNavigate }: IncomeManagementPageProps) {
  const { incomeRecords, profile, refreshWorkspace, setActiveDraft } = useApp();

  const [label, setLabel] = useState(`${profile?.defaultFy || 'FY 2025-26'} Primary Income`);
  const [financialYear, setFinancialYear] = useState<FinancialYear>(
    profile?.defaultFy || 'FY 2025-26'
  );
  const [grossSalary, setGrossSalary] = useState('1400000');
  const [basicPlusDa, setBasicPlusDa] = useState('700000');
  const [hraReceived, setHraReceived] = useState('280000');
  const [rentPaid, setRentPaid] = useState('300000');
  const [ltaClaimed, setLtaClaimed] = useState('0');
  const [professionalTax, setProfessionalTax] = useState('2400');

  const [selfOccupiedLoanInterest, setSelfOccupiedLoanInterest] = useState('0');
  const [rentalIncome, setRentalIncome] = useState('0');
  const [municipalTaxesPaid, setMunicipalTaxesPaid] = useState('0');
  const [letOutLoanInterest, setLetOutLoanInterest] = useState('0');

  const [businessNetProfit, setBusinessNetProfit] = useState('0');
  const [stcg111A, setStcg111A] = useState('0');
  const [ltcg112A, setLtcg112A] = useState('0');
  const [otherStcg, setOtherStcg] = useState('0');

  const [savingsInterest, setSavingsInterest] = useState('12000');
  const [fdOtherInterest, setFdOtherInterest] = useState('0');
  const [dividendIncome, setDividendIncome] = useState('0');

  const [unsupportedIncomeCategory, setUnsupportedIncomeCategory] = useState('');
  const [unsupportedIncomeAmount, setUnsupportedIncomeAmount] = useState('0');

  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [tableError, setTableError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  function startEdit(rec: SavedIncomeRecord) {
    setEditingId(rec.id);
    setLabel(rec.label);
    setFinancialYear(rec.financial_year);
    setGrossSalary(String(rec.gross_salary));
    setBasicPlusDa(String(rec.basic_plus_da));
    setHraReceived(String(rec.hra_received));
    setRentPaid(String(rec.rent_paid));
    setLtaClaimed(String(rec.lta_claimed));
    setProfessionalTax(String(rec.professional_tax));
    setSelfOccupiedLoanInterest(String(rec.self_occupied_loan_interest));
    setRentalIncome(String(rec.rental_income));
    setMunicipalTaxesPaid(String(rec.municipal_taxes_paid));
    setLetOutLoanInterest(String(rec.let_out_loan_interest));
    setBusinessNetProfit(String(rec.business_net_profit));
    setStcg111A(String(rec.stcg_111a));
    setLtcg112A(String(rec.ltcg_112a));
    setOtherStcg(String(rec.other_stcg));
    setSavingsInterest(String(rec.savings_interest));
    setFdOtherInterest(String(rec.fd_other_interest));
    setDividendIncome(String(rec.dividend_income));
    setUnsupportedIncomeAmount(String(rec.unsupported_income_amount));
    setUnsupportedIncomeCategory(rec.unsupported_income_category);
    setSuccessMsg('');
    setError('');
  }

  async function handleSaveIncome(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const numericFields = [
      grossSalary,
      basicPlusDa,
      hraReceived,
      rentPaid,
      ltaClaimed,
      professionalTax,
      selfOccupiedLoanInterest,
      rentalIncome,
      municipalTaxesPaid,
      letOutLoanInterest,
      businessNetProfit,
      stcg111A,
      ltcg112A,
      otherStcg,
      savingsInterest,
      fdOtherInterest,
      dividendIncome,
      unsupportedIncomeAmount,
    ];
    if (numericFields.some((v) => Number(v) < 0 || !Number.isFinite(Number(v)))) {
      setError('All financial amounts must be zero or positive numbers.');
      return;
    }

    const payload = {
      label: label.trim() || `${financialYear} Income`,
      financialYear,
      grossSalary: Number(grossSalary) || 0,
      basicPlusDa: Number(basicPlusDa) || 0,
      hraReceived: Number(hraReceived) || 0,
      rentPaid: Number(rentPaid) || 0,
      ltaClaimed: Number(ltaClaimed) || 0,
      professionalTax: Number(professionalTax) || 0,
      selfOccupiedLoanInterest: Number(selfOccupiedLoanInterest) || 0,
      rentalIncome: Number(rentalIncome) || 0,
      municipalTaxesPaid: Number(municipalTaxesPaid) || 0,
      letOutLoanInterest: Number(letOutLoanInterest) || 0,
      businessNetProfit: Number(businessNetProfit) || 0,
      stcg111A: Number(stcg111A) || 0,
      ltcg112A: Number(ltcg112A) || 0,
      otherStcg: Number(otherStcg) || 0,
      savingsInterest: Number(savingsInterest) || 0,
      fdOtherInterest: Number(fdOtherInterest) || 0,
      dividendIncome: Number(dividendIncome) || 0,
      unsupportedIncomeAmount: Number(unsupportedIncomeAmount) || 0,
      unsupportedIncomeCategory,
    };

    setSaving(true);
    try {
      let nextSuccessMsg: string;
      if (editingId !== null) {
        await api.updateIncome(editingId, payload);
        setEditingId(null);
        nextSuccessMsg = 'Income record updated in SQLite database.';
      } else {
        await api.createIncome(payload);
        nextSuccessMsg = 'Income record saved to SQLite database.';
      }
      await refreshWorkspace();
      setSuccessMsg(nextSuccessMsg);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to save income record.'));
    } finally {
      setSaving(false);
    }
  }

  function loadIntoCalculator(rec: SavedIncomeRecord) {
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
    onNavigate('calculator');
  }

  async function handleDelete(id: number) {
    if (deletingId !== null) return;
    setTableError('');
    setDeletingId(id);
    try {
      await api.deleteIncome(id);
      if (editingId === id) {
        setEditingId(null);
      }
      await refreshWorkspace();
    } catch (err) {
      setTableError(getErrorMessage(err, 'Failed to delete income record.'));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-950">Income Management</h1>
        <p className="text-sm text-slate-600 mt-1">
          Record income across Indian Income Tax heads and explicitly flag any special or unsupported categories.
        </p>
      </div>

      <form onSubmit={handleSaveIncome} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Record Label</label>
            <input
              type="text"
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Financial Year</label>
            <select
              value={financialYear}
              onChange={(e) => setFinancialYear(e.target.value as FinancialYear)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="FY 2025-26">FY 2025-26 (AY 2026-27)</option>
              <option value="FY 2024-25">FY 2024-25 (AY 2025-26)</option>
            </select>
          </div>
        </div>

        {/* Salary & Exemptions */}
        <div className="pt-4 border-t border-slate-200">
          <h2 className="font-display text-sm font-semibold text-slate-900 mb-3">
            01. Salary Income &amp; Exemptions
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              ['Gross Annual Salary (₹)', grossSalary, setGrossSalary],
              ['Basic + DA (for HRA & NPS caps)', basicPlusDa, setBasicPlusDa],
              ['HRA Received (₹)', hraReceived, setHraReceived],
              ['Annual Rent Paid (₹)', rentPaid, setRentPaid],
              ['LTA Claimed u/s 10(5) (₹)', ltaClaimed, setLtaClaimed],
              ['Professional Tax Paid (₹)', professionalTax, setProfessionalTax],
            ].map(([lbl, val, setter]) => (
              <div key={lbl as string}>
                <label className="block text-xs text-slate-600 mb-1">{lbl as string}</label>
                <input
                  type="number"
                  min={0}
                  value={val as string}
                  onChange={(e) => (setter as React.Dispatch<React.SetStateAction<string>>)(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
            ))}
          </div>
        </div>

        {/* House Property */}
        <div className="pt-4 border-t border-slate-200">
          <h2 className="font-display text-sm font-semibold text-slate-900 mb-3">
            02. House Property Income
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              ['Self-Occupied Loan Interest u/s 24(b)', selfOccupiedLoanInterest, setSelfOccupiedLoanInterest],
              ['Let-Out Gross Rental Income', rentalIncome, setRentalIncome],
              ['Municipal Taxes Paid', municipalTaxesPaid, setMunicipalTaxesPaid],
              ['Let-Out Loan Interest u/s 24(b)', letOutLoanInterest, setLetOutLoanInterest],
            ].map(([lbl, val, setter]) => (
              <div key={lbl as string}>
                <label className="block text-xs text-slate-600 mb-1">{lbl as string}</label>
                <input
                  type="number"
                  min={0}
                  value={val as string}
                  onChange={(e) => (setter as React.Dispatch<React.SetStateAction<string>>)(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Business, Capital Gains, Other Income */}
        <div className="pt-4 border-t border-slate-200">
          <h2 className="font-display text-sm font-semibold text-slate-900 mb-3">
            03. Business, Capital Gains &amp; Other Sources
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              ['Business / Profession Net Profit', businessNetProfit, setBusinessNetProfit],
              ['STCG u/s 111A (Equity @ 20%)', stcg111A, setStcg111A],
              ['LTCG u/s 112A (Equity @ 12.5% > ₹1.25L)', ltcg112A, setLtcg112A],
              ['Other STCG (Taxed at Slab)', otherStcg, setOtherStcg],
              ['Savings Bank Interest', savingsInterest, setSavingsInterest],
              ['FD / Other Interest', fdOtherInterest, setFdOtherInterest],
              ['Dividend Income', dividendIncome, setDividendIncome],
            ].map(([lbl, val, setter]) => (
              <div key={lbl as string}>
                <label className="block text-xs text-slate-600 mb-1">{lbl as string}</label>
                <input
                  type="number"
                  min={0}
                  value={val as string}
                  onChange={(e) => (setter as React.Dispatch<React.SetStateAction<string>>)(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Unsupported Categories Explicit Disclosure */}
        <div className="pt-4 border-t border-slate-200">
          <div className="flex items-start gap-2 mb-3">
            <AlertCircle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900">
                04. Unsupported / Special Tax Categories Disclosure
              </h2>
              <p className="text-xs text-slate-600">
                Items such as Virtual Digital Assets (Crypto u/s 115BBH at 30%), Foreign Income/DTAA, Online Gaming (115BBJ), or Agricultural Income are never silently zeroed—declare them here so calculations and reports flag them explicitly.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-600 mb-1">Category</label>
              <select
                value={unsupportedIncomeCategory}
                onChange={(e) => setUnsupportedIncomeCategory(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="">None</option>
                <option value="VDA / Crypto (u/s 115BBH)">VDA / Crypto (u/s 115BBH)</option>
                <option value="Lottery / Online Gaming (u/s 115BBJ)">Lottery / Online Gaming (u/s 115BBJ)</option>
                <option value="Foreign Income / DTAA">Foreign Income / DTAA</option>
                <option value="Agricultural Income">Agricultural Income</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Amount (₹)</label>
              <input
                type="number"
                min={0}
                value={unsupportedIncomeAmount}
                onChange={(e) => setUnsupportedIncomeAmount(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
              />
            </div>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
            {successMsg}
          </div>
        )}

        <div className="flex justify-end gap-3">
          {editingId !== null && (
            <button
              type="button"
              onClick={() => setEditingId(null)}
              className="px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel Edit
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-900 text-white text-sm font-semibold hover:bg-indigo-800 cursor-pointer disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            {saving
              ? 'Saving...'
              : editingId !== null
              ? 'Update Income Record'
              : 'Save Income Record'}
          </button>
        </div>
      </form>

      {/* Saved Income Records Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
          Saved Income Profiles
        </h2>
        {tableError && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {tableError}
          </div>
        )}
        {incomeRecords.length === 0 ? (
          <p className="text-xs text-slate-500">No income profiles saved yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Label</th>
                  <th className="py-2.5 px-4 font-medium">FY</th>
                  <th className="py-2.5 px-4 font-medium text-right">Salary</th>
                  <th className="py-2.5 px-4 font-medium text-right">Business / Cap Gains</th>
                  <th className="py-2.5 px-4 font-medium">Saved</th>
                  <th className="py-2.5 pl-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {incomeRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4 font-medium text-slate-900">{rec.label}</td>
                    <td className="py-3 px-4 font-mono text-slate-600">{rec.financial_year}</td>
                    <td className="py-3 px-4 font-mono text-right tabular-nums">
                      {formatInr(rec.gross_salary)}
                    </td>
                    <td className="py-3 px-4 font-mono text-right tabular-nums">
                      {formatInr(rec.business_net_profit + rec.stcg_111a + rec.ltcg_112a + rec.other_stcg)}
                    </td>
                    <td className="py-3 px-4 text-slate-500">{formatDateShort(rec.created_at)}</td>
                    <td className="py-3 pl-4 text-right">
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => startEdit(rec)}
                          className="text-slate-700 font-medium hover:text-indigo-900 hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => loadIntoCalculator(rec)}
                          className="inline-flex items-center gap-1 text-indigo-800 font-semibold hover:underline cursor-pointer"
                        >
                          <Calculator className="w-3.5 h-3.5" />
                          Calculate
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(rec.id)}
                          disabled={deletingId !== null}
                          aria-label="Delete income record"
                          className="text-slate-400 hover:text-red-700 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {deletingId === rec.id ? (
                            <span className="text-[11px] text-slate-500">Deleting...</span>
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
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
