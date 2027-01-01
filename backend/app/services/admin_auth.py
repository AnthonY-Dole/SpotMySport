import base64
import hashlib
import hmac
import json
import secrets
import time
from dataclasses import dataclass
from typing import Any

SESSION_COOKIE = "sms_admin_session"
STATE_COOKIE = "sms_admin_oauth_state"
SESSION_TTL_SECONDS = 8 * 60 * 60
STATE_TTL_SECONDS = 10 * 60


@dataclass(frozen=True)
class AdminSession:
    login: str
    csrf: str
    exp: int


def _b64_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64_decode(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode(value + padding)


def sign_token(payload: dict[str, Any], secret: str) -> str:
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    encoded = _b64_encode(raw)
    signature = hmac.new(secret.encode("utf-8"), encoded.encode("ascii"), hashlib.sha256).digest()
    return f"{encoded}.{_b64_encode(signature)}"


def verify_token(token: str, secret: str, *, now: int | None = None) -> dict[str, Any] | None:
    try:
        encoded, signature = token.split(".", 1)
        expected = _b64_encode(
            hmac.new(secret.encode("utf-8"), encoded.encode("ascii"), hashlib.sha256).digest()
        )
        if not hmac.compare_digest(signature, expected):
            return None
        payload = json.loads(_b64_decode(encoded))
    except (ValueError, TypeError, json.JSONDecodeError):
        return None
    if not isinstance(payload, dict):
        return None
    exp = payload.get("exp")
    if not isinstance(exp, int) or exp <= (int(time.time()) if now is None else now):
        return None
    return payload


def create_session(login: str, secret: str, *, now: int | None = None) -> tuple[str, AdminSession]:
    timestamp = int(time.time()) if now is None else now
    csrf = secrets.token_urlsafe(24)
    exp = timestamp + SESSION_TTL_SECONDS
    token = sign_token({"sub": login, "csrf": csrf, "exp": exp}, secret)
    return token, AdminSession(login=login, csrf=csrf, exp=exp)


def read_session(token: str | None, secret: str) -> AdminSession | None:
    if not token:
        return None
    payload = verify_token(token, secret)
    if payload is None:
        return None
    login = payload.get("sub")
    csrf = payload.get("csrf")
    exp = payload.get("exp")
    if not isinstance(login, str) or not isinstance(csrf, str) or not isinstance(exp, int):
        return None
    return AdminSession(login=login, csrf=csrf, exp=exp)


def create_state(secret: str, *, now: int | None = None) -> tuple[str, str]:
    timestamp = int(time.time()) if now is None else now
    nonce = secrets.token_urlsafe(24)
    token = sign_token({"nonce": nonce, "exp": timestamp + STATE_TTL_SECONDS}, secret)
    return nonce, token


def verify_state(token: str | None, state: str | None, secret: str) -> bool:
    if not token or not state:
        return False
    payload = verify_token(token, secret)
    if payload is None:
        return False
    nonce = payload.get("nonce")
    return isinstance(nonce, str) and hmac.compare_digest(nonce, state)
