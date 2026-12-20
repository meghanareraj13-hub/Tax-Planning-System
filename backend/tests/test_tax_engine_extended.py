import json
import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.tax_engine.calculator import calculate_taxes, compute_hra_exemption, normalize_tax_input
from app.tax_engine.deductions import evaluate_deductions
from app.utils.validation import validate_tax_payload

FIXTURES_PATH = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "tests", "fixtures", "tax_parity_cases.json")
)


class ExtendedIndianTaxEngineTests(unittest.TestCase):
    def test_shared_json_parity_suite_all_22_cases(self):
        with open(FIXTURES_PATH, "r", encoding="utf-8") as fh:
            fixtures = json.load(fh)

        self.assertEqual(len(fixtures), 22)

        for fx in fixtures:
            fx_id = fx["id"]
            res = calculate_taxes(fx["input"])
            exp_old = fx["expected"]["oldRegime"]
            exp_new = fx["expected"]["newRegime"]

            for field in (
                "slabTaxBeforeRebate",
                "rebate87A",
                "normalTaxAfterRebate",
                "specialRateCapGainsTax",
                "surcharge",
                "surchargeMarginalRelief",
                "cess",
                "finalTaxLiability",
            ):
                self.assertEqual(res["oldRegime"][field], exp_old[field], f"{fx_id} old {field}")

            for field in (
                "slabTaxBeforeRebate",
                "rebate87A",
                "marginalRelief87A",
                "normalTaxAfterRebate",
                "specialRateCapGainsTax",
                "surcharge",
                "surchargeMarginalRelief",
                "cess",
                "finalTaxLiability",
            ):
                self.assertEqual(res["newRegime"][field], exp_new[field], f"{fx_id} new {field}")

            self.assertEqual(res["recommendedRegime"], fx["expected"]["recommendedRegime"], f"{fx_id} recommendedRegime")
            self.assertEqual(res["taxSavings"], fx["expected"]["taxSavings"], f"{fx_id} taxSavings")

    def test_hra_edge_cases_and_self_employed_exclusions(self):
        zero_excess = compute_hra_exemption(
            {
                "employmentType": "salaried",
                "grossSalary": 1200000,
                "basicPlusDa": 600000,
                "hraReceived": 240000,
                "rentPaid": 60000,
                "isMetro": True,
            }
        )
        self.assertEqual(zero_excess, 0)

        fallback_basic = compute_hra_exemption(
            {
                "employmentType": "salaried",
                "grossSalary": 1000000,
                "basicPlusDa": 0,
                "hraReceived": 300000,
                "rentPaid": 260000,
                "isMetro": True,
            }
        )
        self.assertEqual(fallback_basic, 210000)

        self_emp = calculate_taxes(
            {
                "financialYear": "FY 2025-26",
                "employmentType": "self_employed",
                "businessNetProfit": 1200000,
                "hraReceived": 200000,
                "rentPaid": 240000,
                "ltaClaimed": 50000,
                "professionalTax": 2500,
            }
        )
        self.assertEqual(self_emp["oldRegime"]["hraExemption"], 0)
        self.assertEqual(self_emp["oldRegime"]["ltaExemption"], 0)
        self.assertEqual(self_emp["oldRegime"]["professionalTaxDeduction"], 0)
        self.assertEqual(self_emp["oldRegime"]["standardDeduction"], 0)

    def test_deduction_caps_warnings_and_mutual_exclusion(self):
        inp = normalize_tax_input(
            {
                "financialYear": "FY 2025-26",
                "ageGroup": "below60",
                "employmentType": "salaried",
                "isGovtEmployee": False,
                "grossSalary": 1800000,
                "basicPlusDa": 900000,
                "savingsInterest": 6000,
                "sec80DSelf": 40000,
                "sec80DParents": 40000,
                "parentsSenior": False,
                "sec80CCD2": 150000,
                "sec80E": 90000,
                "sec80TTA": 8000,
                "sec80TTB": 5000,
            }
        )
        old_ded = evaluate_deductions(inp, "old", 1750000, hra_exemption=0)
        new_ded = evaluate_deductions(inp, "new", 1725000, hra_exemption=0)
        old_map = {d["section"]: d for d in old_ded["deduction_breakdown"]}
        new_map = {d["section"]: d for d in new_ded["deduction_breakdown"]}

        self.assertEqual(old_map["80D"]["allowed"], 50000)
        self.assertEqual(old_map["80CCD(2)"]["allowed"], 90000)
        self.assertEqual(new_map["80CCD(2)"]["allowed"], 126000)
        self.assertEqual(old_map["80E"]["allowed"], 90000)
        self.assertEqual(old_map["80TTA"]["allowed"], 6000)
        self.assertTrue(any("mutually exclusive" in w for w in old_ded["warnings"]))

    def test_house_property_negative_loss_setoff_rules(self):
        res = calculate_taxes(
            {
                "financialYear": "FY 2025-26",
                "employmentType": "salaried",
                "grossSalary": 1400000,
                "selfOccupiedLoanInterest": 180000,
                "rentalIncome": 120000,
                "municipalTaxesPaid": 20000,
                "letOutLoanInterest": 120000,
            }
        )
        self.assertEqual(res["oldRegime"]["housePropertyNet"], -200000)
        self.assertEqual(res["newRegime"]["housePropertyNet"], 0)

    def test_fy_2024_25_surcharge_cap_and_validation_snake_case_parity(self):
        high = calculate_taxes(
            {
                "financialYear": "FY 2024-25",
                "employmentType": "self_employed",
                "businessNetProfit": 60000000,
            }
        )
        self.assertEqual(high["oldRegime"]["surcharge"], round(high["oldRegime"]["normalTaxAfterRebate"] * 0.37))
        self.assertEqual(high["newRegime"]["surcharge"], round(high["newRegime"]["normalTaxAfterRebate"] * 0.25))

        valid = validate_tax_payload(
            {
                "tax_year": "FY 2025-26",
                "age_group": "below60",
                "gross_salary": 1200000,
                "savings_interest": 18000,
                "sec_80tta": 18000,
                "sec_24b": 150000,
            }
        )
        res = calculate_taxes(valid)
        tta = next(d for d in res["oldRegime"]["deductionBreakdown"] if d["section"] == "80TTA")
        self.assertEqual(tta["allowed"], 10000)
        self.assertEqual(res["oldRegime"]["housePropertyNet"], -150000)

    @unittest.expectedFailure
    def test_pending_87a_must_check_total_income_including_special_rate_cg(self):
        # Total income = 10,00,000 + 3,25,000 = 13,25,000 (> 12,00,000); 87A rebate must be 0.
        # Statutory liability = (40,000 + 20,000 + 12,500) * 1.04 = 75,400.
        res = calculate_taxes(
            {
                "financialYear": "FY 2025-26",
                "employmentType": "salaried",
                "grossSalary": 1075000,
                "stcg111A": 100000,
                "ltcg112A": 225000,
            }
        )
        self.assertEqual(res["newRegime"]["rebate87A"], 0)
        self.assertEqual(res["newRegime"]["finalTaxLiability"], 75400)

    @unittest.expectedFailure
    def test_pending_80g_50pct_trust_must_subtract_prior_chapter_via_for_agti(self):
        # Limitation: TaxInput / normalize_tax_input only accepts scalar sec80G and has no donation-category field
        # (50% vs 100%, with/without 10% AGTI cap). Furthermore, for a 50% u/s 80G(5) donation,
        # AGTI = GTI 19,50,000 - (80CCD(2) 1,40,000 + 80E 60,000) = 17,50,000; 10% cap = 1,75,000; 50% = 87,500
        # (engine currently allows 10% of unadjusted normal_gti = 1,95,000).
        res = calculate_taxes(
            {
                "financialYear": "FY 2025-26",
                "employmentType": "salaried",
                "isGovtEmployee": True,
                "grossSalary": 2000000,
                "basicPlusDa": 1000000,
                "sec80CCD2": 140000,
                "sec80E": 60000,
                "sec80G": 300000,
            }
        )
        item_80g = next(d for d in res["oldRegime"]["deductionBreakdown"] if d["section"] == "80G")
        self.assertEqual(item_80g["allowed"], 87500)

    @unittest.expectedFailure
    def test_pending_surcharge_marginal_relief_mixed_salary_and_stcg_at_50_5l(self):
        # Total income 50,50,000 > 12L so 87A = 0 at both 50.5L and 50L.
        # At 50.5L: 60,000 + 7,70,000 = 8,30,000; 10% surcharge = 83,000 -> 9,13,000.
        # At 50L (12L normal + 38L 111A): 60,000 + 7,60,000 = 8,20,000; max payable = 8,70,000 -> relief = 43,000.
        res = calculate_taxes(
            {
                "financialYear": "FY 2025-26",
                "employmentType": "salaried",
                "grossSalary": 1275000,
                "stcg111A": 3850000,
            }
        )
        self.assertEqual(res["newRegime"]["rebate87A"], 0)
        self.assertEqual(res["newRegime"]["surchargeMarginalRelief"], 43000)
        self.assertEqual(res["newRegime"]["surcharge"], 40000)
        self.assertEqual(res["newRegime"]["finalTaxLiability"], 904800)

    @unittest.expectedFailure
    def test_pending_5cr_surcharge_marginal_relief_must_cap_cg_surcharge_at_15pct(self):
        # At 5Cr threshold: 1,35,82,500 * 25% + 8,20,000 * 15% = 35,18,625 -> threshold total = 1,79,21,125.
        # Max payable = 1,80,21,125 -> relief = 15,71,000, surcharge = 35,88,625, final = 1,87,41,970.
        res = calculate_taxes(
            {
                "financialYear": "FY 2025-26",
                "employmentType": "self_employed",
                "businessNetProfit": 46000000,
                "stcg111A": 4100000,
            }
        )
        self.assertEqual(res["oldRegime"]["surchargeMarginalRelief"], 1571000)
        self.assertEqual(res["oldRegime"]["surcharge"], 3588625)
        self.assertEqual(res["oldRegime"]["finalTaxLiability"], 18741970)

    @unittest.expectedFailure
    def test_pending_effective_tax_rate_half_up_parity_with_typescript(self):
        # 75,400 / 8,00,000 = 9.425%; TS toFixed(2) -> 9.43 vs Python ROUND_HALF_EVEN -> 9.42.
        res = calculate_taxes(
            {
                "financialYear": "FY 2024-25",
                "employmentType": "self_employed",
                "businessNetProfit": 800000,
            }
        )
        self.assertEqual(res["oldRegime"]["effectiveTaxRate"], 9.43)


if __name__ == "__main__":
    unittest.main()
