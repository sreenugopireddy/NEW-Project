import os
from datetime import timedelta

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(BASE_DIR, ".."))


class Config:
    SECRET_KEY = os.environ.get("SECRET_KEY", "smartgrid-ai-dev-secret-key-2026")
    JWT_SECRET_KEY = os.environ.get("JWT_SECRET_KEY", "smartgrid-ai-jwt-secret-key-2026")
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=8)
    SQLALCHEMY_DATABASE_URI = os.environ.get(
        "DATABASE_URL",
        f"sqlite:///{os.path.join(BASE_DIR, 'smartgrid.db')}",
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    CORS_ORIGINS = os.environ.get(
        "CORS_ORIGINS", "http://localhost:5176,http://127.0.0.1:5176"
    ).split(",")
    UPLOAD_FOLDER = os.path.join(PROJECT_ROOT, "datasets")
    EVIDENCE_FOLDER = os.path.join(BASE_DIR, "uploads", "evidence")
    ML_MODELS_FOLDER = os.path.join(PROJECT_ROOT, "ml_models")
    MAX_CONTENT_LENGTH = 16 * 1024 * 1024  # 16 MB max upload


class TestConfig(Config):
    TESTING = True
    SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(minutes=30)
