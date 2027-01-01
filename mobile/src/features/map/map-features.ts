import type {
  MapFeature,
  MapPlaceFeature,
  MapPlaceProperties,
  MapTrailFeature,
} from '@/api/types';

export function countVisiblePlaces(features: MapFeature[]): number {
  let total = 0;
  const ids = new Set<number>();
  for (const feature of features) {
    if (feature.properties.kind === 'cluster') {
      total += feature.properties.count;
    } else {
      ids.add(feature.properties.id);
    }
  }
  return total + ids.size;
}

export function findPlaceProperties(
  features: MapFeature[],
  id: number,
): MapPlaceProperties | null {
  const place = features.find(
    (feature): feature is MapPlaceFeature =>
      feature.properties.kind === 'place' && feature.properties.id === id,
  );
  if (place) return place.properties;
  const trail = features.find(
    (feature): feature is MapTrailFeature =>
      feature.properties.kind === 'trail' && feature.properties.id === id,
  );
  return trail ? { ...trail.properties, kind: 'place' } : null;
}
