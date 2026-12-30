# SpotMySport — v1 Design (Sports Facilities MVP)

Date: 2026-12-30
Status: proposal for approval

## 1. Intent

SpotMySport helps people discover and locate sports facilities in France
(stadiums, pitches, gyms, swimming pools, fitness rooms, skateparks, street
workout stations, etc.) using real open data: Data ES (Ministry of Sports)
as the canonical source, with OpenStreetMap as a complement.

The purpose of this v1 is a **vertical MVP that works end to end**:
ingestion pipeline → PostgreSQL/PostGIS → FastAPI → Expo app testable in Expo
Go on a phone. It is the foundation for later additions (MTB/hiking/trail
routes, accounts, etc.).

What the user must be able to do in v1:
- open the map and see sports facilities nearby (clusters, then points);
- filter by sport, facility type, free public access, indoor/outdoor,
  wheelchair accessibility, and available amenities (showers, restrooms,
  changing rooms, lighting, stands);
- search by name or city and browse results with distance;
- open a detail sheet showing only information actually present in the
  sources, with provenance and licence.

## 2. Scope

### Goals
- Reproducible, observable, resumable pipeline: Data ES (official, canonical)
  + OSM (complement).
- Normalized, deduplicated, indexed PostgreSQL/PostGIS database.
- Read-only FastAPI REST API documented with OpenAPI, no authentication.
- React Native/Expo mobile app (SDK 58), strict TypeScript, tested in Expo Go,
  MapLibre GL JS map inside a WebView, light and dark themes.
- Screens: Home, Map, Search/results, Place detail, Sources & licences.
- Unit and integration tests (backend against real PostGIS, mobile on logic
  and map bridge).

### v1 non-goals (later)
- MTB, hiking and trail routes, route geometry display (batch 2; data model
  and navigation are designed to host them later).
- User accounts, favourites, contributions, ratings.
- Photos: no v1 source provides them reliably (Data ES has no photo field;
  OSM very rarely does). No misleading placeholders.
- Opening hours/phone: shown only when OSM provides them (Data ES has none).
- Offline map mode, self-hosted tiles, App Store/Play Store builds,
  production deployment, international expansion.

### Anti-goals
- No fictional, simulated or invented data.
- No "paid" claim: Data ES only provides "free public access" yes/no.
- No over-engineering: no microservices, no message queue, no external search
  engine, no heavy UI kit.

## 3. Locked decisions (validated with the user)

| Topic | Decision |
|---|---|
| Purpose | Vertical MVP first |
| v1 scope | Facilities first; routes later |
| Accounts | Anonymous, no account, no favourites |
| Mobile testing | Expo Go on a phone (SDK 58) |
| Map | **MapLibre** — GL JS inside `react-native-webview` (native lib does not run in Expo Go) |
| Base map | OpenFreeMap (`bright` light, `dark` dark), no API key |
| OSM data | Overpass API, department by department, local cache, resumable |
| Map API strategy | GeoJSON by viewport + server-side aggregation at low zooms |
| Geographic scope | Whole France (metropolitan + overseas), unfiltered by default |

## 4. Sources verified on 2026-12-30

### Data ES — Sports facility census (Recensement des équipements sportifs)
- Portal: `https://equipements.sports.gouv.fr` (Opendatasoft, Explore API v2.1).
- **333,643 facility records**, ~150,000 sites, **1,101 without coordinates**;
  117 fields; **daily** updates.
- Licence: **Licence Ouverte / Etalab 2.0**.
- Access: paginated JSON API
  (`/api/explore/v2.1/catalog/datasets/data-es/records`), streaming full CSV
  export (`/exports/csv?delimiter=%3B`, ~338 MB), GeoJSON. Observed limit:
  250,000 calls/month. CSV was sampled: `equip_coordonnees = "47.0059,
  3.16007"` (lat, lon), `aps_name` comma-separated, booleans `"true"`/`"false"`,
  missing fields empty.
- Useful fields: `equip_numero` (unique id), `inst_numero`, `inst_nom`,
  `equip_maj_date`, `inst_adresse`, `inst_cp`, `new_name`, `new_code` (INSEE),
  `dep_code/nom`, `reg_code/nom`, `equip_nom`, `equip_type_name`,
  `equip_type_famille`, `equip_nature` (Indoor/Outdoor), coordinates
  (`equip_coordonnees`, `equip_x`/`equip_y`), `equip_acc_libre`,
  `equip_ouv_public_bool`, `equip_acc_handi_mobilite`, `equip_pmr_*`,
  `equip_pshs_*`, `equip_utilisateur`, `equip_url`, `equip_obs`,
  `equip_douche`, `equip_sanit`, `equip_eclair`, `equip_vest_sport`,
  `equip_trib_nb`, `equip_bassin_*`, `equip_piste_long`, `equip_sae_*`,
  `equip_long/larg/haut/surf`, `aps_name` (activities), `equip_sol`,
  `equip_saison`, `equip_hs_bool`, `equip_prop_type`, `equip_gest_type`.
- **Not available**: photos, opening hours, phone, email, prices.

### OpenStreetMap (Overpass)
- Overpass responds with a mandatory User-Agent; tested 2026-12-30.
- Licence: **ODbL 1.0** (attribution + share-alike on the derived database).
- Query per department using
  `area["boundary"="administrative"]["admin_level"="6"]["ref:INSEE"="<code>"]`
  (exact match to avoid catching communes) and tags:
  `leisure=pitch|sports_centre|stadium|swimming_pool|track|fitness_station|skatepark|climbing|sports_hall`,
  `sport=*`, plus optional enrichment `name`, `opening_hours`, `phone`,
  `website`, `wheelchair`, `access`, `addr:*`.
- Coverage and accuracy vary: OSM complements, never replaces Data ES.

### Base map / geocoding
- OpenFreeMap: `bright`, `dark`, `liberty`, `positron`, `fiord` styles
  verified HTTP 200, no key, MapLibre-compatible. Caveat: single volunteer
  maintainer → availability risk; switching provider is just a style URL.
- No BAN calls in v1: city search uses a `cities` table derived from Data ES
  (see §7), which guarantees a suggested city has places and avoids an
  external dependency.

### Environment
- Node 26, Python 3.14 + `uv`, Docker 29.10 running (PostGIS container).
- Expo SDK 58 (React Native 0.88): `react-native-webview` 14.0.1,
  `expo-location`, `@react-native-async-storage/async-storage` are included
  in Expo Go.

## 5. Approaches considered

| Topic | Alternatives | Choice and rationale |
|---|---|---|
| OSM import | A. Overpass per department / B. Geofabrik extract + pyosmium | **A**. Lightweight, per-department cache, natural resume. Isolated adapter to switch to B if volume or Overpass limits become an issue. |
| Map serving | A. GeoJSON by viewport + server aggregation / B. MVT vector tiles | **A**. Bounded payload, controlled server-side clustering, simple filters; ~400k rows do not justify MVT. Migration to MVT later needs no model change. |
| Base map | OpenFreeMap / MapTiler / self-hosted | **OpenFreeMap** (user-approved). |
| City geocoding | External BAN / local `cities` table | **Local table** derived from Data ES: no dependency, useful results by construction. |
| Backend | FastAPI + SQLAlchemy 2 + Alembic + GeoAlchemy2 + psycopg 3 | Proven libraries; simple sync or async, explicit SQL/PostGIS queries. |
| Mobile state | TanStack Query + expo-router screen params | Enough: network cache, infinite pagination, no global store. |
| UI | Native RN components + custom tokens | Lightweight, consistent design system without heavy UI dependencies. |

## 6. Architecture and repository layout

Single repository `spotmysport/`:

```
spotmysport/
  README.md                    # setup, run, import, tests, licences (English)
  docker-compose.yml           # postgis service (dev + test)
  .env.example
  docs/superpowers/specs/2026-12-30-spotmysport-v1-design.md
  backend/
    pyproject.toml             # uv, FastAPI, SQLAlchemy, GeoAlchemy2, psycopg, alembic, httpx, pytest, ruff, mypy
    alembic.ini  alembic/
    app/
      main.py  config.py  db.py
      models/                  # SQLAlchemy (Place, PlaceSource, City, ImportRun, ImportCheckpoint)
      schemas/                 # Pydantic input/output
      domain/                  # sports.py (taxonomy), normalization, dedupe (pure rules)
      api/routes/              # health, meta, cities, places (including /map)
      services/                # geospatial queries, map aggregation, search
      ingestion/
        cli.py                 # python -m app.ingestion.cli run data_es|osm|all
        adapters/data_es.py    # cached CSV download + streaming parse
        adapters/osm.py        # Overpass per department, cache, retry, checkpoints
        normalize.py           # Data ES / OSM -> normalized record
        apply.py               # idempotent upsert, dedupe, merge, stats, runs
        runs.py                # import observability
    tests/                     # unit + PostGIS integration (dedicated fixtures, no live data needed)
  mobile/
    app/                       # expo-router: _layout, index (home), map, search, place/[id], sources
    src/
      api/                     # fetch client, types, TanStack Query hooks
      components/              # design system: Button, Chip, Card, Field, EmptyState, Skeleton...
      features/map/            # MapWebView + typed RN <-> MapLibre GL JS bridge
      theme/                   # light/dark tokens, ThemeProvider (AsyncStorage)
      lib/                     # formatting, filters, shared types
    scripts/build-map-html.mjs # inline maplibre-gl (JS+CSS) into an HTML string imported by the bundle
    assets/  package.json  tsconfig.json (strict)  app.json  jest config
```

Data flow: sources → ingestion CLI (disk cache in `backend/var/cache/`) →
PostgreSQL/PostGIS → FastAPI (`/api/v1`) → Expo app (JSON fetch); the map
WebView receives GeoJSON via `postMessage` and sends events back (camera,
marker/cluster tap). The WebView never calls the API directly.

Environment-based configuration:
- Backend: `DATABASE_URL`, `API_HOST`, `API_PORT`, `CORS_ORIGINS`,
  `INGEST_CACHE_DIR`, `OVERPASS_URL` (default public service), `USER_AGENT`.
- Mobile: `EXPO_PUBLIC_API_URL` (e.g. `http://<LAN-IP>:8000` for Expo Go).
  Backend listens on `0.0.0.0` in dev to be reachable from the phone.

## 7. Data model (PostgreSQL/PostGIS)

Extensions: `postgis`, `unaccent`, `pg_trgm`.

### `places` — canonical facility
- `id bigserial PK`
- `name text not null` — Data ES: `equip_nom` (fallback `inst_nom` if empty)
- `site_name text` — Data ES: `inst_nom` (installation name, shown on the detail sheet and indexed for search)
- `description text` (OSM `description` if present; otherwise null)
- `primary_sport text` (canonical key); `sports text[] not null default '{}'`
- `type_name text`, `type_famille text` (Data ES labels; OSM mapped to `type_famille`)
- `nature text check in ('interieur','exterieur')` (null when unknown)
- `address text`, `postal_code text`, `city_name text`, `city_code text` (INSEE),
  `department_code text`, `department_name text`, `region_code text`, `region_name text`
- `location geography(Point,4326) not null`
- `access_free boolean` (free public access), `access_public boolean` (open to public)
- `wheelchair boolean` (only true when a source explicitly states accessible;
  absent = null, never defaulted to false)
- `website text`, `phone text`, `opening_hours text` (OSM only)
- `features jsonb not null default '{}'`: `douche`, `sanitaires`, `vestiaires`,
  `eclairage`, `tribunes` (count), `surface`, `sol`, `vestiaires_sport`,
  `vestiaires_arbitres` — only populated values
- `dimensions jsonb not null default '{}'`: `longueur`, `largeur`, `surface`,
  `bassin_longueur/largeur/surface/profondeur_min/max`, `piste_longueur`,
  `sae_hauteur/surface/couloirs`
- `raw_activities text[]`: original activity labels for display
- `search_vector tsvector` (name, site_name, city_name, type_name, address, sports/activities; French config + unaccent via trigger/function)
- `is_active boolean not null default true` — false when Data ES reports the facility out of service (`equip_hs_bool` = Oui) or when the record has vanished from the source; inactive places are excluded from all API queries (map, search, cities counts) and `/places/{id}` returns 404
- `created_at`, `updated_at`

Indexes: GiST(`location`), GIN(`sports`), GIN(`search_vector`),
GIN(`name gin_trgm_ops`), btree(`city_code`), (`type_famille`), (`primary_sport`),
(`postal_code`).

### `place_sources` — provenance (1 place ↔ N sources)
`id`, `place_id FK cascade`, `source text` (`data_es` | `osm`),
`source_id text` (equip_numero or `node/123`), `source_updated_at date`,
`licence text`, `source_url text`, `contributed_fields text[]` (fields supplied
by OSM during a merge), `unique(source, source_id)`, index(`place_id`).
Data ES → `https://equipements.sports.gouv.fr`; OSM →
`https://www.openstreetmap.org/{type}/{id}`.

### `cities` — cities derived from Data ES
`insee_code PK`, `name`, `department_code`, `department_name`, `region_code`,
`region_name`, `lat`, `lon` (centroid of places), `place_count`.
Refreshed at the end of the Data ES import. Name search (unaccent + trigram),
ordered by `place_count` descending.

### `postal_codes` — postcode → city mapping derived from Data ES
`postal_code`, `insee_code`, `city_name`, `department_code`, `department_name`,
`region_code`, `region_name`; PK(`postal_code`, `insee_code`). Used to resolve
`city_code` for OSM-only places: match `addr:postcode` + normalized
`addr:city` when present; if the postcode maps to a single INSEE code, use it;
otherwise leave `city_code` null and keep `city_name`. OSM-only places with a
resolved `city_code` count in `cities.place_count` and are found by the
`city_code` filter like any other place.

### `import_runs`
`id`, `source`, `started_at`, `finished_at`, `status`
(`running|success|partial|failed`), `params jsonb`, `stats jsonb` (read,
created, updated, merged, skipped, errors), `error text`.

### `import_checkpoints`
`source`, `checkpoint_key` (e.g. `dep:69`, `data_es:offset`), `payload jsonb`,
`updated_at`; PK(`source`, `checkpoint_key`).

### Normalization rules
- Data ES booleans: accept `true/false`, `"true"/"false"`, `Oui/Non`, `1/0`;
  any other or empty value → `null`. No implicit defaults.
- `equip_coordonnees` is "lat, lon"; if missing, fall back to `equip_y`
  (latitude) / `equip_x` (longitude). Verified on live records: `equip_x` is
  WGS84 longitude and `equip_y` is WGS84 latitude (e.g. 3.16007, 47.0059) —
  no reprojection. Skip records without valid coordinates (counted in stats).
- Nature: "Intérieur" → `interieur`, "Extérieur" → `exterieur`, otherwise null.
- `aps_name` (comma-separated) → raw labels + canonical keys via a mapping
  built from actually observed values; supplement with
  `equip_type_famille`/`equip_type_name` when activities are missing
  (e.g. "Terrain de football" → `football`). Unmapped activity: key `autre`
  + raw label kept.
- Initial canonical taxonomy (key, FR label), served by `/api/v1/meta`:
  `football`, `basketball`, `tennis`, `rugby`, `handball`, `volleyball`,
  `badminton`, `tennis_de_table`, `natation`, `athletisme`, `escalade`,
  `skatepark`, `fitness`, `street_workout`, `multisports`, `cyclisme`,
  `sports_combat`, `sports_nautiques`, `tir`, `equitation`, `golf`, `autre`.
  Display colours per key live in the app (theme), not in the database.

### Deduplication and merging (deterministic)
1. Data ES is imported first: each record = one place (`source_id = equip_numero`),
   `name = equip_nom` (fallback `inst_nom`), `site_name = inst_nom`; records
   with `equip_hs_bool` = Oui are stored with `is_active = false`. Several
   facilities may share the same site (installation) without being merged.
2. Normalized OSM items, processed in stable order (`type`, `id`):
   - Data ES candidate = place within ≤ 40 m with a compatible sport
     (intersection of canonical keys) or compatible type; name similarity is
     the max of similarity against `name` and `site_name`; ties broken by
     name similarity ≥ 0.6, then nearest;
   - if found: add OSM `place_sources` row and **fill empty fields only**
     (website, phone, opening_hours, wheelchair=true, description, sports when
     missing); never overwrite a Data ES value, nor name, address or position.
     Record `contributed_fields`;
   - otherwise: OSM-OSM dedupe (≤ 25 m, same sport or name similarity ≥ 0.7)
     then insert a new place (`primary_sport` from `sport` tag/type),
     `city_name`/`postal_code` from `addr:*`, `city_code`/department/region
     resolved through `postal_codes` when possible (fallback: department
     inferred from postcode, 2A/2B and overseas included), otherwise null.
3. Every re-run is idempotent (upsert by `(source, source_id)`).

## 8. REST API (prefix `/api/v1`, read-only, OpenAPI at `/docs`)

Uniform errors `{ "detail": "..." }` (400/404/422/500); pagination `page`/`limit`.
GZip enabled. CORS from `CORS_ORIGINS`. No auth.

- `GET /health` → `{status, database}`.
- `GET /meta` → `{sports:[{key,label}], type_families:[...], natures:[...], features:[{key,label}]}`.
- `GET /cities?q=<text>&limit=10` → `{items:[{insee_code,name,department_name,lat,lon,place_count}]}`.
- `GET /places` — search/list. Parameters:
  - `q` text (name, city, address); `city_code`; `sport`;
    `type_famille`; `access_free` (bool); `nature` (`interieur|exterieur`);
    `wheelchair` (bool, only places explicitly marked accessible);
    `features` (comma-separated, logical AND: `douche,sanitaires,vestiaires,eclairage,tribunes`);
  - `lat` + `lon` + `radius_km` (≤ 50) and/or `bbox=minLon,minLat,maxLon,maxLat`;
    with `lat/lon`, sorted by distance and `distance_m` returned;
  - `page` (default 1), `limit` (default 20, max 50).
  → `{items:[PlaceSummary], total, page, limit, has_more}`.
  `PlaceSummary`: `id, name, site_name, primary_sport, sports, type_name,
  type_famille, city_name, postal_code, lat, lon, access_free, nature,
  wheelchair, distance_m?`. The app shows `site_name` as the subtitle of
  list/map items when it is present and differs from `name`.
- `GET /places/{id}` → `PlaceDetail` = summary + `description,
  address, department_code/name, region_name, website, phone, opening_hours,
  access_public, raw_activities, features, dimensions, sources:[{source,
  source_id, source_updated_at, licence, source_url}], updated_at`. Unknown
  fields are `null` / omitted from nested objects. Inactive places → 404.
- `GET /places/map` — GeoJSON for the map. Parameters: `bbox` (required),
  `zoom` (integer 3–20, required), plus **all** `/places` filters (`q`,
  `city_code`, `sport`, `type_famille`, `access_free`, `nature`, `wheelchair`,
  `features`, and optionally `lat`/`lon`/`radius_km`, intersected with `bbox`);
  no pagination. The Search screen's map view passes the same filter values
  as its list view and never filters client-side.
  - If `zoom < 11` (configurable threshold) or the number of places in the
    viewport exceeds 1,500: group by an `ST_SnapToGrid` cell of `360 / 2^zoom`
    degrees and return `{kind:"cluster", count, cell}` features (cell centre,
    colour by dominant sport).
  - Otherwise: at most 1,500 features `{kind:"place", id, name,
    primary_sport, type_famille, access_free, nature}`.
  → GeoJSON `FeatureCollection`; `Cache-Control: public, max-age=60`.

Geospatial SQL: GiST index + `ST_DWithin`/`ST_Intersects` on
`geography`/`geometry` (viewport converted to `geometry` SRID 4326 for the
index). Text search: `search_vector @@ websearch_to_tsquery` + trigram on
`name`, ranked by relevance then distance when a position is provided.

## 9. Ingestion pipeline

CLI: `python -m app.ingestion.cli run data_es|osm|all [--departements 69,75] [--force]`.
Each run creates an `import_runs` row (running → success/partial/failed) and
logs stats; structured logs. Non-zero exit code on failure.

### Data ES
1. Download the CSV export into `INGEST_CACHE_DIR/data_es/` (temp file then
   atomic rename; `--force` to refresh; resume does not depend on prior state).
2. Stream-parse (`csv.DictReader`, delimiter `;`), normalize each row, upsert
   in batches (e.g. 2,000 rows) in one transaction per batch; update a
   progress checkpoint; row errors are counted and do not abort everything
   (status `partial` when > 0).
3. Re-running the command is idempotent (upsert on `place_sources(source,
   source_id)` and `places.id`): this is the resume mechanism.
4. At the end of the run: refresh `cities` and `postal_codes` from active
   places/records (aggregate by `city_code`), retire Data ES places that
   disappeared from the source (`is_active=false` when no active source
   remains).

### OSM (Overpass)
1. Department list = distinct `dep_code` values from Data ES (includes
   overseas).
2. For each department not already done (`import_checkpoints`) or `--force`:
   Overpass query with an identifiable User-Agent, timeout and retry/backoff;
   raw JSON cached on disk, checkpoint `dep:<code>` written after success. If
   a department fails: keep going, status `partial`, re-run only fetches the
   missing ones.
3. Normalize elements (`node`/`way`/`relation` with `out center tags`); skip
   anything that is not a sports facility.
4. Apply §7 dedupe/merge and record stats (created, merged, skipped).

### Reproducibility / safety
- No secrets required. Explicit User-Agent and usage-policy compliance
  (Overpass throttle, no bursts).
- Raw data stays off the database (disk cache); the database keeps normalized
  data + provenance + licences.

## 10. Mobile application

Expo SDK 58, strict TypeScript, expo-router (tabs + stacks).
- **Home** (`/`): SpotMySport header, search button (to Search), "Around me"
  button (`expo-location` permission → map centred + nearby query), sport
  category grid (from `/meta`, theme colours), Sources & licences link,
  light/dark toggle.
- **Map** (`/map`): full-screen WebView, MapLibre GL JS + OpenFreeMap style
  (`bright`/`dark`), compact search bar, sport chips, filter button (bottom
  sheet: type, free access, nature, wheelchair, amenities), locate-me button,
  subtle legend. On every camera `idle`: send `bbox`+`zoom` to the backend,
  debounce, cancel the previous request, update the GeoJSON source. Cluster
  tap → zoom; place tap → bottom preview card (name, sport, type, city, open
  detail button). User position obtained natively via `expo-location` then
  sent to the WebView (no browser geolocation). Location: requested on user
  action, denial handled (fallback to map centred on France).
- **Search** (`/search`): text field (name/address), city picker
  (`/cities`), filters (sport, type, free access, nature, wheelchair,
  amenities), distance when location available, paginated results (infinite
  scroll), list/map toggle, loading/empty/error states with retry.
- **Detail** (`/place/[id]`): conditional sections (address, sports,
  activities, type, nature, access, accessibility, amenities, dimensions,
  website, hours/phone when present), "Sources" block listing source, source
  update date and licence, link to OpenStreetMap/portal. No empty sections,
  no fake buttons.
- **Sources & licences** (`/sources`): Data ES (LO 2.0), OpenStreetMap (ODbL),
  OpenFreeMap/OSM attribution.

Map — typed RN ↔ WebView bridge (`postMessage` JSON):
- RN → map: `setStyle(scheme)`, `setData(geojson, mode)`,
  `setUserLocation(lat, lon)`, `flyTo(lat, lon, zoom)`, `setSelected(id)`.
- Map → RN: `ready`, `idle(bbox, zoom)`, `placePress(id)`,
  `clusterPress(cell, bbox)`.
The MapLibre GL JS + CSS bundle is inlined into an HTML string by
`scripts/build-map-html.mjs` (esbuild), so the map engine works without
network (only style and tiles come from OpenFreeMap); MapLibre/OSM attribution
is displayed.

Design system: light/dark tokens (colours, spacing, radii, typography,
shadows) in `src/theme/`, selected via `useColorScheme` + persisted preference
(AsyncStorage). Reusable custom components; WCAG AA contrast; touch targets
≥ 44 px; accessibility labels on buttons and fields; subtle animations (fade,
press feedback) via Animated/LayoutAnimation. No heavy UI dependency. TanStack
Query for the API (in-memory cache, `staleTime`, limited retry), `fetch` with
timeout/AbortController and readable error messages. Local cache: TanStack
Query + AsyncStorage persistence of viewed detail sheets (instant read,
online revalidation) — implemented simply if cost stays low, otherwise
in-memory cache only, documented as a limitation.

## 11. Performance

- GiST/GIN/trigram indexes from §7; viewport-only geospatial queries.
- Bounded map responses (≤ 1,500 features, minimal properties); GZip;
  Cache-Control; API pagination and virtualized `FlatList` in the app.
- Debounce + abort on camera `idle`; no React re-render per map frame (the
  WebView handles rendering); plain GeoJSON, no DOM markers.
- List rendering: `FlatList` is enough for v1 (no `FlashList` needed).
- Full detail is fetched on demand, never embedded in the map response.

## 12. Quality, tests and documentation

- Backend: `ruff` (lint + format), `mypy` (typing), `pytest` +
  `pytest-cov`. Unit tests: Data ES/OSM normalization, boolean parsing,
  sport mapping, dedupe rules, map aggregation. Integration: real PostgreSQL
  PostGIS via Docker (dedicated test database), explicit fixtures (no live
  data download), covering a small import, dedupe/merge, `/places`,
  `/places/map`, `/cities`, 404/validation.
- Mobile: `tsc --noEmit`, Expo ESLint, Jest (`jest-expo`) + React Native
  Testing Library on pure functions (filters → query string, formatting, map
  bridge) and 1–2 key components (empty/error states, conditional detail).
  Manual test in Expo Go on a phone (home → map → detail flow).
- README: prerequisites, Docker Compose, env vars, migrations, full import
  (estimated duration, per-source commands), running API + Expo, connecting
  the phone (same Wi-Fi, `EXPO_PUBLIC_API_URL`), tests, sources/licences,
  known limitations.
- End-to-end integrity: API running against the imported database, app
  pointed at it; verification of real endpoints (curl) and Expo Go rendering.

## 13. Known risks and limitations (to display/document)

- Data ES has no opening hours/phone/photos; OSM is sparse on those fields.
  A detail sheet can therefore be very short — that reflects reality.
- `access_free=false` does not mean paid: UI label "Free access: yes/no".
- Public Overpass: rate limits and outages possible → cache, throttle,
  per-department resume, explicit partial status.
- OpenFreeMap: dependency on a single volunteer service; style URL is
  configurable (mobile env) to switch provider.
- WebView: map performance to validate on the user's phone; server-side
  clustering bounds the number of objects.
- ODbL: mandatory attribution in the app and README. v1 is a local MVP (not
  publicly deployed or distributed); if the database or service is later
  made public, add an ODbL-compliant export of the OSM-derived layer
  (documented `pg_dump` scope or export command) and review share-alike
  obligations before launch.
- Facilities declared out of service (`equip_hs_bool` = Oui) are hidden
  (`is_active=false`), and Data ES records retired by the ministry are hidden
  on the next import.
- Cluster threshold (zoom 11) and dedupe radii (40 m/25 m) are parameters to
  tune after the real import, without changing the architecture.

## 14. Left to the builder

- Exact choice of secondary Expo Go-compatible libraries (e.g. system font vs
  Inter via `expo-font`) and detailed design system (precise palette).
- Fine module structure, SQL naming, batch thresholds, refresh/retirement
  strategy for vanished records.
- Detailed test plan and implementation order (separate plan).
