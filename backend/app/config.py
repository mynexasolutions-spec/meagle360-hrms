"""
Application configuration — loaded from environment variables (backend/.env).
"""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings

_BACKEND_ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


class Settings(BaseSettings):
    # ── Database ─────────────────────────────────────────
    DATABASE_URL: str = ""

    # ── JWT / Auth ───────────────────────────────────────
    JWT_SECRET: str = ""
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    # ── Platform Super-Admin (seed_platform) ─────────────
    PLATFORM_ADMIN_EMAIL: str = ""
    PLATFORM_ADMIN_PASSWORD: str = ""

    # ── App ──────────────────────────────────────────────
    APP_NAME: str = "Meagle360 HRMS"
    DEBUG: bool = False

    # ── Email / SMTP (invite links) ───────────────────────
    SMTP_HOST: str = ""
    SMTP_PORT: int = 465
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = ""
    SMTP_FROM_NAME: str = "Meagle360 HRMS"

    # ── Brevo (transactional email API) ───────────────────
    BREVO_API_KEY: str = ""
    BREVO_SENDER_EMAIL: str = ""
    BREVO_SENDER_NAME: str = "Meagle360"

    # -- Cloudinary (logo/signature uploads) ------------------
    CLOUDINARY_CLOUD_NAME: str = ""
    CLOUDINARY_API_KEY: str = ""
    CLOUDINARY_API_SECRET: str = ""
    APP_BASE_URL: str = ""
    # Root domain tenants live under: https://<subdomain>.<TENANT_BASE_DOMAIN>
    TENANT_BASE_DOMAIN: str = "meagle360.com"
    # The main app host (hrms.<TENANT_BASE_DOMAIN>) belongs to this one tenant;
    # users of every other company must log in on their own subdomain.
    MAIN_HOST_TENANT_SUBDOMAIN: str = "meagle360-corp"
    ALLOWED_ORIGINS: str = ""

    # -- ImageKit (ATS private resumes & documents) -----------
    IMAGEKIT_URL_ENDPOINT: str = ""
    IMAGEKIT_PUBLIC_KEY: str = ""
    IMAGEKIT_PRIVATE_KEY: str = ""
    NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT: str = ""
    NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY: str = ""

    # ── AI Assistant (Groq / OpenAI / Gemini) ─────────────────
    AI_PROVIDER: str = "groq"
    GROQ_API_KEY: str = ""
    AI_MODEL: str = "openai/gpt-oss-120b"
    AI_FALLBACK_MODEL: str = "openai/gpt-oss-20b"
    # Small model is enough to phrase a how-to guide.
    AI_GUIDE_MODEL: str = "openai/gpt-oss-20b"
    AI_WHISPER_MODEL: str = "whisper-large-v3-turbo"
    OPENAI_API_KEY: str = ""
    GEMINI_API_KEY: str = ""

    # -- Selfie verification (cosine similarity; higher = stricter) --
    FACE_MATCH_THRESHOLD: float = 0.4

    model_config = {
        "env_file": (str(_BACKEND_ENV_FILE), ".env"),
        "env_file_encoding": "utf-8",
        "extra": "ignore",
    }


@lru_cache()
def get_settings() -> Settings:
    return Settings()
