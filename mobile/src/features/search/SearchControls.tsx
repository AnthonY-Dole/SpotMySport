import { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import * as Location from 'expo-location';

import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { TextField } from '@/components/TextField';
import type { SearchFilters } from '@/lib/filters';
import { sportLabel } from '@/lib/format';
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
  const { colors, spacing } = theme;
  const [locating, setLocating] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const filtersRef = useRef(filters);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    filtersRef.current = filters;
    onChangeRef.current = onChange;
  });

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  function handleQueryChange(value: string) {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      const trimmed = value.trim();
      onChangeRef.current({
        ...filtersRef.current,
        q: trimmed === '' ? undefined : trimmed,
      });
    }, 300);
  }

  async function handleAroundMe() {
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
      onChangeRef.current({
        ...filtersRef.current,
        lat: position.coords.latitude,
        lon: position.coords.longitude,
        radiusKm: filtersRef.current.radiusKm ?? 10,
      });
    } catch {
      Alert.alert('Localisation', 'Localisation indisponible. Réessayez.');
    } finally {
      setLocating(false);
    }
  }

  const hasLocation = filters.lat !== undefined && filters.lon !== undefined;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderBottomColor: colors.border,
          padding: spacing.md,
          gap: spacing.sm,
        },
      ]}
    >
      <TextField
        label="Recherche"
        value={filters.q ?? ''}
        onChangeText={handleQueryChange}
        placeholder="Nom, ville, adresse"
      />

      <CityPicker
        filterCityCode={filters.cityCode}
        onSelect={(city) =>
          onChange({ ...filtersRef.current, cityCode: city?.insee_code })
        }
      />

      {filters.sport ? (
        <View style={styles.row}>
          <Chip
            label={`${sportLabel(filters.sport)} ×`}
            selected
            accessibilityLabel={`Retirer le sport ${sportLabel(filters.sport)}`}
            onPress={() => onChange({ ...filtersRef.current, sport: undefined })}
          />
        </View>
      ) : null}

      <View style={styles.row}>
        <Button
          label={locating ? 'Localisation…' : 'Autour de moi'}
          variant="secondary"
          disabled={locating}
          onPress={handleAroundMe}
        />
        <Button
          label={activeFilterCount > 0 ? `Filtres (${activeFilterCount})` : 'Filtres'}
          variant="secondary"
          onPress={onOpenFilters}
        />
        <Chip label="Liste" selected={view === 'list'} onPress={() => onToggleView('list')} />
        <Chip label="Carte" selected={view === 'map'} onPress={() => onToggleView('map')} />
      </View>

      {hasLocation ? (
        <View style={styles.radiusBlock}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.row}
          >
            {RADIUS_CHOICES.map((km) => (
              <Chip
                key={km}
                label={`${km} km`}
                selected={filters.radiusKm === km}
                onPress={() => onChange({ ...filtersRef.current, radiusKm: km })}
              />
            ))}
            <Chip
              label="Retirer la distance"
              onPress={() =>
                onChange({
                  ...filtersRef.current,
                  lat: undefined,
                  lon: undefined,
                  radiusKm: undefined,
                })
              }
            />
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { borderBottomWidth: 1 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  radiusBlock: { gap: 4 },
});
