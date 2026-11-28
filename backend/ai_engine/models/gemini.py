from functools import lru_cache
from backend.ai_engine.config.settings import get_settings


@lru_cache
def get_chat_model():
    """Keep the model boundary replaceable; the graph consumes a chat model."""
    settings = get_settings()
    if settings.provider == "google_genai":
        if not settings.api_key:
            raise RuntimeError("Gemini is not configured.")
        from langchain_google_genai import ChatGoogleGenerativeAI
        return ChatGoogleGenerativeAI(
            model=settings.model,
            api_key=settings.api_key,
            max_output_tokens=4096,
            timeout=45,
            max_retries=1,
        )
    from langchain.chat_models import init_chat_model
    return init_chat_model(settings.model, model_provider=settings.provider, temperature=0.3)
