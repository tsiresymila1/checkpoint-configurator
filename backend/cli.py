"""Operator-only initialization, including when public setup is disabled."""

import argparse
from getpass import getpass

from pydantic import ValidationError
from sqlmodel import Session

from backend.core.config import Settings
from backend.core.database import build_engine, initialize
from backend.core.errors import ServiceError
from backend.features.auth.schemas import SetupInput
from backend.features.auth.service import setup


def main():
    parser = argparse.ArgumentParser(description="CPG Studio administration")
    parser.add_argument("command", choices=["bootstrap-admin"])
    parser.add_argument("--email", required=True)
    parser.add_argument("--name", required=True)
    args = parser.parse_args()
    password = getpass("Administrator password (at least 12 characters): ")
    if password != getpass("Confirm password: "):
        parser.error("Passwords do not match.")
    try:
        payload = SetupInput(email=args.email, name=args.name, password=password)
    except ValidationError:
        parser.error("Use a valid email/name and a password of 12–128 characters.")
    settings = Settings.from_env()
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    engine = build_engine(settings)
    try:
        initialize(engine)
        with Session(engine) as session:
            setup(session, payload, login_session=False)
    except ServiceError as exc:
        parser.exit(1, exc.detail + "\n")
    finally:
        engine.dispose()
    print("Administrator created. Sign in through the application.")


if __name__ == "__main__":
    main()
