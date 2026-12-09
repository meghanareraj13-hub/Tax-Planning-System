from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Dict, List, Tuple

from app.tax_engine.rules import get_rules_for_fy


def dec(val: Any) -> Decimal:
    return Decimal(str(val or 0))


def round_inr(val: Decimal) -> int:
    return int(val.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def compute_hra_exemption(inp: Dict[str, Any]) -> int:
    """Compute HRA exemption u/s 10(13A) read with Rule 2A (Old Regime only)."""
    salaried = inp.get("employmentType", "salaried") in ("salaried", "pensioner")
    gross_salary = dec(inp.get("grossSalary", 0))
    hra_received = dec(inp.get("hraReceived", 0))
    rent_paid = dec(inp.get("rentPaid", 0))
    if not salaried or gross_salary <= 0 or hra_received <= 0 or rent_paid <= 0:
        return 0

    basic_plus_da = dec(inp.get("basicPlusDa", 0))
    effective_basic = basic_plus_da if basic_plus_da > 0 else gross_salary * Decimal("0.5")
    metro_factor = Decimal("0.5") if inp.get("isMetro") else Decimal("0.4")
    rent_excess = max(Decimal("0"), rent_paid - Decimal("0.1") * effective_basic)
    salary_cap = metro_factor * effective_basic
    return round_inr(max(Decimal("0"), min(hra_received, rent_excess, salary_cap)))


def evaluate_deductions(
    inp: Dict[str, Any],
    regime: str,
    normal_gti: int,
    hra_exemption: int = 0,
) -> Dict[str, Any]:
    """
    Centralized deduction validation, statutory cap enforcement, eligibility checks,
    and double-counting prevention across Old and New Regimes.
    """
    rules = get_rules_for_fy(inp["financialYear"])
    old_rules = rules["old_regime"]
    new_rules = rules["new_regime"]
    caps = old_rules["deduction_caps"]
    salaried = inp["employmentType"] in ("salaried", "pensioner")

    effective_basic = (
        dec(inp["basicPlusDa"]) if inp["basicPlusDa"] > 0 else dec(inp["grossSalary"]) * Decimal("0.5")
    )

    warnings: List[str] = []

    # Prevent double-counting on 80TTA vs 80TTB
    raw_80tta = inp.get("sec80TTA", 0)
    raw_80ttb = inp.get("sec80TTB", 0)
    raw_80tt = inp.get("sec80TT", 0)
    is_senior = inp["ageGroup"] in ("senior", "super_senior")

    if raw_80tta > 0 and raw_80ttb > 0:
        warnings.append(
            "Both 80TTA and 80TTB were provided; Section 80TTA and 80TTB are mutually exclusive by age and cannot be double-counted."
        )

    if is_senior:
        tt_section = "80TTB"
        tt_claimed = max(raw_80tt, raw_80ttb)
        if raw_80tta > 0 and raw_80ttb == 0 and raw_80tt == 0:
            tt_claimed = raw_80tta
            warnings.append("Senior citizen profile mapped 80TTA input to Section 80TTB (eligible up to ₹50,000).")
        tt_cap = caps["sec_80ttb"]
        tt_base = inp["savingsInterest"] + inp["fdOtherInterest"]
    else:
        tt_section = "80TTA"
        tt_claimed = max(raw_80tt, raw_80tta)
        if raw_80ttb > 0:
            warnings.append(
                "Section 80TTB is restricted to resident senior citizens (60+); below-60 taxpayers are evaluated under Section 80TTA (₹10,000 cap on savings interest)."
            )
            if tt_claimed == 0:
                tt_claimed = raw_80ttb
        tt_cap = caps["sec_80tta"]
        tt_base = inp["savingsInterest"]

    # Section 24(b) & HRA informational status (exemptions / HP head — excluded from Chapter VI-A sum to avoid double counting)
    so_interest = inp.get("selfOccupiedLoanInterest", 0)
    sec24b_cap = caps["sec_24b_self_occupied"]
    sec24b_allowed_old = min(so_interest, sec24b_cap)

    if regime == "new":
        nps_cap = round_inr(effective_basic * dec(new_rules["employer_nps_cap_percent"]))
        allowed_80ccd2 = min(inp["sec80CCD2"], nps_cap) if salaried else 0
        breakdown: List[Dict[str, Any]] = [
            {
                "section": "80C",
                "label": "Section 80C (EPF, PPF, ELSS, LIC)",
                "category": "chapter_via",
                "claimed": inp["sec80C"],
                "allowed": 0,
                "limit": 0,
                "eligible": False,
                "note": "Not deductible under New Tax Regime (u/s 115BAC).",
            },
            {
                "section": "80CCD(1B)",
                "label": "Section 80CCD(1B) (Self NPS)",
                "category": "chapter_via",
                "claimed": inp["sec80CCD1B"],
                "allowed": 0,
                "limit": 0,
                "eligible": False,
                "note": "Not deductible under New Tax Regime.",
            },
            {
                "section": "80CCD(2)",
                "label": "Section 80CCD(2) (Employer NPS Contribution)",
                "category": "chapter_via",
                "claimed": inp["sec80CCD2"],
                "allowed": allowed_80ccd2,
                "limit": nps_cap if salaried else 0,
                "eligible": salaried,
                "note": (
                    "Allowed up to 14% of Basic + DA under New Regime (u/s 115BAC)."
                    if salaried
                    else "Ineligible: Available only to salaried employees."
                ),
            },
            {
                "section": "80D",
                "label": "Section 80D (Health Insurance)",
                "category": "chapter_via",
                "claimed": inp["sec80DSelf"] + inp["sec80DParents"],
                "allowed": 0,
                "limit": 0,
                "eligible": False,
                "note": "Not deductible under New Tax Regime.",
            },
            {
                "section": "80E",
                "label": "Section 80E (Education Loan Interest)",
                "category": "chapter_via",
                "claimed": inp["sec80E"],
                "allowed": 0,
                "limit": 0,
                "eligible": False,
                "note": "Not deductible under New Tax Regime.",
            },
            {
                "section": "80G",
                "label": "Section 80G (Donations)",
                "category": "chapter_via",
                "claimed": inp["sec80G"],
                "allowed": 0,
                "limit": 0,
                "eligible": False,
                "note": "Not deductible under New Tax Regime.",
            },
            {
                "section": tt_section,
                "label": f"Section {tt_section} (Interest Deduction)",
                "category": "chapter_via",
                "claimed": tt_claimed,
                "allowed": 0,
                "limit": 0,
                "eligible": False,
                "note": "Not deductible under New Tax Regime.",
            },
        ]

        non_chapter_via_status = [
            {
                "section": "10(13A)",
                "label": "HRA Exemption",
                "claimed": inp["hraReceived"],
                "allowed": 0,
                "limit": 0,
                "eligible": False,
                "note": "HRA exemption is not permitted under New Tax Regime (u/s 115BAC).",
            },
            {
                "section": "24(b)",
                "label": "Section 24(b) (Self-Occupied Home Loan Interest)",
                "claimed": so_interest,
                "allowed": 0,
                "limit": 0,
                "eligible": False,
                "note": "Self-occupied home loan interest deduction is not permitted under New Tax Regime.",
            },
        ]

        chapter_via_total = min(allowed_80ccd2, normal_gti)
    else:
        nps_pct = dec(caps["sec_80ccd_2_govt_pct"] if inp["isGovtEmployee"] else caps["sec_80ccd_2_private_pct"])
        nps_cap = round_inr(effective_basic * nps_pct)
        self_d_cap = caps["sec_80d_self_below60"] if inp["ageGroup"] == "below60" else caps["sec_80d_self_senior"]
        parents_d_cap = caps["sec_80d_parents_senior"] if inp["parentsSenior"] else caps["sec_80d_parents_below60"]
        allowed_80g_cap = round_inr(dec(normal_gti) * Decimal("0.10"))

        allowed_80c = min(inp["sec80C"], caps["sec_80c"])
        allowed_80ccd1b = min(inp["sec80CCD1B"], caps["sec_80ccd_1b"])
        allowed_80ccd2 = min(inp["sec80CCD2"], nps_cap) if salaried else 0
        allowed_80d = min(inp["sec80DSelf"], self_d_cap) + min(inp["sec80DParents"], parents_d_cap)
        allowed_80e = inp["sec80E"]
        allowed_80g = min(inp["sec80G"], allowed_80g_cap)
        allowed_tt = min(tt_claimed, tt_cap, tt_base)

        if inp["sec80C"] > caps["sec_80c"]:
            warnings.append(f"Section 80C claim (₹{inp['sec80C']:,}) capped at statutory limit ₹{caps['sec_80c']:,}.")
        if inp["sec80CCD1B"] > caps["sec_80ccd_1b"]:
            warnings.append(f"Section 80CCD(1B) claim capped at ₹{caps['sec_80ccd_1b']:,}.")
        if not salaried and inp["sec80CCD2"] > 0:
            warnings.append("Section 80CCD(2) Employer NPS is only eligible for salaried/pensioner employees.")

        breakdown = [
            {
                "section": "80C",
                "label": "Section 80C (PPF, ELSS, EPF, LIC, Principal)",
                "category": "chapter_via",
                "claimed": inp["sec80C"],
                "allowed": allowed_80c,
                "limit": caps["sec_80c"],
                "eligible": True,
                "note": "Combined limit ₹1,50,000 u/s 80CCE.",
            },
            {
                "section": "80CCD(1B)",
                "label": "Section 80CCD(1B) (NPS Tier-I Self)",
                "category": "chapter_via",
                "claimed": inp["sec80CCD1B"],
                "allowed": allowed_80ccd1b,
                "limit": caps["sec_80ccd_1b"],
                "eligible": True,
                "note": "Additional ₹50,000 deduction over 80C limit.",
            },
            {
                "section": "80CCD(2)",
                "label": "Section 80CCD(2) (Employer NPS Contribution)",
                "category": "chapter_via",
                "claimed": inp["sec80CCD2"],
                "allowed": allowed_80ccd2,
                "limit": nps_cap if salaried else 0,
                "eligible": salaried,
                "note": (
                    f"Capped at {round_inr(nps_pct * Decimal('100'))}% of Basic + DA."
                    if salaried
                    else "Ineligible: Available only to salaried employees."
                ),
            },
            {
                "section": "80D",
                "label": "Section 80D (Health Insurance — Self & Parents)",
                "category": "chapter_via",
                "claimed": inp["sec80DSelf"] + inp["sec80DParents"],
                "allowed": allowed_80d,
                "limit": self_d_cap + parents_d_cap,
                "eligible": True,
                "note": f"Self cap ₹{self_d_cap:,}, Parents cap ₹{parents_d_cap:,}.",
            },
            {
                "section": "80E",
                "label": "Section 80E (Education Loan Interest)",
                "category": "chapter_via",
                "claimed": inp["sec80E"],
                "allowed": allowed_80e,
                "limit": None,
                "eligible": True,
                "note": "Full interest deductible for up to 8 assessment years.",
            },
            {
                "section": "80G",
                "label": "Section 80G (Eligible Donations — Estimated Cap)",
                "category": "chapter_via",
                "claimed": inp["sec80G"],
                "allowed": allowed_80g,
                "limit": allowed_80g_cap,
                "eligible": True,
                "note": "Estimated with 10% AGTI cap; exact 50%/100% rate depends on donee trust.",
            },
            {
                "section": tt_section,
                "label": (
                    "Section 80TTA (Savings Bank Interest)"
                    if tt_section == "80TTA"
                    else "Section 80TTB (Senior Citizen Deposit Interest)"
                ),
                "category": "chapter_via",
                "claimed": tt_claimed,
                "allowed": allowed_tt,
                "limit": tt_cap,
                "eligible": True,
                "note": (
                    "Up to ₹10,000 on savings account interest."
                    if tt_section == "80TTA"
                    else "Up to ₹50,000 on bank/post office deposits for senior citizens."
                ),
            },
        ]

        non_chapter_via_status = [
            {
                "section": "10(13A)",
                "label": "HRA Exemption",
                "claimed": inp["hraReceived"],
                "allowed": hra_exemption,
                "limit": round_inr(effective_basic * (Decimal("0.5") if inp["isMetro"] else Decimal("0.4"))) if salaried else 0,
                "eligible": salaried and inp["hraReceived"] > 0 and inp["rentPaid"] > 0,
                "note": "Least of actual HRA, rent paid minus 10% Basic+DA, or 50%/40% of Basic+DA." if salaried else "Salaried employees only.",
            },
            {
                "section": "24(b)",
                "label": "Section 24(b) (Self-Occupied Home Loan Interest)",
                "claimed": so_interest,
                "allowed": sec24b_allowed_old,
                "limit": sec24b_cap,
                "eligible": True,
                "note": "Capped at ₹2,00,000 for self-occupied property under Old Regime.",
            },
        ]

        raw_total = sum(d["allowed"] for d in breakdown)
        chapter_via_total = min(raw_total, normal_gti)

    combined_items = breakdown + non_chapter_via_status
    eligible_items = [item for item in combined_items if item["eligible"] and (item["allowed"] > 0 or item["claimed"] > 0)]
    ineligible_items = [item for item in combined_items if not item["eligible"]]

    return {
        "regime": regime,
        "deduction_breakdown": breakdown,
        "non_chapter_via_breakdown": non_chapter_via_status,
        "eligible_deductions": eligible_items,
        "ineligible_deductions": ineligible_items,
        "chapter_via_total": chapter_via_total,
        "warnings": warnings,
    }


def get_deduction_catalog(financial_year: str = "FY 2025-26") -> Dict[str, Any]:
    rules = get_rules_for_fy(financial_year)
    caps = rules["old_regime"]["deduction_caps"]
    return {
        "financial_year": financial_year,
        "assessment_year": rules["assessment_year"],
        "rule_version": rules["rule_version"],
        "verification_status": rules["verification_status"],
        "source_references": rules["source_references"],
        "categories": [
            {
                "section": "80C",
                "name": "Life Insurance, PPF, EPF, ELSS, Home Loan Principal",
                "old_regime_limit": caps["sec_80c"],
                "new_regime_limit": 0,
                "old_regime_eligible": True,
                "new_regime_eligible": False,
                "eligibility": "Individuals & HUFs under Old Regime (combined 80C + 80CCC + 80CCD(1) limit u/s 80CCE).",
            },
            {
                "section": "80CCD(1B)",
                "name": "Additional NPS Tier-I Self Contribution",
                "old_regime_limit": caps["sec_80ccd_1b"],
                "new_regime_limit": 0,
                "old_regime_eligible": True,
                "new_regime_eligible": False,
                "eligibility": "Over and above ₹1,50,000 Section 80C cap under Old Regime.",
            },
            {
                "section": "80CCD(2)",
                "name": "Employer NPS Contribution",
                "old_regime_limit": "10% Basic+DA (Private) / 14% (Govt)",
                "new_regime_limit": "14% Basic+DA (All Employees)",
                "old_regime_eligible": True,
                "new_regime_eligible": True,
                "eligibility": "Salaried employees only; permitted in both Old and New Regimes.",
            },
            {
                "section": "80D",
                "name": "Health Insurance Premiums (Self & Parents)",
                "old_regime_limit": {
                    "self_below60": caps["sec_80d_self_below60"],
                    "self_senior": caps["sec_80d_self_senior"],
                    "parents_below60": caps["sec_80d_parents_below60"],
                    "parents_senior": caps["sec_80d_parents_senior"],
                },
                "new_regime_limit": 0,
                "old_regime_eligible": True,
                "new_regime_eligible": False,
                "eligibility": "Old Regime only; non-cash payment mode (except up to ₹5,000 preventive health check-up).",
            },
            {
                "section": "10(13A)",
                "name": "House Rent Allowance (HRA) Exemption",
                "old_regime_limit": "Min(Actual HRA, Rent - 10% Basic+DA, 50% Metro / 40% Non-Metro Basic+DA)",
                "new_regime_limit": 0,
                "old_regime_eligible": True,
                "new_regime_eligible": False,
                "eligibility": "Salaried individuals paying rent under Old Regime.",
            },
            {
                "section": "24(b)",
                "name": "Housing Loan Interest (Self-Occupied Property)",
                "old_regime_limit": caps["sec_24b_self_occupied"],
                "new_regime_limit": 0,
                "old_regime_eligible": True,
                "new_regime_eligible": False,
                "eligibility": "Old Regime only for self-occupied property; overall HP loss set-off capped at ₹2,00,000 u/s 71(3A).",
            },
            {
                "section": "80E",
                "name": "Higher Education Loan Interest",
                "old_regime_limit": "No monetary upper cap (actual interest)",
                "new_regime_limit": 0,
                "old_regime_eligible": True,
                "new_regime_eligible": False,
                "eligibility": "Old Regime only, for up to 8 consecutive assessment years.",
            },
            {
                "section": "80TTA",
                "name": "Savings Account Interest",
                "old_regime_limit": caps["sec_80tta"],
                "new_regime_limit": 0,
                "old_regime_eligible": True,
                "new_regime_eligible": False,
                "eligibility": "Individuals below 60 years under Old Regime; mutually exclusive with 80TTB.",
            },
            {
                "section": "80TTB",
                "name": "Senior Citizen Bank / Post Office Deposit Interest",
                "old_regime_limit": caps["sec_80ttb"],
                "new_regime_limit": 0,
                "old_regime_eligible": True,
                "new_regime_eligible": False,
                "eligibility": "Resident Senior Citizens (60+ years) under Old Regime; mutually exclusive with 80TTA.",
            },
        ],
    }
