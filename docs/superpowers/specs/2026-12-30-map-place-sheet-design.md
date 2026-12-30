# Carte — panneau lieu glissable et navigation

Date : 2026-12-30
Statut : approuvé

## Intention

Quand l’utilisateur touche un lieu sur la carte, il doit pouvoir consulter sa fiche
complète sans quitter la carte. Un panneau glissable monte du bas, laisse la carte
visible en haut et s’agrandit quand on le tire vers le haut.

## Comportement

- Le clic sur un marqueur ouvre un panneau superposé à la carte (la carte reste
  montée et visible derrière, sur une bande en haut).
- Le panneau a deux positions : aperçu (environ 58 % de l’écran) et détail
  (environ 88 %, laissant toujours une bande de carte visible).
- On passe d’une position à l’autre en glissant la poignée / l’en-tête, ou par un
  appui sur la poignée. La fermeture se fait par le bouton croix ou un glissement
  vers le bas depuis la position aperçu.
- Le contenu de la fiche complète (description, adresse, accès, sports,
  équipements, dimensions, horaires, site, téléphone, sources) est chargé via
  `GET /places/{id}` et affiché dans le panneau, avec états chargement/erreur.
- La carte recentre le lieu sélectionné dans la partie visible au-dessus du
  panneau.
- Le bouton « Naviguer » ouvre l’application de cartes par défaut : Apple Maps
  sur iOS, sélection d’application via `geo:` sur Android, avec repli sur Google
  Maps web si nécessaire.
- « Partager » partage le nom, les coordonnées et un lien OpenStreetMap.

## Photos

Aucune source de photos n’est branchée pour l’instant (pas de clé Google Places).
Un carrousel horizontal est prévu dans la fiche et ne s’affiche que si des photos
sont fournies (`photos?: string[]`), sans placeholder mensonger.

## Approches écartées

- Écran séparé actuel : quitte la carte, ne répond pas au glissement demandé.
- Modal plein écran : cache la carte et ne permet pas de l’agrandir par
  glissement.
- Bibliothèque de bottom-sheet : dépendance supplémentaire évitable ;
  `Animated` + `PanResponder` suffisent pour deux positions.

## Hors périmètre

- Récupération de photos Google Maps / backend photos.
- Persistance du panneau, favoris, édition.
