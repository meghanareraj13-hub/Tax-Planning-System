# Tax Saving Assistant
## AI-Powered Tax Planning and Optimisation System

A full-stack web application for Indian income tax planning. It helps users manage income and deductions, calculate tax liabilities, compare Old and New Tax Regimes, receive AI-powered tax explanations, and download PDF financial reports.

## 1. Technology Stack

### Frontend
- React 19
- TypeScript
- Vite
- Tailwind CSS
- Recharts
- Lucide React

### Backend
- Python
- Flask 3.1
- Flask-SQLAlchemy
- SQLAlchemy
- SQLite
- Werkzeug

### AI and Reporting
- Google Gemini API
- ReportLab for PDF generation

### Testing
- Pytest
- TypeScript test runner

## 2. Project Architecture

The project uses a React frontend connected to a Flask REST API.

- Frontend development server: `http://localhost:3000`
- Flask backend server: `http://127.0.0.1:5000`
- Backend API base URL: `http://127.0.0.1:5000/api`
- Database: SQLite

The frontend communicates with the backend through the API service located at `src/services/api.ts`.

## 3. Project Features

### 3.1 Landing Page and Authentication
- Responsive application landing page.
- User registration and login.
- Authentication API integration.
- Secure password hashing.
- Bearer-token-based authentication.

### 3.2 Tax Planning Dashboard
- Dashboard displaying tax-related information.
- Income and deduction management.
- Income record creation, updating and deletion.
- Tax calculation for supported financial years.
- Old and New Tax Regime comparison.
- Recommended regime and estimated tax savings.
- Tax calculation history and charts.

### 3.3 AI Tax Assistant
- Gemini-powered tax assistance.
- Conversational tax chatbot.
- AI-generated tax explanations.
- Context-aware responses using saved tax calculations.
- Tax-saving recommendations.

### 3.4 Financial Reports
- Generate tax financial reports.
- Download calculation reports in PDF format.
- View generated report records.
- Report download functionality.

### 3.5 Responsive Interface
- Responsive dashboard layout.
- Mobile-friendly navigation.
- Responsive income forms and tax calculation pages.

## 4. Tax Calculation Features

The deterministic tax engine supports:
- Financial Year 2024-25.
- Financial Year 2025-26.
- Old Tax Regime calculations.
- New Tax Regime calculations.
- Standard deductions.
- Eligible Chapter VI-A deductions.
- HRA and LTA exemptions.
- Section 87A rebate and marginal relief.
- Surcharge and Health and Education Cess.
- Tax regime comparison and recommendations.
- Validation and warnings for unsupported income categories.

Detailed tax-rule documentation is available in:

`docs/TAX_RULES_VERIFICATION.md`

## 5. Project Folder Structure

```text
Tax-Planning-System-main/
│
├── backend/
│   ├── app/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── tax_engine/
│   │   ├── models/
│   │   └── utils/
│   ├── tests/
│   ├── requirements.txt
│   └── run.py
│
├── docs/
│   └── TAX_RULES_VERIFICATION.md
│
├── src/
│   ├── services/
│   │   └── api.ts
│   ├── tax_engine/
│   └── ...
│
├── tests/
├── server.ts
├── package.json
├── README.md
├── .env.example
└── .gitignore
```

## 6. Installation and Setup

### Prerequisites
- Python 3.14 or compatible Python version.
- Node.js and npm.
- Git.
- Google Gemini API key for AI functionality.

### Step 1: Install Frontend Dependencies

Open PowerShell in the project root:

```powershell
npm install
```

### Step 2: Create and Activate Python Environment

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

### Step 3: Install Backend Dependencies

```powershell
pip install -r backend\requirements.txt
```

### Step 4: Configure Environment Variables

Create or update the `.env` file in the project root.

Add your Gemini API key:

```env
GEMINI_API_KEY=your_gemini_api_key
```

Do not commit actual API keys or secret credentials to GitHub.

### Step 5: Start the Flask Backend

```powershell
python backend\run.py
```

Backend address:

`http://127.0.0.1:5000`

Health endpoint:

`http://127.0.0.1:5000/api/health`

### Step 6: Start the Frontend

Open another terminal in the project root:

```powershell
npm run dev
```

Frontend address:

`http://localhost:3000`

Keep both servers running while using the application.

## 7. API Integration

The frontend API service is located at:

`src/services/api.ts`

The API service connects to the Flask backend at:

`http://127.0.0.1:5000/api`

Main API functionality includes:

| Feature | API Endpoint |
|---|---|
| Health check | GET `/api/health` |
| Registration | POST `/api/auth/register` |
| Login | POST `/api/auth/login` |
| Logout | POST `/api/auth/logout` |
| User profile | GET `/api/profile` |
| Income records | GET/POST `/api/income` |
| Deduction records | GET/POST `/api/deductions` |
| Tax preview | POST `/api/tax/preview` |
| Tax calculation | POST `/api/tax/calculate` |
| Tax comparison | GET `/api/tax/compare` |
| Tax history | GET `/api/tax/history` |
| AI assistance | POST `/api/ai/ask` |
| AI recommendations | POST `/api/ai/recommendations` |
| Reports | GET `/api/reports` |
| Generate report | POST `/api/reports/generate` |
| Download calculation PDF | GET `/api/tax/report/{calculation_id}` |

## 8. Testing

### Backend Tests

Activate the virtual environment and run:

```powershell
python -m pytest backend\tests -v
```

The backend test suite includes:
- Authentication and API integration.
- Tax calculation.
- Deduction validation.
- Tax regime comparison.
- Tax rebate and marginal relief.
- Tax recommendation logic.
- Input validation.

### Frontend Tests

Run:

```powershell
npm test
```

### TypeScript Check

Run:

```powershell
npm run lint
```

### Production Build Check

Run:

```powershell
npm run build
```

## 9. Security and Data Handling

- Passwords are securely hashed.
- Authenticated API requests use bearer tokens.
- Authentication tokens are maintained in memory by the frontend API service.
- User-specific records are handled through the backend.
- Environment files containing credentials must not be shared publicly.
- Tax calculations are intended for planning and educational purposes.

## 10. Important Disclaimer

This application provides estimated tax calculations and AI-generated tax explanations for educational and tax-planning purposes.

Actual tax liability may depend on individual circumstances and applicable income tax provisions. Users should verify their calculations with a qualified Chartered Accountant before filing income tax returns.

## 11. Development and Submission

The project includes the React frontend, Flask backend, tax calculation engine, AI integration, database functionality, automated tests, and tax-rule documentation.

The implementation and validation of the frontend dashboard and AI integration are covered under Milestone 4.

