import time

from app.services.admin_auth import (
    create_session,
    create_state,
    read_session,
    sign_token,
    verify_state,
    verify_token,
)


def test_session_roundtrip_and_tamper_rejection() -> None:
    now = int(time.time())
    token, session = create_session("AnthonY-Dole", "secret", now=now)
    loaded = read_session(token, "secret")
    assert loaded is not None
    assert loaded.login == "AnthonY-Dole"
    assert loaded.csrf == session.csrf
    assert read_session(token + "x", "secret") is None
    assert read_session(token, "other-secret") is None
    assert read_session(sign_token({"sub": "x", "csrf": "y", "exp": 1}, "secret"), "secret") is None


def test_state_roundtrip_and_expiry() -> None:
    nonce, token = create_state("secret", now=int(time.time()))
    assert verify_state(token, nonce, "secret")
    assert not verify_state(token, "wrong", "secret")
    expired = sign_token({"nonce": nonce, "exp": 1}, "secret")
    assert not verify_state(expired, nonce, "secret")
    assert verify_token(expired, "secret") is None
