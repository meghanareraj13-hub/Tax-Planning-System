from datetime import datetime, timezone
from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()


class User(db.Model):
    __tablename__ = "users"
    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(255), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    full_name = db.Column(db.String(120), nullable=False)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    profile = db.relationship("UserProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")


class UserProfile(db.Model):
    __tablename__ = "user_profiles"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), unique=True, nullable=False)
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
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    token_hash = db.Column(db.String(128), unique=True, nullable=False, index=True)
    expires_at = db.Column(db.DateTime, nullable=False)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))


class IncomeRecord(db.Model):
    __tablename__ = "income_records"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    financial_year = db.Column(db.String(20), nullable=False)
    label = db.Column(db.String(100), nullable=False)
    gross_salary = db.Column(db.Float, default=0)
    basic_plus_da = db.Column(db.Float, default=0)
    hra_received = db.Column(db.Float, default=0)
    rent_paid = db.Column(db.Float, default=0)
    lta_claimed = db.Column(db.Float, default=0)
    professional_tax = db.Column(db.Float, default=0)
    self_occupied_loan_interest = db.Column(db.Float, default=0)
    rental_income = db.Column(db.Float, default=0)
    municipal_taxes_paid = db.Column(db.Float, default=0)
    let_out_loan_interest = db.Column(db.Float, default=0)
    business_net_profit = db.Column(db.Float, default=0)
    stcg_111a = db.Column(db.Float, default=0)
    ltcg_112a = db.Column(db.Float, default=0)
    other_stcg = db.Column(db.Float, default=0)
    savings_interest = db.Column(db.Float, default=0)
    fd_other_interest = db.Column(db.Float, default=0)
    dividend_income = db.Column(db.Float, default=0)
    unsupported_income_amount = db.Column(db.Float, default=0)
    unsupported_income_category = db.Column(db.String(120), default="")
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))


class DeductionRecord(db.Model):
    __tablename__ = "deduction_records"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    financial_year = db.Column(db.String(20), nullable=False)
    label = db.Column(db.String(100), nullable=False)
    sec_80c = db.Column(db.Float, default=0)
    sec_80ccd_1b = db.Column(db.Float, default=0)
    sec_80ccd_2 = db.Column(db.Float, default=0)
    sec_80d_self = db.Column(db.Float, default=0)
    sec_80d_parents = db.Column(db.Float, default=0)
    parents_senior = db.Column(db.Boolean, default=False)
    sec_80e = db.Column(db.Float, default=0)
    sec_80g = db.Column(db.Float, default=0)
    sec_80tt = db.Column(db.Float, default=0)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))


class TaxCalculation(db.Model):
    __tablename__ = "tax_calculations"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    financial_year = db.Column(db.String(20), nullable=False)
    title = db.Column(db.String(120), nullable=False)
    input_json = db.Column(db.Text, nullable=False)
    result_json = db.Column(db.Text, nullable=False)
    gross_income = db.Column(db.Float, nullable=False)
    old_tax = db.Column(db.Float, nullable=False)
    new_tax = db.Column(db.Float, nullable=False)
    recommended_regime = db.Column(db.String(16), nullable=False)
    potential_savings = db.Column(db.Float, nullable=False)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))


class TaxHistory(db.Model):
    __tablename__ = "tax_history"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    calculation_id = db.Column(db.Integer, db.ForeignKey("tax_calculations.id"), nullable=True)
    action_type = db.Column(db.String(32), nullable=False)
    summary = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))


class AIConversation(db.Model):
    __tablename__ = "ai_conversations"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    role = db.Column(db.String(16), nullable=False)
    message = db.Column(db.Text, nullable=False)
    context_calculation_id = db.Column(db.Integer, db.ForeignKey("tax_calculations.id"), nullable=True)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))


class GeneratedReport(db.Model):
    __tablename__ = "generated_reports"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    calculation_id = db.Column(db.Integer, db.ForeignKey("tax_calculations.id"), nullable=False)
    report_title = db.Column(db.String(150), nullable=False)
    financial_year = db.Column(db.String(20), nullable=False)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
