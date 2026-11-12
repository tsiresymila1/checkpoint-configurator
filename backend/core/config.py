import os
from dataclasses import dataclass
from pathlib import Path
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class Settings:
    data_dir: Path
    database_url: str
    max_file_bytes: int = 10 * 1024 * 1024
    max_project_files: int = 10
    cookie_secure: bool = False
    setup_enabled: bool = True
    trusted_proxies: tuple[str, ...] = ()
    allowed_origins: tuple[str, ...] = (
        "http://127.0.0.1:8000",
        "http://localhost:8000",
        "http://127.0.0.1:5173",
        "http://localhost:5173",
    )
    google_maps_api_key: str = ""

    @classmethod
    def from_env(cls):
        load_dotenv(ROOT / ".env")
        data = Path(os.getenv("CHECKPOINT_DATA_DIR", ROOT / "data")).resolve()
        return cls(
            data,
            os.getenv(
                "DATABASE_URL", f"sqlite:///{(data / 'studio.sqlite').as_posix()}"
            ),
            setup_enabled=os.getenv("CHECKPOINT_SETUP_ENABLED", "true").lower()
            == "true",
            trusted_proxies=tuple(
                v.strip()
                for v in os.getenv("TRUSTED_PROXIES", "").split(",")
                if v.strip()
            ),
            cookie_secure=os.getenv("COOKIE_SECURE", "false").lower() == "true",
            allowed_origins=tuple(
                v.strip()
                for v in os.getenv(
                    "ALLOWED_ORIGINS",
                    "http://127.0.0.1:8000,http://localhost:8000,http://127.0.0.1:5173,http://localhost:5173",
                ).split(",")
            ),
            google_maps_api_key=os.getenv("GOOGLE_MAPS_API_KEY", "").strip(),
        )
