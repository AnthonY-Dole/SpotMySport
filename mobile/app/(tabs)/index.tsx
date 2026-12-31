import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { MapExplorer } from '@/features/map/MapExplorer';
import {
  useDefaultFilters,
  useDefaultSyncedFilters,
} from '@/features/filters/DefaultFiltersProvider';
import type { SearchFilters } from '@/lib/filters';

function parseCoordinate(value: string | undefined, min: number, max: number): number | undefined {
  if (value === undefined || value.trim() === '') return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return undefined;
  return parsed;
}

function buildInitialFilters(lat: string | undefined, lon: string | undefined, defaults: SearchFilters): SearchFilters {
  const latitude = parseCoordinate(lat, -90, 90);
  const longitude = parseCoordinate(lon, -180, 180);
  if (latitude !== undefined && longitude !== undefined) {
    return { ...defaults, lat: latitude, lon: longitude, radiusKm: defaults.radiusKm ?? 10 };
  }
  return defaults;
}

function MapScreen({ initial }: { initial: SearchFilters }) {
  const [filters, setFilters] = useDefaultSyncedFilters(initial);
  return (
    <View style={styles.flex}>
      <MapExplorer filters={filters} onChange={setFilters} />
    </View>
  );
}

export default function MapTab() {
  const params = useLocalSearchParams<{ lat?: string; lon?: string }>();
  const lat = params.lat;
  const lon = params.lon;
  const { defaults } = useDefaultFilters();
  const initial = useMemo(() => buildInitialFilters(lat, lon, defaults), [lat, lon, defaults]);

  return <MapScreen key={`${lat ?? ''}:${lon ?? ''}`} initial={initial} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
