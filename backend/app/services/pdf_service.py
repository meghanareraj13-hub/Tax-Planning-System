from io import BytesIO
from typing import Any, Dict
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas


def generate_tax_report_pdf(
    report_title: str,
    user_name: str,
    user_email: str,
    generated_at: str,
    calculation: Dict[str, Any],
) -> bytes:
    buffer = BytesIO()
    c = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4
    y = height - 22 * mm

    def line(text: str, font: str = "Helvetica", size: int = 9.5, step: float = 5.0):
        nonlocal y
        if y < 22 * mm:
            c.showPage()
            y = height - 22 * mm
        c.setFont(font, size)
        c.drawString(18 * mm, y, text[:115])
        y -= step * mm

    line("Tax Saving Assistant — Financial Tax Report", "Helvetica-Bold", 16, 7)
    line(report_title, "Helvetica-Bold", 11.5, 5.5)
    line(
        f"Taxpayer: {user_name} ({user_email}) | {calculation.get('financialYear')} ({calculation.get('assessmentYear', '')}) | {generated_at}",
        "Helvetica",
        8.5,
        7,
    )

    old_r = calculation["oldRegime"]
    new_r = calculation["newRegime"]
    summary = calculation["incomeSummary"]

    line("1. Executive Summary", "Helvetica-Bold", 11.5, 5.5)
    line(f"Recommended Regime: {calculation['recommendedRegime'].upper()} | Potential Savings: Rs. {calculation['taxSavings']:,}")
    line(f"Annual Gross Income: Rs. {summary['totalGrossIncome']:,}")
    line(f"Old Regime Final Liability: Rs. {old_r['finalTaxLiability']:,} (Effective {old_r['effectiveTaxRate']}%)")
    line(f"New Regime Final Liability: Rs. {new_r['finalTaxLiability']:,} (Effective {new_r['effectiveTaxRate']}%)")
    y -= 3 * mm

    line("2. Income Breakdown", "Helvetica-Bold", 11.5, 5.5)
    line(f"Gross Salary: Rs. {summary['salaryGross']:,} | Business Net Profit: Rs. {summary['businessNetProfit']:,}")
    line(f"House Property (Old/New): Rs. {summary['housePropertyOld']:,} / Rs. {summary['housePropertyNew']:,}")
    line(f"Capital Gains: Rs. {summary['capitalGainsTotal']:,} | Other Income: Rs. {summary['otherIncomeTotal']:,}")
    y -= 3 * mm

    line("3. Old vs New Regime Comparison", "Helvetica-Bold", 11.5, 5.5)
    line(f"Exemptions (HRA+LTA): Old Rs. {old_r['exemptionsTotal']:,} | New Rs. {new_r['exemptionsTotal']:,}")
    line(f"Chapter VI-A Deductions: Old Rs. {old_r['deductionsTotal']:,} | New Rs. {new_r['deductionsTotal']:,}")
    line(f"Taxable Income: Old Rs. {old_r['totalTaxableIncome']:,} | New Rs. {new_r['totalTaxableIncome']:,}")
    line(f"Rebate / Marginal Relief: Old Rs. {old_r['rebate87A']:,} | New Rs. {new_r['rebate87A'] + new_r['marginalRelief87A']:,}")
    line(f"Surcharge + 4% Cess: Old Rs. {old_r['surcharge'] + old_r['cess']:,} | New Rs. {new_r['surcharge'] + new_r['cess']:,}")
    y -= 3 * mm

    line("4. Optimisation Insights", "Helvetica-Bold", 11.5, 5.5)
    for opp in calculation.get("optimisationOpportunities", []):
        line(f"- {opp['section']}: Claimed Rs. {opp['currentClaimed']:,} / Limit Rs. {opp['statutoryLimit']:,} (Remaining Rs. {opp['remainingHeadroom']:,})")
    y -= 3 * mm

    if calculation.get("unsupportedCategories"):
        line("5. Unsupported Categories Flagged", "Helvetica-Bold", 11.5, 5.5)
        for u in calculation["unsupportedCategories"]:
            line(f"- {u['category']} (Rs. {u['amount']:,}): {u['guidance']}")
        y -= 3 * mm

    line("Assumptions & Disclaimer", "Helvetica-Bold", 10.5, 5)
    for a in calculation.get("assumptions", []):
        line(f"- {a}", "Helvetica", 8.5, 4.5)
    line(calculation.get("disclaimer", "For educational and planning purposes only."), "Helvetica-Oblique", 8.5, 5)

    c.save()
    return buffer.getvalue()
