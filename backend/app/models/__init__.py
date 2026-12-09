from __future__ import annotations

from datetime import datetime, timezone
from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(255), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    full_name = db.Column(db.String(120), nullable=False)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

    profile = db.relationship("UserProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")
    sessions = db.relationship("SessionToken", back_populates="user", cascade="all, delete-orphan")
    income_records = db.relationship("IncomeRecord", back_populates="user", cascade="all, delete-orphan")
    deduction_records = db.relationship("DeductionRecord", back_populates="user", cascade="all, delete-orphan")
    tax_calculations = db.relationship("TaxCalculation", back_populates="user", cascade="all, delete-orphan")
    tax_reports = db.relationship("GeneratedReport", back_populates="user", cascade="all, delete-orphan")
    ai_conversations = db.relationship("AIConversation", back_populates="user", cascade="all, delete-orphan")


class UserProfile(db.Model):
    __tablename__ = "user_profiles"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    age_group = db.Column(db.String(32), default="below60", nullable=False)
    employment_type = db.Column(db.String(32), default="salaried", nullable=False)
    is_metro = db.Column(db.Boolean, default=True, nullable=False)
    is_govt_employee = db.Column(db.Boolean, default=False, nullable=False)
    default_fy = db.Column(db.String(20), default="FY 2025-26", nullable=False)
    pan_masked = db.Column(db.String(16), default="")
    updated_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    user = db.relationship("User", back_populates="profile")


class SessionToken(db.Model):
    __tablename__ = "sessions"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = db.Column(db.String(128), unique=True, nullable=False, index=True)
    expires_at = db.Column(db.DateTime, nullable=False)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    user = db.relationship("User", back_populates="sessions")


class IncomeRecord(db.Model):
    __tablename__ = "income_records"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    financial_year = db.Column(db.String(20), nullable=False)
    label = db.Column(db.String(100), nullable=False)
    gross_salary = db.Column(db.Float, default=0.0, nullable=False)
    basic_plus_da = db.Column(db.Float, default=0.0, nullable=False)
    hra_received = db.Column(db.Float, default=0.0, nullable=False)
    rent_paid = db.Column(db.Float, default=0.0, nullable=False)
    lta_claimed = db.Column(db.Float, default=0.0, nullable=False)
    professional_tax = db.Column(db.Float, default=0.0, nullable=False)
    self_occupied_loan_interest = db.Column(db.Float, default=0.0, nullable=False)
    rental_income = db.Column(db.Float, default=0.0, nullable=False)
    municipal_taxes_paid = db.Column(db.Float, default=0.0, nullable=False)
    let_out_loan_interest = db.Column(db.Float, default=0.0, nullable=False)
    business_net_profit = db.Column(db.Float, default=0.0, nullable=False)
    stcg_111a = db.Column(db.Float, default=0.0, nullable=False)
    ltcg_112a = db.Column(db.Float, default=0.0, nullable=False)
    other_stcg = db.Column(db.Float, default=0.0, nullable=False)
    savings_interest = db.Column(db.Float, default=0.0, nullable=False)
    fd_other_interest = db.Column(db.Float, default=0.0, nullable=False)
    dividend_income = db.Column(db.Float, default=0.0, nullable=False)
    unsupported_income_amount = db.Column(db.Float, default=0.0, nullable=False)
    unsupported_income_category = db.Column(db.String(120), default="")
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    user = db.relationship("User", back_populates="income_records")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "user_id": self.user_id,
            "financial_year": self.financial_year,
            "label": self.label,
            "gross_salary": self.gross_salary,
            "basic_plus_da": self.basic_plus_da,
            "hra_received": self.hra_received,
            "rent_paid": self.rent_paid,
            "lta_claimed": self.lta_claimed,
            "professional_tax": self.professional_tax,
            "self_occupied_loan_interest": self.self_occupied_loan_interest,
            "rental_income": self.rental_income,
            "municipal_taxes_paid": self.municipal_taxes_paid,
            "let_out_loan_interest": self.let_out_loan_interest,
            "business_net_profit": self.business_net_profit,
            "stcg_111a": self.stcg_111a,
            "ltcg_112a": self.ltcg_112a,
            "other_stcg": self.other_stcg,
            "savings_interest": self.savings_interest,
            "fd_other_interest": self.fd_other_interest,
            "dividend_income": self.dividend_income,
            "unsupported_income_amount": self.unsupported_income_amount,
            "unsupported_income_category": self.unsupported_income_category,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class DeductionRecord(db.Model):
    __tablename__ = "deduction_records"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    financial_year = db.Column(db.String(20), nullable=False)
    label = db.Column(db.String(100), nullable=False)
    sec_80c = db.Column(db.Float, default=0.0, nullable=False)
    sec_80ccd_1b = db.Column(db.Float, default=0.0, nullable=False)
    sec_80ccd_2 = db.Column(db.Float, default=0.0, nullable=False)
    sec_80d_self = db.Column(db.Float, default=0.0, nullable=False)
    sec_80d_parents = db.Column(db.Float, default=0.0, nullable=False)
    parents_senior = db.Column(db.Boolean, default=False, nullable=False)
    hra_claimed = db.Column(db.Float, default=0.0, nullable=False)
    sec_24b = db.Column(db.Float, default=0.0, nullable=False)
    sec_80e = db.Column(db.Float, default=0.0, nullable=False)
    sec_80g = db.Column(db.Float, default=0.0, nullable=False)
    sec_80tt = db.Column(db.Float, default=0.0, nullable=False)
    other_eligible_deductions = db.Column(db.Float, default=0.0, nullable=False)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    user = db.relationship("User", back_populates="deduction_records")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "user_id": self.user_id,
            "financial_year": self.financial_year,
            "label": self.label,
            "sec_80c": self.sec_80c,
            "sec_80ccd_1b": self.sec_80ccd_1b,
            "sec_80ccd_2": self.sec_80ccd_2,
            "sec_80d_self": self.sec_80d_self,
            "sec_80d_parents": self.sec_80d_parents,
            "parents_senior": self.parents_senior,
            "hra_claimed": self.hra_claimed,
            "sec_24b": self.sec_24b,
            "sec_80e": self.sec_80e,
            "sec_80g": self.sec_80g,
            "sec_80tt": self.sec_80tt,
            "other_eligible_deductions": self.other_eligible_deductions,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class TaxCalculation(db.Model):
    __tablename__ = "tax_calculations"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    financial_year = db.Column(db.String(20), nullable=False)
    rule_version = db.Column(db.String(40), default="2025.1-FA-2025", nullable=False)
    title = db.Column(db.String(120), nullable=False)
    input_json = db.Column(db.Text, nullable=False)
    result_json = db.Column(db.Text, nullable=False)
    gross_income = db.Column(db.Float, nullable=False)
    total_deductions = db.Column(db.Float, default=0.0, nullable=False)
    old_taxable_income = db.Column(db.Float, default=0.0, nullable=False)
    new_taxable_income = db.Column(db.Float, default=0.0, nullable=False)
    old_tax = db.Column(db.Float, nullable=False)
    new_tax = db.Column(db.Float, nullable=False)
    recommended_regime = db.Column(db.String(16), nullable=False)
    potential_savings = db.Column(db.Float, nullable=False)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    user = db.relationship("User", back_populates="tax_calculations")
    reports = db.relationship("GeneratedReport", back_populates="calculation", cascade="all, delete-orphan")


class TaxHistory(db.Model):
    __tablename__ = "tax_history"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    calculation_id = db.Column(db.Integer, db.ForeignKey("tax_calculations.id", ondelete="CASCADE"), nullable=True)
    action_type = db.Column(db.String(32), nullable=False)
    summary = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))


class AIConversation(db.Model):
    __tablename__ = "ai_conversations"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role = db.Column(db.String(16), nullable=False)
    message = db.Column(db.Text, nullable=False)
    context_calculation_id = db.Column(db.Integer, db.ForeignKey("tax_calculations.id", ondelete="SET NULL"), nullable=True)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    user = db.relationship("User", back_populates="ai_conversations")


class GeneratedReport(db.Model):
    __tablename__ = "generated_reports"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    calculation_id = db.Column(db.Integer, db.ForeignKey("tax_calculations.id", ondelete="CASCADE"), nullable=False)
    report_title = db.Column(db.String(150), nullable=False)
    financial_year = db.Column(db.String(20), nullable=False)
    file_name = db.Column(db.String(180), default="", nullable=False)
    file_format = db.Column(db.String(40), default="application/pdf", nullable=False)
    file_size_bytes = db.Column(db.Integer, default=0, nullable=False)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    user = db.relationship("User", back_populates="tax_reports")
    calculation = db.relationship("TaxCalculation", back_populates="reports")


# Model aliases matching Milestone 2 terminology
Income = IncomeRecord
Deductions = DeductionRecord
TaxReport = GeneratedReport
