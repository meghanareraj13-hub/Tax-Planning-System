from __future__ import annotations

from io import BytesIO
from typing import Any, Dict, Optional

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas


def generate_tax_report_pdf(
    report_title: str,
    user_name: str,
    user_email: str,
    generated_at: str,
    calculation: Dict[str, Any],
    calculation_id: Optional[int] = None,
) -> bytes:
    buffer = BytesIO()
    c = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4
    y = height - 20 * mm

    def check_page(space_needed: float = 18 * mm):
        nonlocal y
        if y < space_needed:
            c.showPage()
            y = height - 20 * mm

    def line(text: str, font: str = "Helvetica", size: int = 9.5, step: float = 5.0, color=colors.HexColor("#0F172A")):
        nonlocal y
        check_page()
        c.setFillColor(color)
        c.setFont(font, size)
        c.drawString(18 * mm, y, text[:112])
        y -= step * mm

    def rule_line():
        nonlocal y
        check_page()
        c.setStrokeColor(colors.HexColor("#CBD5E1"))
        c.setLineWidth(0.8)
        c.line(18 * mm, y, width - 18 * mm, y)
        y -= 6 * mm

    line("Tax Saving Assistant", "Helvetica-Bold", 17, 6.5, colors.HexColor("#0F172A"))
    line(report_title, "Helvetica-Bold", 11.5, 5.5, colors.HexColor("#3730A3"))
    meta_parts = [
        f"Taxpayer: {user_name} ({user_email})",
        f"{calculation.get('financialYear', '')} ({calculation.get('assessmentYear', '')})",
        f"Rule: {calculation.get('ruleVersion', 'verified')}",
    ]
    if calculation_id is not None:
        meta_parts.append(f"Calc #{calculation_id}")
    meta_parts.append(f"Date: {generated_at[:19]}")
    line(" | ".join(meta_parts), "Helvetica", 8.2, 5.5, colors.HexColor("#475569"))
    rule_line()

    old_r = calculation["oldRegime"]
    new_r = calculation["newRegime"]
    summary = calculation["incomeSummary"]
    rec_regime = str(calculation.get("recommendedRegime", "")).upper()

    line("1. Executive Summary", "Helvetica-Bold", 11.5, 5.5)
    line(f"Recommended Regime: {rec_regime} TAX REGIME  |  Estimated Potential Savings: Rs. {calculation['taxSavings']:,}", "Helvetica-Bold", 9.5, 5.0, colors.HexColor("#065F46"))
    line(f"Annual Gross Income: Rs. {summary['totalGrossIncome']:,}")
    line(f"Old Regime Final Tax Liability: Rs. {old_r['finalTaxLiability']:,} (Taxable: Rs. {old_r['totalTaxableIncome']:,}, Effective: {old_r['effectiveTaxRate']}%)")
    line(f"New Regime Final Tax Liability: Rs. {new_r['finalTaxLiability']:,} (Taxable: Rs. {new_r['totalTaxableIncome']:,}, Effective: {new_r['effectiveTaxRate']}%)")
    if calculation.get("breakevenDeductionsForOld") is not None:
        line(f"Old Regime Breakeven Deductions Threshold: Rs. {calculation['breakevenDeductionsForOld']:,}")
    y -= 3 * mm

    line("2. Income Breakdown", "Helvetica-Bold", 11.5, 5.5)
    line(f"Gross Salary: Rs. {summary['salaryGross']:,}  |  Business Net Profit: Rs. {summary['businessNetProfit']:,}")
    line(f"House Property (Old / New): Rs. {summary['housePropertyOld']:,} / Rs. {summary['housePropertyNew']:,}")
    line(f"Capital Gains: Rs. {summary['capitalGainsTotal']:,}  |  Other Income: Rs. {summary['otherIncomeTotal']:,}")
    y -= 3 * mm

    line("3. Old vs New Regime Comparison", "Helvetica-Bold", 11.5, 5.5)
    line(f"Salary Exemptions (HRA + LTA): Old Rs. {old_r['exemptionsTotal']:,}  |  New Rs. {new_r['exemptionsTotal']:,}")
    line(f"Standard & Prof. Tax Deductions: Old Rs. {old_r['standardDeduction'] + old_r['professionalTaxDeduction']:,}  |  New Rs. {new_r['standardDeduction']:,}")
    line(f"Chapter VI-A Deductions: Old Rs. {old_r['deductionsTotal']:,}  |  New Rs. {new_r['deductionsTotal']:,}")
    line(f"Total Taxable Income: Old Rs. {old_r['totalTaxableIncome']:,}  |  New Rs. {new_r['totalTaxableIncome']:,}")
    line(f"Slab Tax Before 87A: Old Rs. {old_r['slabTaxBeforeRebate']:,}  |  New Rs. {new_r['slabTaxBeforeRebate']:,}")
    line(f"Section 87A Rebate / Marginal Relief: Old Rs. {old_r['rebate87A']:,}  |  New Rs. {new_r['rebate87A'] + new_r['marginalRelief87A']:,}")
    line(f"Surcharge + 4% Cess: Old Rs. {old_r['surcharge'] + old_r['cess']:,}  |  New Rs. {new_r['surcharge'] + new_r['cess']:,}")
    line(f"Final Estimated Tax Liability: Old Rs. {old_r['finalTaxLiability']:,}  |  New Rs. {new_r['finalTaxLiability']:,}", "Helvetica-Bold", 9.5, 5.5)
    y -= 3 * mm

    line("4. Deduction Details & Eligibility Breakdown", "Helvetica-Bold", 11.5, 5.5)
    for d in old_r.get("deductionBreakdown", []):
        line(
            f"- {d['section']}: Claimed Rs. {d['claimed']:,} | Allowed (Old) Rs. {d['allowed']:,} | {d.get('note', '')}",
            "Helvetica",
            8.8,
            4.6,
        )
    y -= 3 * mm

    line("5. Tax Optimisation Insights", "Helvetica-Bold", 11.5, 5.5)
    for opp in calculation.get("optimisationOpportunities", []):
        line(
            f"- {opp['section']}: Claimed Rs. {opp['currentClaimed']:,} / Limit Rs. {opp['statutoryLimit']:,} (Remaining Rs. {opp['remainingHeadroom']:,})",
            "Helvetica",
            8.8,
            4.6,
        )
    y -= 3 * mm

    if calculation.get("unsupportedCategories"):
        line("6. Unsupported Categories Flagged", "Helvetica-Bold", 11.5, 5.5, colors.HexColor("#991B1B"))
        for u in calculation["unsupportedCategories"]:
            line(f"- {u['category']} (Rs. {u['amount']:,}): {u['guidance']}", "Helvetica", 8.8, 4.6, colors.HexColor("#7F1D1D"))
        y -= 3 * mm

    line("Assumptions & Educational-Use Disclaimer", "Helvetica-Bold", 10.5, 5.0)
    for a in calculation.get("assumptions", []):
        line(f"- {a}", "Helvetica", 8.5, 4.5, colors.HexColor("#475569"))
    rule_line()
    line(
        calculation.get(
            "disclaimer",
            "Educational-Use Disclaimer: Generated by Tax Saving Assistant for academic and planning purposes only. Consult a qualified Chartered Accountant before filing.",
        ),
        "Helvetica-Oblique",
        8.3,
        4.5,
        colors.HexColor("#475569"),
    )

    c.save()
    return buffer.getvalue()
