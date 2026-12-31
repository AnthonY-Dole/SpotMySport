# Neon DB Clean Baseline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the three Alembic revisions with one clean baseline, remove the redundant search index, make search_vector generated, add missing contribution constraints, and separate pooled/direct Neon URLs.

**Architecture:** Keep the deliberately denormalized `places` table for read speed. Consolidate all schema DDL in one Alembic baseline, keep `unaccent`/`pg_trgm`/PostGIS, use a stored generated `search_vector`, and keep app traffic on `DATABASE_URL` (Neon pooled) while Alembic and ingestion prefer `DIRECT_DATABASE_URL`.

**Tech Stack:** FastAPI, SQLAlchemy 2, Alembic, psycopg 3, PostgreSQL 17 + PostGIS, pytest.

**Spec:** Design approved in conversation: option "Nettoyage propre" on 2026-12-30.

## Global Constraints

- No production data exists yet; local dev DB may be reset and re-imported from `backend/var/cache`.
- Preserve existing uncommitted user changes outside this plan.
- Do not commit; the worktree already contains unrelated user changes.
- Python 3.13; mypy strict; ruff line length 100.

## Review Focus

- Existing `contributions` reports referencing an unknown `place_id` must return 422, not 500.
- Search must stay accent/case-insensitive and match name/site/city/type/address/activities.
- `alembic.ini` must not override `DATABASE_URL`/`DIRECT_DATABASE_URL` with a hardcoded local URL.
- The generated `search_vector` must update automatically on INSERT and UPDATE.
- Deleting a place must set `contributions.place_id` to NULL rather than fail.

---

### Task 1: Single Baseline Migration and Schema Model Alignment

**Files:**
- Delete: `backend/alembic/versions/0001_initial.py`, `0002_search_unaccent_indexes.py`, `0003_contributions.py`
- Create: `backend/alembic/versions/0001_initial_schema.py`
- Modify: `backend/app/models/place.py`, `backend/app/models/city.py`, `backend/app/models/contribution.py`
- Modify: `backend/app/services/places.py`, `backend/app/api/routes/cities.py`
- Test: `backend/tests/integration/test_schema.py`, `backend/tests/integration/test_contributions.py`, `backend/tests/integration/test_places_search.py`

**Interfaces:**
- Baseline revision id: `0001_initial_schema`, `down_revision = None`.
- `immutable_unaccent(text)` created before `places`; `search_vector` generated column replaces trigger.
- Remove `ix_places_name_trgm`; keep unaccent trigram indexes; add `ix_cities_name_unaccent_trgm`.
- Add `contributions.place_id` FK (`ON DELETE SET NULL`) and indexes `(place_id)` and `(status, created_at)`.

- [ ] Add/adjust failing tests: schema assertions (single baseline, no redundant index, generated vector, city trgm, contributions FK/indexes), contribution validation, existing search tests.
- [ ] Implement migration/models/query changes.
- [ ] Reset test DB schema and run integration tests.

### Task 2: Neon Pooled/Direct URL Setup

**Files:**
- Modify: `backend/app/config.py`, `backend/app/db.py`, `backend/alembic/env.py`, `backend/alembic.ini`, `backend/app/ingestion/cli.py`
- Modify: `backend/tests/unit/test_config.py`, `backend/tests/integration/conftest.py`, `.env.example`, `README.md`

**Interfaces:**
- `Settings.database_url` (app, pooled on Neon) and optional `Settings.direct_database_url`.
- URL validator converts both `postgres://` and `postgresql://` to `postgresql+psycopg://`.
- Alembic uses explicit `sqlalchemy.url` when supplied (tests), otherwise `DIRECT_DATABASE_URL` or `DATABASE_URL`.
- Ingestion CLI builds its session factory from the direct URL when present.

- [ ] Add failing unit tests for both URLs.
- [ ] Implement config, DB factory helper, CLI and Alembic resolution; remove hardcoded URL from `alembic.ini`.
- [ ] Update `.env.example` and README Neon instructions.
- [ ] Run unit tests, ruff, mypy.

### Task 3: Reset Local Databases, Re-import and Full Verification

**Files:** no new source files; update README migration baseline wording.

- [ ] Drop/recreate `spotmysport_test` and `spotmysport`, run baseline migration.
- [ ] Run ingestion `uv run python -m app.ingestion.cli run all` from cache to verify real data import still works on the baseline.
- [ ] Run full `uv run pytest`, `uv run ruff check`, `uv run ruff format --check`, `uv run mypy app`, and size/index sanity queries.
