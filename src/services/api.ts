import { TaxCalculationOutput, TaxInput } from '../tax_engine/types.ts';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || '/api';

// In-memory session token (never persisted to localStorage/sessionStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export class ApiClientError extends Error {
  statusCode: number;
  fieldErrors?: Record<string, string>;

  constructor(
    message: string,
    statusCode = 0,
    fieldErrors?: Record<string, string>,
    cause?: unknown
  ) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    if (fieldErrors && Object.keys(fieldErrors).length > 0) {
      this.fieldErrors = fieldErrors;
    }
  }
}

export function getErrorMessage(
  err: unknown,
  fallback = 'An unexpected error occurred. Please try again.'
): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message.trim();
  }
  return fallback;
}

const GENERIC_NETWORK_MESSAGES = new Set([
  'Failed to fetch',
  'fetch failed',
  'Load failed',
  'NetworkError when attempting to fetch resource.',
]);

async function performFetch(url: string, options: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(url, options);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiClientError(
        'Request timed out or was cancelled. Please try again.',
        0,
        undefined,
        err
      );
    }
    const rawDetail = err instanceof Error ? err.message.trim() : '';
    const hasSafeSpecificDetail =
      Boolean(rawDetail) &&
      !GENERIC_NETWORK_MESSAGES.has(rawDetail) &&
      !/https?:\/\//i.test(rawDetail);
    const message = hasSafeSpecificDetail
      ? `Unable to reach the server (${rawDetail}). Please check your connection and try again.`
      : 'Unable to reach the server. Please check your connection and try again.';
    throw new ApiClientError(message, 0, undefined, err);
  }
}

async function parseApiErrorResponse(
  res: Response,
  fallbackMessage: string
): Promise<ApiClientError> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return new ApiClientError(fallbackMessage, res.status);
  }

  const data = (await res.json().catch(() => null)) as {
    error?: unknown;
    message?: unknown;
    errors?: unknown;
  } | null;

  const fieldErrors: Record<string, string> = {};
  if (data?.errors && typeof data.errors === 'object' && !Array.isArray(data.errors)) {
    for (const [key, value] of Object.entries(data.errors as Record<string, unknown>)) {
      if (typeof value === 'string' && value.trim()) {
        fieldErrors[key] = value.trim();
      }
    }
  }

  const baseMessage =
    typeof data?.error === 'string' && data.error.trim()
      ? data.error.trim()
      : typeof data?.message === 'string' && data.message.trim()
      ? data.message.trim()
      : Object.values(fieldErrors)[0] || fallbackMessage;

  const extraFieldMessages = Object.values(fieldErrors).filter((msg) => msg !== baseMessage);
  const fullMessage =
    extraFieldMessages.length > 0
      ? `${baseMessage} (${extraFieldMessages.join(' ')})`
      : baseMessage;

  return new ApiClientError(
    fullMessage,
    res.status,
    Object.keys(fieldErrors).length > 0 ? fieldErrors : undefined
  );
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await performFetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    throw await parseApiErrorResponse(res, `Request failed (${res.status})`);
  }

  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return {} as T;
}

export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
}

export interface UserProfileData {
  fullName: string;
  email: string;
  ageGroup: 'below60' | 'senior' | 'super_senior';
  employmentType: 'salaried' | 'self_employed' | 'business' | 'pensioner';
  isMetro: boolean;
  isGovtEmployee: boolean;
  defaultFy: 'FY 2024-25' | 'FY 2025-26';
  panMasked: string;
}

export interface SavedIncomeRecord {
  id: number;
  financial_year: 'FY 2024-25' | 'FY 2025-26';
  label: string;
  gross_salary: number;
  basic_plus_da: number;
  hra_received: number;
  rent_paid: number;
  lta_claimed: number;
  professional_tax: number;
  self_occupied_loan_interest: number;
  rental_income: number;
  municipal_taxes_paid: number;
  let_out_loan_interest: number;
  business_net_profit: number;
  stcg_111a: number;
  ltcg_112a: number;
  other_stcg: number;
  savings_interest: number;
  fd_other_interest: number;
  dividend_income: number;
  unsupported_income_amount: number;
  unsupported_income_category: string;
  created_at: string;
}

export interface SavedDeductionRecord {
  id: number;
  financial_year: 'FY 2024-25' | 'FY 2025-26';
  label: string;
  sec_80c: number;
  sec_80ccd_1b: number;
  sec_80ccd_2: number;
  sec_80d_self: number;
  sec_80d_parents: number;
  parents_senior: number;
  sec_80e: number;
  sec_80g: number;
  sec_80tt: number;
  created_at: string;
}

export interface SavedCalculation {
  id: number;
  financialYear: 'FY 2024-25' | 'FY 2025-26';
  ruleVersion?: string;
  title: string;
  grossIncome: number;
  totalDeductions?: number;
  oldTax: number;
  newTax: number;
  recommendedRegime: 'old' | 'new' | 'tie';
  potentialSavings: number;
  input: TaxInput;
  result: TaxCalculationOutput;
  createdAt: string;
}

export interface AIMessageItem {
  id: number;
  role: 'user' | 'assistant';
  message: string;
  context_calculation_id?: number | null;
  created_at: string;
}

export interface GeneratedReportItem {
  id: number;
  calculation_id: number;
  report_title: string;
  financial_year: string;
  file_name?: string;
  file_format?: string;
  file_size_bytes?: number;
  created_at: string;
  old_tax?: number;
  new_tax?: number;
  recommended_regime?: string;
  potential_savings?: number;
}

export interface DeductionCatalogResponse {
  success: boolean;
  tax_year: string;
  financial_year: string;
  assessment_year: string;
  rule_version: string;
  verification_status?: string;
  source_references: string[];
  categories: Array<{
    section: string;
    name: string;
    old_regime_limit: string | number | Record<string, number>;
    new_regime_limit: string | number;
    old_regime_eligible: boolean;
    new_regime_eligible: boolean;
    eligibility?: string;
  }>;
}

export interface TaxSummaryResponse {
  success: boolean;
  summary: {
    calculationId: number | null;
    calculationDate: string | null;
    taxYear: string;
    assessmentYear: string;
    ruleVersion: string;
    grossTotalIncome: number;
    totalEligibleDeductions: {
      oldRegime: number;
      newRegime: number;
    };
    oldRegimeTaxableIncome: number;
    newRegimeTaxableIncome: number;
    oldRegimeTaxLiability: number;
    newRegimeTaxLiability: number;
    recommendedTaxRegime: string;
    estimatedPotentialSavings: number;
    recommendationDetails: {
      financialYear: string;
      ruleVersion: string;
      recommendedRegime: string;
      recommendedRegimeLabel: string;
      estimatedSavings: number;
      reasons: string[];
      unusedDeductionOpportunities: Array<{
        section: string;
        title: string;
        remainingHeadroom: number;
        estimatedTaxSavingsOld: number;
        estimatedTaxSavingsNew: number;
        recommendation: string;
        suitabilityNote: string;
      }>;
      missingInformation: string[];
    };
    assumptions: string[];
    disclaimer: string;
  };
}

export interface AIRecommendationsResponse {
  success: boolean;
  calculation_id: number;
  tax_year: string;
  rule_version?: string;
  recommendations: {
    financialYear: string;
    ruleVersion: string;
    recommendedRegime: string;
    recommendedRegimeLabel: string;
    estimatedSavings: number;
    reasons: string[];
    unusedDeductionOpportunities: Array<{
      section: string;
      title: string;
      remainingHeadroom: number;
      estimatedTaxSavingsOld: number;
      estimatedTaxSavingsNew: number;
      recommendation: string;
      suitabilityNote: string;
    }>;
    missingInformation: string[];
  };
  ai_explanation: string | null;
  ai_available: boolean;
  ai_error: string | null;
}

export const api = {
  // Public
  previewTax(input: Partial<TaxInput>) {
    return request<{ calculation: TaxCalculationOutput }>('/tax/preview', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  // Auth
  register(payload: { fullName: string; email: string; password: string }) {
    return request<{ token: string; user: AuthUser }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  login(payload: { email: string; password: string }) {
    return request<{ token: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  logout() {
    return request<{ message: string }>('/auth/logout', { method: 'POST' });
  },

  // Profile
  getProfile() {
    return request<{ profile: UserProfileData }>('/profile');
  },
  updateProfile(profile: Partial<UserProfileData>) {
    return request<{ profile: UserProfileData }>('/profile', {
      method: 'PUT',
      body: JSON.stringify(profile),
    });
  },

  // Income
  listIncome() {
    return request<{ records: SavedIncomeRecord[] }>('/income');
  },
  createIncome(payload: Partial<TaxInput> & { label: string }) {
    return request<{ record: SavedIncomeRecord }>('/income', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateIncome(id: number, payload: Partial<TaxInput> & { label: string }) {
    return request<{ record: SavedIncomeRecord }>(`/income/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
  deleteIncome(id: number) {
    return request<{ deleted: boolean }>(`/income/${id}`, { method: 'DELETE' });
  },

  // Deductions
  listDeductions() {
    return request<{ records: SavedDeductionRecord[] }>('/deductions');
  },
  createDeduction(payload: Partial<TaxInput> & { label: string }) {
    return request<{ record: SavedDeductionRecord }>('/deductions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  deleteDeduction(id: number) {
    return request<{ deleted: boolean }>(`/deductions/${id}`, { method: 'DELETE' });
  },

  // Tax Calculation & History
  getDeductionCatalog(taxYear?: string) {
    const q = taxYear ? `?tax_year=${encodeURIComponent(taxYear)}` : '';
    return request<DeductionCatalogResponse>(`/tax/deductions${q}`);
  },
  calculateTax(payload: Partial<TaxInput> & { title?: string; save?: boolean }) {
    return request<{
      success?: boolean;
      calculationId: number | null;
      input: TaxInput;
      calculation: TaxCalculationOutput;
      summary?: TaxSummaryResponse['summary'];
    }>('/tax/calculate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  compareRegimes(calculationId?: number) {
    const q = calculationId ? `?calculationId=${calculationId}` : '';
    return request<{
      success: boolean;
      calculation_id: number;
      tax_year: string;
      assessment_year: string;
      rule_version: string;
      recommended_regime: string;
      potential_savings: number;
      calculation: TaxCalculationOutput;
    }>(`/tax/compare${q}`);
  },
  getTaxSummary(calculationId: number) {
    return request<TaxSummaryResponse>(`/tax/summary/${calculationId}`);
  },
  getTaxHistory() {
    return request<{ calculations: SavedCalculation[] }>('/tax/history');
  },
  deleteCalculation(id: number) {
    return request<{ deleted: boolean }>(`/tax/history/${id}`, { method: 'DELETE' });
  },

  // AI Advisor
  getAiHistory() {
    return request<{ messages: AIMessageItem[] }>('/ai/history');
  },
  clearAiHistory() {
    return request<{ cleared: boolean }>('/ai/history', { method: 'DELETE' });
  },
  sendAiMessage(message: string, calculationId?: number) {
    return request<{ reply: string; answer?: string; messageId: number; usedCalculationId: number | null }>(
      '/ai/ask',
      {
        method: 'POST',
        body: JSON.stringify({ question: message, message, calculationId }),
      }
    );
  },
  getAiRecommendations(calculationId?: number) {
    return request<AIRecommendationsResponse>('/ai/recommendations', {
      method: 'POST',
      body: JSON.stringify(calculationId ? { calculationId } : {}),
    });
  },

  // Reports
  listReports() {
    return request<{ reports: GeneratedReportItem[] }>('/reports');
  },
  generateReport(payload: { calculationId: number; reportTitle?: string }) {
    return request<{ report: GeneratedReportItem }>('/reports/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  deleteReport(id: number) {
    return request<{ deleted: boolean }>(`/reports/${id}`, { method: 'DELETE' });
  },
  async downloadCalculationPdf(calculationId: number, filename = `tax_calculation_${calculationId}`) {
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const res = await performFetch(`${API_BASE}/tax/report/${calculationId}`, { headers });
    if (!res.ok) {
      throw await parseApiErrorResponse(res, 'Failed to download calculation PDF report.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename.replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`;
    document.body.appendChild(a);
    try {
      a.click();
    } finally {
      a.remove();
      URL.revokeObjectURL(url);
    }
  },
  async downloadReportPdf(reportId: number, filename: string) {
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const res = await performFetch(`${API_BASE}/reports/${reportId}/pdf`, { headers });
    if (!res.ok) {
      throw await parseApiErrorResponse(res, 'Failed to download PDF report.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename.replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`;
    document.body.appendChild(a);
    try {
      a.click();
    } finally {
      a.remove();
      URL.revokeObjectURL(url);
    }
  },
};
