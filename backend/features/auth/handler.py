import ipaddress
import socket

from backend.features.auth import service
from backend.features.auth.security import COOKIE_NAME


def set_cookie(response, token, settings):
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=8 * 3600,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )


def sign_in(session, settings, response, payload, ip, setup=False):
    service.reserve_attempt(session, str(payload.email), ip)
    user, token = (
        service.setup(session, payload) if setup else service.login(session, payload)
    )
    set_cookie(response, token, settings)
    return user


def client_ip(request, settings):
    peer = request.client.host if request.client else "unknown"
    trusted = set()
    for host in settings.trusted_proxies:
        try:
            trusted.update(item[4][0] for item in socket.getaddrinfo(host, None))
        except OSError:
            continue
    if peer in trusted:
        forwarded = request.headers.get("x-forwarded-for", "").split(",")[-1].strip()
        try:
            return str(ipaddress.ip_address(forwarded))
        except ValueError:
            pass
    return peer


def update_profile(session, payload):
    return service.update_profile(session, payload)
