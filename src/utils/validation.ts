import { TaxInput } from '../tax_engine/types.ts';
import { normalizeTaxInput } from '../tax_engine/calculator.ts';

export const SUPPORTED_TAX_YEARS = ['FY 2024-25', 'FY 2025-26'] as const;
const VALID_AGE_GROUPS = new Set(['below60', 'senior', 'super_senior']);
const VALID_EMPLOYMENT_TYPES = new Set(['salaried', 'self_employed', 'business', 'pensioner']);
const VALID_INCOME_CATEGORIES = new Set([
  'salary',
  'house_property',
  'business',
  'capital_gains',
  'other_income',
]);

const NUMERIC_FIELDS = [
  'grossSalary',
  'basicPlusDa',
  'hraReceived',
  'rentPaid',
  'ltaClaimed',
  'professionalTax',
  'selfOccupiedLoanInterest',
  'rentalIncome',
  'municipalTaxesPaid',
  'letOutLoanInterest',
  'businessNetProfit',
  'stcg111A',
  'ltcg112A',
  'otherStcg',
  'savingsInterest',
  'fdOtherInterest',
  'dividendIncome',
  'unsupportedIncomeAmount',
  'sec80C',
  'sec80CCD1B',
  'sec80CCD2',
  'sec80DSelf',
  'sec80DParents',
  'sec80E',
  'sec80G',
  'sec80TT',
] as const;

export class ApiValidationError extends Error {
  errors: Record<string, string>;
  statusCode: number;

  constructor(message: string, errors: Record<string, string> = {}, statusCode = 400) {
    super(message);
    this.errors = errors;
    this.statusCode = statusCode;
  }
}

export function sanitizeText(value: unknown, maxLen = 120): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

const SNAKE_TO_CAMEL: Record<string, string> = {
  financial_year: 'financialYear',
  tax_year: 'financialYear',
  age_group: 'ageGroup',
  employment_type: 'employmentType',
  is_metro: 'isMetro',
  is_govt_employee: 'isGovtEmployee',
  gross_salary: 'grossSalary',
  salary_income: 'grossSalary',
  basic_plus_da: 'basicPlusDa',
  hra_received: 'hraReceived',
  hra: 'hraReceived',
  rent_paid: 'rentPaid',
  lta_claimed: 'ltaClaimed',
  professional_tax: 'professionalTax',
  self_occupied_loan_interest: 'selfOccupiedLoanInterest',
  sec_24b: 'selfOccupiedLoanInterest',
  house_property_income: 'rentalIncome',
  rental_income: 'rentalIncome',
  municipal_taxes_paid: 'municipalTaxesPaid',
  let_out_loan_interest: 'letOutLoanInterest',
  business_net_profit: 'businessNetProfit',
  business_income: 'businessNetProfit',
  stcg_111a: 'stcg111A',
  ltcg_112a: 'ltcg112A',
  other_stcg: 'otherStcg',
  capital_gains: 'otherStcg',
  savings_interest: 'savingsInterest',
  fd_other_interest: 'fdOtherInterest',
  other_income: 'fdOtherInterest',
  dividend_income: 'dividendIncome',
  unsupported_income_amount: 'unsupportedIncomeAmount',
  unsupported_income_category: 'unsupportedIncomeCategory',
  sec_80c: 'sec80C',
  sec_80ccd_1b: 'sec80CCD1B',
  sec_80ccd_2: 'sec80CCD2',
  sec_80d_self: 'sec80DSelf',
  sec_80d_parents: 'sec80DParents',
  parents_senior: 'parentsSenior',
  sec_80e: 'sec80E',
  sec_80g: 'sec80G',
  sec_80tt: 'sec80TT',
  sec_80tta: 'sec80TT',
  sec_80ttb: 'sec80TT',
};

export function validateTaxPayload(body: unknown): TaxInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiValidationError('Request body must be a valid JSON object.');
  }

  const incoming = body as Record<string, unknown>;
  const raw: Record<string, unknown> = { ...incoming };
  for (const [snakeKey, camelKey] of Object.entries(SNAKE_TO_CAMEL)) {
    if (snakeKey in incoming && !(camelKey in raw)) {
      raw[camelKey] = incoming[snakeKey];
    }
  }

  const errors: Record<string, string> = {};

  const fy = raw.financialYear;
  if (fy !== undefined && fy !== '' && !SUPPORTED_TAX_YEARS.includes(String(fy) as (typeof SUPPORTED_TAX_YEARS)[number])) {
    errors.financialYear = `Unsupported tax year '${String(fy)}'. Supported verified tax years: ${SUPPORTED_TAX_YEARS.join(', ')}.`;
  }

  const ageGroup = raw.ageGroup;
  if (ageGroup !== undefined && ageGroup !== '' && !VALID_AGE_GROUPS.has(String(ageGroup))) {
    errors.ageGroup = `Invalid ageGroup '${String(ageGroup)}'.`;
  }

  const empType = raw.employmentType;
  if (empType !== undefined && empType !== '' && !VALID_EMPLOYMENT_TYPES.has(String(empType))) {
    errors.employmentType = `Invalid employmentType '${String(empType)}'.`;
  }

  const explicitCategory = raw.incomeCategory;
  if (explicitCategory !== undefined && explicitCategory !== '') {
    if (!VALID_INCOME_CATEGORIES.has(String(explicitCategory).trim().toLowerCase())) {
      errors.incomeCategory = `Unsupported income category '${String(explicitCategory)}'.`;
    }
  }

  for (const field of NUMERIC_FIELDS) {
    const val = raw[field];
    if (val === undefined || val === null || val === '') continue;
    if (typeof val === 'boolean') {
      errors[field] = `Invalid numeric value for '${field}'.`;
      continue;
    }
    const num = Number(val);
    if (!Number.isFinite(num)) {
      errors[field] = `Invalid numeric value for '${field}'.`;
      continue;
    }
    if (num < 0) {
      errors[field] = `Negative value is not allowed for '${field}'.`;
    }
  }

  if (Object.keys(errors).length > 0) {
    const firstMsg = Object.values(errors)[0];
    throw new ApiValidationError(firstMsg, errors, 400);
  }

  return normalizeTaxInput({
    ...(raw as Partial<TaxInput>),
    financialYear: (fy ? String(fy) : 'FY 2025-26') as TaxInput['financialYear'],
    ageGroup: (ageGroup ? String(ageGroup) : 'below60') as TaxInput['ageGroup'],
    employmentType: (empType ? String(empType) : 'salaried') as TaxInput['employmentType'],
    unsupportedIncomeCategory: sanitizeText(raw.unsupportedIncomeCategory, 120),
  });
}
