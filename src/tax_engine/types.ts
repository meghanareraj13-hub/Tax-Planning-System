export type FinancialYear = 'FY 2024-25' | 'FY 2025-26';

export type AgeGroup = 'below60' | 'senior' | 'super_senior';

export type EmploymentType = 'salaried' | 'self_employed' | 'business' | 'pensioner';

export interface TaxInput {
  financialYear: FinancialYear;
  ageGroup: AgeGroup;
  employmentType: EmploymentType;
  isMetro: boolean;
  isGovtEmployee?: boolean;

  // Salary
  grossSalary: number;
  basicPlusDa: number;
  hraReceived: number;
  rentPaid: number;
  ltaClaimed: number;
  professionalTax: number;

  // House Property
  selfOccupiedLoanInterest: number; // u/s 24(b)
  rentalIncome: number;
  municipalTaxesPaid: number;
  letOutLoanInterest: number;

  // Business / Profession
  businessNetProfit: number;

  // Capital Gains (Simplified Special-Rate Disclosure)
  stcg111A: number; // Equity STCG u/s 111A (20%)
  ltcg112A: number; // Equity LTCG u/s 112A (12.5% above 1.25L)
  otherStcg: number; // Slab-rate STCG

  // Other Income
  savingsInterest: number;
  fdOtherInterest: number;
  dividendIncome: number;

  // Unsupported / Special Categories (never silently zeroed)
  unsupportedIncomeAmount: number;
  unsupportedIncomeCategory: string; // e.g., 'VDA / Crypto (115BBH)', 'Foreign Income', 'Lottery / Gaming', 'Agricultural Income'

  // Chapter VI-A Deductions
  sec80C: number;
  sec80CCD1B: number;
  sec80CCD2: number;
  sec80DSelf: number;
  sec80DParents: number;
  parentsSenior: boolean;
  sec80E: number;
  sec80G: number;
  sec80TT: number; // 80TTA (below 60) or 80TTB (senior)
}

export interface SlabBreakdownRow {
  rangeLabel: string;
  ratePercent: number;
  taxableInSlab: number;
  taxAmount: number;
}

export interface DeductionItem {
  section: string;
  label: string;
  claimed: number;
  allowed: number;
  limit: number | null;
  eligible: boolean;
  note: string;
}

export interface RegimeResult {
  regime: 'old' | 'new';
  regimeLabel: string;
  grossIncome: number;
  exemptionsTotal: number;
  standardDeduction: number;
  hraExemption: number;
  ltaExemption: number;
  professionalTaxDeduction: number;
  housePropertyNet: number;
  grossTotalIncome: number;
  normalGrossTotalIncome: number;
  deductionsTotal: number;
  deductionBreakdown: DeductionItem[];
  normalTaxableIncome: number;
  specialRateCapitalGains: number;
  totalTaxableIncome: number;
  slabBreakdown: SlabBreakdownRow[];
  slabTaxBeforeRebate: number;
  rebate87A: number;
  marginalRelief87A: number;
  normalTaxAfterRebate: number;
  specialRateCapGainsTax: number;
  surcharge: number;
  surchargeMarginalRelief: number;
  cess: number;
  finalTaxLiability: number;
  effectiveTaxRate: number;
}

export interface OptimisationOpportunity {
  section: string;
  title: string;
  currentClaimed: number;
  statutoryLimit: number;
  remainingHeadroom: number;
  estimatedTaxSavingsOld: number;
  estimatedTaxSavingsNew: number;
  applicableRegimes: Array<'old' | 'new'>;
  recommendation: string;
  suitabilityNote: string;
}

export interface TaxCalculationOutput {
  financialYear: FinancialYear;
  assessmentYear: string;
  ruleVersion?: string;
  sourceReferences?: string[];
  incomeSummary: {
    salaryGross: number;
    housePropertyOld: number;
    housePropertyNew: number;
    businessNetProfit: number;
    capitalGainsTotal: number;
    otherIncomeTotal: number;
    totalGrossIncome: number;
  };
  oldRegime: RegimeResult;
  newRegime: RegimeResult;
  recommendedRegime: 'old' | 'new' | 'tie';
  taxSavings: number;
  breakevenDeductionsForOld: number | null;
  comparisonNarrative: string;
  optimisationOpportunities: OptimisationOpportunity[];
  supportedItems: string[];
  simplifiedEstimates: string[];
  unsupportedCategories: Array<{ category: string; amount: number; guidance: string }>;
  assumptions: string[];
  disclaimer: string;
}
