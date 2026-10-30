"""ASGI entry point. Routes and database operations live in feature packages."""

from backend.app import create_app

app = create_app()
