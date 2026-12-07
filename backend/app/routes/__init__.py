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
from app.services.gemini_service import check_rate_limit, generate_tax_advice
from app.services.pdf_service import generate_tax_report_pdf
from app.tax_engine.calculator import calculate_taxes, normalize_tax_input
from app.tax_engine.rules import TAX_RULES_BY_FY

api_bp = Blueprint("api", __name__, url_prefix="/api")
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


@api_bp.get("/health")
def health():
    return jsonify({"status": "ok", "service": "tax-saving-assistant", "backend": "flask-sqlalchemy"})


@api_bp.get("/tax/rules")
def tax_rules():
    return jsonify({"rules": TAX_RULES_BY_FY})


@api_bp.post("/tax/preview")
def tax_preview():
    data = request.get_json(silent=True) or {}
    return jsonify({"calculation": calculate_taxes(data)})


@api_bp.post("/auth/register")
def register():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    full_name = str(data.get("fullName", "")).strip()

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
    data = request.get_json(silent=True) or {}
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
    data = request.get_json(silent=True) or {}
    u = g.current_user
    p = u.profile
    if not p:
        p = UserProfile(user_id=u.id)
        db.session.add(p)

    full_name = str(data.get("fullName", u.full_name)).strip()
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
    p.pan_masked = str(data.get("panMasked", "")).strip().upper()[:10]
    db.session.commit()
    return jsonify({"profile": {"fullName": u.full_name, "email": u.email, "ageGroup": p.age_group, "employmentType": p.employment_type, "isMetro": p.is_metro, "isGovtEmployee": p.is_govt_employee, "defaultFy": p.default_fy, "panMasked": p.pan_masked}})


@api_bp.get("/income")
@require_auth
def list_income():
    rows = IncomeRecord.query.filter_by(user_id=g.current_user.id).order_by(IncomeRecord.id.desc()).all()
    return jsonify(
        {
            "records": [
                {
                    "id": r.id,
                    "financial_year": r.financial_year,
                    "label": r.label,
                    "gross_salary": r.gross_salary,
                    "basic_plus_da": r.basic_plus_da,
                    "hra_received": r.hra_received,
                    "rent_paid": r.rent_paid,
                    "lta_claimed": r.lta_claimed,
                    "professional_tax": r.professional_tax,
                    "self_occupied_loan_interest": r.self_occupied_loan_interest,
                    "rental_income": r.rental_income,
                    "municipal_taxes_paid": r.municipal_taxes_paid,
                    "let_out_loan_interest": r.let_out_loan_interest,
                    "business_net_profit": r.business_net_profit,
                    "stcg_111a": r.stcg_111a,
                    "ltcg_112a": r.ltcg_112a,
                    "other_stcg": r.other_stcg,
                    "savings_interest": r.savings_interest,
                    "fd_other_interest": r.fd_other_interest,
                    "dividend_income": r.dividend_income,
                    "unsupported_income_amount": r.unsupported_income_amount,
                    "unsupported_income_category": r.unsupported_income_category,
                }
                for r in rows
            ]
        }
    )


@api_bp.post("/income")
@require_auth
def create_income():
    data = request.get_json(silent=True) or {}
    n = normalize_tax_input(data)
    rec = IncomeRecord(
        user_id=g.current_user.id,
        financial_year=n["financialYear"],
        label=str(data.get("label") or f"{n['financialYear']} Income").strip()[:80],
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
    return jsonify({"record": {"id": rec.id, "label": rec.label, "financial_year": rec.financial_year}}), 201


@api_bp.put("/income/<int:record_id>")
@require_auth
def update_income(record_id: int):
    rec = IncomeRecord.query.filter_by(id=record_id, user_id=g.current_user.id).first()
    if not rec:
        return jsonify({"error": "Income record not found."}), 404
    data = request.get_json(silent=True) or {}
    n = normalize_tax_input(data)
    rec.financial_year = n["financialYear"]
    rec.label = str(data.get("label") or rec.label).strip()[:80]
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
    return jsonify({"record": {"id": rec.id, "label": rec.label, "financial_year": rec.financial_year}})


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
    return jsonify(
        {
            "records": [
                {
                    "id": r.id,
                    "financial_year": r.financial_year,
                    "label": r.label,
                    "sec_80c": r.sec_80c,
                    "sec_80ccd_1b": r.sec_80ccd_1b,
                    "sec_80ccd_2": r.sec_80ccd_2,
                    "sec_80d_self": r.sec_80d_self,
                    "sec_80d_parents": r.sec_80d_parents,
                    "parents_senior": r.parents_senior,
                    "sec_80e": r.sec_80e,
                    "sec_80g": r.sec_80g,
                    "sec_80tt": r.sec_80tt,
                }
                for r in rows
            ]
        }
    )


@api_bp.post("/deductions")
@require_auth
def create_deduction():
    data = request.get_json(silent=True) or {}
    n = normalize_tax_input(data)
    rec = DeductionRecord(
        user_id=g.current_user.id,
        financial_year=n["financialYear"],
        label=str(data.get("label") or f"{n['financialYear']} Deductions").strip()[:80],
        sec_80c=n["sec80C"],
        sec_80ccd_1b=n["sec80CCD1B"],
        sec_80ccd_2=n["sec80CCD2"],
        sec_80d_self=n["sec80DSelf"],
        sec_80d_parents=n["sec80DParents"],
        parents_senior=n["parentsSenior"],
        sec_80e=n["sec80E"],
        sec_80g=n["sec80G"],
        sec_80tt=n["sec80TT"],
    )
    db.session.add(rec)
    db.session.commit()
    return jsonify({"record": {"id": rec.id, "label": rec.label, "financial_year": rec.financial_year}}), 201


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
def calculate_and_save():
    data = request.get_json(silent=True) or {}
    normalized = normalize_tax_input(data)
    calc = calculate_taxes(normalized)
    calc_id = None
    if data.get("save", True):
        title = str(data.get("title") or f"{calc['financialYear']} Assessment").strip()[:100]
        row = TaxCalculation(
            user_id=g.current_user.id,
            financial_year=calc["financialYear"],
            title=title,
            input_json=json.dumps(normalized),
            result_json=json.dumps(calc),
            gross_income=calc["incomeSummary"]["totalGrossIncome"],
            old_tax=calc["oldRegime"]["finalTaxLiability"],
            new_tax=calc["newRegime"]["finalTaxLiability"],
            recommended_regime=calc["recommendedRegime"],
            potential_savings=calc["taxSavings"],
        )
        db.session.add(row)
        db.session.flush()
        calc_id = row.id
        db.session.add(
            TaxHistory(
                user_id=g.current_user.id,
                calculation_id=calc_id,
                action_type="CALCULATION",
                summary=f"{calc['financialYear']}: Recommended {calc['recommendedRegime'].upper()} Regime",
            )
        )
        db.session.commit()
    return jsonify({"calculationId": calc_id, "input": normalized, "calculation": calc})


@api_bp.post("/tax/optimize")
@require_auth
def optimize_tax():
    data = request.get_json(silent=True) or {}
    normalized = normalize_tax_input(data)
    calc = calculate_taxes(normalized)
    return jsonify(
        {
            "financialYear": calc["financialYear"],
            "optimisationOpportunities": calc["optimisationOpportunities"],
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
                    "title": r.title,
                    "grossIncome": r.gross_income,
                    "oldTax": r.old_tax,
                    "newTax": r.new_tax,
                    "recommendedRegime": r.recommended_regime,
                    "potentialSavings": r.potential_savings,
                    "input": json.loads(r.input_json),
                    "result": json.loads(r.result_json),
                    "createdAt": r.created_at.isoformat(),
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


@api_bp.get("/ai/history")
@require_auth
def ai_history():
    rows = AIConversation.query.filter_by(user_id=g.current_user.id).order_by(AIConversation.id.asc()).all()
    return jsonify(
        {"messages": [{"id": r.id, "role": r.role, "message": r.message, "created_at": r.created_at.isoformat()} for r in rows]}
    )


@api_bp.delete("/ai/history")
@require_auth
def clear_ai_history():
    AIConversation.query.filter_by(user_id=g.current_user.id).delete()
    db.session.commit()
    return jsonify({"cleared": True})


@api_bp.post("/ai/chat")
@require_auth
def ai_chat():
    data = request.get_json(silent=True) or {}
    question = str(data.get("message", "")).strip()
    if not question:
        return jsonify({"error": "Please enter a question."}), 400
    if not check_rate_limit(g.current_user.id):
        return jsonify({"error": "Rate limit exceeded. Please wait before asking again."}), 429

    latest = TaxCalculation.query.filter_by(user_id=g.current_user.id).order_by(TaxCalculation.id.desc()).first()
    latest_calc = json.loads(latest.result_json) if latest else None
    p = g.current_user.profile
    profile_ctx = {
        "ageGroup": p.age_group if p else "below60",
        "employmentType": p.employment_type if p else "salaried",
        "isMetro": p.is_metro if p else True,
        "defaultFy": p.default_fy if p else "FY 2025-26",
    }
    history = [{"role": r.role, "message": r.message} for r in AIConversation.query.filter_by(user_id=g.current_user.id).order_by(AIConversation.id.desc()).limit(10).all()][::-1]

    try:
        reply = generate_tax_advice(question, history, latest_calc, profile_ctx)
    except Exception as exc:
        return jsonify({"error": str(exc)}), 502

    ctx_id = latest.id if latest else None
    db.session.add(AIConversation(user_id=g.current_user.id, role="user", message=question, context_calculation_id=ctx_id))
    assistant_msg = AIConversation(user_id=g.current_user.id, role="assistant", message=reply, context_calculation_id=ctx_id)
    db.session.add(assistant_msg)
    db.session.commit()
    return jsonify({"reply": reply, "messageId": assistant_msg.id, "usedCalculationId": ctx_id})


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
    data = request.get_json(silent=True) or {}
    calc_id = int(data.get("calculationId") or 0)
    calc = TaxCalculation.query.filter_by(id=calc_id, user_id=g.current_user.id).first()
    if not calc:
        return jsonify({"error": "Calculation not found."}), 404
    title = str(data.get("reportTitle") or f"{calc.title} — Tax Advisory Report").strip()[:120]
    rep = GeneratedReport(user_id=g.current_user.id, calculation_id=calc.id, report_title=title, financial_year=calc.financial_year)
    db.session.add(rep)
    db.session.commit()
    return jsonify(
        {
            "report": {
                "id": rep.id,
                "calculation_id": rep.calculation_id,
                "report_title": rep.report_title,
                "financial_year": rep.financial_year,
                "created_at": rep.created_at.isoformat(),
                "old_tax": calc.old_tax,
                "new_tax": calc.new_tax,
                "recommended_regime": calc.recommended_regime,
                "potential_savings": calc.potential_savings,
            }
        }
    ), 201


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
    )
    return Response(
        pdf_bytes,
        mimetype="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="tax_report_{rep.id}.pdf"'},
    )
