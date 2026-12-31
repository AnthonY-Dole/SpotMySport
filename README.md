# SpotMySport

SpotMySport is a mobile app to discover sports facilities and places to practise sport in France. It combines the official French sports facilities census (Data ES) with OpenStreetMap into a single PostgreSQL/PostGIS database, exposed by a read-only FastAPI API and consumed by an Expo (React Native + TypeScript) app.

v1 is a local, anonymous, read-only MVP: no accounts, no favourites, no paid tiers, no trails yet (sports facilities only).

## Architecture

```
Data ES CSV (equipements.sports.gouv.fr) ─┐
                                          ├─► ingestion CLI (normalize → dedupe/merge → provenance)
OpenStreetMap / Overpass API (per dept) ──┘              │
                                                         ▼
                                              PostgreSQL 16 + PostGIS 3.4
                                                         │
                                                         ▼
                                            FastAPI  /api/v1 (JSON, GZip)
                                                         │
                                                         ▼
                                    Expo SDK 58 app (expo-router, TanStack Query)
                                    Home · Search · Map · Place detail · Sources
                                                         │
                                                         ▼
                              MapLibre GL JS in react-native-webview
                              + OpenFreeMap styles (bright / dark)
```

- `backend/` — Python 3.13+ (FastAPI, SQLAlchemy 2, Alembic, GeoAlchemy2, psycopg 3, httpx, Pydantic v2, pytest, ruff, mypy).
- `mobile/` — Expo SDK 58 (React Native 0.88, React 19, TypeScript strict, expo-router, TanStack Query, react-native-webview, expo-location, AsyncStorage, MapLibre GL JS v5 inline, jest-expo + React Native Testing Library).
- `docs/superpowers/` — design spec and implementation plan.

## Data sources and licences

| Source | Usage | Licence | Link |
| --- | --- | --- | --- |
| **Data ES** (Recensement des équipements sportifs, ministère chargé des Sports) | Canonical facilities: name, site, address, location, type, sport, access, equipment fields | Licence Ouverte / Etalab 2.0 | https://equipements.sports.gouv.fr |
| **OpenStreetMap** via Overpass API | Enriches nearby Data ES places (website, phone, opening hours, accessibility, description) and adds OSM-only places | ODbL 1.0 — © OpenStreetMap contributors | https://www.openstreetmap.org/copyright |
| **OpenFreeMap** | Base map styles `bright` (light) and `dark` | Free, no API key; map data © OpenStreetMap contributors | https://openfreemap.org |

The app and this README include the attribution notices. ODbL share-alike only triggers if the database or service is made public or distributed; v1 is a local MVP, so before any public launch add an export of the OSM-derived layer (for example a documented `pg_dump` scope or an export endpoint) and review obligations.

Data gaps to keep in mind: Data ES provides no photos, prices, phone numbers or opening hours; OSM contributes hours/phone only when present. `access_free = false` means "not declared free", it does not mean "paid" (the UI says "Accès libre : non").

## Prerequisites

- Docker (PostgreSQL/PostGIS container; host port **5433**, because it may collide with a local PostgreSQL on 5432)
- Python 3.13+ and [uv](https://docs.astral.sh/uv/)
- Node.js 20+ and npm
- A phone with Expo Go on the same Wi-Fi network as the computer (for manual verification)

## Quick start

From the repository root:

```bash
cp .env.example backend/.env
docker compose up -d db
cd backend
uv sync
uv run alembic upgrade head
```

The database container exposes PostGIS on `localhost:5433` with user/password/database `spotmysport` and creates a `spotmysport_test` database for integration tests.

## Data import

Run from `backend/`:

```bash
# Full Data ES census (streams the ~338 MB CSV, ~334k records)
uv run python -m app.ingestion.cli run data_es

# OpenStreetMap per department (departments discovered from Data ES), resumable
uv run python -m app.ingestion.cli run osm

# Both, in order
uv run python -m app.ingestion.cli run all
```

Options:

- `--departements 69,75` limits OSM to the given department codes.
- `--force` re-downloads the CSV or re-fetches OSM departments even if cached/checkpointed.
- `--force` on OSM also re-processes departments already checkpointed.

Behaviour:

- Files are cached under `backend/var/cache/` (`data_es/data-es.csv`, `osm/dep_<code>.json`). Downloads are written atomically.
- Data ES is imported first and stays canonical: each record becomes a place with provenance (`place_sources`); records with `equip_hs_bool = Oui` are stored inactive and hidden from the API; records that disappear from a complete re-import are retired (`is_active = false`).
- OSM elements are matched to Data ES within 40 m with compatible sport/type, or to earlier OSM places within 25 m. Matching never overwrites Data ES name, address or position; only empty fields (website, phone, opening hours, wheelchair, description, missing sports) are filled and tracked as `contributed_fields`, so later OSM edits propagate.
- OSM uses the public Overpass API with retries/backoff and a 1 s pause between uncached departments. Long runs may hit Overpass limits: the CLI records `partial` status and finished departments in `import_checkpoints`; rerun the same command to resume only missing departments. `import_runs` stores each run's stats.
- The CLI prints a JSON summary line and exits 0 for `success`/`partial`, 1 for `failed`.
- Reference tables (`cities`, `postal_codes`) are rebuilt from active places at the end of imports.

## Run the API

From `backend/`:

```bash
uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

- OpenAPI docs: http://localhost:8000/docs
- Health: http://localhost:8000/api/v1/health
- The API is read-only, unauthenticated, prefix `/api/v1`, JSON errors `{"detail": "..."}`, GZip enabled, CORS from `CORS_ORIGINS`.

### Deploy the API on Vercel with Neon

The FastAPI app is served by Vercel as a single Python function. No custom build command or output directory is required. The database is Neon PostgreSQL with PostGIS (`postgis`, `unaccent` and `pg_trgm` extensions are created by the baseline migration).

1. Create a Neon project and copy both connection strings from the dashboard: the **pooled** URL and the **direct** URL.
2. From `backend/`, apply the single baseline migration and load the data using the direct URL (Vercel only serves the API):
   ```bash
   DIRECT_DATABASE_URL=postgresql://user:pass@ep-xxx.region.aws.neon.tech/neondb?sslmode=require uv run alembic upgrade head
   DIRECT_DATABASE_URL=postgresql://user:pass@ep-xxx.region.aws.neon.tech/neondb?sslmode=require uv run python -m app.ingestion.cli run all
   ```
   The local cache under `backend/var/cache/` comes from the local database setup; a fresh machine downloads it again through the CLI.
3. Import the repository on Vercel with **Root Directory** set to `backend`, or run `vercel` from `backend/` (Vercel CLI 48.1.8+). Vercel detects FastAPI and the `app` instance in `app/main.py`.
4. Set `DATABASE_URL` in Vercel to the Neon **pooled** connection string. `DIRECT_DATABASE_URL` is only needed for migrations and ingestion, not for the Vercel runtime. Optional variables: `CORS_ORIGINS` (default `*`), `MAP_CLUSTER_MAX_ZOOM`, and `MAP_MAX_FEATURES`. Standard `postgres://` and `postgresql://` URLs are converted to the psycopg driver automatically.
5. Check `https://<deployment>/api/v1/health` and point the mobile app to the deployment with `EXPO_PUBLIC_API_URL=https://<deployment>`.

`backend/.vercelignore` keeps the local ingestion cache (`backend/var/`, several hundred MB), tests, migrations, virtualenv, and environment files out of the deployment. Ingestion, migrations, and `backend/var/` run locally or in a separate job, not on Vercel.

### Endpoints

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/v1/health` | API and database health |
| GET | `/api/v1/meta` | 22 sport categories, type families, natures, filterable features |
| GET | `/api/v1/cities?q=&limit=10` | City search (accent-insensitive, ordered by place count) |
| GET | `/api/v1/places` | Search: `q`, `city_code`, `sport`, `type_famille`, `access_free`, `nature`, `wheelchair`, `features`, `lat`+`lon`+`radius_km` (≤ 50), `bbox`, `page`, `limit` (≤ 50) |
| GET | `/api/v1/places/map` | GeoJSON for a viewport: `bbox` + `zoom` (3–20) + all `/places` filters; clusters below zoom 11 or above 1,500 results |
| GET | `/api/v1/places/{id}` | Place detail with sources, licence, update date; inactive/unknown → 404 |

## Backend checks

```bash
cd backend
uv run ruff check .
uv run ruff format --check .
uv run mypy app
uv run pytest
```

Integration tests require the Docker database and use the `spotmysport_test` database (never the dev database). Override with `TEST_DATABASE_URL` if needed (default `postgresql+psycopg://spotmysport:spotmysport@localhost:5433/spotmysport_test`). Alembic and the ingestion CLI use `DIRECT_DATABASE_URL` when set, otherwise `DATABASE_URL`.

```bash
docker compose up -d db
uv run pytest -v
```

## Mobile setup

```bash
cd mobile
npm install
```

Create `mobile/.env`:

```bash
EXPO_PUBLIC_API_URL=http://192.168.1.20:8000
# Optional: alternate style URLs (defaults: OpenFreeMap bright/dark)
# EXPO_PUBLIC_MAP_STYLE_LIGHT=https://tiles.openfreemap.org/styles/bright
# EXPO_PUBLIC_MAP_STYLE_DARK=https://tiles.openfreemap.org/styles/dark
```

Use your computer's LAN IP (the backend listens on `0.0.0.0:8000`). Then:

```bash
npm start
```

Scan the QR code with Expo Go on a phone connected to the same Wi-Fi. The map HTML is rebuilt automatically before `start`, `test`, and `typecheck` (`scripts/build-map-html.mjs` inlines MapLibre GL JS/CSS and the sport colours into `src/features/map/map-html.generated.ts`; no API key needed).

## Mobile checks

```bash
cd mobile
npm run typecheck
npm run lint
npm test
```

## Project structure

```
spotmysport/
├── docker-compose.yml
├── .env.example
├── backend/
│   ├── alembic/                 # single baseline migration (PostGIS, unaccent, pg_trgm, generated search)
│   ├── app/
│   │   ├── api/                 # FastAPI app, deps, routes (health, meta, cities, places)
│   │   ├── domain/              # parsing, sports taxonomy, features, dedupe rules
│   │   ├── ingestion/           # CLI, data_es + osm adapters, normalize, apply, pipeline, runs
│   │   ├── models/              # SQLAlchemy models
│   │   ├── schemas/             # Pydantic API schemas
│   │   └── services/            # places search/detail, map clustering
│   ├── tests/                   # unit + integration (fixtures, factories)
│   └── docker/init-test-db.sql
├── mobile/
│   ├── app/                     # expo-router screens: _layout, (tabs)/index|map|search, place/[id], sources
│   ├── src/
│   │   ├── api/                 # typed client, types, TanStack Query hooks
│   │   ├── components/          # Button, Chip, Card, TextField, FilterSheet, states
│   │   ├── features/            # map (WebView, bridge, template), search, places
│   │   ├── lib/                 # filter params, French formatters
│   │   └── theme/               # light/dark tokens, sport colours, ThemeProvider
│   └── scripts/build-map-html.mjs
└── docs/superpowers/            # spec + plan
```

## Manual Expo Go checklist

Automated checks and the Android bundle export pass; the following device checks remain manual:

1. Home: sports grid loads from `/meta`, theme toggle switches light/dark, "Autour de moi" requests location.
2. Map tab: OpenFreeMap tiles render; clusters appear at country zoom and split when zooming; tapping a cluster zooms into it.
3. Tap a place marker: preview card appears with name/sport/type/city/access; "Voir la fiche" opens the detail.
4. Detail: sections only shown when data exists; sources block lists Data ES/OSM, licence, update date, link; unknown id shows "Équipement introuvable".
5. Search: text search, city picker, sport from Home, distance chips, filters sheet (type, access, nature, wheelchair, features), pagination scroll, empty and error states.
6. Search map toggle: map shows the same filtered results as the list and clusters/filters behave identically.
7. Sources screen: links open in the browser; attribution visible on Home and map.

## Known limitations

- v1 covers sports facilities only; trails, VTT, hiking and running routes are planned for a later batch.
- No photos (no reliable open source), opening hours/phone only when provided by OSM, no prices.
- `access_free = false` is not "paid"; `wheelchair = true` only when explicitly marked accessible.
- Data ES and OSM coverage/quality vary by territory; dedupe thresholds (40 m / 25 m, name similarity) and map cluster thresholds (zoom < 11 or > 1,500 results) are tunable defaults.
- OpenFreeMap is a free service run by a single maintainer; styles can be swapped through environment variables.
- WebView map performance on low-end phones still needs on-device validation.
- Viewed detail sheets are not persisted to AsyncStorage: TanStack Query keeps them in its in-memory cache only; only the theme preference is persisted.
- Local MVP, not publicly deployed or distributed; no ODbL export yet (see Data sources and licences).
- No accounts, favourites or authentication by design for v1.

## Data attribution

- Données : Data ES — Recensement des équipements sportifs, Licence Ouverte / Etalab 2.0, https://equipements.sports.gouv.fr
- © OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright
- Fond de carte : OpenFreeMap, https://openfreemap.org
