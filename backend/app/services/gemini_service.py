from __future__ import annotations

import json
import logging
import os
import time
from typing import Any, Dict, List, Optional

from google import genai
from google.genai import types

logger = logging.getLogger(__name__)

GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-4-hydrogen").strip() or "gemini-4-hydrogen"

_RATE_LIMIT: Dict[int, List[float]] = {}
MAX_REQUESTS_PER_MINUTE = 15


class GeminiServiceError(RuntimeError):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


def check_rate_limit(user_id: int) -> bool:
    now = time.time()
    timestamps = [t for t in _RATE_LIMIT.get(user_id, []) if now - t < 60]
    if len(timestamps) >= MAX_REQUESTS_PER_MINUTE:
        _RATE_LIMIT[user_id] = timestamps
        return False
    timestamps.append(now)
    _RATE_LIMIT[user_id] = timestamps
    return True


def _get_client() -> genai.Client:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key or api_key == "MY_GEMINI_API_KEY":
        raise GeminiServiceError(
            "GEMINI_API_KEY is not configured in environment variables.",
            status_code=503,
        )
    return genai.Client(
        api_key=api_key,
        http_options={"headers": {"User-Agent": "aistudio-build"}},
    )


def _generate_with_retry(client: genai.Client, contents: str, config: types.GenerateContentConfig):
    for attempt in range(3):
        try:
            return client.models.generate_content(
                model=GEMINI_MODEL,
                contents=contents,
                config=config,
            )
        except Exception as exc:
            message = str(exc).upper()
            temporary = any(
                code in message
                for code in ("503", "UNAVAILABLE", "429", "RESOURCE_EXHAUSTED")
            )
            if not temporary or attempt == 2:
                raise
            wait = 2 ** (attempt + 1)
            logger.warning("Gemini temporarily unavailable; retrying in %ss.", wait)
            time.sleep(wait)


def _sanitize_gemini_error(exc: Exception) -> GeminiServiceError:
    raw = str(exc)
    upper = raw.upper()
    logger.error("Gemini API request failed (type=%s)", type(exc).__name__)
    if "429" in raw or "RESOURCE_EXHAUSTED" in upper:
        return GeminiServiceError(
            "Gemini AI rate limit exceeded. Please wait and try again.",
            status_code=429,
        )
    if "503" in raw or "UNAVAILABLE" in upper:
        return GeminiServiceError(
            "Gemini AI advisory service is temporarily unavailable. Please try again shortly.",
            status_code=503,
        )
    if "TIMEOUT" in upper or "DEADLINE_EXCEEDED" in upper:
        return GeminiServiceError(
            "Gemini AI advisory service timed out. Please try again shortly.",
            status_code=504,
        )
    return GeminiServiceError(
        "Gemini AI advisory service failed to generate a response. Please try again.",
        status_code=502,
    )


def _json(data: Any) -> str:
    return json.dumps(data, indent=2, ensure_ascii=False, default=str)


def _build_verified_summary(latest_calculation: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    if not isinstance(latest_calculation, dict):
        return {
            "calculation_available": False,
            "message": "No saved calculation is available.",
        }

    old = latest_calculation.get("oldRegime") or {}
    new = latest_calculation.get("newRegime") or {}
    income_summary = latest_calculation.get("incomeSummary") or {}

    def build_regime_summary(regime: Dict[str, Any]) -> Dict[str, Any]:
        standard = regime.get("standardDeduction")
        professional = regime.get("professionalTaxDeduction")
        saved_reductions = regime.get("totalSalaryReductions")

        if saved_reductions is not None:
            salary_reductions = saved_reductions
        elif standard is not None and professional is not None:
            salary_reductions = standard + professional
        else:
            salary_reductions = None

        return {
            "grossIncome": regime.get("grossIncome"),
            "standardDeduction": standard,
            "professionalTaxDeduction": professional,
            "hraExemption": regime.get("hraExemption"),
            "ltaExemption": regime.get("ltaExemption"),
            "exemptionsTotal": regime.get("exemptionsTotal"),
            "totalSalaryReductions": salary_reductions,
            "deductionsTotal": regime.get("deductionsTotal"),
            "grossTotalIncome": regime.get("grossTotalIncome"),
            "totalTaxableIncome": regime.get("totalTaxableIncome"),
            "normalTaxableIncome": regime.get("normalTaxableIncome"),
            "finalTaxLiability": regime.get("finalTaxLiability"),
        }

    return {
        "calculation_available": True,
        "financialYear": latest_calculation.get("financialYear"),
        "incomeSummary": income_summary,
        "oldRegime": build_regime_summary(old),
        "newRegime": build_regime_summary(new),
        "recommendedRegime": latest_calculation.get("recommendedRegime"),
        "taxSavings": latest_calculation.get("taxSavings"),
        "important_instructions": [
            "Use only the values supplied in this summary.",
            "Do not invent missing income or deduction values.",
            "Do not recalculate tax amounts.",
            "Use totalTaxableIncome as the taxable income field.",
            "Never replace totalTaxableIncome with normalTaxableIncome.",
            "Do not treat exemptionsTotal as totalSalaryReductions.",
            "Report totalSalaryReductions separately.",
            "Report HRA and LTA exemptions separately.",
        ],
    }


def generate_tax_advice(
    question: str,
    history: List[Dict[str, str]],
    latest_calculation: Optional[Dict[str, Any]],
    profile: Dict[str, Any],
    saved_income_context: Optional[Dict[str, Any]] = None,
) -> str:
    client = _get_client()
    verified_summary = _build_verified_summary(latest_calculation)
    system_instruction = (
        "You are an Indian Income Tax Planning Assistant. "
        "Explain the taxpayer's saved calculation accurately. "
        "The supplied deterministic tax-engine calculation is the only source of numerical truth. "
        "Never independently calculate, estimate, modify, or invent income, deductions, exemptions, "
        "taxable income, tax liability, rebates, or savings. "
        "The taxable income field is named totalTaxableIncome. "
        "Use oldRegime.totalTaxableIncome for old regime taxable income "
        "and newRegime.totalTaxableIncome for new regime taxable income. "
        "Never substitute normalTaxableIncome. "
        "Always distinguish totalSalaryReductions from exemptionsTotal. "
        "Show standard deduction, professional tax, HRA exemption, and LTA exemption separately whenever available. "
        "Show totalSalaryReductions separately whenever available. "
        "Never double-count deductions or exemptions. "
        "Use only explicitly supplied income values. "
        "Do not assume missing fields have a value of zero. "
        "If a requested field is genuinely missing, say it is unavailable. "
        "Use the supplied recommendedRegime and taxSavings values. "
        "Never change the recommended regime. "
        "Separate verified calculation results from general suggestions. "
        "Never claim official verification by the Income Tax Department. "
        "Recommend consulting a qualified Chartered Accountant for complex filing situations."
    )
    context = (
        f"TAXPAYER PROFILE:\n{_json(profile)}\n\n"
        f"SAVED INCOME AND DEDUCTION RECORDS:\n{_json(saved_income_context)}\n\n"
        f"VERIFIED DETERMINISTIC CALCULATION SUMMARY:\n{_json(verified_summary)}\n\n"
        "Explain the saved values without changing them."
    )
    transcript = "\n".join(
        f"{item.get('role', 'user').title()}: {item.get('message', '')}"
        for item in history[-8:]
    )
    full_prompt = (
        f"{context}\n\n"
        f"CONVERSATION HISTORY:\n{transcript}\n\n"
        f"USER QUESTION:\n{question}"
    )

    try:
        response = _generate_with_retry(
            client,
            full_prompt,
            types.GenerateContentConfig(
                system_instruction=system_instruction,
                temperature=0.1,
            ),
        )
    except Exception as exc:
        raise _sanitize_gemini_error(exc) from exc

    answer = (response.text or "").strip()
    if not answer:
        raise GeminiServiceError("Empty response returned by Gemini API.", status_code=502)
    return answer


def generate_personalized_recommendations(
    latest_calculation: Dict[str, Any],
    deterministic_recommendations: Dict[str, Any],
    profile: Dict[str, Any],
) -> str:
    client = _get_client()
    verified_summary = _build_verified_summary(latest_calculation)
    system_instruction = (
        "You are an Indian Income Tax Planning Assistant. "
        "Explain the supplied deterministic calculation and recommendations without changing numerical values. "
        "The taxable income field is totalTaxableIncome. "
        "Use the exact oldRegime and newRegime values supplied. "
        "Never independently calculate tax. "
        "Never invent income, deductions, tax amounts, or eligibility. "
        "Keep totalSalaryReductions separate from exemptionsTotal. "
        "Show HRA and LTA separately when available. "
        "Do not double-count deductions. "
        "If a value is missing, say it is unavailable. "
        "Clearly separate verified results from educational suggestions. "
        "Recommend checking complex cases with a qualified Chartered Accountant."
    )
    prompt = (
        f"TAXPAYER PROFILE:\n{_json(profile)}\n\n"
        f"VERIFIED CALCULATION:\n{_json(verified_summary)}\n\n"
        f"DETERMINISTIC RECOMMENDATIONS:\n{_json(deterministic_recommendations)}\n\n"
        "Explain the results and recommendations accurately."
    )

    try:
        response = _generate_with_retry(
            client,
            prompt,
            types.GenerateContentConfig(
                system_instruction=system_instruction,
                temperature=0.1,
            ),
        )
    except Exception as exc:
        raise _sanitize_gemini_error(exc) from exc

    answer = (response.text or "").strip()
    if not answer:
        raise GeminiServiceError("Empty response returned by Gemini API.", status_code=502)
    return answer
