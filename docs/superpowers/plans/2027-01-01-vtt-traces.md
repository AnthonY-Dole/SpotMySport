# Traces VTT et catégorie BMX — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ajouter les circuits VTT OpenStreetMap avec leur tracé, créer une catégorie BMX pour les pump tracks / équipements BMX, et réserver la catégorie VTT aux seuls tracés.

**Architecture:** On étend `places` d'une colonne nullable `route_geometry` (`Geometry(MULTILINESTRING, 4326)`) ; `location` reste le centroïde. L'import OSM par département récupère en plus les relations `route=mtb` (sans cache disque) et les normalise en lieux `vtt`. Les catégories `bmx` et `vtt` s'ajoutent à la taxonomie existante, `cyclisme` devient « Vélo ». L'API carte ajoute une feature `kind: "trail"` par lieu tracé au zoom ≥ 11, et MapLibre dessine une couche ligne sous les marqueurs.

**Tech Stack:** FastAPI, SQLAlchemy 2, GeoAlchemy2, PostGIS, Alembic, httpx, pytest ; Expo/React Native, TypeScript, MapLibre GL JS dans WebView, Jest.

**Spec:** `docs/superpowers/specs/2027-01-01-vtt-traces-design.md`

## Global Constraints

- Source des tracés : uniquement les relations OSM `type=route` + `route=mtb` nommées ; aucun sentier isolé.
- `vtt` ne contient que les tracés (`route=mtb`) ; `bmx` contient les équipements BMX / pump track OSM et Data ES ; `cyclisme` (« Vélo ») contient les autres lieux cyclistes, sans BMX/pump track.
- Ne pas ajouter de table ni d'index spatial ; pas de dépendance nouvelle.
- Les modifications locales non commitées de `backend/app/ingestion/normalize.py` et `backend/tests/unit/test_normalize_osm.py` appartiennent à l'utilisateur : ne jamais les écraser. Ne pas utiliser `git add -A` ; n'ajouter que les chemins listés. Pour les commits de ces deux fichiers, sélectionner les hunks de la tâche (`git add -p`) ou demander à l'utilisateur s'il préfère committer ses modifications avec.
- Les libellés visibles sont en français : `cyclisme` = « Vélo », `bmx` = « BMX », `vtt` = « VTT ».
- Simplification d'écriture des tracés : `ST_SimplifyPreserveTopology(..., 0.00002)` (~2 m). Simplification carte : tolérance `max(0.00002, (max_lon - min_lon) / (256 * 2**zoom))`.
- Reconstruire `mobile/src/features/map/map-html.generated.ts` avec `npm run build:map` dans `mobile/` après toute modification du template ou des couleurs.

## Review Focus

- Relation `route=mtb` sans nom, sans géométrie exploitable (way < 2 points ou points dupliqués) ou avec `access=no/private` → ignorée proprement, pas d'exception ni de lieu vide.
- Tags BMX dans un autre ordre (`sport=skateboard;bmx`) ou drainés par un autre tag (`leisure=track` + `cycling=pump_track`) → `bmx` en premier, sports associés conservés, jamais `cyclisme` ni repli `athletisme`.
- Échec réseau de la requête tracés (429/5xx/transport) → département en échec sans checkpoint ni lieu partiel ; relance possible ; la requête tracés n'est jamais mise en cache disque.
- Anciens lieux BMX mal classés (y compris repli historique `athletisme`, ou fusionnés OSM + Data ES) → migration 0004 les reclasse en `bmx` sans changer `is_active` ; le réimport complet affine les cas détectables seulement par tags.
- Comptage et interaction mobile : une feature `trail` ne doit pas être comptée en plus dans `visibleTotal`, et un clic sur le tracé doit émettre `placePress` avec l'id du lieu.

---

### Task 1: Taxonomie `bmx` / `vtt` et règles de classification

**Files:**
- Modify: `backend/app/domain/sports.py`
- Test: `backend/tests/unit/test_sports.py`
- Test: `backend/tests/integration/test_meta_cities.py`

**Interfaces:**
- Consumes: taxonomie et fonctions existantes `SPORTS`, `_ACTIVITY_RULES`, `OSM_SPORT_MAP`, `canonical_sports`, `sport_label`.
- Produces: `BMX_KEYWORDS: tuple[str, ...]` ; `bmx_hint(*values: str | None) -> bool` ; sports `bmx` et `vtt` ; `canonical_sports` garantit `bmx` en premier sans `cyclisme` ; `OSM_SPORT_MAP["bmx"] == "bmx"`, `OSM_SPORT_MAP["cycling"] == "cyclisme"`, `OSM_SPORT_MAP["mtb"] == "cyclisme"`.

- [ ] **Step 1: Write the failing tests**

Dans `backend/tests/unit/test_sports.py`, importer `bmx_hint` et remplacer les assertions de nombre de sports par 26, puis ajouter :

```python
def test_bmx_and_vtt_taxonomy_keeps_vtt_activity_in_cyclisme() -> None:
    assert sport_label("cyclisme") == "Vélo"
    assert sport_label("bmx") == "BMX"
    assert sport_label("vtt") == "VTT"
    assert canonical_sports(["VTT"]) == ("cyclisme", ["cyclisme"])
    assert canonical_sports(["Piste VTT enfants"]) == ("cyclisme", ["cyclisme"])


def test_bmx_classification_wins_without_cyclisme_and_preserves_other_sports() -> None:
    assert canonical_sports(["Bicross (BMX)", "Planche à roulettes (Skate)"]) == (
        "bmx",
        ["bmx", "skatepark"],
    )
    assert canonical_sports(["BMX", "VTT"]) == ("bmx", ["bmx"])
    assert canonical_sports(["BMX"], "Piste d'athlétisme", None) == ("bmx", ["bmx"])
    assert canonical_sports([], "Piste d'athlétisme", "Piste de bicross") == ("bmx", ["bmx"])
    assert bmx_hint("Pump track") is True
    assert bmx_hint("Piste de bicross") is True
    assert bmx_hint("VTT") is False
```

Ajouter `("bmx", "bmx")` et `("mtb", "cyclisme")` au paramétrage `test_osm_sport_map_examples`.

Dans `backend/tests/integration/test_meta_cities.py`, remplacer `len(body["sports"]) == 23` par `25` et vérifier la présence de `bmx` et `vtt` avec leurs libellés.

- [ ] **Step 2: Run tests to verify failure**

Run: `cd backend && uv run pytest tests/unit/test_sports.py tests/integration/test_meta_cities.py -q`
Expected: FAIL (`ImportError: bmx_hint`, nombre de sports 24, libellé cyclisme inchangé).

- [ ] **Step 3: Implement taxonomy and rules in `backend/app/domain/sports.py`**

- Ajouter `Sport("bmx", "BMX")` et `Sport("vtt", "VTT")` à `SPORTS` juste après `cyclisme`; passer `cyclisme` à `"Vélo"`.
- Définir `BMX_KEYWORDS: tuple[str, ...] = ("bmx", "bicross", "pump track", "pumptrack")`.
- Dans `_ACTIVITY_RULES`, placer `("bmx", BMX_KEYWORDS)` avant toutes les autres règles ; retirer `"bmx"` des mots-clés de `cyclisme`.
- Dans `OSM_SPORT_MAP`, passer `"bmx": "bmx"` ; conserver `"cycling": "cyclisme"`, `"mtb": "cyclisme"`.
- Ajouter `def bmx_hint(*values: str | None) -> bool`, calqué sur `street_workout_hint` avec `BMX_KEYWORDS`.
- Dans `canonical_sports`, après calcul de `keys` et `type_keys` : si `"bmx" in keys`, alors `keys = ["bmx"] + [k for k in keys if k not in {"bmx", "cyclisme"}]` (sans ajouter `type_keys`) ; sinon si `"bmx" in type_keys`, `keys = ["bmx"]` ; sinon conserver la logique existante `street_workout` / repli type.

- [ ] **Step 4: Run tests to verify pass**

Run: `cd backend && uv run pytest tests/unit/test_sports.py tests/integration/test_meta_cities.py -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/domain/sports.py backend/tests/unit/test_sports.py backend/tests/integration/test_meta_cities.py
git commit -m "feat: add bmx and vtt sports taxonomy"
```

---

### Task 2: Requête Overpass des tracés VTT sans cache

**Files:**
- Modify: `backend/app/ingestion/adapters/osm.py`
- Test: `backend/tests/unit/test_osm_adapter.py`

**Interfaces:**
- Consumes: `settings`, `OverpassError`, `DEPARTMENT_INSEE_ALIASES`, `fetch_department`, `build_department_query`.
- Produces:
  - `build_department_trails_query(dep_code: str) -> str`
  - `fetch_department_trails(dep_code: str, *, client: httpx.Client | None = None, max_attempts: int = 3) -> dict[str, Any]`

- [ ] **Step 1: Write failing tests**

Ajouter dans `backend/tests/unit/test_osm_adapter.py` :

```python
def test_build_department_trails_query_requests_relation_geometry() -> None:
    query = osm.build_department_trails_query("69")
    assert '["ref:INSEE"~"^(69D|69M)$"]' in query
    assert 'relation["route"="mtb"](area.a)' in query
    assert "out geom;" in query
    assert "out center tags;" not in query


def test_fetch_department_trails_does_not_cache_and_retries(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    attempts: list[httpx.Request] = []
    sleeps: list[float] = []

    def handler(request: httpx.Request) -> httpx.Response:
        attempts.append(request)
        if len(attempts) == 1:
            return httpx.Response(429)
        return httpx.Response(200, json={"elements": [{"type": "relation", "id": 9}]})

    monkeypatch.setattr(osm, "settings", osm.settings.model_copy(update={"overpass_url": "https://overpass.test"}))
    monkeypatch.setattr(osm.time, "sleep", lambda seconds: sleeps.append(seconds))
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        first = osm.fetch_department_trails("69", client=client)
        second = osm.fetch_department_trails("69", client=client)
    assert first == second == {"elements": [{"type": "relation", "id": 9}]}
    assert len(attempts) == 3
    assert sleeps == [1]
    assert attempts[0].method == "POST"
    assert attempts[0].headers["user-agent"] == osm.settings.user_agent
    assert "route%3D%22mtb%22" in attempts[0].content.decode()
```

- [ ] **Step 2: Run tests to verify failure**

Run: `cd backend && uv run pytest tests/unit/test_osm_adapter.py -q`
Expected: FAIL (`AttributeError` sur les nouvelles fonctions).

- [ ] **Step 3: Implement in `backend/app/ingestion/adapters/osm.py`**

- Extraire la construction du filtre INSEE dans un helper privé utilisé par les deux requêtes.
- `build_department_trails_query` reprend le préfixe `[out:json][timeout:180]; area[...]->.a;` puis `relation["route"="mtb"](area.a); out geom;`.
- Extraire la boucle HTTP/retry actuelle de `fetch_department` dans `_post_overpass(dep_code: str, query: str, *, client: httpx.Client | None, max_attempts: int) -> dict[str, Any]` (mêmes en-têtes, timeout 200, retries transport/429/5xx, `OverpassError`, fermeture du client possédé).
- `fetch_department` garde son cache et écrit le payload atomiquement après succès de `_post_overpass`.
- `fetch_department_trails` appelle directement `_post_overpass(dep_code, build_department_trails_query(dep_code), ...)` et ne touche jamais au disque.

- [ ] **Step 4: Run tests to verify pass**

Run: `cd backend && uv run pytest tests/unit/test_osm_adapter.py -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/ingestion/adapters/osm.py backend/tests/unit/test_osm_adapter.py
git commit -m "feat: fetch OSM mtb trail relations per department"
```

---

### Task 3: Modèle, migration 0004 et reclassement BMX

**Files:**
- Modify: `backend/app/models/place.py`
- Create: `backend/alembic/versions/0004_vtt_trails.py`
- Test: `backend/tests/integration/test_migration_0004.py`

**Interfaces:**
- Consumes: `Base`, `Place`, Alembic `0003_contribution_rate_limit`, `insert_place`.
- Produces: colonne nullable `places.route_geometry` (`Geometry(MULTILINESTRING, 4326)`, sans index) ; constante `BMX_RECLASSIFY_SQL` dans la migration 0004.

- [ ] **Step 1: Write failing integration test**

Créer `backend/tests/integration/test_migration_0004.py` :

```python
import importlib.util
from pathlib import Path
from typing import Any

from sqlalchemy import select, text

from app.models import Place
from tests.integration.factories import insert_place


def _load_migration() -> Any:
    path = Path(__file__).resolve().parents[2] / "alembic/versions/0004_vtt_trails.py"
    spec = importlib.util.spec_from_file_location("migration_0004", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_route_geometry_column_is_nullable_multilinestring(db_session: Any) -> None:
    row = db_session.execute(
        text(
            "SELECT type, srid FROM geometry_columns "
            "WHERE f_table_name = 'places' AND f_geometry_column = 'route_geometry'"
        )
    ).one()
    assert row.type == "MULTILINESTRING"
    assert row.srid == 4326


def test_migration_reclassifies_old_bmx_places_without_touching_active_flag(db_session: Any) -> None:
    migration = _load_migration()
    old_bmx = insert_place(
        db_session,
        name="Ancien pump track",
        lat=45.1,
        lon=4.1,
        primary_sport="cyclisme",
        sports=["cyclisme"],
        raw_activities=["Bicross (BMX)"],
        is_active=True,
    )
    old_fallback = insert_place(
        db_session,
        name="Piste",
        lat=45.2,
        lon=4.2,
        primary_sport="athletisme",
        sports=["athletisme", "skatepark"],
        raw_activities=[],
        is_active=False,
    )
    untouched = insert_place(
        db_session,
        name="Terrain",
        lat=45.3,
        lon=4.3,
        primary_sport="football",
        sports=["football"],
        raw_activities=["Football"],
        is_active=True,
    )
    db_session.commit()
    db_session.execute(text(migration.BMX_RECLASSIFY_SQL))
    db_session.commit()
    db_session.expire_all()
    places = {place.id: place for place in db_session.scalars(select(Place))}
    assert places[old_bmx].primary_sport == "bmx"
    assert places[old_bmx].sports == ["bmx"]
    assert places[old_bmx].is_active is True
    assert places[old_fallback].primary_sport == "bmx"
    assert places[old_fallback].sports == ["bmx", "skatepark"]
    assert places[old_fallback].is_active is False
    assert places[untouched].primary_sport == "football"
    assert places[untouched].sports == ["football"]
```

- [ ] **Step 2: Run test to verify failure**

Run: `cd backend && uv run pytest tests/integration/test_migration_0004.py -q`
Expected: FAIL (fichier de migration absent, colonne absente).

- [ ] **Step 3: Implement model and migration**

- Dans `backend/app/models/place.py`, importer `Geometry` depuis `geoalchemy2` et ajouter à `Place` :
  `route_geometry: Mapped[Any | None] = mapped_column(Geometry(geometry_type="MULTILINESTRING", srid=4326, spatial_index=False), nullable=True)`.
- Créer `backend/alembic/versions/0004_vtt_trails.py` : `revision = "0004_vtt_trails"`, `down_revision = "0003_contribution_rate_limit"`.
- `upgrade()` : ajouter la colonne avec `geoalchemy2.Geometry(geometry_type="MULTILINESTRING", srid=4326, spatial_index=False)` et exécuter `BMX_RECLASSIFY_SQL`.
- `downgrade()` : supprimer la colonne `route_geometry`.
- Définir `BMX_RECLASSIFY_SQL` en module : un `UPDATE places SET primary_sport = 'bmx', sports = array_prepend('bmx', ARRAY(SELECT sport FROM unnest(COALESCE(sports, '{}'::text[])) WITH ORDINALITY AS s(sport, ord) WHERE sport NOT IN ('bmx', 'cyclisme', 'athletisme') ORDER BY ord)) WHERE ...`.
- Le `WHERE` matche en minuscules `name`, `type_name`, `type_famille` et chaque élément de `raw_activities` avec `LIKE ANY (ARRAY['%bmx%', '%bicross%', '%pump%track%', '%pumptrack%'])` ; ne modifier ni `is_active` ni les autres colonnes.

- [ ] **Step 4: Run test to verify pass**

Run: `cd backend && uv run pytest tests/integration/test_migration_0004.py -q`
Expected: PASS (la base de test est migrée par la fixture de session).

- [ ] **Step 5: Commit**

```bash
git add backend/app/models/place.py backend/alembic/versions/0004_vtt_trails.py backend/tests/integration/test_migration_0004.py
git commit -m "feat: store route geometry and reclassify BMX places"
```

---

### Task 4: Normalisation des tracés VTT et des équipements BMX

**Files:**
- Modify: `backend/app/ingestion/normalize.py`
- Test: `backend/tests/unit/test_normalize_osm.py` (préserver les tests existants)
- Test: `backend/tests/unit/test_normalize_data_es.py`

**Interfaces:**
- Consumes: `canonical_sports`, `osm_sports`, `street_workout_hint`, `bmx_hint` (Task 1) ; `parse_coordinates`.
- Produces:
  - `NormalizedPlace.route_geometry: str | None = None` (en fin de dataclass).
  - `normalize_osm_element(element: Mapping[str, Any], department_code: str | None = None) -> NormalizedPlace | None`.
  - Pour un tracé : `route_geometry` au format WKT `MULTILINESTRING((lon lat,lon lat),(...))`.

- [ ] **Step 1: Write failing tests**

Ajouter dans `backend/tests/unit/test_normalize_osm.py` (ajouter `import pytest` en tête du fichier) :

```python
def test_normalize_mtb_trail_relation_with_geometry_and_bmx_priority() -> None:
    element: dict[str, Any] = {
        "type": "relation",
        "id": 9001,
        "tags": {
            "type": "route",
            "route": "mtb",
            "name": "Circuit de la Croix",
            "sport": "bmx",
            "fee": "yes",
            "access": "yes",
            "website": "https://trail.example",
            "description": "Boucle",
            "opening_hours": "24/7",
        },
        "members": [
            {"type": "way", "ref": 1, "geometry": [
                {"lat": 45.1, "lon": 6.1},
                {"lat": 45.1, "lon": 6.1},
                {"lat": 45.2, "lon": 6.2},
            ]},
            {"type": "way", "ref": 2, "geometry": [
                {"lat": 45.3, "lon": 6.3},
                {"lat": 45.4, "lon": 6.4},
            ]},
        ],
    }
    item = normalize_osm_element(element, department_code="73")
    assert item is not None
    assert item.source_id == "relation/9001"
    assert item.primary_sport == "vtt"
    assert item.sports == ("vtt",)
    assert item.type_famille == "Sentier VTT"
    assert item.type_name == "Circuit VTT"
    assert item.nature == "exterieur"
    assert item.raw_activities == ("mtb",)
    assert item.route_geometry == "MULTILINESTRING((6.1 45.1,6.2 45.2),(6.3 45.3,6.4 45.4))"
    assert item.lat == pytest.approx(45.25)
    assert item.lon == pytest.approx(6.25)
    assert item.department_code == "73"
    assert item.city_name is None and item.city_code is None
    assert item.access_free is False
    assert item.access_public is True
    assert item.website == "https://trail.example"
    assert item.description == "Boucle"
    assert item.opening_hours == "24/7"


def test_normalize_mtb_trail_unknown_fee_and_invalid_cases() -> None:
    valid = {
        "type": "relation", "id": 9002,
        "tags": {"type": "route", "route": "mtb", "name": "Boucle"},
        "members": [{"type": "way", "geometry": [
            {"lat": 45.1, "lon": 6.1}, {"lat": 45.2, "lon": 6.2},
        ]}],
    }
    item = normalize_osm_element(valid, department_code="73")
    assert item is not None
    assert item.access_free is None
    assert item.route_geometry == "MULTILINESTRING((6.1 45.1,6.2 45.2))"

    for invalid in (
        {**valid, "tags": {"type": "route", "route": "mtb"}},
        {**valid, "tags": {**valid["tags"], "access": "private"}},
        {**valid, "members": []},
        {**valid, "members": [{"type": "way", "geometry": [
            {"lat": 45.1, "lon": 6.1}, {"lat": 45.1, "lon": 6.1},
        ]}]},
    ):
        assert normalize_osm_element(invalid, department_code="73") is None


def test_normalize_osm_bmx_pump_track_and_mixed_sports() -> None:
    bmx = normalize_osm_element({
        "type": "node", "id": 10, "lat": 45.0, "lon": 4.0,
        "tags": {"leisure": "track", "sport": "bmx", "name": "Pump track"},
    })
    assert bmx is not None
    assert bmx.primary_sport == "bmx"
    assert bmx.sports == ("bmx",)
    mixed = normalize_osm_element({
        "type": "node", "id": 11, "lat": 45.0, "lon": 4.0,
        "tags": {"leisure": "skatepark", "sport": "skateboard;bmx", "name": "Skate & BMX"},
    })
    assert mixed is not None
    assert mixed.primary_sport == "bmx"
    assert mixed.sports == ("bmx", "skatepark")
    pump_tag = normalize_osm_element({
        "type": "node", "id": 12, "lat": 45.0, "lon": 4.0,
        "tags": {"leisure": "track", "cycling": "pump_track", "name": "Pumptrack"},
    })
    assert pump_tag is not None
    assert pump_tag.primary_sport == "bmx"
    assert pump_tag.sports == ("bmx",)
```

Ajouter dans `backend/tests/unit/test_normalize_data_es.py` des lignes construites avec les colonnes minimales (`equip_numero`, `equip_nom`, `equip_coordonnees`, `equip_type_famille`, `equip_type_name`, `aps_name`) :

```python
def test_bmx_data_es_keeps_other_sports_and_ignores_athletisme_fallback() -> None:
    item = normalize_data_es_row({
        "equip_numero": "B1", "equip_nom": "Piste",
        "equip_coordonnees": "45.0, 4.0",
        "equip_type_famille": "Equipement de cyclisme",
        "equip_type_name": "Piste d'athlétisme",
        "aps_name": "BMX",
    })
    assert item is not None
    assert item.primary_sport == "bmx"
    assert item.sports == ("bmx",)
    mixed = normalize_data_es_row({
        "equip_numero": "B2", "equip_nom": "Skatepark",
        "equip_coordonnees": "45.0, 4.0",
        "equip_type_famille": "Skatepark & vélo Freestyle",
        "equip_type_name": "Skatepark",
        "aps_name": "Bicross (BMX),Planche à roulettes (Skate)",
    })
    assert mixed is not None
    assert mixed.primary_sport == "bmx"
    assert mixed.sports == ("bmx", "skatepark")
    by_name = normalize_data_es_row({
        "equip_numero": "B3", "equip_nom": "Pump track du parc",
        "equip_coordonnees": "45.0, 4.0",
        "equip_type_famille": "Skatepark & vélo Freestyle",
        "equip_type_name": "Skatepark",
        "aps_name": "VTT",
    })
    assert by_name is not None
    assert by_name.primary_sport == "bmx"
    assert by_name.sports == ("bmx",)
    vtt_only = normalize_data_es_row({
        "equip_numero": "B4", "equip_nom": "Piste VTT",
        "equip_coordonnees": "45.0, 4.0",
        "equip_type_famille": "Equipement de cyclisme",
        "equip_type_name": "Piste VTT",
        "aps_name": "VTT",
    })
    assert vtt_only is not None
    assert vtt_only.primary_sport == "cyclisme"
```

- [ ] **Step 2: Run tests to verify failure**

Run: `cd backend && uv run pytest tests/unit/test_normalize_osm.py tests/unit/test_normalize_data_es.py -q`
Expected: FAIL (tracés rejetés, `bmx` mappé en `cyclisme`, `route_geometry` absent).

- [ ] **Step 3: Implement normalization**

- Ajouter `route_geometry: str | None = None` en dernier champ de `NormalizedPlace`.
- Dans `normalize_data_es_row`, importer `bmx_hint` et insérer `"BMX"` en tête de `mapping_activities` si `bmx_hint(equip_nom, inst_nom, equip_obs, type_famille, type_name)` ; conserver `raw_activities` inchangé. Le tri `bmx` de `canonical_sports` retire `cyclisme` et ignore le repli type.
- Dans `normalize_osm_element`, ajouter le paramètre `department_code: str | None = None`.
- Juste après `name = tag("name")`, brancher `if element_type == "relation" and lower_tag("route") == "mtb": return _normalize_mtb_trail(...)` AVANT le calcul des coordonnées `center` et avant le rejet `route`. Le helper privé doit :
  - refuser nom absent, `access` dans `{"no", "private"}` ;
  - parcourir `element.get("members")` : ne garder que les membres `type == "way"` avec `geometry` liste ; convertir chaque point avec `parse_coordinates(None, str(lon), str(lat))` ; retirer les points consécutifs identiques ; garder les lignes d'au moins 2 points ;
  - si aucune ligne, retourner `None` ; construire `MULTILINESTRING((lon lat,lon lat),(...))` sans espace autour des virgules, `[lon, lat]` ;
  - centroïde = moyenne de tous les points conservés ;
  - `source_id = f"relation/{id}"`, `primary_sport="vtt"`, `sports=("vtt",)`, `type_famille="Sentier VTT"`, `type_name="Circuit VTT"`, `nature="exterieur"`, `raw_activities=("mtb",)`, `route_geometry=wkt` ;
  - `department_code=department_code`, `city_name=None`, `city_code=None`, `postal_code=None`, `address=None`, `site_name=None` ;
  - `access_free` : `fee=no` → `True`, `fee=yes` → `False`, sinon `None` (ne pas appliquer l'inférence extérieur→libre du code générique) ; `access_public` même règle existante ; `wheelchair` même règle existante ; `description`, `website`, `opening_hours` depuis les tags ; `phone=None` ; `features={}`, `dimensions={}`, `is_active=True`, `source_ids=(source_id,)`, `equipment_count=1`, `equipment_breakdown={"Circuit VTT": 1}`.
- Dans le chemin équipement OSM, après `osm_sports(tags_text)` et avant le repli `_LEISURE_SPORT_FALLBACK`, détecter BMX/pump track : token `bmx` dans `sport` séparé par `;` (minuscule, trim) OU `cycling`/`track` en minuscule égal à `pump_track`. Si détecté : `primary_sport = "bmx"`, `sports = ["bmx"] + [s for s in sports if s not in {"bmx", "cyclisme"}]`, ne pas passer par le repli `leisure→athletisme` ; conserver `raw_activities` issus d'`osm_sports` (sans valeur synthétique). Sinon comportement actuel inchangé.

- [ ] **Step 4: Run tests to verify pass**

Run: `cd backend && uv run pytest tests/unit/test_normalize_osm.py tests/unit/test_normalize_data_es.py -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/ingestion/normalize.py backend/tests/unit/test_normalize_osm.py backend/tests/unit/test_normalize_data_es.py
git commit -m "feat: normalize mtb trails and BMX pump tracks"
```
(Si les modifications préexistantes de l'utilisateur dans `normalize.py` / `test_normalize_osm.py` ne doivent pas être committées avec, sélectionner uniquement les hunks de cette tâche avec `git add -p`.)

---

### Task 5: Persistance de la géométrie avec simplification

**Files:**
- Modify: `backend/app/ingestion/apply.py`
- Test: `backend/tests/integration/test_trail_storage.py`

**Interfaces:**
- Consumes: `NormalizedPlace.route_geometry`, `Place.route_geometry`, `apply_osm_place`, `normalize_osm_element`, `WKTElement`, `func`.
- Produces: helper privé `_route_geometry(value: str) -> Any` ; stockage simplifié sur création/écrasement d'un lieu OSM autonome, effacement quand le nouvel item n'a pas de tracé.

- [ ] **Step 1: Write failing integration test**

Créer `backend/tests/integration/test_trail_storage.py` :

```python
from dataclasses import replace
from typing import Any

from sqlalchemy import func, select

from app.ingestion.apply import apply_osm_place
from app.ingestion.normalize import normalize_osm_element
from app.models import Place, PlaceSource


def _trail_element() -> dict[str, Any]:
    return {
        "type": "relation",
        "id": 9100,
        "tags": {"type": "route", "route": "mtb", "name": "Boucle test"},
        "members": [
            {"type": "way", "geometry": [
                {"lat": 45.0, "lon": 4.0},
                {"lat": 45.1, "lon": 4.1},
                {"lat": 45.2, "lon": 4.2},
                {"lat": 45.3, "lon": 4.3},
            ]},
        ],
    }


def test_apply_osm_trail_simplifies_stores_and_clears_geometry(db_session: Any) -> None:
    item = normalize_osm_element(_trail_element(), department_code="69")
    assert item is not None and item.route_geometry is not None
    assert apply_osm_place(db_session, item) == "created"
    db_session.commit()
    db_session.expire_all()
    place = db_session.scalar(
        select(Place).join(PlaceSource).where(PlaceSource.source_id == "relation/9100")
    )
    assert place is not None
    geom_type, npoints = db_session.execute(
        select(func.ST_GeometryType(Place.route_geometry), func.ST_NPoints(Place.route_geometry))
        .where(Place.id == place.id)
    ).one()
    assert geom_type == "ST_MultiLineString"
    assert npoints == 2

    cleared = replace(item, route_geometry=None)
    assert apply_osm_place(db_session, cleared) == "updated"
    db_session.commit()
    db_session.expire_all()
    assert db_session.scalar(select(Place.route_geometry).where(Place.id == place.id)) is None
```

- [ ] **Step 2: Run test to verify failure**

Run: `cd backend && uv run pytest tests/integration/test_trail_storage.py -q`
Expected: FAIL (colonne non renseignée).

- [ ] **Step 3: Implement in `backend/app/ingestion/apply.py`**

- Importer `func` depuis `sqlalchemy` et définir `ROUTE_SIMPLIFY_TOLERANCE = 0.00002`.
- Helper `_route_geometry(value: str) -> Any` retournant `func.ST_SimplifyPreserveTopology(WKTElement(value, srid=4326), ROUTE_SIMPLIFY_TOLERANCE)`.
- Dans `_place_from_item`, si `item.route_geometry is not None`, passer `route_geometry=_route_geometry(item.route_geometry)` au constructeur `Place` ; sinon laisser `None`.
- Dans `_overwrite_standalone_place`, toujours affecter `place.route_geometry = _route_geometry(item.route_geometry) if item.route_geometry is not None else None`.
- Ne pas stocker la géométrie dans les chemins fusionnés OSM + Data ES (inchangés).

- [ ] **Step 4: Run test to verify pass**

Run: `cd backend && uv run pytest tests/integration/test_trail_storage.py -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/ingestion/apply.py backend/tests/integration/test_trail_storage.py
git commit -m "feat: persist simplified trail geometries"
```

---

### Task 6: Pipeline OSM : tracés, département et checkpoint v2

**Files:**
- Modify: `backend/app/ingestion/pipeline.py`
- Test: `backend/tests/integration/test_osm_import.py`

**Interfaces:**
- Consumes: `fetch_department_trails` (Task 2), `normalize_osm_element(..., department_code=code)` et `route_geometry` (Tasks 4-5), helper de test `fake_overpass_client`.
- Produces: `_apply_department` transmet `department_code=code` et écrit le checkpoint `dep:v2:<code>` ; `run_osm` vérifie `dep:v2:<code>`, récupère équipements + tracés avant d'appliquer le département.

- [ ] **Step 1: Update test helper and add failing tests**

Dans `backend/tests/integration/test_osm_import.py` :
- Ajouter un helper `osm_trail_relation(relation_id: int, name: str) -> dict[str, Any]` produisant une relation `type=route`, `route=mtb`, avec un member way et 3 points géographiques.
- Adapter `fake_overpass_client(payloads, calls=None, trail_payloads=None)` : détecter une requête tracés par `'relation["route"="mtb"]' in query` ; dans ce cas retourner `overpass_payload((trail_payloads or {}).get(code, []))` ; n'ajouter `code` à `calls` que pour les requêtes équipements (les tests de reprise existants gardent `calls == ["75"]`).
- Remplacer les assertions de checkpoint `dep:69` / `dep:75` par `dep:v2:69` / `dep:v2:75`.
- Ajouter :

```python
def test_osm_imports_vtt_trail_and_bmx_pump_track(
    session_factory: sessionmaker[Session], tmp_path: Path, db_session: Session
) -> None:
    seed_data_es(session_factory, tmp_path)
    client = fake_overpass_client(
        {
            "69": overpass_payload([
                osm_node(
                    1010, 45.7641, 4.8358,
                    name="Pump track de Lyon", leisure="track", sport="bmx",
                ),
            ])
        },
        trail_payloads={"69": overpass_payload([osm_trail_relation(9200, "Circuit du Rhône")])},
    )
    result = run_osm(session_factory, tmp_path / "cache", departements=["69"], client=client)
    assert result.status == "success"
    db_session.expire_all()
    trail = place_by_source(db_session, "osm", "relation/9200")
    assert trail.primary_sport == "vtt"
    assert trail.sports == ["vtt"]
    assert trail.type_famille == "Sentier VTT"
    assert trail.is_active is True
    assert trail.department_code == "69"
    assert trail.city_code is None and trail.city_name is None
    assert trail.route_geometry is not None
    geom_type = db_session.scalar(
        select(func.ST_GeometryType(Place.route_geometry)).where(Place.id == trail.id)
    )
    assert geom_type == "ST_MultiLineString"
    pump = place_by_source(db_session, "osm", "node/1010")
    assert pump.primary_sport == "bmx"
    assert pump.sports == ["bmx"]
    assert get_checkpoint(db_session, "osm", "dep:v2:69") is not None


def test_osm_trails_request_failure_marks_department_failed_without_checkpoint(
    session_factory: sessionmaker[Session], tmp_path: Path, db_session: Session
) -> None:
    seed_data_es(session_factory, tmp_path)

    def handler(request: httpx.Request) -> httpx.Response:
        query = parse_qs(request.content.decode())["data"][0]
        if 'relation["route"="mtb"]' in query:
            return httpx.Response(503, text="trails down")
        return httpx.Response(200, json=overpass_payload([
            osm_node(1011, 45.7641, 4.8358, name="Skatepark", leisure="skatepark"),
        ]))

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        result = run_osm(session_factory, tmp_path / "cache", departements=["69"], client=client)
    assert result.status == "failed"
    assert result.failed_departments == ["69"]
    db_session.expire_all()
    assert get_checkpoint(db_session, "osm", "dep:v2:69") is None
    assert db_session.scalars(select(PlaceSource).where(PlaceSource.source_id == "node/1011")).first() is None
```

- [ ] **Step 2: Run tests to verify failure**

Run: `cd backend && uv run pytest tests/integration/test_osm_import.py -q`
Expected: FAIL (pas de requête tracés, checkpoint `dep:69`, lieux absents).

- [ ] **Step 3: Implement pipeline changes**

- Importer `fetch_department_trails` depuis `app.ingestion.adapters.osm`.
- Dans `_apply_department`, appeler `normalize_osm_element(element, department_code=code)` et écrire le checkpoint `dep:v2:{code}`.
- Dans `run_osm`, vérifier le checkpoint `dep:v2:{code}` pour sauter un département.
- Dans le `try` par département : récupérer d'abord le payload équipements, puis `trails_payload = fetch_department_trails(code, client=client)` ; concaténer `list(iter_elements(trails_payload))` aux éléments avant `_apply_department`. Toute exception (y compris tracés) marque le département en échec sans checkpoint ni application partielle.
- Ne pas changer le comportement de cache des équipements ni les arguments publics.

- [ ] **Step 4: Run tests to verify pass**

Run: `cd backend && uv run pytest tests/integration/test_osm_import.py tests/integration/test_trail_storage.py -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/ingestion/pipeline.py backend/tests/integration/test_osm_import.py
git commit -m "feat: import OSM mtb trails per department"
```

---

### Task 7: API carte : features `trail`

**Files:**
- Modify: `backend/app/services/map.py`
- Test: `backend/tests/integration/test_places_map.py`

**Interfaces:**
- Consumes: `build_map_feature_collection(session, map_filters)`, `Place.route_geometry`, `MapFilters.bbox`, `MapFilters.zoom`, `settings.map_max_features`.
- Produces: dans la branche non groupée, pour chaque lieu avec `route_geometry`, une feature supplémentaire `{"type": "Feature", "geometry": <MultiLineString>, "properties": {"kind": "trail", ...mêmes propriétés que place...}}`.

- [ ] **Step 1: Write failing test**

Ajouter dans `backend/tests/integration/test_places_map.py` (importer `WKTElement`) :

```python
def test_map_returns_trail_only_at_high_zoom_with_vtt_and_bmx_filters(
    client: TestClient, db_session: Any
) -> None:
    trail_id = insert_place(
        db_session,
        name="Circuit VTT",
        lat=45.77,
        lon=4.84,
        primary_sport="vtt",
        sports=["vtt"],
        type_famille="Sentier VTT",
        nature="exterieur",
        city_name=None,
        city_code=None,
        access_free=None,
        route_geometry=WKTElement(
            "MULTILINESTRING((4.83 45.76,4.835 45.765,4.84 45.77))", srid=4326
        ),
    )
    bmx_id = insert_place(
        db_session,
        name="Pump track",
        lat=45.78,
        lon=4.85,
        primary_sport="bmx",
        sports=["bmx"],
        type_famille="Skatepark",
        nature="exterieur",
    )
    db_session.commit()

    high = client.get("/api/v1/places/map", params={"bbox": WIDE_BBOX, "zoom": 12})
    assert high.status_code == 200
    features = high.json()["features"]
    point = next(f for f in features if f["properties"]["id"] == trail_id and f["properties"]["kind"] == "place")
    trail = next(f for f in features if f["properties"]["id"] == trail_id and f["properties"]["kind"] == "trail")
    assert trail["geometry"]["type"] == "MultiLineString"
    assert trail["geometry"]["coordinates"]
    assert trail["properties"] == {
        "kind": "trail",
        "id": trail_id,
        "name": "Circuit VTT",
        "primary_sport": "vtt",
        "type_famille": "Sentier VTT",
        "access_free": None,
        "nature": "exterieur",
        "city_name": None,
    }
    assert point["properties"]["kind"] == "place"

    low = client.get("/api/v1/places/map", params={"bbox": WIDE_BBOX, "zoom": 8})
    assert all(f["properties"]["kind"] == "cluster" for f in low.json()["features"])

    vtt_only = client.get(
        "/api/v1/places/map", params={"bbox": WIDE_BBOX, "zoom": 12, "sport": "vtt"}
    ).json()["features"]
    assert {f["properties"]["id"] for f in vtt_only} == {trail_id}
    assert {f["properties"]["kind"] for f in vtt_only} == {"place", "trail"}
    bmx_only = client.get(
        "/api/v1/places/map", params={"bbox": WIDE_BBOX, "zoom": 12, "sport": "bmx"}
    ).json()["features"]
    assert [f["properties"]["id"] for f in bmx_only] == [bmx_id]
```

- [ ] **Step 2: Run test to verify failure**

Run: `cd backend && uv run pytest tests/integration/test_places_map.py::test_map_returns_trail_only_at_high_zoom_with_vtt_and_bmx_filters -q`
Expected: FAIL (aucune feature `trail`).

- [ ] **Step 3: Implement in `backend/app/services/map.py`**

- Importer `json`.
- Dans la branche non groupée, ajouter à la requête une expression :
  `func.ST_AsGeoJSON(func.ST_SimplifyPreserveTopology(Place.route_geometry, tolerance)).label("trail")`,
  avec `tolerance = max(0.00002, (max_lon - min_lon) / (256 * 2**map_filters.zoom))`.
- Pour chaque ligne, ajouter la feature `place` existante inchangée ; si `row.trail` n'est pas nul, ajouter aussitôt une feature dont `geometry` est `json.loads(row.trail)` et `properties` reprend `kind="trail"` + les mêmes champs `id`, `name`, `primary_sport`, `type_famille`, `access_free`, `nature`, `city_name`.
- Ne modifier ni la branche groupée, ni les listes/recherche/fiche, ni les tests existants sur les lieux sans géométrie.

- [ ] **Step 4: Run tests to verify pass**

Run: `cd backend && uv run pytest tests/integration/test_places_map.py -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/services/map.py backend/tests/integration/test_places_map.py
git commit -m "feat: expose trail geometries in map feature collection"
```

---

### Task 8: Mobile — types, labels, couche ligne et comptage

**Files:**
- Modify: `mobile/src/api/types.ts`
- Modify: `mobile/src/lib/format.ts`
- Modify: `mobile/src/lib/sport-icons.ts`
- Modify: `mobile/src/theme/sport-colors.json`
- Modify: `mobile/src/features/map/MapExplorer.tsx`
- Create: `mobile/src/features/map/map-features.ts`
- Create: `mobile/src/features/map/__tests__/map-features.test.ts`
- Modify: `mobile/src/lib/__tests__/format.test.ts`
- Modify: `mobile/src/features/map/map-template.html`
- Regenerate: `mobile/src/features/map/map-html.generated.ts`

**Interfaces:**
- Consumes: `MapFeature`, `MapPlaceProperties`, `MapExplorer` (`visibleTotal`), `map-template.html` (`SHORT_LABELS`, `ensureLayers`, `drawGlyph`, click listeners), script `npm run build:map`.
- Produces: `MapTrailProperties`, `MapTrailFeature` ajoutés à `MapFeature` ; `countVisiblePlaces(features: MapFeature[]): number` ; couche MapLibre `trails-layer` ; labels/couleurs/icônes BMX et VTT.

- [ ] **Step 1: Write failing tests**

Créer `mobile/src/features/map/__tests__/map-features.test.ts` :

```ts
import { countVisiblePlaces } from '@/features/map/map-features';
import type { MapFeature } from '@/api/types';

const place = (id: number): MapFeature => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [4.8, 45.7] },
  properties: { kind: 'place', id, name: `P${id}`, primary_sport: 'vtt', type_famille: null, access_free: null, nature: null, city_name: null },
});
const trail = (id: number): MapFeature => ({
  type: 'Feature',
  geometry: { type: 'MultiLineString', coordinates: [[[4.8, 45.7], [4.9, 45.8]]] },
  properties: { kind: 'trail', id, name: `P${id}`, primary_sport: 'vtt', type_famille: null, access_free: null, nature: null, city_name: null },
});
const cluster = (count: number): MapFeature => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [4.8, 45.7] },
  properties: { kind: 'cluster', count, cell: '1:1', primary_sport: 'vtt', cell_bounds: [4, 45, 5, 46] },
});

describe('countVisiblePlaces', () => {
  it('counts places and clusters but ignores trail features', () => {
    expect(countVisiblePlaces([place(1), trail(1), cluster(3)])).toBe(4);
    expect(countVisiblePlaces([place(1), trail(1), place(2), trail(2)])).toBe(2);
  });
});
```

Compléter `mobile/src/lib/__tests__/format.test.ts` : vérifier `SPORT_LABELS` (`cyclisme` = `Vélo`, `bmx` = `BMX`, `vtt` = `VTT`), `SPORT_SHORT_LABELS` idem, et que le template contient `'trails-layer'`, `['==', ['get', 'kind'], 'trail']` et `map.on('click', 'trails-layer', onPlaceClick)`.

- [ ] **Step 2: Run tests to verify failure**

Run: `cd mobile && npm test -- --runTestsByPath src/features/map/__tests__/map-features.test.ts src/lib/__tests__/format.test.ts`
Expected: FAIL (module et labels/couche absents).

- [ ] **Step 3: Implement mobile changes**

- `types.ts` : ajouter
  `export type MapTrailProperties = Omit<MapPlaceProperties, 'kind'> & { kind: 'trail' };`,
  `export type MapTrailFeature = { type: 'Feature'; geometry: { type: 'MultiLineString'; coordinates: number[][][] }; properties: MapTrailProperties };`,
  et inclure `MapTrailFeature` dans `MapFeature`.
- `format.ts` : `cyclisme: 'Vélo'` dans `SPORT_LABELS` et `SPORT_SHORT_LABELS` ; ajouter `bmx: 'BMX'`, `vtt: 'VTT'` dans les deux.
- `sport-icons.ts` : ajouter `bmx: 'bicycle'`, `vtt: 'bicycle'`.
- `sport-colors.json` : ajouter `"bmx": "#C25B3F"`, `"vtt": "#2D6A4F"`.
- `map-features.ts` : implémenter `countVisiblePlaces` (ignorer `kind === 'trail'`, compter 1 par `place`, `count` par cluster) et l'utiliser dans `MapExplorer.tsx` à la place du reduce actuel de `visibleTotal` (importer `countVisiblePlaces` depuis `@/features/map/map-features`).
- `map-template.html` :
  - ajouter `bmx: 'BMX'`, `vtt: 'VTT'` à `SHORT_LABELS` ; traiter `bmx`/`vtt` comme `cyclisme` dans `drawGlyph` (glyphe vélo).
  - dans `ensureLayers()`, avant la création de `places-layer`, ajouter la couche `trails-layer` : source `spots`, type `line`, filtre `['==', ['get', 'kind'], 'trail']`, `line-cap`/`line-join` `round`, `line-color` `SPORT_COLORS.vtt`, `line-width` interpolation zoom 11→2, 15→4.
  - ajouter `map.on('click', 'trails-layer', onPlaceClick)` ; inclure `'trails-layer'` dans les listeners curseur `mouseenter`/`mouseleave` (curseur pointer).
  - laisser `applySelection()` filtrer uniquement `kind='place'` et laisser `ensureSelectedChipImage` inchangé : le clic tracé émet `placePress` avec l'id et la feature Point du même id fournit la sélection/fiche.
- Reconstruire le généré : `cd mobile && npm run build:map`.

- [ ] **Step 4: Run tests and checks to verify pass**

Run: `cd mobile && npm test && npm run typecheck && npm run lint`
Expected: tous PASS ; `map-html.generated.ts` reconstruit.

- [ ] **Step 5: Commit**

```bash
git add mobile/src/api/types.ts mobile/src/lib/format.ts mobile/src/lib/sport-icons.ts mobile/src/theme/sport-colors.json mobile/src/features/map/MapExplorer.tsx mobile/src/features/map/map-features.ts mobile/src/features/map/__tests__/map-features.test.ts mobile/src/lib/__tests__/format.test.ts mobile/src/features/map/map-template.html mobile/src/features/map/map-html.generated.ts
git commit -m "feat: render VTT trails and BMX sport in mobile map"
```

---

### Task 9: Documentation et vérification complète

**Files:**
- Modify: `README.md` (limitation connue ligne ~158)

**Interfaces:**
- Consumes: tout le travail des tâches 1 à 8.

- [ ] **Step 1: Update README limitation**

Remplacer la ligne « Sports facilities only — no hiking/trail routes yet. » par une formulation indiquant que les équipements sportifs et les circuits VTT officiels OSM (`route=mtb`) sont couverts, sans randonnée ni autres itinéraires. Ne pas toucher d'autres sections.

- [ ] **Step 2: Run full backend verification**

Run: `cd backend && uv run pytest -q`
Expected: PASS.

Run: `cd backend && uv run ruff check . && uv run ruff format --check . && uv run mypy app`
Expected: PASS.

- [ ] **Step 3: Run full mobile verification**

Run: `cd mobile && npm test && npm run typecheck && npm run lint`
Expected: PASS.

- [ ] **Step 4: Manual control on Savoie (documenter le résultat dans le compte rendu)**

Importer un département avec tracés (ex. Savoie 73) via la commande CLI existante (`run osm --departements 73`), lancer l'app mobile, vérifier : au zoom 12 les tracés et marqueurs VTT sont visibles ; un appui sur un tracé ouvre la fiche du circuit ; le filtre VTT ne montre que les circuits ; le filtre BMX montre les pump tracks/équipements BMX sans tracé ; le filtre Vélo ne contient plus de BMX/pump track. Ne pas modifier le code si tout est conforme.

- [ ] **Step 5: Commit**

```bash
git add README.md
git commit -m "docs: document MTB trail support in known limitations"
```

---

## Self-review notes

- Couverture spec : taxonomie et règles (Task 1), requête Overpass sans cache (Task 2), modèle + migration/reclassement (Task 3), normalisation tracés/BMX OSM + Data ES (Task 4), persistance simplifiée (Task 5), pipeline/checkpoint v2/échec tracés (Task 6), API carte/filtres/seuil zoom (Task 7), mobile/types/couche/comptage/labels/rebuild (Task 8), README/vérifications (Task 9).
- Les cas limites du Review Focus ont chacun un test dans la tâche propriétaire.
- Les noms publics utilisés entre tâches sont cohérents : `bmx_hint`, `fetch_department_trails`, `BMX_RECLASSIFY_SQL`, `route_geometry`, `countVisiblePlaces`.
- Aucun nouvel index, aucune table, aucune dépendance ; les changements locaux de l'utilisateur dans `normalize.py` et `test_normalize_osm.py` restent préservés.
