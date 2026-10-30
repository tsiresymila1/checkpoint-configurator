import hashlib
import secrets
from pwdlib import PasswordHash

passwords = PasswordHash.recommended()
DUMMY_HASH = passwords.hash(secrets.token_urlsafe(32))
COOKIE_NAME = "checkpoint_session"


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def verify(password: str, hashed: str) -> bool:
    try:
        return passwords.verify(password, hashed)
    except Exception:
        return False
