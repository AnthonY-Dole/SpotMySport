import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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
import { activeFilterCount, filtersFromRoute } from '@/lib/filters';
import {
  useDefaultFilters,
  useDefaultSyncedFilters,
} from '@/features/filters/DefaultFiltersProvider';
import { formatNumber } from '@/lib/format';
import type { SearchFilters } from '@/lib/filters';
import { useTheme } from '@/theme/ThemeProvider';

function SearchScreen({ initial }: { initial: SearchFilters }) {
  const { theme } = useTheme();
  const { colors, spacing } = theme;
  const insets = useSafeAreaInsets();
  const [filters, setFilters] = useDefaultSyncedFilters(initial);
  const [view, setView] = useState<SearchView>('list');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const bottomInset = Math.max(insets.bottom, 22) + 80;

  const metaQuery = useMeta();
  const meta = metaQuery.data;
  const listQuery = usePlaceSearch(filters, view === 'list' || filterSheetOpen);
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
        <ScrollView
          style={{ backgroundColor: colors.background }}
          contentContainerStyle={{ padding: 18, gap: 12, paddingBottom: bottomInset }}
        >
          {Array.from({ length: 6 }, (_, index) => (
            <View
              key={index}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.md,
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: 24,
                borderWidth: 1,
                padding: 12,
              }}
            >
              <Skeleton width={72} height={72} radius={19} />
              <View style={{ flex: 1, gap: spacing.sm }}>
                <Skeleton height={18} width="75%" />
                <Skeleton height={14} width="45%" />
                <Skeleton height={14} width="60%" />
              </View>
            </View>
          ))}
        </ScrollView>
      );
    }
    if (listQuery.isError && places.length === 0) {
      return (
        <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center' }}>
          <ErrorState message={listError} onRetry={() => void listQuery.refetch()} />
        </View>
      );
    }
    return (
      <FlatList
        style={{ backgroundColor: colors.background }}
        data={places}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => <PlaceListItem place={item} meta={meta} />}
        contentContainerStyle={{
          paddingHorizontal: 18,
          paddingTop: 12,
          gap: 12,
          flexGrow: 1,
          paddingBottom: bottomInset,
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (listQuery.hasNextPage && !listQuery.isFetchingNextPage) {
            void listQuery.fetchNextPage();
          }
        }}
        ListHeaderComponent={
          total !== undefined ? (
            <Text
              style={[
                theme.typography.caption,
                { color: colors.textMuted, marginBottom: 2, marginLeft: 4, fontSize: 11 },
              ]}
            >
              {formatNumber(total)} équipement{total > 1 ? 's' : ''}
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
        resultCount={total}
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
  const params = useLocalSearchParams<Record<string, string | string[] | undefined>>();
  const paramsKey = JSON.stringify(params);
  const { defaults } = useDefaultFilters();
  const initial = useMemo<SearchFilters>(
    () => filtersFromRoute(JSON.parse(paramsKey) as Record<string, string | string[] | undefined>, defaults),
    [paramsKey, defaults],
  );

  return <SearchScreen key={paramsKey} initial={initial} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
