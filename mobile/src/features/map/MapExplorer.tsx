import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { useQuery } from '@tanstack/react-query';

import { ApiError, fetchJson } from '@/api/client';
import { useMeta } from '@/api/queries';
import type { MapCollection, MapPlaceFeature } from '@/api/types';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { ErrorState } from '@/components/ErrorState';
import { FilterSheet } from '@/components/FilterSheet';
import { TextField } from '@/components/TextField';
import { MapWebView } from '@/features/map/MapWebView';
import type { MapHandle } from '@/features/map/MapWebView';
import type { Bbox, MapToRnMessage } from '@/features/map/bridge';
import { activeFilterCount, filtersToParams } from '@/lib/filters';
import type { SearchFilters } from '@/lib/filters';
import { formatAccessFree, formatNature, sportLabel } from '@/lib/format';
import { sportColors } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

type Camera = { bbox: Bbox; zoom: number };

type MapExplorerProps = {
  filters: SearchFilters;
  onChange: (filters: SearchFilters) => void;
  showSearchBar?: boolean;
  showSportChips?: boolean;
  showFilterButton?: boolean;
  showLegend?: boolean;
};

function isPlaceFeature(feature: { properties: { kind: string } }): feature is MapPlaceFeature {
  return feature.properties.kind === 'place';
}

export function MapExplorer({
  filters,
  onChange,
  showSearchBar = true,
  showSportChips = true,
  showFilterButton = true,
  showLegend = true,
}: MapExplorerProps) {
  const { theme } = useTheme();
  const { colors, spacing, radius, typography } = theme;
  const router = useRouter();
  const mapRef = useRef<MapHandle>(null);
  const latestDataRef = useRef<MapCollection | null>(null);
  const selectedIdRef = useRef<number | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [camera, setCamera] = useState<Camera | null>(null);
  const [selectedFeature, setSelectedFeature] = useState<MapPlaceFeature | null>(null);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [legendVisible, setLegendVisible] = useState(true);

  const metaQuery = useMeta();
  const meta = metaQuery.data;

  const params = useMemo(
    () =>
      filtersToParams(
        filters,
        camera ? { bbox: camera.bbox.join(','), zoom: camera.zoom } : undefined,
      ),
    [filters, camera],
  );

  const mapQuery = useQuery({
    queryKey: ['map', params],
    enabled: camera !== null,
    queryFn: ({ signal }) => fetchJson<MapCollection>('/places/map', params, { signal }),
  });

  useEffect(() => {
    return () => {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!mapReady) return;
    mapRef.current?.send({ type: 'setStyle', scheme: theme.scheme });
  }, [mapReady, theme.scheme]);

  useEffect(() => {
    const data = mapQuery.data;
    if (!data) return;
    latestDataRef.current = data;
    if (mapReady) {
      mapRef.current?.send({ type: 'setData', data });
    }
    const selectedId = selectedIdRef.current;
    if (selectedId !== null) {
      const refreshed = data.features.find(
        (feature): feature is MapPlaceFeature =>
          isPlaceFeature(feature) && feature.properties.id === selectedId,
      );
      if (refreshed) {
        setSelectedFeature(refreshed);
      } else {
        selectedIdRef.current = null;
        setSelectedFeature(null);
        mapRef.current?.send({ type: 'setSelected', id: null });
      }
    }
  }, [mapQuery.data, mapReady]);

  useEffect(() => {
    if (!mapReady) return;
    if (filters.lat === undefined || filters.lon === undefined) return;
    mapRef.current?.send({ type: 'setUserLocation', lat: filters.lat, lon: filters.lon });
    mapRef.current?.send({ type: 'flyTo', lat: filters.lat, lon: filters.lon, zoom: 14 });
  }, [mapReady, theme.scheme, filters.lat, filters.lon]);

  const handleMessage = useCallback((message: MapToRnMessage) => {
    switch (message.type) {
      case 'ready': {
        setMapReady(true);
        break;
      }
      case 'idle': {
        if (idleTimerRef.current) {
          clearTimeout(idleTimerRef.current);
        }
        const nextCamera: Camera = { bbox: message.bbox, zoom: message.zoom };
        idleTimerRef.current = setTimeout(() => {
          idleTimerRef.current = null;
          setCamera(nextCamera);
        }, 250);
        break;
      }
      case 'placePress': {
        const data = latestDataRef.current;
        const feature = data?.features.find(
          (item): item is MapPlaceFeature =>
            isPlaceFeature(item) && item.properties.id === message.id,
        );
        selectedIdRef.current = message.id;
        setSelectedFeature(feature ?? null);
        mapRef.current?.send({ type: 'setSelected', id: message.id });
        break;
      }
      case 'clusterPress': {
        break;
      }
    }
  }, []);

  const closePreview = useCallback(() => {
    selectedIdRef.current = null;
    setSelectedFeature(null);
    mapRef.current?.send({ type: 'setSelected', id: null });
  }, []);

  const locate = useCallback(async () => {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        Alert.alert('Localisation', 'Localisation refusée. La carte reste centrée sur la France.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const { latitude, longitude } = position.coords;
      mapRef.current?.send({ type: 'setUserLocation', lat: latitude, lon: longitude });
      mapRef.current?.send({ type: 'flyTo', lat: latitude, lon: longitude, zoom: 14 });
    } catch {
      Alert.alert('Localisation', 'Localisation indisponible. Réessayez.');
    }
  }, []);

  const errorMessage =
    mapQuery.error instanceof ApiError
      ? mapQuery.error.message
      : "Impossible de charger les équipements de la zone.";

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <MapWebView ref={mapRef} onMessage={handleMessage} style={styles.map} />

      <View
        pointerEvents="box-none"
        style={[styles.topOverlay, { padding: spacing.md, gap: spacing.sm }]}
      >
        {showSearchBar ? (
          <View
            style={[
              styles.searchBox,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.md,
                padding: spacing.sm,
              },
            ]}
          >
            <TextField
              label="Recherche"
              placeholder="Nom, ville, sport…"
              value={filters.q ?? ''}
              onChangeText={(text) => onChange({ ...filters, q: text === '' ? undefined : text })}
            />
          </View>
        ) : null}

        <View style={styles.row}>
          {showFilterButton ? (
            <Button
              label={
                activeFilterCount(filters) > 0
                  ? `Filtres (${activeFilterCount(filters)})`
                  : 'Filtres'
              }
              variant="secondary"
              onPress={() => setFilterSheetOpen(true)}
            />
          ) : null}
          <Button label="Ma position" variant="secondary" onPress={locate} />
          {mapQuery.isFetching ? (
            <ActivityIndicator accessibilityLabel="Chargement de la carte" color={colors.primary} />
          ) : null}
        </View>

        {showSportChips ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {(meta?.sports ?? []).map((sport) => (
              <Chip
                key={sport.key}
                label={sport.label}
                color={sportColors[sport.key]}
                selected={filters.sport === sport.key}
                onPress={() =>
                  onChange({
                    ...filters,
                    sport: filters.sport === sport.key ? undefined : sport.key,
                  })
                }
              />
            ))}
          </ScrollView>
        ) : null}

        {mapQuery.isError ? (
          <View
            style={[
              styles.errorBanner,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.md,
              },
            ]}
          >
            <ErrorState message={errorMessage} onRetry={() => void mapQuery.refetch()} />
          </View>
        ) : null}
      </View>

      <View
        pointerEvents="box-none"
        style={[styles.bottomOverlay, { padding: spacing.md, gap: spacing.sm }]}
      >
        {selectedFeature ? (
          <Card style={{ gap: spacing.xs }}>
            <View style={styles.previewHeader}>
              <Text style={[typography.subtitle, { color: colors.text, flex: 1 }]}>
                {selectedFeature.properties.name}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Fermer l'aperçu"
                onPress={closePreview}
                hitSlop={12}
                style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={[typography.subtitle, { color: colors.textMuted }]}>×</Text>
              </Pressable>
            </View>
            <Text style={[typography.body, { color: colors.textMuted }]}>
              {sportLabel(selectedFeature.properties.primary_sport)}
              {selectedFeature.properties.type_famille
                ? ` · ${selectedFeature.properties.type_famille}`
                : ''}
              {selectedFeature.properties.city_name
                ? ` · ${selectedFeature.properties.city_name}`
                : ''}
            </Text>
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              {[
                formatNature(selectedFeature.properties.nature),
                formatAccessFree(selectedFeature.properties.access_free),
              ]
                .filter((value): value is string => Boolean(value))
                .join(' · ')}
            </Text>
            <Button
              label="Voir la fiche"
              onPress={() => router.push(`/place/${selectedFeature.properties.id}`)}
            />
          </Card>
        ) : null}

        {showLegend && legendVisible && meta && meta.sports.length > 0 ? (
          <View
            style={[
              styles.legend,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.md,
                padding: spacing.sm,
              },
            ]}
          >
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              {meta.sports.map((sport) => (
                <View key={sport.key} style={styles.legendItem}>
                  <View
                    style={[
                      styles.legendDot,
                      { backgroundColor: sportColors[sport.key] ?? sportColors.autre },
                    ]}
                  />
                  <Text style={[typography.caption, { color: colors.text }]}>{sport.label}</Text>
                </View>
              ))}
            </ScrollView>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Masquer la légende"
              onPress={() => setLegendVisible(false)}
              hitSlop={12}
              style={styles.legendClose}
            >
              <Text style={[typography.caption, { color: colors.textMuted }]}>Masquer</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <FilterSheet
        visible={filterSheetOpen}
        filters={filters}
        meta={meta}
        onApply={(next) => {
          onChange(next);
          setFilterSheetOpen(false);
        }}
        onClose={() => setFilterSheetOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  map: {
    flex: 1,
  },
  topOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  bottomOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  searchBox: {
    borderWidth: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  errorBanner: {
    borderWidth: 1,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    gap: 8,
    maxHeight: 64,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendClose: {
    minHeight: 44,
    justifyContent: 'center',
  },
});
