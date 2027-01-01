from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from mcp.server.transport_security import TransportSecuritySettings
from sqlalchemy import Engine
from sqlalchemy.orm import sessionmaker

from app import db
from app.api.router import router
from app.api.routes.admin import router as admin_router
from app.config import cors_origin_list, get_settings
from app.mcp.server import build_mcp


def create_app(engine: Engine | None = None) -> FastAPI:
    app_engine = engine if engine is not None else db.engine
    session_factory = sessionmaker(bind=app_engine, expire_on_commit=False, autoflush=False)
    mcp = build_mcp(session_factory)
    mcp_app = mcp.streamable_http_app(
        streamable_http_path="/mcp",
        json_response=True,
        stateless_http=True,
        # Public endpoint behind Vercel: callers are not on localhost.
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
    )

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        async with mcp_app.router.lifespan_context(mcp_app):
            yield

    app = FastAPI(title="SpotMySport API", version="0.1.0", lifespan=lifespan)
    app.state.engine = app_engine
    app.state.session_factory = session_factory
    app.add_middleware(GZipMiddleware, minimum_size=1000)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origin_list(get_settings()),
        allow_methods=["GET", "POST"],
        allow_headers=["*"],
    )
    app.include_router(router, prefix="/api/v1")
    app.include_router(admin_router)
    # Mounted at root after API routes so POST /mcp hits the handler without a redirect.
    app.mount("/", mcp_app)
    return app


app = create_app()
