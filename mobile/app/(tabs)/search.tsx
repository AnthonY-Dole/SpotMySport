import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import { useMeta, usePlaceSearch } from '@/api/queries';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { FilterSheet } from '@/components/FilterSheet';
import { Skeleton } from '@/components/Skeleton';
import { MapExplorer } from '@/features/map/MapExplorer';
import { PlaceListItem } from '@/features/places/PlaceListItem';
import { SearchControls } from '@/features/search/SearchControls';
import type { SearchView } from '@/features/search/SearchControls';
import { activeFilterCount, EMPTY_FILTERS } from '@/lib/filters';
import type { SearchFilters } from '@/lib/filters';
import { useTheme } from '@/theme/ThemeProvider';

function SearchScreen({ initial }: { initial: SearchFilters }) {
  const { theme } = useTheme();
  const { colors, spacing } = theme;
  const [filters, setFilters] = useState<SearchFilters>(initial);
  const [view, setView] = useState<SearchView>('list');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  const metaQuery = useMeta();
  const meta = metaQuery.data;
  const listQuery = usePlaceSearch(filters, view === 'list');
  const places = useMemo(
    () => (listQuery.data ? listQuery.data.pages.flatMap((page) => page.items) : []),
    [listQuery.data],
  );
  const total = listQuery.data?.pages[0]?.total;

  const listError =
    listQuery.error instanceof ApiError
      ? listQuery.error.message
      : 'Impossible de charger les équipements.';

  const renderList = () => {
    if (listQuery.isPending) {
      return (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}>
          {Array.from({ length: 6 }, (_, index) => (
            <View key={index} style={{ gap: spacing.sm }}>
              <Skeleton height={20} width="70%" />
              <Skeleton height={14} width="45%" />
              <Skeleton height={14} width="60%" />
            </View>
          ))}
        </ScrollView>
      );
    }
    if (listQuery.isError && places.length === 0) {
      return <ErrorState message={listError} onRetry={() => void listQuery.refetch()} />;
    }
    return (
      <FlatList
        data={places}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => <PlaceListItem place={item} meta={meta} />}
        contentContainerStyle={{ padding: spacing.md, gap: spacing.md, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (listQuery.hasNextPage && !listQuery.isFetchingNextPage) {
            void listQuery.fetchNextPage();
          }
        }}
        ListHeaderComponent={
          total !== undefined ? (
            <Text style={[theme.typography.caption, { color: colors.textMuted }]}>
              {total} équipement{total > 1 ? 's' : ''}
            </Text>
          ) : undefined
        }
        ListEmptyComponent={
          <EmptyState
            title="Aucun équipement trouvé"
            message="Essayez d'élargir vos filtres ou de modifier votre recherche."
          />
        }
        ListFooterComponent={
          listQuery.isFetchingNextPage ? (
            <ActivityIndicator
              accessibilityLabel="Chargement de la suite"
              color={colors.primary}
              style={{ padding: spacing.md }}
            />
          ) : listQuery.isFetchNextPageError ? (
            <ErrorState message={listError} onRetry={() => void listQuery.fetchNextPage()} />
          ) : undefined
        }
      />
    );
  };

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <SearchControls
        filters={filters}
        onChange={setFilters}
        onToggleView={setView}
        view={view}
        onOpenFilters={() => setFilterSheetOpen(true)}
        activeFilterCount={activeFilterCount(filters)}
      />
      {view === 'list' ? (
        renderList()
      ) : (
        <MapExplorer
          filters={filters}
          onChange={setFilters}
          showSearchBar={false}
          showSportChips={false}
          showFilterButton={false}
        />
      )}
      <FilterSheet
        visible={filterSheetOpen}
        filters={filters}
        meta={meta}
        onApply={(next) => {
          setFilters(next);
          setFilterSheetOpen(false);
        }}
        onClose={() => setFilterSheetOpen(false)}
      />
    </View>
  );
}

export default function SearchTab() {
  const params = useLocalSearchParams<{ sport?: string; q?: string }>();
  const sport = typeof params.sport === 'string' && params.sport ? params.sport : undefined;
  const q = typeof params.q === 'string' && params.q ? params.q : undefined;
  const initial = useMemo<SearchFilters>(() => ({ ...EMPTY_FILTERS, sport, q }), [sport, q]);

  return <SearchScreen key={`${sport ?? ''}:${q ?? ''}`} initial={initial} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
