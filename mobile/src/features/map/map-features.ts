import type { MapFeature } from '@/api/types';

export function countVisiblePlaces(features: MapFeature[]): number {
  return features.reduce((total, feature) => {
    if (feature.properties.kind === 'trail') return total;
    return total + (feature.properties.kind === 'cluster' ? feature.properties.count : 1);
  }, 0);
}
