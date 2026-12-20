import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import type { TaxInput } from '../src/tax_engine/types.ts';
import { calculateTaxes, computeHraExemption, normalizeTaxInput } from '../src/tax_engine/calculator.ts';
import { buildRecommendationAnalysis, buildTaxSummary } from '../src/services/recommendation.ts';
import { ApiValidationError, sanitizeText, validateTaxPayload } from '../src/utils/validation.ts';

test('FY 2025-26 New Regime grants full 87A rebate up to ₹12.75L gross salary', () => {
  const res = calculateTaxes({
    financialYear: 'FY 2025-26',
    employmentType: 'salaried',
    grossSalary: 1275000,
  });

  assert.equal(res.newRegime.standardDeduction, 75000);
  assert.equal(res.newRegime.totalTaxableIncome, 1200000);
  assert.equal(res.newRegime.rebate87A, 60000);
  assert.equal(res.newRegime.finalTaxLiability, 0);
  assert.equal(res.recommendedRegime, 'new');
});

test('FY 2025-26 New Regime applies Section 87A marginal relief just above ₹12L taxable income', () => {
  const res = calculateTaxes({
    financialYear: 'FY 2025-26',
    employmentType: 'salaried',
    grossSalary: 1285000,
  });

  assert.equal(res.newRegime.totalTaxableIncome, 1210000);
  assert.equal(res.newRegime.normalTaxAfterRebate, 10000);
  assert.ok(res.newRegime.marginalRelief87A > 0);
  assert.equal(res.newRegime.cess, 400);
  assert.equal(res.newRegime.finalTaxLiability, 10400);
});

test('FY 2024-25 New Regime applies Section 87A marginal relief just above ₹7L taxable income', () => {
  const res = calculateTaxes({
    financialYear: 'FY 2024-25',
    employmentType: 'salaried',
    grossSalary: 785000,
  });

  assert.equal(res.newRegime.totalTaxableIncome, 710000);
  assert.equal(res.newRegime.normalTaxAfterRebate, 10000);
  assert.equal(res.newRegime.cess, 400);
  assert.equal(res.newRegime.finalTaxLiability, 10400);
});

test('Old Regime honours senior and super-senior exemption limits', () => {
  const sen = calculateTaxes({
    financialYear: 'FY 2024-25',
    ageGroup: 'senior',
    employmentType: 'self_employed',
    businessNetProfit: 300000,
  });
  const sup = calculateTaxes({
    financialYear: 'FY 2024-25',
    ageGroup: 'super_senior',
    employmentType: 'self_employed',
    businessNetProfit: 500000,
  });
  assert.equal(sen.oldRegime.finalTaxLiability, 0);
  assert.equal(sup.oldRegime.finalTaxLiability, 0);
});

test('Surcharge applies marginal relief at ₹50L boundary', () => {
  const res = calculateTaxes({
    financialYear: 'FY 2025-26',
    employmentType: 'self_employed',
    businessNetProfit: 5050000,
  });
  assert.ok(res.newRegime.surcharge > 0);
  assert.ok(res.newRegime.surcharge < 50000);
});

test('HRA exemption respects 50% metro vs 40% non-metro rule', () => {
  const metro = computeHraExemption(
    normalizeTaxInput({
      grossSalary: 1200000,
      basicPlusDa: 600000,
      hraReceived: 300000,
      rentPaid: 360000,
      isMetro: true,
    })
  );
  const nonMetro = computeHraExemption(
    normalizeTaxInput({
      grossSalary: 1200000,
      basicPlusDa: 600000,
      hraReceived: 300000,
      rentPaid: 360000,
      isMetro: false,
    })
  );
  assert.equal(metro, 300000);
  assert.equal(nonMetro, 240000);
});

test('Chapter VI-A statutory caps enforce 80C (1.5L), 80CCD(1B) (50k), and 80TTA vs 80TTB', () => {
  const res = calculateTaxes({
    financialYear: 'FY 2024-25',
    ageGroup: 'below60',
    grossSalary: 1800000,
    savingsInterest: 25000,
    sec80C: 250000,
    sec80CCD1B: 90000,
    sec80TT: 25000,
  });

  const item80C = res.oldRegime.deductionBreakdown.find((d) => d.section === '80C');
  const item1B = res.oldRegime.deductionBreakdown.find((d) => d.section === '80CCD(1B)');
  const itemTTA = res.oldRegime.deductionBreakdown.find((d) => d.section === '80TTA');

  assert.equal(item80C?.allowed, 150000);
  assert.equal(item1B?.allowed, 50000);
  assert.equal(itemTTA?.allowed, 10000);
  assert.equal(res.newRegime.deductionsTotal, 0);

  const seniorRes = calculateTaxes({
    financialYear: 'FY 2025-26',
    ageGroup: 'senior',
    grossSalary: 1800000,
    fdOtherInterest: 60000,
    sec80TT: 60000,
  });
  const itemTTB = seniorRes.oldRegime.deductionBreakdown.find((d) => d.section === '80TTB');
  assert.equal(itemTTB?.allowed, 50000);
});

test('Old Regime beats New Regime when deductions + HRA + 24(b) are substantial', () => {
  const res = calculateTaxes({
    financialYear: 'FY 2024-25',
    grossSalary: 1800000,
    basicPlusDa: 900000,
    hraReceived: 360000,
    rentPaid: 420000,
    isMetro: true,
    selfOccupiedLoanInterest: 200000,
    sec80C: 150000,
    sec80CCD1B: 50000,
    sec80DSelf: 25000,
    sec80DParents: 50000,
    parentsSenior: true,
  });

  assert.equal(res.recommendedRegime, 'old');
  assert.ok(res.taxSavings > 0);
});

test('Unsupported income category is explicitly flagged and never silently zeroed', () => {
  const res = calculateTaxes({
    financialYear: 'FY 2025-26',
    grossSalary: 1000000,
    unsupportedIncomeAmount: 300000,
    unsupportedIncomeCategory: 'VDA / Crypto (u/s 115BBH)',
  });

  assert.equal(res.unsupportedCategories.length, 1);
  assert.equal(res.unsupportedCategories[0].amount, 300000);
  assert.equal(res.unsupportedCategories[0].category, 'VDA / Crypto (u/s 115BBH)');
});

test('Validation rejects negative/unsupported fields and Recommendation/Summary builds 12-item output', () => {
  assert.equal(sanitizeText('\x00 Test\nFY26 \t', 30), 'Test FY26');
  assert.throws(
    () => validateTaxPayload({ financialYear: 'FY 2021-22', grossSalary: 100000 }),
    ApiValidationError
  );
  assert.throws(
    () => validateTaxPayload({ financialYear: 'FY 2025-26', grossSalary: -10 }),
    ApiValidationError
  );
  assert.throws(
    () => validateTaxPayload({ financialYear: 'FY 2025-26', incomeCategory: 'lottery' }),
    ApiValidationError
  );

  const normalized = validateTaxPayload({
    tax_year: 'FY 2025-26',
    salary_income: 1800000,
    sec_80c: 50000,
  });
  const calc = calculateTaxes(normalized);
  const recs = buildRecommendationAnalysis(normalized, calc);
  const summary = buildTaxSummary({
    input: normalized,
    calculation: calc,
    calculationId: 12,
    calculationDate: '2026-04-01T10:00:00Z',
  });

  assert.ok(recs.unusedDeductionOpportunities.length > 0);
  assert.equal(summary.taxYear, 'FY 2025-26');
  assert.ok(summary.ruleVersion);
  assert.ok(summary.recommendationDetails.unusedDeductionOpportunities.length > 0);
});

interface ParityFixture {
  id: string;
  description: string;
  input: Partial<TaxInput>;
  expected: {
    oldRegime: {
      slabTaxBeforeRebate: number;
      rebate87A: number;
      normalTaxAfterRebate: number;
      specialRateCapGainsTax: number;
      surcharge: number;
      surchargeMarginalRelief: number;
      cess: number;
      finalTaxLiability: number;
    };
    newRegime: {
      slabTaxBeforeRebate: number;
      rebate87A: number;
      marginalRelief87A: number;
      normalTaxAfterRebate: number;
      specialRateCapGainsTax: number;
      surcharge: number;
      surchargeMarginalRelief: number;
      cess: number;
      finalTaxLiability: number;
    };
    recommendedRegime: 'old' | 'new' | 'tie';
    taxSavings: number;
  };
}

const parityFixturePath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures/tax_parity_cases.json'
);
const parityFixtures = JSON.parse(fs.readFileSync(parityFixturePath, 'utf8')) as ParityFixture[];

test('Shared JSON parity suite matches all 22 verified FY 2024-25 & FY 2025-26 cases', () => {
  assert.equal(parityFixtures.length, 22);

  for (const fx of parityFixtures) {
    const res = calculateTaxes(fx.input);

    assert.equal(
      res.oldRegime.slabTaxBeforeRebate,
      fx.expected.oldRegime.slabTaxBeforeRebate,
      `${fx.id} old slabTaxBeforeRebate`
    );
    assert.equal(res.oldRegime.rebate87A, fx.expected.oldRegime.rebate87A, `${fx.id} old rebate87A`);
    assert.equal(
      res.oldRegime.normalTaxAfterRebate,
      fx.expected.oldRegime.normalTaxAfterRebate,
      `${fx.id} old normalTaxAfterRebate`
    );
    assert.equal(
      res.oldRegime.specialRateCapGainsTax,
      fx.expected.oldRegime.specialRateCapGainsTax,
      `${fx.id} old specialRateCapGainsTax`
    );
    assert.equal(res.oldRegime.surcharge, fx.expected.oldRegime.surcharge, `${fx.id} old surcharge`);
    assert.equal(
      res.oldRegime.surchargeMarginalRelief,
      fx.expected.oldRegime.surchargeMarginalRelief,
      `${fx.id} old surchargeMarginalRelief`
    );
    assert.equal(res.oldRegime.cess, fx.expected.oldRegime.cess, `${fx.id} old cess`);
    assert.equal(
      res.oldRegime.finalTaxLiability,
      fx.expected.oldRegime.finalTaxLiability,
      `${fx.id} old finalTaxLiability`
    );

    assert.equal(
      res.newRegime.slabTaxBeforeRebate,
      fx.expected.newRegime.slabTaxBeforeRebate,
      `${fx.id} new slabTaxBeforeRebate`
    );
    assert.equal(res.newRegime.rebate87A, fx.expected.newRegime.rebate87A, `${fx.id} new rebate87A`);
    assert.equal(
      res.newRegime.marginalRelief87A,
      fx.expected.newRegime.marginalRelief87A,
      `${fx.id} new marginalRelief87A`
    );
    assert.equal(
      res.newRegime.normalTaxAfterRebate,
      fx.expected.newRegime.normalTaxAfterRebate,
      `${fx.id} new normalTaxAfterRebate`
    );
    assert.equal(
      res.newRegime.specialRateCapGainsTax,
      fx.expected.newRegime.specialRateCapGainsTax,
      `${fx.id} new specialRateCapGainsTax`
    );
    assert.equal(res.newRegime.surcharge, fx.expected.newRegime.surcharge, `${fx.id} new surcharge`);
    assert.equal(
      res.newRegime.surchargeMarginalRelief,
      fx.expected.newRegime.surchargeMarginalRelief,
      `${fx.id} new surchargeMarginalRelief`
    );
    assert.equal(res.newRegime.cess, fx.expected.newRegime.cess, `${fx.id} new cess`);
    assert.equal(
      res.newRegime.finalTaxLiability,
      fx.expected.newRegime.finalTaxLiability,
      `${fx.id} new finalTaxLiability`
    );

    assert.equal(res.recommendedRegime, fx.expected.recommendedRegime, `${fx.id} recommendedRegime`);
    assert.equal(res.taxSavings, fx.expected.taxSavings, `${fx.id} taxSavings`);
  }
});

test('HRA edge cases handle rent <= 10% basic, default 50% basic fallback, and self-employed exclusion', () => {
  const zeroExcess = computeHraExemption(
    normalizeTaxInput({
      employmentType: 'salaried',
      grossSalary: 1200000,
      basicPlusDa: 600000,
      hraReceived: 240000,
      rentPaid: 60000,
      isMetro: true,
    })
  );
  assert.equal(zeroExcess, 0);

  const fallbackBasic = computeHraExemption(
    normalizeTaxInput({
      employmentType: 'salaried',
      grossSalary: 1000000,
      basicPlusDa: 0,
      hraReceived: 300000,
      rentPaid: 260000,
      isMetro: true,
    })
  );
  // Assumed basic = 50% of 10L = 5L; rent excess = 2.6L - 50k = 2.1L; 50% basic = 2.5L -> 2.1L
  assert.equal(fallbackBasic, 210000);

  const selfEmpRes = calculateTaxes({
    financialYear: 'FY 2025-26',
    employmentType: 'self_employed',
    businessNetProfit: 1200000,
    hraReceived: 200000,
    rentPaid: 240000,
    ltaClaimed: 50000,
    professionalTax: 2500,
  });
  assert.equal(selfEmpRes.oldRegime.hraExemption, 0);
  assert.equal(selfEmpRes.oldRegime.ltaExemption, 0);
  assert.equal(selfEmpRes.oldRegime.professionalTaxDeduction, 0);
  assert.equal(selfEmpRes.oldRegime.standardDeduction, 0);
});

test('Deduction edge cases enforce 80D age caps, 80CCD(2) employment rules, 80E, and 80TTA base cap', () => {
  const nonSeniorRes = calculateTaxes({
    financialYear: 'FY 2025-26',
    ageGroup: 'below60',
    employmentType: 'salaried',
    isGovtEmployee: false,
    grossSalary: 1800000,
    basicPlusDa: 900000,
    savingsInterest: 6000,
    sec80DSelf: 40000,
    sec80DParents: 40000,
    parentsSenior: false,
    sec80CCD2: 150000,
    sec80E: 90000,
    sec80TT: 10000,
  });

  const oldMap = Object.fromEntries(nonSeniorRes.oldRegime.deductionBreakdown.map((d) => [d.section, d]));
  const newMap = Object.fromEntries(nonSeniorRes.newRegime.deductionBreakdown.map((d) => [d.section, d]));

  assert.equal(oldMap['80D'].allowed, 50000); // 25k self + 25k non-senior parents
  assert.equal(oldMap['80CCD(2)'].allowed, 90000); // 10% private cap
  assert.equal(newMap['80CCD(2)'].allowed, 126000); // 14% New Regime cap
  assert.equal(oldMap['80E'].allowed, 90000);
  assert.equal(oldMap['80TTA'].allowed, 6000); // capped at actual savings interest
  assert.equal(nonSeniorRes.newRegime.deductionsTotal, 126000);

  const selfEmp80CCD2 = calculateTaxes({
    financialYear: 'FY 2025-26',
    employmentType: 'self_employed',
    businessNetProfit: 1000000,
    sec80CCD2: 100000,
    sec80C: 2000000,
  });
  const selfOldCcd2 = selfEmp80CCD2.oldRegime.deductionBreakdown.find((d) => d.section === '80CCD(2)');
  assert.equal(selfOldCcd2?.eligible, false);
  assert.equal(selfOldCcd2?.allowed, 0);
  assert.equal(selfEmp80CCD2.newRegime.deductionsTotal, 0);
  assert.ok(selfEmp80CCD2.oldRegime.deductionsTotal <= selfEmp80CCD2.oldRegime.normalGrossTotalIncome);
});

test('House property edge cases separate Old Regime 71(3A) cap from New Regime disallowed loss set-off', () => {
  const res = calculateTaxes({
    financialYear: 'FY 2025-26',
    employmentType: 'salaried',
    grossSalary: 1400000,
    selfOccupiedLoanInterest: 180000,
    rentalIncome: 120000,
    municipalTaxesPaid: 20000,
    letOutLoanInterest: 120000,
  });
  // Let-out: NAV = 1,00,000; 24(a) 30% = 30,000; letOutNet = 1,00,000 - 30,000 - 1,20,000 = -50,000
  // Combined Old HP = -50,000 + -1,80,000 = -2,30,000 -> capped at -2,00,000 u/s 71(3A)
  assert.equal(res.oldRegime.housePropertyNet, -200000);
  assert.equal(res.newRegime.housePropertyNet, 0);
});

test('Validation snake_case aliases for sec_24b, sec_80tta, and sec_80ttb compute expected taxes', () => {
  const below60 = validateTaxPayload({
    tax_year: 'FY 2025-26',
    age_group: 'below60',
    gross_salary: 1200000,
    savings_interest: 18000,
    sec_80tta: 18000,
    sec_24b: 150000,
  });
  const calc = calculateTaxes(below60);
  const tta = calc.oldRegime.deductionBreakdown.find((d) => d.section === '80TTA');
  assert.equal(tta?.allowed, 10000);
  assert.equal(calc.oldRegime.housePropertyNet, -150000);
});

test('FY 2024-25 New Regime caps surcharge at 25% above ₹2Cr while Old Regime rises to 37% above ₹5Cr', () => {
  const res = calculateTaxes({
    financialYear: 'FY 2024-25',
    employmentType: 'self_employed',
    businessNetProfit: 60000000,
  });
  assert.equal(res.oldRegime.surcharge, Math.round(res.oldRegime.normalTaxAfterRebate * 0.37));
  assert.equal(res.newRegime.surcharge, Math.round(res.newRegime.normalTaxAfterRebate * 0.25));
  assert.equal(res.recommendedRegime, 'new');
});

// Pending tests documenting verified statutory/parity defects without hiding them

test(
  'Pending: Section 87A eligibility must check totalTaxableIncome (including 111A/112A), not normalTaxableIncome alone',
  {
    todo: 'Total income ₹13,25,000 exceeds ₹12,00,000 87A threshold; statutory New Regime tax is ₹75,400 (rebate87A=0), but engine currently returns ₹33,800 (rebate87A=40,000).',
  },
  () => {
    const res = calculateTaxes({
      financialYear: 'FY 2025-26',
      employmentType: 'salaried',
      grossSalary: 1075000,
      stcg111A: 100000,
      ltcg112A: 225000,
    });
    assert.equal(res.newRegime.totalTaxableIncome, 1325000);
    assert.equal(res.newRegime.rebate87A, 0);
    assert.equal(res.newRegime.normalTaxAfterRebate, 40000);
    assert.equal(res.newRegime.specialRateCapGainsTax, 32500);
    assert.equal(res.newRegime.cess, 2900);
    assert.equal(res.newRegime.finalTaxLiability, 75400);
  }
);

test(
  'Pending: Section 80G 50% qualifying donation must deduct prior Chapter VI-A deductions for AGTI and apply 50% rate (TaxInput lacks donation-category field)',
  {
    todo: 'Limitation: TaxInput only accepts scalar sec80G and has no donation-category field (50% vs 100%, with/without 10% AGTI cap). Furthermore, for a 50% u/s 80G(5) donation, AGTI = GTI ₹19,50,000 less ₹2,00,000 (80CCD(2) ₹1,40,000 + 80E ₹60,000) = ₹17,50,000; 10% AGTI cap = ₹1,75,000; 50% = ₹87,500, whereas the engine uses unadjusted normalGTI at 10% (₹1,95,000).',
  },
  () => {
    const res = calculateTaxes({
      financialYear: 'FY 2025-26',
      employmentType: 'salaried',
      isGovtEmployee: true,
      grossSalary: 2000000,
      basicPlusDa: 1000000,
      sec80CCD2: 140000,
      sec80E: 60000,
      sec80G: 300000,
    });
    const item80G = res.oldRegime.deductionBreakdown.find((d) => d.section === '80G');
    assert.equal(item80G?.allowed, 87500);
  }
);

test(
  'Pending: FY 2025-26 New Regime mixed salary + STCG u/s 111A at ₹50.5L applies surcharge marginal relief without invalid 87A rebate',
  {
    todo: 'Total income ₹50,50,000 exceeds ₹12L so 87A is ₹0 at both ₹50.5L and ₹50L. Base tax ₹8,30,000 + 10% surcharge ₹83,000 = ₹9,13,000; ₹50L threshold (₹12L normal + ₹38L 111A) = ₹8,20,000; max payable ₹8,70,000; relief = ₹43,000 (final ₹9,04,800). Engine currently misapplies ₹60,000 87A rebate and gives relief = 0.',
  },
  () => {
    const res = calculateTaxes({
      financialYear: 'FY 2025-26',
      employmentType: 'salaried',
      grossSalary: 1275000,
      stcg111A: 3850000,
    });
    assert.equal(res.newRegime.rebate87A, 0);
    assert.equal(res.newRegime.surchargeMarginalRelief, 43000);
    assert.equal(res.newRegime.surcharge, 40000);
    assert.equal(res.newRegime.finalTaxLiability, 904800);
  }
);

test(
  'Pending: Surcharge marginal relief threshold calculation must cap capital gains surcharge at 15% (₹5Cr Old Regime boundary)',
  {
    todo: 'At ₹5Cr threshold, engine computes surchargeAtThreshold = taxAtThreshold * 0.25 without capping 111A surcharge at 15%, overstating threshold surcharge by ₹82,000 and returning relief ₹14,89,000 instead of ₹15,71,000.',
  },
  () => {
    const res = calculateTaxes({
      financialYear: 'FY 2025-26',
      employmentType: 'self_employed',
      businessNetProfit: 46000000,
      stcg111A: 4100000,
    });
    assert.equal(res.oldRegime.surchargeMarginalRelief, 1571000);
    assert.equal(res.oldRegime.surcharge, 3588625);
    assert.equal(res.oldRegime.finalTaxLiability, 18741970);
  }
);

test(
  'Pending: TS calculateTaxes accepts camelCase sec80TTA directly (matching Python engine)',
  {
    todo: 'TaxInput only declares sec80TT; camelCase sec80TTA is accepted directly by Python calculate_taxes() but ignored by TS calculateTaxes() unless mapped via sec_80tta in validateTaxPayload().',
  },
  () => {
    const inputWithSec80TTA: Partial<TaxInput> & { sec80TTA: number } = {
      financialYear: 'FY 2025-26',
      ageGroup: 'below60',
      grossSalary: 1500000,
      savingsInterest: 15000,
      sec80TTA: 10000,
    };
    const res = calculateTaxes(inputWithSec80TTA);
    const tta = res.oldRegime.deductionBreakdown.find((d) => d.section === '80TTA');
    assert.equal(tta?.allowed, 10000);
  }
);
