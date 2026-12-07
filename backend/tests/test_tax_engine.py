import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.tax_engine.calculator import calculate_taxes, compute_hra_exemption


class IndianTaxEngineTests(unittest.TestCase):
    def test_fy_2025_26_new_regime_zero_tax_up_to_12_75l_salaried(self):
        result = calculate_taxes(
            {
                "financialYear": "FY 2025-26",
                "employmentType": "salaried",
                "grossSalary": 1275000,
            }
        )
        self.assertEqual(result["newRegime"]["standardDeduction"], 75000)
        self.assertEqual(result["newRegime"]["totalTaxableIncome"], 1200000)
        self.assertEqual(result["newRegime"]["rebate87A"], 60000)
        self.assertEqual(result["newRegime"]["finalTaxLiability"], 0)
        self.assertEqual(result["recommendedRegime"], "new")

    def test_fy_2024_25_new_regime_rebate_and_marginal_relief(self):
        # At 7,75,000 gross salary -> 7,00,000 taxable -> 0 tax under FY 2024-25 New Regime
        zero_res = calculate_taxes({"financialYear": "FY 2024-25", "grossSalary": 775000})
        self.assertEqual(zero_res["newRegime"]["finalTaxLiability"], 0)

        # At 7,85,000 gross salary -> 7,10,000 taxable -> marginal relief caps tax before cess at 10,000
        relief_res = calculate_taxes({"financialYear": "FY 2024-25", "grossSalary": 785000})
        self.assertEqual(relief_res["newRegime"]["normalTaxAfterRebate"], 10000)
        self.assertEqual(relief_res["newRegime"]["cess"], 400)
        self.assertEqual(relief_res["newRegime"]["finalTaxLiability"], 10400)

    def test_hra_exemption_metro_vs_non_metro(self):
        metro_hra = compute_hra_exemption(
            {"grossSalary": 1200000, "basicPlusDa": 600000, "hraReceived": 300000, "rentPaid": 360000, "isMetro": True}
        )
        non_metro_hra = compute_hra_exemption(
            {"grossSalary": 1200000, "basicPlusDa": 600000, "hraReceived": 300000, "rentPaid": 360000, "isMetro": False}
        )
        self.assertEqual(metro_hra, 300000)
        self.assertEqual(non_metro_hra, 240000)

    def test_old_regime_beats_new_regime_with_heavy_deductions(self):
        result = calculate_taxes(
            {
                "financialYear": "FY 2024-25",
                "grossSalary": 1800000,
                "basicPlusDa": 900000,
                "hraReceived": 360000,
                "rentPaid": 420000,
                "isMetro": True,
                "selfOccupiedLoanInterest": 200000,
                "sec80C": 150000,
                "sec80CCD1B": 50000,
                "sec80DSelf": 25000,
                "sec80DParents": 50000,
                "parentsSenior": True,
            }
        )
        self.assertEqual(result["recommendedRegime"], "old")
        self.assertGreater(result["taxSavings"], 0)

    def test_unsupported_income_is_flagged_never_silently_zeroed(self):
        result = calculate_taxes(
            {
                "financialYear": "FY 2025-26",
                "grossSalary": 1000000,
                "unsupportedIncomeAmount": 250000,
                "unsupportedIncomeCategory": "VDA / Crypto (115BBH)",
            }
        )
        self.assertEqual(len(result["unsupportedCategories"]), 1)
        self.assertEqual(result["unsupportedCategories"][0]["amount"], 250000)
        self.assertEqual(result["unsupportedCategories"][0]["category"], "VDA / Crypto (115BBH)")

    def test_output_schema_parity_fields(self):
        result = calculate_taxes(
            {
                "financialYear": "FY 2025-26",
                "grossSalary": 1600000,
                "sec80C": 50000,
            }
        )
        self.assertIsInstance(result["optimisationOpportunities"], list)
        self.assertGreater(len(result["optimisationOpportunities"]), 0)
        self.assertIsInstance(result["supportedItems"], list)
        self.assertIsInstance(result["simplifiedEstimates"], list)
        self.assertIsInstance(result["assumptions"], list)
        self.assertTrue(bool(result["comparisonNarrative"]))
        self.assertIsNotNone(result["breakevenDeductionsForOld"])


if __name__ == "__main__":
    unittest.main()
