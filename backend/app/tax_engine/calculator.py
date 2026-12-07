from __future__ import annotations
import math
from typing import Any, Callable, Dict, List, Optional, Tuple
from .rules import TAX_RULES_BY_FY


def _non_neg(value: Any) -> int:
    try:
        num = float(value or 0)
    except (TypeError, ValueError):
        return 0
    if not math.isfinite(num) or num < 0:
        return 0
    return round(num)


def normalize_tax_input(raw: Dict[str, Any]) -> Dict[str, Any]:
    fy = raw.get("financialYear")
    if fy not in ("FY 2024-25", "FY 2025-26"):
        fy = "FY 2025-26"
    age_group = raw.get("ageGroup")
    if age_group not in ("below60", "senior", "super_senior"):
        age_group = "below60"
    employment_type = raw.get("employmentType")
    if employment_type not in ("salaried", "self_employed", "business", "pensioner"):
        employment_type = "salaried"

    return {
        "financialYear": fy,
        "ageGroup": age_group,
        "employmentType": employment_type,
        "isMetro": bool(raw.get("isMetro", False)),
        "isGovtEmployee": bool(raw.get("isGovtEmployee", False)),
        "grossSalary": _non_neg(raw.get("grossSalary")),
        "basicPlusDa": _non_neg(raw.get("basicPlusDa")),
        "hraReceived": _non_neg(raw.get("hraReceived")),
        "rentPaid": _non_neg(raw.get("rentPaid")),
        "ltaClaimed": _non_neg(raw.get("ltaClaimed")),
        "professionalTax": _non_neg(raw.get("professionalTax")),
        "selfOccupiedLoanInterest": _non_neg(raw.get("selfOccupiedLoanInterest")),
        "rentalIncome": _non_neg(raw.get("rentalIncome")),
        "municipalTaxesPaid": _non_neg(raw.get("municipalTaxesPaid")),
        "letOutLoanInterest": _non_neg(raw.get("letOutLoanInterest")),
        "businessNetProfit": _non_neg(raw.get("businessNetProfit")),
        "stcg111A": _non_neg(raw.get("stcg111A")),
        "ltcg112A": _non_neg(raw.get("ltcg112A")),
        "otherStcg": _non_neg(raw.get("otherStcg")),
        "savingsInterest": _non_neg(raw.get("savingsInterest")),
        "fdOtherInterest": _non_neg(raw.get("fdOtherInterest")),
        "dividendIncome": _non_neg(raw.get("dividendIncome")),
        "unsupportedIncomeAmount": _non_neg(raw.get("unsupportedIncomeAmount")),
        "unsupportedIncomeCategory": str(raw.get("unsupportedIncomeCategory") or "").strip(),
        "sec80C": _non_neg(raw.get("sec80C")),
        "sec80CCD1B": _non_neg(raw.get("sec80CCD1B")),
        "sec80CCD2": _non_neg(raw.get("sec80CCD2")),
        "sec80DSelf": _non_neg(raw.get("sec80DSelf")),
        "sec80DParents": _non_neg(raw.get("sec80DParents")),
        "parentsSenior": bool(raw.get("parentsSenior", False)),
        "sec80E": _non_neg(raw.get("sec80E")),
        "sec80G": _non_neg(raw.get("sec80G")),
        "sec80TT": _non_neg(raw.get("sec80TT")),
    }


def compute_hra_exemption(inp: Dict[str, Any]) -> int:
    if inp["grossSalary"] <= 0 or inp["hraReceived"] <= 0 or inp["rentPaid"] <= 0:
        return 0
    effective_basic = inp["basicPlusDa"] if inp["basicPlusDa"] > 0 else inp["grossSalary"] * 0.5
    metro_factor = 0.5 if inp["isMetro"] else 0.4
    rent_excess = max(0.0, inp["rentPaid"] - 0.1 * effective_basic)
    salary_cap = metro_factor * effective_basic
    return round(max(0.0, min(inp["hraReceived"], rent_excess, salary_cap)))


def _compute_slabs(taxable_income: int, slabs: List[Tuple[int, Optional[int], float, str]]) -> Tuple[List[Dict[str, Any]], int]:
    rows = []
    total = 0
    for low, high, rate, label in slabs:
        upper = high if high is not None else float("inf")
        taxable_in_slab = max(0, min(taxable_income, upper) - low)
        tax_amount = round(taxable_in_slab * rate)
        rows.append(
            {
                "rangeLabel": label,
                "ratePercent": round(rate * 100),
                "taxableInSlab": int(taxable_in_slab),
                "taxAmount": int(tax_amount),
            }
        )
        total += tax_amount
    return rows, total


def _compute_surcharge(
    total_taxable_income: int,
    normal_tax_after_rebate: int,
    special_cap_gains_tax: int,
    surcharge_slabs: List[Tuple[int, Optional[int], float]],
    base_tax_fn: Callable[[int], int],
) -> Tuple[int, int]:
    total_base_tax = normal_tax_after_rebate + special_cap_gains_tax
    if total_base_tax <= 0 or total_taxable_income <= 5000000:
        return 0, 0

    applicable_rate = 0.0
    active_threshold = 0
    prev_rate = 0.0

    for idx, (low, high, rate) in enumerate(surcharge_slabs):
        upper = high if high is not None else float("inf")
        if low < total_taxable_income <= upper:
            applicable_rate = rate
            active_threshold = low
            prev_rate = surcharge_slabs[idx - 1][2] if idx > 0 else 0.0
            break

    raw_surcharge = round(
        normal_tax_after_rebate * applicable_rate + special_cap_gains_tax * min(applicable_rate, 0.15)
    )

    if active_threshold > 0:
        tax_at_threshold = base_tax_fn(active_threshold)
        surcharge_at_threshold = round(tax_at_threshold * prev_rate)
        max_payable = tax_at_threshold + surcharge_at_threshold + (total_taxable_income - active_threshold)
        actual_payable = total_base_tax + raw_surcharge
        if actual_payable > max_payable:
            relief = actual_payable - max_payable
            return max(0, raw_surcharge - relief), relief

    return raw_surcharge, 0


def compute_old_regime(inp: Dict[str, Any]) -> Dict[str, Any]:
    rules = TAX_RULES_BY_FY[inp["financialYear"]]
    old_rules = rules["old_regime"]
    salaried = inp["employmentType"] in ("salaried", "pensioner")

    hra_exemption = compute_hra_exemption(inp) if salaried else 0
    lta_exemption = min(inp["ltaClaimed"], max(0, inp["grossSalary"] - hra_exemption)) if salaried else 0
    rem_salary = max(0, inp["grossSalary"] - hra_exemption - lta_exemption)
    standard_deduction = min(rem_salary, old_rules["standard_deduction"]) if salaried else 0
    prof_tax = (
        min(inp["professionalTax"], old_rules["professional_tax_cap"], max(0, rem_salary - standard_deduction))
        if salaried
        else 0
    )
    net_salary = max(0, rem_salary - standard_deduction - prof_tax)

    self_occupied_loss = -min(inp["selfOccupiedLoanInterest"], old_rules["self_occupied_hp_interest_cap"])
    let_out_net = 0
    if inp["rentalIncome"] > 0 or inp["letOutLoanInterest"] > 0:
        nav = max(0, inp["rentalIncome"] - inp["municipalTaxesPaid"])
        let_out_net = nav - round(nav * 0.30) - inp["letOutLoanInterest"]

    combined_hp = let_out_net + self_occupied_loss
    hp_net = -min(abs(combined_hp), old_rules["hp_loss_setoff_cap"]) if combined_hp < 0 else combined_hp

    other_income = inp["savingsInterest"] + inp["fdOtherInterest"] + inp["dividendIncome"]
    normal_gti = max(0, net_salary + hp_net + inp["businessNetProfit"] + inp["otherStcg"] + other_income)
    special_cg = inp["stcg111A"] + inp["ltcg112A"]
    gti = normal_gti + special_cg

    caps = old_rules["deduction_caps"]
    effective_basic = inp["basicPlusDa"] if inp["basicPlusDa"] > 0 else inp["grossSalary"] * 0.5
    nps_pct = 0.14 if inp["isGovtEmployee"] else 0.10
    nps_cap = round(effective_basic * nps_pct)
    self_d_cap = caps["sec_80d_self_below60"] if inp["ageGroup"] == "below60" else caps["sec_80d_self_senior"]
    parents_d_cap = caps["sec_80d_parents_senior"] if inp["parentsSenior"] else caps["sec_80d_parents_below60"]
    tt_cap = caps["sec_80tta"] if inp["ageGroup"] == "below60" else caps["sec_80ttb"]
    tt_base = inp["savingsInterest"] if inp["ageGroup"] == "below60" else (inp["savingsInterest"] + inp["fdOtherInterest"])

    deduction_breakdown = [
        {"section": "80C", "claimed": inp["sec80C"], "allowed": min(inp["sec80C"], caps["sec_80c"]), "limit": caps["sec_80c"], "eligible": True},
        {"section": "80CCD(1B)", "claimed": inp["sec80CCD1B"], "allowed": min(inp["sec80CCD1B"], caps["sec_80ccd_1b"]), "limit": caps["sec_80ccd_1b"], "eligible": True},
        {"section": "80CCD(2)", "claimed": inp["sec80CCD2"], "allowed": min(inp["sec80CCD2"], nps_cap) if salaried else 0, "limit": nps_cap if salaried else 0, "eligible": salaried},
        {"section": "80D", "claimed": inp["sec80DSelf"] + inp["sec80DParents"], "allowed": min(inp["sec80DSelf"], self_d_cap) + min(inp["sec80DParents"], parents_d_cap), "limit": self_d_cap + parents_d_cap, "eligible": True},
        {"section": "80E", "claimed": inp["sec80E"], "allowed": inp["sec80E"], "limit": None, "eligible": True},
        {"section": "80G", "claimed": inp["sec80G"], "allowed": min(inp["sec80G"], round(normal_gti * 0.10)), "limit": round(normal_gti * 0.10), "eligible": True},
        {"section": "80TTA" if inp["ageGroup"] == "below60" else "80TTB", "claimed": inp["sec80TT"], "allowed": min(inp["sec80TT"], tt_cap, tt_base), "limit": tt_cap, "eligible": True},
    ]

    deductions_total = min(sum(d["allowed"] for d in deduction_breakdown), normal_gti)
    normal_taxable = max(0, normal_gti - deductions_total)
    total_taxable = normal_taxable + special_cg

    slabs = old_rules["slabs_by_age"][inp["ageGroup"]]
    slab_rows, slab_tax = _compute_slabs(normal_taxable, slabs)

    rebate = min(slab_tax, old_rules["rebate_87a_max"]) if normal_taxable <= old_rules["rebate_87a_threshold"] else 0
    normal_tax_after_rebate = max(0, slab_tax - rebate)

    cg_rules = rules["capital_gains"]
    special_cg_tax = round(inp["stcg111A"] * cg_rules["stcg_111a_rate"]) + round(
        max(0, inp["ltcg112A"] - cg_rules["ltcg_112a_exemption"]) * cg_rules["ltcg_112a_rate"]
    )

    surcharge, surcharge_relief = _compute_surcharge(
        total_taxable,
        normal_tax_after_rebate,
        special_cg_tax,
        old_rules["surcharge_slabs"],
        lambda inc: _compute_slabs(max(0, inc - special_cg), slabs)[1] + special_cg_tax,
    )

    tax_plus_surcharge = normal_tax_after_rebate + special_cg_tax + surcharge
    cess = round(tax_plus_surcharge * rules["cess_rate"])
    final_tax = tax_plus_surcharge + cess
    gross_income = inp["grossSalary"] + max(0, let_out_net) + inp["businessNetProfit"] + inp["otherStcg"] + special_cg + other_income

    return {
        "regime": "old",
        "regimeLabel": "Old Tax Regime",
        "grossIncome": gross_income,
        "exemptionsTotal": hra_exemption + lta_exemption,
        "standardDeduction": standard_deduction,
        "hraExemption": hra_exemption,
        "ltaExemption": lta_exemption,
        "professionalTaxDeduction": prof_tax,
        "housePropertyNet": hp_net,
        "grossTotalIncome": gti,
        "normalGrossTotalIncome": normal_gti,
        "deductionsTotal": deductions_total,
        "deductionBreakdown": deduction_breakdown,
        "normalTaxableIncome": normal_taxable,
        "specialRateCapitalGains": special_cg,
        "totalTaxableIncome": total_taxable,
        "slabBreakdown": slab_rows,
        "slabTaxBeforeRebate": slab_tax,
        "rebate87A": rebate,
        "marginalRelief87A": 0,
        "normalTaxAfterRebate": normal_tax_after_rebate,
        "specialRateCapGainsTax": special_cg_tax,
        "surcharge": surcharge,
        "surchargeMarginalRelief": surcharge_relief,
        "cess": cess,
        "finalTaxLiability": final_tax,
        "effectiveTaxRate": round((final_tax / gross_income) * 100, 2) if gross_income > 0 else 0.0,
    }


def compute_new_regime(inp: Dict[str, Any]) -> Dict[str, Any]:
    rules = TAX_RULES_BY_FY[inp["financialYear"]]
    new_rules = rules["new_regime"]
    salaried = inp["employmentType"] in ("salaried", "pensioner")

    standard_deduction = min(inp["grossSalary"], new_rules["standard_deduction"]) if salaried else 0
    net_salary = max(0, inp["grossSalary"] - standard_deduction)

    let_out_net = 0
    if inp["rentalIncome"] > 0 or inp["letOutLoanInterest"] > 0:
        nav = max(0, inp["rentalIncome"] - inp["municipalTaxesPaid"])
        let_out_net = max(0, nav - round(nav * 0.30) - inp["letOutLoanInterest"])

    other_income = inp["savingsInterest"] + inp["fdOtherInterest"] + inp["dividendIncome"]
    normal_gti = max(0, net_salary + let_out_net + inp["businessNetProfit"] + inp["otherStcg"] + other_income)
    special_cg = inp["stcg111A"] + inp["ltcg112A"]
    gti = normal_gti + special_cg

    effective_basic = inp["basicPlusDa"] if inp["basicPlusDa"] > 0 else inp["grossSalary"] * 0.5
    nps_cap = round(effective_basic * new_rules["employer_nps_cap_percent"])
    allowed_80ccd2 = min(inp["sec80CCD2"], nps_cap) if salaried else 0

    deductions_total = min(allowed_80ccd2, normal_gti)
    normal_taxable = max(0, normal_gti - deductions_total)
    total_taxable = normal_taxable + special_cg

    slab_rows, slab_tax = _compute_slabs(normal_taxable, new_rules["slabs"])

    rebate = 0
    marginal_relief_87a = 0
    normal_tax_after_rebate = slab_tax
    if normal_taxable <= new_rules["rebate_87a_threshold"]:
        rebate = min(slab_tax, new_rules["rebate_87a_max"])
        normal_tax_after_rebate = max(0, slab_tax - rebate)
    else:
        excess = normal_taxable - new_rules["rebate_87a_threshold"]
        if slab_tax > excess:
            marginal_relief_87a = slab_tax - excess
            normal_tax_after_rebate = excess

    cg_rules = rules["capital_gains"]
    special_cg_tax = round(inp["stcg111A"] * cg_rules["stcg_111a_rate"]) + round(
        max(0, inp["ltcg112A"] - cg_rules["ltcg_112a_exemption"]) * cg_rules["ltcg_112a_rate"]
    )

    surcharge, surcharge_relief = _compute_surcharge(
        total_taxable,
        normal_tax_after_rebate,
        special_cg_tax,
        new_rules["surcharge_slabs"],
        lambda inc: _compute_slabs(max(0, inc - special_cg), new_rules["slabs"])[1] + special_cg_tax,
    )

    tax_plus_surcharge = normal_tax_after_rebate + special_cg_tax + surcharge
    cess = round(tax_plus_surcharge * rules["cess_rate"])
    final_tax = tax_plus_surcharge + cess
    gross_income = inp["grossSalary"] + let_out_net + inp["businessNetProfit"] + inp["otherStcg"] + special_cg + other_income

    deduction_breakdown = [
        {"section": "80C", "label": "Section 80C", "claimed": inp["sec80C"], "allowed": 0, "limit": 0, "eligible": False, "note": "Not deductible under New Tax Regime (u/s 115BAC)."},
        {"section": "80CCD(1B)", "label": "Section 80CCD(1B) (Self NPS)", "claimed": inp["sec80CCD1B"], "allowed": 0, "limit": 0, "eligible": False, "note": "Not deductible under New Tax Regime."},
        {"section": "80CCD(2)", "label": "Section 80CCD(2) (Employer NPS Contribution)", "claimed": inp["sec80CCD2"], "allowed": allowed_80ccd2, "limit": nps_cap if salaried else 0, "eligible": salaried, "note": "Allowed up to 14% of Basic + DA under New Regime." if salaried else "Available only to salaried employees."},
        {"section": "80D", "label": "Section 80D (Health Insurance)", "claimed": inp["sec80DSelf"] + inp["sec80DParents"], "allowed": 0, "limit": 0, "eligible": False, "note": "Not deductible under New Tax Regime."},
        {"section": "80E", "label": "Section 80E (Education Loan Interest)", "claimed": inp["sec80E"], "allowed": 0, "limit": 0, "eligible": False, "note": "Not deductible under New Tax Regime."},
        {"section": "80G", "label": "Section 80G (Donations)", "claimed": inp["sec80G"], "allowed": 0, "limit": 0, "eligible": False, "note": "Not deductible under New Tax Regime."},
        {"section": "80TTA" if inp["ageGroup"] == "below60" else "80TTB", "label": "Section 80TTA / 80TTB", "claimed": inp["sec80TT"], "allowed": 0, "limit": 0, "eligible": False, "note": "Not deductible under New Tax Regime."},
    ]

    return {
        "regime": "new",
        "regimeLabel": "New Tax Regime (u/s 115BAC)",
        "grossIncome": gross_income,
        "exemptionsTotal": 0,
        "standardDeduction": standard_deduction,
        "hraExemption": 0,
        "ltaExemption": 0,
        "professionalTaxDeduction": 0,
        "housePropertyNet": let_out_net,
        "grossTotalIncome": gti,
        "normalGrossTotalIncome": normal_gti,
        "deductionsTotal": deductions_total,
        "deductionBreakdown": deduction_breakdown,
        "normalTaxableIncome": normal_taxable,
        "specialRateCapitalGains": special_cg,
        "totalTaxableIncome": total_taxable,
        "slabBreakdown": slab_rows,
        "slabTaxBeforeRebate": slab_tax,
        "rebate87A": rebate,
        "marginalRelief87A": marginal_relief_87a,
        "normalTaxAfterRebate": normal_tax_after_rebate,
        "specialRateCapGainsTax": special_cg_tax,
        "surcharge": surcharge,
        "surchargeMarginalRelief": surcharge_relief,
        "cess": cess,
        "finalTaxLiability": final_tax,
        "effectiveTaxRate": round((final_tax / gross_income) * 100, 2) if gross_income > 0 else 0.0,
    }


def build_optimisation_opportunities(inp: Dict[str, Any], old_res: Dict[str, Any], new_res: Dict[str, Any]) -> List[Dict[str, Any]]:
    rules = TAX_RULES_BY_FY[inp["financialYear"]]
    caps = rules["old_regime"]["deduction_caps"]
    opportunities: List[Dict[str, Any]] = []
    salaried = inp["employmentType"] in ("salaried", "pensioner")
    effective_basic = inp["basicPlusDa"] if inp["basicPlusDa"] > 0 else inp["grossSalary"] * 0.5

    def eval_impact(patch: Dict[str, Any]) -> Tuple[int, int]:
        updated = normalize_tax_input({**inp, **patch})
        next_old = compute_old_regime(updated)
        next_new = compute_new_regime(updated)
        return (
            max(0, old_res["finalTaxLiability"] - next_old["finalTaxLiability"]),
            max(0, new_res["finalTaxLiability"] - next_new["finalTaxLiability"]),
        )

    rem_80c = max(0, caps["sec_80c"] - inp["sec80C"])
    if rem_80c > 0 or inp["sec80C"] > 0:
        s_old, _ = eval_impact({"sec80C": caps["sec_80c"]}) if rem_80c > 0 else (0, 0)
        opportunities.append({
            "section": "Section 80C",
            "title": "EPF / PPF / ELSS / Term Insurance",
            "currentClaimed": min(inp["sec80C"], caps["sec_80c"]),
            "statutoryLimit": caps["sec_80c"],
            "remainingHeadroom": rem_80c,
            "estimatedTaxSavingsOld": s_old,
            "estimatedTaxSavingsNew": 0,
            "applicableRegimes": ["old"],
            "recommendation": f"₹{rem_80c:,} remaining under the ₹1,50,000 Old Regime cap." if rem_80c > 0 else "Section 80C limit is fully utilised.",
            "suitabilityNote": "Only allocate if it matches your liquidity horizon and emergency fund goals—never lock funds solely for tax savings.",
        })

    rem_1b = max(0, caps["sec_80ccd_1b"] - inp["sec80CCD1B"])
    s_old_1b, _ = eval_impact({"sec80CCD1B": caps["sec_80ccd_1b"]}) if rem_1b > 0 else (0, 0)
    opportunities.append({
        "section": "Section 80CCD(1B)",
        "title": "Additional NPS Tier-I Contribution",
        "currentClaimed": min(inp["sec80CCD1B"], caps["sec_80ccd_1b"]),
        "statutoryLimit": caps["sec_80ccd_1b"],
        "remainingHeadroom": rem_1b,
        "estimatedTaxSavingsOld": s_old_1b,
        "estimatedTaxSavingsNew": 0,
        "applicableRegimes": ["old"],
        "recommendation": f"₹{rem_1b:,} additional NPS deduction available in Old Regime." if rem_1b > 0 else "Section 80CCD(1B) limit is fully utilised.",
        "suitabilityNote": "NPS funds are locked until age 60 with partial annuity rules at exit.",
    })

    if salaried and inp["grossSalary"] > 0:
        new_lim = round(effective_basic * rules["new_regime"]["employer_nps_cap_percent"])
        rem_2 = max(0, new_lim - inp["sec80CCD2"])
        s_old_2, s_new_2 = eval_impact({"sec80CCD2": new_lim}) if rem_2 > 0 else (0, 0)
        opportunities.append({
            "section": "Section 80CCD(2)",
            "title": "Employer NPS Contribution (Both Regimes)",
            "currentClaimed": min(inp["sec80CCD2"], new_lim),
            "statutoryLimit": new_lim,
            "remainingHeadroom": rem_2,
            "estimatedTaxSavingsOld": s_old_2,
            "estimatedTaxSavingsNew": s_new_2,
            "applicableRegimes": ["old", "new"],
            "recommendation": f"Up to ₹{rem_2:,} headroom via employer payroll restructuring." if rem_2 > 0 else "Employer NPS cap is fully utilised.",
            "suitabilityNote": "Requires employer participation in Corporate NPS.",
        })

    self_cap = caps["sec_80d_self_below60"] if inp["ageGroup"] == "below60" else caps["sec_80d_self_senior"]
    parents_cap = caps["sec_80d_parents_senior"] if inp["parentsSenior"] else caps["sec_80d_parents_below60"]
    tot_80d_cap = self_cap + parents_cap
    curr_80d = min(inp["sec80DSelf"], self_cap) + min(inp["sec80DParents"], parents_cap)
    rem_80d = max(0, tot_80d_cap - curr_80d)
    s_old_80d, _ = eval_impact({"sec80DSelf": self_cap, "sec80DParents": parents_cap}) if rem_80d > 0 else (0, 0)
    opportunities.append({
        "section": "Section 80D",
        "title": "Health Insurance Premiums (Self & Parents)",
        "currentClaimed": curr_80d,
        "statutoryLimit": tot_80d_cap,
        "remainingHeadroom": rem_80d,
        "estimatedTaxSavingsOld": s_old_80d,
        "estimatedTaxSavingsNew": 0,
        "applicableRegimes": ["old"],
        "recommendation": f"₹{rem_80d:,} eligible headroom across self and parents." if rem_80d > 0 else "Section 80D health insurance limit is fully utilised.",
        "suitabilityNote": "Prioritise medical coverage for family risk protection rather than tax deduction alone.",
    })

    return opportunities


def calculate_taxes(raw_input: Dict[str, Any]) -> Dict[str, Any]:
    inp = normalize_tax_input(raw_input)
    rules = TAX_RULES_BY_FY[inp["financialYear"]]
    old_res = compute_old_regime(inp)
    new_res = compute_new_regime(inp)

    diff = old_res["finalTaxLiability"] - new_res["finalTaxLiability"]
    recommended = "new" if diff > 0 else ("old" if diff < 0 else "tie")
    tax_savings = abs(diff)

    breakeven: Optional[int] = None
    if recommended == "new" and old_res["normalTaxableIncome"] > 0:
        low, high = 0, old_res["normalTaxableIncome"]
        for _ in range(24):
            mid = round((low + high) / 2)
            test_old = compute_old_regime({**inp, "sec80E": inp["sec80E"] + mid})
            if test_old["finalTaxLiability"] <= new_res["finalTaxLiability"]:
                high = mid
            else:
                low = mid + 1
        if compute_old_regime({**inp, "sec80E": inp["sec80E"] + high})["finalTaxLiability"] <= new_res["finalTaxLiability"]:
            breakeven = old_res["deductionsTotal"] + old_res["exemptionsTotal"] + high

    if recommended == "new":
        narrative = (
            f"For {inp['financialYear']}, the New Tax Regime saves ₹{tax_savings:,} compared to the Old Regime "
            f"because lower slab rates and the Section 87A rebate threshold outweigh your current Old Regime deductions."
        )
    elif recommended == "old":
        narrative = (
            f"For {inp['financialYear']}, the Old Tax Regime saves ₹{tax_savings:,} because your eligible exemptions "
            f"and Chapter VI-A deductions reduce taxable income enough to outperform New Regime slab rates."
        )
    else:
        narrative = f"Both regimes produce an identical estimated tax liability of ₹{old_res['finalTaxLiability']:,} for {inp['financialYear']}."

    simplified = []
    if inp["businessNetProfit"] > 0:
        simplified.append(f"Business/Professional Income (₹{inp['businessNetProfit']:,}) is treated as net taxable profit directly.")
    if inp["stcg111A"] > 0 or inp["ltcg112A"] > 0:
        simplified.append("Capital Gains use uniform post-July 2024 rates (20% u/s 111A, 12.5% u/s 112A above ₹1,25,000).")
    if inp["sec80G"] > 0:
        simplified.append("Section 80G donations are capped conservatively at 10% of normal Gross Total Income.")
    if not simplified:
        simplified.append("No special simplified-estimate categories (Capital Gains, Business P&L, or 80G) are active.")

    unsupported = []
    if inp["unsupportedIncomeAmount"] > 0:
        unsupported.append(
            {
                "category": inp["unsupportedIncomeCategory"] or "Special / Unsupported Income Category",
                "amount": inp["unsupportedIncomeAmount"],
                "guidance": "Excluded from automated slab calculation. Requires manual ITR schedule review with a Chartered Accountant.",
            }
        )

    return {
        "financialYear": inp["financialYear"],
        "assessmentYear": rules["assessment_year"],
        "incomeSummary": {
            "salaryGross": inp["grossSalary"],
            "housePropertyOld": old_res["housePropertyNet"],
            "housePropertyNew": new_res["housePropertyNet"],
            "businessNetProfit": inp["businessNetProfit"],
            "capitalGainsTotal": inp["stcg111A"] + inp["ltcg112A"] + inp["otherStcg"],
            "otherIncomeTotal": inp["savingsInterest"] + inp["fdOtherInterest"] + inp["dividendIncome"],
            "totalGrossIncome": old_res["grossIncome"],
        },
        "oldRegime": old_res,
        "newRegime": new_res,
        "recommendedRegime": recommended,
        "taxSavings": tax_savings,
        "breakevenDeductionsForOld": breakeven,
        "comparisonNarrative": narrative,
        "optimisationOpportunities": build_optimisation_opportunities(inp, old_res, new_res),
        "supportedItems": [
            f"Salary slabs, Standard Deduction (₹{rules['old_regime']['standard_deduction']:,} Old / ₹{rules['new_regime']['standard_deduction']:,} New), HRA u/s 10(13A), LTA u/s 10(5)",
            "House Property income (Self-occupied u/s 24(b) & Let-out NAV less 30% u/s 24(a))",
            "Chapter VI-A deductions (80C, 80CCD(1B), 80CCD(2), 80D, 80E, 80TTA/80TTB)",
            "Section 87A Rebate, Marginal Relief, Surcharge, and 4% Health & Education Cess",
        ],
        "simplifiedEstimates": simplified,
        "unsupportedCategories": unsupported,
        "assumptions": [
            f"Resident Individual status assumed for {inp['financialYear']} ({rules['assessment_year']}).",
            "Section 87A rebate is excluded from special-rate Capital Gains (u/s 111A / 112A).",
        ],
        "disclaimer": "Estimates are based on deterministic Indian Income Tax provisions for educational and planning purposes.",
    }
