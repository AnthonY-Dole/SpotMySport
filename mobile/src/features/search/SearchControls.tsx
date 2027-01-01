import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SearchPill } from '@/components/SearchPill';
import type { SearchFilters } from '@/lib/filters';
import { gradients } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

type SearchControlsProps = {
  filters: SearchFilters;
  onChange: (filters: SearchFilters) => void;
  onOpenFilters: () => void;
};

export function SearchControls({ filters, onChange, onOpenFilters }: SearchControlsProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();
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

  return (
    <View
      style={{
        backgroundColor: colors.background,
        paddingTop: insets.top + 10,
        paddingBottom: 10,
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
          accessibilityLabel="Filtres"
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
        </Pressable>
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
});
