from __future__ import annotations

from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Local application settings.

    Secrets are intentionally not committed. The sample password is an explicit
    prototype convenience and is only read from the local, gitignored .env file.
    """

    app_name: str = "Artha"
    version: str = "0.1.0"
    parser_version: str = "sbi-xlsx-1"
    database_url: str | None = None
    sample_password: str | None = None
    sample_path: Path = PROJECT_ROOT / "samples" / "private" / "sbi_sample.xlsx"
    # Comma-separated name fragments that identify transfers between the
    # user's own accounts. Generic defaults are always applied; this extends
    # them locally without hardcoding personal names in the public source.
    self_transfer_patterns: str = ""
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    max_upload_bytes: int = 25 * 1024 * 1024

    model_config = SettingsConfigDict(
        env_file=PROJECT_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def db_url(self) -> str:
        return self.database_url or f"sqlite:///{PROJECT_ROOT / 'data' / 'finance.db'}"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def self_transfer_pattern_list(self) -> list[str]:
        return [
            pattern.strip()
            for pattern in self.self_transfer_patterns.split(",")
            if pattern.strip()
        ]

    @property
    def sample_available(self) -> bool:
        return self.sample_path.is_file()

    @property
    def sample_password_configured(self) -> bool:
        return bool(self.sample_password)
