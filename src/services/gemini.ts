import { GoogleGenAI } from '@google/genai';
import { TaxCalculationOutput } from '../tax_engine/types.ts';

let aiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw Object.assign(
      new Error(
        'Gemini API key is not configured. Please set GEMINI_API_KEY in Settings > Secrets.'
      ),
      { statusCode: 503 }
    );
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

const rateLimitMap = new Map<number, { count: number; windowStart: number }>();
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 15;
const AI_REQUEST_TIMEOUT_MS = 30_000;
const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

function getGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
}

export function checkAiRateLimit(userId: number): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  for (const [id, item] of rateLimitMap.entries()) {
    if (now - item.windowStart > RATE_LIMIT_WINDOW_MS) {
      rateLimitMap.delete(id);
    }
  }
  const entry = rateLimitMap.get(userId);
  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    rateLimitMap.set(userId, { count: 1, windowStart: now });
    return { allowed: true };
  }
  if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
    const retryAfterSec = Math.ceil((RATE_LIMIT_WINDOW_MS - (now - entry.windowStart)) / 1000);
    return { allowed: false, retryAfterSec };
  }
  entry.count += 1;
  return { allowed: true };
}

async function generateWithTimeout(
  ai: GoogleGenAI,
  contents: string,
  systemInstruction: string
): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), AI_REQUEST_TIMEOUT_MS);
  try {
    const response = await ai.models.generateContent({
      model: getGeminiModel(),
      contents,
      config: {
        systemInstruction,
        abortSignal: controller.signal,
      },
    });
    const text = response.text?.trim();
    if (!text) {
      throw new Error('Gemini returned an empty response. Please try again.');
    }
    return text;
  } catch (err) {
    if (controller.signal.aborted) {
      throw Object.assign(new Error('Gemini request timed out.'), { statusCode: 504 });
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

export interface ChatHistoryItem {
  role: 'user' | 'assistant';
  message: string;
}

export async function generateTaxAdvice(params: {
  question: string;
  history: ChatHistoryItem[];
  latestCalculation: TaxCalculationOutput | null;
  profile: {
    ageGroup: string;
    employmentType: string;
    isMetro: boolean;
    defaultFy: string;
  };
}): Promise<string> {
  const ai = getAiClient();

  const contextSummary = params.latestCalculation
    ? JSON.stringify(
        {
          financialYear: params.latestCalculation.financialYear,
          assessmentYear: params.latestCalculation.assessmentYear,
          incomeSummary: params.latestCalculation.incomeSummary,
          oldRegime: {
            grossTotalIncome: params.latestCalculation.oldRegime.grossTotalIncome,
            exemptionsTotal: params.latestCalculation.oldRegime.exemptionsTotal,
            standardDeduction: params.latestCalculation.oldRegime.standardDeduction,
            deductionsTotal: params.latestCalculation.oldRegime.deductionsTotal,
            totalTaxableIncome: params.latestCalculation.oldRegime.totalTaxableIncome,
            rebate87A: params.latestCalculation.oldRegime.rebate87A,
            finalTaxLiability: params.latestCalculation.oldRegime.finalTaxLiability,
            effectiveTaxRate: params.latestCalculation.oldRegime.effectiveTaxRate,
          },
          newRegime: {
            grossTotalIncome: params.latestCalculation.newRegime.grossTotalIncome,
            standardDeduction: params.latestCalculation.newRegime.standardDeduction,
            deductionsTotal: params.latestCalculation.newRegime.deductionsTotal,
            totalTaxableIncome: params.latestCalculation.newRegime.totalTaxableIncome,
            rebate87A: params.latestCalculation.newRegime.rebate87A,
            marginalRelief87A: params.latestCalculation.newRegime.marginalRelief87A,
            finalTaxLiability: params.latestCalculation.newRegime.finalTaxLiability,
            effectiveTaxRate: params.latestCalculation.newRegime.effectiveTaxRate,
          },
          recommendedRegime: params.latestCalculation.recommendedRegime,
          taxSavings: params.latestCalculation.taxSavings,
          optimisationOpportunities: params.latestCalculation.optimisationOpportunities.map((o) => ({
            section: o.section,
            currentClaimed: o.currentClaimed,
            statutoryLimit: o.statutoryLimit,
            remainingHeadroom: o.remainingHeadroom,
            estimatedTaxSavingsOld: o.estimatedTaxSavingsOld,
            estimatedTaxSavingsNew: o.estimatedTaxSavingsNew,
          })),
          unsupportedCategories: params.latestCalculation.unsupportedCategories,
          simplifiedEstimates: params.latestCalculation.simplifiedEstimates,
        },
        null,
        2
      )
    : 'No tax calculation has been saved by the user yet.';

  const systemInstruction = `You are an Indian Income Tax Planning Advisor embedded inside the Tax Saving Assistant application.

STRICT RULES:
1. Never invent tax laws, sections, statutory limits, or guaranteed tax savings.
2. Rely ONLY on verified Indian Income Tax Act provisions (FY 2024-25 and FY 2025-26) and the deterministic calculation context supplied below. Never recompute final tax numbers differently from the deterministic engine output when referencing the user's saved calculation.
3. Explain clearly in plain, structured prose with INR formatting (₹) where helpful.
4. Never recommend purchasing financial/insurance/investment products solely for tax savings—always mention liquidity, risk horizon, or suitability trade-offs.
5. If key taxpayer details are missing (e.g. no saved calculation, missing rent/Basic+DA/age/parents' age), ask concise clarifying questions before giving specific conclusions.
6. Flag uncertain, edge-case, or unsupported categories (such as VDA/crypto u/s 115BBH, foreign income/DTAA, business depreciation, or capital gains grandfathering) and recommend Chartered Accountant verification.
7. End responses on complex interpretations with a brief one-line planning disclaimer (not a substitute for formal CA/ITR verification).

TAXPAYER PROFILE:
- Age Category: ${params.profile.ageGroup}
- Employment Type: ${params.profile.employmentType}
- Metro City Resident: ${params.profile.isMetro ? 'Yes' : 'No'}
- Default Financial Year: ${params.profile.defaultFy}

LATEST DETERMINISTIC TAX CALCULATION CONTEXT:
${contextSummary}`;

  const recentHistory = params.history
    .slice(-8)
    .map((h) => `${h.role === 'user' ? 'User' : 'Advisor'}: ${h.message}`)
    .join('\n\n');

  const prompt = recentHistory
    ? `Conversation history:\n${recentHistory}\n\nCurrent User Question: ${params.question}`
    : params.question;

  return generateWithTimeout(ai, prompt, systemInstruction);
}

export async function generatePersonalizedRecommendations(params: {
  latestCalculation: TaxCalculationOutput;
  deterministicRecommendations: Record<string, unknown>;
  profile: {
    ageGroup: string;
    employmentType: string;
    isMetro: boolean;
    defaultFy: string;
  };
}): Promise<string> {
  const ai = getAiClient();

  const systemInstruction = `You are an Indian Income Tax Planning Advisor embedded inside the Tax Saving Assistant application.

YOUR ROLE:
Explain and personalise the verified deterministic calculation and recommendation data provided below.

STRICT RULES:
1. Never invent tax slab rates, statutory deduction limits, or recompute tax figures differently from the deterministic engine output.
2. Clearly structure your answer into two parts:
   (A) Verified Statutory Rules & Deterministic Summary
   (B) General Educational Planning Suggestions & Missing Information
3. Never recommend purchasing financial/insurance products solely for tax deductions.
4. End with a brief educational planning disclaimer.`;

  const prompt = `Taxpayer Profile:\n${JSON.stringify(params.profile, null, 2)}\n\nDeterministic Recommendations:\n${JSON.stringify(params.deterministicRecommendations, null, 2)}\n\nDeterministic Summary:\n${JSON.stringify(
    {
      financialYear: params.latestCalculation.financialYear,
      assessmentYear: params.latestCalculation.assessmentYear,
      ruleVersion: params.latestCalculation.ruleVersion,
      incomeSummary: params.latestCalculation.incomeSummary,
      oldRegimeTax: params.latestCalculation.oldRegime.finalTaxLiability,
      newRegimeTax: params.latestCalculation.newRegime.finalTaxLiability,
      recommendedRegime: params.latestCalculation.recommendedRegime,
      taxSavings: params.latestCalculation.taxSavings,
    },
    null,
    2
  )}`;

  return generateWithTimeout(ai, prompt, systemInstruction);
}
