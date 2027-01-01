# Carte — tracés VTT, catégorie BMX et sports vélo

Date : 2027-01-01
Statut : approuvé (révision BMX / VTT)

## Intention

Afficher sur la carte les circuits VTT officiels d'OpenStreetMap avec leur tracé précis,
pour toute la France, dans une catégorie VTT qui ne contient qu'eux. Regrouper à part,
dans une catégorie BMX, les pump tracks et équipements BMX qui polluaient la catégorie
Vélo.

## Décisions produit

- Source des tracés : uniquement les relations OpenStreetMap `type=route` +
  `route=mtb` (circuits officiels nommés). Les sentiers isolés (`mtb:scale`,
  `mtb=designated`, etc.) sont hors périmètre : trop denses, parfois partagés avec la
  randonnée.
- Toute la France : l'import existant tourne déjà département par département ; chaque
  département récupère aussi ses circuits VTT.
- Catégories :
  - **VTT** (`vtt`, libellé « VTT ») : uniquement les circuits `route=mtb` avec tracé ;
    aucun autre lieu cycliste ni aucun équipement dans cette catégorie.
  - **BMX** (`bmx`, libellé « BMX ») : les équipements BMX, pump tracks, pistes BMX et
    équipements associés (OSM et Data ES), affichés avec marqueur et fiche comme les
    autres lieux, sans tracé.
  - **Vélo** (`cyclisme`, libellé « Vélo ») : les autres lieux cyclistes (vélodromes,
    pistes VTT enfants, etc.), sans les équipements BMX / pump tracks. Le mot-clé Data
    ES `VTT` et le tag OSM `mtb` d'un équipement restent dans Vélo : la catégorie VTT est
    réservée aux tracés.
- Affichage : les tracés VTT apparaissent sur la carte à partir du zoom 11 (mode non
  groupé), avec les marqueurs existants. Un appui sur un tracé ouvre la fiche du circuit
  comme un lieu. En dessous, seuls les points/groupes existants sont visibles.

## Approches

### Modèle de données

- **Retenue — étendre `places`** : une colonne `route_geometry` nullable
  (`Geometry(MULTILINESTRING, 4326)`) porte le tracé ; `location` reste le point
  (centroïde du tracé) et le lieu est un lieu OSM normal. On réutilise filtres,
  recherche, clustering, fiche et sélection existants.
- Écartée — table `trails` séparée : plus propre conceptuellement, mais duplique API,
  filtres, résultat de recherche et UI mobile pour un seul type de lieu.
- Écartée — géométrie non stockée : refetch Overpass à chaque affichage, impossible à
  filtrer/rechercher.

### Affichage

- **Retenue — tracés dans la carte existante au zoom ≥ 11**, marqueurs conservés.
- Écartée — tracés à tous les zooms : surcharge visuelle et volume de réponse.
- Écartée — écran ou onglet VTT dédié : hors de la demande.

## Ingestion

### Adaptateur OSM

- La requête et le cache existants (`dep_<code>.json`) ne changent pas.
- Nouvelle requête par département :
  `relation["route"="mtb"](area.a); out geom;` pour récupérer les membres way avec leur
  géométrie. Elle n'est **pas écrite en cache disque** : la réponse (29 Mo JSON pour la
  Savoie) est lue, normalisée, puis jetée. Mêmes en-têtes, retries et gestion d'erreurs
  que `fetch_department`.
- La clé de checkpoint OSM est versionnée (ex. `dep:v2:<code>`) pour qu'un run sans
  `--force` retraite une fois les départements déjà importés. Le cache des équipements
  est réutilisé ; la requête tracés est lancée. Les fichiers de cache existants restent
  compatibles.

### Normalisation des circuits VTT

- `normalize_osm_element` accepte désormais les relations `route=mtb` avant le rejet
  actuel des tags `route` :
  - nom obligatoire ; `access` `no` / `private` refusé ;
  - au moins un membre way avec au moins 2 points (chaque way devient une `LineString`
    `[lon, lat]`, points consécutifs identiques supprimés, au moins une ligne valide) ;
  - `source_id = "relation/<id>"`, `primary_sport = "vtt"`, `sports = ("vtt",)`,
    `type_famille = "Sentier VTT"`, `type_name = "Circuit VTT"`,
    `nature = "exterieur"`, `raw_activities = ("mtb",)` ;
  - une relation `route=mtb` est toujours traitée comme un circuit VTT, même si elle
    porte par ailleurs un tag BMX / pump track : la règle BMX ci-dessous ne s'applique
    qu'aux équipements, pas aux relations `route=mtb` ;
  - `department_code` = code du département en cours d'import, `city_code` et `city_name`
    restent vides (pas de rattachement à la commune du centroïde, pas de contours de
    communes dans le dépôt) ; les circuits n'apparaissent donc pas dans un filtre par
    ville mais restent trouvables par carte, nom ou rayon ;
  - `access_free` : `fee=yes` → faux, sinon vrai (sentier extérieur considéré libre par défaut, comme les équipements extérieurs) ;
    `access_public` : même règle qu'aujourd'hui pour `access` ;
  - description, site et horaires repris des tags s'ils existent ; pas d'adresse ;
  - centroïde = moyenne des points du tracé, pour `lat`/`lon`.
- La longueur, la difficulté et le profil ne sont pas calculés ni affichés dans cette
  première version.

### Catégorie BMX / pump track

- Sports : ajouter `Sport("bmx", "BMX")` et `Sport("vtt", "VTT")` ; `cyclisme` devient
  « Vélo » (le libellé long « Cyclisme / VTT » disparaît).
- OSM :
  - `OSM_SPORT_MAP` mappe `bmx → bmx`, `cycling → cyclisme`, `mtb → cyclisme` ;
  - si les tags indiquent un BMX / pump track (`sport` contient `bmx`,
    `cycling=pump_track` ou `track=pump_track`), le lieu a
    `primary_sport = "bmx"` et `sports` commence par `"bmx"`, sans `cyclisme` ; les
    autres sports éventuels (ex. `skatepark`) sont conservés après `bmx` ; pas de repli
    `leisure=track → athletisme` ; `raw_activities` garde les tags bruts ;
  - les autres équipements cyclistes restent en `cyclisme` (Vélo).
- Data ES :
  - retirer `bmx` des mots-clés « cyclisme » ; ajouter une règle `bmx` avec `bmx`,
    `pump track`, `pumptrack` (ordre avant les autres règles) ; les activités `VTT`
    restent mappées vers `cyclisme` ;
  - si une activité, le nom, l'observation ou le type mentionne BMX / pump track, le
    lieu a `primary_sport = "bmx"` et `sports` commence par `"bmx"`, sans `cyclisme` ;
    les autres sports (ex. `skatepark`) sont conservés. Le classement BMX se fait avant
    tout repli sur `type_famille` / `type_name`, donc `aps_name=BMX` +
    `type_name="Piste d'athlétisme"` devient BMX (sans athlétisme) ;
  - aucun type BMX / pump track n'est rejeté.
- Données existantes :
  - la migration 0004 reclasse en `bmx` (`primary_sport = 'bmx'`,
    `sports = ['bmx'] || (sports sans 'cyclisme'/'bmx'/'athletisme')`,
    `is_active` inchangé) les lieux actifs ou non dont `raw_activities`, nom, type ou
    famille mentionne BMX / pump track ; cela récupère aussi les anciens replis
    `athletisme` ;
  - un réimport complet `data_es` puis `osm` affine les cas non détectables en base
    (par exemple un pump track dont seul le tag `cycling=pump_track` le signalait) ;
  - les lieux fusionnés OSM + Data ES sont reclassés par la migration puis corrigés au
    réimport comme les autres.

### Application en base

- `NormalizedPlace` gagne `route_geometry: str | None` (WKT `MULTILINESTRING`).
- `apply_osm_place` stocke la géométrie sur les lieux OSM autonomes (création et mise à
  jour) ; simplification PostGIS à l'écriture avec `ST_SimplifyPreserveTopology`,
  tolérance ~2 m (`0.00002°`). Une relation multi-départements est mise à jour par le
  même `source_id`.
- Migration 0004 : ajout de `places.route_geometry` nullable + reclassement BMX
  ci-dessus. Pas de nouvel index spatial : les tracés ne sont lus que pour des lieux
  déjà filtrés par `location`.

## Volume

- France entière au 2027-01-01 : 3 426 relations `route=mtb`.
- Savoie : 645 relations, 520 000 points, 29 Mo de JSON brut ; ~8 Mo en géométrie
  binaire avant simplification, bien moins après.
- La donnée brute n'est ni stockée en base ni mise en cache ; le téléphone ne reçoit
  que les tracés de la zone visible au zoom ≥ 11.

## API carte

- Les nouveaux sports `bmx` et `vtt` remontent automatiquement par `/meta`.
- `GET /places/map`, branche non groupée (zoom ≥ 11 et total ≤ `map_max_features`) :
  - les lieux ont toujours leur feature Point `kind: "place"` ;
  - pour chaque lieu avec `route_geometry`, une feature supplémentaire `kind: "trail"`
    est ajoutée avec la géométrie `MultiLineString`, les mêmes propriétés que le lieu
    (`id`, `name`, `primary_sport`, `type_famille`, `access_free`, `nature`,
    `city_name`) et simplification serveur selon le zoom (`ST_SimplifyPreserveTopology`,
    tolérance proportionnelle à un pixel, plancher ~2 m ; `ST_AsGeoJSON`).
- Branche groupée inchangée : aucun tracé.
- `visibleTotal` côté mobile ignore les features `trail` pour ne pas compter deux fois
  les circuits.
- Limite connue : un tracé n'apparaît que si le centroïde du circuit est dans la zone
  visible ; acceptable pour cette version.
- Listes, recherche et fiche lieu inchangées (le détail n'embarque pas la géométrie).

## Mobile

- Libellés, libellés courts, icônes et couleurs pour `bmx` et `vtt` ; `cyclisme` devient
  « Vélo ». Icône vélo réutilisée pour les trois, couleurs distinctes dans
  `sport-colors.json`.
- `mobile/src/api/types.ts` : ajoute `MapTrailFeature`
  (`geometry.type = 'MultiLineString'`) à l'union `MapFeature`.
- `mobile/src/features/map/map-template.html` : couche ligne `trails-layer` sur la
  source `spots`, filtre `kind = 'trail'`, sous les marqueurs, couleur VTT, épaisseur
  ~2–4 px selon le zoom, extrémités arrondies. Clic et curseur comme `places-layer` →
  message `placePress` (même comportement de sélection/fiche via la feature Point du
  même id). Glyphes/libellés courts `bmx` et `vtt` ajoutés au template.
- Reconstruire `map-html.generated.ts` avec `npm run build:map` dans `mobile/`.
- Aucun autre changement de filtres ou de fiche.

## Hors périmètre

- Sentiers VTT isolés et itinéraires non officiels.
- Autres sports dans la catégorie VTT (équipements ou lieux hors tracés).
- Longueur, difficulté, profil altimétrique, navigation.
- Photos, mise à jour incrémentielle.

## Vérification

- Unitaires : sports (`bmx`, `vtt`, `cyclisme` « Vélo ») ; normalisation OSM BMX / pump
  track (seul, mixte skatepark, sans repli athletisme, `route=mtb` + tag BMX prioritaire
  en VTT) et Data ES (`BMX`, `Pump track`, `BMX;VTT`, nom pump track) ; normalisation
  d'une relation `route=mtb` (nom, géométrie multi-membres, centroïde, cas sans nom /
  sans géométrie / accès privé).
- Intégration : import OSM d'un département avec un circuit VTT (géométrie stockée,
  lieu `vtt` actif) et un pump track (`bmx` actif) ; `/places/map` zoom 8 sans tracé,
  zoom 12 avec feature `trail` `MultiLineString` et feature `place` du même id ; filtres
  `vtt` et `bmx` ; migration/reclassement des anciens lieux BMX.
- Mobile : `npm run typecheck`, tests existants (labels `bmx` / `vtt` / `cyclisme`
  « Vélo », template à jour), rebuild `map-html.generated.ts`.
- Contrôle manuel sur la Savoie : import du département, tracés visibles au zoom 12,
  fiche accessible au clic, pompes/pump tracks dans BMX, VTT uniquement les tracés,
  Vélo sans BMX.
