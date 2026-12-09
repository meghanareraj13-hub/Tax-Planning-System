import { TAX_RULES_BY_FY, TaxSlab } from './rules.ts';
import {
  DeductionItem,
  OptimisationOpportunity,
  RegimeResult,
  SlabBreakdownRow,
  TaxCalculationOutput,
  TaxInput,
} from './types.ts';

function sanitizeNonNegative(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0;
  return Math.round(value);
}

export function normalizeTaxInput(raw: Partial<TaxInput>): TaxInput {
  return {
    financialYear: raw.financialYear === 'FY 2024-25' ? 'FY 2024-25' : 'FY 2025-26',
    ageGroup:
      raw.ageGroup === 'senior' || raw.ageGroup === 'super_senior' ? raw.ageGroup : 'below60',
    employmentType:
      raw.employmentType === 'self_employed' ||
      raw.employmentType === 'business' ||
      raw.employmentType === 'pensioner'
        ? raw.employmentType
        : 'salaried',
    isMetro: Boolean(raw.isMetro),
    isGovtEmployee: Boolean(raw.isGovtEmployee),
    grossSalary: sanitizeNonNegative(raw.grossSalary),
    basicPlusDa: sanitizeNonNegative(raw.basicPlusDa),
    hraReceived: sanitizeNonNegative(raw.hraReceived),
    rentPaid: sanitizeNonNegative(raw.rentPaid),
    ltaClaimed: sanitizeNonNegative(raw.ltaClaimed),
    professionalTax: sanitizeNonNegative(raw.professionalTax),
    selfOccupiedLoanInterest: sanitizeNonNegative(raw.selfOccupiedLoanInterest),
    rentalIncome: sanitizeNonNegative(raw.rentalIncome),
    municipalTaxesPaid: sanitizeNonNegative(raw.municipalTaxesPaid),
    letOutLoanInterest: sanitizeNonNegative(raw.letOutLoanInterest),
    businessNetProfit: sanitizeNonNegative(raw.businessNetProfit),
    stcg111A: sanitizeNonNegative(raw.stcg111A),
    ltcg112A: sanitizeNonNegative(raw.ltcg112A),
    otherStcg: sanitizeNonNegative(raw.otherStcg),
    savingsInterest: sanitizeNonNegative(raw.savingsInterest),
    fdOtherInterest: sanitizeNonNegative(raw.fdOtherInterest),
    dividendIncome: sanitizeNonNegative(raw.dividendIncome),
    unsupportedIncomeAmount: sanitizeNonNegative(raw.unsupportedIncomeAmount),
    unsupportedIncomeCategory: (raw.unsupportedIncomeCategory || '').trim(),
    sec80C: sanitizeNonNegative(raw.sec80C),
    sec80CCD1B: sanitizeNonNegative(raw.sec80CCD1B),
    sec80CCD2: sanitizeNonNegative(raw.sec80CCD2),
    sec80DSelf: sanitizeNonNegative(raw.sec80DSelf),
    sec80DParents: sanitizeNonNegative(raw.sec80DParents),
    parentsSenior: Boolean(raw.parentsSenior),
    sec80E: sanitizeNonNegative(raw.sec80E),
    sec80G: sanitizeNonNegative(raw.sec80G),
    sec80TT: sanitizeNonNegative(raw.sec80TT),
  };
}

export function computeHraExemption(input: TaxInput): number {
  if (input.grossSalary <= 0 || input.hraReceived <= 0 || input.rentPaid <= 0) {
    return 0;
  }
  const effectiveBasic = input.basicPlusDa > 0 ? input.basicPlusDa : input.grossSalary * 0.5;
  const metroFactor = input.isMetro ? 0.5 : 0.4;
  const rentExcess = Math.max(0, input.rentPaid - 0.1 * effectiveBasic);
  const salaryCap = metroFactor * effectiveBasic;
  return Math.round(Math.max(0, Math.min(input.hraReceived, rentExcess, salaryCap)));
}

function computeSlabs(taxableIncome: number, slabs: TaxSlab[]): { rows: SlabBreakdownRow[]; total: number } {
  const rows: SlabBreakdownRow[] = [];
  let total = 0;

  for (const slab of slabs) {
    const upper = slab.max ?? Infinity;
    const taxableInSlab = Math.max(0, Math.min(taxableIncome, upper) - slab.min);
    const taxAmount = Math.round(taxableInSlab * slab.rate);
    rows.push({
      rangeLabel: slab.label,
      ratePercent: Math.round(slab.rate * 100),
      taxableInSlab,
      taxAmount,
    });
    total += taxAmount;
  }

  return { rows, total };
}

function computeSurchargeWithMarginalRelief(
  totalTaxableIncome: number,
  normalTaxAfterRebate: number,
  specialRateCapGainsTax: number,
  surchargeSlabs: Array<{ min: number; max: number | null; rate: number }>,
  computeBaseTaxAtIncome: (income: number) => number
): { surcharge: number; marginalRelief: number } {
  const totalBaseTax = normalTaxAfterRebate + specialRateCapGainsTax;
  if (totalBaseTax <= 0 || totalTaxableIncome <= 5000000) {
    return { surcharge: 0, marginalRelief: 0 };
  }

  let applicableRate = 0;
  let activeThreshold = 0;
  let prevRate = 0;

  for (let i = 0; i < surchargeSlabs.length; i++) {
    const slab = surchargeSlabs[i];
    const upper = slab.max ?? Infinity;
    if (totalTaxableIncome > slab.min && totalTaxableIncome <= upper) {
      applicableRate = slab.rate;
      activeThreshold = slab.min;
      prevRate = i > 0 ? surchargeSlabs[i - 1].rate : 0;
      break;
    }
  }

  // Surcharge on 111A & 112A is capped at 15% under Indian Income Tax Act
  const normalSurcharge = normalTaxAfterRebate * applicableRate;
  const capGainsSurcharge = specialRateCapGainsTax * Math.min(applicableRate, 0.15);
  const rawSurcharge = Math.round(normalSurcharge + capGainsSurcharge);

  if (activeThreshold > 0) {
    const taxAtThreshold = computeBaseTaxAtIncome(activeThreshold);
    const surchargeAtThreshold = Math.round(taxAtThreshold * prevRate);
    const maxPayableWithRelief = taxAtThreshold + surchargeAtThreshold + (totalTaxableIncome - activeThreshold);
    const actualPayableBeforeRelief = totalBaseTax + rawSurcharge;
    if (actualPayableBeforeRelief > maxPayableWithRelief) {
      const marginalRelief = actualPayableBeforeRelief - maxPayableWithRelief;
      return {
        surcharge: Math.max(0, rawSurcharge - marginalRelief),
        marginalRelief,
      };
    }
  }

  return { surcharge: rawSurcharge, marginalRelief: 0 };
}

function computeOldRegime(input: TaxInput): RegimeResult {
  const rules = TAX_RULES_BY_FY[input.financialYear];
  const oldRules = rules.oldRegime;

  const isSalariedOrPensioner =
    input.employmentType === 'salaried' || input.employmentType === 'pensioner';
  const hraExemption = isSalariedOrPensioner ? computeHraExemption(input) : 0;
  const ltaExemption = isSalariedOrPensioner
    ? Math.min(input.ltaClaimed, Math.max(0, input.grossSalary - hraExemption))
    : 0;
  const remainingSalaryAfterExemptions = Math.max(
    0,
    input.grossSalary - hraExemption - ltaExemption
  );
  const standardDeduction = isSalariedOrPensioner
    ? Math.min(remainingSalaryAfterExemptions, oldRules.standardDeduction)
    : 0;
  const professionalTaxDeduction = isSalariedOrPensioner
    ? Math.min(
        input.professionalTax,
        oldRules.professionalTaxCap,
        Math.max(0, remainingSalaryAfterExemptions - standardDeduction)
      )
    : 0;
  const netSalary = Math.max(
    0,
    remainingSalaryAfterExemptions - standardDeduction - professionalTaxDeduction
  );

  // House Property
  const selfOccupiedLoss = -Math.min(
    input.selfOccupiedLoanInterest,
    oldRules.selfOccupiedHpInterestCap
  );
  let letOutNet = 0;
  if (input.rentalIncome > 0 || input.letOutLoanInterest > 0) {
    const nav = Math.max(0, input.rentalIncome - input.municipalTaxesPaid);
    const std24a = Math.round(nav * 0.3);
    letOutNet = nav - std24a - input.letOutLoanInterest;
  }
  const combinedHp = letOutNet + selfOccupiedLoss;
  const housePropertyNet =
    combinedHp < 0 ? -Math.min(Math.abs(combinedHp), oldRules.hpLossSetOffCap) : combinedHp;

  const otherIncome = input.savingsInterest + input.fdOtherInterest + input.dividendIncome;
  const normalGrossTotalIncome = Math.max(
    0,
    netSalary + housePropertyNet + input.businessNetProfit + input.otherStcg + otherIncome
  );
  const specialRateCapitalGains = input.stcg111A + input.ltcg112A;
  const grossTotalIncome = normalGrossTotalIncome + specialRateCapitalGains;

  // Chapter VI-A Deductions
  const effectiveBasic = input.basicPlusDa > 0 ? input.basicPlusDa : input.grossSalary * 0.5;
  const npsEmployerCapPct = input.isGovtEmployee ? 0.14 : 0.1;
  const npsEmployerCap = Math.round(effectiveBasic * npsEmployerCapPct);

  const selfHealthCap =
    input.ageGroup === 'below60'
      ? oldRules.deductionCaps.sec80DSelfBelow60
      : oldRules.deductionCaps.sec80DSelfSenior;
  const parentsHealthCap = input.parentsSenior
    ? oldRules.deductionCaps.sec80DParentsSenior
    : oldRules.deductionCaps.sec80DParentsBelow60;

  const allowed80C = Math.min(input.sec80C, oldRules.deductionCaps.sec80C);
  const allowed80CCD1B = Math.min(input.sec80CCD1B, oldRules.deductionCaps.sec80CCD1B);
  const allowed80CCD2 = isSalariedOrPensioner ? Math.min(input.sec80CCD2, npsEmployerCap) : 0;
  const allowed80DSelf = Math.min(input.sec80DSelf, selfHealthCap);
  const allowed80DParents = Math.min(input.sec80DParents, parentsHealthCap);
  const allowed80E = input.sec80E;
  const allowed80G = Math.min(input.sec80G, Math.round(normalGrossTotalIncome * 0.1));
  const ttCap =
    input.ageGroup === 'below60'
      ? oldRules.deductionCaps.sec80TTA
      : oldRules.deductionCaps.sec80TTB;
  const ttEligibleBase =
    input.ageGroup === 'below60'
      ? input.savingsInterest
      : input.savingsInterest + input.fdOtherInterest;
  const allowed80TT = Math.min(input.sec80TT, ttCap, ttEligibleBase);

  const deductionBreakdown: DeductionItem[] = [
    {
      section: '80C',
      label: 'Section 80C (PPF, ELSS, EPF, LIC, Principal)',
      claimed: input.sec80C,
      allowed: allowed80C,
      limit: oldRules.deductionCaps.sec80C,
      eligible: true,
      note: 'Combined limit ₹1,50,000 u/s 80CCE.',
    },
    {
      section: '80CCD(1B)',
      label: 'Section 80CCD(1B) (NPS Tier-I Self)',
      claimed: input.sec80CCD1B,
      allowed: allowed80CCD1B,
      limit: oldRules.deductionCaps.sec80CCD1B,
      eligible: true,
      note: 'Additional ₹50,000 deduction over 80C limit.',
    },
    {
      section: '80CCD(2)',
      label: 'Section 80CCD(2) (Employer NPS Contribution)',
      claimed: input.sec80CCD2,
      allowed: allowed80CCD2,
      limit: isSalariedOrPensioner ? npsEmployerCap : 0,
      eligible: isSalariedOrPensioner,
      note: isSalariedOrPensioner
        ? `Capped at ${Math.round(npsEmployerCapPct * 100)}% of Basic + DA.`
        : 'Available only to salaried employees.',
    },
    {
      section: '80D',
      label: 'Section 80D (Health Insurance — Self & Parents)',
      claimed: input.sec80DSelf + input.sec80DParents,
      allowed: allowed80DSelf + allowed80DParents,
      limit: selfHealthCap + parentsHealthCap,
      eligible: true,
      note: `Self cap ₹${selfHealthCap.toLocaleString('en-IN')}, Parents cap ₹${parentsHealthCap.toLocaleString('en-IN')}.`,
    },
    {
      section: '80E',
      label: 'Section 80E (Education Loan Interest)',
      claimed: input.sec80E,
      allowed: allowed80E,
      limit: null,
      eligible: true,
      note: 'Full interest deductible for up to 8 assessment years.',
    },
    {
      section: '80G',
      label: 'Section 80G (Eligible Donations — Estimated Cap)',
      claimed: input.sec80G,
      allowed: allowed80G,
      limit: Math.round(normalGrossTotalIncome * 0.1),
      eligible: true,
      note: 'Estimated with 10% AGTI cap; actual 50%/100% rate depends on donee trust.',
    },
    {
      section: input.ageGroup === 'below60' ? '80TTA' : '80TTB',
      label:
        input.ageGroup === 'below60'
          ? 'Section 80TTA (Savings Bank Interest)'
          : 'Section 80TTB (Senior Citizen Deposit Interest)',
      claimed: input.sec80TT,
      allowed: allowed80TT,
      limit: ttCap,
      eligible: true,
      note:
        input.ageGroup === 'below60'
          ? 'Up to ₹10,000 on savings account interest.'
          : 'Up to ₹50,000 on bank/post office deposits for senior citizens.',
    },
  ];

  const rawDeductionsTotal = deductionBreakdown.reduce((acc, d) => acc + d.allowed, 0);
  const deductionsTotal = Math.min(rawDeductionsTotal, normalGrossTotalIncome);
  const normalTaxableIncome = Math.max(0, normalGrossTotalIncome - deductionsTotal);
  const totalTaxableIncome = normalTaxableIncome + specialRateCapitalGains;

  const slabs = oldRules.slabsByAge[input.ageGroup];
  const { rows: slabBreakdown, total: slabTaxBeforeRebate } = computeSlabs(normalTaxableIncome, slabs);

  const rebate87A =
    normalTaxableIncome <= oldRules.rebate87AThreshold
      ? Math.min(slabTaxBeforeRebate, oldRules.rebate87AMax)
      : 0;
  const normalTaxAfterRebate = Math.max(0, slabTaxBeforeRebate - rebate87A);

  const stcg111ATax = Math.round(input.stcg111A * rules.capitalGains.stcg111ARate);
  const ltcg112ATax = Math.round(
    Math.max(0, input.ltcg112A - rules.capitalGains.ltcg112AExemption) *
      rules.capitalGains.ltcg112ARate
  );
  const specialRateCapGainsTax = stcg111ATax + ltcg112ATax;

  const { surcharge, marginalRelief: surchargeMarginalRelief } = computeSurchargeWithMarginalRelief(
    totalTaxableIncome,
    normalTaxAfterRebate,
    specialRateCapGainsTax,
    oldRules.surchargeSlabs,
    (inc) => {
      const s = computeSlabs(Math.max(0, inc - specialRateCapitalGains), slabs).total;
      return s + specialRateCapGainsTax;
    }
  );

  const taxPlusSurcharge = normalTaxAfterRebate + specialRateCapGainsTax + surcharge;
  const cess = Math.round(taxPlusSurcharge * rules.cessRate);
  const finalTaxLiability = taxPlusSurcharge + cess;

  const grossIncome =
    input.grossSalary +
    Math.max(0, letOutNet) +
    input.businessNetProfit +
    input.otherStcg +
    specialRateCapitalGains +
    otherIncome;

  const effectiveTaxRate =
    grossIncome > 0 ? Number(((finalTaxLiability / grossIncome) * 100).toFixed(2)) : 0;

  return {
    regime: 'old',
    regimeLabel: 'Old Tax Regime',
    grossIncome,
    exemptionsTotal: hraExemption + ltaExemption,
    standardDeduction,
    hraExemption,
    ltaExemption,
    professionalTaxDeduction,
    housePropertyNet,
    grossTotalIncome,
    normalGrossTotalIncome,
    deductionsTotal,
    deductionBreakdown,
    normalTaxableIncome,
    specialRateCapitalGains,
    totalTaxableIncome,
    slabBreakdown,
    slabTaxBeforeRebate,
    rebate87A,
    marginalRelief87A: 0,
    normalTaxAfterRebate,
    specialRateCapGainsTax,
    surcharge,
    surchargeMarginalRelief,
    cess,
    finalTaxLiability,
    effectiveTaxRate,
  };
}

function computeNewRegime(input: TaxInput): RegimeResult {
  const rules = TAX_RULES_BY_FY[input.financialYear];
  const newRules = rules.newRegime;

  const isSalariedOrPensioner =
    input.employmentType === 'salaried' || input.employmentType === 'pensioner';
  const standardDeduction = isSalariedOrPensioner
    ? Math.min(input.grossSalary, newRules.standardDeduction)
    : 0;
  const netSalary = Math.max(0, input.grossSalary - standardDeduction);

  // House property: self-occupied interest NOT allowed; let-out loss cannot be set off against other heads
  let letOutNet = 0;
  if (input.rentalIncome > 0 || input.letOutLoanInterest > 0) {
    const nav = Math.max(0, input.rentalIncome - input.municipalTaxesPaid);
    const std24a = Math.round(nav * 0.3);
    letOutNet = Math.max(0, nav - std24a - input.letOutLoanInterest);
  }
  const housePropertyNet = letOutNet;

  const otherIncome = input.savingsInterest + input.fdOtherInterest + input.dividendIncome;
  const normalGrossTotalIncome = Math.max(
    0,
    netSalary + housePropertyNet + input.businessNetProfit + input.otherStcg + otherIncome
  );
  const specialRateCapitalGains = input.stcg111A + input.ltcg112A;
  const grossTotalIncome = normalGrossTotalIncome + specialRateCapitalGains;

  // Under Section 115BAC, only Employer NPS u/s 80CCD(2) is allowed among these Chapter VI-A items
  const effectiveBasic = input.basicPlusDa > 0 ? input.basicPlusDa : input.grossSalary * 0.5;
  const npsEmployerCap = Math.round(effectiveBasic * newRules.employerNpsCapPercent);
  const allowed80CCD2 = isSalariedOrPensioner ? Math.min(input.sec80CCD2, npsEmployerCap) : 0;

  const deductionBreakdown: DeductionItem[] = [
    {
      section: '80C',
      label: 'Section 80C',
      claimed: input.sec80C,
      allowed: 0,
      limit: 0,
      eligible: false,
      note: 'Not deductible under New Tax Regime (u/s 115BAC).',
    },
    {
      section: '80CCD(1B)',
      label: 'Section 80CCD(1B) (Self NPS)',
      claimed: input.sec80CCD1B,
      allowed: 0,
      limit: 0,
      eligible: false,
      note: 'Not deductible under New Tax Regime.',
    },
    {
      section: '80CCD(2)',
      label: 'Section 80CCD(2) (Employer NPS Contribution)',
      claimed: input.sec80CCD2,
      allowed: allowed80CCD2,
      limit: isSalariedOrPensioner ? npsEmployerCap : 0,
      eligible: isSalariedOrPensioner,
      note: isSalariedOrPensioner
        ? 'Allowed up to 14% of Basic + DA under New Regime.'
        : 'Available only to salaried employees.',
    },
    {
      section: '80D',
      label: 'Section 80D (Health Insurance)',
      claimed: input.sec80DSelf + input.sec80DParents,
      allowed: 0,
      limit: 0,
      eligible: false,
      note: 'Not deductible under New Tax Regime.',
    },
    {
      section: '80E',
      label: 'Section 80E (Education Loan Interest)',
      claimed: input.sec80E,
      allowed: 0,
      limit: 0,
      eligible: false,
      note: 'Not deductible under New Tax Regime.',
    },
    {
      section: '80G',
      label: 'Section 80G (Donations)',
      claimed: input.sec80G,
      allowed: 0,
      limit: 0,
      eligible: false,
      note: 'Not deductible under New Tax Regime.',
    },
    {
      section: input.ageGroup === 'below60' ? '80TTA' : '80TTB',
      label: 'Section 80TTA / 80TTB',
      claimed: input.sec80TT,
      allowed: 0,
      limit: 0,
      eligible: false,
      note: 'Not deductible under New Tax Regime.',
    },
  ];

  const deductionsTotal = Math.min(allowed80CCD2, normalGrossTotalIncome);
  const normalTaxableIncome = Math.max(0, normalGrossTotalIncome - deductionsTotal);
  const totalTaxableIncome = normalTaxableIncome + specialRateCapitalGains;

  const { rows: slabBreakdown, total: slabTaxBeforeRebate } = computeSlabs(
    normalTaxableIncome,
    newRules.slabs
  );

  let rebate87A = 0;
  let marginalRelief87A = 0;
  let normalTaxAfterRebate = slabTaxBeforeRebate;

  if (normalTaxableIncome <= newRules.rebate87AThreshold) {
    rebate87A = Math.min(slabTaxBeforeRebate, newRules.rebate87AMax);
    normalTaxAfterRebate = Math.max(0, slabTaxBeforeRebate - rebate87A);
  } else {
    // Section 87A marginal relief: tax on normal income cannot exceed income above rebate threshold
    const excessIncome = normalTaxableIncome - newRules.rebate87AThreshold;
    if (slabTaxBeforeRebate > excessIncome) {
      marginalRelief87A = slabTaxBeforeRebate - excessIncome;
      normalTaxAfterRebate = excessIncome;
    }
  }

  const stcg111ATax = Math.round(input.stcg111A * rules.capitalGains.stcg111ARate);
  const ltcg112ATax = Math.round(
    Math.max(0, input.ltcg112A - rules.capitalGains.ltcg112AExemption) *
      rules.capitalGains.ltcg112ARate
  );
  const specialRateCapGainsTax = stcg111ATax + ltcg112ATax;

  const { surcharge, marginalRelief: surchargeMarginalRelief } = computeSurchargeWithMarginalRelief(
    totalTaxableIncome,
    normalTaxAfterRebate,
    specialRateCapGainsTax,
    newRules.surchargeSlabs,
    (inc) => {
      const s = computeSlabs(Math.max(0, inc - specialRateCapitalGains), newRules.slabs).total;
      return s + specialRateCapGainsTax;
    }
  );

  const taxPlusSurcharge = normalTaxAfterRebate + specialRateCapGainsTax + surcharge;
  const cess = Math.round(taxPlusSurcharge * rules.cessRate);
  const finalTaxLiability = taxPlusSurcharge + cess;

  const grossIncome =
    input.grossSalary +
    letOutNet +
    input.businessNetProfit +
    input.otherStcg +
    specialRateCapitalGains +
    otherIncome;

  const effectiveTaxRate =
    grossIncome > 0 ? Number(((finalTaxLiability / grossIncome) * 100).toFixed(2)) : 0;

  return {
    regime: 'new',
    regimeLabel: 'New Tax Regime (u/s 115BAC)',
    grossIncome,
    exemptionsTotal: 0,
    standardDeduction,
    hraExemption: 0,
    ltaExemption: 0,
    professionalTaxDeduction: 0,
    housePropertyNet,
    grossTotalIncome,
    normalGrossTotalIncome,
    deductionsTotal,
    deductionBreakdown,
    normalTaxableIncome,
    specialRateCapitalGains,
    totalTaxableIncome,
    slabBreakdown,
    slabTaxBeforeRebate,
    rebate87A,
    marginalRelief87A,
    normalTaxAfterRebate,
    specialRateCapGainsTax,
    surcharge,
    surchargeMarginalRelief,
    cess,
    finalTaxLiability,
    effectiveTaxRate,
  };
}

export function buildOptimisationOpportunities(
  input: TaxInput,
  oldRegime: RegimeResult,
  newRegime: RegimeResult
): OptimisationOpportunity[] {
  const rules = TAX_RULES_BY_FY[input.financialYear];
  const oldCaps = rules.oldRegime.deductionCaps;
  const opportunities: OptimisationOpportunity[] = [];

  const isSalariedOrPensioner =
    input.employmentType === 'salaried' || input.employmentType === 'pensioner';
  const effectiveBasic = input.basicPlusDa > 0 ? input.basicPlusDa : input.grossSalary * 0.5;

  const evalIncrementalImpact = (patch: Partial<TaxInput>) => {
    const updated = normalizeTaxInput({ ...input, ...patch });
    const nextOld = computeOldRegime(updated);
    const nextNew = computeNewRegime(updated);
    return {
      savedOld: Math.max(0, oldRegime.finalTaxLiability - nextOld.finalTaxLiability),
      savedNew: Math.max(0, newRegime.finalTaxLiability - nextNew.finalTaxLiability),
    };
  };

  // 1. Section 80C
  const rem80C = Math.max(0, oldCaps.sec80C - input.sec80C);
  if (rem80C > 0 || input.sec80C > 0) {
    const impact = rem80C > 0 ? evalIncrementalImpact({ sec80C: oldCaps.sec80C }) : { savedOld: 0, savedNew: 0 };
    opportunities.push({
      section: 'Section 80C',
      title: 'EPF / PPF / ELSS / Term Insurance',
      currentClaimed: Math.min(input.sec80C, oldCaps.sec80C),
      statutoryLimit: oldCaps.sec80C,
      remainingHeadroom: rem80C,
      estimatedTaxSavingsOld: impact.savedOld,
      estimatedTaxSavingsNew: 0,
      applicableRegimes: ['old'],
      recommendation:
        rem80C > 0
          ? `₹${rem80C.toLocaleString('en-IN')} remaining under the ₹1,50,000 Old Regime cap.`
          : 'Section 80C limit is fully utilised.',
      suitabilityNote:
        'Only allocate to ELSS, PPF, or EPF if it matches your liquidity horizon and emergency fund goals—never lock funds solely for tax savings.',
    });
  }

  // 2. Section 80CCD(1B)
  const rem80CCD1B = Math.max(0, oldCaps.sec80CCD1B - input.sec80CCD1B);
  const impact1B =
    rem80CCD1B > 0
      ? evalIncrementalImpact({ sec80CCD1B: oldCaps.sec80CCD1B })
      : { savedOld: 0, savedNew: 0 };
  opportunities.push({
    section: 'Section 80CCD(1B)',
    title: 'Additional NPS Tier-I Contribution',
    currentClaimed: Math.min(input.sec80CCD1B, oldCaps.sec80CCD1B),
    statutoryLimit: oldCaps.sec80CCD1B,
    remainingHeadroom: rem80CCD1B,
    estimatedTaxSavingsOld: impact1B.savedOld,
    estimatedTaxSavingsNew: 0,
    applicableRegimes: ['old'],
    recommendation:
      rem80CCD1B > 0
        ? `₹${rem80CCD1B.toLocaleString('en-IN')} additional NPS deduction available exclusively in Old Regime.`
        : 'Section 80CCD(1B) limit is fully utilised.',
    suitabilityNote:
      'NPS funds are locked until retirement (age 60) with partial annuity requirements at exit.',
  });

  // 3. Section 80CCD(2) (Employer NPS — valid in BOTH Old & New Regimes!)
  if (isSalariedOrPensioner && input.grossSalary > 0) {
    const newLimit = Math.round(effectiveBasic * rules.newRegime.employerNpsCapPercent);
    const rem80CCD2 = Math.max(0, newLimit - input.sec80CCD2);
    const impact2 =
      rem80CCD2 > 0
        ? evalIncrementalImpact({ sec80CCD2: newLimit })
        : { savedOld: 0, savedNew: 0 };
    opportunities.push({
      section: 'Section 80CCD(2)',
      title: 'Employer NPS Contribution (Both Regimes)',
      currentClaimed: Math.min(input.sec80CCD2, newLimit),
      statutoryLimit: newLimit,
      remainingHeadroom: rem80CCD2,
      estimatedTaxSavingsOld: impact2.savedOld,
      estimatedTaxSavingsNew: impact2.savedNew,
      applicableRegimes: ['old', 'new'],
      recommendation:
        rem80CCD2 > 0
          ? `Up to ₹${rem80CCD2.toLocaleString('en-IN')} headroom (14% of Basic+DA in New Regime, 10% for private-sector Old Regime) via employer payroll restructuring.`
          : 'Employer NPS cap is fully utilised.',
      suitabilityNote:
        'Requires employer participation in Corporate NPS; reduces take-home cash flow in exchange for retirement corpus.',
    });
  }

  // 4. Section 80D
  const selfCap =
    input.ageGroup === 'below60' ? oldCaps.sec80DSelfBelow60 : oldCaps.sec80DSelfSenior;
  const parentsCap = input.parentsSenior
    ? oldCaps.sec80DParentsSenior
    : oldCaps.sec80DParentsBelow60;
  const total80DCap = selfCap + parentsCap;
  const current80D = Math.min(input.sec80DSelf, selfCap) + Math.min(input.sec80DParents, parentsCap);
  const rem80D = Math.max(0, total80DCap - current80D);
  const impact80D =
    rem80D > 0
      ? evalIncrementalImpact({ sec80DSelf: selfCap, sec80DParents: parentsCap })
      : { savedOld: 0, savedNew: 0 };
  opportunities.push({
    section: 'Section 80D',
    title: 'Health Insurance Premiums (Self & Parents)',
    currentClaimed: current80D,
    statutoryLimit: total80DCap,
    remainingHeadroom: rem80D,
    estimatedTaxSavingsOld: impact80D.savedOld,
    estimatedTaxSavingsNew: 0,
    applicableRegimes: ['old'],
    recommendation:
      rem80D > 0
        ? `₹${rem80D.toLocaleString('en-IN')} eligible headroom across self/family (₹${selfCap.toLocaleString('en-IN')}) and parents (₹${parentsCap.toLocaleString('en-IN')}).`
        : 'Section 80D health insurance limit is fully utilised.',
    suitabilityNote:
      'Prioritise comprehensive medical cover for family risk protection rather than buying policies merely for tax deduction.',
  });

  // 5. Section 24(b) Housing Loan Interest
  const rem24b = Math.max(0, rules.oldRegime.selfOccupiedHpInterestCap - input.selfOccupiedLoanInterest);
  if (input.selfOccupiedLoanInterest > 0) {
    const impact24b =
      rem24b > 0
        ? evalIncrementalImpact({
            selfOccupiedLoanInterest: rules.oldRegime.selfOccupiedHpInterestCap,
          })
        : { savedOld: 0, savedNew: 0 };
    opportunities.push({
      section: 'Section 24(b)',
      title: 'Self-Occupied Home Loan Interest',
      currentClaimed: Math.min(
        input.selfOccupiedLoanInterest,
        rules.oldRegime.selfOccupiedHpInterestCap
      ),
      statutoryLimit: rules.oldRegime.selfOccupiedHpInterestCap,
      remainingHeadroom: rem24b,
      estimatedTaxSavingsOld: impact24b.savedOld,
      estimatedTaxSavingsNew: 0,
      applicableRegimes: ['old'],
      recommendation:
        rem24b > 0
          ? `₹${rem24b.toLocaleString('en-IN')} unused cap within ₹2,00,000 limit (claim only actual accrued interest).`
          : 'Full ₹2,00,000 Section 24(b) interest benefit is claimed under Old Regime.',
      suitabilityNote:
        'Never borrow or delay loan prepayment solely to preserve interest deductions when loan interest exceeds post-tax investment returns.',
    });
  }

  // 6. HRA Exemption
  if (isSalariedOrPensioner && input.hraReceived > 0) {
    const currentHra = computeHraExemption(input);
    const maxPossibleHra = Math.min(
      input.hraReceived,
      Math.round((input.isMetro ? 0.5 : 0.4) * effectiveBasic)
    );
    const hraGap = Math.max(0, maxPossibleHra - currentHra);
    opportunities.push({
      section: 'Section 10(13A)',
      title: 'House Rent Allowance (HRA) Exemption',
      currentClaimed: currentHra,
      statutoryLimit: maxPossibleHra,
      remainingHeadroom: hraGap,
      estimatedTaxSavingsOld: 0,
      estimatedTaxSavingsNew: 0,
      applicableRegimes: ['old'],
      recommendation:
        currentHra > 0
          ? `Exempting ₹${currentHra.toLocaleString('en-IN')} of HRA under Old Regime based on actual rent paid.`
          : 'HRA exemption is ₹0 because rent paid does not exceed 10% of Basic + DA.',
      suitabilityNote:
        'Requires genuine rent receipts and landlord PAN if annual rent exceeds ₹1,00,000.',
    });
  }

  // 7. Section 80TTA / 80TTB
  if (input.savingsInterest > 0 || (input.ageGroup !== 'below60' && input.fdOtherInterest > 0)) {
    const ttLimit = input.ageGroup === 'below60' ? oldCaps.sec80TTA : oldCaps.sec80TTB;
    const ttBase =
      input.ageGroup === 'below60'
        ? input.savingsInterest
        : input.savingsInterest + input.fdOtherInterest;
    const eligibleCap = Math.min(ttLimit, ttBase);
    const currentClaimed = Math.min(input.sec80TT, eligibleCap);
    const remTT = Math.max(0, eligibleCap - currentClaimed);
    const impactTT =
      remTT > 0 ? evalIncrementalImpact({ sec80TT: eligibleCap }) : { savedOld: 0, savedNew: 0 };
    opportunities.push({
      section: input.ageGroup === 'below60' ? 'Section 80TTA' : 'Section 80TTB',
      title:
        input.ageGroup === 'below60'
          ? 'Savings Account Interest Deduction'
          : 'Senior Citizen Deposit Interest Deduction',
      currentClaimed,
      statutoryLimit: eligibleCap,
      remainingHeadroom: remTT,
      estimatedTaxSavingsOld: impactTT.savedOld,
      estimatedTaxSavingsNew: 0,
      applicableRegimes: ['old'],
      recommendation:
        remTT > 0
          ? `You have ₹${remTT.toLocaleString('en-IN')} unclaimed interest deduction already eligible from your declared interest income.`
          : 'Eligible savings/deposit interest deduction is fully claimed.',
      suitabilityNote: 'Claimable directly on eligible interest earned without additional outlay.',
    });
  }

  return opportunities;
}

export function calculateTaxes(rawInput: Partial<TaxInput>): TaxCalculationOutput {
  const input = normalizeTaxInput(rawInput);
  const rules = TAX_RULES_BY_FY[input.financialYear];

  const oldRegime = computeOldRegime(input);
  const newRegime = computeNewRegime(input);

  const diff = oldRegime.finalTaxLiability - newRegime.finalTaxLiability;
  const recommendedRegime: 'old' | 'new' | 'tie' =
    diff > 0 ? 'new' : diff < 0 ? 'old' : 'tie';
  const taxSavings = Math.abs(diff);

  // Estimate breakeven deductions needed in Old Regime if New Regime currently wins
  let breakevenDeductionsForOld: number | null = null;
  if (recommendedRegime === 'new' && oldRegime.normalTaxableIncome > 0) {
    // Search extra deduction needed to match New Regime liability
    let low = 0;
    let high = oldRegime.normalTaxableIncome;
    for (let i = 0; i < 24; i++) {
      const mid = Math.round((low + high) / 2);
      const testOld = computeOldRegime({ ...input, sec80E: input.sec80E + mid });
      if (testOld.finalTaxLiability <= newRegime.finalTaxLiability) {
        high = mid;
      } else {
        low = mid + 1;
      }
    }
    const testAtHigh = computeOldRegime({ ...input, sec80E: input.sec80E + high });
    if (testAtHigh.finalTaxLiability <= newRegime.finalTaxLiability) {
      breakevenDeductionsForOld = oldRegime.deductionsTotal + oldRegime.exemptionsTotal + high;
    }
  }

  const comparisonNarrative =
    recommendedRegime === 'new'
      ? `For ${input.financialYear}, the New Tax Regime saves ₹${taxSavings.toLocaleString('en-IN')} compared to the Old Regime because lower slab rates${
          input.financialYear === 'FY 2025-26' ? ' and the ₹12,00,000 Section 87A rebate threshold' : ' and the ₹7,00,000 Section 87A rebate threshold'
        } outweigh your current Old Regime exemptions and deductions (₹${(
          oldRegime.exemptionsTotal +
          oldRegime.deductionsTotal +
          Math.max(0, -oldRegime.housePropertyNet)
        ).toLocaleString('en-IN')}).`
      : recommendedRegime === 'old'
      ? `For ${input.financialYear}, the Old Tax Regime saves ₹${taxSavings.toLocaleString('en-IN')} because your eligible exemptions, house property loss set-off, and Chapter VI-A deductions (₹${(
          oldRegime.exemptionsTotal +
          oldRegime.deductionsTotal +
          Math.max(0, -oldRegime.housePropertyNet)
        ).toLocaleString('en-IN')}) reduce taxable income enough to beat New Regime slab rates.`
      : `Both regimes produce an identical estimated tax liability of ₹${oldRegime.finalTaxLiability.toLocaleString('en-IN')} for ${input.financialYear}.`;

  const supportedItems: string[] = [
    `Salary slabs, Standard Deduction (₹${rules.oldRegime.standardDeduction.toLocaleString('en-IN')} Old / ₹${rules.newRegime.standardDeduction.toLocaleString('en-IN')} New), HRA u/s 10(13A), LTA u/s 10(5), and Professional Tax`,
    'House Property income (Self-occupied interest u/s 24(b) & Let-out NAV less 30% u/s 24(a) with u/s 71(3A) cap)',
    'Chapter VI-A deductions (80C, 80CCD(1B), 80CCD(2), 80D, 80E, 80TTA/80TTB)',
    `Section 87A Rebate (including Marginal Relief in New Regime), Surcharge with Marginal Relief, and 4% Health & Education Cess`,
  ];

  const simplifiedEstimates: string[] = [];
  if (input.businessNetProfit > 0) {
    simplifiedEstimates.push(
      `Business/Professional Income (₹${input.businessNetProfit.toLocaleString('en-IN')}) is treated as net taxable profit directly; books of account, depreciation u/s 32, and presumptive u/s 44AD/44ADA eligibility thresholds must be verified separately.`
    );
  }
  if (input.stcg111A > 0 || input.ltcg112A > 0) {
    simplifiedEstimates.push(
      `Capital Gains (STCG u/s 111A at 20%, LTCG u/s 112A at 12.5% above ₹1,25,000 exemption) use post-July 2024 uniform rates as a simplified estimate without date-of-transfer split or grandfathering adjustments.`
    );
  }
  if (input.sec80G > 0) {
    simplifiedEstimates.push(
      `Section 80G donations (₹${input.sec80G.toLocaleString('en-IN')} claimed) are capped conservatively at 10% of normal Gross Total Income; exact 50% vs 100% deductibility depends on donee registration.`
    );
  }
  if (simplifiedEstimates.length === 0) {
    simplifiedEstimates.push(
      'No special simplified-estimate categories (Capital Gains, Business P&L, or 80G) are active in this calculation.'
    );
  }

  const unsupportedCategories: Array<{ category: string; amount: number; guidance: string }> = [];
  if (input.unsupportedIncomeAmount > 0) {
    unsupportedCategories.push({
      category: input.unsupportedIncomeCategory || 'Special / Unsupported Income Category',
      amount: input.unsupportedIncomeAmount,
      guidance:
        'Excluded from automated slab calculation. Virtual Digital Assets (u/s 115BBH at 30%), Lottery/Online Gaming (u/s 115BBJ at 30%), Foreign Income/DTAA credits, or Agricultural Income integration require manual ITR schedule computation with a Chartered Accountant.',
    });
  }

  const assumptions: string[] = [
    `Taxpayer residential status assumed to be Resident Individual for ${input.financialYear} (${rules.assessmentYear}).`,
    input.basicPlusDa === 0 && input.grossSalary > 0
      ? 'Basic + DA was not explicitly entered; assumed at 50% of Gross Salary for HRA and 80CCD(2) cap calculations.'
      : 'HRA and Employer NPS caps computed using user-provided Basic + DA figure.',
    'Section 87A rebate is excluded from special-rate Capital Gains (u/s 111A / 112A).',
  ];

  const optimisationOpportunities = buildOptimisationOpportunities(input, oldRegime, newRegime);

  return {
    financialYear: input.financialYear,
    assessmentYear: rules.assessmentYear,
    ruleVersion: rules.ruleVersion,
    sourceReferences: rules.sourceReferences,
    incomeSummary: {
      salaryGross: input.grossSalary,
      housePropertyOld: oldRegime.housePropertyNet,
      housePropertyNew: newRegime.housePropertyNet,
      businessNetProfit: input.businessNetProfit,
      capitalGainsTotal: input.stcg111A + input.ltcg112A + input.otherStcg,
      otherIncomeTotal: input.savingsInterest + input.fdOtherInterest + input.dividendIncome,
      totalGrossIncome: oldRegime.grossIncome,
    },
    oldRegime,
    newRegime,
    recommendedRegime,
    taxSavings,
    breakevenDeductionsForOld,
    comparisonNarrative,
    optimisationOpportunities,
    supportedItems,
    simplifiedEstimates,
    unsupportedCategories,
    assumptions,
    disclaimer:
      'Estimates are based on deterministic Indian Income Tax provisions for educational and planning purposes. Verify final ITR filing liabilities with official Income Tax Department utilities or a qualified Chartered Accountant.',
  };
}
