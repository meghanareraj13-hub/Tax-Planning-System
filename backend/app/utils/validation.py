from __future__ import annotations

import math
import re
from typing import Any, Dict, Iterable, Tuple

from app.tax_engine.rules import SUPPORTED_TAX_YEARS

VALID_AGE_GROUPS = ("below60", "senior", "super_senior")
VALID_EMPLOYMENT_TYPES = ("salaried", "self_employed", "business", "pensioner")

NUMERIC_FIELDS = (
    "grossSalary",
    "basicPlusDa",
    "hraReceived",
    "rentPaid",
    "ltaClaimed",
    "professionalTax",
    "selfOccupiedLoanInterest",
    "rentalIncome",
    "municipalTaxesPaid",
    "letOutLoanInterest",
    "businessNetProfit",
    "stcg111A",
    "ltcg112A",
    "otherStcg",
    "savingsInterest",
    "fdOtherInterest",
    "dividendIncome",
    "unsupportedIncomeAmount",
    "sec80C",
    "sec80CCD1B",
    "sec80CCD2",
    "sec80DSelf",
    "sec80DParents",
    "sec80E",
    "sec80G",
    "sec80TT",
    "sec80TTA",
    "sec80TTB",
    "sec24b",
    "otherDeductions",
)

SNAKE_TO_CAMEL = {
    "financial_year": "financialYear",
    "tax_year": "financialYear",
    "age_group": "ageGroup",
    "employment_type": "employmentType",
    "is_metro": "isMetro",
    "is_govt_employee": "isGovtEmployee",
    "gross_salary": "grossSalary",
    "salary_income": "grossSalary",
    "basic_plus_da": "basicPlusDa",
    "hra_received": "hraReceived",
    "rent_paid": "rentPaid",
    "lta_claimed": "ltaClaimed",
    "professional_tax": "professionalTax",
    "self_occupied_loan_interest": "selfOccupiedLoanInterest",
    "sec_24b": "sec24b",
    "rental_income": "rentalIncome",
    "municipal_taxes_paid": "municipalTaxesPaid",
    "let_out_loan_interest": "letOutLoanInterest",
    "business_net_profit": "businessNetProfit",
    "business_income": "businessNetProfit",
    "stcg_111a": "stcg111A",
    "ltcg_112a": "ltcg112A",
    "other_stcg": "otherStcg",
    "capital_gains": "otherStcg",
    "savings_interest": "savingsInterest",
    "fd_other_interest": "fdOtherInterest",
    "dividend_income": "dividendIncome",
    "other_income": "fdOtherInterest",
    "unsupported_income_amount": "unsupportedIncomeAmount",
    "unsupported_income_category": "unsupportedIncomeCategory",
    "sec_80c": "sec80C",
    "sec_80ccd_1b": "sec80CCD1B",
    "sec_80ccd_2": "sec80CCD2",
    "sec_80d_self": "sec80DSelf",
    "sec_80d_parents": "sec80DParents",
    "parents_senior": "parentsSenior",
    "sec_80e": "sec80E",
    "sec_80g": "sec80G",
    "sec_80tt": "sec80TT",
    "sec_80tta": "sec80TTA",
    "sec_80ttb": "sec80TTB",
    "other_deductions": "otherDeductions",
}


class ValidationError(Exception):
    def __init__(self, message: str, errors: Dict[str, str] | None = None, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.errors = errors or {}
        self.status_code = status_code


def sanitize_text(value: Any, max_len: int = 120) -> str:
    if value is None:
        return ""
    if not isinstance(value, str):
        value = str(value)
    cleaned = re.sub(r"[\x00-\x1f\x7f]", " ", value).strip()
    return cleaned[:max_len]


def _parse_non_negative_number(raw: Any, field: str) -> int:
    if raw is None or raw == "":
        return 0
    if isinstance(raw, bool):
        raise ValidationError(f"Invalid numeric value for '{field}'.", {field: "Must be a non-negative number, not boolean."})
    try:
        num = float(raw)
    except (TypeError, ValueError):
        raise ValidationError(f"Invalid numeric value for '{field}'.", {field: "Must be a valid number."})
    if not math.isfinite(num):
        raise ValidationError(f"Invalid numeric value for '{field}'.", {field: "Must be a finite number."})
    if num < 0:
        raise ValidationError(f"Negative value is not allowed for '{field}'.", {field: "Must be zero or positive."})
    if num > 1_000_000_000_000:
        raise ValidationError(f"Value for '{field}' exceeds supported computation bounds.", {field: "Amount too large."})
    return int(round(num))


def validate_tax_payload(data: Any, *, default_fy: str = "FY 2025-26") -> Dict[str, Any]:
    if not isinstance(data, dict):
        raise ValidationError("Request body must be a valid JSON object.")

    # Normalize snake_case aliases if submitted by API clients
    merged: Dict[str, Any] = dict(data)
    for snake_key, camel_key in SNAKE_TO_CAMEL.items():
        if snake_key in data and camel_key not in merged:
            merged[camel_key] = data[snake_key]

    errors: Dict[str, str] = {}

    fy = merged.get("financialYear")
    if fy is None or fy == "":
        fy = default_fy
    elif fy not in SUPPORTED_TAX_YEARS:
        errors["financialYear"] = (
            f"Unsupported tax year '{fy}'. Supported verified tax years: {', '.join(SUPPORTED_TAX_YEARS)}."
        )

    age_group = merged.get("ageGroup", "below60")
    if age_group not in VALID_AGE_GROUPS:
        errors["ageGroup"] = f"Invalid ageGroup '{age_group}'. Expected one of: {', '.join(VALID_AGE_GROUPS)}."

    emp_type = merged.get("employmentType", "salaried")
    if emp_type not in VALID_EMPLOYMENT_TYPES:
        errors["employmentType"] = (
            f"Invalid employmentType '{emp_type}'. Expected one of: {', '.join(VALID_EMPLOYMENT_TYPES)}."
        )

    # Reject unknown explicit incomeCategory field if provided and unsupported
    explicit_category = merged.get("incomeCategory")
    if explicit_category is not None and explicit_category != "":
        allowed_categories = {
            "salary",
            "house_property",
            "business",
            "capital_gains",
            "other_income",
        }
        if str(explicit_category).strip().lower() not in allowed_categories:
            errors["incomeCategory"] = (
                f"Unsupported income category '{explicit_category}'. Supported categories: {', '.join(sorted(allowed_categories))}."
            )

    parsed_nums: Dict[str, int] = {}
    for field in NUMERIC_FIELDS:
        if field in merged:
            try:
                parsed_nums[field] = _parse_non_negative_number(merged[field], field)
            except ValidationError as exc:
                errors.update(exc.errors)
        else:
            parsed_nums[field] = 0

    if parsed_nums.get("sec80D") is None and "sec80D" in merged:
        pass
    if "sec80D" in merged and parsed_nums.get("sec80DSelf", 0) == 0:
        try:
            parsed_nums["sec80DSelf"] = _parse_non_negative_number(merged["sec80D"], "sec80D")
        except ValidationError as exc:
            errors.update(exc.errors)

    # Map sec24b alias into selfOccupiedLoanInterest if selfOccupiedLoanInterest wasn't set
    if parsed_nums["sec24b"] > 0 and parsed_nums["selfOccupiedLoanInterest"] == 0:
        parsed_nums["selfOccupiedLoanInterest"] = parsed_nums["sec24b"]

    if errors:
        first_msg = next(iter(errors.values()))
        raise ValidationError(first_msg, errors=errors)

    return {
        "financialYear": fy,
        "ageGroup": age_group,
        "employmentType": emp_type,
        "isMetro": bool(merged.get("isMetro", False)),
        "isGovtEmployee": bool(merged.get("isGovtEmployee", False)),
        "grossSalary": parsed_nums["grossSalary"],
        "basicPlusDa": parsed_nums["basicPlusDa"],
        "hraReceived": parsed_nums["hraReceived"],
        "rentPaid": parsed_nums["rentPaid"],
        "ltaClaimed": parsed_nums["ltaClaimed"],
        "professionalTax": parsed_nums["professionalTax"],
        "selfOccupiedLoanInterest": parsed_nums["selfOccupiedLoanInterest"],
        "rentalIncome": parsed_nums["rentalIncome"],
        "municipalTaxesPaid": parsed_nums["municipalTaxesPaid"],
        "letOutLoanInterest": parsed_nums["letOutLoanInterest"],
        "businessNetProfit": parsed_nums["businessNetProfit"],
        "stcg111A": parsed_nums["stcg111A"],
        "ltcg112A": parsed_nums["ltcg112A"],
        "otherStcg": parsed_nums["otherStcg"],
        "savingsInterest": parsed_nums["savingsInterest"],
        "fdOtherInterest": parsed_nums["fdOtherInterest"],
        "dividendIncome": parsed_nums["dividendIncome"],
        "unsupportedIncomeAmount": parsed_nums["unsupportedIncomeAmount"],
        "unsupportedIncomeCategory": sanitize_text(merged.get("unsupportedIncomeCategory", ""), 120),
        "sec80C": parsed_nums["sec80C"],
        "sec80CCD1B": parsed_nums["sec80CCD1B"],
        "sec80CCD2": parsed_nums["sec80CCD2"],
        "sec80DSelf": parsed_nums["sec80DSelf"],
        "sec80DParents": parsed_nums["sec80DParents"],
        "parentsSenior": bool(merged.get("parentsSenior", False)),
        "sec80E": parsed_nums["sec80E"],
        "sec80G": parsed_nums["sec80G"],
        "sec80TT": parsed_nums["sec80TT"],
        "sec80TTA": parsed_nums["sec80TTA"],
        "sec80TTB": parsed_nums["sec80TTB"],
        "otherDeductions": parsed_nums["otherDeductions"],
    }
