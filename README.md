<div align="center">

# SpotMySport

**Find a pitch, a gym or a place to play sport near you.**

SpotMySport brings French sports facilities (Data ES + OpenStreetMap) together in a PostGIS database, a FastAPI backend and an Expo mobile app.

[![CI](https://github.com/AnthonY-Dole/SpotMySport/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/AnthonY-Dole/SpotMySport/actions/workflows/ci.yml)
[![iOS build](https://github.com/AnthonY-Dole/SpotMySport/actions/workflows/ios.yml/badge.svg?branch=main)](https://github.com/AnthonY-Dole/SpotMySport/actions/workflows/ios.yml)
[![Release](https://img.shields.io/github/v/release/AnthonY-Dole/SpotMySport?include_prereleases&sort=semver)](https://github.com/AnthonY-Dole/SpotMySport/releases)

[API](https://spot-my-sport.vercel.app/docs) · [Releases](https://github.com/AnthonY-Dole/SpotMySport/releases) · [Contributing](CONTRIBUTING.md) · [Data & licences](#data--licences)

</div>

## Screenshots

<div align="center">

| Map | Filters | Spot detail |
| --- | --- | --- |
| <img src="docs/screenshots/map.png" width="260" alt="Map with sport clusters"> | <img src="docs/screenshots/filters.png" width="260" alt="Sport and distance filters"> | <img src="docs/screenshots/spot-detail.png" width="260" alt="Spot detail sheet"> |

</div>

## What is it?

- **Map-first mobile app** — MapLibre map, clusters, place sheet and detail pages.
- **Fast search & filters** — sport, city, distance, indoor/outdoor, free access, wheelchair and equipment features.
- **Useful defaults** — save your own default filters, keep favourites, switch light/dark theme.
- **Open data** — each place keeps its sources, licence and update date.
- **Community input** — submit a missing place or report an error from the app.
- **Production-ready backend** — FastAPI served on Vercel, PostGIS database on Neon.

## Quick start

**Prerequisites:** Docker, [uv](https://docs.astral.sh/uv/) (Python 3.13+), Node.js 20+ and npm.

```bash
# 1. Clone and configure
git clone https://github.com/AnthonY-Dole/SpotMySport.git
cd SpotMySport
cp .env.example backend/.env

# 2. Start PostGIS (host port 5433) and prepare the database
docker compose up -d db
cd backend
uv sync
uv run alembic upgrade head

# 3. First full data import (long; downloads Data ES + OSM into backend/var/cache)
uv run python -m app.ingestion.cli run all

# 4. Start the API
uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

In a second terminal, start the mobile app:

```bash
cd mobile
npm install
echo "EXPO_PUBLIC_API_URL=http://<YOUR-LAN-IP>:8000" > .env
npm start
```

Scan the QR code with Expo Go on a phone connected to the same Wi-Fi. `npm install` builds the embedded map HTML automatically; no API key is needed.

Useful links: [API docs](http://localhost:8000/docs) · [health check](http://localhost:8000/api/v1/health) · [deployed API](https://spot-my-sport.vercel.app).

## Checks

| What | Command |
| --- | --- |
| Backend tests | `cd backend && uv run pytest` |
| Backend lint / format / types | `cd backend && uv run ruff check . && uv run ruff format --check . && uv run mypy app` |
| Mobile tests | `cd mobile && npm test` |
| Mobile types / lint | `cd mobile && npm run typecheck && npm run lint` |

Integration tests use the Docker `spotmysport_test` database (created automatically on first container start). GitHub Actions runs all checks on every push to `main` and every pull request.

## Project layout

```text
spotmysport/
├── backend/                  # FastAPI + SQLAlchemy + Alembic + ingestion CLI
│   ├── alembic/              # single baseline migration (PostGIS, unaccent, pg_trgm)
│   ├── app/
│   │   ├── api/              # health, meta, cities, places, contributions routes
│   │   ├── domain/           # parsing, sports taxonomy, dedupe rules
│   │   ├── ingestion/        # Data ES + OSM adapters, normalization, pipeline
│   │   ├── models/           # SQLAlchemy models
│   │   ├── schemas/          # Pydantic request/response schemas
│   │   └── services/         # search, place detail, map clustering
│   └── tests/                # unit + integration tests
├── mobile/                   # Expo app (expo-router, TypeScript strict)
│   ├── app/                  # map, search, place detail, favourites, contribute, sources
│   ├── src/
│   │   ├── api/              # fetch client, query hooks, API types
│   │   ├── components/       # shared UI + filter sheet
│   │   ├── features/         # map, search, places, favourites, default filters
│   │   ├── lib/              # filter params, formatters, sport icons
│   │   └── theme/            # light/dark tokens and sport colours
│   └── scripts/              # map HTML build script
├── docs/                     # design specs and implementation notes
└── docker-compose.yml        # local PostGIS
```

## API

The API lives under `/api/v1`; interactive documentation is at [`/docs`](https://spot-my-sport.vercel.app/docs).

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | API + database status |
| `GET` | `/meta` | sports, types, natures and features |
| `GET` | `/cities?q=&limit=10` | accent-insensitive city lookup |
| `GET` | `/places` | filtered, paginated search |
| `GET` | `/places/map` | GeoJSON viewport data with clustering |
| `GET` | `/places/{id}` | place detail with sources |
| `POST` | `/contributions` | submit a new place or report an error |

## MCP endpoint

Any AI client that supports a remote MCP server over **Streamable HTTP** can plug into the
read-only endpoint `https://spot-my-sport.vercel.app/mcp` (local:
`http://localhost:8000/mcp`). No authentication is required.

```json
{
  "mcpServers": {
    "spotmysport": {
      "type": "http",
      "url": "https://spot-my-sport.vercel.app/mcp"
    }
  }
}
```

Tools:

| Tool | Purpose |
| --- | --- |
| `search_places` | Find facilities by `city` name (radius in km around the city centre, default 10) or by `lat`/`lon` + `radius_km`, with `sport`, `q`, `nature`, `access_free`, `wheelchair`, `features` and `type_famille` filters |
| `get_place` | Full detail of a place by `place_id` (address, opening hours, website, sources) |
| `find_cities` | Resolve a French city name to its INSEE code, coordinates and place count |
| `get_meta` | List valid sports, facility types, natures and equipment features |

No stdio bridge or legacy SSE transport is provided; clients must support MCP Streamable
HTTP.

## Ingestion & data quality

- **Data ES is canonical.** Facilities are grouped by installation (`inst_numero`) into one place: four tennis courts become one spot with `equipment_count = 4` and an equipment breakdown.
- **Noise is filtered early.** Diffuse/uncertain records (hiking loops, fishing spots, etc.) are skipped; OSM requires a physical leisure feature and rejects routes, private access and unnamed points.
- **Strict matching.** OSM merges only on compatible sport/type/name and sensible distance; ambiguous or generic matches are skipped rather than creating duplicates.
- **Resumable & cached.** Downloads live in `backend/var/cache/`; OSM runs record checkpoints per department and a JSON summary per run.
- **Search stays fast.** PostGIS GiST, unaccented trigram indexes and a generated `search_vector` back the API.

Run only one source or limit OSM departments:

```bash
cd backend
uv run python -m app.ingestion.cli run data_es
uv run python -m app.ingestion.cli run osm --departements 69,75
```

Use `--force` to re-download/re-fetch cached data. Reference tables (`cities`, `postal_codes`) rebuild at the end of each import.

## Deployment

- **API:** Vercel with Root Directory `backend`, Python 3.13 from `.python-version`, and Neon pooled `DATABASE_URL`. Migrations and ingestion run locally with `DIRECT_DATABASE_URL`, never on Vercel.
- **Database:** Neon PostgreSQL + PostGIS (`postgis`, `unaccent`, `pg_trgm`).
- **Mobile:** EAS Build (`mobile/eas.json`) with `EXPO_PUBLIC_API_URL=https://spot-my-sport.vercel.app`. Releases with the Android APK and unsigned iOS IPA are published on the [Releases](https://github.com/AnthonY-Dole/SpotMySport/releases) page.
- **CI:** backend + mobile checks on every push/PR; macOS workflow builds the unsigned iOS IPA.
- **Tag releases:** pushing a `v*` tag runs the Release workflow, builds the Android APK (EAS) and unsigned iOS IPA (macOS), and attaches both to a GitHub pre-release. Add an `EXPO_TOKEN` repository secret (Expo access token) for the Android job.

## Contributing

Contributions are welcome! Read **[CONTRIBUTING.md](CONTRIBUTING.md)** for setup, coding conventions, commit style and the PR checklist. Issues and feature requests can be opened with the GitHub templates.

## Data & licences

| Source | Usage | Licence |
| --- | --- | --- |
| **Data ES** | French sports facilities census: main place data | [Licence Ouverte / Etalab 2.0](https://equipements.sports.gouv.fr) |
| **OpenStreetMap** | Enrichment + additional places | [ODbL 1.0](https://www.openstreetmap.org/copyright) — © OpenStreetMap contributors |
| **OpenFreeMap** | Base map styles | [openfreemap.org](https://openfreemap.org) |

The app and map display attribution. Before distributing or publicly exposing OSM-derived data, review ODbL share-alike obligations and provide the corresponding OSM-derived export if required.

Data notes: `access_free = false` means “not declared free”, not necessarily paid; `wheelchair = true` only when explicitly marked; Data ES has no photos, prices, phone numbers or opening hours (OSM fills some of these when available).

## Known limitations

- Sports facilities and official OSM MTB trails (`route=mtb`) only — no hiking or other routes yet.
- iOS release is an unsigned IPA (re-sign with an Apple account to install on a physical device).
- Contributions are stored as `pending` and are not yet moderated in an admin UI.
- OSM/Data ES coverage varies by territory; OpenFreeMap is a free service maintained by a single person.

<div align="center">

Made with care for sport in France · [Report a bug](https://github.com/AnthonY-Dole/SpotMySport/issues/new/choose) · [Contribute](CONTRIBUTING.md)

</div>
