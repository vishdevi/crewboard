from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Settings come from real environment variables first, then the root .env file."""

    model_config = SettingsConfigDict(env_file=str(ROOT_DIR / ".env"), extra="ignore")

    DATABASE_URL: str = "sqlite:///./crewboard.db"
    SECRET_KEY: str = "change-me"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    BCRYPT_ROUNDS: int = 12
    FRONTEND_URL: str = "http://localhost:3000"

    # The first admin account is created on startup if it does not exist.
    ADMIN_NAME: str = "System Admin"
    ADMIN_EMAIL: str = "admin@crewboard.io"
    ADMIN_PASSWORD: str = "Admin@12345"


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
