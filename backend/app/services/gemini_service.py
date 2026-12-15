from __future__ import annotations

import json
import os
import time
from typing import Any, Dict, List, Optional

from google import genai
from google.genai import types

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
    print("Gemini key available at request time:", bool(api_key))
    if not api_key or api_key == "MY_GEMINI_API_KEY":
        raise GeminiServiceError(
            "GEMINI_API_KEY is not configured in environment variables.",
            status_code=503,
        )
    return genai.Client(
        api_key=api_key,
        http_options={"headers": {"User-Agent": "aistudio-build"}},
    )


def generate_tax_advice(
    question: str,
    history: List[Dict[str, str]],
    latest_calculation: Optional[Dict[str, Any]],
    profile: Dict[str, Any],
) -> str:
    client = _get_client()
    context_json = json.dumps(latest_calculation, indent=2) if latest_calculation else "No saved calculation yet."
    system_instruction = (
        "You are an Indian Income Tax Planning Advisor. "
        "Never invent tax slab rates, sections, or statutory deduction limits. "
        "Use ONLY verified Indian Income Tax provisions (FY 2024-25 & FY 2025-26) and the deterministic calculation context provided below as the single source of numerical truth. "
        "Clearly distinguish verified statutory rules from general educational tax-planning suggestions. "
        "Never recommend buying financial products solely for tax savings. Ask clarifying questions when key inputs are missing.\n\n"
        f"Profile: {json.dumps(profile)}\n"
        f"Latest Deterministic Calculation: {context_json}"
    )
    transcript = "\n".join(f"{h['role'].title()}: {h['message']}" for h in history[-8:])
    full_prompt = f"{transcript}\nUser: {question}" if transcript else question

    try:
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=full_prompt,
            config=types.GenerateContentConfig(system_instruction=system_instruction),
        )
    except Exception as exc:
        raise GeminiServiceError(f"Gemini AI request failed: {exc}", status_code=502) from exc

    text = (response.text or "").strip()
    if not text:
        raise GeminiServiceError("Empty response returned by Gemini API.", status_code=502)
    return text


def generate_personalized_recommendations(
    latest_calculation: Dict[str, Any],
    deterministic_recommendations: Dict[str, Any],
    profile: Dict[str, Any],
) -> str:
    """
    Use Gemini AI solely to explain and personalize deterministic tax-engine
    calculation results and recommendations (Subtask 2.2.3 & 2.3.1).
    """
    client = _get_client()
    system_instruction = (
        "You are an Indian Income Tax Planning Advisor. "
        "Your ONLY job is to explain and personalize the verified deterministic calculation and recommendation data supplied below. "
        "RULES:\n"
        "1. Do NOT invent tax slab rates, statutory caps, or recompute tax figures differently from the deterministic engine.\n"
        "2. Structure your response with two clearly labelled sections:\n"
        "   (A) Verified Statutory Rules & Deterministic Summary\n"
        "   (B) General Educational Planning Suggestions & Missing Information\n"
        "3. Never recommend purchasing financial or insurance products solely for tax deductions.\n"
        "4. Remind the user to verify edge cases with official Income Tax Department utilities or a Chartered Accountant."
    )
    prompt = (
        f"Taxpayer Profile:\n{json.dumps(profile, indent=2)}\n\n"
        f"Deterministic Regime & Deduction Comparison:\n{json.dumps(deterministic_recommendations, indent=2)}\n\n"
        f"Calculation Summary:\n{json.dumps({'financialYear': latest_calculation.get('financialYear'), 'incomeSummary': latest_calculation.get('incomeSummary'), 'oldTax': latest_calculation['oldRegime']['finalTaxLiability'], 'newTax': latest_calculation['newRegime']['finalTaxLiability'], 'recommendedRegime': latest_calculation['recommendedRegime'], 'taxSavings': latest_calculation['taxSavings']}, indent=2)}"
    )

    try:
        response = client.models.generate_content(
            model="gemini-4-hydrogen",
            contents=prompt,
            config=types.GenerateContentConfig(system_instruction=system_instruction),
        )
    except Exception as exc:
        raise GeminiServiceError(f"Gemini AI request failed: {exc}", status_code=502) from exc

    text = (response.text or "").strip()
    if not text:
        raise GeminiServiceError("Empty response returned by Gemini API.", status_code=502)
    return text
