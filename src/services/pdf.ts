import PDFDocument from 'pdfkit';
import { TaxCalculationOutput } from '../tax_engine/types.ts';

function formatInr(amount: number): string {
  return `Rs. ${Math.round(amount).toLocaleString('en-IN')}`;
}

export function generateTaxReportPdfBuffer(params: {
  reportTitle: string;
  userName: string;
  userEmail: string;
  generatedAt: string;
  calculation: TaxCalculationOutput;
  calculationId?: number;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    const { calculation } = params;
    const navy = '#0F172A';
    const indigo = '#3730A3';
    const slate = '#475569';
    const border = '#CBD5E1';

    // Header
    doc.fillColor(navy).fontSize(20).font('Helvetica-Bold').text('Tax Saving Assistant');
    doc
      .fillColor(indigo)
      .fontSize(11)
      .font('Helvetica-Bold')
      .text(params.reportTitle, { align: 'left' });
    const calcPart = params.calculationId ? `  |  Calc #${params.calculationId}` : '';
    const rulePart = calculation.ruleVersion ? `  |  Rule: ${calculation.ruleVersion}` : '';
    doc
      .fillColor(slate)
      .fontSize(9)
      .font('Helvetica')
      .text(
        `Taxpayer: ${params.userName} (${params.userEmail})  |  ${calculation.financialYear} (${calculation.assessmentYear})${rulePart}${calcPart}  |  Generated: ${params.generatedAt}`
      );
    doc.moveDown(0.75);
    doc.moveTo(48, doc.y).lineTo(547, doc.y).strokeColor(border).lineWidth(1).stroke();
    doc.moveDown(1);

    // Executive Summary
    doc.fillColor(navy).fontSize(13).font('Helvetica-Bold').text('1. Executive Summary');
    doc.moveDown(0.4);
    const recLabel =
      calculation.recommendedRegime === 'old'
        ? 'Old Tax Regime'
        : calculation.recommendedRegime === 'new'
        ? 'New Tax Regime (u/s 115BAC)'
        : 'Either Regime (Equal Liability)';
    doc
      .fillColor(navy)
      .fontSize(10)
      .font('Helvetica')
      .text(`Recommended Regime: ${recLabel}`)
      .text(`Potential Tax Savings: ${formatInr(calculation.taxSavings)}`)
      .text(`Annual Gross Income: ${formatInr(calculation.incomeSummary.totalGrossIncome)}`)
      .text(`Old Regime Final Liability: ${formatInr(calculation.oldRegime.finalTaxLiability)} (${calculation.oldRegime.effectiveTaxRate}% effective)`)
      .text(`New Regime Final Liability: ${formatInr(calculation.newRegime.finalTaxLiability)} (${calculation.newRegime.effectiveTaxRate}% effective)`);
    doc.moveDown(0.5);
    doc.fillColor(slate).fontSize(9.5).text(calculation.comparisonNarrative);
    doc.moveDown(1);

    // Income Breakdown
    doc.fillColor(navy).fontSize(13).font('Helvetica-Bold').text('2. Income Breakdown');
    doc.moveDown(0.4);
    const incomeRows = [
      ['Gross Salary Income', formatInr(calculation.incomeSummary.salaryGross)],
      ['House Property (Old / New)', `${formatInr(calculation.incomeSummary.housePropertyOld)} / ${formatInr(calculation.incomeSummary.housePropertyNew)}`],
      ['Business / Professional Net Profit', formatInr(calculation.incomeSummary.businessNetProfit)],
      ['Capital Gains (Total Declared)', formatInr(calculation.incomeSummary.capitalGainsTotal)],
      ['Other Income (Interest & Dividends)', formatInr(calculation.incomeSummary.otherIncomeTotal)],
    ];
    for (const [label, val] of incomeRows) {
      doc.fillColor(slate).fontSize(9.5).font('Helvetica').text(`${label}: `, { continued: true });
      doc.fillColor(navy).font('Helvetica-Bold').text(val);
    }
    doc.moveDown(1);

    // Side-by-Side Regime Comparison
    doc.fillColor(navy).fontSize(13).font('Helvetica-Bold').text('3. Old vs New Regime Comparison');
    doc.moveDown(0.4);
    const compareRows = [
      ['Exemptions (HRA / LTA)', formatInr(calculation.oldRegime.exemptionsTotal), formatInr(calculation.newRegime.exemptionsTotal)],
      ['Standard & Prof. Tax Deductions', formatInr(calculation.oldRegime.standardDeduction + calculation.oldRegime.professionalTaxDeduction), formatInr(calculation.newRegime.standardDeduction)],
      ['Chapter VI-A Deductions', formatInr(calculation.oldRegime.deductionsTotal), formatInr(calculation.newRegime.deductionsTotal)],
      ['Total Taxable Income', formatInr(calculation.oldRegime.totalTaxableIncome), formatInr(calculation.newRegime.totalTaxableIncome)],
      ['Normal Slab Tax (before 87A)', formatInr(calculation.oldRegime.slabTaxBeforeRebate), formatInr(calculation.newRegime.slabTaxBeforeRebate)],
      ['Section 87A Rebate / Relief', formatInr(calculation.oldRegime.rebate87A), formatInr(calculation.newRegime.rebate87A + calculation.newRegime.marginalRelief87A)],
      ['Special-Rate Capital Gains Tax', formatInr(calculation.oldRegime.specialRateCapGainsTax), formatInr(calculation.newRegime.specialRateCapGainsTax)],
      ['Surcharge (after Marginal Relief)', formatInr(calculation.oldRegime.surcharge), formatInr(calculation.newRegime.surcharge)],
      ['Health & Education Cess (4%)', formatInr(calculation.oldRegime.cess), formatInr(calculation.newRegime.cess)],
      ['Final Estimated Tax Liability', formatInr(calculation.oldRegime.finalTaxLiability), formatInr(calculation.newRegime.finalTaxLiability)],
    ];

    doc.fontSize(9).font('Helvetica-Bold').fillColor(navy);
    doc.text('Component', 48, doc.y, { width: 230 });
    doc.text('Old Regime', 290, doc.y - 11, { width: 115, align: 'right' });
    doc.text('New Regime', 420, doc.y - 11, { width: 115, align: 'right' });
    doc.moveDown(0.3);

    for (const [metric, oldVal, newVal] of compareRows) {
      const y = doc.y;
      doc.font('Helvetica').fillColor(slate).text(metric, 48, y, { width: 230 });
      doc.font('Helvetica-Bold').fillColor(navy).text(oldVal, 290, y, { width: 115, align: 'right' });
      doc.font('Helvetica-Bold').fillColor(navy).text(newVal, 420, y, { width: 115, align: 'right' });
      doc.moveDown(0.2);
    }
    doc.moveDown(0.8);

    // Deduction Breakdown
    doc.fillColor(navy).fontSize(13).font('Helvetica-Bold').text('4. Deduction Breakdown (Old vs New Eligibility)');
    doc.moveDown(0.4);
    for (const d of calculation.oldRegime.deductionBreakdown) {
      doc
        .fillColor(navy)
        .fontSize(9.5)
        .font('Helvetica-Bold')
        .text(`${d.section}: `, { continued: true });
      doc
        .fillColor(slate)
        .font('Helvetica')
        .text(
          `Claimed ${formatInr(d.claimed)} | Allowed (Old) ${formatInr(d.allowed)} | ${d.note}`
        );
    }
    doc.moveDown(0.8);

    // Optimisation Suggestions
    doc.fillColor(navy).fontSize(13).font('Helvetica-Bold').text('5. Tax Optimisation Insights');
    doc.moveDown(0.4);
    for (const opp of calculation.optimisationOpportunities) {
      doc
        .fillColor(navy)
        .fontSize(9.5)
        .font('Helvetica-Bold')
        .text(`${opp.section} — ${opp.title}`);
      doc
        .fillColor(slate)
        .fontSize(9)
        .font('Helvetica')
        .text(
          `Current: ${formatInr(opp.currentClaimed)} / Limit: ${formatInr(opp.statutoryLimit)} / Remaining: ${formatInr(opp.remainingHeadroom)} | Est. Tax Impact (Old): ${formatInr(opp.estimatedTaxSavingsOld)} | Est. Tax Impact (New): ${formatInr(opp.estimatedTaxSavingsNew)}`
        )
        .text(`Guidance: ${opp.recommendation} (${opp.suitabilityNote})`);
      doc.moveDown(0.35);
    }

    // Unsupported & Assumptions
    if (calculation.unsupportedCategories.length > 0) {
      doc.moveDown(0.4);
      doc.fillColor('#991B1B').fontSize(12).font('Helvetica-Bold').text('6. Unsupported Categories Flagged');
      for (const u of calculation.unsupportedCategories) {
        doc
          .fillColor('#7F1D1D')
          .fontSize(9)
          .font('Helvetica')
          .text(`${u.category} (${formatInr(u.amount)}): ${u.guidance}`);
      }
    }

    doc.moveDown(0.6);
    doc.fillColor(navy).fontSize(12).font('Helvetica-Bold').text('Assumptions & Simplified Estimates');
    doc.moveDown(0.3);
    for (const item of [...calculation.assumptions, ...calculation.simplifiedEstimates]) {
      doc.fillColor(slate).fontSize(8.8).font('Helvetica').text(`- ${item}`);
    }

    doc.moveDown(0.8);
    doc.moveTo(48, doc.y).lineTo(547, doc.y).strokeColor(border).lineWidth(1).stroke();
    doc.moveDown(0.4);
    doc.fillColor(slate).fontSize(8.5).font('Helvetica-Oblique').text(`Disclaimer: ${calculation.disclaimer}`);

    doc.end();
  });
}
