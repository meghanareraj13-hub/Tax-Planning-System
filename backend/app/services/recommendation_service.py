from __future__ import annotations

from typing import Any, Dict, List, Optional


def build_recommendation_analysis(
    calc_input: Dict[str, Any],
    calculation: Dict[str, Any],
) -> Dict[str, Any]:
    """
    Deterministic Tax Recommendation Engine (Subtask 2.3.1).
    Uses verified statutory rules and actual computed tax results — never recommends
    ineligible deductions and explicitly flags missing information & assumptions.
    """
    old_r = calculation["oldRegime"]
    new_r = calculation["newRegime"]
    recommended = calculation["recommendedRegime"]
    savings = calculation["taxSavings"]
    fy = calculation["financialYear"]
    salaried = calc_input.get("employmentType") in ("salaried", "pensioner")

    opportunities = calculation.get("optimisationOpportunities", [])
    actionable_opportunities: List[Dict[str, Any]] = []
    for opp in opportunities:
        rem = opp.get("remainingHeadroom", 0)
        app_regimes = opp.get("applicableRegimes", [])
        # Do not recommend Old-only deductions if user has zero tax in Old Regime
        if rem <= 0:
            continue
        if recommended == "new" and app_regimes == ["old"] and new_r["finalTaxLiability"] == 0:
            continue
        if app_regimes == ["old"] and old_r["finalTaxLiability"] == 0:
            continue
        actionable_opportunities.append(opp)

    missing_info: List[str] = []
    if salaried and calc_input.get("grossSalary", 0) > 0:
        if calc_input.get("basicPlusDa", 0) == 0:
            missing_info.append(
                "Basic Salary + DA was not entered (estimated at 50% of Gross Salary for HRA & 80CCD(2) limits)."
            )
        if calc_input.get("hraReceived", 0) > 0 and calc_input.get("rentPaid", 0) == 0:
            missing_info.append(
                "HRA received is recorded, but annual Rent Paid is ₹0; enter actual rent paid if living in rented accommodation."
            )
    if calc_input.get("sec80DParents", 0) > 0 and not calc_input.get("parentsSenior", False):
        missing_info.append(
            "Verify whether parents are aged 60+ (Senior Citizens qualify for ₹50,000 Section 80D limit instead of ₹25,000)."
        )
    if calc_input.get("savingsInterest", 0) > 0 and calc_input.get("sec80TT", 0) == 0 and calc_input.get("sec80TTA", 0) == 0 and calc_input.get("sec80TTB", 0) == 0:
        sec_name = "80TTA" if calc_input.get("ageGroup", "below60") == "below60" else "80TTB"
        missing_info.append(
            f"You declared ₹{calc_input['savingsInterest']:,} savings interest without claiming Section {sec_name} in Old Regime."
        )

    reasons: List[str] = [calculation.get("comparisonNarrative", "")]
    if recommended == "new":
        if new_r["rebate87A"] > 0 or new_r["marginalRelief87A"] > 0:
            reasons.append(
                f"Section 87A rebate/marginal relief reduces your New Regime tax by ₹{new_r['rebate87A'] + new_r['marginalRelief87A']:,}."
            )
        if calculation.get("breakevenDeductionsForOld") is not None:
            reasons.append(
                f"Old Regime would require ~₹{calculation['breakevenDeductionsForOld']:,} in total eligible deductions and exemptions to break even with New Regime."
            )
    elif recommended == "old":
        reasons.append(
            f"Your eligible Old Regime exemptions (₹{old_r['exemptionsTotal']:,}) and Chapter VI-A deductions (₹{old_r['deductionsTotal']:,}) reduce taxable income below New Regime levels."
        )

    ineligible_notes = [
        {
            "section": item["section"],
            "reason": item.get("note", "Not eligible under selected regime or taxpayer profile."),
        }
        for item in (new_r.get("ineligibleDeductions") if recommended == "new" else old_r.get("ineligibleDeductions", [])) or []
    ]

    return {
        "financialYear": fy,
        "ruleVersion": calculation.get("ruleVersion"),
        "recommendedRegime": recommended,
        "recommendedRegimeLabel": (
            "Old Tax Regime" if recommended == "old" else ("New Tax Regime (u/s 115BAC)" if recommended == "new" else "Tie (Equal Liability)")
        ),
        "estimatedSavings": savings,
        "oldRegimeTax": old_r["finalTaxLiability"],
        "newRegimeTax": new_r["finalTaxLiability"],
        "reasons": [r for r in reasons if r],
        "unusedDeductionOpportunities": actionable_opportunities,
        "ineligibleDeductions": ineligible_notes,
        "missingInformation": missing_info,
        "assumptions": calculation.get("assumptions", []),
        "disclaimer": calculation.get("disclaimer"),
    }


def build_tax_summary(
    calc_input: Dict[str, Any],
    calculation: Dict[str, Any],
    *,
    ai_explanation: Optional[str] = None,
    calculation_id: Optional[int] = None,
    calculation_date: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Complete 12-item Structured Tax Summary (Subtask 2.3.2).
    """
    old_r = calculation["oldRegime"]
    new_r = calculation["newRegime"]
    recommendation = build_recommendation_analysis(calc_input, calculation)

    return {
        "calculationId": calculation_id,
        "calculationDate": calculation_date,
        "taxYear": calculation["financialYear"],
        "assessmentYear": calculation["assessmentYear"],
        "ruleVersion": calculation.get("ruleVersion"),
        "incomeBreakdown": calculation["incomeSummary"],
        "grossTotalIncome": calculation["incomeSummary"]["totalGrossIncome"],
        "deductionBreakdown": {
            "oldRegime": old_r["deductionBreakdown"],
            "newRegime": new_r["deductionBreakdown"],
        },
        "totalEligibleDeductions": {
            "oldRegime": old_r["deductionsTotal"] + old_r["exemptionsTotal"],
            "newRegime": new_r["deductionsTotal"],
        },
        "oldRegimeTaxableIncome": old_r["totalTaxableIncome"],
        "newRegimeTaxableIncome": new_r["totalTaxableIncome"],
        "oldRegimeTaxLiability": old_r["finalTaxLiability"],
        "newRegimeTaxLiability": new_r["finalTaxLiability"],
        "recommendedTaxRegime": calculation["recommendedRegime"],
        "estimatedPotentialSavings": calculation["taxSavings"],
        "recommendationDetails": recommendation,
        "aiExplanation": ai_explanation,
        "assumptions": calculation.get("assumptions", []),
        "simplifiedEstimates": calculation.get("simplifiedEstimates", []),
        "unsupportedCategories": calculation.get("unsupportedCategories", []),
        "sourceReferences": calculation.get("sourceReferences", []),
        "disclaimer": calculation.get("disclaimer"),
    }
