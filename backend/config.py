import os
from datetime import timedelta
from dotenv import load_dotenv

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(BASE_DIR, ".."))

load_dotenv(os.path.join(BASE_DIR, ".env"))


def _normalize_database_url(raw_url: str) -> str:
    if raw_url.startswith("postgres://"):
        return raw_url.replace("postgres://", "postgresql://", 1)
    return raw_url


class Config:
    FLASK_ENV = os.environ.get("FLASK_ENV", "development")
    DEMO_ACCOUNTS_ENABLED = os.environ.get(
        "DEMO_ACCOUNTS_ENABLED",
        "false" if os.environ.get("FLASK_ENV", "development").lower() == "production" else "true",
    ).lower() == "true"
    ADMIN_SETUP_TOKEN = os.environ.get("ADMIN_SETUP_TOKEN", "")
    SECRET_KEY = os.environ.get("SECRET_KEY", "smartgrid-ai-dev-secret-key-2026")
    JWT_SECRET_KEY = os.environ.get("JWT_SECRET_KEY", "smartgrid-ai-jwt-secret-key-2026")
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=8)
    JWT_REFRESH_TOKEN_EXPIRES = timedelta(days=7)
    SQLALCHEMY_DATABASE_URI = _normalize_database_url(
        os.environ.get(
            "DATABASE_URL",
            f"sqlite:///{os.path.join(BASE_DIR, 'smartgrid.db')}",
        )
    )
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True}
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    CORS_ORIGINS = os.environ.get(
        "CORS_ORIGINS", "http://localhost:5176,http://127.0.0.1:5176"
    ).split(",")
    FRONTEND_URL = os.environ.get("FRONTEND_URL", "http://localhost:5176")

    # SMTP Configuration (never exposed to frontend)
    SMTP_HOST = os.environ.get("SMTP_HOST", "smtp.gmail.com")
    SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))
    SMTP_USERNAME = os.environ.get("SMTP_USERNAME", "")
    SMTP_PASSWORD = os.environ.get("SMTP_PASSWORD", "")
    SMTP_USE_TLS = os.environ.get("SMTP_USE_TLS", "true").lower() == "true"
    SMTP_FROM_EMAIL = os.environ.get("SMTP_FROM_EMAIL", "")

    PASSWORD_RESET_EXPIRY_MINUTES = 30
    EMAIL_VERIFY_EXPIRY_HOURS = 24

    UPLOAD_FOLDER = os.path.join(PROJECT_ROOT, "datasets")
    EVIDENCE_FOLDER = os.path.join(BASE_DIR, "uploads", "evidence")
    ML_MODELS_FOLDER = os.path.join(PROJECT_ROOT, "ml_models")
    MAX_CONTENT_LENGTH = 16 * 1024 * 1024  # 16 MB max upload

    # Authorized APSPDCL API configuration (never exposed to frontend or logged)
    APSPDCL_API_BASE_URL = os.environ.get("APSPDCL_API_BASE_URL", "")
    APSPDCL_API_TOKEN = os.environ.get("APSPDCL_API_TOKEN", "")
    APSPDCL_FEED_ENABLED = os.environ.get("APSPDCL_FEED_ENABLED", "false").lower() == "true"


class TestConfig(Config):
    TESTING = True
    SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(minutes=30)
