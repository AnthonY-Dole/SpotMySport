import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MapExplorer } from '@/features/map/MapExplorer';
import { EMPTY_FILTERS } from '@/lib/filters';
import type { SearchFilters } from '@/lib/filters';

function parseCoordinate(value: string | undefined, min: number, max: number): number | undefined {
  if (value === undefined || value.trim() === '') return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return undefined;
  return parsed;
}

function buildInitialFilters(lat: string | undefined, lon: string | undefined): SearchFilters {
  const latitude = parseCoordinate(lat, -90, 90);
  const longitude = parseCoordinate(lon, -180, 180);
  if (latitude !== undefined && longitude !== undefined) {
    return { ...EMPTY_FILTERS, lat: latitude, lon: longitude, radiusKm: 10 };
  }
  return EMPTY_FILTERS;
}

function MapScreen({ initial }: { initial: SearchFilters }) {
  const [filters, setFilters] = useState<SearchFilters>(initial);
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
  const initial = useMemo(() => buildInitialFilters(lat, lon), [lat, lon]);

  return <MapScreen key={`${lat ?? ''}:${lon ?? ''}`} initial={initial} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
