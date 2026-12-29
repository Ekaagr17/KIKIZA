"""Provider-independent grounded AI tutor adapter.

Wraps the security controls in ``ai_service.py`` so optional external LLM calls
(OpenAI-compatible or Gemini) preserve identical guarantees:
- Strict SSRF-hardened HTTPS base URL validation (rejects private, loopback,
  link-local, metadata, and non-HTTPS endpoints; disables redirects).
- Mandatory PII & secret redaction and advisory prompt-injection signal
  detection before any outbound HTTP call.
- Structural XML-fenced separation between trusted ``SYSTEM_INSTRUCTIONS`` and
  untrusted curriculum/student data.
- Zero external calls when verified curriculum context is empty or when the
  adapter is configured in offline mode / missing credentials.
- Bounded timeout, bounded ``max_tokens=512``, response size limit, secret
  non-echo scrubbing, and leak-free logging (error class only).
- Honest fallback to deterministic ``answer_tutor_question(...)`` with
  ``mode="offline_fallback"`` and a concise ``fallback_reason``.
"""

from __future__ import annotations

import ipaddress
import json
import logging
import math
import os
import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any, Literal
from urllib.parse import quote, urlsplit

import httpx

from praxis_api.core.config import Settings
from praxis_api.modules.revision.ai_service import (
    REFUSAL_MESSAGE,
    SYSTEM_INSTRUCTIONS,
    GroundedContext,
    TutorAnswer,
    TutorCitation,
    answer_tutor_question,
    build_grounded_prompt,
    detect_prompt_injection_signals,
    redact_pii,
)

logger = logging.getLogger(__name__)

AiProvider = Literal["offline", "openai_compatible", "gemini"]
TutorMode = Literal["offline_grounded", "live_llm", "offline_fallback"]

_VALID_PROVIDERS: frozenset[str] = frozenset({"offline", "openai_compatible", "gemini"})
_DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1"
_DEFAULT_GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta"

_DEFAULT_TIMEOUT_SECONDS = 10.0
_MIN_TIMEOUT_SECONDS = 1.0
_MAX_TIMEOUT_SECONDS = 30.0

_MAX_OUTPUT_TOKENS = 512
_MAX_RESPONSE_BYTES = 1_048_576  # 1 MiB safety cap on provider HTTP responses
_MAX_REPLY_CHARS = 4_000
_MAX_CITATIONS = 3
_MIN_SECRET_SCRUB_LEN = 8

_BLOCKED_HOSTNAMES: frozenset[str] = frozenset(
    {
        "localhost",
        "localhost.localdomain",
        "metadata.google.internal",
        "metadata.goog",
    }
)
_BLOCKED_HOST_SUFFIXES: tuple[str, ...] = (".localhost", ".local", ".internal")
_GEMINI_BLOCK_FINISH_REASONS: frozenset[str] = frozenset(
    {"SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII"}
)
_CONTROL_CHAR_PATTERN = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


class _ProviderHttpStatusError(Exception):
    def __init__(self, status_code: int) -> None:
        super().__init__(f"HTTP {status_code}")
        self.status_code = status_code


class _ProviderRefusalError(Exception):
    pass


class _ProviderEmptyError(Exception):
    pass


class _ProviderPolicyError(Exception):
    pass


def _clamp_timeout(raw_timeout: float) -> float:
    if not math.isfinite(raw_timeout):
        raise ValueError("PRAXIS_AI_TIMEOUT_SECONDS must be a finite number.")
    return max(_MIN_TIMEOUT_SECONDS, min(_MAX_TIMEOUT_SECONDS, raw_timeout))


def _is_disallowed_ip(addr: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
        addr = addr.ipv4_mapped
    return (
        not addr.is_global
        or addr.is_private
        or addr.is_loopback
        or addr.is_link_local
        or addr.is_multicast
        or addr.is_reserved
        or addr.is_unspecified
    )


def validate_provider_base_url(base_url: str) -> str:
    """Validate that a configured provider base URL is safe HTTPS (SSRF guard).

    Rejects non-HTTPS schemes, embedded credentials, query/fragment components,
    localhost/internal hostnames, and non-global IP literals (including IPv4
    mapped IPv6 addresses such as ``::ffff:127.0.0.1`` and ``169.254.169.254``).
    Note: DNS resolution / rebinding protection also requires network egress
    controls in deployment; outbound clients additionally set
    ``follow_redirects=False``.
    """
    candidate = base_url.strip()
    if not candidate:
        raise ValueError("AI provider base URL must not be empty.")

    parsed = urlsplit(candidate)
    if parsed.scheme.lower() != "https":
        raise ValueError("AI provider base URL must use the https:// scheme.")
    if parsed.username is not None or parsed.password is not None:
        raise ValueError("AI provider base URL must not embed credentials.")
    if parsed.query or parsed.fragment:
        raise ValueError("AI provider base URL must not include query or fragment components.")

    hostname = (parsed.hostname or "").strip().lower().rstrip(".")
    if not hostname:
        raise ValueError("AI provider base URL must include a valid hostname.")
    if hostname in _BLOCKED_HOSTNAMES or hostname.endswith(_BLOCKED_HOST_SUFFIXES):
        raise ValueError("AI provider base URL points to a disallowed internal hostname.")

    # Reject raw IPv4/IPv6 literals in private, loopback, link-local, or reserved ranges.
    try:
        ip_literal = ipaddress.ip_address(hostname)
    except ValueError:
        ip_literal = None
    if ip_literal is not None and _is_disallowed_ip(ip_literal):
        raise ValueError("AI provider base URL points to a disallowed IP range.")

    # Reject numeric/hex shorthand IPv4 hosts like 0x7f000001 or 2130706433.
    if re.fullmatch(r"(?:0x[0-9a-f]+|\d+)", hostname):
        raise ValueError("AI provider base URL must not use a numeric IP shorthand host.")

    # Access port to trigger ValueError on malformed ports.
    _ = parsed.port

    return candidate.rstrip("/")


@dataclass(frozen=True, slots=True)
class AiProviderConfig:
    """Explicit provider configuration loaded from environment variables."""

    provider: AiProvider = "offline"
    api_key: str | None = field(default=None, repr=False)
    model: str | None = None
    base_url: str | None = None
    timeout_seconds: float = _DEFAULT_TIMEOUT_SECONDS

    def __post_init__(self) -> None:
        if self.provider not in _VALID_PROVIDERS:
            raise ValueError(f"Unsupported PRAXIS_AI_PROVIDER: {self.provider!r}")
        object.__setattr__(self, "timeout_seconds", _clamp_timeout(self.timeout_seconds))
        if self.base_url is not None:
            object.__setattr__(self, "base_url", validate_provider_base_url(self.base_url))

    @classmethod
    def from_env(cls, environ: Mapping[str, str] | None = None) -> AiProviderConfig:
        """Load configuration strictly from environment variables."""
        env = os.environ if environ is None else environ

        raw_provider = env.get("PRAXIS_AI_PROVIDER", "offline").strip().lower()
        if not raw_provider:
            raw_provider = "offline"
        if raw_provider not in _VALID_PROVIDERS:
            raise ValueError(f"Unsupported PRAXIS_AI_PROVIDER: {raw_provider!r}")

        raw_api_key = env.get("PRAXIS_AI_API_KEY", "").strip()
        api_key = raw_api_key or None

        raw_model = env.get("PRAXIS_AI_MODEL", "").strip()
        model = raw_model or None

        raw_base_url = env.get("PRAXIS_AI_BASE_URL", "").strip()
        base_url = validate_provider_base_url(raw_base_url) if raw_base_url else None

        raw_timeout = env.get("PRAXIS_AI_TIMEOUT_SECONDS", "").strip()
        if raw_timeout:
            try:
                timeout_seconds = _clamp_timeout(float(raw_timeout))
            except ValueError as exc:
                raise ValueError("PRAXIS_AI_TIMEOUT_SECONDS must be a valid number.") from exc
        else:
            timeout_seconds = _DEFAULT_TIMEOUT_SECONDS

        provider: AiProvider
        if raw_provider == "openai_compatible":
            provider = "openai_compatible"
        elif raw_provider == "gemini":
            provider = "gemini"
        else:
            provider = "offline"

        return cls(
            provider=provider,
            api_key=api_key,
            model=model,
            base_url=base_url,
            timeout_seconds=timeout_seconds,
        )

    @classmethod
    def from_settings(cls, settings: Settings) -> AiProviderConfig:
        """Resolve provider config from typed Settings with Gemini auto-wiring.

        Preserves deterministic offline mode when ``praxis_env == "test"`` unless
        ``praxis_ai_provider`` is explicitly configured, so tests never leak live
        outbound network calls using a developer's local ``.env`` file.
        """
        timeout_seconds = _clamp_timeout(settings.praxis_ai_timeout_seconds)
        base_url = (
            validate_provider_base_url(settings.praxis_ai_base_url)
            if settings.praxis_ai_base_url and settings.praxis_ai_base_url.strip()
            else None
        )

        if settings.praxis_ai_provider == "openai_compatible":
            return cls(
                provider="openai_compatible",
                api_key=(settings.praxis_ai_api_key or "").strip() or None,
                model=(settings.praxis_ai_model or "").strip() or None,
                base_url=base_url,
                timeout_seconds=timeout_seconds,
            )

        gemini_key = (
            settings.praxis_ai_api_key or settings.gemini_api_key or settings.google_api_key or ""
        ).strip() or None
        gemini_model = (settings.praxis_ai_model or settings.gemini_model or "").strip() or None

        if settings.praxis_ai_provider == "gemini":
            return cls(
                provider="gemini",
                api_key=gemini_key,
                model=gemini_model,
                base_url=base_url,
                timeout_seconds=timeout_seconds,
            )

        # Implicit Gemini activation strictly outside test mode when a key is present.
        if settings.praxis_env != "test":
            fallback_gemini_key = (
                settings.gemini_api_key or settings.google_api_key or ""
            ).strip() or None
            if fallback_gemini_key:
                return cls(
                    provider="gemini",
                    api_key=fallback_gemini_key,
                    model=gemini_model or "gemini-2.5-flash",
                    base_url=base_url,
                    timeout_seconds=timeout_seconds,
                )

        return cls(provider="offline", timeout_seconds=timeout_seconds)


@dataclass(frozen=True, slots=True)
class AdaptiveTutorResult:
    """Honest tutor response distinguishing offline, live LLM, and fallback modes."""

    mode: TutorMode
    grounded: bool
    refused: bool
    answer: str
    guiding_question: str | None
    citations: list[TutorCitation]
    injection_signals: list[str]
    redacted_input_applied: bool
    provider: AiProvider | None = None
    model: str | None = None
    fallback_reason: str | None = None


def _from_tutor_answer(
    answer: TutorAnswer,
    *,
    mode: Literal["offline_grounded", "offline_fallback"],
    provider: AiProvider | None = None,
    model: str | None = None,
    fallback_reason: str | None = None,
) -> AdaptiveTutorResult:
    return AdaptiveTutorResult(
        mode=mode,
        grounded=answer.grounded,
        refused=answer.refused,
        answer=answer.answer,
        guiding_question=answer.guiding_question,
        citations=answer.citations,
        injection_signals=answer.injection_signals,
        redacted_input_applied=answer.redacted_input_applied,
        provider=provider,
        model=model,
        fallback_reason=fallback_reason,
    )


def _resolve_endpoint(config: AiProviderConfig) -> str:
    if config.provider == "openai_compatible":
        base = config.base_url or _DEFAULT_OPENAI_BASE_URL
        return f"{validate_provider_base_url(base)}/chat/completions"
    if config.provider == "gemini":
        if not config.model:
            raise ValueError("Gemini provider requires a model name.")
        base = config.base_url or _DEFAULT_GEMINI_BASE_URL
        safe_model = quote(config.model, safe="")
        return f"{validate_provider_base_url(base)}/models/{safe_model}:generateContent"
    raise ValueError(f"Provider {config.provider!r} does not have an HTTP endpoint.")


def _parse_json_response(response: httpx.Response) -> dict[str, Any]:
    if response.status_code != 200:
        raise _ProviderHttpStatusError(response.status_code)
    raw_bytes = response.content
    if len(raw_bytes) > _MAX_RESPONSE_BYTES:
        raise ValueError("Provider response exceeded maximum allowed size.")
    parsed: Any = json.loads(raw_bytes.decode("utf-8"))
    if not isinstance(parsed, dict):
        raise ValueError("Provider response JSON must be an object.")
    return parsed


def _extract_openai_text(data: dict[str, Any]) -> str:
    choices = data.get("choices")
    if not isinstance(choices, list) or not choices:
        raise ValueError("Missing choices in OpenAI-compatible response.")
    first = choices[0]
    if not isinstance(first, dict):
        raise ValueError("Malformed choice entry in OpenAI-compatible response.")
    if first.get("finish_reason") == "content_filter":
        raise _ProviderRefusalError("Provider filtered response content.")
    message = first.get("message")
    if not isinstance(message, dict):
        raise ValueError("Missing message object in OpenAI-compatible response.")
    if message.get("refusal"):
        raise _ProviderRefusalError("Provider returned an explicit refusal.")
    content = message.get("content")
    if not isinstance(content, str):
        raise ValueError("Missing text content in OpenAI-compatible response.")
    return content


def _extract_gemini_text(data: dict[str, Any]) -> str:
    prompt_feedback = data.get("promptFeedback")
    if isinstance(prompt_feedback, dict) and prompt_feedback.get("blockReason"):
        raise _ProviderRefusalError("Provider blocked prompt.")
    candidates = data.get("candidates")
    if not isinstance(candidates, list) or not candidates:
        raise _ProviderRefusalError("Provider returned no candidates.")
    first = candidates[0]
    if not isinstance(first, dict):
        raise ValueError("Malformed candidate entry in Gemini response.")
    finish_reason = first.get("finishReason")
    if isinstance(finish_reason, str) and finish_reason in _GEMINI_BLOCK_FINISH_REASONS:
        raise _ProviderRefusalError("Provider blocked candidate response.")
    content = first.get("content")
    if not isinstance(content, dict):
        raise ValueError("Missing content in Gemini candidate.")
    parts = content.get("parts")
    if not isinstance(parts, list):
        raise ValueError("Missing parts in Gemini candidate content.")
    text_chunks: list[str] = []
    for part in parts:
        if isinstance(part, dict):
            part_text = part.get("text")
            if isinstance(part_text, str):
                text_chunks.append(part_text)
    return "".join(text_chunks)


def _scrub_provider_output(raw_text: str, api_key: str) -> str:
    cleaned = _CONTROL_CHAR_PATTERN.sub("", raw_text).strip()
    if not cleaned:
        raise _ProviderEmptyError("Provider returned empty text.")
    if api_key and len(api_key) >= _MIN_SECRET_SCRUB_LEN:
        cleaned = cleaned.replace(api_key, "[REDACTED_SECRET]")
    cleaned = redact_pii(cleaned)
    if SYSTEM_INSTRUCTIONS in cleaned:
        raise _ProviderPolicyError("Provider output echoed system instructions.")
    if len(cleaned) > _MAX_REPLY_CHARS:
        cleaned = cleaned[: _MAX_REPLY_CHARS - 3].rstrip() + "..."
    return cleaned


def _select_verified_citations(
    reply_text: str,
    eligible_blocks: list[GroundedContext],
    fallback_citations: list[TutorCitation],
) -> list[TutorCitation]:
    """Build citations strictly from verified eligible context blocks."""
    lower_reply = reply_text.lower()
    selected: list[TutorCitation] = []
    seen_ids: set[str] = set()

    for block in eligible_blocks:
        clean_title = redact_pii(block.title)
        if clean_title and clean_title.lower() in lower_reply and block.block_id not in seen_ids:
            excerpt_line = next(
                (
                    line.strip()
                    for line in redact_pii(block.body_markdown).splitlines()
                    if line.strip()
                ),
                "",
            )
            if len(excerpt_line) > 240:
                excerpt_line = excerpt_line[:237].rstrip() + "..."
            selected.append(
                TutorCitation(
                    block_id=block.block_id,
                    topic_slug=block.topic_slug,
                    pillar=block.pillar,
                    title=clean_title,
                    excerpt=excerpt_line,
                )
            )
            seen_ids.add(block.block_id)
            if len(selected) >= _MAX_CITATIONS:
                return selected

    for citation in fallback_citations:
        if citation.block_id not in seen_ids:
            selected.append(citation)
            seen_ids.add(citation.block_id)
            if len(selected) >= _MAX_CITATIONS:
                break

    return selected


def _is_refusal_reply(reply_text: str) -> bool:
    normalized = " ".join(reply_text.lower().split())
    target = " ".join(REFUSAL_MESSAGE.lower().split()).rstrip(".")
    return target in normalized


async def _invoke_provider(
    *,
    config: AiProviderConfig,
    prompt: dict[str, str],
    http_client: httpx.AsyncClient | None,
) -> str:
    if not config.api_key:
        raise ValueError("Provider API key is required.")
    endpoint = _resolve_endpoint(config)
    user_payload = (
        f"{prompt['untrusted_curriculum_context']}\n\n{prompt['untrusted_student_input']}"
    )

    if config.provider == "openai_compatible":
        headers = {
            "Authorization": f"Bearer {config.api_key}",
            "Content-Type": "application/json",
        }
        payload: dict[str, Any] = {
            "model": config.model,
            "messages": [
                {"role": "system", "content": prompt["system_instructions"]},
                {"role": "user", "content": user_payload},
            ],
            "max_tokens": _MAX_OUTPUT_TOKENS,
            "temperature": 0.2,
        }
    elif config.provider == "gemini":
        headers = {
            "x-goog-api-key": config.api_key,
            "Content-Type": "application/json",
        }
        payload = {
            "systemInstruction": {"parts": [{"text": prompt["system_instructions"]}]},
            "contents": [{"role": "user", "parts": [{"text": user_payload}]}],
            "generationConfig": {
                "maxOutputTokens": _MAX_OUTPUT_TOKENS,
                "temperature": 0.2,
            },
        }
    else:
        raise ValueError(f"Unsupported external provider: {config.provider!r}")

    if http_client is not None:
        response = await http_client.post(
            endpoint,
            headers=headers,
            json=payload,
            timeout=config.timeout_seconds,
            follow_redirects=False,
        )
    else:
        async with httpx.AsyncClient(
            timeout=config.timeout_seconds,
            follow_redirects=False,
        ) as owned_client:
            response = await owned_client.post(
                endpoint,
                headers=headers,
                json=payload,
            )

    data = _parse_json_response(response)
    if config.provider == "openai_compatible":
        return _extract_openai_text(data)
    return _extract_gemini_text(data)


async def generate_grounded_tutor_reply(
    *,
    question: str,
    student_code: str | None,
    context_blocks: list[GroundedContext],
    config: AiProviderConfig,
    http_client: httpx.AsyncClient | None = None,
) -> AdaptiveTutorResult:
    """Generate a grounded AI tutor reply with strict redaction and safe fallback."""
    eligible_blocks = [block for block in context_blocks if block.origin_kind != "ai_draft"]

    # Always redact PII and scan for advisory injection signals BEFORE any external call.
    redacted_question = redact_pii(question)
    redacted_code = redact_pii(student_code) if student_code is not None else None
    redacted_applied = redacted_question != question or (
        student_code is not None and redacted_code != student_code
    )

    signal_set = set(detect_prompt_injection_signals(question))
    if student_code:
        signal_set.update(detect_prompt_injection_signals(student_code))
    for block in eligible_blocks:
        signal_set.update(detect_prompt_injection_signals(block.body_markdown))
    injection_signals = sorted(signal_set)

    # Refuse immediately with zero outbound HTTP calls when no verified context exists.
    if not eligible_blocks or not redacted_question.strip():
        return AdaptiveTutorResult(
            mode="offline_grounded",
            grounded=False,
            refused=True,
            answer=REFUSAL_MESSAGE,
            guiding_question=None,
            citations=[],
            injection_signals=injection_signals,
            redacted_input_applied=redacted_applied,
            provider=None,
            model=None,
            fallback_reason="empty_context" if not eligible_blocks else "empty_question",
        )

    # Build XML-fenced, PII-redacted prompt sections unconditionally for parity.
    prompt = build_grounded_prompt(question, student_code, eligible_blocks)

    if config.provider == "offline":
        offline_answer = answer_tutor_question(question, student_code, eligible_blocks)
        return _from_tutor_answer(offline_answer, mode="offline_grounded")
    if not config.api_key:
        offline_answer = answer_tutor_question(question, student_code, eligible_blocks)
        return _from_tutor_answer(
            offline_answer,
            mode="offline_grounded",
            provider=config.provider,
            fallback_reason="missing_api_key",
        )
    if not config.model:
        offline_answer = answer_tutor_question(question, student_code, eligible_blocks)
        return _from_tutor_answer(
            offline_answer,
            mode="offline_grounded",
            provider=config.provider,
            fallback_reason="missing_model",
        )

    fallback_reason: str | None = None
    try:
        raw_reply = await _invoke_provider(
            config=config,
            prompt=prompt,
            http_client=http_client,
        )
        scrubbed_reply = _scrub_provider_output(raw_reply, config.api_key)
    except _ProviderHttpStatusError as exc:
        logger.warning(
            "AI provider call failed: provider=%s error_class=%s",
            config.provider,
            type(exc).__name__,
        )
        fallback_reason = f"provider_http_{exc.status_code}"
    except _ProviderRefusalError as exc:
        logger.warning(
            "AI provider refused response: provider=%s error_class=%s",
            config.provider,
            type(exc).__name__,
        )
        fallback_reason = "provider_refusal"
    except _ProviderEmptyError as exc:
        logger.warning(
            "AI provider returned empty output: provider=%s error_class=%s",
            config.provider,
            type(exc).__name__,
        )
        fallback_reason = "provider_empty_response"
    except _ProviderPolicyError as exc:
        logger.warning(
            "AI provider output failed policy check: provider=%s error_class=%s",
            config.provider,
            type(exc).__name__,
        )
        fallback_reason = "provider_policy_violation"
    except httpx.TimeoutException as exc:
        logger.warning(
            "AI provider timed out: provider=%s error_class=%s",
            config.provider,
            type(exc).__name__,
        )
        fallback_reason = "provider_timeout"
    except httpx.HTTPError as exc:
        logger.warning(
            "AI provider transport error: provider=%s error_class=%s",
            config.provider,
            type(exc).__name__,
        )
        fallback_reason = "provider_http_error"
    except (ValueError, KeyError, TypeError) as exc:
        logger.warning(
            "AI provider returned invalid payload: provider=%s error_class=%s",
            config.provider,
            type(exc).__name__,
        )
        fallback_reason = "provider_invalid_response"

    if fallback_reason is not None:
        offline_answer = answer_tutor_question(question, student_code, eligible_blocks)
        return _from_tutor_answer(
            offline_answer,
            mode="offline_fallback",
            provider=config.provider,
            model=config.model,
            fallback_reason=fallback_reason,
        )

    if _is_refusal_reply(scrubbed_reply):
        return AdaptiveTutorResult(
            mode="live_llm",
            grounded=False,
            refused=True,
            answer=REFUSAL_MESSAGE,
            guiding_question=None,
            citations=[],
            injection_signals=injection_signals,
            redacted_input_applied=redacted_applied,
            provider=config.provider,
            model=config.model,
            fallback_reason=None,
        )

    deterministic_baseline = answer_tutor_question(question, student_code, eligible_blocks)
    citations = _select_verified_citations(
        scrubbed_reply,
        eligible_blocks,
        deterministic_baseline.citations,
    )

    return AdaptiveTutorResult(
        mode="live_llm",
        grounded=bool(citations),
        refused=False,
        answer=scrubbed_reply,
        guiding_question=None,
        citations=citations,
        injection_signals=injection_signals,
        redacted_input_applied=redacted_applied,
        provider=config.provider,
        model=config.model,
        fallback_reason=None,
    )
