
from __future__ import annotations

import json
import re
from flask import Blueprint, Response, g, jsonify, request

from app.models import (
    AIConversation,
    DeductionRecord,
    GeneratedReport,
    IncomeRecord,
    SessionToken,
    TaxCalculation,
    TaxHistory,
    User,
    UserProfile,
    db,
)
from app.services.auth_service import create_session, hash_password, require_auth, verify_password
from app.services.gemini_service import (
    GeminiServiceError,
    check_rate_limit,
    generate_personalized_recommendations,
    generate_tax_advice,
)
from app.services.pdf_service import generate_tax_report_pdf
from app.services.recommendation_service import build_recommendation_analysis, build_tax_summary
from app.tax_engine.calculator import calculate_taxes
from app.tax_engine.deductions import get_deduction_catalog
from app.tax_engine.rules import SUPPORTED_TAX_YEARS, TAX_RULES_BY_FY, UNSUPPORTED_TAX_CATEGORIES
from app.utils.validation import ValidationError, sanitize_text, validate_tax_payload

api_bp = Blueprint("api", __name__, url_prefix="/api")
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def _get_json_body():
    data = request.get_json(silent=True)
    if data is None:
        return None
    if not isinstance(data, dict):
        return None
    return data


def _format_regime_summary(regime_res: dict) -> dict:
    return {
        "gross_income": regime_res["grossIncome"],
        "total_deductions": regime_res["deductionsTotal"] + regime_res["exemptionsTotal"],
        "taxable_income": regime_res["totalTaxableIncome"],
        "final_tax": regime_res["finalTaxLiability"],
    }


@api_bp.get("/health")
def health():
    return jsonify({"status": "ok", "service": "tax-saving-assistant", "backend": "flask-sqlalchemy"})


@api_bp.get("/tax/rules")
def tax_rules():
    return jsonify(
        {
            "supported_tax_years": list(SUPPORTED_TAX_YEARS),
            "unsupported_categories": UNSUPPORTED_TAX_CATEGORIES,
            "rules": TAX_RULES_BY_FY,
        }
    )


@api_bp.get("/tax/deductions")
def tax_deductions_catalog():
    fy = request.args.get("tax_year") or request.args.get("fy") or "FY 2025-26"
    if fy not in SUPPORTED_TAX_YEARS:
        return (
            jsonify(
                {
                    "success": False,
                    "error": f"Unsupported tax year '{fy}'. Supported tax years: {', '.join(SUPPORTED_TAX_YEARS)}.",
                    "supported_tax_years": list(SUPPORTED_TAX_YEARS),
                }
            ),
            400,
        )
    catalog = get_deduction_catalog(fy)
    return jsonify({"success": True, "tax_year": fy, "supported_tax_years": list(SUPPORTED_TAX_YEARS), **catalog})


@api_bp.post("/tax/preview")
def tax_preview():
    data = _get_json_body()
    if data is None:
        return jsonify({"success": False, "error": "Invalid or missing JSON payload."}), 400
    try:
        normalized = validate_tax_payload(data)
    except ValidationError as exc:
        return jsonify({"success": False, "error": exc.message, "errors": exc.errors}), exc.status_code
    calc = calculate_taxes(normalized)
    return jsonify({"success": True, "calculation": calc})


@api_bp.post("/auth/register")
def register():
    data = _get_json_body() or {}
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    full_name = sanitize_text(data.get("fullName", ""), 120)
    if len(full_name) < 2:
        return jsonify({"error": "Full name must be at least 2 characters."}), 400
    if not EMAIL_RE.match(email):
        return jsonify({"error": "Please enter a valid email address."}), 400
    if len(password) < 8:
        return jsonify({"error": "Password must be at least 8 characters long."}), 400
    if User.query.filter_by(email=email).first():
        return jsonify({"error": "An account with this email already exists."}), 409

    user = User(email=email, password_hash=hash_password(password), full_name=full_name)
    db.session.add(user)
    db.session.flush()
    db.session.add(UserProfile(user_id=user.id))
    db.session.commit()
    token = create_session(user.id)
    return jsonify({"token": token, "user": {"id": user.id, "email": user.email, "fullName": user.full_name}}), 201


@api_bp.post("/auth/login")
def login():
    data = _get_json_body() or {}
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    user = User.query.filter_by(email=email).first()
    if not user or not verify_password(password, user.password_hash):
        return jsonify({"error": "Invalid email or password."}), 401
    token = create_session(user.id)
    return jsonify({"token": token, "user": {"id": user.id, "email": user.email, "fullName": user.full_name}})


@api_bp.post("/auth/logout")
@require_auth
def logout():
    SessionToken.query.filter_by(token_hash=g.current_token_hash).delete()
    db.session.commit()
    return jsonify({"message": "Signed out successfully."})


@api_bp.get("/auth/me")
@require_auth
def me():
    u = g.current_user
    return jsonify({"user": {"id": u.id, "email": u.email, "fullName": u.full_name}})


@api_bp.get("/profile")
@require_auth
def get_profile():
    u = g.current_user
    p = u.profile or UserProfile(user_id=u.id)
    return jsonify(
        {
            "profile": {
                "fullName": u.full_name,
                "email": u.email,
                "ageGroup": p.age_group,
                "employmentType": p.employment_type,
                "isMetro": p.is_metro,
                "isGovtEmployee": p.is_govt_employee,
                "defaultFy": p.default_fy,
                "panMasked": p.pan_masked or "",
            }
        }
    )


@api_bp.put("/profile")
@require_auth
def update_profile():
    data = _get_json_body() or {}
    u = g.current_user
    p = u.profile
    if not p:
        p = UserProfile(user_id=u.id)
        db.session.add(p)
    full_name = sanitize_text(data.get("fullName", u.full_name), 120)
    if len(full_name) < 2:
        return jsonify({"error": "Full name must be at least 2 characters."}), 400
    u.full_name = full_name
    p.age_group = data.get("ageGroup") if data.get("ageGroup") in ("below60", "senior", "super_senior") else "below60"
    p.employment_type = (
        data.get("employmentType")
        if data.get("employmentType") in ("salaried", "self_employed", "business", "pensioner")
        else "salaried"
    )
    p.is_metro = bool(data.get("isMetro", True))
    p.is_govt_employee = bool(data.get("isGovtEmployee", False))
    p.default_fy = "FY 2024-25" if data.get("defaultFy") == "FY 2024-25" else "FY 2025-26"
    p.pan_masked = sanitize_text(data.get("panMasked", ""), 10).upper()
    db.session.commit()
    return jsonify(
        {
            "profile": {
                "fullName": u.full_name,
                "email": u.email,
                "ageGroup": p.age_group,
                "employmentType": p.employment_type,
                "isMetro": p.is_metro,
                "isGovtEmployee": p.is_govt_employee,
                "defaultFy": p.default_fy,
                "panMasked": p.pan_masked,
            }
        }
    )


@api_bp.get("/income")
@require_auth
def list_income():
    rows = IncomeRecord.query.filter_by(user_id=g.current_user.id).order_by(IncomeRecord.id.desc()).all()
    return jsonify({"records": [r.to_dict() for r in rows]})


@api_bp.post("/income")
@require_auth
def create_income():
    data = _get_json_body()
    if data is None:
        return jsonify({"success": False, "error": "Invalid or missing JSON payload."}), 400
    try:
        n = validate_tax_payload(data)
    except ValidationError as exc:
        return jsonify({"success": False, "error": exc.message, "errors": exc.errors}), exc.status_code

    label = sanitize_text(data.get("label") or f"{n['financialYear']} Income", 80)
    rec = IncomeRecord(
        user_id=g.current_user.id,
        financial_year=n["financialYear"],
        label=label,
        gross_salary=n["grossSalary"],
        basic_plus_da=n["basicPlusDa"],
        hra_received=n["hraReceived"],
        rent_paid=n["rentPaid"],
        lta_claimed=n["ltaClaimed"],
        professional_tax=n["professionalTax"],
        self_occupied_loan_interest=n["selfOccupiedLoanInterest"],
        rental_income=n["rentalIncome"],
        municipal_taxes_paid=n["municipalTaxesPaid"],
        let_out_loan_interest=n["letOutLoanInterest"],
        business_net_profit=n["businessNetProfit"],
        stcg_111a=n["stcg111A"],
        ltcg_112a=n["ltcg112A"],
        other_stcg=n["otherStcg"],
        savings_interest=n["savingsInterest"],
        fd_other_interest=n["fdOtherInterest"],
        dividend_income=n["dividendIncome"],
        unsupported_income_amount=n["unsupportedIncomeAmount"],
        unsupported_income_category=n["unsupportedIncomeCategory"],
    )
    db.session.add(rec)
    db.session.commit()
    return jsonify({"record": rec.to_dict()}), 201


@api_bp.put("/income/<int:record_id>")
@require_auth
def update_income(record_id: int):
    rec = IncomeRecord.query.filter_by(id=record_id, user_id=g.current_user.id).first()
    if not rec:
        return jsonify({"error": "Income record not found."}), 404
    data = _get_json_body()
    if data is None:
        return jsonify({"success": False, "error": "Invalid or missing JSON payload."}), 400
    try:
        n = validate_tax_payload(data)
    except ValidationError as exc:
        return jsonify({"success": False, "error": exc.message, "errors": exc.errors}), exc.status_code

    rec.financial_year = n["financialYear"]
    rec.label = sanitize_text(data.get("label") or rec.label, 80)
    rec.gross_salary = n["grossSalary"]
    rec.basic_plus_da = n["basicPlusDa"]
    rec.hra_received = n["hraReceived"]
    rec.rent_paid = n["rentPaid"]
    rec.lta_claimed = n["ltaClaimed"]
    rec.professional_tax = n["professionalTax"]
    rec.self_occupied_loan_interest = n["selfOccupiedLoanInterest"]
    rec.rental_income = n["rentalIncome"]
    rec.municipal_taxes_paid = n["municipalTaxesPaid"]
    rec.let_out_loan_interest = n["letOutLoanInterest"]
    rec.business_net_profit = n["businessNetProfit"]
    rec.stcg_111a = n["stcg111A"]
    rec.ltcg_112a = n["ltcg112A"]
    rec.other_stcg = n["otherStcg"]
    rec.savings_interest = n["savingsInterest"]
    rec.fd_other_interest = n["fdOtherInterest"]
    rec.dividend_income = n["dividendIncome"]
    rec.unsupported_income_amount = n["unsupportedIncomeAmount"]
    rec.unsupported_income_category = n["unsupportedIncomeCategory"]
    db.session.commit()
    return jsonify({"record": rec.to_dict()})


@api_bp.delete("/income/<int:record_id>")
@require_auth
def delete_income(record_id: int):
    rec = IncomeRecord.query.filter_by(id=record_id, user_id=g.current_user.id).first()
    if not rec:
        return jsonify({"error": "Income record not found."}), 404
    db.session.delete(rec)
    db.session.commit()
    return jsonify({"deleted": True})


@api_bp.get("/deductions")
@require_auth
def list_deductions():
    rows = DeductionRecord.query.filter_by(user_id=g.current_user.id).order_by(DeductionRecord.id.desc()).all()
    return jsonify({"records": [r.to_dict() for r in rows]})


@api_bp.post("/deductions")
@require_auth
def create_deduction():
    data = _get_json_body()
    if data is None:
        return jsonify({"success": False, "error": "Invalid or missing JSON payload."}), 400
    try:
        n = validate_tax_payload(data)
    except ValidationError as exc:
        return jsonify({"success": False, "error": exc.message, "errors": exc.errors}), exc.status_code

    label = sanitize_text(data.get("label") or f"{n['financialYear']} Deductions", 80)
    rec = DeductionRecord(
        user_id=g.current_user.id,
        financial_year=n["financialYear"],
        label=label,
        sec_80c=n["sec80C"],
        sec_80ccd_1b=n["sec80CCD1B"],
        sec_80ccd_2=n["sec80CCD2"],
        sec_80d_self=n["sec80DSelf"],
        sec_80d_parents=n["sec80DParents"],
        parents_senior=n["parentsSenior"],
        hra_claimed=n["hraReceived"],
        sec_24b=n["selfOccupiedLoanInterest"],
        sec_80e=n["sec80E"],
        sec_80g=n["sec80G"],
        sec_80tt=max(n["sec80TT"], n["sec80TTA"], n["sec80TTB"]),
        other_eligible_deductions=n["otherDeductions"],
    )
    db.session.add(rec)
    db.session.commit()
    return jsonify({"record": rec.to_dict()}), 201


@api_bp.delete("/deductions/<int:record_id>")
@require_auth
def delete_deduction(record_id: int):
    rec = DeductionRecord.query.filter_by(id=record_id, user_id=g.current_user.id).first()
    if not rec:
        return jsonify({"error": "Deduction record not found."}), 404
    db.session.delete(rec)
    db.session.commit()
    return jsonify({"deleted": True})


@api_bp.post("/tax/calculate")
@require_auth
def calculate_tax():
    data = _get_json_body()
    if data is None:
        return jsonify({"success": False, "error": "Request body must be a valid JSON object."}), 400
    try:
        normalized = validate_tax_payload(data)
    except ValidationError as exc:
        return jsonify({"success": False, "error": exc.message, "errors": exc.errors}), exc.status_code

    calc = calculate_taxes(normalized)
    recommendations = build_recommendation_analysis(normalized, calc)
    calc_id = None
    created_at_iso = None
    if data.get("save", True):
        title = sanitize_text(data.get("title") or f"{calc['financialYear']} Assessment", 100)
        row = TaxCalculation(
            user_id=g.current_user.id,
            financial_year=calc["financialYear"],
            rule_version=calc["ruleVersion"],
            title=title,
            input_json=json.dumps(normalized),
            result_json=json.dumps(calc),
            gross_income=calc["incomeSummary"]["totalGrossIncome"],
            total_deductions=calc["oldRegime"]["deductionsTotal"] + calc["oldRegime"]["exemptionsTotal"],
            old_taxable_income=calc["oldRegime"]["totalTaxableIncome"],
            new_taxable_income=calc["newRegime"]["totalTaxableIncome"],
            old_tax=calc["oldRegime"]["finalTaxLiability"],
            new_tax=calc["newRegime"]["finalTaxLiability"],
            recommended_regime=calc["recommendedRegime"],
            potential_savings=calc["taxSavings"],
        )
        db.session.add(row)
        db.session.flush()
        calc_id = row.id
        created_at_iso = row.created_at.isoformat() if row.created_at else None
        db.session.add(
            TaxHistory(
                user_id=g.current_user.id,
                calculation_id=calc_id,
                action_type="CALCULATION",
                summary=f"{calc['financialYear']}: Recommended {calc['recommendedRegime'].upper()} Regime",
            )
        )
        db.session.commit()

    summary = build_tax_summary(
        normalized,
        calc,
        calculation_id=calc_id,
        calculation_date=created_at_iso,
    )

    rec_label = (
        "Old" if calc["recommendedRegime"] == "old" else ("New" if calc["recommendedRegime"] == "new" else "Tie")
    )

    return jsonify(
        {
            "success": True,
            "tax_year": calc["financialYear"],
            "rule_version": calc["ruleVersion"],
            "old_regime": _format_regime_summary(calc["oldRegime"]),
            "new_regime": _format_regime_summary(calc["newRegime"]),
            "recommended_regime": rec_label,
            "potential_savings": calc["taxSavings"],
            "calculationId": calc_id,
            "input": normalized,
            "calculation": calc,
            "recommendations": recommendations,
            "summary": summary,
        }
    )


@api_bp.get("/tax/compare")
@require_auth
def compare_tax():
    calc_id_param = request.args.get("calculationId") or request.args.get("calculation_id")
    if calc_id_param is not None:
        try:
            calc_id = int(calc_id_param)
        except ValueError:
            return jsonify({"success": False, "error": "Invalid calculationId query parameter."}), 400
        row = TaxCalculation.query.filter_by(id=calc_id, user_id=g.current_user.id).first()
    else:
        row = TaxCalculation.query.filter_by(user_id=g.current_user.id).order_by(TaxCalculation.id.desc()).first()

    if not row:
        return jsonify({"success": False, "error": "No saved tax calculation found to compare."}), 404

    calc = json.loads(row.result_json)
    tax_diff = calc["oldRegime"]["finalTaxLiability"] - calc["newRegime"]["finalTaxLiability"]
    rec_label = (
        "Old" if calc["recommendedRegime"] == "old" else ("New" if calc["recommendedRegime"] == "new" else "Tie")
    )

    return jsonify(
        {
            "success": True,
            "calculation_id": row.id,
            "tax_year": calc["financialYear"],
            "assessment_year": calc["assessmentYear"],
            "rule_version": calc.get("ruleVersion", row.rule_version),
            "old_regime": _format_regime_summary(calc["oldRegime"]),
            "new_regime": _format_regime_summary(calc["newRegime"]),
            "tax_difference": abs(tax_diff),
            "recommended_regime": rec_label,
            "potential_savings": calc["taxSavings"],
            "breakeven_deductions_for_old": calc.get("breakevenDeductionsForOld"),
            "comparison_narrative": calc.get("comparisonNarrative"),
            "assumptions": calc.get("assumptions", []),
            "calculation": calc,
        }
    )


@api_bp.get("/tax/summary/<int:calc_id>")
@require_auth
def get_tax_summary(calc_id: int):
    row = TaxCalculation.query.filter_by(id=calc_id, user_id=g.current_user.id).first()
    if not row:
        return jsonify({"success": False, "error": "Calculation not found."}), 404

    calc_input = json.loads(row.input_json)
    calc_result = json.loads(row.result_json)

    summary = build_tax_summary(
        calc_input,
        calc_result,
        calculation_id=row.id,
        calculation_date=row.created_at.isoformat() if row.created_at else None,
    )

    summary["recommended_regime"] = calc_result["recommendedRegime"]
    return jsonify({"success": True, "summary": summary})


@api_bp.post("/tax/optimize")
@require_auth
def optimize_tax():
    data = _get_json_body()
    if data is None:
        return jsonify({"success": False, "error": "Invalid or missing JSON payload."}), 400
    try:
        normalized = validate_tax_payload(data)
    except ValidationError as exc:
        return jsonify({"success": False, "error": exc.message, "errors": exc.errors}), exc.status_code
    calc = calculate_taxes(normalized)
    recommendations = build_recommendation_analysis(normalized, calc)
    return jsonify(
        {
            "success": True,
            "financialYear": calc["financialYear"],
            "ruleVersion": calc["ruleVersion"],
            "optimisationOpportunities": calc["optimisationOpportunities"],
            "recommendations": recommendations,
            "oldRegimeTax": calc["oldRegime"]["finalTaxLiability"],
            "newRegimeTax": calc["newRegime"]["finalTaxLiability"],
            "recommendedRegime": calc["recommendedRegime"],
        }
    )


@api_bp.get("/tax/history")
@require_auth
def get_history():
    rows = TaxCalculation.query.filter_by(user_id=g.current_user.id).order_by(TaxCalculation.id.desc()).all()
    return jsonify(
        {
            "calculations": [
                {
                    "id": r.id,
                    "financialYear": r.financial_year,
                    "ruleVersion": r.rule_version,
                    "title": r.title,
                    "grossIncome": r.gross_income,
                    "totalDeductions": r.total_deductions,
                    "oldTaxableIncome": r.old_taxable_income,
                    "newTaxableIncome": r.new_taxable_income,
                    "oldTax": r.old_tax,
                    "newTax": r.new_tax,
                    "recommendedRegime": r.recommended_regime,
                    "potentialSavings": r.potential_savings,
                    "input": json.loads(r.input_json),
                    "result": json.loads(r.result_json),
                    "createdAt": r.created_at.isoformat() if r.created_at else None,
                }
                for r in rows
            ]
        }
    )


@api_bp.delete("/tax/history/<int:calc_id>")
@require_auth
def delete_history(calc_id: int):
    row = TaxCalculation.query.filter_by(id=calc_id, user_id=g.current_user.id).first()
    if not row:
        return jsonify({"error": "Calculation not found."}), 404
    db.session.delete(row)
    db.session.commit()
    return jsonify({"deleted": True})


@api_bp.get("/tax/report/<int:calc_id>")
@require_auth
def download_calculation_report_pdf(calc_id: int):
    calc = TaxCalculation.query.filter_by(id=calc_id, user_id=g.current_user.id).first()
    if not calc:
        return jsonify({"success": False, "error": "Calculation not found."}), 404

    result_data = json.loads(calc.result_json)
    generated_at = calc.created_at.isoformat() if calc.created_at else ""
    report_title = f"{calc.title} — Tax Advisory Report"
    pdf_bytes = generate_tax_report_pdf(
        report_title,
        g.current_user.full_name,
        g.current_user.email,
        generated_at,
        result_data,
        calculation_id=calc.id,
    )
    return Response(
        pdf_bytes,
        mimetype="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="tax_calculation_{calc.id}.pdf"'},
    )


@api_bp.get("/ai/history")
@require_auth
def ai_history():
    rows = AIConversation.query.filter_by(user_id=g.current_user.id).order_by(AIConversation.id.asc()).all()
    return jsonify(
        {
            "messages": [
                {"id": r.id, "role": r.role, "message": r.message, "created_at": r.created_at.isoformat()}
                for r in rows
            ]
        }
    )


@api_bp.delete("/ai/history")
@require_auth
def clear_ai_history():
    AIConversation.query.filter_by(user_id=g.current_user.id).delete()
    db.session.commit()
    return jsonify({"cleared": True})


def _handle_ai_question():
    data = _get_json_body()

    if data is None:
        return jsonify({
            "success": False,
            "error": "Invalid or missing JSON payload."
        }), 400

    question = sanitize_text(
        data.get("question") or data.get("message") or "",
        2000
    )

    if not question:
        return jsonify({
            "success": False,
            "error": "Please enter a question."
        }), 400

    if not check_rate_limit(g.current_user.id):
        return jsonify({
            "success": False,
            "error": "Rate limit exceeded. Please wait before asking again."
        }), 429

    user_id = g.current_user.id
    calc_id_param = data.get("calculationId") or data.get("calculation_id")

    # Read the user's profile.
    p = g.current_user.profile

    profile_ctx = {
        "ageGroup": p.age_group if p else "below60",
        "employmentType": p.employment_type if p else "salaried",
        "isMetro": p.is_metro if p else True,
        "isGovtEmployee": p.is_govt_employee if p else False,
        "defaultFy": p.default_fy if p else "FY 2025-26",
    }

    # Identify the financial year mentioned in the question.
    fy_match = re.search(
        r"FY\s*(2024-25|2025-26)",
        question,
        re.IGNORECASE
    )

    requested_fy = (
        f"FY {fy_match.group(1)}"
        if fy_match
        else profile_ctx["defaultFy"]
    )

    # Read an explicitly requested saved tax calculation, if supplied.
    latest = None

    if calc_id_param is not None:
        try:
            latest = TaxCalculation.query.filter_by(
                id=int(calc_id_param),
                user_id=user_id
            ).first()
        except (TypeError, ValueError):
            return jsonify({
                "success": False,
                "error": "Invalid calculationId."
            }), 400

        if not latest:
            return jsonify({
                "success": False,
                "error": "Calculation not found."
            }), 404

    else:
        latest = TaxCalculation.query.filter_by(
            user_id=user_id
        ).order_by(
            TaxCalculation.id.desc()
        ).first()

    latest_calc = (
        json.loads(latest.result_json)
        if latest
        else None
    )

    # Find the latest saved income record for the requested year.
    income_record = IncomeRecord.query.filter_by(
        user_id=user_id,
        financial_year=requested_fy
    ).order_by(
        IncomeRecord.id.desc()
    ).first()

    # If no year-specific record exists and no year was explicitly
    # requested, use the latest available income record.
    if not income_record and not fy_match:
        income_record = IncomeRecord.query.filter_by(
            user_id=user_id
        ).order_by(
            IncomeRecord.id.desc()
        ).first()

    saved_income_context = None

    if income_record:
        financial_year = income_record.financial_year

        # Find the latest matching deduction record.
        deduction_record = DeductionRecord.query.filter_by(
            user_id=user_id,
            financial_year=financial_year
        ).order_by(
            DeductionRecord.id.desc()
        ).first()

        # Build tax input from the saved records.
        tax_input = {
            "financialYear": financial_year,
            "ageGroup": profile_ctx["ageGroup"],
            "employmentType": profile_ctx["employmentType"],
            "isMetro": profile_ctx["isMetro"],
            "isGovtEmployee": profile_ctx["isGovtEmployee"],

            "grossSalary": income_record.gross_salary or 0,
            "basicPlusDa": income_record.basic_plus_da or 0,
            "hraReceived": income_record.hra_received or 0,
            "rentPaid": income_record.rent_paid or 0,
            "ltaClaimed": income_record.lta_claimed or 0,
            "professionalTax": income_record.professional_tax or 0,

            "selfOccupiedLoanInterest": (
                income_record.self_occupied_loan_interest or 0
            ),
            "rentalIncome": income_record.rental_income or 0,
            "municipalTaxesPaid": income_record.municipal_taxes_paid or 0,
            "letOutLoanInterest": income_record.let_out_loan_interest or 0,

            "businessNetProfit": income_record.business_net_profit or 0,
            "stcg111A": income_record.stcg_111a or 0,
            "ltcg112A": income_record.ltcg_112a or 0,
            "otherStcg": income_record.other_stcg or 0,

            "savingsInterest": income_record.savings_interest or 0,
            "fdOtherInterest": income_record.fd_other_interest or 0,
            "dividendIncome": income_record.dividend_income or 0,

            "unsupportedIncomeAmount": (
                income_record.unsupported_income_amount or 0
            ),
            "unsupportedIncomeCategory": (
                income_record.unsupported_income_category or ""
            ),

            "sec80C": deduction_record.sec_80c if deduction_record else 0,
            "sec80CCD1B": (
                deduction_record.sec_80ccd_1b if deduction_record else 0
            ),
            "sec80CCD2": (
                deduction_record.sec_80ccd_2 if deduction_record else 0
            ),
            "sec80DSelf": (
                deduction_record.sec_80d_self if deduction_record else 0
            ),
            "sec80DParents": (
                deduction_record.sec_80d_parents if deduction_record else 0
            ),
            "parentsSenior": (
                deduction_record.parents_senior
                if deduction_record else False
            ),
            "sec80E": deduction_record.sec_80e if deduction_record else 0,
            "sec80G": deduction_record.sec_80g if deduction_record else 0,
            "sec80TT": deduction_record.sec_80tt if deduction_record else 0,
            "otherDeductions": (
                deduction_record.other_eligible_deductions
                if deduction_record else 0
            ),
        }

        normalized_input = validate_tax_payload(
            tax_input,
            default_fy=financial_year
        )

        # Calculate old and new regimes using the existing tax engine.
        saved_calculation = calculate_taxes(normalized_input)

        saved_income_context = {
            "financialYear": financial_year,
            "incomeRecordId": income_record.id,
            "incomeLabel": income_record.label,
            "grossSalary": income_record.gross_salary or 0,
            "incomeRecord": income_record.to_dict(),
            "deductionRecordId": (
                deduction_record.id if deduction_record else None
            ),
            "deductionRecord": (
                deduction_record.to_dict()
                if deduction_record else None
            ),
            "deterministicCalculation": saved_calculation,
        }

        # Use the saved income calculation unless an explicit
        # calculation ID was supplied by the frontend.
        if calc_id_param is None:
            latest_calc = saved_calculation

    # Retrieve recent conversation history.
    history = [
        {
            "role": r.role,
            "message": r.message
        }
        for r in AIConversation.query.filter_by(
            user_id=user_id
        ).order_by(
            AIConversation.id.desc()
        ).limit(10).all()
    ][::-1]

    try:
        print("AI DEBUG: Calling Gemini...")
        print(
            "AI DEBUG: Saved income found:",
            income_record.id if income_record else None
        )

        reply = generate_tax_advice(
            question,
            history,
            latest_calc,
            profile_ctx,
            saved_income_context
        )

        print("AI DEBUG: Gemini response received.")

    except ValidationError as exc:
        return jsonify({
            "success": False,
            "error": exc.message,
            "errors": exc.errors
        }), exc.status_code

    except GeminiServiceError as exc:
        print("AI DEBUG ERROR:", str(exc))
        return jsonify({
            "success": False,
            "error": str(exc)
        }), exc.status_code

    except Exception:
        import traceback
        traceback.print_exc()

        return jsonify({
            "success": False,
            "error": "Unexpected AI backend error. Check Flask terminal."
        }), 500

    ctx_id = latest.id if latest else None

    db.session.add(
        AIConversation(
            user_id=user_id,
            role="user",
            message=question,
            context_calculation_id=ctx_id
        )
    )

    assistant_msg = AIConversation(
        user_id=user_id,
        role="assistant",
        message=reply,
        context_calculation_id=ctx_id
    )

    db.session.add(assistant_msg)
    db.session.commit()

    return jsonify({
        "success": True,
        "reply": reply,
        "answer": reply,
        "messageId": assistant_msg.id,
        "usedCalculationId": ctx_id,
        "usedIncomeRecordId": (
            income_record.id if income_record else None
        ),
        "usedFinancialYear": (
            income_record.financial_year if income_record else None
        )
    })


@api_bp.post("/ai/ask")
@require_auth
def ai_ask():
    return _handle_ai_question()


@api_bp.post("/ai/recommendations")
@require_auth
def ai_recommendations():
    data = _get_json_body() or {}
    if not check_rate_limit(g.current_user.id):
        return jsonify({"success": False, "error": "Rate limit exceeded. Please wait before requesting again."}), 429

    calc_id_param = data.get("calculationId") or data.get("calculation_id")
    if calc_id_param is not None:
        try:
            row = TaxCalculation.query.filter_by(id=int(calc_id_param), user_id=g.current_user.id).first()
        except (TypeError, ValueError):
            return jsonify({"success": False, "error": "Invalid calculationId."}), 400
        if not row:
            return jsonify({"success": False, "error": "Calculation not found."}), 404
    else:
        row = TaxCalculation.query.filter_by(user_id=g.current_user.id).order_by(TaxCalculation.id.desc()).first()

    if not row:
        return jsonify({"success": False, "error": "Save a tax calculation first to generate personalized recommendations."}), 400

    calc_input = json.loads(row.input_json)
    calc_result = json.loads(row.result_json)
    det_recs = build_recommendation_analysis(calc_input, calc_result)

    p = g.current_user.profile
    profile_ctx = {
        "ageGroup": p.age_group if p else "below60",
        "employmentType": p.employment_type if p else "salaried",
        "isMetro": p.is_metro if p else True,
        "defaultFy": p.default_fy if p else "FY 2025-26",
    }

    ai_explanation = None
    ai_error = None
    try:
        ai_explanation = generate_personalized_recommendations(calc_result, det_recs, profile_ctx)
    except GeminiServiceError as exc:
        ai_error = str(exc)

    return jsonify(
        {
            "success": True,
            "calculation_id": row.id,
            "tax_year": calc_result["financialYear"],
            "rule_version": calc_result.get("ruleVersion"),
            "recommendations": det_recs,
            "ai_explanation": ai_explanation,
            "ai_available": ai_explanation is not None,
            "ai_error": ai_error,
        }
    )


@api_bp.get("/reports")
@require_auth
def list_reports():
    rows = (
        db.session.query(GeneratedReport, TaxCalculation)
        .join(TaxCalculation, TaxCalculation.id == GeneratedReport.calculation_id)
        .filter(GeneratedReport.user_id == g.current_user.id)
        .order_by(GeneratedReport.id.desc())
        .all()
    )
    return jsonify(
        {
            "reports": [
                {
                    "id": r.id,
                    "calculation_id": r.calculation_id,
                    "report_title": r.report_title,
                    "financial_year": r.financial_year,
                    "file_name": r.file_name or f"tax_report_{r.id}.pdf",
                    "file_format": r.file_format,
                    "file_size_bytes": r.file_size_bytes,
                    "created_at": r.created_at.isoformat(),
                    "old_tax": c.old_tax,
                    "new_tax": c.new_tax,
                    "recommended_regime": c.recommended_regime,
                    "potential_savings": c.potential_savings,
                }
                for r, c in rows
            ]
        }
    )


@api_bp.post("/reports/generate")
@require_auth
def create_report():
    data = _get_json_body() or {}
    try:
        calc_id = int(data.get("calculationId") or 0)
    except (TypeError, ValueError):
        return jsonify({"error": "Invalid calculationId."}), 400
    calc = TaxCalculation.query.filter_by(id=calc_id, user_id=g.current_user.id).first()
    if not calc:
        return jsonify({"error": "Calculation not found."}), 404

    title = sanitize_text(data.get("reportTitle") or f"{calc.title} — Tax Advisory Report", 120)
    pdf_bytes = generate_tax_report_pdf(
        title,
        g.current_user.full_name,
        g.current_user.email,
        calc.created_at.isoformat() if calc.created_at else "",
        json.loads(calc.result_json),
        calculation_id=calc.id,
    )
    rep = GeneratedReport(
        user_id=g.current_user.id,
        calculation_id=calc.id,
        report_title=title,
        financial_year=calc.financial_year,
        file_name=f"tax_report_calc_{calc.id}.pdf",
        file_format="application/pdf",
        file_size_bytes=len(pdf_bytes),
    )
    db.session.add(rep)
    db.session.commit()
    return (
        jsonify(
            {
                "report": {
                    "id": rep.id,
                    "calculation_id": rep.calculation_id,
                    "report_title": rep.report_title,
                    "financial_year": rep.financial_year,
                    "file_name": rep.file_name,
                    "file_format": rep.file_format,
                    "file_size_bytes": rep.file_size_bytes,
                    "created_at": rep.created_at.isoformat(),
                    "old_tax": calc.old_tax,
                    "new_tax": calc.new_tax,
                    "recommended_regime": calc.recommended_regime,
                    "potential_savings": calc.potential_savings,
                }
            }
        ),
        201,
    )


@api_bp.delete("/reports/<int:report_id>")
@require_auth
def delete_report(report_id: int):
    rep = GeneratedReport.query.filter_by(id=report_id, user_id=g.current_user.id).first()
    if not rep:
        return jsonify({"error": "Report not found."}), 404
    db.session.delete(rep)
    db.session.commit()
    return jsonify({"deleted": True})


@api_bp.get("/reports/<int:report_id>/pdf")
@require_auth
def download_pdf(report_id: int):
    rep = GeneratedReport.query.filter_by(id=report_id, user_id=g.current_user.id).first()
    if not rep:
        return jsonify({"error": "Report not found."}), 404
    calc = TaxCalculation.query.filter_by(id=rep.calculation_id, user_id=g.current_user.id).first()
    if not calc:
        return jsonify({"error": "Calculation not found."}), 404
    pdf_bytes = generate_tax_report_pdf(
        rep.report_title,
        g.current_user.full_name,
        g.current_user.email,
        rep.created_at.isoformat(),
        json.loads(calc.result_json),
        calculation_id=calc.id,
    )
    return Response(
        pdf_bytes,
        mimetype="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="tax_report_{rep.id}.pdf"'},
    )
