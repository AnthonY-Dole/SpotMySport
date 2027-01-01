import hmac
import html
from typing import Annotated
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import HTMLResponse, RedirectResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.admin_ui import ADMIN_HTML
from app.api.deps import get_session
from app.config import Settings, get_settings
from app.models.contribution import Contribution
from app.schemas.contribution import (
    ContributionAdminPage,
    ContributionCounts,
    ContributionOut,
)
from app.services.admin_auth import (
    SESSION_COOKIE,
    STATE_COOKIE,
    AdminSession,
    create_session,
    create_state,
    read_session,
    verify_state,
)
from app.services.contributions import (
    ContributionConflictError,
    GeocodeError,
    accept_contribution,
    get_contribution_for_update,
    reject_contribution,
)

router = APIRouter(tags=["admin"])

_SECURITY_HEADERS = {
    "Cache-Control": "no-store",
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": (
        "default-src 'self'; style-src 'self' 'unsafe-inline'; "
        "script-src 'self' 'unsafe-inline'; connect-src 'self'; "
        "img-src 'self' data:; frame-ancestors 'none'"
    ),
}


def _settings() -> Settings:
    return get_settings()


def _is_configured(settings: Settings) -> bool:
    return bool(
        settings.github_oauth_client_id
        and settings.github_oauth_client_secret
        and settings.admin_session_secret
    )


def _require_configured() -> Settings:
    settings = _settings()
    if not _is_configured(settings):
        raise HTTPException(status_code=503, detail="Admin authentication is not configured")
    return settings


def require_admin(request: Request) -> AdminSession:
    settings = _require_configured()
    session = read_session(request.cookies.get(SESSION_COOKIE), settings.admin_session_secret or "")
    if session is None:
        raise HTTPException(status_code=401, detail="Admin authentication required")
    return session


def require_admin_csrf(
    request: Request,
    session: Annotated[AdminSession, Depends(require_admin)],
) -> AdminSession:
    token = request.headers.get("x-csrf-token", "")
    if not token or not hmac.compare_digest(token, session.csrf):
        raise HTTPException(status_code=403, detail="Invalid CSRF token")
    return session


def _base_url(request: Request, settings: Settings) -> str:
    if settings.admin_public_url:
        return settings.admin_public_url.rstrip("/")
    return str(request.base_url).rstrip("/")


def _is_https(request: Request) -> bool:
    return (
        request.url.scheme == "https"
        or request.headers.get("x-forwarded-proto", "").split(",")[0].strip() == "https"
    )


def _html_response(content: str, status_code: int = 200) -> HTMLResponse:
    return HTMLResponse(content=content, status_code=status_code, headers=_SECURITY_HEADERS)


def _error_page(message: str, status_code: int) -> HTMLResponse:
    safe = html.escape(message)
    return _html_response(
        f"<!DOCTYPE html><html lang='fr'><head><meta charset='utf-8'>"
        f"<meta name='robots' content='noindex'><title>Admin</title></head>"
        f"<body style='font-family:sans-serif;padding:32px'><h1>Connexion impossible</h1>"
        f"<p>{safe}</p><p><a href='/admin'>Retour</a></p></body></html>",
        status_code,
    )


@router.get("/admin", response_class=HTMLResponse)
def admin_page() -> HTMLResponse:
    return _html_response(ADMIN_HTML)


@router.get("/admin/auth/login")
def admin_login(request: Request) -> Response:
    settings = _require_configured()
    nonce, state_token = create_state(settings.admin_session_secret or "")
    redirect_uri = f"{_base_url(request, settings)}/admin/auth/callback"
    query = urlencode(
        {
            "client_id": settings.github_oauth_client_id,
            "redirect_uri": redirect_uri,
            "scope": "read:user",
            "state": nonce,
            "allow_signup": "false",
        }
    )
    response = RedirectResponse(
        f"https://github.com/login/oauth/authorize?{query}", status_code=302
    )
    response.set_cookie(
        STATE_COOKIE,
        state_token,
        max_age=600,
        httponly=True,
        secure=_is_https(request),
        samesite="lax",
        path="/admin/auth",
    )
    return response


@router.get("/admin/auth/callback")
def admin_callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
) -> Response:
    settings = _require_configured()
    secret = settings.admin_session_secret or ""
    if not code or not verify_state(request.cookies.get(STATE_COOKIE), state, secret):
        return _error_page("État OAuth invalide ou expiré. Réessayez.", 400)
    redirect_uri = f"{_base_url(request, settings)}/admin/auth/callback"
    try:
        with httpx.Client(timeout=15.0) as client:
            token_response = client.post(
                "https://github.com/login/oauth/access_token",
                headers={"Accept": "application/json", "User-Agent": "SpotMySport/0.1"},
                data={
                    "client_id": settings.github_oauth_client_id,
                    "client_secret": settings.github_oauth_client_secret,
                    "code": code,
                    "redirect_uri": redirect_uri,
                },
            )
            token_response.raise_for_status()
            access_token = token_response.json().get("access_token")
            if not isinstance(access_token, str) or not access_token:
                return _error_page("Connexion GitHub refusée.", 401)
            user_response = client.get(
                "https://api.github.com/user",
                headers={
                    "Authorization": f"Bearer {access_token}",
                    "Accept": "application/vnd.github+json",
                    "User-Agent": "SpotMySport/0.1",
                },
            )
            user_response.raise_for_status()
            login = user_response.json().get("login")
    except (httpx.HTTPError, ValueError):
        return _error_page("Service GitHub indisponible. Réessayez.", 502)
    if not isinstance(login, str) or login.casefold() != settings.admin_github_login.casefold():
        return _error_page("Ce compte GitHub n'est pas autorisé.", 403)
    session_token, _ = create_session(login, secret)
    response = RedirectResponse("/admin", status_code=302)
    response.delete_cookie(STATE_COOKIE, path="/admin/auth")
    response.set_cookie(
        SESSION_COOKIE,
        session_token,
        max_age=8 * 60 * 60,
        httponly=True,
        secure=_is_https(request),
        samesite="lax",
        path="/",
    )
    return response


@router.post("/admin/auth/logout", status_code=204)
def admin_logout() -> Response:
    response = Response(status_code=204)
    response.delete_cookie(SESSION_COOKIE, path="/")
    return response


@router.get("/api/v1/admin/session")
def admin_session(request: Request) -> dict[str, object]:
    settings = _settings()
    if not _is_configured(settings):
        return {"configured": False, "authenticated": False}
    session = read_session(request.cookies.get(SESSION_COOKIE), settings.admin_session_secret or "")
    if session is None:
        return {"configured": True, "authenticated": False}
    return {
        "configured": True,
        "authenticated": True,
        "login": session.login,
        "csrf": session.csrf,
        "expires_at": session.exp,
    }


@router.get("/api/v1/admin/contributions", response_model=ContributionAdminPage)
def admin_contributions(
    session: Annotated[Session, Depends(get_session)],
    _: Annotated[AdminSession, Depends(require_admin)],
    status: Annotated[str | None, Query(pattern="^(pending|accepted|rejected)$")] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> ContributionAdminPage:
    counts_rows = session.execute(
        select(Contribution.status, func.count()).group_by(Contribution.status)
    ).all()
    counts = ContributionCounts()
    for key, value in counts_rows:
        if hasattr(counts, key):
            setattr(counts, key, int(value))
    query = select(Contribution)
    count_query = select(func.count()).select_from(Contribution)
    if status is not None:
        query = query.where(Contribution.status == status)
        count_query = count_query.where(Contribution.status == status)
    total = int(session.scalar(count_query) or 0)
    items = list(
        session.scalars(
            query.order_by(Contribution.created_at.desc(), Contribution.id.desc())
            .offset((page - 1) * limit)
            .limit(limit)
        )
    )
    return ContributionAdminPage(
        items=[ContributionOut.model_validate(item) for item in items],
        total=total,
        counts=counts,
    )


@router.post(
    "/api/v1/admin/contributions/{contribution_id}/accept",
    response_model=ContributionOut,
)
def admin_accept_contribution(
    contribution_id: int,
    session: Annotated[Session, Depends(get_session)],
    _: Annotated[AdminSession, Depends(require_admin_csrf)],
) -> Contribution:
    contribution = get_contribution_for_update(session, contribution_id)
    if contribution is None:
        raise HTTPException(status_code=404, detail="Contribution not found")
    try:
        return accept_contribution(session, contribution)
    except GeocodeError as exc:
        session.rollback()
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except ContributionConflictError as exc:
        session.rollback()
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.post(
    "/api/v1/admin/contributions/{contribution_id}/reject",
    response_model=ContributionOut,
)
def admin_reject_contribution(
    contribution_id: int,
    session: Annotated[Session, Depends(get_session)],
    _: Annotated[AdminSession, Depends(require_admin_csrf)],
) -> Contribution:
    contribution = get_contribution_for_update(session, contribution_id)
    if contribution is None:
        raise HTTPException(status_code=404, detail="Contribution not found")
    try:
        return reject_contribution(session, contribution)
    except ContributionConflictError as exc:
        session.rollback()
        raise HTTPException(status_code=409, detail=str(exc)) from exc
