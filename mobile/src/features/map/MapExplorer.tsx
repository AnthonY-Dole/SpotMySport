import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError, fetchJson } from '@/api/client';
import { useMeta, usePlaceSearch } from '@/api/queries';
import type { MapCollection, MapPlaceFeature } from '@/api/types';
import { ErrorState } from '@/components/ErrorState';
import { FilterSheet } from '@/components/FilterSheet';
import { SearchPill } from '@/components/SearchPill';
import { MapWebView } from '@/features/map/MapWebView';
import type { MapHandle } from '@/features/map/MapWebView';
import type { Bbox, MapToRnMessage } from '@/features/map/bridge';
import { PlaceSheet } from '@/features/map/PlaceSheet';
import { SpotCard } from '@/features/map/SpotCard';
import { PlaceSuggestions } from '@/features/search/PlaceSuggestions';
import type { SuggestionPlace } from '@/features/search/PlaceSuggestions';
import {
  activeFilterCount,
  filtersForMapSuggestions,
  filtersToMapParams,
  filtersToParams,
  filtersWithoutQuery,
} from '@/lib/filters';
import type { SearchFilters } from '@/lib/filters';
import { sportShortLabel } from '@/lib/format';
import { sportIcon } from '@/lib/sport-icons';
import { fonts, gradients, softShadow, subtleShadow } from '@/theme/tokens';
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
  const { theme, toggle } = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const mapRef = useRef<MapHandle>(null);
  const latestDataRef = useRef<MapCollection | null>(null);
  const selectedIdRef = useRef<number | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const filtersRef = useRef(filters);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    filtersRef.current = filters;
    onChangeRef.current = onChange;
  });

  const [mapReady, setMapReady] = useState(false);
  const [camera, setCamera] = useState<Camera | null>(null);
  const [selectedFeature, setSelectedFeature] = useState<MapPlaceFeature | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [searchText, setSearchText] = useState(filters.q ?? '');
  const [searchFocused, setSearchFocused] = useState(false);

  const trimmedSearch = searchText.trim();
  const panelOpen = showSearchBar && searchFocused;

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

  function applySearch(text: string) {
    const trimmed = text.trim();
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    setSearchFocused(false);
    Keyboard.dismiss();
    onChangeRef.current({ ...filtersRef.current, q: trimmed || undefined });
  }

  const metaQuery = useMeta();
  const meta = metaQuery.data;

  const params = useMemo(
    () =>
      filtersToMapParams(
        filters,
        camera ? { bbox: camera.bbox.join(','), zoom: camera.zoom } : undefined,
      ),
    [filters, camera],
  );

  const mapQuery = useQuery({
    queryKey: ['map', params],
    enabled: camera !== null && !panelOpen,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    queryFn: ({ signal }) => fetchJson<MapCollection>('/places/map', params, { signal }),
  });

  const visibleTotal = useMemo(
    () =>
      mapQuery.data?.features.reduce(
        (total, feature) => total + (isPlaceFeature(feature) ? 1 : feature.properties.count),
        0,
      ) ?? 0,
    [mapQuery.data],
  );

  const activeSuggestionFilters = filtersForMapSuggestions(
    filters,
    camera?.bbox ?? null,
    trimmedSearch,
  );
  const suggestionQuery = usePlaceSearch(
    { ...activeSuggestionFilters, q: trimmedSearch || undefined },
    panelOpen && trimmedSearch.length >= 2,
  );
  const nearbyQuery = usePlaceSearch(
    { ...activeSuggestionFilters, q: undefined },
    panelOpen && trimmedSearch.length < 2,
  );

  useEffect(() => {
    return () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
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
        setDetailOpen(false);
        mapRef.current?.send({ type: 'setSelected', id: null });
      }
    }
  }, [mapQuery.data, mapReady]);

  useEffect(() => {
    if (!mapReady) return;
    if (filters.lat === undefined || filters.lon === undefined) return;
    mapRef.current?.send({ type: 'setUserLocation', lat: filters.lat, lon: filters.lon });
    mapRef.current?.send({ type: 'flyTo', lat: filters.lat, lon: filters.lon, zoom: 14 });
  }, [mapReady, filters.lat, filters.lon]);

  const handleMessage = useCallback((message: MapToRnMessage) => {
    switch (message.type) {
      case 'ready': {
        setMapReady(true);
        break;
      }
      case 'idle': {
        if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
        const nextCamera: Camera = { bbox: message.bbox, zoom: message.zoom };
        idleTimerRef.current = setTimeout(() => {
          idleTimerRef.current = null;
          setCamera((current) => {
            if (
              current &&
              current.zoom === nextCamera.zoom &&
              current.bbox.every((value, index) => value === nextCamera.bbox[index])
            ) {
              return current;
            }
            return nextCamera;
          });
        }, 200);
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
        setDetailOpen(false);
        setSearchFocused(false);
        Keyboard.dismiss();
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
    setDetailOpen(false);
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
      onChangeRef.current({
        ...filtersRef.current,
        lat: latitude,
        lon: longitude,
        radiusKm: filtersRef.current.radiusKm ?? 10,
      });
    } catch {
      Alert.alert('Localisation', 'Localisation indisponible. Réessayez.');
    }
  }, []);

  const errorMessage =
    mapQuery.error instanceof ApiError
      ? mapQuery.error.message
      : "Impossible de charger les équipements de la zone.";

  const activeCount = activeFilterCount(filters);
  const resultCount = mapQuery.data ? (mapQuery.data.total ?? visibleTotal) : undefined;

  const usingQuery = trimmedSearch.length >= 2;
  const activeSuggestionQuery = usingQuery ? suggestionQuery : nearbyQuery;
  const suggestionPlaces: SuggestionPlace[] = activeSuggestionQuery.data?.pages[0]?.items ?? [];
  const suggestionTotal = activeSuggestionQuery.data?.pages[0]?.total ?? 0;
  const suggestionLoading = activeSuggestionQuery.isFetching && !activeSuggestionQuery.data;

  const selectSuggestion = (place: SuggestionPlace) => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    setSearchText('');
    setSearchFocused(false);
    Keyboard.dismiss();
    onChangeRef.current(filtersWithoutQuery(filtersRef.current));
    mapRef.current?.send({ type: 'flyTo', lat: place.lat, lon: place.lon, zoom: 15 });
  };

  const seeAllSuggestions = () => {
    setSearchFocused(false);
    Keyboard.dismiss();
    router.push({
      pathname: '/search',
      params: {
        ...filtersToParams({
          ...activeSuggestionFilters,
          q: trimmedSearch || undefined,
        }),
        ...(activeSuggestionFilters.accessFree === undefined ? { access_free: 'all' } : {}),
        from_map: '1',
      },
    });
  };

  const tabbarBottom = Math.max(insets.bottom, 22);
  const cardBottom = tabbarBottom + 64 + 14;
  const attributionBottom = selectedFeature ? cardBottom + 112 + 10 : cardBottom;

  const renderChipContent = (
    label: string,
    icon: React.ComponentProps<typeof Ionicons>['name'],
    selected: boolean,
    dark = false,
  ) => (
    <View
      style={[
        styles.chip,
        selected
          ? { paddingLeft: 12, paddingRight: 15 }
          : [
              styles.chipIdle,
              {
                backgroundColor: dark ? colors.surface : 'rgba(255,254,250,0.95)',
                borderColor: dark ? colors.border : 'rgba(255,255,255,0.9)',
                paddingHorizontal: 13,
              },
            ],
      ]}
    >
      <Ionicons name={icon} size={14} color={selected ? '#FFFFFF' : '#26372C'} />
      <Text style={[styles.chipText, { color: selected ? '#FFFFFF' : '#26372C' }]}>
        {label}
      </Text>
    </View>
  );

  const renderSportChip = (
    label: string,
    icon: React.ComponentProps<typeof Ionicons>['name'],
    selected: boolean,
    onPress: () => void,
    accessibilityLabel: string,
  ) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={{ top: 3, bottom: 3 }}
      style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
    >
      {selected ? (
        <LinearGradient
          colors={gradients.forest}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.selectedChipShadow}
        >
          {renderChipContent(label, icon, true)}
        </LinearGradient>
      ) : (
        renderChipContent(label, icon, false, theme.scheme === 'dark')
      )}
    </Pressable>
  );

  const showTopOverlay = showSearchBar || showSportChips || showFilterButton;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <MapWebView ref={mapRef} onMessage={handleMessage} style={styles.map} />

      {showTopOverlay ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.topOverlay,
            {
              paddingTop: insets.top + 10,
              paddingHorizontal: 18,
              gap: 10,
            },
          ]}
        >
          {showSearchBar ? (
            <View style={styles.searchRow}>
              <View style={styles.searchPillWrap}>
                <SearchPill
                  value={searchText}
                  onChangeText={handleSearchText}
                  onFocus={() => {
                    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
                    setSearchFocused(true);
                  }}
                  onBlur={() => {
                    blurTimerRef.current = setTimeout(() => setSearchFocused(false), 180);
                  }}
                  onSubmitEditing={() => applySearch(searchText)}
                  placeholder="Rechercher un spot, une ville…"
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
              {showFilterButton && !panelOpen ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={activeCount > 0 ? `Filtres (${activeCount})` : 'Filtres'}
                  onPress={() => {
                    setSearchFocused(false);
                    Keyboard.dismiss();
                    setFilterSheetOpen(true);
                  }}
                  style={({ pressed }) => [styles.filterFab, { opacity: pressed ? 0.85 : 1 }]}
                >
                  <LinearGradient
                    colors={gradients.filter}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.filterFabGradient}
                  >
                    <Ionicons name="options-outline" size={22} color="#FFFFFF" />
                  </LinearGradient>
                  {activeCount > 0 ? (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{activeCount}</Text>
                    </View>
                  ) : null}
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {panelOpen ? (
            <PlaceSuggestions
              kicker={trimmedSearch.length >= 2 ? 'Suggestions' : 'À proximité'}
              places={suggestionPlaces}
              total={suggestionTotal}
              loading={suggestionLoading}
              query={trimmedSearch || undefined}
              onSelect={selectSuggestion}
              onSeeAll={seeAllSuggestions}
            />
          ) : null}

          {!panelOpen && (showSportChips || showFilterButton) ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              style={styles.chipsScroll}
              contentContainerStyle={styles.chipsRow}
            >
              {showSportChips ? (
                <>
                  {renderSportChip(
                    'Tous',
                    'apps-outline',
                    filters.sport === undefined,
                    () => onChange({ ...filters, sport: undefined }),
                    'Tous les sports',
                  )}
                  {(meta?.sports ?? []).map((sport) => {
                    const selected = filters.sport === sport.key;
                    return renderSportChip(
                      sport.label,
                      sportIcon(sport.key),
                      selected,
                      () => onChange({ ...filters, sport: selected ? undefined : sport.key }),
                      sport.label,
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
                  ...softShadow,
                },
              ]}
            >
              <ErrorState message={errorMessage} onRetry={() => void mapQuery.refetch()} />
            </View>
          ) : null}
        </View>
      ) : null}

      {showSearchBar && !panelOpen ? (
        <View
          pointerEvents="box-none"
          style={[styles.mapTools, { top: insets.top + 206 }]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Changer le fond de carte"
            onPress={toggle}
            style={({ pressed }) => [
              styles.tool,
              {
                backgroundColor: theme.scheme === 'dark' ? colors.surface : 'rgba(255,254,250,0.95)',
                borderColor: theme.scheme === 'dark' ? colors.border : 'rgba(255,255,255,0.9)',
                opacity: pressed ? 0.82 : 1,
                ...subtleShadow,
              },
            ]}
          >
            <Ionicons name="layers-outline" size={18} color="#2A3B30" />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Informations sur l'application"
            onPress={() => router.push('/sources')}
            style={({ pressed }) => [
              styles.tool,
              {
                backgroundColor: theme.scheme === 'dark' ? colors.surface : 'rgba(255,254,250,0.95)',
                borderColor: theme.scheme === 'dark' ? colors.border : 'rgba(255,255,255,0.9)',
                opacity: pressed ? 0.82 : 1,
                ...subtleShadow,
              },
            ]}
          >
            <Ionicons name="information-circle-outline" size={19} color="#2A3B30" />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ma position"
            onPress={locate}
            style={({ pressed }) => [styles.toolShadow, { opacity: pressed ? 0.85 : 1 }]}
          >
            <LinearGradient
              colors={gradients.forest}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.tool}
            >
              <Ionicons name="locate-outline" size={18} color="#FFFFFF" />
            </LinearGradient>
          </Pressable>
        </View>
      ) : null}

      {!detailOpen ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="© OpenStreetMap contributors"
          onPress={() => {
            Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => undefined);
          }}
          style={[styles.attribution, { bottom: attributionBottom }]}
        >
          <Text style={styles.attributionText}>© OpenStreetMap contributors</Text>
        </Pressable>
      ) : null}

      {selectedFeature && !detailOpen ? (
        <View style={[styles.cardWrap, { bottom: cardBottom }]} pointerEvents="box-none">
          <SpotCard
            place={selectedFeature.properties}
            onOpen={() => setDetailOpen(true)}
          />
        </View>
      ) : null}

      {selectedFeature && detailOpen ? (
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
        resultCount={resultCount}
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
    zIndex: 10,
  },
  searchRow: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchPillWrap: {
    flex: 1,
  },
  filterFab: {
    width: 52,
    height: 52,
    borderRadius: 18,
  },
  filterFabGradient: {
    flex: 1,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F2016',
    shadowOpacity: 0.28,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 9,
  },
  badge: {
    position: 'absolute',
    top: -5,
    right: -5,
    minWidth: 19,
    height: 19,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#F6F3EC',
    backgroundColor: '#DD7037',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#FFFFFF',
    fontFamily: fonts.extrabold,
    fontSize: 9,
    lineHeight: 11,
  },
  chipsScroll: {
    marginHorizontal: -18,
  },
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 2,
  },
  chip: {
    height: 38,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipIdle: {
    borderWidth: 1,
    shadowColor: '#0F2016',
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  selectedChipShadow: {
    borderRadius: 999,
    shadowColor: '#1B4331',
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  chipText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    letterSpacing: -0.1,
  },
  mapTools: {
    position: 'absolute',
    right: 18,
    gap: 8,
    zIndex: 5,
  },
  tool: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolShadow: {
    borderRadius: 20,
    shadowColor: '#0F2016',
    shadowOpacity: 0.24,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 7 },
    elevation: 8,
  },
  errorBanner: {
    borderWidth: 1,
    borderRadius: 26,
    overflow: 'hidden',
  },
  attribution: {
    position: 'absolute',
    right: 18,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(253,252,247,0.88)',
    zIndex: 4,
  },
  attributionText: {
    fontFamily: fonts.semibold,
    fontSize: 8.5,
    color: '#647168',
  },
  cardWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 20,
  },
});
