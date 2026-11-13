import os
import re
from dataclasses import dataclass
from pathlib import Path
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]


def tile_url(value: str) -> str:
    """A map tile URL template (https, with {z}, {x} and {y}), or "" for the default tiles."""
    value = value.strip()
    ok = value.startswith("https://") and all(k in value for k in ("{z}", "{x}", "{y}"))
    return value[:400] if ok else ""


def google_key(value: str) -> str:
    """A Google Maps key (letters, digits, dash and underscore only), or "" when there is none."""
    value = value.strip()
    return value if re.fullmatch(r"[A-Za-z0-9_-]{20,80}", value) else ""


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
    # GeoView map tiles. Empty = the public OpenStreetMap tiles (no key, no billing).
    geoview_tile_url: str = ""
    geoview_tile_attribution: str = ""
    # Optional Google Maps Platform key (needs a billing account). It is public by nature in the browser:
    # restrict it to the app's HTTP referrers in Google Cloud. Empty = OpenStreetMap only.
    geoview_google_maps_key: str = ""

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
            geoview_tile_url=tile_url(os.getenv("GEOVIEW_TILE_URL", "")),
            geoview_tile_attribution=os.getenv("GEOVIEW_TILE_ATTRIBUTION", "").strip()[:400],
            geoview_google_maps_key=google_key(os.getenv("GEOVIEW_GOOGLE_MAPS_KEY", "")),
        )
