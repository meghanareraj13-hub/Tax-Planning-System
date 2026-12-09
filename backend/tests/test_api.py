import importlib.util
import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

HAS_FLASK = (
    importlib.util.find_spec("flask") is not None
    and importlib.util.find_spec("flask_sqlalchemy") is not None
    and importlib.util.find_spec("reportlab") is not None
)


class FlaskApiTestConfig:
    TESTING = True
    SECRET_KEY = "test-secret"
    SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    CORS_ORIGINS = ["http://localhost:3000"]


@unittest.skipUnless(HAS_FLASK, "Flask/SQLAlchemy/ReportLab packages are not installed in this container")
class FlaskApiTests(unittest.TestCase):
    def setUp(self):
        from app import create_app

        self.app = create_app(FlaskApiTestConfig)
        self.client = self.app.test_client()

    def test_auth_calculation_compare_summary_ai_and_pdf_flow(self):
        reg_a = self.client.post(
            "/api/auth/register",
            json={"email": "arjun@example.in", "password": "StrongPassword123", "fullName": "Arjun Mehta"},
        )
        self.assertEqual(reg_a.status_code, 201)
        token_a = reg_a.get_json()["token"]
        headers_a = {"Authorization": f"Bearer {token_a}"}

        # 1. Deductions catalog
        ded_cat = self.client.get("/api/tax/deductions?tax_year=FY+2025-26")
        self.assertEqual(ded_cat.status_code, 200)
        self.assertEqual(ded_cat.get_json()["tax_year"], "FY 2025-26")

        # 2. Invalid input rejected cleanly
        bad_calc = self.client.post(
            "/api/tax/calculate",
            headers=headers_a,
            json={"financialYear": "FY 2025-26", "grossSalary": -100},
        )
        self.assertEqual(bad_calc.status_code, 400)

        # 3. Valid calculation
        calc = self.client.post(
            "/api/tax/calculate",
            headers=headers_a,
            json={"financialYear": "FY 2025-26", "grossSalary": 1500000, "sec80C": 150000},
        )
        self.assertEqual(calc.status_code, 200)
        payload = calc.get_json()
        self.assertTrue(payload["success"])
        self.assertIn("old_regime", payload)
        self.assertIn("new_regime", payload)
        calc_id = payload["calculationId"]
        self.assertIsNotNone(calc_id)

        # 4. Compare and Summary endpoints
        cmp_res = self.client.get(f"/api/tax/compare?calculationId={calc_id}", headers=headers_a)
        self.assertEqual(cmp_res.status_code, 200)
        self.assertEqual(cmp_res.get_json()["calculation_id"], calc_id)

        sum_res = self.client.get(f"/api/tax/summary/{calc_id}", headers=headers_a)
        self.assertEqual(sum_res.status_code, 200)
        self.assertIn("recommended_regime", sum_res.get_json()["summary"])

        # 5. Direct calculation PDF & report generation
        direct_pdf = self.client.get(f"/api/tax/report/{calc_id}", headers=headers_a)
        self.assertEqual(direct_pdf.status_code, 200)
        self.assertEqual(direct_pdf.mimetype, "application/pdf")
        self.assertTrue(direct_pdf.data.startswith(b"%PDF"))

        rep = self.client.post("/api/reports/generate", headers=headers_a, json={"calculationId": calc_id})
        self.assertEqual(rep.status_code, 201)
        rep_id = rep.get_json()["report"]["id"]

        pdf = self.client.get(f"/api/reports/{rep_id}/pdf", headers=headers_a)
        self.assertEqual(pdf.status_code, 200)
        self.assertTrue(pdf.data.startswith(b"%PDF"))

        # 6. AI recommendations deterministic fallback when GEMINI_API_KEY missing
        ai_rec = self.client.post("/api/ai/recommendations", headers=headers_a, json={"calculationId": calc_id})
        self.assertEqual(ai_rec.status_code, 200)
        self.assertTrue(ai_rec.get_json()["success"])

        # 7. Cross-user isolation
        reg_b = self.client.post(
            "/api/auth/register",
            json={"email": "priya@example.in", "password": "StrongPassword456", "fullName": "Priya Nair"},
        )
        token_b = reg_b.get_json()["token"]
        headers_b = {"Authorization": f"Bearer {token_b}"}
        self.assertEqual(self.client.get(f"/api/tax/summary/{calc_id}", headers=headers_b).status_code, 404)
        self.assertEqual(self.client.get(f"/api/tax/report/{calc_id}", headers=headers_b).status_code, 404)


if __name__ == "__main__":
    unittest.main()
