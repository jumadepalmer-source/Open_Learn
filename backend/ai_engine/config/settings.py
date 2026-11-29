from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
import os
from dotenv import load_dotenv


ROOT = Path(__file__).resolve().parents[3]
# One project-wide file; explicit deployment/launcher values always win.
load_dotenv(ROOT / ".env", override=False, interpolate=False)


@dataclass(frozen=True)
class Settings:
    service_token: str
    api_key: str
    model: str
    provider: str
    groq_api_key: str
    groq_model: str
    host: str
    port: int
    max_concurrent: int
    embedding_model: str


@lru_cache
def get_settings() -> Settings:
    return Settings(
        service_token=os.getenv("AI_SERVICE_TOKEN", ""),
        api_key=os.getenv("GEMINI_API_KEY", "") or os.getenv("GOOGLE_API_KEY", ""),
        model=os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite"),
        provider=os.getenv("LLM_PROVIDER", "google_genai"),
        groq_api_key=os.getenv("GROQ_API_KEY", ""),
        groq_model=os.getenv("GROQ_MODEL", "openai/gpt-oss-20b"),
        host=os.getenv("AI_ENGINE_HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", os.getenv("AI_ENGINE_PORT", "8001"))),
        max_concurrent=max(1, min(32, int(os.getenv("AI_MAX_CONCURRENT", "4")))),
        embedding_model=os.getenv("GEMINI_EMBEDDING_MODEL", "gemini-embedding-001"),
    )
