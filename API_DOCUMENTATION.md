# Tax Saving Assistant – API Documentation

## 1. Project Overview

The Tax Saving Assistant provides REST APIs for Indian income tax calculation, Old vs New Tax Regime comparison, income and deduction management, AI-powered tax assistance, and PDF report generation.

**Backends:** Express (`server.ts`, same-origin `/api`) & Python Flask + SQLAlchemy (`backend/`, `http://127.0.0.1:5000/api`)  
**Database:** SQLite  
**API Base URL:** `/api` (Express runtime) or `http://127.0.0.1:5000/api` (standalone Flask backend)  
**Data Format:** JSON  
**Authentication:** Bearer Token

## 2. Authentication

The application uses session-based token authentication.

After successful registration or login, the API returns a session token.

For protected endpoints, include the token in the request header:

```http
Authorization: Bearer YOUR_SESSION_TOKEN
Content-Type: application/json
```

Session tokens expire after 7 days.

### Authentication Endpoints

| Method | Endpoint | Description | Authentication |
|---|---|---|---|
| POST | `/auth/register` | Register a new user | Not required |
| POST | `/auth/login` | Log in | Not required |
| POST | `/auth/logout` | Log out | Required |
| GET | `/auth/me` | Get logged-in user details | Required |

### Registration Request

```json
{
  "fullName": "Test User",
  "email": "test@example.com",
  "password": "example123"
}
```

### Login Request

```json
{
  "email": "test@example.com",
  "password": "example123"
}
```

### Successful Authentication Response

```json
{
  "token": "SESSION_TOKEN",
  "user": {
    "id": 1,
    "email": "test@example.com",
    "fullName": "Test User"
  }
}
```

## 3. Health and Tax Information APIs

| Method | Endpoint | Description | Authentication |
|---|---|---|---|
| GET | `/health` | Check backend status | Not required |
| GET | `/tax/rules` | Retrieve tax rules | Not required |
| GET | `/tax/deductions` | Retrieve deduction catalog | Not required |
| POST | `/tax/preview` | Calculate tax without saving | Not required |

### Get Tax Deduction Catalog

Example:

```http
GET /api/tax/deductions?tax_year=FY%202025-26
```

Supported tax years are returned by the API.

### Tax Preview Request

```json
{
  "financialYear": "FY 2025-26",
  "ageGroup": "below60",
  "employmentType": "salaried",
  "grossSalary": 600000,
  "basicPlusDa": 240000,
  "hraReceived": 120000,
  "rentPaid": 60000,
  "professionalTax": 2500,
  "sec80C": 0,
  "sec80DSelf": 0
}
```

The preview endpoint returns a calculation without saving it to the user's calculation history.

## 4. User Profile APIs

| Method | Endpoint | Description |
|---|---|---|
| GET | `/profile` | Retrieve user profile |
| PUT | `/profile` | Update user profile |

Both endpoints require authentication.

### Update Profile Request

```json
{
  "fullName": "Test User",
  "ageGroup": "below60",
  "employmentType": "salaried",
  "isMetro": true,
  "isGovtEmployee": false,
  "defaultFy": "FY 2025-26",
  "panMasked": ""
}
```

## 5. Income Management APIs

| Method | Endpoint | Description |
|---|---|---|
| GET | `/income` | Retrieve income records |
| POST | `/income` | Add an income record |
| PUT | `/income/{record_id}` | Update an income record |
| DELETE | `/income/{record_id}` | Delete an income record |

All income endpoints require authentication.

### Income Request Example

```json
{
  "financialYear": "FY 2025-26",
  "label": "Annual Salary",
  "ageGroup": "below60",
  "employmentType": "salaried",
  "grossSalary": 600000,
  "basicPlusDa": 240000,
  "hraReceived": 120000,
  "rentPaid": 60000,
  "ltaClaimed": 0,
  "professionalTax": 2500,
  "selfOccupiedLoanInterest": 0,
  "rentalIncome": 0,
  "municipalTaxesPaid": 0,
  "letOutLoanInterest": 0,
  "businessNetProfit": 0,
  "stcg111A": 0,
  "ltcg112A": 0,
  "otherStcg": 0,
  "savingsInterest": 0,
  "fdOtherInterest": 0,
  "dividendIncome": 0
}
```

The API validates and stores income information for the authenticated user.

## 6. Deduction Management APIs

| Method | Endpoint | Description |
|---|---|---|
| GET | `/deductions` | Retrieve deduction records |
| POST | `/deductions` | Add a deduction record |
| DELETE | `/deductions/{record_id}` | Delete a deduction record |

All deduction endpoints require authentication.

### Deduction Request Example

```json
{
  "financialYear": "FY 2025-26",
  "label": "Annual Deductions",
  "sec80C": 100000,
  "sec80CCD1B": 0,
  "sec80CCD2": 0,
  "sec80DSelf": 10000,
  "sec80DParents": 0,
  "parentsSenior": false,
  "sec80E": 0,
  "sec80G": 0,
  "sec80TT": 0,
  "sec80TTA": 0,
  "sec80TTB": 0,
  "otherDeductions": 0
}
```

## 7. Tax Calculation and Comparison APIs

| Method | Endpoint | Description |
|---|---|---|
| POST | `/tax/calculate` | Calculate tax under both regimes |
| GET | `/tax/compare` | Compare saved tax calculations |
| GET | `/tax/summary/{calc_id}` | Retrieve calculation summary |
| POST | `/tax/optimize` | Generate tax-saving opportunities |
| GET | `/tax/history` | Retrieve calculation history |
| DELETE | `/tax/history/{calc_id}` | Delete a saved calculation |

All these endpoints require authentication.

### Tax Calculation Request

```json
{
  "financialYear": "FY 2025-26",
  "ageGroup": "below60",
  "employmentType": "salaried",
  "grossSalary": 600000,
  "basicPlusDa": 240000,
  "hraReceived": 120000,
  "rentPaid": 60000,
  "professionalTax": 2500,
  "sec80C": 0,
  "sec80DSelf": 0,
  "save": true,
  "title": "My Tax Calculation"
}
```

The `save` property controls whether the calculation is stored. It defaults to `true`.

### Tax Calculation Response

The response includes:

- Tax year and rule version
- Old regime calculation summary
- New regime calculation summary
- Recommended tax regime
- Potential tax savings
- Calculation ID
- Detailed calculation results
- Tax-saving recommendations
- Tax summary

### Compare Tax Regimes

Example:

```http
GET /api/tax/compare?calculationId=1
```

If no calculation ID is supplied, the API uses the user's latest saved calculation.

The comparison response includes:

- Old regime taxable income and tax
- New regime taxable income and tax
- Tax difference
- Recommended regime
- Potential savings
- Break-even deduction information, when available
- Comparison narrative and assumptions

## 8. AI Tax Assistant APIs

| Method | Endpoint | Description |
|---|---|---|
| GET | `/ai/history` | Retrieve AI conversation history |
| DELETE | `/ai/history` | Clear AI conversation history |
| POST | `/ai/chat` | Send a question to the AI assistant |
| POST | `/ai/ask` | Send a question to the AI assistant |
| POST | `/ai/recommendations` | Generate personalized recommendations |

All AI endpoints require authentication.

### Ask AI Request

```json
{
  "question": "Compare my Old and New Tax Regimes.",
  "calculationId": 1
}
```

The `calculationId` is optional. If omitted, the assistant uses the latest saved calculation when available.

### AI Response Example

```json
{
  "success": true,
  "reply": "Based on your saved calculation...",
  "answer": "Based on your saved calculation...",
  "messageId": 10,
  "usedCalculationId": 1,
  "usedIncomeRecordId": 2,
  "usedFinancialYear": "FY 2025-26"
}

*Note: `usedIncomeRecordId` and `usedFinancialYear` are returned by the Flask backend when saved income context is used.*
```

### AI Recommendation Request

```json
{
  "calculationId": 1
}
```

The response includes deterministic recommendations and, when available, an AI-generated explanation.

AI requests are subject to rate limiting.

## 9. PDF Report APIs

| Method | Endpoint | Description |
|---|---|---|
| GET | `/tax/report/{calc_id}` | Download a calculation PDF |
| GET | `/reports` | List generated reports |
| POST | `/reports/generate` | Generate and save a report |
| DELETE | `/reports/{report_id}` | Delete a report |
| GET | `/reports/{report_id}/pdf` | Download a saved report |

All report endpoints require authentication.

### Generate Report Request

```json
{
  "calculationId": 1,
  "reportTitle": "My Tax Advisory Report"
}
```

### Generate Report Response

The response includes:

- Report ID
- Calculation ID
- Report title
- Financial year
- File name
- File format
- File size
- Creation date
- Old and New regime tax values
- Recommended regime
- Potential savings

PDF download endpoints return a file with the `application/pdf` content type.

## 10. Tax Input Validation

The backend validates tax input before calculation.

### Supported Financial Years

- FY 2024-25
- FY 2025-26

### Age Groups

| Value | Description |
|---|---|
| `below60` | Below 60 years |
| `senior` | Senior citizen |
| `super_senior` | Super senior citizen |

### Employment Types

| Value | Description |
|---|---|
| `salaried` | Salaried employee |
| `self_employed` | Self-employed |
| `business` | Business owner |
| `pensioner` | Pensioner |

### Validation Rules

- Tax amounts must be non-negative numbers.
- Boolean values are not accepted as numeric amounts.
- Numeric values must be finite.
- Excessively large amounts are rejected.
- Invalid tax years and unsupported age or employment categories are rejected.
- Missing numeric fields default to zero.
- Missing financial year defaults to FY 2025-26.

The API also accepts selected snake_case aliases for tax input fields.

## 11. Common HTTP Status Codes

| Status Code | Meaning |
|---|---|
| 200 | Request successful |
| 201 | Resource created successfully |
| 400 | Invalid request or validation error |
| 401 | Authentication required or invalid session |
| 404 | Requested record not found |
| 409 | Account already exists |
| 429 | Rate limit exceeded |
| 500 | Unexpected server error |

Error responses generally contain an `error` message. Tax validation errors can also include an `errors` object identifying invalid fields.

## 12. Running the Backend

Navigate to the `backend/` directory in your project folder and activate your virtual environment, then run:

```bash
python run.py
```

The standalone Flask backend API will be available at:

```text
http://127.0.0.1:5000/api
```

### Health Check

```http
GET http://127.0.0.1:5000/api/health
```

Expected response:

```json
{
  "status": "ok",
  "service": "tax-saving-assistant",
  "backend": "flask-sqlalchemy"
}
```

## 13. Conclusion

The Tax Saving Assistant backend provides APIs for user authentication, profile management, income and deduction tracking, deterministic tax calculation, tax regime comparison, tax optimization, AI-powered assistance, calculation history, and PDF report generation.

These APIs connect the React frontend with both the Express (`server.ts`) and standalone Flask backends to support the application's tax planning workflow.