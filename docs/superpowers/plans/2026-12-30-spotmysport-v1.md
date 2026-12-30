# SpotMySport v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a working vertical MVP of SpotMySport: Data ES + OpenStreetMap ingestion into PostgreSQL/PostGIS, a read-only FastAPI API, and an Expo SDK 58 app (Home, Map, Search, Place detail, Sources & licences) tested in Expo Go.

**Architecture:** Modular monolith. A Python package (`backend/`) holds SQLAlchemy models, a pure domain layer (normalization, sport taxonomy, dedupe rules), an ingestion pipeline with one adapter per source, and FastAPI routes over a geospatial query service. A single Expo app (`mobile/`) with expo-router, TanStack Query, a design-token theme, and MapLibre GL JS running inside a `react-native-webview` (typed `postMessage` bridge).

**Tech Stack:** Python 3.13+ (env has 3.14) with uv, FastAPI, SQLAlchemy 2, Alembic, GeoAlchemy2, psycopg 3, httpx, Pydantic v2, pytest, ruff, mypy; PostgreSQL 16 + PostGIS 3.4 (Docker); Expo SDK 58, TypeScript strict, expo-router, TanStack Query, react-native-webview, expo-location, AsyncStorage, MapLibre GL JS (inlined), OpenFreeMap styles, jest-expo + React Native Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-30-spotmysport-v1-design.md` — read it before starting. The spec is the source of truth for the data model, API contract, normalization/dedupe rules and mobile behavior; this plan fixes file paths, names, signatures, values and tests.

## Global Constraints

- All code, identifiers, comments, docs, and commit messages are in **English**. UI copy shown to the user is in **French** (and must never present `access_free=false` as "paid": use "Accès libre : oui/non").
- No fabricated data, no invented API fields, no stub/mock features left in the product. Unknown source values become `null`, never a guessed default.
- Backend commands run from `backend/` via `uv run ...`; mobile commands run from `mobile/` via `npm run ...`.
- Backend checks: `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy app`, `uv run pytest`. Integration tests use `TEST_DATABASE_URL`, default `postgresql+psycopg://spotmysport:spotmysport@localhost:5432/spotmysport_test`; never touch the dev database from tests.
- Mobile checks: `npm run typecheck` (`tsc --noEmit`, strict), `npm run lint` (Expo ESLint), `npm test` (jest-expo). No `any` unless justified; API types mirror backend field names exactly (`snake_case`).
- API prefix `/api/v1`; read-only, no auth; errors always `{"detail": "..."}`; GZip enabled; CORS from `CORS_ORIGINS`.
- Postgres/PostGIS is the only datastore; no extra services, queues, or search engines.
- Every task ends with a commit in English, e.g. `feat(backend): add data es import pipeline`.
- A "commit" step always stages only the files named in that task.

## Review Focus

Inputs/conditions the spec implies but no happy-path test naturally covers; each gets a test in the owning task.

1. **Malformed or partial source rows** (bad coordinates, unknown booleans, missing names, corrupt dates) must be skipped and counted, or recorded as row errors with `partial` status — never crash the run or invent values. Owned by Tasks 2 and 3.
2. **Rerunning imports / OSM matching a Data ES place** must stay idempotent and never overwrite Data ES name, address or position; OSM edits to contributed fields must propagate. Owned by Task 5.
3. **Invalid or degenerate query input** (unknown feature key, lat without lon/radius, radius > 50, inverted/malformed bbox, zoom outside 3–20) must return 422 with `{"detail": ...}`; empty tables must return empty 200 responses; inactive/unknown places must return 404. Owned by Tasks 6–9.
4. **Result caps**: more than 1,500 places in a high-zoom viewport must still return clusters, and filters (text, sport, amenities, radius) must apply identically in cluster and place modes. Owned by Task 9.
5. **Mobile resilience**: HTTP timeout/abort must raise a readable `ApiError`, invalid WebView messages must be ignored, and detail sheets must omit sections whose data is absent. Owned by Tasks 10, 11 and 14.

---

### Task 1: Backend foundation, PostGIS schema, health endpoint

**Files:**
- Create: `docker-compose.yml`, `.env.example`, `.gitignore`, `backend/docker/init-test-db.sql`
- Create: `backend/pyproject.toml`, `backend/alembic.ini`, `backend/alembic/env.py`, `backend/alembic/script.py.mako`, `backend/alembic/versions/0001_initial.py`
- Create: `backend/app/__init__.py`, `backend/app/config.py`, `backend/app/db.py`, `backend/app/main.py`
- Create: `backend/app/models/__init__.py`, `backend/app/models/base.py`, `backend/app/models/place.py`, `backend/app/models/city.py`, `backend/app/models/ingestion.py`
- Create: `backend/app/api/__init__.py`, `backend/app/api/router.py`, `backend/app/api/routes/__init__.py`, `backend/app/api/routes/health.py`
- Create: `backend/tests/conftest.py`, `backend/tests/integration/conftest.py`, `backend/tests/integration/test_health.py`, `backend/tests/integration/test_schema.py`

**Interfaces:**
- `app/config.py`: `class Settings(BaseSettings)` with env fields `database_url` (`DATABASE_URL`, default `postgresql+psycopg://spotmysport:spotmysport@localhost:5432/spotmysport`), `api_host` (`0.0.0.0`), `api_port` (`8000`), `cors_origins` (`CORS_ORIGINS`, default `"*"`), `ingest_cache_dir` (`INGEST_CACHE_DIR`, default `Path("var/cache")`), `overpass_url` (`OVERPASS_URL`, default `"https://overpass-api.de/api/interpreter"`), `user_agent` (`USER_AGENT`, default `"SpotMySport/0.1 (local MVP)"`), `map_cluster_max_zoom` (`11`), `map_max_features` (`1500`). `get_settings() -> Settings` (lru_cache), `cors_origin_list(settings: Settings) -> list[str]` (splits on comma; `"*"` → `["*"]`).
- `app/db.py`: module `engine`, `SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)`, `get_session() -> Iterator[Session]` (FastAPI dependency).
- `app/main.py`: `create_app(engine: Engine | None = None) -> FastAPI` — stores the engine on `app.state.engine`, creates a session factory bound to it, overrides nothing else; registers GZip + CORS middleware, mounts `app.api.router.router` at `/api/v1`; module-level `app = create_app()`.
- `app/models/*`: `Base(DeclarativeBase)`, classes `Place`, `PlaceSource`, `City`, `PostalCode`, `ImportRun`, `ImportCheckpoint` exactly matching spec §7 (column names, nullability, FKs, unique constraints, check constraints on `nature`, `source`, run `status`, defaults, indexes). `Place.location` is `Geography(geometry_type="POINT", srid=4326)` NOT NULL.
- Migration `0001_initial`: creates extensions `postgis`, `unaccent`, `pg_trgm`; tables in FK order; all indexes from spec §7; trigger function `places_search_vector_update()` (French `to_tsvector` over `unaccent` of `name`, `site_name`, `city_name`, `type_name`, `address`, `array_to_string(raw_activities, ' ')`) + BEFORE INSERT OR UPDATE trigger on `places` filling `search_vector`.
- `GET /api/v1/health`: executes `SELECT 1` on `request.app.state.engine`; 200 `{"status":"ok","database":"ok"}`; on `SQLAlchemyError` returns 503 `{"detail":"Database unavailable"}`.

- [ ] **Step 1: Create infra and project config**

`docker-compose.yml`: service `db` using `postgis/postgis:16-3.4`, env `POSTGRES_USER=spotmysport`, `POSTGRES_PASSWORD=spotmysport`, `POSTGRES_DB=spotmysport`, port `5432:5432`, named volume `pgdata`, healthcheck `pg_isready -U spotmysport`, bind-mount `./backend/docker/init-test-db.sql:/docker-entrypoint-initdb.d/01-test-db.sql:ro`. That SQL file contains `CREATE DATABASE spotmysport_test;`.
`backend/pyproject.toml`: project `spotmysport-backend`, `requires-python = ">=3.13"`, dependencies `fastapi`, `uvicorn[standard]`, `sqlalchemy>=2`, `alembic`, `geoalchemy2`, `psycopg[binary]>=3`, `pydantic>=2`, `pydantic-settings`, `httpx`; dev group `pytest`, `pytest-cov`, `ruff`, `mypy`, `types-*` as needed; `[tool.ruff] line-length = 100`, target py313; `[tool.mypy] python_version = "3.13"`, `strict = true`, `plugins = []`; pytest `testpaths = ["tests"]`.
`.gitignore`: `.env`, `.venv/`, `__pycache__/`, `.pytest_cache/`, `.mypy_cache/`, `.ruff_cache/`, `backend/var/`, `.coverage`, `htmlcov/`, `node_modules/`, `mobile/.expo/`, `mobile/dist/`, `mobile/src/features/map/map-html.generated.ts`.
`.env.example`: every backend env var with dev defaults plus a commented `EXPO_PUBLIC_API_URL=http://<LAN-IP>:8000` line for mobile.

- [ ] **Step 2: Write failing health and schema tests**

`tests/integration/test_health.py`:
```python
def test_health_ok(client):
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "database": "ok"}

def test_health_database_down():
    bad = create_engine(
        "postgresql+psycopg://nobody:nobody@127.0.0.1:1/none",
        connect_args={"connect_timeout": 1},
    )
    r = TestClient(create_app(engine=bad)).get("/api/v1/health")
    assert r.status_code == 503
    assert r.json() == {"detail": "Database unavailable"}
```
`tests/integration/test_schema.py`: asserts tables `places, place_sources, cities, postal_codes, import_runs, import_checkpoints` exist; indexes on `places` include one using `gist` on `location` and one using `gin` on `search_vector`; inserting a place with `name='Piscine municipale'`, `site_name=NULL`, `city_name='Lyon'` yields `search_vector @@ websearch_to_tsquery('french', 'piscine')` true and updating `name` updates the vector.

`tests/integration/conftest.py`: session-scoped `engine` from `TEST_DATABASE_URL`; run `alembic upgrade head` against it programmatically (`alembic.config.Config("alembic.ini")`, `set_main_option("sqlalchemy.url", url)`); function-scoped `db_session` truncating the six tables (`RESTART IDENTITY CASCADE`) before yield and committing; `client` fixture = `TestClient(create_app(engine=engine))`; `session_factory` fixture = `sessionmaker(bind=engine, expire_on_commit=False)`.

- [ ] **Step 3: Run tests and confirm they fail**

Run: `docker compose up -d db` then `cd backend && uv sync && uv run pytest tests/integration/test_health.py tests/integration/test_schema.py -v`
Expected: collection/import errors for missing `app.main`, `app.models`, `app.config`.

- [ ] **Step 4: Implement config, models, migration, app factory and health route**

Write the files listed above; run `uv run alembic revision --autogenerate` only as a draft reference if convenient, then hand-check the migration against spec §7 (autogenerate misses extensions, trigger, and some index opclasses; write those with `op.execute`).

- [ ] **Step 5: Run tests and confirm they pass**

Run: `uv run alembic upgrade head && uv run pytest tests/integration/test_health.py tests/integration/test_schema.py -v`
Expected: PASS. Also `uv run ruff check . && uv run mypy app` clean.

- [ ] **Step 6: Commit**

```bash
git add .gitignore .env.example docker-compose.yml backend
git commit -m "feat(backend): add postgis schema, config and health endpoint"
```

---

### Task 2: Domain rules — parsing, sports taxonomy, features/dimensions

**Files:**
- Create: `backend/app/domain/__init__.py`, `backend/app/domain/sports.py`, `backend/app/domain/parsing.py`, `backend/app/domain/features.py`
- Create: `backend/tests/unit/__init__.py`, `backend/tests/unit/test_parsing.py`, `backend/tests/unit/test_sports.py`, `backend/tests/unit/test_features.py`

**Interfaces:**
- `app/domain/parsing.py`:
  - `clean_text(value: str | None) -> str | None` (strip, collapse inner whitespace, empty → None)
  - `normalise_key(value: str) -> str` (lowercase, strip accents, non-alphanumerics → single space, strip)
  - `parse_bool(value: str | None) -> bool | None` (case-insensitive `true/oui/1/yes` → True; `false/non/0/no` → False; else None)
  - `parse_nature(value: str | None) -> Literal["interieur", "exterieur"] | None` ("Intérieur"/"interieur" → `interieur`, "Extérieur" → `exterieur`, else None)
  - `parse_float(value: str | None) -> float | None` (accepts `.` or `,` decimal separator; non-finite/empty/invalid → None)
  - `parse_int(value: str | None) -> int | None`
  - `parse_date(value: str | None) -> date | None` (ISO date prefix `YYYY-MM-DD`; invalid → None)
  - `parse_coordinates(coord: str | None, x: str | None, y: str | None) -> tuple[float, float] | None` — returns `(lat, lon)`; parses `"lat, lon"` first; if missing/invalid falls back to `(y, x)`; validates lat ∈ [-90, 90], lon ∈ [-180, 180]; anything else → None.
  - `split_activities(value: str | None) -> list[str]` (comma-separated, trimmed, no empties, order-preserving dedupe)
  - `department_from_postcode(postcode: str | None) -> str | None` — 5-digit French postcode; prefix `97`/`98` → first 3 chars; `20` → `2A` if int(postcode) < 20200 else `2B`; else first 2 chars; invalid → None.
  - `NATURES: tuple[tuple[str, str], ...] = (("interieur", "Intérieur"), ("exterieur", "Extérieur"))`
- `app/domain/sports.py`:
  - `@dataclass(frozen=True) class Sport: key: str; label: str`
  - `SPORTS: tuple[Sport, ...]` — the 22 keys from spec §7 in spec order, with labels: Football, Basket-ball, Tennis, Rugby, Handball, Volleyball, Badminton, Tennis de table, Natation, Athlétisme, Escalade, Skatepark, Fitness / musculation, Street workout, Multisports, Cyclisme / VTT, Sports de combat, Sports nautiques, Tir, Équitation, Golf, Autre.
  - `SPORT_KEYS: frozenset[str]`; `sport_label(key: str) -> str` (falls back to "Autre").
  - `canonical_sports(activities: Sequence[str], type_famille: str | None = None, type_name: str | None = None) -> tuple[str, list[str]]` — maps raw Data ES activity labels and type labels through accent-insensitive keyword rules (e.g. football, basket, tennis de table before tennis, rugby, hand, volley, badminton, natation/bassin/piscine, athlétisme/piste, escalade, skate/roller, fitness/musculation, parcours sportif/street workout, multisport, cyclisme/vtt, judo/karaté/boxe/lutte/arts martiaux, voile/canoë/aviron/surf/nautique, tir, équitation, golf). Rule: keys from mapped activities in order; if none map, try `type_famille` then `type_name`; if still none → `("autre", ["autre"])`. Deduplicated, order-preserving; primary = first key.
  - `OSM_SPORT_MAP: dict[str, str]` (e.g. `soccer→football`, `table_tennis→tennis_de_table`, `swimming→natation`, `athletics→athletisme`, `climbing→escalade`, `skateboard→skatepark`, `fitness→fitness`, `multi→multisports`, `cycling→cyclisme`, `martial_arts`/`boxing`/`judo`→`sports_combat`, `sailing`/`canoe`/`surf`/`rowing`→`sports_nautiques`, `shooting`→`tir`, `equestrian`→`equitation`, `golf`→`golf`, plus explicit keys for the other canonical sports).
  - `osm_sports(tags: Mapping[str, str]) -> tuple[str, list[str], list[str]]` — splits `tags["sport"]` on `;`, lowercases tokens, maps via `OSM_SPORT_MAP`; returns `(primary, keys, raw_tokens)`; unmapped/none → `("autre", ["autre"], raw_tokens)`.
- `app/domain/features.py`:
  - `FEATURES: tuple[tuple[str, str], ...] = (("douche", "Douche"), ("sanitaires", "Sanitaires"), ("vestiaires", "Vestiaires"), ("eclairage", "Éclairage"), ("tribunes", "Tribunes"))`
  - `FEATURE_KEYS: frozenset[str]`; `DIMENSION_LABELS: dict[str, str]` (`longueur: Longueur`, `largeur: Largeur`, `hauteur: Hauteur`, `surface: Surface`, `bassin_longueur`, `bassin_largeur`, `bassin_surface`, `bassin_profondeur_min`, `bassin_profondeur_max`, `piste_longueur`, `sae_hauteur`, `sae_surface`, `sae_couloirs`).
  - `extract_features(row: Mapping[str, str]) -> dict[str, object]` — boolean keys only when explicitly true: `douche`←`equip_douche`, `sanitaires`←`equip_sanit`, `vestiaires`←`equip_vest_sport`, `eclairage`←`equip_eclair`; `tribunes`←`parse_int(equip_trib_nb)` when not None; `sol`←`clean_text(equip_sol)` when present.
  - `extract_dimensions(row: Mapping[str, str]) -> dict[str, float | int]` — only non-null parsed values from verified field names: `equip_long`, `equip_larg`, `equip_haut`, `equip_surf`, `equip_bassin_long`, `equip_bassin_larg`, `equip_bassin_surf`, `equip_bassin_min`, `equip_bassin_max`, `equip_piste_long`, `equip_sae_haut`, `equip_sae_surf`, `equip_sae_couloir` (int).

- [ ] **Step 1: Write failing unit tests**

`test_parsing.py`:
```python
def test_parse_bool_accepts_source_variants_and_rejects_noise():
    assert parse_bool("Oui") is True
    assert parse_bool("true") is True
    assert parse_bool("0") is False
    assert parse_bool("Non") is False
    assert parse_bool("") is None
    assert parse_bool("peut-être") is None

def test_parse_coordinates_prefers_combined_then_xy_and_rejects_out_of_range():
    assert parse_coordinates("47.0059, 3.16007", None, None) == (47.0059, 3.16007)
    assert parse_coordinates("", "3.16007", "47.0059") == (47.0059, 3.16007)
    assert parse_coordinates("95.0, 3.0", "3.0", "95.0") is None
    assert parse_coordinates("abc", None, None) is None

def test_department_from_postcode_handles_corsica_and_overseas():
    assert department_from_postcode("69001") == "69"
    assert department_from_postcode("20000") == "2A"
    assert department_from_postcode("20200") == "2B"
    assert department_from_postcode("97400") == "974"
    assert department_from_postcode("97600") == "976"
    assert department_from_postcode("") is None
```
`test_sports.py`:
```python
def test_canonical_sports_maps_activities_and_orders_primary_first():
    assert canonical_sports(["Football"]) == ("football", ["football"])
    assert canonical_sports(["Basket-Ball", "Tennis de table"]) == (
        "basketball", ["basketball", "tennis_de_table"])

def test_canonical_sports_falls_back_to_type_and_then_autre():
    assert canonical_sports([], "Terrain de football", None) == ("football", ["football"])
    assert canonical_sports(["Pétanque"], "Autre", None) == ("autre", ["autre"])

def test_osm_sports_maps_tags_and_keeps_raw_labels():
    primary, keys, raw = osm_sports({"sport": "soccer;table_tennis"})
    assert (primary, keys, raw) == ("football", ["football", "tennis_de_table"], ["soccer", "table_tennis"])
    assert osm_sports({"leisure": "pitch"}) == ("autre", ["autre"], [])
```
`test_features.py`: `extract_features` with `{"equip_douche": "true", "equip_sanit": "false", "equip_eclair": "Oui", "equip_vest_sport": "", "equip_trib_nb": "500", "equip_sol": "Gazon naturel"}` returns `{"douche": True, "eclairage": True, "tribunes": 500, "sol": "Gazon naturel"}` (no False/None keys); `extract_dimensions` on the verified fields returns only parsed keys, e.g. `{"longueur": 105.0, "largeur": 68.0, "bassin_profondeur_min": 1.2}`.

- [ ] **Step 2: Run tests and confirm they fail**

Run: `uv run pytest tests/unit/test_parsing.py tests/unit/test_sports.py tests/unit/test_features.py -v`
Expected: ImportError for `app.domain.*`.

- [ ] **Step 3: Implement the three domain modules**

Keep functions pure (no DB, no I/O). Keyword rules use `normalise_key` on both sides.

- [ ] **Step 4: Run tests and confirm they pass**

Run: `uv run pytest tests/unit -v && uv run ruff check . && uv run mypy app` — PASS/clean.

- [ ] **Step 5: Commit**

```bash
git add backend/app/domain backend/tests/unit
git commit -m "feat(backend): add parsing, sport taxonomy and feature extraction rules"
```

---

### Task 3: Data ES ingestion pipeline (adapter, normalizer, apply, reference tables)

**Files:**
- Create: `backend/app/ingestion/__init__.py`, `backend/app/ingestion/runs.py`, `backend/app/ingestion/adapters/__init__.py`, `backend/app/ingestion/adapters/data_es.py`, `backend/app/ingestion/normalize.py`, `backend/app/ingestion/apply.py`, `backend/app/ingestion/pipeline.py`
- Create: `backend/tests/fixtures/data_es_sample.csv`, `backend/tests/unit/test_data_es_adapter.py`, `backend/tests/unit/test_normalize_data_es.py`, `backend/tests/integration/test_data_es_import.py`

**Interfaces:**
- `app/ingestion/runs.py`:
  - `@dataclass class IngestionStats: read=0; created=0; updated=0; merged=0; skipped=0; errors=0` + `to_dict(self) -> dict[str, int]`.
  - `start_run(session: Session, source: str, params: dict[str, Any]) -> int` (status `running`).
  - `finish_run(session: Session, run_id: int, status: str, stats: IngestionStats, error: str | None = None) -> None` (sets `finished_at`, stats, status).
  - `get_checkpoint(session: Session, source: str, key: str) -> dict[str, Any] | None`; `set_checkpoint(session: Session, source: str, key: str, payload: dict[str, Any]) -> None` (upsert).
- `app/ingestion/adapters/data_es.py`:
  - `DATA_ES_CSV_URL = "https://equipements.sports.gouv.fr/api/explore/v2.1/catalog/datasets/data-es/exports/csv?delimiter=%3B"`; `DATA_ES_PORTAL_URL = "https://equipements.sports.gouv.fr"`; `DATA_ES_LICENCE = "Licence Ouverte / Etalab 2.0"`.
  - `csv_cache_path(cache_dir: Path) -> Path` → `cache_dir / "data_es" / "data-es.csv"`.
  - `download_csv(cache_dir: Path, *, force: bool = False, client: httpx.Client | None = None) -> Path` — returns cache if present and not force (zero HTTP); streams response to `<file>.part`, then `os.replace`; on error removes `.part` and raises; default client has `follow_redirects=True`, timeout 120s, `User-Agent` from settings.
  - `iter_rows(path: Path) -> Iterator[dict[str, str]]` (`csv.DictReader`, delimiter `";"`, utf-8-sig).
- `app/ingestion/normalize.py`:
  - `@dataclass(frozen=True) class NormalizedPlace` with fields: `source, source_id, source_updated_at: date | None, name, site_name, description, primary_sport, sports: tuple[str, ...], type_name, type_famille, nature, address, postal_code, city_name, city_code, department_code, department_name, region_code, region_name, lat: float, lon: float, access_free, access_public, wheelchair, website, phone, opening_hours, features: dict[str, Any], dimensions: dict[str, Any], raw_activities: tuple[str, ...], is_active: bool`.
  - `normalize_data_es_row(row: Mapping[str, str]) -> NormalizedPlace | None` — returns None when `source_id` (`equip_numero`) or name is missing, or coordinates invalid. Field mapping: `name=clean(equip_nom) or clean(inst_nom)`, `site_name=clean(inst_nom)`, `primary_sport/sports=canonical_sports(split_activities(aps_name), type_famille, type_name)`, `raw_activities=tuple(split_activities(aps_name))`, `type_name=clean(equip_type_name)`, `type_famille=clean(equip_type_famille)`, `nature=parse_nature(equip_nature)`, `address=clean(inst_adresse)`, `postal_code=clean(inst_cp)`, `city_name=clean(new_name)`, `city_code=clean(new_code)`, `department_code=clean(dep_code)`, `department_name=clean(dep_nom)`, `region_code=clean(reg_code)`, `region_name=clean(reg_nom)`, `access_free=parse_bool(equip_acc_libre)`, `access_public=parse_bool(equip_ouv_public_bool)`, `wheelchair=parse_bool(equip_acces_handi_mobilite)`, `website=clean(equip_url)`, `phone=None`, `opening_hours=None`, `description=None`, `features=extract_features(row)`, `dimensions=extract_dimensions(row)`, `is_active=parse_bool(equip_hs_bool) is not True`, `source="data_es"`, `source_updated_at=parse_date(equip_maj_date)`, `lat/lon=parse_coordinates(equip_coordonnees, equip_x, equip_y)`, `source_id=clean(equip_numero)`.
- `app/ingestion/apply.py`:
  - `DATA_ES_LICENCE`, `DATA_ES_SOURCE_URL` imported from adapter constants.
  - `apply_data_es_place(session: Session, item: NormalizedPlace) -> Literal["created", "updated"]` — upsert by `place_sources(source='data_es', source_id=item.source_id)`; creates place + source when absent; on update overwrites Data ES-owned fields and `is_active`, and updates OSM-fillable fields (`website, phone, opening_hours, wheelchair, description`) only when the new item value is not None (so OSM contributions survive); when Data ES supplies a value for a field in `OSM_FILLABLE_FIELDS`, removes that field from any linked OSM source's `contributed_fields` so later OSM reruns cannot overwrite it; `sports/primary_sport` only when `item.sports` is non-empty; OSM never writes `name/address/location`.
  - `refresh_reference_tables(session: Session) -> None` — delete and rebuild `cities` and `postal_codes` from active places (`is_active`): cities grouped by non-null `city_code` with `name=mode() WITHIN GROUP (ORDER BY city_name)`, `department_code/name` and `region_code/name` by mode, `lat/lon` = avg of `ST_Y/ST_X(location::geometry)`, `place_count=count(*)`; postal codes = distinct active rows with non-null `postal_code` and `city_code` (`postal_code, insee_code=city_code, city_name, department_code, department_name, region_code, region_name`).
  - `retire_missing_data_es(session: Session, seen_ids: Collection[str]) -> int` — bulk-load seen ids into a temp table, set `is_active=false` on places linked to a `data_es` source whose `source_id` is not in the set (returns count of places changed from active to inactive).
- `app/ingestion/pipeline.py`:
  - `@dataclass class DataEsResult: run_id: int; status: str; stats: IngestionStats`.
  - `run_data_es(session_factory, cache_dir: Path, *, force: bool = False, client: httpx.Client | None = None, batch_size: int = 2000) -> DataEsResult` — creates an `import_runs` row source `data_es`, params `{"force": force}`; downloads CSV; streams rows: increments `read` per row; `normalize_data_es_row` → None increments `skipped`; exceptions per row increment `errors` and log; buffered items flushed per `batch_size` in one transaction applying each item (`created`/`updated`), updating checkpoint `data_es` key `last_batch` with `{"last_source_id": ...}`; after loop: if `errors == 0`, `retire_missing_data_es(session, seen_ids)`; always `refresh_reference_tables` (when at least one batch succeeded); status `partial` if `errors > 0` else `success`; fatal exceptions mark run `failed` with `error` and re-raise.

- [ ] **Step 1: Write fixture and failing tests**

`tests/fixtures/data_es_sample.csv` — use the REAL column names from Data ES (semicolon-delimited, header includes at least the mapped fields above). Six rows:
1. `E001`, equip_nom `Terrain de football`, inst_nom `Stade Municipal`, Lyon `69123`, cp `69001`, `69`/`Rhône`, `84`/`Auvergne-Rhône-Alpes`, coords `45.7640, 4.8357`, `aps_name=Football`, douche true, sanit false, eclair true, tribunes 500, long 105, larg 68, surf 7140, sol `Gazon naturel`, acc_libre true, ouv_public true, handi true, hs `Non`, maj `2026-01-15`.
2. `E002`, equip_nom `Piscine Jean Taris`, Lyon, coords `45.7700, 4.8500`, `aps_name=Natation`, `equip_hs_bool=Oui` → stored inactive.
3. `E003`, equip_nom `Gymnase`, Villeurbanne `69266`, cp `69100`, coords EMPTY, `equip_x=4.8800`, `equip_y=45.7667`, `aps_name=Basket-Ball`, `equip_type_famille=Salle multisports` → fallback coordinates used.
4. `E004`, equip_nom `Terrain sans GPS`, no coords/x/y → skipped.
5. `E005`, equip_nom `Terrain aberrant`, coords `999, 4.8` → skipped.
6. `E006`, equip_nom EMPTY, inst_nom `Salle Polyvalente`, Villeurbanne, coords `45.7660, 4.8790`, `aps_name=Volley-Ball` → name falls back to `Salle Polyvalente`, active.

`test_data_es_adapter.py` using `httpx.MockTransport`: first `download_csv` performs one GET and writes file; second call without force makes zero requests; `force=True` re-downloads; failed download leaves no cache file. `test_normalize_data_es.py`: row 6 name fallback, row 5 returns None, row 2 `is_active is False`, row 1 feature/dimension dicts and `primary_sport == "football"`.
`tests/integration/test_data_es_import.py`:
```python
def test_data_es_import_creates_places_cities_and_is_idempotent(session_factory, tmp_path, db_session):
    client = fake_csv_client(Path("tests/fixtures/data_es_sample.csv"))
    first = run_data_es(session_factory, tmp_path, client=client)
    assert first.status == "success"
    assert first.stats.to_dict() == {"read": 6, "created": 4, "updated": 0,
                                     "merged": 0, "skipped": 2, "errors": 0}
    assert count_places(db_session) == 4
    assert count_active(db_session) == 3
    villes = {c.insee_code: c.place_count for c in db_session.scalars(select(City))}
    assert villes == {"69123": 1, "69266": 2}
    assert db_session.scalar(select(func.count()).select_from(PostalCode)) == 2
    run = db_session.get(ImportRun, first.run_id)
    assert run.status == "success" and run.finished_at is not None

    second = run_data_es(session_factory, tmp_path, client=client)
    assert (second.stats.created, second.stats.updated) == (0, 4)
    assert count_places(db_session) == 4
```
Additional tests: CSV missing E003 on a second run retires that place (`is_active` false, Villeurbanne count drops to 1); monkeypatching `pipeline.normalize_data_es_row` to raise for `E006` yields `status == "partial"`, `errors == 1`, run status `partial`, other places imported.

- [ ] **Step 2: Run tests and confirm they fail**

Run: `uv run pytest tests/unit/test_data_es_adapter.py tests/unit/test_normalize_data_es.py tests/integration/test_data_es_import.py -v`
Expected: ImportError for ingestion modules.

- [ ] **Step 3: Implement runs, adapter, normalize, apply, pipeline**

Follow interfaces exactly. Log per batch: source, batch number, stats so far (standard `logging`).

- [ ] **Step 4: Run tests and confirm they pass**

Run: `uv run pytest tests/unit tests/integration/test_data_es_import.py -v && uv run ruff check . && uv run mypy app` — PASS/clean.

- [ ] **Step 5: Commit**

```bash
git add backend/app/ingestion backend/tests/fixtures backend/tests/unit backend/tests/integration/test_data_es_import.py
git commit -m "feat(backend): add data es ingestion pipeline and reference tables"
```

---

### Task 4: Dedupe rules, OSM adapter and OSM normalization

**Files:**
- Create: `backend/app/domain/dedupe.py`, `backend/app/ingestion/adapters/osm.py`
- Modify: `backend/app/ingestion/normalize.py` (add `normalize_osm_element`)
- Create: `backend/tests/unit/test_dedupe.py`, `backend/tests/unit/test_osm_adapter.py`, `backend/tests/unit/test_normalize_osm.py`

**Interfaces:**
- `app/domain/dedupe.py`:
  - `@dataclass(frozen=True) class MatchCandidate: place_id: int; lat: float; lon: float; distance_m: float; name: str; site_name: str | None; sports: frozenset[str]; type_famille: str | None`.
  - `name_similarity(a: str | None, b: str | None) -> float` (0.0 if either empty; `difflib.SequenceMatcher` ratio on `normalise_key`).
  - `candidate_similarity(osm_name: str, candidate: MatchCandidate) -> float` → max similarity vs `name` and `site_name`.
  - `pick_data_es_match(osm_name: str, osm_sports: Collection[str], osm_type_famille: str | None, candidates: Sequence[MatchCandidate], *, radius_m: float = 40.0) -> MatchCandidate | None` — eligible = `distance_m <= radius_m` AND (sport intersection non-empty OR same non-null `type_famille`). Among eligible: those with similarity ≥ 0.6 win, ordered by similarity desc, distance asc, place_id asc; if none ≥ 0.6, nearest (distance asc, place_id asc).
  - `pick_osm_match(osm_name: str, osm_sports: Collection[str], candidates: Sequence[MatchCandidate], *, radius_m: float = 25.0) -> MatchCandidate | None` — eligible = `distance_m <= radius_m` AND (sport intersection non-empty OR similarity ≥ 0.7). If any eligible has similarity ≥ 0.7: highest similarity, then nearest, then place_id; else nearest eligible.
- `app/ingestion/adapters/osm.py`:
  - `LEISURE_TYPES = ("pitch", "sports_centre", "stadium", "swimming_pool", "track", "fitness_station", "skatepark", "climbing", "sports_hall")`
  - `class OverpassError(RuntimeError)`
  - `build_department_query(dep_code: str) -> str` — exact query:
    `[out:json][timeout:180]; area["boundary"="administrative"]["admin_level"="6"]["ref:INSEE"="<dep_code>"]->.a; ( nwr["leisure"~"^(pitch|sports_centre|stadium|swimming_pool|track|fitness_station|skatepark|climbing|sports_hall)$"](area.a); nwr["sport"](area.a); ); out center tags;`
  - `osm_cache_path(cache_dir: Path, dep_code: str) -> Path` → `cache_dir / "osm" / f"dep_{dep_code}.json"`.
  - `fetch_department(dep_code: str, cache_dir: Path, *, force: bool = False, client: httpx.Client | None = None, max_attempts: int = 3) -> dict[str, Any]` — returns cached JSON if file exists and not force; otherwise POST `data={"data": query}` to `settings.overpass_url` with `User-Agent` header, timeout 200s; retries on transport errors / 429 / 5xx up to `max_attempts` with sleep `2 ** attempt` seconds; writes cache atomically after success; raises `OverpassError` after exhausting attempts or on non-retriable 4xx.
  - `iter_elements(payload: dict[str, Any]) -> Iterator[dict[str, Any]]` → `payload.get("elements", [])`.
- `app/ingestion/normalize.py` additions:
  - `LEISURE_TYPE_FAMILLE: dict[str, str] = {"pitch": "Terrain de sports", "sports_centre": "Complexe sportif", "sports_hall": "Salle multisports", "stadium": "Stade", "swimming_pool": "Piscine", "track": "Piste d'athlétisme", "fitness_station": "Parcours de fitness", "skatepark": "Skatepark", "climbing": "Structure d'escalade"}`
  - `normalize_osm_element(element: Mapping[str, Any]) -> NormalizedPlace | None` — supports `type` in `node|way|relation`; coords from `lat/lon` (node) or `center.lat/center.lon` (way/relation); `source_id=f"{type}/{id}"`; tags = `element.get("tags") or {}`; skip (None) when name missing/empty, coordinates missing/invalid, or neither `leisure` in `LEISURE_TYPE_FAMILLE` nor a mapped OSM sport (`primary_sport != "autre"`). Field rules: `name=clean(tags["name"])`, `site_name=None`, `sports/primary_sport/raw_activities = osm_sports(tags)`, `type_name=clean(tags.get("leisure"))`, `type_famille=LEISURE_TYPE_FAMILLE.get(leisure)`, `nature="interieur"` if `tags.indoor=="yes"` or `tags.location=="indoor"`, `"exterieur"` if `tags.indoor=="no"` or `tags.location=="outdoor"`, else None; `address` = joined non-empty `addr:housenumber` + `addr:street`; `postal_code=clean(tags.get("addr:postcode"))`, `city_name=clean(tags.get("addr:city"))`, `city_code=None`, `department_code=department_from_postcode(postal_code)`, dept/region names None, `region_code=None`, `access_free`: `fee=="no"`→True, `fee=="yes"`→False else None; `access_public`: `access` in `{"no","private"}`→False, in `{"yes","permissive","designated"}`→True else None; `wheelchair`: `"yes"`→True, `"no"`→False else None; `website=clean(tags.get("website"))`, `phone=clean(tags.get("phone"))`, `opening_hours=clean(tags.get("opening_hours"))`, `description=clean(tags.get("description"))`; `features={}`, `dimensions={}`, `is_active=True`, `source="osm"`, `source_updated_at=None`.

- [ ] **Step 1: Write failing tests**

`test_dedupe.py`: similarity `"Stade Municipal"` vs `"Stade municipal"` == 1.0; candidate with site_name `"Stade Municipal"` gets high similarity even when name is `"Terrain de football"`; Data ES pick: candidate 12 m compatible with sim 0.7 beats candidate 5 m compatible with sim 0.3; candidate at 41 m ignored; incompatible type+sport ignored; OSM pick: two candidates within 25 m, same-sport 5 m (sim 0.2) vs other-sport 10 m (sim 0.9) → picks the 0.9 one; when none ≥ 0.7 → nearest same-sport.
`test_osm_adapter.py`: `build_department_query("69")` contains `["ref:INSEE"="69"]` and does not use regex on `ref:INSEE`; `fetch_department` with MockTransport returns cached file on second call (transport asserts no HTTP), `force=True` refetches, 500 twice then 200 succeeds after monkeypatched `time.sleep`, always-500 raises `OverpassError` after 3 attempts and writes no cache file.
`test_normalize_osm.py`: pitch node with `sport=soccer`, `name=Stade Municipal`, `fee=no`, `wheelchair=limited` → `primary_sport=="football"`, `type_famille=="Terrain de sports"`, `access_free is True`, `wheelchair is None`, `source_id=="node/1"`; way with `center` and `leisure=skatepark` → coordinates from center, `type_famille=="Skatepark"`; unnamed element → None; `leisure=park` without mapped sport → None; `leisure=pitch` without sport → valid with `primary_sport=="autre"`.

- [ ] **Step 2: Run tests and confirm they fail**

Run: `uv run pytest tests/unit/test_dedupe.py tests/unit/test_osm_adapter.py tests/unit/test_normalize_osm.py -v` — ImportError.

- [ ] **Step 3: Implement dedupe, OSM adapter and normalizer**

Throttle between Overpass department calls in the pipeline (not in the adapter), not here.

- [ ] **Step 4: Run tests and confirm they pass**

Run: `uv run pytest tests/unit -v && uv run ruff check . && uv run mypy app` — PASS/clean.

- [ ] **Step 5: Commit**

```bash
git add backend/app/domain/dedupe.py backend/app/ingestion/adapters/osm.py backend/app/ingestion/normalize.py backend/tests/unit
git commit -m "feat(backend): add osm adapter, normalization and dedupe rules"
```

---

### Task 5: OSM apply/merge, checkpoints, pipeline orchestration and CLI

**Files:**
- Modify: `backend/app/ingestion/apply.py`, `backend/app/ingestion/pipeline.py`
- Create: `backend/app/ingestion/cli.py`
- Create: `backend/tests/unit/test_cli_parser.py`, `backend/tests/integration/test_osm_import.py`

**Interfaces:**
- `apply.py` additions:
  - `OSM_LICENCE = "ODbL 1.0"`; `OSM_FILLABLE_FIELDS = ("website", "phone", "opening_hours", "wheelchair", "description")`.
  - `resolve_osm_city(session: Session, item: NormalizedPlace) -> NormalizedPlace` — if `item.city_code` is None and `postal_code` present: look up `postal_codes` for that postcode; if `city_name` present keep only rows whose normalised `city_name` matches, else all rows; if exactly one row remains, fill `city_code`, and fill missing `city_name`/`department_code`/`department_name`/`region_code`/`region_name` from it; otherwise leave `city_code=None` (keep `city_name`). Always fill `department_code` from postcode via `department_from_postcode` if still None.
  - `query_match_candidates(session: Session, lat: float, lon: float, *, radius_m: float, source: Literal["data_es", "osm"]) -> list[MatchCandidate]` — active places linked to `source` within `radius_m` (geography `ST_DWithin`), computing `distance_m` in SQL; only `data_es` candidates for `source="data_es"`, only places linked to an `osm` source for `source="osm"` (candidates must expose one place row; duplicate source rows resolved by `DISTINCT ON (place_id)`).
  - `apply_osm_place(session: Session, item: NormalizedPlace) -> Literal["created", "merged", "updated", "skipped"]`:
    1. Existing `place_sources(source='osm', source_id=item.source_id)`: update `source_updated_at`; if the place has a `data_es` source, overwrite only the fields listed in the OSM source row's `contributed_fields` that exist in `item` (clearing to None if OSM removed the value, except `wheelchair` only when item is True) and recompute `contributed_fields` as the non-null fillable fields OSM now supplies; if standalone OSM place (no `data_es` source), overwrite its OSM-owned fields from `item` (name, sports, type, nature, address, city/postcode/dept, access, wheelchair, contact fields, description) — return `"updated"`.
    2. Otherwise `item = resolve_osm_city(session, item)`; fetch Data ES candidates within 40 m and call `pick_data_es_match`; on match add a `place_sources` row (`source="osm"`, licence ODbL, `source_url=item.source_url`, `source_updated_at`), fill empty place fields for `OSM_FILLABLE_FIELDS` (for `wheelchair` only if `item.wheelchair is True`; never set False from OSM when absent? explicit False is allowed only if place value is None) and `sports/primary_sport` only when place `sports` is empty; record `contributed_fields` as the fields actually changed; never modify `name`, `site_name`, `address`, `location`, `city_*`, `department_*`, `region_*`, `type_*`, `access_*`; return `"merged"`.
    3. Else fetch OSM candidates within 25 m and call `pick_osm_match`; on match add a `place_sources` row with `contributed_fields=[]`; return `"merged"`.
    4. Else insert new `Place` from `item` (all fields) + `place_sources` row (`contributed_fields=[]`); return `"created"`.
  - `refresh_reference_tables` is called at the end of OSM runs too.
- `pipeline.py` additions:
  - `@dataclass class OsmResult: run_id: int; status: str; stats: IngestionStats; failed_departments: list[str]`.
  - `run_osm(session_factory, cache_dir: Path, *, departements: Sequence[str] | None = None, force: bool = False, client: httpx.Client | None = None) -> OsmResult` — departments = `departements` or `SELECT DISTINCT department_code FROM places p JOIN place_sources ps ON ps.place_id=p.id WHERE ps.source='data_es' AND p.department_code IS NOT NULL ORDER BY 1`; if empty → run `failed` with error "No Data ES departments found; run data_es first" and return status `failed` (do not raise); skip departments with existing checkpoint `dep:<code>` unless `force`; per department: `fetch_department` (cache dir, force, shared client), count `read` per element, normalize each (None → `skipped`), apply in one transaction, write checkpoint payload `{"elements": raw_count, "applied": applied}`; on failure rollback that department, append code to `failed_departments`, keep going; throttle 1 second between live department downloads (skip when using cache); after loop `refresh_reference_tables`; status `failed` if all attempted departments failed (and none succeeded), `partial` if some failed, else `success`.
  - `run_all(session_factory, cache_dir: Path, *, departements: Sequence[str] | None = None, force: bool = False, client: httpx.Client | None = None) -> tuple[DataEsResult, OsmResult]` — runs Data ES first (client `None` inside), then OSM with the passed client.
- `cli.py`:
  - `build_parser() -> argparse.ArgumentParser` — subcommand `run` with positional `source` choices `data_es|osm|all`, `--departements` (comma-separated string → list of stripped non-empty codes), `--force` store_true.
  - `main(argv: Sequence[str] | None = None) -> int` — configures logging, calls `run_data_es`/`run_osm`/`run_all` with `SessionLocal`, `get_settings().ingest_cache_dir`; prints a JSON line summary; returns 0 for `success`/`partial`, 1 for `failed` or fatal exception. Module guard `if __name__ == "__main__": raise SystemExit(main())`.

- [ ] **Step 1: Write failing tests**

`test_cli_parser.py`:
```python
def test_parse_run_osm_with_departments_and_force():
    args = build_parser().parse_args(["run", "osm", "--departements", "69,75", "--force"])
    assert (args.source, args.departements, args.force) == ("osm", "69,75", True)
```
`tests/integration/test_osm_import.py` (use `fake_csv_client` + `run_data_es` to seed Data ES sample, then a MockTransport OSM client keyed by dept code):
```python
def test_osm_merges_fills_empty_fields_and_never_overwrites_data_es(session_factory, tmp_path, db_session):
    run_data_es(session_factory, tmp_path / "cache", client=fake_csv_client(CSV))
    osm = fake_overpass_client({"69": overpass_payload([
        osm_node(1001, 45.7641, 4.8358, name="Stade Municipal", leisure="pitch", sport="soccer",
                 website="https://stade.example", opening_hours="Mo-Fr 08:00-20:00"),
        osm_node(1002, 45.7800, 4.8600, name="Skatepark du Parc", leisure="skatepark",
                 **{"addr:postcode": "69001", "addr:city": "Lyon"}),
    ])})
    res = run_osm(session_factory, tmp_path / "cache", departements=["69"], client=osm)
    assert res.status == "success"
    assert (res.stats.created, res.stats.merged) == (1, 1)
    db_session.expire_all()
    stade = place_by_source(db_session, "data_es", "E001")
    assert stade.name == "Terrain de football"
    assert stade.site_name == "Stade Municipal"
    assert stade.website == "https://stade.example"
    assert stade.opening_hours == "Mo-Fr 08:00-20:00"
    osm_src = source_row(db_session, "osm", "node/1001")
    assert set(osm_src.contributed_fields) >= {"website", "opening_hours"}
    skate = place_by_source(db_session, "osm", "node/1002")
    assert skate.city_code == "69123"
    assert skate.department_code == "69"
    assert get_checkpoint(db_session, "osm", "dep:69") is not None
```
Additional integration tests: rerun without force makes zero HTTP requests and changes no counts (MockTransport raising if called); `--force` when Data ES already has website does not override Data ES website; OSM phone edit on a contributed field (place.phone was empty and OSM supplied it) updates phone on rerun; second OSM node 5 m from the skatepark with same sport merges into the same place (`place_sources` count 2); dept `75` failing 500 makes run `partial`, `failed_departments == ["75"]`, checkpoint `dep:75` absent, and a resume call without force only requests `75`; OSM-only place in postcode shared by two communes (pre-insert a second `postal_codes` row for `69001` with insee `69123` vs another) and no matching city name leaves `city_code=None`.

- [ ] **Step 2: Run tests and confirm they fail**

Run: `uv run pytest tests/unit/test_cli_parser.py tests/integration/test_osm_import.py -v` — failures for missing functions/CLI.

- [ ] **Step 3: Implement apply additions, pipeline OSM/run_all and CLI**

Use `settings.user_agent` for Overpass and CSV requests. Log per-department progress.

- [ ] **Step 4: Run tests and confirm they pass**

Run: `uv run pytest -v && uv run ruff check . && uv run mypy app` — PASS/clean.

- [ ] **Step 5: Commit**

```bash
git add backend/app/ingestion backend/tests/unit/test_cli_parser.py backend/tests/integration/test_osm_import.py
git commit -m "feat(backend): add osm merge pipeline, checkpoints and ingestion cli"
```

---

### Task 6: Meta and cities endpoints

**Files:**
- Create: `backend/app/schemas/__init__.py`, `backend/app/schemas/common.py`, `backend/app/schemas/meta.py`, `backend/app/schemas/city.py`
- Create: `backend/app/api/routes/meta.py`, `backend/app/api/routes/cities.py`
- Modify: `backend/app/api/router.py`
- Create: `backend/tests/integration/factories.py`, `backend/tests/integration/test_meta_cities.py`

**Interfaces:**
- Schemas: `LabelOut(key: str, label: str)`; `MetaOut(sports: list[LabelOut], type_families: list[str], natures: list[LabelOut], features: list[LabelOut])`; `CityOut(insee_code: str, name: str, department_name: str | None, lat: float | None, lon: float | None, place_count: int)`; `CityListOut(items: list[CityOut])`.
- `GET /api/v1/meta` → `MetaOut`: sports from `SPORTS` (`key`,`label`); `type_families` = distinct non-null `places.type_famille` of active places ordered alphabetically (empty list on empty DB); `natures` from `NATURES`; `features` from `FEATURES`.
- `GET /api/v1/cities?q=&limit=10` (`limit` 1..50, default 10) → `CityListOut`: rows from `cities`; when `q` non-empty filter `unaccent(lower(name)) LIKE '%' || unaccent(lower(:q)) || '%'`; always order by `place_count DESC, name ASC`; `limit` applied. Empty `q` returns the top cities by `place_count`.
- `tests/integration/factories.py`:
  - `insert_place(session: Session, *, name: str = "Terrain de football", lat: float = 45.764, lon: float = 4.8357, source: str | None = "data_es", source_id: str | None = None, source_licence: str = "Licence Ouverte / Etalab 2.0", **fields: Any) -> int` — creates an active `Place` with defaults (`site_name=None`, `primary_sport="football"`, `sports=["football"]`, `type_name="Terrain de football"`, `type_famille="Terrain de grands jeux"`, `nature="exterieur"`, `city_name="Lyon"`, `postal_code="69001"`, `city_code="69123"`, `department_code="69"`, `department_name="Rhône"`, `region_code="84"`, `region_name="Auvergne-Rhône-Alpes"`, `access_free=True`, features `{}`, dimensions `{}`, `is_active=True`), overridable via `fields`; when `source` is not None also inserts a `place_sources` row (`source_id` default `f"ES-{uuid4().hex}"`, `licence=source_licence`, `source_url` per source); returns place id.
  - `insert_place_source(session: Session, place_id: int, *, source: str, source_id: str, licence: str | None = None, contributed_fields: list[str] | None = None) -> int`.

- [ ] **Step 1: Write failing integration tests**

`test_meta_cities.py`: `/api/v1/meta` returns 22 sports with `football` label `Football`, 9 features including `tribunes`, natures `interieur`/`exterieur`, and type families only from active places; `/api/v1/cities?q=lyo` returns `Lyon` (`insee_code=69123`) with `place_count`; `/api/v1/cities` with places in Lyon (2) and Villeurbanne (1) returns Lyon first; `limit=0` and `limit=51` → 422; empty DB → `{"items": []}`; inactive places never appear.

- [ ] **Step 2: Run tests and confirm they fail**

Run: `uv run pytest tests/integration/test_meta_cities.py -v` — 404/ImportError.

- [ ] **Step 3: Implement schemas, routes and factory**

- [ ] **Step 4: Run tests and confirm they pass**

Run: `uv run pytest tests/integration/test_meta_cities.py -v && uv run ruff check . && uv run mypy app`.

- [ ] **Step 5: Commit**

```bash
git add backend/app/schemas backend/app/api backend/tests/integration/factories.py backend/tests/integration/test_meta_cities.py
git commit -m "feat(backend): add meta and cities endpoints"
```

---

### Task 7: Places search/list endpoint

**Files:**
- Create: `backend/app/schemas/place.py`, `backend/app/api/deps.py`, `backend/app/services/__init__.py`, `backend/app/services/places.py`, `backend/app/api/routes/places.py`
- Modify: `backend/app/api/router.py`
- Create: `backend/tests/integration/test_places_search.py`

**Interfaces:**
- `app/schemas/place.py`:
  - `PlaceSummary(BaseModel)`: `id, name, site_name, primary_sport, sports, type_name, type_famille, city_name, postal_code, lat, lon, access_free, nature, wheelchair, distance_m: float | None = None` (types per spec §8 and TS mirror below).
  - `PlacePage(BaseModel)`: `items: list[PlaceSummary], total: int, page: int, limit: int, has_more: bool`.
- `app/api/deps.py`:
  - `@dataclass(frozen=True) class PlaceFilters`: `q, city_code, sport, type_famille, access_free, nature, wheelchair, features: tuple[str, ...], lat, lon, radius_km, bbox: tuple[float, float, float, float] | None`.
  - `parse_bbox(value: str) -> tuple[float, float, float, float]` — 4 comma-separated floats with `-180 <= minLon < maxLon <= 180` and `-90 <= minLat < maxLat <= 90`; else raises `HTTPException(422, detail="Invalid bbox: expected minLon,minLat,maxLon,maxLat")`.
  - `parse_features(value: str | None) -> tuple[str, ...]` — comma-split, trimmed, non-empty; every key must be in `FEATURE_KEYS`, else `HTTPException(422, detail=f"Unknown feature: {key}")`.
  - `get_place_filters(q, city_code, sport, type_famille, access_free, wheelchair, nature, features, lat, lon, radius_km, bbox) -> PlaceFilters` — FastAPI dependency: `q` max_length 100 (trim, empty→None); `lat` ge -90 le 90; `lon` ge -180 le 180; `radius_km` gt 0 le 50; `nature: Literal["interieur","exterieur"] | None`; requires `lat`, `lon`, `radius_km` either all three or none, else `HTTPException(422, detail="lat, lon and radius_km must be provided together")`; parses `bbox` when present.
- `app/services/places.py`:
  - `BASE_WHERE` equivalent: all queries filter `is_active IS TRUE`.
  - `search_places(session: Session, filters: PlaceFilters, *, page: int, limit: int) -> PlacePage` — SQL query selecting lat/lon via `ST_Y(location::geometry)`, `ST_X(location::geometry)`; optional `distance_m = ST_Distance(location, ref_point::geography)` when lat/lon given; filters: `city_code =`, `sport = ANY(sports)` (or `primary_sport =`? use `:sport = ANY(sports)` so multi-sport places match any accepted sport), `type_famille =`, `access_free =`, `nature =`, `wheelchair =`, features: for each key require `(features ->> :key) IS NOT NULL AND (features ->> :key) NOT IN ('false', '0', '')` (AND across keys; works for booleans true, non-zero counts, non-empty strings); `bbox`: `location && ST_MakeEnvelope(minLon, minLat, maxLon, maxLat, 4326)::geography`; radius: `ST_DWithin(location, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, :radius_m)`; `q`: `search_vector @@ websearch_to_tsquery('french', unaccent(:q)) OR name % :q OR unaccent(name) ILIKE :like OR unaccent(coalesce(site_name, '')) ILIKE :like` with `like = f"%{q}%"`; ordering: when `q` present → `ts_rank_cd(search_vector, websearch_to_tsquery('french', unaccent(:q))) DESC` first, then distance asc if position given, then `id ASC`; when no `q` and position present → distance asc, `id ASC`; otherwise `name ASC, id ASC`; `total` from matching rows; `has_more = page * limit < total`.
- `GET /api/v1/places` — parameters via dependency plus `page: int = Query(1, ge=1)`, `limit: int = Query(20, ge=1, le=50)` → `PlacePage`.

- [ ] **Step 1: Write failing integration tests**

`test_places_search.py`: seed with `insert_place` (Lyon football with douche+eclairage+tribunes 500, wheelchair True, access_free True; Villeurbanne basketball with douche only, access_free False; inactive place; second Lyon football). Assertions: no filters returns active places with `total=3, limit=2, has_more=True` and page 2 returns 1 item; `q=piscine` style text finds by name and `q=villeurbanne` finds by city; `sport=basketball` returns only basketball; `city_code=69123`; `type_famille`; `access_free=false` returns only explicitly false; `wheelchair=true`; `features=douche,eclairage` is AND (only Lyon football #1); `bbox` excludes outside; `lat=45.764&lon=4.8357&radius_km=2` returns distance-sorted results with `distance_m` approx 0 for exact point and excludes far places; `q=football&lat...` orders relevance then distance; pagination beyond last page `items=[]`, `has_more=False`. Validation: `lat` alone, `radius_km=51`, `features=sauna`, `bbox=1,2,3`, `bbox=5,45,4,46`, `limit=51` → 422 with non-empty `detail`; empty DB → 200 `{"items": [], "total": 0, "page": 1, "limit": 20, "has_more": false}`.

- [ ] **Step 2: Run tests and confirm they fail**

Run: `uv run pytest tests/integration/test_places_search.py -v` — 404/ImportError.

- [ ] **Step 3: Implement schemas, deps, service and route**

- [ ] **Step 4: Run tests and confirm they pass**

Run: `uv run pytest tests/integration/test_places_search.py -v && uv run ruff check . && uv run mypy app`.

- [ ] **Step 5: Commit**

```bash
git add backend/app/schemas/place.py backend/app/api backend/app/services backend/tests/integration/test_places_search.py
git commit -m "feat(backend): add places search endpoint with filters and pagination"
```

---

### Task 8: Place detail endpoint

**Files:**
- Modify: `backend/app/schemas/place.py`, `backend/app/services/places.py`, `backend/app/api/routes/places.py`
- Create: `backend/tests/integration/test_place_detail.py`

**Interfaces:**
- `PlaceSourceOut(BaseModel)`: `source: Literal["data_es", "osm"]`, `source_id: str`, `source_updated_at: date | None`, `licence: str`, `source_url: str`.
- `PlaceDetail(PlaceSummary)`: adds `description, address, department_code, department_name, region_name, website, phone, opening_hours, access_public, raw_activities: list[str], features: dict[str, Any], dimensions: dict[str, Any], sources: list[PlaceSourceOut], updated_at: datetime` (all optional except collections/sources/updated_at; `distance_m` stays None).
- `get_place(session: Session, place_id: int) -> PlaceDetail | None` — returns None when missing or `is_active` false; sources ordered by `source ASC, source_id ASC`.
- `GET /api/v1/places/{place_id}` → 200 `PlaceDetail` or 404 `{"detail": "Place not found"}`. Register this route AFTER all static `/places/...` routes (e.g. `/places/map` in Task 9) or constrain `place_id: int` — both: the map route must be declared before the dynamic one.

- [ ] **Step 1: Write failing integration tests**

Insert a place with features `{"douche": True, "tribunes": 500}`, dimensions `{"longueur": 105.0}`, two sources (data_es + osm with `contributed_fields=["website"]`, `source_updated_at=date(2026,1,15)`), `raw_activities=["Football","Athlétisme"]`; `GET /places/{id}` → 200 with `site_name`, `lat/lon`, `features`, `dimensions`, `sources` length 2 with licences, `updated_at` present. Inactive place → 404 `{"detail":"Place not found"}`; unknown id → 404; place with defaults → `features == {}`, `dimensions == {}`, `website is None`.

- [ ] **Step 2: Run tests and confirm they fail**

Run: `uv run pytest tests/integration/test_place_detail.py -v` — failures.

- [ ] **Step 3: Implement detail schema, service and route**

- [ ] **Step 4: Run tests and confirm they pass**

Run: `uv run pytest tests/integration/test_place_detail.py -v && uv run ruff check . && uv run mypy app`.

- [ ] **Step 5: Commit**

```bash
git add backend/app backend/tests/integration/test_place_detail.py
git commit -m "feat(backend): add place detail endpoint with sources"
```

---

### Task 9: Map endpoint with server-side clustering

**Files:**
- Modify: `backend/app/schemas/place.py` (or create `backend/app/schemas/map.py`), `backend/app/api/deps.py`, `backend/app/services/map.py`, `backend/app/api/routes/places.py`
- Create: `backend/tests/unit/test_map_grid.py`, `backend/tests/integration/test_places_map.py`

**Interfaces:**
- `app/api/deps.py`: `@dataclass(frozen=True) class MapFilters: filters: PlaceFilters; bbox: tuple[float, float, float, float]; zoom: int`; `get_map_filters(...)` dependency with required `bbox: str = Query(...)`, `zoom: int = Query(..., ge=3, le=20)` and the same optional filter parameters as `/places` (validation errors identical, 422 on invalid bbox/filters; radius allowed and intersected with bbox).
- `app/services/map.py`:
  - `grid_cell_size(zoom: int) -> float` → `360.0 / (2 ** zoom)`.
  - `cell_index(lon: float, lat: float, zoom: int) -> tuple[int, int]` → `(math.floor(lon / cell), math.floor(lat / cell))`.
  - `cell_bounds(ix: int, iy: int, zoom: int) -> tuple[float, float, float, float]` → `[ix*cell, iy*cell, (ix+1)*cell, (iy+1)*cell]`.
  - `build_map_feature_collection(session: Session, map_filters: MapFilters) -> dict[str, Any]` — one shared WHERE builder with `search_places` semantics (active + all `PlaceFilters` + `location && bbox envelope`). Count matching rows. If `zoom < settings.map_cluster_max_zoom` OR count > `settings.map_max_features`: cluster with SQL grouping by `floor(ST_X(location::geometry) / :cell)`, `floor(ST_Y(location::geometry) / :cell)`: geometry at cell centre `[(ix + 0.5) * cell, (iy + 0.5) * cell]`, properties `{"kind": "cluster", "count": n, "cell": f"{ix}:{iy}", "primary_sport": mode(primary_sport), "cell_bounds": [..]}`. Else: features ordered by `id ASC` (at most `map_max_features`), properties `{"kind": "place", "id", "name", "primary_sport", "type_famille", "access_free", "nature", "city_name"}`, geometry `[lon, lat]`. Returns a GeoJSON `FeatureCollection` (`{"type":"FeatureCollection","features":[...]}`).
  - `MAP_CACHE_CONTROL = "public, max-age=60"`.
- `GET /api/v1/places/map` (declared before `/places/{place_id}`) → JSON `FeatureCollection` with header `Cache-Control: public, max-age=60`.

- [ ] **Step 1: Write failing tests**

`test_map_grid.py`: `grid_cell_size(8) == 1.40625`; bounds of `cell_index(4.8357, 45.764, 12)` contain the point; cell string stable.
`test_places_map.py`:
- 3 places at Lyon/Villeurbanne within a bbox, `zoom=8` → all features `kind == "cluster"`, sum of counts == 3, cluster geometry inside its `cell_bounds`, `Cache-Control == "public, max-age=60"`.
- `zoom=12` with a tight bbox around Lyon → `kind == "place"` features with exact properties (including `city_name`), place outside bbox excluded, inactive excluded.
- Filters apply in both modes: `sport=football`, `q=...`, `features=douche`, `access_free=false`; `lat/lon/radius_km` together with bbox intersects both; a radius-only match outside bbox is excluded.
- Cap: insert 1501 active places within ~10 m around (45.764, 4.8357) via bulk insert, query `zoom=15` with a bbox around them → 0 place features, at least one cluster, counts sum to 1501 (plus any other qualifying places if present — use fresh truncation).
- Validation: missing `bbox`, missing `zoom`, `zoom=2`, `zoom=21`, `bbox=5,45,4,46`, `features=sauna` → 422 with `detail`; empty DB → 200 empty FeatureCollection.

- [ ] **Step 2: Run tests and confirm they fail**

Run: `uv run pytest tests/unit/test_map_grid.py tests/integration/test_places_map.py -v` — failures.

- [ ] **Step 3: Implement map schema/deps/service/route**

Ensure route declaration order keeps `/places/map` ahead of `/places/{place_id}`.

- [ ] **Step 4: Run tests and confirm they pass**

Run: `uv run pytest -v && uv run ruff check . && uv run mypy app`.

- [ ] **Step 5: Commit**

```bash
git add backend/app backend/tests/unit/test_map_grid.py backend/tests/integration/test_places_map.py
git commit -m "feat(backend): add viewport map endpoint with server-side clustering"
```

---

### Task 10: Mobile foundation — Expo config, theme, API client, filters library

**Files:**
- Create: `mobile/package.json`, `mobile/app.json`, `mobile/tsconfig.json`, `mobile/eslint.config.js`, `mobile/jest.config.js`, `mobile/jest.setup.ts`, `mobile/.gitignore`
- Create: `mobile/src/theme/sport-colors.json`, `mobile/src/theme/tokens.ts`, `mobile/src/theme/ThemeProvider.tsx`
- Create: `mobile/src/api/types.ts`, `mobile/src/api/client.ts`
- Create: `mobile/src/lib/filters.ts`, `mobile/src/lib/format.ts`
- Create: `mobile/src/components/Button.tsx`, `Chip.tsx`, `Card.tsx`, `TextField.tsx`, `EmptyState.tsx`, `ErrorState.tsx`, `Skeleton.tsx`
- Create: `mobile/src/api/__tests__/client.test.ts`, `mobile/src/lib/__tests__/filters.test.ts`, `mobile/src/lib/__tests__/format.test.ts`

**Interfaces:**
- `package.json` scripts: `"start": "expo start"`, `"android": "expo start --android"`, `"ios": "expo start --ios"`, `"test": "jest"`, `"typecheck": "tsc --noEmit"`, `"lint": "expo lint"`. Dependencies installed with `npx expo install` for SDK 58 compatibility: `expo`, `expo-router`, `expo-status-bar`, `expo-location`, `expo-linking`, `expo-constants`, `expo-font` (only if needed for icons), `react`, `react-native`, `react-native-safe-area-context`, `react-native-screens`, `react-native-webview`, `@react-native-async-storage/async-storage`, `@expo/vector-icons`, `@tanstack/react-query`; dev: `typescript`, `@types/react`, `jest`, `jest-expo`, `@testing-library/react-native`, `eslint`, `eslint-config-expo`. `app.json`: name `SpotMySport`, slug `spotmysport`, scheme `spotmysport`, orientation portrait, userInterfaceStyle `automatic`, plugins `["expo-router"]`, ios/android config minimal. `tsconfig.json` extends `expo/tsconfig.base` with `"strict": true`, paths `@/*` → `./src/*` (and app imports via relative or `@/`). `jest.config.js` preset `jest-expo`, `moduleNameMapper` for `@/` → `<rootDir>/src/`, `setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"]`. `eslint.config.js` uses `eslint-config-expo/flat`.
- `src/theme/sport-colors.json`: object mapping every one of the 22 sport keys to a distinct readable hex colour (e.g. `football: "#1B7F4B"`, `basketball: "#D9622B"`, `tennis: "#C7A008"`, `natation: "#1F7AC7"`, `autre: "#6B7280"`), designed for WCAG AA text contrast on light/dark surfaces where used as labels.
- `src/theme/tokens.ts`: `type ColorScheme = 'light' | 'dark'`; `type ThemeColors = { background, surface, surfaceAlt, text, textMuted, primary, onPrimary, border, danger, success }` (all `string`); `type Theme = { scheme; colors; spacing: {xs:4, sm:8, md:12, lg:16, xl:24}; radius: {sm:8, md:12, lg:20, full:999}; typography: Record<'title'|'subtitle'|'body'|'caption', TextStyle> }`; `lightTheme`, `darkTheme` (accessible contrast, minimum touch target 44 px documented); `sportColors: Record<string, string>` loaded from JSON.
- `ThemeProvider.tsx`: `ThemeProvider({ children })` resolving scheme = stored preference (`AsyncStorage` key `spotmysport.theme`) ?? `useColorScheme()` ?? `'light'`; `useTheme(): { theme: Theme; setScheme(scheme: ColorScheme): void; toggle(): void }` (`toggle` flips resolved scheme and persists). Context throws if used outside provider.
- `src/api/types.ts`: exact TS mirrors of backend JSON: `SourceKey`, `Meta`, `City`, `CityList`, `PlaceSummary`, `PlaceSource`, `PlaceDetail`, `PlacePage`, `Bbox = [number, number, number, number]`, `MapPlaceProperties = { kind:'place'; id:number; name:string; primary_sport:string; type_famille:string|null; access_free:boolean|null; nature:'interieur'|'exterieur'|null; city_name:string|null }`, `MapClusterProperties = { kind:'cluster'; count:number; cell:string; primary_sport:string|null; cell_bounds:Bbox }`, `MapFeature`, `MapCollection` (GeoJSON FeatureCollection of point features).
- `src/api/client.ts`: `class ApiError extends Error { constructor(public status: number, message: string) }`; `apiBaseUrl(): string` → `(process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000').replace(/\/+$/, '') + '/api/v1'`; `fetchJson<T>(path: string, params?: Record<string, string | number | boolean | undefined>, options?: { signal?: AbortSignal; timeoutMs?: number }): Promise<T>` — default timeout 10 000 ms; combines external signal and timeout; on 2xx returns parsed JSON; on non-2xx throws `ApiError(response.status, detailFromBody)` (body `detail` string if present, else French generic message); on timeout/abort throws `ApiError(0, 'Le délai de réponse est dépassé. Réessayez.')` for timeout and rethrows abort as `ApiError(0, 'Requête annulée.')` unless external signal aborted (then still readable error); non-JSON success body → `ApiError(response.status, 'Réponse invalide du serveur.')`.
- `src/lib/filters.ts`: `type SearchFilters = { q?: string; cityCode?: string; sport?: string; typeFamille?: string; accessFree?: boolean; nature?: 'interieur' | 'exterieur'; wheelchair?: boolean; features?: string[]; lat?: number; lon?: number; radiusKm?: number }`; `EMPTY_FILTERS: SearchFilters = { features: [] }`; `filtersToParams(filters: SearchFilters, extra?: Record<string, string | number | undefined>): Record<string, string>` mapping `cityCode→city_code`, `typeFamille→type_famille`, `accessFree→access_free`, `radiusKm→radius_km`, features joined with `,`, dropping `undefined`, `null`, empty strings and empty features, keeping `false` as `"false"`, merging `extra`; `activeFilterCount(filters: SearchFilters): number` counting non-empty sport, typeFamille, accessFree (!= undefined), nature, wheelchair (!= undefined), features length, radiusKm.
- `src/lib/format.ts`: `formatDistance(meters: number): string` (`<1000` → `"850 m"`, else one decimal with comma `"1,2 km"`); `formatNature(nature): string | null` (`Intérieur`/`Extérieur`/null); `formatAccessFree(v): string | null` (`true` → `"Accès libre : oui"`, `false` → `"Accès libre : non"`, null → null); `formatWheelchair(v): string | null` (`true` → `"Accessible PMR"`, `false` → `"Non accessible PMR"`, null → null); `formatAccessPublic(v): string | null` (`Ouvert au public : oui/non`); `formatDate(iso: string): string` (`dd/mm/yyyy` from ISO datetime/date, no timezone shift for date-only); `SPORT_LABELS: Record<string, string>` mirroring backend labels; `FEATURE_LABELS: Record<string, string>`; `DIMENSION_LABELS: Record<string, string>`.
- Components: `Button({ label, onPress, variant?: 'primary'|'secondary'|'ghost', disabled?, accessibilityLabel?, testID? })` (min height 44); `Chip({ label, selected?, onPress, color?, accessibilityLabel? })`; `Card({ children, onPress?, style? })`; `TextField({ label, value, onChangeText, placeholder?, accessibilityLabel?, autoFocus?, onSubmitEditing?, testID? })`; `EmptyState({ title, message, actionLabel?, onAction? })`; `ErrorState({ message, onRetry, retryLabel? })` (default retry label `"Réessayer"`); `Skeleton({ width?, height?, radius? })`. All use `useTheme()` tokens and accessibility props.

- [ ] **Step 1: Scaffold the Expo app and install dependencies**

Create the config files, run `npm install`, verify `npx expo install --check`.

- [ ] **Step 2: Write failing tests**

`client.test.ts` (mock `global.fetch`, fake timers for timeout): builds URL with params and base path; returns parsed JSON; 404 `{"detail":"Place not found"}` → rejects `ApiError` with `status=404` and message `Place not found`; timeout (fetch never resolves) → `ApiError` status 0 with French timeout message; external `AbortController.abort()` rejects with `ApiError` (not raw DOMException); non-JSON 500 → readable `ApiError`.
`filters.test.ts`:
```ts
expect(filtersToParams(
  { q: 'stade', cityCode: '69123', sport: 'football', features: ['douche', 'eclairage'],
    accessFree: false, lat: 45.764, lon: 4.8357, radiusKm: 10 },
  { page: 2, limit: 20 },
)).toEqual({
  q: 'stade', city_code: '69123', sport: 'football', features: 'douche,eclairage',
  access_free: 'false', lat: '45.764', lon: '4.8357', radius_km: '10', page: '2', limit: '20',
});
```
plus omitting undefined/empty values, and `activeFilterCount` counting set fields.
`format.test.ts`: exact outputs above; `formatAccessFree(false)` never contains "payant"; `formatDistance(850) === '850 m'`, `formatDistance(1234) === '1,2 km'`.

- [ ] **Step 3: Run tests and confirm they fail**

Run: `cd mobile && npm test -- --watchAll=false` — module-not-found failures.

- [ ] **Step 4: Implement theme, client, filters, format, components**

- [ ] **Step 5: Run checks and confirm they pass**

Run: `npm run typecheck && npm run lint && npm test -- --watchAll=false` — PASS/clean.

- [ ] **Step 6: Commit**

```bash
git add mobile
git commit -m "feat(mobile): add expo foundation, theme tokens, api client and filter helpers"
```

---

### Task 11: Map build script, typed WebView bridge, MapExplorer

**Files:**
- Create: `mobile/scripts/build-map-html.mjs`, `mobile/src/features/map/map-template.html`, `mobile/src/features/map/bridge.ts`, `mobile/src/features/map/MapWebView.tsx`, `mobile/src/features/map/MapExplorer.tsx`, `mobile/src/components/FilterSheet.tsx`
- Create: `mobile/src/features/map/__tests__/bridge.test.ts`, `mobile/src/api/queries.ts` (initial `useMeta`)
- Modify: `mobile/package.json` (add `maplibre-gl`, scripts `build:map`, `prestart`, `pretest`, `pretypecheck`), `mobile/.gitignore` (ignore `src/features/map/map-html.generated.ts`)

**Interfaces:**
- `scripts/build-map-html.mjs`: reads `map-template.html`, `node_modules/maplibre-gl/dist/maplibre-gl.js`, `maplibre-gl.css`, `src/theme/sport-colors.json`; style URLs from `EXPO_PUBLIC_MAP_STYLE_LIGHT ?? 'https://tiles.openfreemap.org/styles/bright'` and `EXPO_PUBLIC_MAP_STYLE_DARK ?? 'https://tiles.openfreemap.org/styles/dark'`; replaces `/*__MAPLIBRE_CSS__*/`, `/*__MAPLIBRE_JS__*/`, `__SPORT_COLORS__` (JSON), `__STYLE_LIGHT__`, `__STYLE_DARK__` (JSON-escaped); writes `src/features/map/map-html.generated.ts` exporting `export const MAP_HTML = <JSON string>;`. Exits non-zero if a placeholder is missing.
- `map-template.html`: full HTML/CSS/JS. Creates a MapLibre map (initial style light, centre `[2.5, 46.5]`, zoom `5`, compact attribution control, `attributionControl` plus visible "© OpenStreetMap contributors" attribution), adds GeoJSON source `spots` and layers: cluster circles (radius interpolated by count, colour via match on `primary_sport` with fallback `autre`, label with count), place circles (radius 7, stroke white 2, colour via match on `primary_sport`), highlighted selected place (feature-state or separate circle layer). Listens: map `idle` → `post({type:'idle', bbox:[west,south,east,north], zoom})` using bounds flattened to `[minLon,minLat,maxLon,maxLat]`; place layer click → `post({type:'placePress', id})`; cluster layer click → `map.fitBounds([[b[0],b[1]],[b[2],b[3]]], {padding: 40})` from `cell_bounds` then `post({type:'clusterPress', cell, bbox: cell_bounds})`. Incoming messages via `window.addEventListener('message', ...)` and `document.addEventListener('message', ...)`: `setStyle` → `map.setStyle(styleUrl)` (re-add source/layers on `style.load`), `setData` → `map.getSource('spots').setData(data)`, `setUserLocation` → update GeoJSON source `user-location` + circle layer, `flyTo` → `map.flyTo({center:[lon,lat], zoom: zoom ?? 14})`, `setSelected` → feature-state selection or class toggling. Sends `{type:'ready'}` on map `load`. Posts via `window.ReactNativeWebView.postMessage(JSON.stringify(msg))` guarded for browser preview.
- `bridge.ts`:
  ```ts
  export type Bbox = [number, number, number, number]; // minLon, minLat, maxLon, maxLat
  export type RnToMapMessage =
    | { type: 'setStyle'; scheme: 'light' | 'dark' }
    | { type: 'setData'; data: MapCollection }
    | { type: 'setUserLocation'; lat: number; lon: number }
    | { type: 'flyTo'; lat: number; lon: number; zoom?: number }
    | { type: 'setSelected'; id: number | null };
  export type MapToRnMessage =
    | { type: 'ready' }
    | { type: 'idle'; bbox: Bbox; zoom: number }
    | { type: 'placePress'; id: number }
    | { type: 'clusterPress'; cell: string; bbox: Bbox };
  export function parseMapMessage(raw: string): MapToRnMessage | null;
  export function serializeRnMessage(message: RnToMapMessage): string;
  ```
  `parseMapMessage` validates JSON and shape: `ready`; `idle` with 4 finite numbers `minLon < maxLon`, `minLat < maxLat` and finite zoom; `placePress` with integer id; `clusterPress` with string cell and valid bbox; anything else → null (never throws). `serializeRnMessage` = `JSON.stringify`.
- `MapWebView.tsx`: `export type MapHandle = { send(message: RnToMapMessage): void }`; `export const MapWebView = forwardRef<MapHandle, { onMessage: (message: MapToRnMessage) => void; style?: StyleProp<ViewStyle> }>(...)` — renders `WebView` with `source={{ html: MAP_HTML }}`, `originWhitelist={['*']}`, `javaScriptEnabled`, `domStorageEnabled`, `setSupportMultipleWindows={false}`, `onMessage` parsing `e.nativeEvent.data` and forwarding non-null messages; `send` calls `webViewRef.current?.postMessage(serializeRnMessage(message))`.
- `FilterSheet.tsx`: `FilterSheet({ visible, filters, meta, onApply, onClose })` — bottom-sheet `Modal` with: type_famille chips (`meta.type_families`), access free segmented (`Tous` / `Oui` / `Non`), nature chips (`Intérieur` / `Extérieur`), wheelchair switch (`Accessible PMR`), feature chips (`meta.features`), `Réinitialiser` and `Appliquer` buttons; local draft state applied on "Appliquer".
- `MapExplorer.tsx`: `MapExplorer({ filters, onChange, showSearchBar?: boolean; showSportChips?: boolean; showFilterButton?: boolean; showLegend?: boolean })` (booleans default true). Behavior:
  - Camera state from `idle` events debounced 250 ms (latest wins; timer cleared on next idle/unmount); query key `['map', filtersToParams(filters, {bbox: camera.bbox.join(','), zoom: camera.zoom})]`; `useQuery` enabled only when camera is set; `queryFn` calls `fetchJson<MapCollection>('/places/map', params, {signal})` so TanStack Query aborts the previous request on key change; on success send `setData`.
  - Sends `setStyle` with current resolved scheme on `ready` and whenever theme scheme changes; on `ready` also sends last data if present and, if `filters.lat`/`filters.lon` are set, sends `setUserLocation` + `flyTo(lat, lon, 14)`.
  - `placePress` stores selected feature (from latest data `features` with matching id); preview card shows `name`, sport label, `type_famille`, `city_name`, "Voir la fiche" button → `router.push(`/place/${id}`)`, close button; sends `setSelected(id | null)`.
  - Overlays: search `TextField` (showSearchBar) updating `q`; horizontal sport chips from `useMeta` (showSportChips) toggling `sport`; filter button opening `FilterSheet` with active count badge (showFilterButton); locate button requesting `requestForegroundPermissionsAsync` then `getCurrentPositionAsync({accuracy: Location.Accuracy.Balanced})`, sending `setUserLocation` + `flyTo(lat, lon, 14)`, denial shows French `Alert` ("Localisation refusée. La carte reste centrée sur la France.") with no crash; legend (showLegend) row of sport colours/labels from meta, compact and dismissible; error banner with "Réessayer" (`refetch`) when map query fails; loading indicator subtle.
  - Uses `useTheme()`, `useRouter()`, and `useMeta()` from `@/api/queries` (`useMeta` is created in this task; Task 12 adds the other hooks to the same file).

- [ ] **Step 1: Write failing bridge tests**

```ts
expect(parseMapMessage('{"type":"idle","bbox":[1,45,5,47],"zoom":9}')).toEqual(
  { type: 'idle', bbox: [1, 45, 5, 47], zoom: 9 });
expect(parseMapMessage('not json')).toBeNull();
expect(parseMapMessage('{"type":"placePress","id":"12"}')).toBeNull();
expect(parseMapMessage('{"type":"idle","bbox":[5,45,1,47],"zoom":9}')).toBeNull();
expect(parseMapMessage('{"type":"unknown"}')).toBeNull();
expect(JSON.parse(serializeRnMessage({ type: 'setSelected', id: 3 }))).toEqual(
  { type: 'setSelected', id: 3 });
```

- [ ] **Step 2: Run tests and confirm they fail**

Run: `npm run build:map` (expected: missing script/files) and `npm test -- --watchAll=false` (bridge missing).

- [ ] **Step 3: Implement build script, template, bridge, WebView, FilterSheet, MapExplorer**

Add `maplibre-gl` via `npm install maplibre-gl` and add scripts: `"build:map": "node scripts/build-map-html.mjs"`, `"prestart": "npm run build:map"`, `"pretest": "npm run build:map"`, `"pretypecheck": "npm run build:map"`. Create `src/api/queries.ts` exporting `useMeta(): UseQueryResult<Meta>` (`queryKey ['meta']`, staleTime Infinity).

- [ ] **Step 4: Run checks and confirm they pass**

Run: `npm run build:map && npm run typecheck && npm run lint && npm test -- --watchAll=false` — generated file exists, checks pass.

- [ ] **Step 5: Commit**

```bash
git add mobile
git commit -m "feat(mobile): add maplibre webview bridge and map explorer"
```

---

### Task 12: App shell, navigation, Home, Map tab, Sources screen

**Files:**
- Create: `mobile/app/_layout.tsx`, `mobile/app/(tabs)/_layout.tsx`, `mobile/app/(tabs)/index.tsx`, `mobile/app/(tabs)/map.tsx`, `mobile/app/sources.tsx`
- Create/modify: `mobile/src/api/queries.ts`

**Interfaces:**
- `src/api/queries.ts` (created in Task 11 with `useMeta`): add `useCities(q: string): UseQueryResult<CityList>` (`queryKey ['cities', q]`, enabled when `q.trim().length >= 2`); `usePlace(id: number): UseQueryResult<PlaceDetail>` (`queryKey ['place', id]`, enabled when `Number.isFinite(id)` and id > 0).
- `app/_layout.tsx`: root layout wrapping `QueryClientProvider` (QueryClient defaults: `queries: { staleTime: 60_000, retry: 1, refetchOnWindowFocus: false }`), `ThemeProvider`, `SafeAreaProvider`, `StatusBar` style auto; root `Stack` with `(tabs)` headerShown false, `place/[id]` title `"Fiche"`, `sources` title `"Sources et licences"`; background colours from theme.
- `app/(tabs)/_layout.tsx`: `Tabs` with `index` title `"Accueil"` (icon `home`) and `map` title `"Carte"` (icon `map`) using `@expo/vector-icons/Ionicons`; active tint `theme.colors.primary`. Task 13 adds the third tab `search` title `"Recherche"` (icon `search`).
- `app/(tabs)/index.tsx` (Home): header `"SpotMySport"` + tagline `"Trouvez où pratiquer votre sport"`; theme toggle button (`accessibilityLabel="Changer de thème"`); primary search button `"Rechercher un équipement"` → `router.push('/search')`; `"Autour de moi"` button → `Location.requestForegroundPermissionsAsync()`; if granted `Location.getCurrentPositionAsync({})` then `router.push({ pathname: '/map', params: { lat: String(coords.latitude), lon: String(coords.longitude) } })`; if denied `Alert.alert('Localisation', "Autorisation refusée. La carte s'ouvre sur la France.")` then `router.push('/map')`; sport category grid from `useMeta()` (2 columns of cards/chips with sport colour dot + label → `router.push({ pathname: '/search', params: { sport: key } })`); link `"Sources et licences"` → `/sources`; skeleton while meta loads; `ErrorState` with retry on meta failure; footer attribution `"Données : Data ES (Etalab 2.0) · OpenStreetMap (ODbL)"`.
- `app/(tabs)/map.tsx`: reads `useLocalSearchParams<{ lat?: string; lon?: string }>()`; initialises local `filters: SearchFilters` from numeric params (`{ lat, lon, radiusKm: 10 }` when both valid, else `EMPTY_FILTERS`); when params change, updates filters accordingly; renders `<MapExplorer filters={filters} onChange={setFilters} />` inside a full-height view.
- `app/sources.tsx`: static French content with sections: `Data ES` (description, `Licence Ouverte / Etalab 2.0`, link `https://equipements.sports.gouv.fr`), `OpenStreetMap` (`ODbL 1.0`, link `https://www.openstreetmap.org/copyright`), `OpenFreeMap` (base map, `© OpenStreetMap contributors`), "Données absentes" note (no photos; horaires/téléphone uniquement si OSM; « Accès libre : non » ne signifie pas « payant »), each link opens with `Linking.openURL`.

- [ ] **Step 1: Implement the shell, queries, Home, Map tab and Sources screens**

(No new pure logic here; verified by typecheck/lint and end-to-end validation.)

- [ ] **Step 2: Run checks**

Run: `npm run typecheck && npm run lint` — clean. (Search route is created in Task 13; `router.push('/search')` path string is valid without typed routes; if typed routes are enabled, generate types with `npx expo customize` or disable `experiments.typedRoutes`.)

- [ ] **Step 3: Commit**

```bash
git add mobile
git commit -m "feat(mobile): add app shell, home, map tab and sources screen"
```

---

### Task 13: Search screen with city picker, filters, pagination and list/map toggle

**Files:**
- Create: `mobile/app/(tabs)/search.tsx`, `mobile/src/features/search/SearchControls.tsx`, `mobile/src/features/search/CityPicker.tsx`, `mobile/src/features/places/PlaceListItem.tsx`
- Modify: `mobile/src/api/queries.ts` (add `usePlaceSearch`)
- Modify: `mobile/src/features/map/MapExplorer.tsx` if props need adjustment

**Interfaces:**
- `usePlaceSearch(filters: SearchFilters): UseInfiniteQueryResult<InfiniteData<PlacePage>, Error>` — `queryKey ['places', filtersToParams(filters)]`; `queryFn({ pageParam, signal })` calls `fetchJson<PlacePage>('/places', filtersToParams(filters, { page: pageParam, limit: 20 }), { signal })`; `initialPageParam: 1`; `getNextPageParam(last) => last.has_more ? last.page + 1 : undefined`.
- `CityPicker({ filterCityCode?: string; onSelect(city: City | null): void })` — TextField label `"Ville"`, debounced (300 ms) query via `useCities`; suggestion rows show `name` + `department_name` + `place_count`; selecting calls `onSelect(city)` and shows selected city as a removable chip.
- `SearchControls({ filters, onChange, onToggleView, view, onOpenFilters, activeFilterCount })` — top bar with search `TextField` (`placeholder="Nom, ville, adresse"`, submit/debounce 300 ms updates `filters.q`), `CityPicker`, `"Autour de moi"` button for distance: requests location; if granted sets `lat`, `lon`, `radiusKm: filters.radiusKm ?? 10`; if denied shows French alert; when `filters.lat/lon` set shows radius chips `5`, `10`, `25`, `50` km (updates `radiusKm`); `"Filtres"` button with count badge opening `FilterSheet`; list/map toggle buttons (`"Liste"` / `"Carte"`).
- `PlaceListItem({ place, meta })` — card: name, `site_name` subtitle only when present and different from name, sport label (from meta with fallback `SPORT_LABELS`), `type_famille`, `city_name`, distance via `formatDistance(place.distance_m)` when non-null; press → `router.push(`/place/${place.id}`)`.
- `app/(tabs)/search.tsx` (and add the `search` tab to `app/(tabs)/_layout.tsx` in this task): reads `useLocalSearchParams<{ sport?: string; q?: string }>()` for initial filters (`{ ...EMPTY_FILTERS, sport, q }`); state `filters`, `view: 'list' | 'map'`, `filterSheetOpen`; `useInfiniteQuery` via `usePlaceSearch`; list mode: `FlatList` of flattened pages with `onEndReached` calling `fetchNextPage()` when `hasNextPage && !isFetchingNextPage`, footer spinner, `ListEmptyComponent` `EmptyState` (`"Aucun équipement trouvé"`, message inviting to widen filters) when not loading, skeleton list on initial load, `ErrorState` with retry on failure; map mode: `<MapExplorer filters={filters} onChange={setFilters} showSearchBar={false} showSportChips={false} showFilterButton={false} />` sharing the exact same `filters` state; FilterSheet stays available from SearchControls in both modes.

- [ ] **Step 1: Implement search screen and components**

- [ ] **Step 2: Run checks**

Run: `npm run typecheck && npm run lint && npm test -- --watchAll=false` — clean/pass.

- [ ] **Step 3: Commit**

```bash
git add mobile
git commit -m "feat(mobile): add search screen with filters, pagination and map toggle"
```

---

### Task 14: Place detail screen, conditional sections, component tests

**Files:**
- Create: `mobile/app/place/[id].tsx`, `mobile/src/features/places/PlaceDetailContent.tsx`
- Create: `mobile/src/components/__tests__/EmptyState.test.tsx`, `mobile/src/components/__tests__/ErrorState.test.tsx`, `mobile/src/features/places/__tests__/PlaceDetailContent.test.tsx`

**Interfaces:**
- `PlaceDetailContent({ place, meta }: { place: PlaceDetail; meta: Meta | null })` — pure presentational component; renders header (name, `site_name` if different, sports labels from `meta`/`SPORT_LABELS`, `type_famille`) then ONLY sections whose data is present:
  - Description (if `description`);
  - Adresse (if `address` or `city_name`): address, `postal_code city_name`;
  - Type (if `type_name` or `type_famille`);
  - Nature (if `formatNature` non-null);
  - Accès (if any of `access_free`, `access_public`, `wheelchair` non-null): `formatAccessFree`, `formatAccessPublic`, `formatWheelchair`;
  - Sports & activités (if `sports.length > 0` or `raw_activities.length > 0`): sport labels + "Activités déclarées : ...";
  - Équipements (if `Object.keys(features).length > 0`): French labels (`FEATURE_LABELS`) with values (`Oui` for true, number/string as-is);
  - Dimensions (if `Object.keys(dimensions).length > 0`): labels from `DIMENSION_LABELS`, values with unit `m` for length/height fields, `m²` for surface fields, `m`/raw for couloirs;
  - Site web (if `website`): clickable via `Linking.openURL` (only when value looks http(s));
  - Téléphone (if `phone`): clickable `tel:` link;
  - Horaires (if `opening_hours`);
  - Sources et licences: always present; lists each `place.sources` entry with label `Data ES` or `OpenStreetMap`, `source_id`, `source_updated_at` via `formatDate` when non-null, licence, and source URL link; plus `"Dernière mise à jour : {formatDate(updated_at)}"`.
  Section titles are exactly: `Description`, `Adresse`, `Type`, `Nature`, `Accès`, `Sports et activités`, `Équipements`, `Dimensions`, `Site web`, `Téléphone`, `Horaires`, `Sources et licences`. No empty section, no disabled/fake button.
- `app/place/[id].tsx`: parses `id` param with `Number()`; invalid/non-finite → error state `"Équipement introuvable"`; `usePlace(id)` + `useMeta()`; loading → `Skeleton`s; error → `ErrorState` (404 message `"Équipement introuvable"`, other errors message + retry); success → `ScrollView` with `PlaceDetailContent`.
- Tests:
  - `EmptyState.test.tsx`: renders title/message, action button calls `onAction`.
  - `ErrorState.test.tsx`: renders message and `"Réessayer"` calls `onRetry`.
  - `PlaceDetailContent.test.tsx`: (a) minimal place with all optional fields `null`/empty → `queryByText('Horaires')`, `Téléphone`, `Site web`, `Description`, `Équipements`, `Dimensions`, `Adresse` are all null; name and `Sources et licences` visible; (b) full place → phone, horaires, website, equipment labels visible; `access_free=false` renders `"Accès libre : non"` and `queryByText(/payant/i)` is null; both source labels and licences visible; (c) `site_name` equal to `name` is shown only once.

- [ ] **Step 1: Write failing component tests**

- [ ] **Step 2: Run tests and confirm they fail**

Run: `npm test -- --watchAll=false src/components/__tests__ src/features/places/__tests__` — module-not-found failures.

- [ ] **Step 3: Implement detail content and screen**

- [ ] **Step 4: Run checks and confirm they pass**

Run: `npm run typecheck && npm run lint && npm test -- --watchAll=false` — PASS/clean.

- [ ] **Step 5: Commit**

```bash
git add mobile
git commit -m "feat(mobile): add place detail screen with conditional sections"
```

---

### Task 15: README and end-to-end verification

**Files:**
- Create: `README.md` (English)
- Modify: `.env.example`, `mobile/package.json` if needed

**Interfaces / content:**
- README sections: Overview; Architecture (diagram of sources → pipeline → PostGIS → API → Expo app/WebView); Data sources & licences (Data ES LO 2.0, OSM ODbL 1.0 + attribution, OpenFreeMap; note ODbL share-alike only triggers if the DB/service is made public, export to add before any public launch); Prerequisites; Quick start (`cp .env.example backend/.env`, `docker compose up -d db`, `cd backend && uv sync && uv run alembic upgrade head`); Data import (`uv run python -m app.ingestion.cli run data_es`, `... run osm`, `... run all`, `--force`, `--departements 69,75`, cache location, real-data volumes: ~334k Data ES records, departments incl. overseas, Overpass throttle + resumable checkpoints, partial status); Run API (`uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload`, OpenAPI `/docs`); Backend tests (`docker compose up -d db`, `TEST_DATABASE_URL=... uv run pytest`, lint/type commands); Mobile setup (`cd mobile && npm install`, `mobile/.env` with `EXPO_PUBLIC_API_URL=http://<LAN-IP>:8000`, optional style URL env vars, `npm start`, scan QR with Expo Go, same Wi-Fi); Mobile checks (`npm run typecheck`, `npm run lint`, `npm test`); API endpoints table; Project structure; Manual Expo Go checklist (Home → map → clusters/points → preview → detail → search → filters → list/map toggle → sources); Known limitations (spec §13: no photos, sparse hours/phone, `access_free=false` ≠ paid, Data ES / OSM gaps, cluster thresholds and dedupe radii tunable, single-maintainer tile host, WebView performance to validate on device, local MVP not publicly deployed; viewed detail sheets are not persisted to AsyncStorage — TanStack Query in-memory cache only, listed as a deliberate v1 limitation); Data attribution block.

- [ ] **Step 1: Run all automated checks**

Run: `cd backend && uv run ruff check . && uv run ruff format --check . && uv run mypy app && uv run pytest -v`
Run: `cd mobile && npm run typecheck && npm run lint && npm test -- --watchAll=false`
Expected: all green.

- [ ] **Step 2: Run the real pipeline end to end**

`docker compose up -d db`; `cd backend && uv run alembic upgrade head`; `uv run python -m app.ingestion.cli run data_es` (real CSV, full dataset; verify exit code 0 and status `success` in logs / `import_runs`); `uv run python -m app.ingestion.cli run osm` (all departments from Data ES; long-running due to Overpass throttle; resume with the same command if partial and inspect `import_runs` / `import_checkpoints`). Confirm DB counts are non-trivial (`places` > 300k) and provenance rows exist. No fixture/sample data in the dev database.

- [ ] **Step 3: Verify the live API**

Start `uv run uvicorn app.main:app --host 0.0.0.0 --port 8000` in the background, then with `curl` verify: `/api/v1/health` ok; `/api/v1/meta` has 22 sports; `/api/v1/cities?q=lyon` returns results; `/api/v1/places?q=piscine&limit=3` real results; `/api/v1/places/map?bbox=4.7,45.7,4.9,45.8&zoom=12` places; `...&zoom=8` clusters; `/api/v1/places/{id}` for a returned id with sources. Verify 422 on bad filter and 404 on unknown id.

- [ ] **Step 4: Verify the mobile bundle builds**

Run: `cd mobile && npx expo export --platform android --output-dir /tmp/opencode/spotmysport-export` (or the SDK 58 equivalent) and confirm the bundle exports without errors. Record the manual Expo Go checklist as pending user verification in the final report (cannot be driven from this environment).

- [ ] **Step 5: Write README and commit**

```bash
git add README.md .env.example
git commit -m "docs: add readme, setup guide and licence notes"
```

---

## Plan self-review notes

- Spec §7 tables/columns/indexes → Task 1 migration; normalization → Tasks 2–5; API contract → Tasks 6–9; mobile screens → Tasks 10–14; README/verification → Task 15.
- Clarifications pinned in this plan against the real Data ES schema: accessibility field is `equip_acces_handi_mobilite`; basin/pool/S.A.E. field names verified from dataset metadata; `surface` lives in `dimensions` (not duplicated in `features`); `features` stores only populated values (`douche`, `sanitaires`, `vestiaires`, `eclairage`, `tribunes`, `sol`).
- Additive contract detail: map place features include `city_name` so the map preview card can show the city as required by spec §10; cluster features include `cell_bounds` so the WebView can zoom to a cell without a server round trip.
