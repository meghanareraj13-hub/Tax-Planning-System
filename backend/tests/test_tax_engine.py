import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.services.recommendation_service import build_recommendation_analysis, build_tax_summary
from app.tax_engine.calculator import calculate_taxes, compute_hra_exemption, normalize_tax_input
from app.tax_engine.deductions import evaluate_deductions, get_deduction_catalog
from app.utils.validation import ValidationError, sanitize_text, validate_tax_payload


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

    def test_fy_2025_26_new_regime_marginal_relief_above_12l(self):
        res = calculate_taxes({"financialYear": "FY 2025-26", "grossSalary": 1285000})
        self.assertEqual(res["newRegime"]["totalTaxableIncome"], 1210000)
        self.assertEqual(res["newRegime"]["normalTaxAfterRebate"], 10000)
        self.assertGreater(res["newRegime"]["marginalRelief87A"], 0)
        self.assertEqual(res["newRegime"]["cess"], 400)
        self.assertEqual(res["newRegime"]["finalTaxLiability"], 10400)

    def test_fy_2024_25_new_regime_rebate_and_marginal_relief(self):
        zero_res = calculate_taxes({"financialYear": "FY 2024-25", "grossSalary": 775000})
        self.assertEqual(zero_res["newRegime"]["finalTaxLiability"], 0)

        relief_res = calculate_taxes({"financialYear": "FY 2024-25", "grossSalary": 785000})
        self.assertEqual(relief_res["newRegime"]["normalTaxAfterRebate"], 10000)
        self.assertEqual(relief_res["newRegime"]["cess"], 400)
        self.assertEqual(relief_res["newRegime"]["finalTaxLiability"], 10400)

    def test_old_regime_age_brackets_and_slab_boundaries(self):
        b60 = calculate_taxes({"financialYear": "FY 2024-25", "ageGroup": "below60", "employmentType": "self_employed", "businessNetProfit": 250000})
        sen = calculate_taxes({"financialYear": "FY 2024-25", "ageGroup": "senior", "employmentType": "self_employed", "businessNetProfit": 300000})
        sup = calculate_taxes({"financialYear": "FY 2024-25", "ageGroup": "super_senior", "employmentType": "self_employed", "businessNetProfit": 500000})
        self.assertEqual(b60["oldRegime"]["finalTaxLiability"], 0)
        self.assertEqual(sen["oldRegime"]["finalTaxLiability"], 0)
        self.assertEqual(sup["oldRegime"]["finalTaxLiability"], 0)

        high = calculate_taxes({"financialYear": "FY 2025-26", "employmentType": "self_employed", "businessNetProfit": 2400000})
        self.assertEqual(high["newRegime"]["slabTaxBeforeRebate"], 300000)

    def test_surcharge_and_marginal_relief_at_50l_boundary(self):
        res = calculate_taxes({"financialYear": "FY 2025-26", "employmentType": "self_employed", "businessNetProfit": 5050000})
        self.assertGreater(res["newRegime"]["surcharge"], 0)
        self.assertLess(res["newRegime"]["surcharge"], 50000)

    def test_hra_exemption_metro_vs_non_metro(self):
        metro_hra = compute_hra_exemption(
            {"grossSalary": 1200000, "basicPlusDa": 600000, "hraReceived": 300000, "rentPaid": 360000, "isMetro": True}
        )
        non_metro_hra = compute_hra_exemption(
            {"grossSalary": 1200000, "basicPlusDa": 600000, "hraReceived": 300000, "rentPaid": 360000, "isMetro": False}
        )
        self.assertEqual(metro_hra, 300000)
        self.assertEqual(non_metro_hra, 240000)

    def test_deduction_limits_eligibility_and_mutual_exclusion(self):
        inp = normalize_tax_input(
            {
                "financialYear": "FY 2025-26",
                "ageGroup": "senior",
                "isGovtEmployee": False,
                "grossSalary": 2000000,
                "basicPlusDa": 1000000,
                "hraReceived": 400000,
                "rentPaid": 480000,
                "savingsInterest": 60000,
                "sec80C": 250000,
                "sec80CCD1B": 90000,
                "sec80CCD2": 150000,
                "sec80DSelf": 70000,
                "sec80DParents": 80000,
                "parentsSenior": True,
                "sec80E": 40000,
                "sec80TT": 60000,
                "selfOccupiedLoanInterest": 300000,
            }
        )
        hra_val = compute_hra_exemption(inp)
        old_ded = evaluate_deductions(inp, "old", 1500000, hra_exemption=hra_val)
        new_ded = evaluate_deductions(inp, "new", 1925000, hra_exemption=0)

        old_map = {d["section"]: d for d in old_ded["deduction_breakdown"]}
        old_non_via = {d["section"]: d for d in old_ded["non_chapter_via_breakdown"]}
        self.assertEqual(old_map["80C"]["allowed"], 150000)
        self.assertEqual(old_map["80CCD(1B)"]["allowed"], 50000)
        self.assertEqual(old_map["80CCD(2)"]["allowed"], 100000)  # 10% of 10L in Old Regime
        self.assertEqual(old_map["80D"]["allowed"], 100000)  # 50k self + 50k parents senior
        self.assertEqual(old_map["80E"]["allowed"], 40000)
        self.assertIn("80TTB", old_map)
        self.assertNotIn("80TTA", old_map)
        self.assertEqual(old_map["80TTB"]["allowed"], 50000)
        self.assertEqual(old_non_via["24(b)"]["allowed"], 200000)

        new_map = {d["section"]: d for d in new_ded["deduction_breakdown"]}
        self.assertEqual(new_map["80CCD(2)"]["allowed"], 140000)  # 14% of 10L in New Regime
        self.assertEqual(new_map["80C"]["allowed"], 0)
        self.assertGreater(len(new_ded["ineligible_deductions"]), 0)

        catalog = get_deduction_catalog("FY 2025-26")
        self.assertEqual(catalog["financial_year"], "FY 2025-26")
        self.assertGreaterEqual(len(catalog["categories"]), 9)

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

    def test_input_validation_and_sanitization(self):
        self.assertEqual(sanitize_text("\x00  Salary\nFY26 \t ", 40), "Salary FY26")
        valid = validate_tax_payload({"tax_year": "FY 2025-26", "salary_income": 1500000, "sec_80c": 100000})
        self.assertEqual(valid["financialYear"], "FY 2025-26")
        self.assertEqual(valid["grossSalary"], 1500000.0)
        self.assertEqual(valid["sec80C"], 100000.0)

        with self.assertRaises(ValidationError):
            validate_tax_payload({"financialYear": "FY 2020-21", "grossSalary": 500000})
        with self.assertRaises(ValidationError):
            validate_tax_payload({"financialYear": "FY 2025-26", "grossSalary": -500})
        with self.assertRaises(ValidationError):
            validate_tax_payload({"financialYear": "FY 2025-26", "grossSalary": "not-a-number"})
        with self.assertRaises(ValidationError):
            validate_tax_payload({"financialYear": "FY 2025-26", "incomeCategory": "crypto_vda", "grossSalary": 100000})

    def test_recommendation_engine_and_tax_summary_structure(self):
        inp = validate_tax_payload({"financialYear": "FY 2025-26", "grossSalary": 1800000, "sec80C": 50000})
        calc = calculate_taxes(inp)
        recs = build_recommendation_analysis(inp, calc)
        summary = build_tax_summary(inp, calc, calculation_id=101, calculation_date="2026-04-01T10:00:00Z")

        self.assertEqual(recs["financialYear"], "FY 2025-26")
        self.assertGreater(len(recs["unusedDeductionOpportunities"]), 0)
        self.assertGreater(len(recs["missingInformation"]), 0)
        for key in (
            "calculationId",
            "calculationDate",
            "taxYear",
            "assessmentYear",
            "ruleVersion",
            "incomeBreakdown",
            "grossTotalIncome",
            "deductionBreakdown",
            "totalEligibleDeductions",
            "oldRegimeTaxableIncome",
            "newRegimeTaxableIncome",
            "oldRegimeTaxLiability",
            "newRegimeTaxLiability",
            "recommendedTaxRegime",
            "estimatedPotentialSavings",
            "recommendationDetails",
            "assumptions",
            "disclaimer",
        ):
            self.assertIn(key, summary)

    def test_output_schema_parity_fields(self):
        result = calculate_taxes(
            {
                "financialYear": "FY 2025-26",
                "grossSalary": 1600000,
                "sec80C": 50000,
            }
        )
        self.assertIn("ruleVersion", result)
        self.assertIn("sourceReferences", result)
        self.assertIsInstance(result["optimisationOpportunities"], list)
        self.assertGreater(len(result["optimisationOpportunities"]), 0)
        self.assertIsInstance(result["supportedItems"], list)
        self.assertIsInstance(result["simplifiedEstimates"], list)
        self.assertIsInstance(result["assumptions"], list)
        self.assertTrue(bool(result["comparisonNarrative"]))
        self.assertIsNotNone(result["breakevenDeductionsForOld"])


if __name__ == "__main__":
    unittest.main()
