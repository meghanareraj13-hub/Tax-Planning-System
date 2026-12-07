import json
import os
import time
from typing import Any, Dict, List, Optional
from google import genai
from google.genai import types

_RATE_LIMIT: Dict[int, List[float]] = {}
MAX_REQUESTS_PER_MINUTE = 15


def check_rate_limit(user_id: int) -> bool:
    now = time.time()
    timestamps = [t for t in _RATE_LIMIT.get(user_id, []) if now - t < 60]
    if len(timestamps) >= MAX_REQUESTS_PER_MINUTE:
        _RATE_LIMIT[user_id] = timestamps
        return False
    timestamps.append(now)
    _RATE_LIMIT[user_id] = timestamps
    return True


def generate_tax_advice(
    question: str,
    history: List[Dict[str, str]],
    latest_calculation: Optional[Dict[str, Any]],
    profile: Dict[str, Any],
) -> str:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key or api_key == "MY_GEMINI_API_KEY":
        raise RuntimeError("GEMINI_API_KEY is not configured in environment variables.")

    client = genai.Client(api_key=api_key)
    context_json = json.dumps(latest_calculation, indent=2) if latest_calculation else "No saved calculation yet."

    system_instruction = (
        "You are an Indian Income Tax Planning Advisor. "
        "Never invent tax laws, sections, or guaranteed savings. "
        "Use only verified Indian Income Tax provisions (FY 2024-25 & FY 2025-26) and the deterministic calculation context. "
        "Never recommend buying products solely for tax savings. Ask clarifying questions when key inputs are missing.\n\n"
        f"Profile: {json.dumps(profile)}\n"
        f"Latest Calculation: {context_json}"
    )

    transcript = "\n".join(f"{h['role'].title()}: {h['message']}" for h in history[-8:])
    full_prompt = f"{transcript}\nUser: {question}" if transcript else question

    response = client.models.generate_content(
        model="gemini-4-hydrogen",
        contents=full_prompt,
        config=types.GenerateContentConfig(system_instruction=system_instruction),
    )
    text = (response.text or "").strip()
    if not text:
        raise RuntimeError("Empty response returned by Gemini API.")
    return text
