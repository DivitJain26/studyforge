"""Django settings for the StudyForge "ai" microservice.

Every service is an independent Django project with its own MongoDB database.
They share nothing but the JWT signing secret (so each one can verify access
tokens on its own) and an internal key used for service-to-service calls.
"""
import os
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent

# Local development: a single .env at the repository root is shared by every
# service. A service-local .env (if present) wins, and real environment
# variables (Docker, Vercel) always win over both.
load_dotenv(BASE_DIR / ".env")
load_dotenv(BASE_DIR.parent.parent / ".env")

SERVICE_NAME = "ai"


def env(name, default=""):
    value = os.environ.get(name)
    return default if value is None or value.strip() == "" else value.strip()


def env_bool(name, default=False):
    return env(name, str(default)).lower() in {"1", "true", "yes", "on"}


def env_int(name, default):
    try:
        return int(env(name, str(default)))
    except ValueError as exc:
        raise ImproperlyConfigured(f"{name} must be an integer") from exc


def env_list(name, default=""):
    return [item.strip() for item in env(name, default).split(",") if item.strip()]


DEBUG = env_bool("DEBUG", False)

# --- Secrets -----------------------------------------------------------------
JWT_SECRET = env("JWT_SECRET")
INTERNAL_SERVICE_KEY = env("INTERNAL_SERVICE_KEY")
if not JWT_SECRET or not INTERNAL_SERVICE_KEY:
    if not DEBUG:
        raise ImproperlyConfigured(
            "JWT_SECRET and INTERNAL_SERVICE_KEY must be set (copy .env.example to .env "
            "for local development, or add them as environment variables when deploying). "
            "Every service must use the same two values."
        )
    JWT_SECRET = JWT_SECRET or "dev-only-insecure-jwt-secret-change-me-0000"
    INTERNAL_SERVICE_KEY = INTERNAL_SERVICE_KEY or "dev-only-insecure-internal-key"
SECRET_KEY = env("DJANGO_SECRET_KEY", JWT_SECRET)

JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_MINUTES = env_int("ACCESS_TOKEN_MINUTES", 30)
REFRESH_TOKEN_DAYS = env_int("REFRESH_TOKEN_DAYS", 14)

# --- HTTP --------------------------------------------------------------------
ALLOWED_HOSTS = env_list("ALLOWED_HOSTS", "*")
CORS_ALLOWED_ORIGINS = env_list(
    "CORS_ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
)
CORS_ALLOW_ALL_ORIGINS = env_bool("CORS_ALLOW_ALL_ORIGINS", False)
CORS_EXPOSE_HEADERS = ["Content-Disposition"]
APPEND_SLASH = False
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

INSTALLED_APPS = [
    "corsheaders",
    "rest_framework",
    "core",
    "tutor",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.common.CommonMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

# MongoDB is accessed directly through PyMongo (see core/db.py); the Django ORM
# is not used, so no relational database is configured.
DATABASES = {}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

USE_TZ = True
TIME_ZONE = "UTC"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["core.auth.JWTAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": [
        "rest_framework.parsers.JSONParser",
        "rest_framework.parsers.MultiPartParser",
        "rest_framework.parsers.FormParser",
    ],
    "EXCEPTION_HANDLER": "core.exceptions.exception_handler",
    "UNAUTHENTICATED_USER": None,
    "DEFAULT_THROTTLE_RATES": {"auth": env("AUTH_RATE_LIMIT", "30/min")},
}

# --- MongoDB (one database per service) ---------------------------------------
MONGODB_URI = env("MONGODB_URI", "mongodb://localhost:27017")
MONGODB_DB_NAME = f'{env("MONGODB_DB_PREFIX", "studyforge")}_{SERVICE_NAME}'

# --- Service discovery --------------------------------------------------------
SERVICE_URLS = {
    "auth": env("AUTH_SERVICE_URL", "http://localhost:8001"),
    "documents": env("DOCUMENT_SERVICE_URL", "http://localhost:8002"),
    "ai": env("AI_SERVICE_URL", "http://localhost:8003"),
    "study": env("STUDY_SERVICE_URL", "http://localhost:8004"),
    "progress": env("PROGRESS_SERVICE_URL", "http://localhost:8005"),
}

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "plain": {"format": f"[{SERVICE_NAME}] %(levelname)s %(name)s: %(message)s"}
    },
    "handlers": {"console": {"class": "logging.StreamHandler", "formatter": "plain"}},
    "root": {"handlers": ["console"], "level": env("LOG_LEVEL", "INFO")},
}

# --- Service-specific settings --------------------------------------------------
# auto = Claude if ANTHROPIC_API_KEY is set, else OpenAI if OPENAI_API_KEY is set,
# else the built-in offline demo generator (no API key needed, lower quality).
AI_PROVIDER = env("AI_PROVIDER", "auto").lower()
ANTHROPIC_MODEL = env("ANTHROPIC_MODEL", "claude-opus-5-5")
ANTHROPIC_EFFORT = env("ANTHROPIC_EFFORT", "medium")  # low | medium | high | xhigh | max, or "none" to omit
# Re-run a request on Anthropic's recommended fallback model if a safety
# classifier declines it (server-side, beta). Set to false to turn off.
ANTHROPIC_REFUSAL_FALLBACK = env_bool("ANTHROPIC_REFUSAL_FALLBACK", True)
OPENAI_MODEL = env("OPENAI_MODEL", "gpt-5-mini")
AI_MAX_OUTPUT_TOKENS = env_int("AI_MAX_OUTPUT_TOKENS", 32000)
# Upper bound on study-material characters sent with one request (~4 chars per
# token). When the selected documents are longer, each is shortened
# proportionally and the response says so - nothing is cut silently.
AI_MAX_SOURCE_CHARS = env_int("AI_MAX_SOURCE_CHARS", 300000)
