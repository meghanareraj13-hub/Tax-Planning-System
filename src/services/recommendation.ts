import { TaxCalculationOutput, TaxInput } from '../tax_engine/types.ts';

export function buildRecommendationAnalysis(input: Partial<TaxInput>, calc: TaxCalculationOutput) {
  const oldR = calc.oldRegime;
  const newR = calc.newRegime;
  const recommended = calc.recommendedRegime;
  const salaried = input.employmentType === 'salaried' || input.employmentType === 'pensioner';

  const unusedDeductionOpportunities = calc.optimisationOpportunities.filter((opp) => {
    if (opp.remainingHeadroom <= 0) return false;
    if (recommended === 'new' && opp.applicableRegimes.length === 1 && opp.applicableRegimes[0] === 'old' && newR.finalTaxLiability === 0) {
      return false;
    }
    if (opp.applicableRegimes.length === 1 && opp.applicableRegimes[0] === 'old' && oldR.finalTaxLiability === 0) {
      return false;
    }
    return true;
  });

  const missingInformation: string[] = [];
  if (salaried && (input.grossSalary || 0) > 0) {
    if (!input.basicPlusDa) {
      missingInformation.push(
        'Basic + DA was not entered (estimated at 50% of Gross Salary for HRA & 80CCD(2) caps).'
      );
    }
    if ((input.hraReceived || 0) > 0 && !input.rentPaid) {
      missingInformation.push(
        'HRA received is recorded, but Rent Paid is ₹0; enter actual rent paid if living in rented housing.'
      );
    }
  }
  if ((input.sec80DParents || 0) > 0 && !input.parentsSenior) {
    missingInformation.push(
      'Verify whether parents are 60+ (Senior Citizen parents qualify for ₹50,000 Section 80D cap instead of ₹25,000).'
    );
  }
  if ((input.savingsInterest || 0) > 0 && !(input.sec80TT || 0)) {
    const sec = input.ageGroup === 'below60' || !input.ageGroup ? '80TTA' : '80TTB';
    missingInformation.push(
      `Declared ₹${(input.savingsInterest || 0).toLocaleString('en-IN')} savings interest without claiming Section ${sec} in Old Regime.`
    );
  }

  const reasons: string[] = [calc.comparisonNarrative];
  if (recommended === 'new' && (newR.rebate87A > 0 || newR.marginalRelief87A > 0)) {
    reasons.push(
      `Section 87A rebate/marginal relief reduces New Regime tax by ₹${(newR.rebate87A + newR.marginalRelief87A).toLocaleString('en-IN')}.`
    );
  }
  if (recommended === 'new' && calc.breakevenDeductionsForOld !== null) {
    reasons.push(
      `Old Regime would require ~₹${calc.breakevenDeductionsForOld.toLocaleString('en-IN')} in total eligible exemptions & deductions to break even.`
    );
  }

  const ineligibleDeductions = (recommended === 'new'
    ? newR.deductionBreakdown.filter((d) => !d.eligible)
    : oldR.deductionBreakdown.filter((d) => !d.eligible)
  ).map((d) => ({ section: d.section, reason: d.note }));

  return {
    financialYear: calc.financialYear,
    ruleVersion: calc.ruleVersion || 'verified',
    recommendedRegime: recommended,
    recommendedRegimeLabel:
      recommended === 'old'
        ? 'Old Tax Regime'
        : recommended === 'new'
        ? 'New Tax Regime (u/s 115BAC)'
        : 'Tie (Equal Liability)',
    estimatedSavings: calc.taxSavings,
    oldRegimeTax: oldR.finalTaxLiability,
    newRegimeTax: newR.finalTaxLiability,
    reasons,
    unusedDeductionOpportunities,
    ineligibleDeductions,
    missingInformation,
    assumptions: calc.assumptions,
    disclaimer: calc.disclaimer,
  };
}

export function buildTaxSummary(params: {
  input: Partial<TaxInput>;
  calculation: TaxCalculationOutput;
  calculationId?: number | null;
  calculationDate?: string | null;
  aiExplanation?: string | null;
}) {
  const { input, calculation, calculationId = null, calculationDate = null, aiExplanation = null } = params;
  const recommendationDetails = buildRecommendationAnalysis(input, calculation);

  return {
    calculationId,
    calculationDate,
    taxYear: calculation.financialYear,
    assessmentYear: calculation.assessmentYear,
    ruleVersion: calculation.ruleVersion || 'verified',
    incomeBreakdown: calculation.incomeSummary,
    grossTotalIncome: calculation.incomeSummary.totalGrossIncome,
    deductionBreakdown: {
      oldRegime: calculation.oldRegime.deductionBreakdown,
      newRegime: calculation.newRegime.deductionBreakdown,
    },
    totalEligibleDeductions: {
      oldRegime: calculation.oldRegime.deductionsTotal + calculation.oldRegime.exemptionsTotal,
      newRegime: calculation.newRegime.deductionsTotal,
    },
    oldRegimeTaxableIncome: calculation.oldRegime.totalTaxableIncome,
    newRegimeTaxableIncome: calculation.newRegime.totalTaxableIncome,
    oldRegimeTaxLiability: calculation.oldRegime.finalTaxLiability,
    newRegimeTaxLiability: calculation.newRegime.finalTaxLiability,
    recommendedTaxRegime: calculation.recommendedRegime,
    estimatedPotentialSavings: calculation.taxSavings,
    recommendationDetails,
    aiExplanation,
    assumptions: calculation.assumptions,
    simplifiedEstimates: calculation.simplifiedEstimates,
    unsupportedCategories: calculation.unsupportedCategories,
    sourceReferences: calculation.sourceReferences || [],
    disclaimer: calculation.disclaimer,
  };
}
