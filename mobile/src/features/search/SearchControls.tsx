import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Location from 'expo-location';
import type { ComponentProps } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SearchPill } from '@/components/SearchPill';
import type { SearchFilters } from '@/lib/filters';
import { sportLabel } from '@/lib/format';
import { fonts, gradients } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { CityPicker } from '@/features/search/CityPicker';

export type SearchView = 'list' | 'map';

type SearchControlsProps = {
  filters: SearchFilters;
  onChange: (filters: SearchFilters) => void;
  onToggleView: (view: SearchView) => void;
  view: SearchView;
  onOpenFilters: () => void;
  activeFilterCount: number;
};

const RADIUS_CHOICES = [5, 10, 25, 50];

export function SearchControls({
  filters,
  onChange,
  onToggleView,
  view,
  onOpenFilters,
  activeFilterCount,
}: SearchControlsProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();
  const dark = theme.scheme === 'dark';
  const [locating, setLocating] = useState(false);
  const [query, setQuery] = useState(filters.q ?? '');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const filtersRef = useRef(filters);
  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  const changeFilters = useCallback(
    (next: SearchFilters) => {
      filtersRef.current = next;
      onChange(next);
    },
    [onChange],
  );

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  useEffect(() => {
    if (filters.q === undefined && query !== '' && !timerRef.current) setQuery('');
  }, [filters.q, query]);

  const handleQueryChange = useCallback((value: string) => {
    setQuery(value);
    if (timerRef.current) clearTimeout(timerRef.current);
    const trimmed = value.trim();
    if (trimmed === '') {
      timerRef.current = null;
      changeFilters({ ...filtersRef.current, q: undefined });
      return;
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      changeFilters({ ...filtersRef.current, q: trimmed });
    }, 300);
  }, [changeFilters]);

  const handleAroundMe = useCallback(async () => {
    if (locating) return;
    setLocating(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Localisation',
          'Autorisation refusée. Activez la localisation pour rechercher autour de vous.',
        );
        return;
      }
      const position = await Location.getCurrentPositionAsync({});
      onChange({
        ...filters,
        lat: position.coords.latitude,
        lon: position.coords.longitude,
        radiusKm: filters.radiusKm ?? 10,
      });
    } catch {
      Alert.alert('Localisation', 'Localisation indisponible. Réessayez.');
    } finally {
      setLocating(false);
    }
  }, [filters, locating, onChange]);

  const hasLocation = filters.lat !== undefined && filters.lon !== undefined;

  const renderChip = (
    key: string,
    label: string,
    icon: ComponentProps<typeof Ionicons>['name'],
    selected: boolean,
    onPress: () => void,
    accessibilityLabel?: string,
  ) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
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
          style={styles.selectedShadow}
        >
          <View style={[styles.chip, { paddingLeft: 12, paddingRight: 15 }]}>
            <Ionicons name={icon} size={14} color="#FFFFFF" />
            <Text style={[styles.chipText, { color: '#FFFFFF' }]}>{label}</Text>
          </View>
        </LinearGradient>
      ) : (
        <View
          style={[
            styles.chip,
            styles.chipIdle,
            {
              backgroundColor: dark ? colors.surface : 'rgba(255,254,250,0.95)',
              borderColor: dark ? colors.border : 'rgba(255,255,255,0.9)',
            },
          ]}
        >
          <Ionicons name={icon} size={14} color="#26372C" />
          <Text style={[styles.chipText, { color: '#26372C' }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );

  return (
    <View
      style={{
        backgroundColor: colors.background,
        paddingTop: insets.top + 10,
        paddingBottom: 10,
        gap: 10,
      }}
    >
      <View style={[styles.searchRow, { paddingHorizontal: 18 }]}>
        <View style={{ flex: 1 }}>
          <SearchPill
            value={query}
            onChangeText={handleQueryChange}
            placeholder="Rechercher un spot, une ville…"
            accessibilityLabel="Recherche"
            onSubmitEditing={() => {
              if (timerRef.current) clearTimeout(timerRef.current);
              timerRef.current = null;
              changeFilters({ ...filtersRef.current, q: query.trim() || undefined });
            }}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={activeFilterCount > 0 ? `Filtres (${activeFilterCount})` : 'Filtres'}
          onPress={onOpenFilters}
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
          {activeFilterCount > 0 ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{activeFilterCount}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}
      >
        {renderChip('list', 'Liste', 'list-outline', view === 'list', () => onToggleView('list'))}
        {renderChip('map', 'Carte', 'map-outline', view === 'map', () => onToggleView('map'))}
        {renderChip(
          'around',
          locating ? 'Localisation…' : 'Autour',
          'locate-outline',
          false,
          handleAroundMe,
          'Autour de moi',
        )}
        {filters.sport
          ? renderChip(
              'sport',
              `${sportLabel(filters.sport)} ×`,
              'fitness-outline',
              true,
              () => onChange({ ...filters, sport: undefined }),
              `Retirer le sport ${sportLabel(filters.sport)}`,
            )
          : null}
        {hasLocation
          ? RADIUS_CHOICES.map((km) =>
              renderChip(
                `radius-${km}`,
                `${km} km`,
                'navigate-outline',
                filters.radiusKm === km,
                () => onChange({ ...filters, radiusKm: km }),
              ),
            )
          : null}
        {hasLocation
          ? renderChip(
              'clear-distance',
              'Retirer',
              'close-outline',
              false,
              () =>
                onChange({
                  ...filters,
                  lat: undefined,
                  lon: undefined,
                  radiusKm: undefined,
                }),
              'Retirer la distance',
            )
          : null}
      </ScrollView>

      <View style={{ paddingHorizontal: 18 }}>
        <CityPicker
          filterCityCode={filters.cityCode}
          onSelect={(city) => onChange({ ...filters, cityCode: city?.insee_code })}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  searchRow: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
    paddingHorizontal: 13,
  },
  chipIdle: {
    borderWidth: 1,
    shadowColor: '#0F2016',
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  selectedShadow: {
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
});
