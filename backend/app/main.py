from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from sqlalchemy import Engine
from sqlalchemy.orm import sessionmaker

from app import db
from app.api.router import router
from app.api.routes.admin import router as admin_router
from app.config import cors_origin_list, get_settings


def create_app(engine: Engine | None = None) -> FastAPI:
    app = FastAPI(title="SpotMySport API", version="0.1.0")
    app.state.engine = engine if engine is not None else db.engine
    app.state.session_factory = sessionmaker(
        bind=app.state.engine, expire_on_commit=False, autoflush=False
    )
    app.add_middleware(GZipMiddleware, minimum_size=1000)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origin_list(get_settings()),
        allow_methods=["GET", "POST"],
        allow_headers=["*"],
    )
    app.include_router(router, prefix="/api/v1")
    app.include_router(admin_router)
    return app


app = create_app()
