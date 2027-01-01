# Endpoint MCP — trouver un sport près de soi depuis n'importe quelle IA

Date : 2027-01-01
Statut : approuvé

## Intention

Exposer les lieux SpotMySport à n'importe quel assistant IA via un endpoint MCP distant :
l'utilisateur branche l'URL publique et l'IA peut chercher un sport à côté de chez lui
(sport, ville/coordonnées, rayon, filtres), lire la fiche d'un lieu et découvrir les
sports disponibles. Lecture seule : l'API publique existante n'a pas d'auth.

## Décisions produit

- **Endpoint unique** : `https://spot-my-sport.vercel.app/mcp` (local :
  `http://localhost:8000/mcp`), transport Streamable HTTP **sans état**, réponses JSON —
  compatible avec le serverless Vercel. Pas de pont stdio ni de SSE legacy.
- **Quatre outils en lecture seule** :
  - `search_places` : `lat`/`lon` + `radius_km`, ou `city` (nom) / `q` / `sport`, filtres
    `nature`, `access_free`, `wheelchair`, `features`, `type_famille` ; tri par distance
    quand un point/une ville est donné ; retour compact (id, nom, sports, ville, distance,
    coordonnées, accès).
  - `get_place` : fiche complète par id (adresse, horaires, site, téléphone, sources).
  - `find_cities` : résout un nom de ville (code INSEE, coordonnées, nb de lieux).
  - `get_meta` : sports, types, natures, équipements valides.
- **Sans auth** comme le reste de l'API publique. Aucun outil d'écriture (contribution).
- **`city` dans `search_places`** résout la meilleure ville via la recherche existante
  puis cherche par code INSEE (ou coordonnées si la ville est inconnue → erreur claire).

## Approches

- **Retenue — MCP monté dans l'app FastAPI** (`backend/app/mcp/`) : une seule app, un
  seul déploiement ; les outils appellent directement `search_places`, `get_place`,
  les métadonnées et la recherche de villes avec le `session_factory` de l'app.
- Écartée — serveur MCP dans un dossier séparé : deuxième service à déployer/maintenir,
  aucun besoin.
- Écartée — implémenter MCP à la main dans un routeur : l'SDK officiel `mcp` fait le
  protocole, inutile de le réécrire.

## Architecture

- Dépendance `mcp` (SDK Python officiel) dans `backend/pyproject.toml`.
- `backend/app/mcp/server.py` : `build_mcp(session_factory)` construit un `FastMCP` et
  enregistre les quatre outils. Aucun accès réseau interne : appels directs aux services
  et requêtes avec une session SQLAlchemy fermée après chaque outil.
- `create_app()` monte l'app ASGI MCP sur `/mcp` et compose le lifespan FastAPI avec
  celui du MCP (nécessaire au gestionnaire de session Streamable HTTP).
- Validation des entrées par les schémas Pydantic existants (`PlaceFilters`, etc.) ;
  erreurs remontées en messages clairs (`ValueError`/`ToolError` → erreur outil MCP).
- Aucun changement aux routes API ni au mobile.

## Tests

- Intégration sur l'app de test (`create_app(engine=...)`) : handshake MCP `initialize`,
  `tools/list` (4 outils), appel `search_places` (ville + sport, coordonnées + rayon),
  `get_place` (id existant et inconnu), `find_cities`, `get_meta`, entrée invalide.
- Vérifier que les routes HTTP existantes restent inchangées (suite existante).
- Checks : `uv run pytest`, `ruff check/format`, `mypy app`.

## Documentation

Section « MCP » dans `README.md` : URL, exemple de config client (Claude Desktop /
opencode), liste des outils et leurs paramètres clés, et la limite « client compatible
Streamable HTTP MCP ».
