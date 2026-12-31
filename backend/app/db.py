from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import NullPool

from app.config import get_settings

# Serverless instances scale horizontally and may freeze; avoid holding idle connections.
engine = create_engine(
    get_settings().database_url,
    poolclass=NullPool,
    # Compatible with transaction poolers such as PgBouncer (Neon, Supabase).
    connect_args={"prepare_threshold": None},
)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False, autoflush=False)


def make_direct_session_factory(database_url: str) -> sessionmaker[Session]:
    direct_engine = create_engine(database_url, pool_pre_ping=True)
    return sessionmaker(bind=direct_engine, expire_on_commit=False, autoflush=False)


def get_session() -> Iterator[Session]:
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()
