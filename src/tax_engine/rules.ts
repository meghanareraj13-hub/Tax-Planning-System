import { AgeGroup, FinancialYear } from './types.ts';

export interface TaxSlab {
  min: number;
  max: number | null;
  rate: number;
  label: string;
}

export interface FinancialYearRules {
  financialYear: FinancialYear;
  assessmentYear: string;
  ruleVersion: string;
  sourceReferences: string[];
  oldRegime: {
    standardDeduction: number;
    professionalTaxCap: number;
    selfOccupiedHpInterestCap: number;
    hpLossSetOffCap: number;
    rebate87AThreshold: number;
    rebate87AMax: number;
    slabsByAge: Record<AgeGroup, TaxSlab[]>;
    surchargeSlabs: Array<{ min: number; max: number | null; rate: number }>;
    deductionCaps: {
      sec80C: number;
      sec80CCD1B: number;
      sec80DSelfBelow60: number;
      sec80DSelfSenior: number;
      sec80DParentsBelow60: number;
      sec80DParentsSenior: number;
      sec80TTA: number;
      sec80TTB: number;
    };
  };
  newRegime: {
    standardDeduction: number;
    rebate87AThreshold: number;
    rebate87AMax: number;
    slabs: TaxSlab[];
    surchargeSlabs: Array<{ min: number; max: number | null; rate: number }>;
    employerNpsCapPercent: number; // 14% u/s 80CCD(2) post Finance Act (No. 2) 2024
  };
  capitalGains: {
    stcg111ARate: number;
    ltcg112AExemption: number;
    ltcg112ARate: number;
  };
  cessRate: number;
}

export const TAX_RULES_BY_FY: Record<FinancialYear, FinancialYearRules> = {
  'FY 2024-25': {
    financialYear: 'FY 2024-25',
    assessmentYear: 'AY 2025-26',
    ruleVersion: '2024.2-FA2-2024',
    sourceReferences: [
      'Finance (No. 2) Act, 2024 — Section 115BAC(1A) New Regime Slabs & Standard Deduction (₹75,000)',
      'Income-tax Act, 1961 — Sections 10(13A), 16(ia), 24(b), 71(3A), 80C, 80CCD(1B), 80CCD(2), 80D, 80E, 80G, 80TTA, 80TTB, 87A',
    ],
    oldRegime: {
      standardDeduction: 50000,
      professionalTaxCap: 2500,
      selfOccupiedHpInterestCap: 200000,
      hpLossSetOffCap: 200000,
      rebate87AThreshold: 500000,
      rebate87AMax: 12500,
      slabsByAge: {
        below60: [
          { min: 0, max: 250000, rate: 0, label: '₹0 – ₹2,50,000' },
          { min: 250000, max: 500000, rate: 0.05, label: '₹2,50,001 – ₹5,00,000' },
          { min: 500000, max: 1000000, rate: 0.2, label: '₹5,00,001 – ₹10,00,000' },
          { min: 1000000, max: null, rate: 0.3, label: 'Above ₹10,00,000' },
        ],
        senior: [
          { min: 0, max: 300000, rate: 0, label: '₹0 – ₹3,00,000' },
          { min: 300000, max: 500000, rate: 0.05, label: '₹3,00,001 – ₹5,00,000' },
          { min: 500000, max: 1000000, rate: 0.2, label: '₹5,00,001 – ₹10,00,000' },
          { min: 1000000, max: null, rate: 0.3, label: 'Above ₹10,00,000' },
        ],
        super_senior: [
          { min: 0, max: 500000, rate: 0, label: '₹0 – ₹5,00,000' },
          { min: 500000, max: 1000000, rate: 0.2, label: '₹5,00,001 – ₹10,00,000' },
          { min: 1000000, max: null, rate: 0.3, label: 'Above ₹10,00,000' },
        ],
      },
      surchargeSlabs: [
        { min: 0, max: 5000000, rate: 0 },
        { min: 5000000, max: 10000000, rate: 0.1 },
        { min: 10000000, max: 20000000, rate: 0.15 },
        { min: 20000000, max: 50000000, rate: 0.25 },
        { min: 50000000, max: null, rate: 0.37 },
      ],
      deductionCaps: {
        sec80C: 150000,
        sec80CCD1B: 50000,
        sec80DSelfBelow60: 25000,
        sec80DSelfSenior: 50000,
        sec80DParentsBelow60: 25000,
        sec80DParentsSenior: 50000,
        sec80TTA: 10000,
        sec80TTB: 50000,
      },
    },
    newRegime: {
      standardDeduction: 75000,
      rebate87AThreshold: 700000,
      rebate87AMax: 25000,
      slabs: [
        { min: 0, max: 300000, rate: 0, label: '₹0 – ₹3,00,000' },
        { min: 300000, max: 700000, rate: 0.05, label: '₹3,00,001 – ₹7,00,000' },
        { min: 700000, max: 1000000, rate: 0.1, label: '₹7,00,001 – ₹10,00,000' },
        { min: 1000000, max: 1200000, rate: 0.15, label: '₹10,00,001 – ₹12,00,000' },
        { min: 1200000, max: 1500000, rate: 0.2, label: '₹12,00,001 – ₹15,00,000' },
        { min: 1500000, max: null, rate: 0.3, label: 'Above ₹15,00,000' },
      ],
      surchargeSlabs: [
        { min: 0, max: 5000000, rate: 0 },
        { min: 5000000, max: 10000000, rate: 0.1 },
        { min: 10000000, max: 20000000, rate: 0.15 },
        { min: 20000000, max: null, rate: 0.25 },
      ],
      employerNpsCapPercent: 0.14,
    },
    capitalGains: {
      stcg111ARate: 0.2,
      ltcg112AExemption: 125000,
      ltcg112ARate: 0.125,
    },
    cessRate: 0.04,
  },
  'FY 2025-26': {
    financialYear: 'FY 2025-26',
    assessmentYear: 'AY 2026-27',
    ruleVersion: '2025.1-FA-2025',
    sourceReferences: [
      'Finance Act, 2025 — Revised Section 115BAC(1A) Slabs & Section 87A Rebate (₹60,000 up to ₹12,00,000)',
      'Income-tax Act, 1961 — Sections 10(13A), 16(ia), 24(b), 71(3A), 80C, 80CCD(1B), 80CCD(2), 80D, 80E, 80G, 80TTA, 80TTB',
    ],
    oldRegime: {
      standardDeduction: 50000,
      professionalTaxCap: 2500,
      selfOccupiedHpInterestCap: 200000,
      hpLossSetOffCap: 200000,
      rebate87AThreshold: 500000,
      rebate87AMax: 12500,
      slabsByAge: {
        below60: [
          { min: 0, max: 250000, rate: 0, label: '₹0 – ₹2,50,000' },
          { min: 250000, max: 500000, rate: 0.05, label: '₹2,50,001 – ₹5,00,000' },
          { min: 500000, max: 1000000, rate: 0.2, label: '₹5,00,001 – ₹10,00,000' },
          { min: 1000000, max: null, rate: 0.3, label: 'Above ₹10,00,000' },
        ],
        senior: [
          { min: 0, max: 300000, rate: 0, label: '₹0 – ₹3,00,000' },
          { min: 300000, max: 500000, rate: 0.05, label: '₹3,00,001 – ₹5,00,000' },
          { min: 500000, max: 1000000, rate: 0.2, label: '₹5,00,001 – ₹10,00,000' },
          { min: 1000000, max: null, rate: 0.3, label: 'Above ₹10,00,000' },
        ],
        super_senior: [
          { min: 0, max: 500000, rate: 0, label: '₹0 – ₹5,00,000' },
          { min: 500000, max: 1000000, rate: 0.2, label: '₹5,00,001 – ₹10,00,000' },
          { min: 1000000, max: null, rate: 0.3, label: 'Above ₹10,00,000' },
        ],
      },
      surchargeSlabs: [
        { min: 0, max: 5000000, rate: 0 },
        { min: 5000000, max: 10000000, rate: 0.1 },
        { min: 10000000, max: 20000000, rate: 0.15 },
        { min: 20000000, max: 50000000, rate: 0.25 },
        { min: 50000000, max: null, rate: 0.37 },
      ],
      deductionCaps: {
        sec80C: 150000,
        sec80CCD1B: 50000,
        sec80DSelfBelow60: 25000,
        sec80DSelfSenior: 50000,
        sec80DParentsBelow60: 25000,
        sec80DParentsSenior: 50000,
        sec80TTA: 10000,
        sec80TTB: 50000,
      },
    },
    newRegime: {
      standardDeduction: 75000,
      rebate87AThreshold: 1200000,
      rebate87AMax: 60000,
      slabs: [
        { min: 0, max: 400000, rate: 0, label: '₹0 – ₹4,00,000' },
        { min: 400000, max: 800000, rate: 0.05, label: '₹4,00,001 – ₹8,00,000' },
        { min: 800000, max: 1200000, rate: 0.1, label: '₹8,00,001 – ₹12,00,000' },
        { min: 1200000, max: 1600000, rate: 0.15, label: '₹12,00,001 – ₹16,00,000' },
        { min: 1600000, max: 2000000, rate: 0.2, label: '₹16,00,001 – ₹20,00,000' },
        { min: 2000000, max: 2400000, rate: 0.25, label: '₹20,00,001 – ₹24,00,000' },
        { min: 2400000, max: null, rate: 0.3, label: 'Above ₹24,00,000' },
      ],
      surchargeSlabs: [
        { min: 0, max: 5000000, rate: 0 },
        { min: 5000000, max: 10000000, rate: 0.1 },
        { min: 10000000, max: 20000000, rate: 0.15 },
        { min: 20000000, max: null, rate: 0.25 },
      ],
      employerNpsCapPercent: 0.14,
    },
    capitalGains: {
      stcg111ARate: 0.2,
      ltcg112AExemption: 125000,
      ltcg112ARate: 0.125,
    },
    cessRate: 0.04,
  },
};
