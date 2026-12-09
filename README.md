# Tax Saving Assistant — AI-Powered Tax Planning and Optimisation System

A full-stack Indian Income Tax planning, Old vs New Regime comparison, Chapter VI-A deduction optimisation, PDF reporting, and Gemini-powered tax advisory web application.

## Architecture Overview

This repository provides a dual-backend compatible architecture with a shared React + TypeScript + Vite frontend:

1. **Integrated Full-Stack Server (`/server.ts`, `/src/db/`, `/src/tax_engine/`, `/src/services/`)**:
   - Runs directly on Node.js + Express + `node:sqlite` + `@google/genai` (`gemini-4-hydrogen`) + `pdfkit` on port `3000` (with Vite middleware in dev).
2. **Python Flask + SQLAlchemy Backend (`/backend/`)**:
   - Complete modular Flask REST API (`Flask`, `Flask-SQLAlchemy`, `SQLite`, `Werkzeug`, `google-genai`, `reportlab`, `unittest`/`pytest`) ready for local Python execution on port `5000`.
   - Switch the frontend API adapter (`/src/services/api.ts`) to point to Flask by setting `VITE_API_BASE_URL=http://localhost:5000/api`.

## Features Implemented

- **Landing Page & Quick Preview**: Responsive fintech landing interface with a live server-backed Old vs New Regime preview calculator.
- **Authentication & Security**: User registration, sign-in, sign-out, `scrypt` password hashing, per-user SQLite isolation, Bearer session tokens kept in memory (never `localStorage`), and rate-limited server-side Gemini calls.
- **Dashboard**: Real calculated metrics from SQLite (Annual Gross Income, Taxable Income, Old vs New Regime Tax, Recommended Regime, Potential Savings, Recharts breakdowns, and history).
- **Income Management**: CRUD for Salary, HRA, House Property, Business/Profession, Capital Gains, Other Income, and explicit disclosure for unsupported categories (VDA/Crypto, Foreign Income, Gaming, Agricultural Income).
- **Deterministic Tax Calculator**: Decimal-based slab computation (`backend/app/tax_engine/calculator.py` and `src/tax_engine/calculator.ts`) for verified tax years (`FY 2024-25`, `FY 2025-26`), Section 87A rebate & marginal relief, surcharge with marginal relief, 4% Health & Education Cess, and documented rule versions.
- **Centralized Deduction Limits & Validation**: Dedicated deduction module (`backend/app/tax_engine/deductions.py`) covering 80C, 80D, 80CCD(1B), 80CCD(2), HRA, 24(b), 80E, 80TTA, and 80TTB with statutory caps, regime eligibility checks, mutual exclusion, and strict input validation (`backend/app/utils/validation.py` and `src/utils/validation.ts`).
- **Regime Comparison, Recommendations & Tax Summary**: Side-by-side comparison (`GET /api/tax/compare`), deduction catalog (`GET /api/tax/deductions`), deterministic recommendation engine, and 12-item structured Tax Summary (`GET /api/tax/summary/<id>`).
- **Gemini AI Tax Assistant**: Context-aware conversational advisor (`POST /api/ai/ask`, `POST /api/ai/chat`) and personalized explanation generator (`POST /api/ai/recommendations`) using `gemini-4-hydrogen` with graceful error handling when API keys are absent.
- **PDF Financial Reports**: Downloadable A4 PDF tax summaries generated on the server (`GET /api/tax/report/<calculation_id>` and `GET /api/reports/<id>/pdf`).

## Milestone 2 API Endpoints (Flask & Express Parity)

- `GET /api/tax/deductions?tax_year=FY+2025-26` — Statutory deduction catalog, limits, and rule references.
- `POST /api/tax/calculate` — Validate inputs, compute Old vs New tax deterministically, persist `TaxCalculation`, and return structured comparison + summary.
- `GET /api/tax/compare?calculationId=<id>` — Compare Old vs New Regime for latest or specified calculation.
- `GET /api/tax/history` — User-isolated calculation history.
- `GET /api/tax/summary/<calculation_id>` — 12-item structured Tax Summary with deterministic recommendations.
- `GET /api/tax/report/<calculation_id>` — Generate & download user-scoped PDF tax report.
- `POST /api/ai/ask` & `POST /api/ai/chat` — Context-aware Gemini AI Q&A over saved calculation figures.
- `POST /api/ai/recommendations` — Deterministic tax-saving opportunities paired with Gemini AI narrative explanation.

## Local Setup

### 1. Environment Configuration
Copy `.env.example` to `.env` and add your Gemini API key:
```bash
cp .env.example .env
# Set GEMINI_API_KEY="your-key"
```

### 2. Run Full-Stack Node/Express + React App
```bash
npm install
npm run dev
# Opens on http://localhost:3000
```

### 3. Run Python Flask Backend (Optional Local Execution)
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python run.py
# Runs Flask REST API on http://localhost:5000
```
To connect the Vite frontend to Flask, set `VITE_API_BASE_URL="http://localhost:5000/api"` in `.env`.

### 4. Run Automated Tests
```bash
# Node TypeScript Tax Engine & API Integration Tests
npm test

# Python Tax Engine, Validation, Deduction, Recommendation & Flask API Tests
python3 -m unittest discover -s backend/tests -v
```

## Git Integration Commands

To commit and push this project to `https://github.com/meghanareraj13-hub/Tax-Planning-System.git` without overwriting existing remote history:

```bash
git init
git remote add origin https://github.com/meghanareraj13-hub/Tax-Planning-System.git
git fetch origin
git checkout -b main
git pull --rebase origin main
git status
git add .
git commit -m "feat: implement complete Tax Saving Assistant full-stack system"
git push -u origin main
```

*(Ensure `.env`, `*.db`, and `generated_reports/` remain untracked via `.gitignore`.)*
