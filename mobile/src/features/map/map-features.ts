import type {
  MapFeature,
  MapPlaceFeature,
  MapPlaceProperties,
  MapTrailFeature,
} from '@/api/types';

export function countVisiblePlaces(features: MapFeature[]): number {
  return features.reduce((total, feature) => {
    if (feature.properties.kind === 'trail') return total;
    return total + (feature.properties.kind === 'cluster' ? feature.properties.count : 1);
  }, 0);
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
