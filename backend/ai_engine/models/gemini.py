from functools import lru_cache
from backend.ai_engine.config.settings import get_settings


def _create_gemini_model(settings):
    if not settings.api_key:
        return None
    from langchain_google_genai import ChatGoogleGenerativeAI

    return ChatGoogleGenerativeAI(
        model=settings.model,
        api_key=settings.api_key,
        temperature=0.2,
        max_output_tokens=4096,
        timeout=45,
        max_retries=1,
    )


def _create_groq_model(settings):
    if not settings.groq_api_key:
        return None
    from langchain_groq import ChatGroq

    return ChatGroq(
        model=settings.groq_model,
        api_key=settings.groq_api_key,
        temperature=0.2,
        max_tokens=4096,
        timeout=45,
        max_retries=1,
    )


@lru_cache
def get_chat_models():
    settings = get_settings()
    fallback = _create_groq_model(settings)
    if settings.provider == "google_genai":
        primary = _create_gemini_model(settings)
        if primary is not None:
            return primary, fallback
        if fallback is not None:
            return fallback, None
        raise RuntimeError("Configure GEMINI_API_KEY or GROQ_API_KEY.")

    from langchain.chat_models import init_chat_model

    return (
        init_chat_model(
            settings.model,
            model_provider=settings.provider,
            temperature=0.2,
        ),
        fallback,
    )


def get_chat_model():
    return get_chat_models()[0]


def get_fallback_chat_model():
    return get_chat_models()[1]


def is_provider_failover_error(error):
    retryable_statuses = {401, 402, 403, 408, 429, 500, 502, 503, 504}
    retryable_codes = {
        "UNAUTHENTICATED",
        "PERMISSION_DENIED",
        "RESOURCE_EXHAUSTED",
        "UNAVAILABLE",
        "DEADLINE_EXCEEDED",
    }
    for attribute in ("status_code", "code"):
        value = getattr(error, attribute, None)
        if isinstance(value, int) and value in retryable_statuses:
            return True
        name = getattr(value, "name", str(value)).upper()
        if any(code in name for code in retryable_codes):
            return True
    message = str(error).casefold()
    retryable_messages = (
        "api key not valid",
        "api_key_invalid",
        "invalid api key",
        "insufficient quota",
        "quota exceeded",
        "credit balance",
    )
    return any(phrase in message for phrase in retryable_messages)
