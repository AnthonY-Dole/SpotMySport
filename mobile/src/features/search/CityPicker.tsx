import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useCities } from '@/api/queries';
import type { City } from '@/api/types';
import { Chip } from '@/components/Chip';
import { TextField } from '@/components/TextField';
import { MIN_TOUCH_TARGET } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

type CityPickerProps = {
  filterCityCode?: string;
  onSelect: (city: City | null) => void;
};

export function CityPicker({ filterCityCode, onSelect }: CityPickerProps) {
  const { theme } = useTheme();
  const { colors, spacing, radius, typography } = theme;
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [selected, setSelected] = useState<City | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const citiesQuery = useCities(debounced);
  const suggestions = citiesQuery.data?.items ?? [];
  const activeSelection = selected && filterCityCode === selected.insee_code ? selected : null;

  function handleChange(value: string) {
    setQuery(value);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setDebounced(value.trim()), 300);
  }

  function handleSelect(city: City) {
    setSelected(city);
    setQuery('');
    setDebounced('');
    onSelect(city);
  }

  function handleClear() {
    setSelected(null);
    onSelect(null);
  }

  return (
    <View style={{ gap: spacing.xs }}>
      {activeSelection ? (
        <View style={styles.chipRow}>
          <Chip
            label={`${activeSelection.name} ×`}
            selected
            accessibilityLabel={`Retirer la ville ${activeSelection.name}`}
            onPress={handleClear}
          />
        </View>
      ) : null}
      <TextField
        label="Ville"
        value={query}
        onChangeText={handleChange}
        placeholder="Rechercher une ville"
      />
      {debounced.length >= 2 ? (
        <View
          style={[
            styles.suggestions,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.md,
            },
          ]}
        >
          {citiesQuery.isFetching ? (
            <ActivityIndicator
              accessibilityLabel="Recherche de villes"
              color={colors.primary}
              style={{ padding: spacing.sm }}
            />
          ) : suggestions.length === 0 ? (
            <Text
              style={[
                typography.body,
                { color: colors.textMuted, padding: spacing.md },
              ]}
            >
              Aucune ville trouvée
            </Text>
          ) : (
            suggestions.map((city) => (
              <Pressable
                key={city.insee_code}
                accessibilityRole="button"
                accessibilityLabel={`${city.name}${city.department_name ? `, ${city.department_name}` : ''}`}
                onPress={() => handleSelect(city)}
                style={({ pressed }) => [
                  styles.suggestion,
                  {
                    minHeight: MIN_TOUCH_TARGET,
                    paddingHorizontal: spacing.md,
                    paddingVertical: spacing.sm,
                    borderTopColor: colors.border,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <Text style={[typography.body, { color: colors.text }]}>{city.name}</Text>
                <Text style={[typography.caption, { color: colors.textMuted }]}>
                  {[
                    city.department_name,
                    `${city.place_count} équipement${city.place_count > 1 ? 's' : ''}`,
                  ]
                    .filter((value): value is string => Boolean(value))
                    .join(' · ')}
                </Text>
              </Pressable>
            ))
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  suggestions: { borderWidth: 1, overflow: 'hidden' },
  suggestion: { borderTopWidth: StyleSheet.hairlineWidth },
});
