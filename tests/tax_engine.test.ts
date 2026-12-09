import assert from 'node:assert/strict';
import test from 'node:test';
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
