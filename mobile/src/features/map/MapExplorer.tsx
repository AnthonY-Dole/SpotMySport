import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { useQuery } from '@tanstack/react-query';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError, fetchJson } from '@/api/client';
import { useMeta } from '@/api/queries';
import type { MapCollection, MapPlaceFeature } from '@/api/types';
import { ErrorState } from '@/components/ErrorState';
import { FilterSheet } from '@/components/FilterSheet';
import { SearchPill } from '@/components/SearchPill';
import { MapWebView } from '@/features/map/MapWebView';
import type { MapHandle } from '@/features/map/MapWebView';
import type { Bbox, MapToRnMessage } from '@/features/map/bridge';
import { PlaceSheet } from '@/features/map/PlaceSheet';
import { getSheetMetrics } from '@/features/map/sheet-layout';
import { activeFilterCount, filtersToParams } from '@/lib/filters';
import type { SearchFilters } from '@/lib/filters';
import { sportShortLabel } from '@/lib/format';
import { sportIcon } from '@/lib/sport-icons';
import { softShadow, subtleShadow } from '@/theme/tokens';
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
}: MapExplorerProps) {
  const { theme } = useTheme();
  const { colors, spacing, radius } = theme;
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const mapRef = useRef<MapHandle>(null);
  const latestDataRef = useRef<MapCollection | null>(null);
  const selectedIdRef = useRef<number | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const filtersRef = useRef(filters);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    filtersRef.current = filters;
    onChangeRef.current = onChange;
  });

  const [mapReady, setMapReady] = useState(false);
  const [camera, setCamera] = useState<Camera | null>(null);
  const [selectedFeature, setSelectedFeature] = useState<MapPlaceFeature | null>(null);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [searchText, setSearchText] = useState(filters.q ?? '');

  function handleSearchText(text: string) {
    setSearchText(text);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    const trimmed = text.trim();
    if (trimmed === '') {
      onChangeRef.current({ ...filtersRef.current, q: undefined });
      return;
    }
    searchTimerRef.current = setTimeout(() => {
      searchTimerRef.current = null;
      onChangeRef.current({ ...filtersRef.current, q: trimmed });
    }, 300);
  }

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
      if (searchTimerRef.current) {
        clearTimeout(searchTimerRef.current);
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
      const enriched: MapCollection = {
        ...data,
        features: data.features.map((feature) =>
          isPlaceFeature(feature)
            ? {
                ...feature,
                properties: {
                  ...feature.properties,
                  sport_label: sportShortLabel(feature.properties.primary_sport),
                },
              }
            : feature,
        ),
      };
      mapRef.current?.send({ type: 'setData', data: enriched });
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
        if (feature) {
          mapRef.current?.send({
            type: 'focusPlace',
            lat: feature.geometry.coordinates[1],
            lon: feature.geometry.coordinates[0],
          });
        }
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

  const activeCount = activeFilterCount(filters);
  const bottomClearance = insets.bottom + 76;
  const sheetMetrics = getSheetMetrics(height, insets.top);
  const locateBottom = selectedFeature
    ? sheetMetrics.collapsedHeight + spacing.sm
    : bottomClearance;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <MapWebView ref={mapRef} onMessage={handleMessage} style={styles.map} />

      <View
        pointerEvents="box-none"
        style={[
          styles.topOverlay,
          {
            paddingTop: insets.top + spacing.sm,
            paddingHorizontal: spacing.md,
            gap: spacing.sm,
          },
        ]}
      >
        {showSearchBar ? (
          <View style={styles.searchRow}>
            <View style={styles.searchPillWrap}>
              <SearchPill
                value={searchText}
                onChangeText={handleSearchText}
                placeholder="Lieu, sport, ville…"
                accessibilityLabel="Recherche"
                right={
                  mapQuery.isFetching ? (
                    <ActivityIndicator
                      accessibilityLabel="Chargement de la carte"
                      color={colors.primary}
                      size="small"
                    />
                  ) : null
                }
              />
            </View>
          </View>
        ) : null}

        {showSportChips || showFilterButton ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {showFilterButton ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={activeCount > 0 ? `Filtres (${activeCount})` : 'Filtres'}
                onPress={() => setFilterSheetOpen(true)}
                style={({ pressed }) => [
                  styles.roundButton,
                  {
                    backgroundColor: activeCount > 0 ? colors.primary : colors.surface,
                    borderColor: activeCount > 0 ? colors.primary : colors.border,
                    borderRadius: radius.full,
                    opacity: pressed ? 0.85 : 1,
                    ...subtleShadow,
                  },
                ]}
              >
                <Ionicons
                  name="options-outline"
                  size={21}
                  color={activeCount > 0 ? colors.onPrimary : colors.text}
                />
                {activeCount > 0 ? (
                  <View
                    style={[
                      styles.badge,
                      { backgroundColor: colors.accent, borderColor: colors.surface },
                    ]}
                  >
                    <Text style={[styles.badgeText, { color: '#FFFFFF' }]}>{activeCount}</Text>
                  </View>
                ) : null}
              </Pressable>
            ) : null}
            {showSportChips ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Tous les sports"
                  accessibilityState={{ selected: filters.sport === undefined }}
                  onPress={() => onChange({ ...filters, sport: undefined })}
                  style={({ pressed }) => [
                    styles.roundButton,
                    {
                      backgroundColor:
                        filters.sport === undefined ? colors.primary : colors.surface,
                      borderColor: filters.sport === undefined ? colors.primary : colors.border,
                      borderRadius: radius.full,
                      opacity: pressed ? 0.85 : 1,
                      ...subtleShadow,
                    },
                  ]}
                >
                  <Ionicons
                    name="apps-outline"
                    size={21}
                    color={filters.sport === undefined ? colors.onPrimary : colors.text}
                  />
                </Pressable>
                {(meta?.sports ?? []).map((sport) => {
                  const selected = filters.sport === sport.key;
                  return (
                    <Pressable
                      key={sport.key}
                      accessibilityRole="button"
                      accessibilityLabel={sport.label}
                      accessibilityState={{ selected }}
                      onPress={() =>
                        onChange({
                          ...filters,
                          sport: selected ? undefined : sport.key,
                        })
                      }
                      style={({ pressed }) => [
                        styles.roundButton,
                        {
                          backgroundColor: selected ? colors.primary : colors.surface,
                          borderColor: selected ? colors.primary : colors.border,
                          borderRadius: radius.full,
                          opacity: pressed ? 0.85 : 1,
                          ...subtleShadow,
                        },
                      ]}
                    >
                      <Ionicons
                        name={sportIcon(sport.key)}
                        size={21}
                        color={selected ? colors.onPrimary : colors.text}
                      />
                    </Pressable>
                  );
                })}
              </>
            ) : null}
          </ScrollView>
        ) : null}

        {mapQuery.isError ? (
          <View
            style={[
              styles.errorBanner,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.lg,
                ...softShadow,
              },
            ]}
          >
            <ErrorState message={errorMessage} onRetry={() => void mapQuery.refetch()} />
          </View>
        ) : null}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Ma position"
        onPress={locate}
        style={({ pressed }) => [
          styles.locateButton,
          {
            bottom: locateBottom,
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: radius.full,
            opacity: pressed ? 0.85 : 1,
            ...softShadow,
          },
        ]}
      >
        <Ionicons name="locate-outline" size={23} color={colors.text} />
      </Pressable>

      {selectedFeature ? (
        <PlaceSheet
          key={selectedFeature.properties.id}
          placeId={selectedFeature.properties.id}
          summary={selectedFeature.properties}
          meta={meta}
          onClose={closePreview}
        />
      ) : null}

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
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchPillWrap: {
    flex: 1,
  },
  roundButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  errorBanner: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  locateButton: {
    position: 'absolute',
    right: 16,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
});
