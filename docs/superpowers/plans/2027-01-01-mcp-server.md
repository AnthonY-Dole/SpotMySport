# Endpoint MCP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Exposer un endpoint MCP distant `/mcp` dans le backend FastAPI, avec quatre outils en lecture seule pour chercher un sport près de soi.

**Architecture:** Un `MCPServer` (SDK officiel `mcp` 2.4, ex-FastMCP) construit avec le `session_factory` de l'app et monté comme app ASGI sur `/mcp` dans `create_app()`, en mode Streamable HTTP sans état + réponses JSON. Les outils appellent les fonctions de routes/services existantes en direct.

**Tech Stack:** Python 3.13, FastAPI, SQLAlchemy, `mcp>=2.4.1`, uv, pytest.

**Spec:** `docs/superpowers/specs/2027-01-01-mcp-server-design.md`

## Global Constraints

- Aucune modification des routes HTTP existantes ni du mobile.
- Lecture seule : pas d'outil d'écriture, pas d'auth (API publique).
- `mcp>=2.4.1` déjà ajouté à `backend/pyproject.toml` et `uv.lock`.
- Vérifications : `cd backend && uv run pytest`, `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy app`.

## Review Focus

- Client MCP réel (pas seulement JSON-RPC brut) : handshake + appel d'outil en Streamable HTTP sans état, sans header de session.
- Requête sur `/mcp` sans slash final : pas de 307 ni de 404.
- `lat` sans `lon`, `lon` sans `lat`, `radius_km` hors bornes ou orphelin : erreur outil claire, pas de 500.
- Host header non-localhost en production (Vercel) : la protection DNS-rebinding par défaut du SDK ne doit pas rejeter la requête.
- `city` inconnue ou `sport`/`feature` inconnu : erreur outil explicite (isError), pas une liste vide silencieuse.
- Outil inconnu / `place_id` inexistant : erreur JSON-RPC ou outil propre, pas de crash du serveur.

---

### Task 1: Endpoint MCP + outils `get_meta` / `find_cities`

**Files:**
- Create: `backend/app/mcp/__init__.py`
- Create: `backend/app/mcp/server.py`
- Modify: `backend/app/main.py`
- Test: `backend/tests/integration/test_mcp.py`

**Interfaces:**
- Consumes: `app.api.routes.meta.get_meta(session) -> MetaOut`, `app.api.routes.cities.list_cities(session, q=None, limit=10) -> CityListOut`, `app.state.session_factory`.
- Produces: `app.mcp.server.build_mcp(session_factory) -> MCPServer` ; `build_mcp` exposes tools `get_meta`, `find_cities`, and in Task 2 `search_places`, `get_place`. `create_app(engine=None)` monte l'endpoint `/mcp` (`json_response=True`, `stateless_http=True`, DNS-rebinding protection désactivée).

- [ ] **Step 1: Write failing test** for `initialize`, `tools/list`, `get_meta`, `find_cities` via raw Streamable HTTP JSON-RPC (`POST /mcp`, headers `Accept: application/json, text/event-stream`, `Content-Type: application/json`). Body `initialize` `params={"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "pytest", "version": "1"}}`; assert `result.serverInfo.name == "SpotMySport"`. `tools/list` expects 4 tool names. Insert places + `refresh_reference_tables`, call `get_meta` (25 sports, no fitness) and `find_cities(q="lyo", limit=5)` (Lyon).
- [ ] **Step 2: Run test → fail** (404).
- [ ] **Step 3: Implement** `build_mcp(session_factory)` with `MCPServer("SpotMySport", instructions=...)`; nested sync tools opening/closing a Session. Mount in `create_app` using `streamable_http_app(streamable_http_path="/", json_response=True, stateless_http=True, transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False))` with `app.mount("/mcp", mcp_app)` and a composed lifespan `async with mcp_app.router.lifespan_context(app): yield`.
- [ ] **Step 4: Run test → pass**.
- [ ] **Step 5: Commit**.

### Task 2: Outils `search_places` et `get_place`

**Files:**
- Modify: `backend/app/mcp/server.py`
- Modify: `backend/tests/integration/test_mcp.py`

**Interfaces:**
- `search_places(sport: str | None = None, q: str | None = None, city: str | None = None, lat: float | None = None, lon: float | None = None, radius_km: float | None = None, nature: Literal["interieur","exterieur"] | None = None, access_free: bool | None = None, wheelchair: bool | None = None, features: list[str] | None = None, type_famille: str | None = None, limit: int = 20) -> dict[str, Any]` — returns `PlacePage.model_dump(mode="json")`. `city` resolves via `list_cities(session, q=city, limit=1)`; unknown → `ValueError`. With `city` and no coordinates: filter on `city_code=insee_code` and use city centre + `radius_km` (default 10) for distance ordering. Explicit coordinates require `lat`+`lon` together, `radius_km` in (0, 50] and together with coords. `sport` must be a key in `SPORTS` (fitness excluded), `features` in `FEATURE_KEYS`, `limit` 1..50.
- `get_place(place_id: int) -> dict[str, Any]` — `PlaceDetail.model_dump(mode="json")`; `ValueError("Place not found")` if absent.
- Validation errors are raised as `ValueError` (SDK converts to `ToolError`).

- [ ] **Step 1: Write failing tests**: search by `city="Lyon"` + `sport="basketball"` returns only matching Lyon place with `distance_m`; search by lat/lon/radius_km filters far places; `get_place` existing returns full detail with sources; unknown place/city/sport/feature, `lat` without `lon`, `limit=0` return `isError: true` text mentioning the cause.
- [ ] **Step 2: Run tests → fail**.
- [ ] **Step 3: Implement** both tools in `build_mcp`; reuse `PlaceFilters`, `search_places`, `get_place`, `SPORTS`, `FEATURE_KEYS`, `list_cities`.
- [ ] **Step 4: Run tests → pass**, run full existing pytest suite.
- [ ] **Step 5: Commit**.

### Task 3: Documentation et vérifications finales

**Files:**
- Modify: `README.md` (section MCP : URL publique/locale, config client Streamable HTTP, 4 outils, limite clients compatibles)

- [ ] **Step 1: Add README MCP section** with client config example `{"type": "http", "url": "https://spot-my-sport.vercel.app/mcp"}` and local URL.
- [ ] **Step 2: Verify with the official MCP client** against a live uvicorn (or httpx ASGI transport) that `initialize` + `list_tools` + `call_tool` work; this is the Review Focus check for a real client.
- [ ] **Step 3: Run checks**: `uv run pytest`, `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy app`.
- [ ] **Step 4: Commit**.
