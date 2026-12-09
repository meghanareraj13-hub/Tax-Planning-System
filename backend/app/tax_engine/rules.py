from __future__ import annotations

from typing import Any, Dict, Tuple

SUPPORTED_TAX_YEARS: Tuple[str, ...] = ("FY 2024-25", "FY 2025-26")

TAX_RULES_BY_FY: Dict[str, Dict[str, Any]] = {
    "FY 2024-25": {
        "financial_year": "FY 2024-25",
        "assessment_year": "AY 2025-26",
        "rule_version": "2024.2-FA2-2024",
        "verification_status": "verified",
        "source_references": [
            "Finance (No. 2) Act, 2024 — Section 115BAC(1A) New Regime Slabs & Standard Deduction (Rs. 75,000)",
            "Income-tax Act, 1961 — Sections 10(13A), 16(ia), 24(b), 71(3A), 80C, 80CCD(1B), 80CCD(2), 80D, 80E, 80G, 80TTA, 80TTB, 87A",
            "Finance (No. 2) Act, 2024 — Capital Gains u/s 111A (20%) and 112A (12.5% above Rs. 1,25,000)",
        ],
        "old_regime": {
            "standard_deduction": 50000,
            "professional_tax_cap": 2500,
            "self_occupied_hp_interest_cap": 200000,
            "hp_loss_setoff_cap": 200000,
            "rebate_87a_threshold": 500000,
            "rebate_87a_max": 12500,
            "slabs_by_age": {
                "below60": [
                    (0, 250000, 0.0, "₹0 – ₹2,50,000"),
                    (250000, 500000, 0.05, "₹2,50,001 – ₹5,00,000"),
                    (500000, 1000000, 0.20, "₹5,00,001 – ₹10,00,000"),
                    (1000000, None, 0.30, "Above ₹10,00,000"),
                ],
                "senior": [
                    (0, 300000, 0.0, "₹0 – ₹3,00,000"),
                    (300000, 500000, 0.05, "₹3,00,001 – ₹5,00,000"),
                    (500000, 1000000, 0.20, "₹5,00,001 – ₹10,00,000"),
                    (1000000, None, 0.30, "Above ₹10,00,000"),
                ],
                "super_senior": [
                    (0, 500000, 0.0, "₹0 – ₹5,00,000"),
                    (500000, 1000000, 0.20, "₹5,00,001 – ₹10,00,000"),
                    (1000000, None, 0.30, "Above ₹10,00,000"),
                ],
            },
            "surcharge_slabs": [
                (0, 5000000, 0.0),
                (5000000, 10000000, 0.10),
                (10000000, 20000000, 0.15),
                (20000000, 50000000, 0.25),
                (50000000, None, 0.37),
            ],
            "deduction_caps": {
                "sec_80c": 150000,
                "sec_80ccd_1b": 50000,
                "sec_80ccd_2_private_pct": 0.10,
                "sec_80ccd_2_govt_pct": 0.14,
                "sec_80d_self_below60": 25000,
                "sec_80d_self_senior": 50000,
                "sec_80d_parents_below60": 25000,
                "sec_80d_parents_senior": 50000,
                "sec_80tta": 10000,
                "sec_80ttb": 50000,
                "sec_24b_self_occupied": 200000,
            },
        },
        "new_regime": {
            "standard_deduction": 75000,
            "rebate_87a_threshold": 700000,
            "rebate_87a_max": 25000,
            "slabs": [
                (0, 300000, 0.0, "₹0 – ₹3,00,000"),
                (300000, 700000, 0.05, "₹3,00,001 – ₹7,00,000"),
                (700000, 1000000, 0.10, "₹7,00,001 – ₹10,00,000"),
                (1000000, 1200000, 0.15, "₹10,00,001 – ₹12,00,000"),
                (1200000, 1500000, 0.20, "₹12,00,001 – ₹15,00,000"),
                (1500000, None, 0.30, "Above ₹15,00,000"),
            ],
            "surcharge_slabs": [
                (0, 5000000, 0.0),
                (5000000, 10000000, 0.10),
                (10000000, 20000000, 0.15),
                (20000000, None, 0.25),
            ],
            "employer_nps_cap_percent": 0.14,
        },
        "capital_gains": {
            "stcg_111a_rate": 0.20,
            "ltcg_112a_exemption": 125000,
            "ltcg_112a_rate": 0.125,
        },
        "cess_rate": 0.04,
    },
    "FY 2025-26": {
        "financial_year": "FY 2025-26",
        "assessment_year": "AY 2026-27",
        "rule_version": "2025.1-FA-2025",
        "verification_status": "verified",
        "source_references": [
            "Finance Act, 2025 — Revised Section 115BAC(1A) New Regime Slabs (0-4L-8L-12L-16L-20L-24L+)",
            "Finance Act, 2025 — Enhanced Section 87A Rebate (Rs. 60,000 up to Rs. 12,00,000 taxable income) + Marginal Relief",
            "Income-tax Act, 1961 — Sections 10(13A), 16(ia), 24(b), 71(3A), 80C, 80CCD(1B), 80CCD(2), 80D, 80E, 80G, 80TTA, 80TTB",
            "Income-tax Act, 1961 — Capital Gains u/s 111A (20%) and 112A (12.5% above Rs. 1,25,000)",
        ],
        "old_regime": {
            "standard_deduction": 50000,
            "professional_tax_cap": 2500,
            "self_occupied_hp_interest_cap": 200000,
            "hp_loss_setoff_cap": 200000,
            "rebate_87a_threshold": 500000,
            "rebate_87a_max": 12500,
            "slabs_by_age": {
                "below60": [
                    (0, 250000, 0.0, "₹0 – ₹2,50,000"),
                    (250000, 500000, 0.05, "₹2,50,001 – ₹5,00,000"),
                    (500000, 1000000, 0.20, "₹5,00,001 – ₹10,00,000"),
                    (1000000, None, 0.30, "Above ₹10,00,000"),
                ],
                "senior": [
                    (0, 300000, 0.0, "₹0 – ₹3,00,000"),
                    (300000, 500000, 0.05, "₹3,00,001 – ₹5,00,000"),
                    (500000, 1000000, 0.20, "₹5,00,001 – ₹10,00,000"),
                    (1000000, None, 0.30, "Above ₹10,00,000"),
                ],
                "super_senior": [
                    (0, 500000, 0.0, "₹0 – ₹5,00,000"),
                    (500000, 1000000, 0.20, "₹5,00,001 – ₹10,00,000"),
                    (1000000, None, 0.30, "Above ₹10,00,000"),
                ],
            },
            "surcharge_slabs": [
                (0, 5000000, 0.0),
                (5000000, 10000000, 0.10),
                (10000000, 20000000, 0.15),
                (20000000, 50000000, 0.25),
                (50000000, None, 0.37),
            ],
            "deduction_caps": {
                "sec_80c": 150000,
                "sec_80ccd_1b": 50000,
                "sec_80ccd_2_private_pct": 0.10,
                "sec_80ccd_2_govt_pct": 0.14,
                "sec_80d_self_below60": 25000,
                "sec_80d_self_senior": 50000,
                "sec_80d_parents_below60": 25000,
                "sec_80d_parents_senior": 50000,
                "sec_80tta": 10000,
                "sec_80ttb": 50000,
                "sec_24b_self_occupied": 200000,
            },
        },
        "new_regime": {
            "standard_deduction": 75000,
            "rebate_87a_threshold": 1200000,
            "rebate_87a_max": 60000,
            "slabs": [
                (0, 400000, 0.0, "₹0 – ₹4,00,000"),
                (400000, 800000, 0.05, "₹4,00,001 – ₹8,00,000"),
                (800000, 1200000, 0.10, "₹8,00,001 – ₹12,00,000"),
                (1200000, 1600000, 0.15, "₹12,00,001 – ₹16,00,000"),
                (1600000, 2000000, 0.20, "₹16,00,001 – ₹20,00,000"),
                (2000000, 2400000, 0.25, "₹20,00,001 – ₹24,00,000"),
                (2400000, None, 0.30, "Above ₹24,00,000"),
            ],
            "surcharge_slabs": [
                (0, 5000000, 0.0),
                (5000000, 10000000, 0.10),
                (10000000, 20000000, 0.15),
                (20000000, None, 0.25),
            ],
            "employer_nps_cap_percent": 0.14,
        },
        "capital_gains": {
            "stcg_111a_rate": 0.20,
            "ltcg_112a_exemption": 125000,
            "ltcg_112a_rate": 0.125,
        },
        "cess_rate": 0.04,
    },
}

UNSUPPORTED_TAX_CATEGORIES = [
    {
        "code": "VDA_CRYPTO_115BBH",
        "label": "Virtual Digital Assets / Crypto (u/s 115BBH)",
        "reason": "Flat 30% tax without deduction of cost other than acquisition cost and no loss set-off.",
    },
    {
        "code": "GAMING_115BBJ",
        "label": "Online Gaming / Lottery Winnings (u/s 115BBJ)",
        "reason": "Flat 30% special tax rate on net winnings without slab benefit or 87A rebate.",
    },
    {
        "code": "FOREIGN_INCOME_DTAA",
        "label": "Foreign Income / DTAA Relief (u/s 90/91)",
        "reason": "Requires Schedule FSI/FA and Double Taxation Avoidance Agreement credit verification.",
    },
    {
        "code": "AGRICULTURAL_INTEGRATION",
        "label": "Agricultural Income Partial Integration (u/s 10(1))",
        "reason": "Requires special rate aggregation when agricultural income exceeds Rs. 5,000.",
    },
]


def get_rules_for_fy(financial_year: str) -> Dict[str, Any]:
    if financial_year not in TAX_RULES_BY_FY:
        raise ValueError(
            f"Unsupported tax year '{financial_year}'. Supported verified years: {', '.join(SUPPORTED_TAX_YEARS)}."
        )
    return TAX_RULES_BY_FY[financial_year]
