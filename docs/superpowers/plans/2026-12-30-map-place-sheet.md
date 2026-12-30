# Map Place Sheet Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remplacer l’aperçu fixe d’un lieu sur la carte par un panneau glissable qui affiche la fiche complète, sans masquer toute la carte, avec navigation vers l’app de cartes par défaut.

**Architecture:** `PlaceSheet` est un composant `Animated` + `PanResponder` monté dans `MapExplorer` quand un lieu est sélectionné. Il charge `PlaceDetail` via `usePlace`, réutilise `PlaceDetailContent` en mode intégré, et envoie un message `focusPlace` à la WebView pour recentrer le marqueur dans la zone carte visible.

**Tech Stack:** Expo SDK 58, React Native Animated/PanResponder, TanStack Query, MapLibre GL JS dans WebView, Jest + React Native Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-30-map-place-sheet-design.md`

## Global Constraints

- Aucune nouvelle dépendance.
- La carte reste visible en haut, en aperçu comme en détail.
- Aucune photo factice : le carrousel ne s’affiche que si `photos` contient au moins une URL.
- Le bouton « Naviguer » ouvre Apple Maps sur iOS, le sélecteur `geo:` sur Android, avec repli Google Maps web.
- Les contrôles interactifs restent accessibles (libellés français, cible tactile ≥ 44 px).

## Review Focus

- Un lieu sans photo n’affiche ni section Photos ni placeholder.
- Un nom avec espaces/apostrophe est correctement encodé dans l’URL de navigation.
- Si l’app de cartes native échoue, le repli Google Maps web est ouvert.
- Une petite fenêtre garde le panneau dans l’écran et laisse une bande de carte visible.
- Le message `focusPlace` est sérialisé avec des coordonnées valides.

---

### Task 1: Navigation vers l’app de cartes

**Files:**
- Create: `mobile/src/lib/directions.ts`
- Test: `mobile/src/lib/__tests__/directions.test.ts`

**Interfaces:**
- Produces: `type DirectionsTarget = { lat: number; lon: number; name: string }`
- Produces: `directionsUrls(target: DirectionsTarget, platform: string): { primary: string; fallback: string }`
- Produces: `openDirections(target: DirectionsTarget, platform?: string): Promise<void>`

- [ ] **Step 1: Write failing tests**

```ts
import { Linking } from 'react-native';
import { directionsUrls, openDirections } from '@/lib/directions';

const target = { lat: 45.764, lon: 4.8357, name: "Stade de l'Est" };

test('builds iOS and Android directions URLs with encoded name', () => {
  expect(directionsUrls(target, 'ios').primary).toBe(
    'http://maps.apple.com/?daddr=45.764,4.8357&q=Stade%20de%20l%27Est',
  );
  expect(directionsUrls(target, 'android').primary).toBe(
    'geo:45.764,4.8357?q=45.764,4.8357(Stade%20de%20l%27Est)',
  );
  expect(directionsUrls(target, 'web').primary).toBe(
    'https://www.google.com/maps/dir/?api=1&destination=45.764,4.8357',
  );
});

test('falls back to Google Maps web when native opening fails', async () => {
  const openURL = jest
    .spyOn(Linking, 'openURL')
    .mockRejectedValueOnce(new Error('no maps app'))
    .mockResolvedValueOnce(undefined);
  await openDirections(target, 'android');
  expect(openURL).toHaveBeenNthCalledWith(1, directionsUrls(target, 'android').primary);
  expect(openURL).toHaveBeenNthCalledWith(2, directionsUrls(target, 'android').fallback);
  openURL.mockRestore();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd mobile && npx jest src/lib/__tests__/directions.test.ts`
Expected: FAIL, module `@/lib/directions` not found.

- [ ] **Step 3: Implement `directions.ts`**

`openDirections` tries `Linking.openURL(primary)` and on rejection opens `fallback`, swallowing the final error. `Platform.OS` is the default `platform`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd mobile && npx jest src/lib/__tests__/directions.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add mobile/src/lib/directions.ts mobile/src/lib/__tests__/directions.test.ts
git commit -m "feat(mobile): open default maps app for directions"
```

---

### Task 2: Fiche intégrée et carrousel de photos optionnel

**Files:**
- Modify: `mobile/src/api/types.ts` (add `photos?: string[]` to `PlaceDetail`)
- Create: `mobile/src/features/places/PhotoCarousel.tsx`
- Modify: `mobile/src/features/places/PlaceDetailContent.tsx`
- Modify: `mobile/src/features/places/__tests__/PlaceDetailContent.test.tsx`

**Interfaces:**
- Consumes: `openDirections(target)` from Task 1.
- Produces: `PlaceDetailContentProps = { place; meta; onClose?; embedded?: boolean }`.
- Produces: `PhotoCarousel({ photos }: { photos: string[] })`.

- [ ] **Step 1: Add failing tests to `PlaceDetailContent.test.tsx`**

Add tests asserting:
- `embedded` still renders the title and sections, and hides the decorative hero (test by passing `embedded` and checking no `hero` needed; simply check title/actions/sources and that close works).
- with `photos: ['https://example.org/a.jpg', 'https://example.org/b.jpg']`, `Photos` and `Photo 1` are rendered;
- without `photos`, `queryByText('Photos')` is null;
- pressing `Naviguer vers ce lieu` calls `Linking.openURL` with the platform URL from `directionsUrls` (import it and use `Platform.OS`).

- [ ] **Step 2: Run test to verify it fails**

Run: `cd mobile && npx jest src/features/places/__tests__/PlaceDetailContent.test.tsx`
Expected: FAIL on missing `Photos`, `embedded` prop and Naviguer behavior.

- [ ] **Step 3: Implement**

- Add `photos?: string[]` to `PlaceDetail` in `api/types.ts`.
- Implement `PhotoCarousel`: horizontal `ScrollView` with `showsHorizontalScrollIndicator={false}`, each image `accessibilityLabel={`Photo ${index + 1}`}`, width `Math.min(width * 0.72, 280)`, height 190, rounded corners, `resizeMode="cover"`.
- In `PlaceDetailContent`: add `embedded = false`; when true skip the decorative hero and the handle, remove negative margin; render `Photos` section after the actions only when `place.photos?.length`; replace `directionsUrl` linking with `openDirections({ lat: place.lat, lon: place.lon, name: place.name })` and label the primary action `Naviguer` / `Naviguer vers ce lieu`.

- [ ] **Step 4: Run test and typecheck**

Run: `cd mobile && npx jest src/features/places/__tests__/PlaceDetailContent.test.tsx && npm run typecheck`
Expected: PASS and no TS errors.

- [ ] **Step 5: Commit**

```bash
git add mobile/src/api/types.ts mobile/src/features/places/PhotoCarousel.tsx mobile/src/features/places/PlaceDetailContent.tsx mobile/src/features/places/__tests__/PlaceDetailContent.test.tsx
git commit -m "feat(mobile): embed place detail and optional photo carousel"
```

---

### Task 3: Panneau glissable sur la carte

**Files:**
- Create: `mobile/src/features/map/sheet-layout.ts`
- Test: `mobile/src/features/map/__tests__/sheet-layout.test.ts`
- Create: `mobile/src/features/map/PlaceSheet.tsx`
- Modify: `mobile/src/features/map/MapExplorer.tsx`

**Interfaces:**
- Produces: `getSheetMetrics(windowHeight: number, topInset: number): { sheetHeight: number; collapsedHeight: number; collapsedOffset: number }`.
- Produces: `PlaceSheet({ placeId, summary, meta, onClose })`, where `summary: MapPlaceProperties`.
- Consumes: `usePlace`, `PlaceDetailContent` (`embedded`), `getSheetMetrics`.

- [ ] **Step 1: Write failing geometry tests**

```ts
import { getSheetMetrics } from '@/features/map/sheet-layout';

test('leaves a map strip visible and puts collapsed sheet at 58%', () => {
  const metrics = getSheetMetrics(850, 47);
  expect(metrics.sheetHeight).toBe(747);
  expect(metrics.collapsedHeight).toBe(493);
  expect(metrics.collapsedOffset).toBe(254);
});

test('keeps sheet usable on a small window', () => {
  const metrics = getSheetMetrics(520, 20);
  expect(metrics.sheetHeight).toBe(444);
  expect(metrics.collapsedHeight).toBe(320);
  expect(metrics.collapsedOffset).toBe(124);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd mobile && npx jest src/features/map/__tests__/sheet-layout.test.ts`
Expected: FAIL, module missing.

- [ ] **Step 3: Implement `sheet-layout.ts` and `PlaceSheet.tsx`**

`getSheetMetrics`: `sheetHeight = Math.min(windowHeight - topInset - 56, windowHeight * 0.9)`; `collapsedHeight = Math.min(sheetHeight, Math.max(320, windowHeight * 0.58))`; `collapsedOffset = sheetHeight - collapsedHeight`.

`PlaceSheet`:
- mounts with `translateY = sheetHeight`, springs to `collapsedOffset`;
- snaps between `0` (expanded) and `collapsedOffset` (collapsed);
- dragging the handle toggles; dragging the collapsed sheet up expands; dragging the collapsed sheet down closes; dragging the expanded handle down collapses; close button animates out then calls `onClose`;
- only scrolls content when expanded;
- loads `usePlace(placeId)`: skeleton with summary while pending, `ErrorState` with retry on failure, `PlaceDetailContent embedded` on success inside a `ScrollView` padded for the tab bar;
- keeps `pointerEvents="box-none"` on the wrapper so the visible map stays interactive.

- [ ] **Step 4: Integrate into `MapExplorer.tsx`**

Remove the fixed preview `Card` and its now-unused imports/state helpers. Render `<PlaceSheet key={selectedFeature.properties.id} ... />` when a place is selected. Reposition the locate button above the collapsed sheet using `getSheetMetrics(useWindowDimensions().height, insets.top)`. Keep close resetting map selection.

- [ ] **Step 5: Run tests and typecheck**

Run: `cd mobile && npx jest src/features/map/__tests__/sheet-layout.test.ts && npm run typecheck`
Expected: PASS and no TS errors.

- [ ] **Step 6: Commit**

```bash
git add mobile/src/features/map/sheet-layout.ts mobile/src/features/map/__tests__/sheet-layout.test.ts mobile/src/features/map/PlaceSheet.tsx mobile/src/features/map/MapExplorer.tsx
git commit -m "feat(mobile): add draggable place sheet on map"
```

---

### Task 4: Recentrer le lieu dans la carte visible

**Files:**
- Modify: `mobile/src/features/map/bridge.ts`
- Modify: `mobile/src/features/map/map-template.html`
- Modify: `mobile/src/features/map/__tests__/bridge.test.ts`
- Modify: `mobile/src/features/map/MapExplorer.tsx`

**Interfaces:**
- Produces: `RnToMapMessage` variant `{ type: 'focusPlace'; lat: number; lon: number }`.
- Consumes: selected `MapPlaceFeature.geometry.coordinates` (`[lon, lat]`).

- [ ] **Step 1: Add failing serialization test**

```ts
it('serializes a focusPlace message', () => {
  expect(JSON.parse(serializeRnMessage({ type: 'focusPlace', lat: 45.7, lon: 4.8 }))).toEqual({
    type: 'focusPlace',
    lat: 45.7,
    lon: 4.8,
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd mobile && npx jest src/features/map/__tests__/bridge.test.ts`
Expected: TypeScript/Jest failure on unknown `focusPlace` variant.

- [ ] **Step 3: Implement**

- Add the variant to `RnToMapMessage`.
- In `MapExplorer.handleMessage` on `placePress`, after finding the feature, send `focusPlace` with its lat/lon.
- In `map-template.html` handle `focusPlace` with `map.easeTo`: center on `[lon, lat]`, zoom `Math.max(map.getZoom(), 14)`, padding top `Math.min(170, Math.round(window.innerHeight * 0.2))`, bottom `Math.round(window.innerHeight * 0.58)`, duration `500`.

- [ ] **Step 4: Run full mobile checks**

Run: `cd mobile && npm test && npm run typecheck && npm run lint`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add mobile/src/features/map/bridge.ts mobile/src/features/map/map-template.html mobile/src/features/map/__tests__/bridge.test.ts mobile/src/features/map/MapExplorer.tsx
git commit -m "feat(mobile): focus selected place above sheet"
```
