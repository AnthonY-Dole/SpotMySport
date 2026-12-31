import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useCities } from '@/api/queries';
import type { City } from '@/api/types';
import { SearchPill } from '@/components/SearchPill';
import { fonts, subtleShadow } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

type CityPickerProps = {
  filterCityCode?: string;
  onSelect: (city: City | null) => void;
};

export function CityPicker({ filterCityCode, onSelect }: CityPickerProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [selected, setSelected] = useState<City | null>(null);
  const [open, setOpen] = useState(false);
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
    setOpen(false);
    onSelect(city);
  }

  function handleClear() {
    setSelected(null);
    onSelect(null);
  }

  if (!open) {
    return (
      <View style={styles.chipRow}>
        {activeSelection ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Retirer la ville ${activeSelection.name}`}
              onPress={handleClear}
              hitSlop={{ top: 3, bottom: 3 }}
              style={({ pressed }) => [
                styles.cityChip,
                { backgroundColor: '#1F4937', borderColor: '#1F4937', opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <Ionicons name="location-outline" size={14} color="#FFFFFF" />
              <Text style={[styles.cityChipText, { color: '#FFFFFF' }]}>
                {activeSelection.name}
              </Text>
              <Ionicons name="close" size={13} color="#FFFFFF" />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Changer de ville"
              onPress={() => setOpen(true)}
              hitSlop={{ top: 3, bottom: 3 }}
              style={({ pressed }) => [
                styles.cityChip,
                {
                  backgroundColor: theme.scheme === 'dark' ? colors.surface : 'rgba(255,254,250,0.95)',
                  borderColor: colors.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <Text style={[styles.cityChipText, { color: '#26372C' }]}>Changer</Text>
            </Pressable>
          </>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Rechercher une ville"
            onPress={() => setOpen(true)}
            hitSlop={{ top: 3, bottom: 3 }}
            style={({ pressed }) => [
              styles.cityChip,
              {
                backgroundColor: theme.scheme === 'dark' ? colors.surface : 'rgba(255,254,250,0.95)',
                borderColor: theme.scheme === 'dark' ? colors.border : 'rgba(255,255,255,0.9)',
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <Ionicons name="location-outline" size={14} color="#26372C" />
            <Text style={[styles.cityChipText, { color: '#26372C' }]}>Ville</Text>
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <View style={{ gap: 8 }}>
      <SearchPill
        icon="location-outline"
        value={query}
        onChangeText={handleChange}
        placeholder="Rechercher une ville"
        accessibilityLabel="Ville"
        autoFocus
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fermer la recherche de ville"
            onPress={() => {
              setOpen(false);
              setQuery('');
              setDebounced('');
            }}
            hitSlop={8}
          >
            <Ionicons name="close" size={18} color="#6A766E" />
          </Pressable>
        }
      />
      {debounced.length >= 2 ? (
        <View
          style={[
            styles.suggestions,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          {citiesQuery.isFetching ? (
            <ActivityIndicator
              accessibilityLabel="Recherche de villes"
              color={colors.primary}
              style={{ padding: 10 }}
            />
          ) : suggestions.length === 0 ? (
            <Text style={styles.emptyText}>Aucune ville trouvée</Text>
          ) : (
            suggestions.map((city) => (
              <Pressable
                key={city.insee_code}
                accessibilityRole="button"
                accessibilityLabel={`${city.name}${city.department_name ? `, ${city.department_name}` : ''}`}
                onPress={() => handleSelect(city)}
                style={({ pressed }) => [styles.suggestion, { opacity: pressed ? 0.78 : 1 }]}
              >
                <Text style={[styles.suggestionTitle, { color: colors.text }]}>{city.name}</Text>
                <Text style={styles.suggestionSub}>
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
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cityChip: {
    height: 38,
    paddingHorizontal: 13,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    ...subtleShadow,
  },
  cityChipText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    letterSpacing: -0.1,
  },
  suggestions: {
    borderWidth: 1,
    borderRadius: 20,
    overflow: 'hidden',
    ...subtleShadow,
  },
  suggestion: {
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 9,
    justifyContent: 'center',
  },
  suggestionTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 13,
  },
  suggestionSub: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 10.5,
    color: '#7A847C',
  },
  emptyText: {
    padding: 12,
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: '#7A847C',
  },
});
