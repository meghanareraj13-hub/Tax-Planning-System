import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))


class FlaskApiTestConfig:
    TESTING = True
    SECRET_KEY = "test-secret"
    SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    CORS_ORIGINS = ["http://localhost:3000"]


class FlaskApiTests(unittest.TestCase):
    def setUp(self):
        from app import create_app
        self.app = create_app(FlaskApiTestConfig)
        self.client = self.app.test_client()

    def test_auth_calculation_and_pdf_flow(self):
        reg = self.client.post(
            "/api/auth/register",
            json={"email": "arjun@example.in", "password": "StrongPassword123", "fullName": "Arjun Mehta"},
        )
        self.assertEqual(reg.status_code, 201)
        token = reg.get_json()["token"]
        headers = {"Authorization": f"Bearer {token}"}

        calc = self.client.post(
            "/api/tax/calculate",
            headers=headers,
            json={"financialYear": "FY 2025-26", "grossSalary": 1500000, "sec80C": 150000},
        )
        self.assertEqual(calc.status_code, 200)
        calc_id = calc.get_json()["calculationId"]
        self.assertIsNotNone(calc_id)

        rep = self.client.post("/api/reports/generate", headers=headers, json={"calculationId": calc_id})
        self.assertEqual(rep.status_code, 201)
        rep_id = rep.get_json()["report"]["id"]

        pdf = self.client.get(f"/api/reports/{rep_id}/pdf", headers=headers)
        self.assertEqual(pdf.status_code, 200)
        self.assertEqual(pdf.mimetype, "application/pdf")
        self.assertTrue(pdf.data.startswith(b"%PDF"))


if __name__ == "__main__":
    unittest.main()
