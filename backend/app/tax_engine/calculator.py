
from __future__ import annotations

from decimal import Decimal
from typing import Any, Callable, Dict, List, Optional, Tuple

from app.tax_engine.deductions import (
    compute_hra_exemption,
    dec,
    evaluate_deductions,
    round_inr,
)
from app.tax_engine.rules import get_rules_for_fy


def _num(val: Any) -> int:
    try:
        parsed = float(val or 0)
        return max(0, round_inr(Decimal(str(parsed))))
    except (TypeError, ValueError):
        return 0


def normalize_tax_input(raw: Dict[str, Any]) -> Dict[str, Any]:
    fy = raw.get("financialYear")
    if fy not in ("FY 2024-25", "FY 2025-26"):
        fy = "FY 2025-26"

    age = (
        raw.get("ageGroup")
        if raw.get("ageGroup") in ("below60", "senior", "super_senior")
        else "below60"
    )

    emp = (
        raw.get("employmentType")
        if raw.get("employmentType")
        in ("salaried", "self_employed", "business", "pensioner")
        else "salaried"
    )

    so_interest = (
        _num(raw.get("selfOccupiedLoanInterest"))
        or _num(raw.get("sec24b"))
    )

    return {
        "financialYear": fy,
        "ageGroup": age,
        "employmentType": emp,
        "isMetro": bool(raw.get("isMetro", False)),
        "isGovtEmployee": bool(raw.get("isGovtEmployee", False)),
        "grossSalary": _num(raw.get("grossSalary")),
        "basicPlusDa": _num(raw.get("basicPlusDa")),
        "hraReceived": _num(raw.get("hraReceived")),
        "rentPaid": _num(raw.get("rentPaid")),
        "ltaClaimed": _num(raw.get("ltaClaimed")),
        "professionalTax": _num(raw.get("professionalTax")),
        "selfOccupiedLoanInterest": so_interest,
        "rentalIncome": _num(raw.get("rentalIncome")),
        "municipalTaxesPaid": _num(raw.get("municipalTaxesPaid")),
        "letOutLoanInterest": _num(raw.get("letOutLoanInterest")),
        "businessNetProfit": _num(raw.get("businessNetProfit")),
        "stcg111A": _num(raw.get("stcg111A")),
        "ltcg112A": _num(raw.get("ltcg112A")),
        "otherStcg": _num(raw.get("otherStcg")),
        "savingsInterest": _num(raw.get("savingsInterest")),
        "fdOtherInterest": _num(raw.get("fdOtherInterest")),
        "dividendIncome": _num(raw.get("dividendIncome")),
        "unsupportedIncomeAmount": _num(raw.get("unsupportedIncomeAmount")),
        "unsupportedIncomeCategory": str(
            raw.get("unsupportedIncomeCategory") or ""
        ).strip()[:120],
        "sec80C": _num(raw.get("sec80C")),
        "sec80CCD1B": _num(raw.get("sec80CCD1B")),
        "sec80CCD2": _num(raw.get("sec80CCD2")),
        "sec80DSelf": _num(raw.get("sec80DSelf")),
        "sec80DParents": _num(raw.get("sec80DParents")),
        "parentsSenior": bool(raw.get("parentsSenior", False)),
        "sec80E": _num(raw.get("sec80E")),
        "sec80G": _num(raw.get("sec80G")),
        "sec80TT": _num(raw.get("sec80TT")),
        "sec80TTA": _num(raw.get("sec80TTA")),
        "sec80TTB": _num(raw.get("sec80TTB")),
        "otherDeductions": _num(raw.get("otherDeductions")),
    }


def _compute_slabs(
    taxable_income: int,
    slabs: List[Tuple[int, Optional[int], float, str]],
) -> Tuple[List[Dict[str, Any]], int]:
    rows: List[Dict[str, Any]] = []
    total = 0
    inc_dec = dec(taxable_income)

    for low, high, rate, label in slabs:
        low_dec = dec(low)
        upper_dec = dec(high) if high is not None else inc_dec
        bounded = min(inc_dec, upper_dec) if high is not None else inc_dec
        taxable_in_slab = max(Decimal("0"), bounded - low_dec)
        rate_dec = Decimal(str(rate))
        tax_amount = round_inr(taxable_in_slab * rate_dec)

        rows.append(
            {
                "rangeLabel": label,
                "ratePercent": round_inr(rate_dec * Decimal("100")),
                "taxableInSlab": int(taxable_in_slab),
                "taxAmount": tax_amount,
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

    applicable_rate = Decimal("0")
    active_threshold = 0
    prev_rate = Decimal("0")

    for idx, (low, high, rate) in enumerate(surcharge_slabs):
        upper = high if high is not None else float("inf")

        if low < total_taxable_income <= upper:
            applicable_rate = Decimal(str(rate))
            active_threshold = low
            prev_rate = (
                Decimal(str(surcharge_slabs[idx - 1][2]))
                if idx > 0
                else Decimal("0")
            )
            break

    cg_surcharge_rate = min(applicable_rate, Decimal("0.15"))

    raw_surcharge = round_inr(
        dec(normal_tax_after_rebate) * applicable_rate
        + dec(special_cap_gains_tax) * cg_surcharge_rate
    )

    if active_threshold > 0:
        tax_at_threshold = base_tax_fn(active_threshold)
        surcharge_at_threshold = round_inr(
            dec(tax_at_threshold) * prev_rate
        )

        max_payable = (
            tax_at_threshold
            + surcharge_at_threshold
            + (total_taxable_income - active_threshold)
        )

        actual_payable = total_base_tax + raw_surcharge

        if actual_payable > max_payable:
            relief = actual_payable - max_payable
            return max(0, raw_surcharge - relief), relief

    return raw_surcharge, 0


def compute_old_regime(inp: Dict[str, Any]) -> Dict[str, Any]:
    rules = get_rules_for_fy(inp["financialYear"])
    old_rules = rules["old_regime"]
    salaried = inp["employmentType"] in ("salaried", "pensioner")

    hra_exemption = compute_hra_exemption(inp) if salaried else 0

    lta_exemption = (
        min(
            inp["ltaClaimed"],
            max(0, inp["grossSalary"] - hra_exemption),
        )
        if salaried
        else 0
    )

    rem_salary = max(
        0,
        inp["grossSalary"] - hra_exemption - lta_exemption,
    )

    standard_deduction = (
        min(rem_salary, old_rules["standard_deduction"])
        if salaried
        else 0
    )

    prof_tax = (
        min(
            inp["professionalTax"],
            old_rules["professional_tax_cap"],
            max(0, rem_salary - standard_deduction),
        )
        if salaried
        else 0
    )

    # Salary deductions only. HRA and LTA exemptions are tracked separately.
    total_salary_reductions = standard_deduction + prof_tax

    net_salary = max(
        0,
        rem_salary - standard_deduction - prof_tax,
    )

    self_occupied_loss = -min(
        inp["selfOccupiedLoanInterest"],
        old_rules["self_occupied_hp_interest_cap"],
    )

    let_out_net = 0

    if inp["rentalIncome"] > 0 or inp["letOutLoanInterest"] > 0:
        nav = max(
            0,
            inp["rentalIncome"] - inp["municipalTaxesPaid"],
        )
        std_24a = round_inr(dec(nav) * Decimal("0.30"))
        let_out_net = nav - std_24a - inp["letOutLoanInterest"]

    combined_hp = let_out_net + self_occupied_loss

    hp_net = (
        -min(abs(combined_hp), old_rules["hp_loss_setoff_cap"])
        if combined_hp < 0
        else combined_hp
    )

    other_income = (
        inp["savingsInterest"]
        + inp["fdOtherInterest"]
        + inp["dividendIncome"]
    )

    normal_gti = max(
        0,
        net_salary
        + hp_net
        + inp["businessNetProfit"]
        + inp["otherStcg"]
        + other_income,
    )

    special_cg = inp["stcg111A"] + inp["ltcg112A"]
    gti = normal_gti + special_cg

    ded_eval = evaluate_deductions(
        inp,
        "old",
        normal_gti,
        hra_exemption=hra_exemption,
    )

    deduction_breakdown = ded_eval["deduction_breakdown"]
    deductions_total = ded_eval["chapter_via_total"]

    normal_taxable = max(0, normal_gti - deductions_total)
    total_taxable = normal_taxable + special_cg

    slabs = old_rules["slabs_by_age"][inp["ageGroup"]]
    slab_rows, slab_tax = _compute_slabs(normal_taxable, slabs)

    rebate = (
        min(slab_tax, old_rules["rebate_87a_max"])
        if normal_taxable <= old_rules["rebate_87a_threshold"]
        else 0
    )

    normal_tax_after_rebate = max(0, slab_tax - rebate)

    cg_rules = rules["capital_gains"]

    special_cg_tax = (
        round_inr(
            dec(inp["stcg111A"])
            * Decimal(str(cg_rules["stcg_111a_rate"]))
        )
        + round_inr(
            dec(
                max(
                    0,
                    inp["ltcg112A"] - cg_rules["ltcg_112a_exemption"],
                )
            )
            * Decimal(str(cg_rules["ltcg_112a_rate"]))
        )
    )

    surcharge, surcharge_relief = _compute_surcharge(
        total_taxable,
        normal_tax_after_rebate,
        special_cg_tax,
        old_rules["surcharge_slabs"],
        lambda inc: (
            _compute_slabs(max(0, inc - special_cg), slabs)[1]
            + special_cg_tax
        ),
    )

    tax_plus_surcharge = (
        normal_tax_after_rebate + special_cg_tax + surcharge
    )

    cess = round_inr(
        dec(tax_plus_surcharge) * Decimal(str(rules["cess_rate"]))
    )

    final_tax = tax_plus_surcharge + cess

    gross_income = (
        inp["grossSalary"]
        + max(0, let_out_net)
        + inp["businessNetProfit"]
        + inp["otherStcg"]
        + special_cg
        + other_income
    )

    eff_rate = (
        float(
            (
                dec(final_tax) / dec(gross_income) * Decimal("100")
            ).quantize(Decimal("0.01"))
        )
        if gross_income > 0
        else 0.0
    )

    return {
        "regime": "old",
        "regimeLabel": "Old Tax Regime",
        "grossIncome": gross_income,

        # HRA and LTA exemptions only.
        "exemptionsTotal": hra_exemption + lta_exemption,

        # Standard deduction and professional tax only.
        "totalSalaryReductions": total_salary_reductions,

        "standardDeduction": standard_deduction,
        "hraExemption": hra_exemption,
        "ltaExemption": lta_exemption,
        "professionalTaxDeduction": prof_tax,
        "housePropertyNet": hp_net,
        "grossTotalIncome": gti,
        "normalGrossTotalIncome": normal_gti,

        # Chapter VI-A deductions remain separate.
        "deductionsTotal": deductions_total,
        "deductionBreakdown": deduction_breakdown,
        "eligibleDeductions": ded_eval["eligible_deductions"],
        "ineligibleDeductions": ded_eval["ineligible_deductions"],
        "deductionWarnings": ded_eval["warnings"],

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
        "effectiveTaxRate": eff_rate,
    }


def compute_new_regime(inp: Dict[str, Any]) -> Dict[str, Any]:
    rules = get_rules_for_fy(inp["financialYear"])
    new_rules = rules["new_regime"]
    salaried = inp["employmentType"] in ("salaried", "pensioner")

    standard_deduction = (
        min(inp["grossSalary"], new_rules["standard_deduction"])
        if salaried
        else 0
    )

    # Standard deduction is the only salary reduction included here.
    total_salary_reductions = standard_deduction

    net_salary = max(
        0,
        inp["grossSalary"] - standard_deduction,
    )

    let_out_net = 0

    if inp["rentalIncome"] > 0 or inp["letOutLoanInterest"] > 0:
        nav = max(
            0,
            inp["rentalIncome"] - inp["municipalTaxesPaid"],
        )
        std_24a = round_inr(dec(nav) * Decimal("0.30"))
        let_out_net = max(
            0,
            nav - std_24a - inp["letOutLoanInterest"],
        )

    other_income = (
        inp["savingsInterest"]
        + inp["fdOtherInterest"]
        + inp["dividendIncome"]
    )

    normal_gti = max(
        0,
        net_salary
        + let_out_net
        + inp["businessNetProfit"]
        + inp["otherStcg"]
        + other_income,
    )

    special_cg = inp["stcg111A"] + inp["ltcg112A"]
    gti = normal_gti + special_cg

    ded_eval = evaluate_deductions(
        inp,
        "new",
        normal_gti,
        hra_exemption=0,
    )

    deduction_breakdown = ded_eval["deduction_breakdown"]
    deductions_total = ded_eval["chapter_via_total"]

    normal_taxable = max(0, normal_gti - deductions_total)
    total_taxable = normal_taxable + special_cg

    slab_rows, slab_tax = _compute_slabs(
        normal_taxable,
        new_rules["slabs"],
    )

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

    special_cg_tax = (
        round_inr(
            dec(inp["stcg111A"])
            * Decimal(str(cg_rules["stcg_111a_rate"]))
        )
        + round_inr(
            dec(
                max(
                    0,
                    inp["ltcg112A"] - cg_rules["ltcg_112a_exemption"],
                )
            )
            * Decimal(str(cg_rules["ltcg_112a_rate"]))
        )
    )

    surcharge, surcharge_relief = _compute_surcharge(
        total_taxable,
        normal_tax_after_rebate,
        special_cg_tax,
        new_rules["surcharge_slabs"],
        lambda inc: (
            _compute_slabs(
                max(0, inc - special_cg),
                new_rules["slabs"],
            )[1]
            + special_cg_tax
        ),
    )

    tax_plus_surcharge = (
        normal_tax_after_rebate + special_cg_tax + surcharge
    )

    cess = round_inr(
        dec(tax_plus_surcharge) * Decimal(str(rules["cess_rate"]))
    )

    final_tax = tax_plus_surcharge + cess

    gross_income = (
        inp["grossSalary"]
        + let_out_net
        + inp["businessNetProfit"]
        + inp["otherStcg"]
        + special_cg
        + other_income
    )

    eff_rate = (
        float(
            (
                dec(final_tax) / dec(gross_income) * Decimal("100")
            ).quantize(Decimal("0.01"))
        )
        if gross_income > 0
        else 0.0
    )

    return {
        "regime": "new",
        "regimeLabel": "New Tax Regime (u/s 115BAC)",
        "grossIncome": gross_income,
        "exemptionsTotal": 0,
        "totalSalaryReductions": total_salary_reductions,
        "standardDeduction": standard_deduction,
        "hraExemption": 0,
        "ltaExemption": 0,
        "professionalTaxDeduction": 0,
        "housePropertyNet": let_out_net,
        "grossTotalIncome": gti,
        "normalGrossTotalIncome": normal_gti,
        "deductionsTotal": deductions_total,
        "deductionBreakdown": deduction_breakdown,
        "eligibleDeductions": ded_eval["eligible_deductions"],
        "ineligibleDeductions": ded_eval["ineligible_deductions"],
        "deductionWarnings": ded_eval["warnings"],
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
        "effectiveTaxRate": eff_rate,
    }


def build_optimisation_opportunities(
    inp: Dict[str, Any],
    old_res: Dict[str, Any],
    new_res: Dict[str, Any],
) -> List[Dict[str, Any]]:
    rules = get_rules_for_fy(inp["financialYear"])
    caps = rules["old_regime"]["deduction_caps"]
    opportunities: List[Dict[str, Any]] = []

    salaried = inp["employmentType"] in ("salaried", "pensioner")

    effective_basic = round_inr(
        dec(inp["basicPlusDa"])
        if inp["basicPlusDa"] > 0
        else dec(inp["grossSalary"]) * Decimal("0.5")
    )

    def eval_impact(patch: Dict[str, Any]) -> Tuple[int, int]:
        updated = normalize_tax_input({**inp, **patch})
        next_old = compute_old_regime(updated)
        next_new = compute_new_regime(updated)

        return (
            max(
                0,
                old_res["finalTaxLiability"]
                - next_old["finalTaxLiability"],
            ),
            max(
                0,
                new_res["finalTaxLiability"]
                - next_new["finalTaxLiability"],
            ),
        )

    rem_80c = max(0, caps["sec_80c"] - inp["sec80C"])

    if rem_80c > 0 or inp["sec80C"] > 0:
        s_old, _ = (
            eval_impact({"sec80C": caps["sec_80c"]})
            if rem_80c > 0
            else (0, 0)
        )

        opportunities.append(
            {
                "section": "Section 80C",
                "title": "EPF / PPF / ELSS / Term Insurance",
                "currentClaimed": min(inp["sec80C"], caps["sec_80c"]),
                "statutoryLimit": caps["sec_80c"],
                "remainingHeadroom": rem_80c,
                "estimatedTaxSavingsOld": s_old,
                "estimatedTaxSavingsNew": 0,
                "applicableRegimes": ["old"],
                "recommendation": (
                    f"₹{rem_80c:,} remaining under the ₹1,50,000 Old Regime cap."
                    if rem_80c > 0
                    else "Section 80C limit is fully utilised."
                ),
                "suitabilityNote": (
                    "Only allocate if it matches your liquidity horizon "
                    "and emergency fund goals—never lock funds solely "
                    "for tax savings."
                ),
            }
        )

    rem_1b = max(
        0,
        caps["sec_80ccd_1b"] - inp["sec80CCD1B"],
    )

    s_old_1b, _ = (
        eval_impact({"sec80CCD1B": caps["sec_80ccd_1b"]})
        if rem_1b > 0
        else (0, 0)
    )

    opportunities.append(
        {
            "section": "Section 80CCD(1B)",
            "title": "Additional NPS Tier-I Contribution",
            "currentClaimed": min(
                inp["sec80CCD1B"],
                caps["sec_80ccd_1b"],
            ),
            "statutoryLimit": caps["sec_80ccd_1b"],
            "remainingHeadroom": rem_1b,
            "estimatedTaxSavingsOld": s_old_1b,
            "estimatedTaxSavingsNew": 0,
            "applicableRegimes": ["old"],
            "recommendation": (
                f"₹{rem_1b:,} additional NPS deduction available in Old Regime."
                if rem_1b > 0
                else "Section 80CCD(1B) limit is fully utilised."
            ),
            "suitabilityNote": (
                "NPS funds are locked until age 60 with partial annuity "
                "rules at exit."
            ),
        }
    )

    if salaried and inp["grossSalary"] > 0:
        new_lim = round_inr(
            dec(effective_basic)
            * Decimal(
                str(rules["new_regime"]["employer_nps_cap_percent"])
            )
        )

        rem_2 = max(0, new_lim - inp["sec80CCD2"])

        s_old_2, s_new_2 = (
            eval_impact({"sec80CCD2": new_lim})
            if rem_2 > 0
            else (0, 0)
        )

        opportunities.append(
            {
                "section": "Section 80CCD(2)",
                "title": "Employer NPS Contribution (Both Regimes)",
                "currentClaimed": min(inp["sec80CCD2"], new_lim),
                "statutoryLimit": new_lim,
                "remainingHeadroom": rem_2,
                "estimatedTaxSavingsOld": s_old_2,
                "estimatedTaxSavingsNew": s_new_2,
                "applicableRegimes": ["old", "new"],
                "recommendation": (
                    f"Up to ₹{rem_2:,} headroom via employer payroll restructuring."
                    if rem_2 > 0
                    else "Employer NPS cap is fully utilised."
                ),
                "suitabilityNote": (
                    "Requires employer participation in Corporate NPS."
                ),
            }
        )

    self_cap = (
        caps["sec_80d_self_below60"]
        if inp["ageGroup"] == "below60"
        else caps["sec_80d_self_senior"]
    )

    parents_cap = (
        caps["sec_80d_parents_senior"]
        if inp["parentsSenior"]
        else caps["sec_80d_parents_below60"]
    )

    tot_80d_cap = self_cap + parents_cap

    curr_80d = (
        min(inp["sec80DSelf"], self_cap)
        + min(inp["sec80DParents"], parents_cap)
    )

    rem_80d = max(0, tot_80d_cap - curr_80d)

    s_old_80d, _ = (
        eval_impact(
            {
                "sec80DSelf": self_cap,
                "sec80DParents": parents_cap,
            }
        )
        if rem_80d > 0
        else (0, 0)
    )

    opportunities.append(
        {
            "section": "Section 80D",
            "title": "Health Insurance Premiums (Self & Parents)",
            "currentClaimed": curr_80d,
            "statutoryLimit": tot_80d_cap,
            "remainingHeadroom": rem_80d,
            "estimatedTaxSavingsOld": s_old_80d,
            "estimatedTaxSavingsNew": 0,
            "applicableRegimes": ["old"],
            "recommendation": (
                f"₹{rem_80d:,} eligible headroom across self and parents."
                if rem_80d > 0
                else "Section 80D health insurance limit is fully utilised."
            ),
            "suitabilityNote": (
                "Prioritise medical coverage for family risk protection "
                "rather than tax deduction alone."
            ),
        }
    )

    if inp["selfOccupiedLoanInterest"] > 0:
        cap_24b = rules["old_regime"]["self_occupied_hp_interest_cap"]

        rem_24b = max(
            0,
            cap_24b - inp["selfOccupiedLoanInterest"],
        )

        s_old_24b, _ = (
            eval_impact({"selfOccupiedLoanInterest": cap_24b})
            if rem_24b > 0
            else (0, 0)
        )

        opportunities.append(
            {
                "section": "Section 24(b)",
                "title": "Self-Occupied Home Loan Interest",
                "currentClaimed": min(
                    inp["selfOccupiedLoanInterest"],
                    cap_24b,
                ),
                "statutoryLimit": cap_24b,
                "remainingHeadroom": rem_24b,
                "estimatedTaxSavingsOld": s_old_24b,
                "estimatedTaxSavingsNew": 0,
                "applicableRegimes": ["old"],
                "recommendation": (
                    f"₹{rem_24b:,} remaining under ₹2,00,000 cap "
                    "(claim only actual accrued interest)."
                    if rem_24b > 0
                    else "Full ₹2,00,000 Section 24(b) interest cap claimed."
                ),
                "suitabilityNote": (
                    "Claim only actual interest paid; do not delay loan "
                    "prepayment solely for tax deduction."
                ),
            }
        )

    if salaried and inp["hraReceived"] > 0:
        curr_hra = compute_hra_exemption(inp)

        max_hra = min(
            inp["hraReceived"],
            round_inr(
                dec(effective_basic)
                * (
                    Decimal("0.5")
                    if inp["isMetro"]
                    else Decimal("0.4")
                )
            ),
        )

        hra_gap = max(0, max_hra - curr_hra)

        opportunities.append(
            {
                "section": "Section 10(13A)",
                "title": "House Rent Allowance (HRA) Exemption",
                "currentClaimed": curr_hra,
                "statutoryLimit": max_hra,
                "remainingHeadroom": hra_gap,
                "estimatedTaxSavingsOld": 0,
                "estimatedTaxSavingsNew": 0,
                "applicableRegimes": ["old"],
                "recommendation": (
                    f"Exempting ₹{curr_hra:,} of HRA under Old Regime "
                    "based on actual rent paid."
                    if curr_hra > 0
                    else (
                        "HRA exemption is ₹0 because rent paid does not "
                        "exceed 10% of Basic + DA."
                    )
                ),
                "suitabilityNote": (
                    "Requires genuine rent receipts and landlord PAN "
                    "if annual rent exceeds ₹1,00,000."
                ),
            }
        )

    if (
        inp["savingsInterest"] > 0
        or (
            inp["ageGroup"] != "below60"
            and inp["fdOtherInterest"] > 0
        )
    ):
        tt_limit = (
            caps["sec_80tta"]
            if inp["ageGroup"] == "below60"
            else caps["sec_80ttb"]
        )

        tt_base = (
            inp["savingsInterest"]
            if inp["ageGroup"] == "below60"
            else inp["savingsInterest"] + inp["fdOtherInterest"]
        )

        eligible_cap = min(tt_limit, tt_base)

        curr_tt = min(
            max(
                inp["sec80TT"],
                inp["sec80TTA"],
                inp["sec80TTB"],
            ),
            eligible_cap,
        )

        rem_tt = max(0, eligible_cap - curr_tt)

        s_old_tt, _ = (
            eval_impact({"sec80TT": eligible_cap})
            if rem_tt > 0
            else (0, 0)
        )

        opportunities.append(
            {
                "section": (
                    "Section 80TTA"
                    if inp["ageGroup"] == "below60"
                    else "Section 80TTB"
                ),
                "title": (
                    "Savings Account Interest Deduction"
                    if inp["ageGroup"] == "below60"
                    else "Senior Citizen Deposit Interest Deduction"
                ),
                "currentClaimed": curr_tt,
                "statutoryLimit": eligible_cap,
                "remainingHeadroom": rem_tt,
                "estimatedTaxSavingsOld": s_old_tt,
                "estimatedTaxSavingsNew": 0,
                "applicableRegimes": ["old"],
                "recommendation": (
                    f"₹{rem_tt:,} unclaimed interest deduction already "
                    "eligible from declared interest income."
                    if rem_tt > 0
                    else (
                        "Eligible savings/deposit interest deduction "
                        "is fully claimed."
                    )
                ),
                "suitabilityNote": (
                    "Claimable directly on eligible interest earned "
                    "without additional outlay."
                ),
            }
        )

    return opportunities


def calculate_taxes(raw_input: Dict[str, Any]) -> Dict[str, Any]:
    inp = normalize_tax_input(raw_input)
    rules = get_rules_for_fy(inp["financialYear"])

    old_res = compute_old_regime(inp)
    new_res = compute_new_regime(inp)

    diff = (
        old_res["finalTaxLiability"]
        - new_res["finalTaxLiability"]
    )

    recommended = (
        "new" if diff > 0
        else ("old" if diff < 0 else "tie")
    )

    tax_savings = abs(diff)

    breakeven: Optional[int] = None

    if recommended == "new" and old_res["normalTaxableIncome"] > 0:
        low, high = 0, old_res["normalTaxableIncome"]

        for _ in range(24):
            mid = round_inr(
                Decimal(low + high) / Decimal("2")
            )

            test_old = compute_old_regime(
                {
                    **inp,
                    "sec80E": inp["sec80E"] + mid,
                }
            )

            if (
                test_old["finalTaxLiability"]
                <= new_res["finalTaxLiability"]
            ):
                high = mid
            else:
                low = mid + 1

        if (
            compute_old_regime(
                {
                    **inp,
                    "sec80E": inp["sec80E"] + high,
                }
            )["finalTaxLiability"]
            <= new_res["finalTaxLiability"]
        ):
            breakeven = (
                old_res["deductionsTotal"]
                + old_res["exemptionsTotal"]
                + high
            )

    if recommended == "new":
        narrative = (
            f"For {inp['financialYear']}, the New Tax Regime saves "
            f"₹{tax_savings:,} compared to the Old Regime because "
            "lower slab rates and the Section 87A rebate threshold "
            "outweigh your current Old Regime deductions."
        )

    elif recommended == "old":
        narrative = (
            f"For {inp['financialYear']}, the Old Tax Regime saves "
            f"₹{tax_savings:,} because your eligible exemptions "
            "and Chapter VI-A deductions reduce taxable income "
            "enough to outperform New Regime slab rates."
        )

    else:
        narrative = (
            "Both regimes produce an identical estimated tax liability "
            f"of ₹{old_res['finalTaxLiability']:,} "
            f"for {inp['financialYear']}."
        )

    simplified = []

    if inp["businessNetProfit"] > 0:
        simplified.append(
            f"Business/Professional Income "
            f"(₹{inp['businessNetProfit']:,}) "
            "is treated as net taxable profit directly."
        )

    if inp["stcg111A"] > 0 or inp["ltcg112A"] > 0:
        simplified.append(
            "Capital Gains use uniform post-July 2024 rates "
            "(20% u/s 111A, 12.5% u/s 112A above ₹1,25,000)."
        )

    if inp["sec80G"] > 0:
        simplified.append(
            "Section 80G donations are capped conservatively "
            "at 10% of normal Gross Total Income."
        )

    if not simplified:
        simplified.append(
            "No special simplified-estimate categories "
            "(Capital Gains, Business P&L, or 80G) are active."
        )

    unsupported = []

    if inp["unsupportedIncomeAmount"] > 0:
        unsupported.append(
            {
                "category": (
                    inp["unsupportedIncomeCategory"]
                    or "Special / Unsupported Income Category"
                ),
                "amount": inp["unsupportedIncomeAmount"],
                "guidance": (
                    "Excluded from automated slab calculation. "
                    "Requires manual ITR schedule review with a "
                    "Chartered Accountant."
                ),
            }
        )

    assumptions = [
        (
            f"Resident Individual status assumed for "
            f"{inp['financialYear']} ({rules['assessment_year']})."
        ),
        (
            "Basic + DA was not explicitly entered; assumed at "
            "50% of Gross Salary for HRA and 80CCD(2) cap calculations."
            if inp["basicPlusDa"] == 0 and inp["grossSalary"] > 0
            else (
                "HRA and Employer NPS caps computed using "
                "user-provided Basic + DA figure."
            )
        ),
        (
            "Section 87A rebate is excluded from special-rate "
            "Capital Gains (u/s 111A / 112A)."
        ),
    ]

    return {
        "financialYear": inp["financialYear"],
        "assessmentYear": rules["assessment_year"],
        "ruleVersion": rules["rule_version"],
        "sourceReferences": rules["source_references"],

        "incomeSummary": {
            "salaryGross": inp["grossSalary"],
            "housePropertyOld": old_res["housePropertyNet"],
            "housePropertyNew": new_res["housePropertyNet"],
            "businessNetProfit": inp["businessNetProfit"],
            "capitalGainsTotal": (
                inp["stcg111A"]
                + inp["ltcg112A"]
                + inp["otherStcg"]
            ),
            "otherIncomeTotal": (
                inp["savingsInterest"]
                + inp["fdOtherInterest"]
                + inp["dividendIncome"]
            ),
            "totalGrossIncome": old_res["grossIncome"],
        },

        "oldRegime": old_res,
        "newRegime": new_res,
        "recommendedRegime": recommended,
        "taxSavings": tax_savings,
        "breakevenDeductionsForOld": breakeven,
        "comparisonNarrative": narrative,

        "optimisationOpportunities": build_optimisation_opportunities(
            inp,
            old_res,
            new_res,
        ),

        "supportedItems": [
            (
                f"Salary slabs, Standard Deduction "
                f"(₹{rules['old_regime']['standard_deduction']:,} "
                f"Old / ₹{rules['new_regime']['standard_deduction']:,} "
                "New), HRA u/s 10(13A), LTA u/s 10(5)"
            ),
            (
                "House Property income (Self-occupied u/s 24(b) "
                "& Let-out NAV less 30% u/s 24(a))"
            ),
            (
                "Chapter VI-A deductions "
                "(80C, 80CCD(1B), 80CCD(2), 80D, 80E, 80TTA/80TTB)"
            ),
            (
                "Section 87A Rebate, Marginal Relief, Surcharge, "
                "and 4% Health & Education Cess"
            ),
        ],

        "simplifiedEstimates": simplified,
        "unsupportedCategories": unsupported,
        "assumptions": assumptions,

        "disclaimer": (
            "Estimates are based on deterministic Indian Income Tax "
            "provisions for educational and planning purposes."
        ),
    }
