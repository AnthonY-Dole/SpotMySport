import { useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { ApiError } from '@/api/client';
import { useMeta, usePlace } from '@/api/queries';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { Skeleton } from '@/components/Skeleton';
import { PlaceDetailContent } from '@/features/places/PlaceDetailContent';
import { useTheme } from '@/theme/ThemeProvider';

function parseId(raw: string | string[] | undefined): number | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === undefined || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export default function PlaceDetailScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const { theme } = useTheme();
  const { colors, spacing } = theme;
  const id = parseId(params.id);

  const placeQuery = usePlace(id ?? 0);
  const metaQuery = useMeta();

  if (id === null) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center' }}>
        <EmptyState
          title="Équipement introuvable"
          message="Cet équipement n'existe pas ou n'est plus référencé."
        />
      </View>
    );
  }

  if (placeQuery.isPending) {
    return (
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
      >
        <Skeleton height={28} width="70%" />
        <Skeleton height={18} width="40%" />
        <Skeleton height={16} />
        <Skeleton height={120} radius={12} />
        <Skeleton height={16} />
        <Skeleton height={16} width="80%" />
      </ScrollView>
    );
  }

  if (placeQuery.isError) {
    const error = placeQuery.error;
    if (error instanceof ApiError && error.status === 404) {
      return (
        <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center' }}>
          <EmptyState
            title="Équipement introuvable"
            message="Cet équipement n'existe pas ou n'est plus référencé."
          />
        </View>
      );
    }
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center' }}>
        <ErrorState message={error.message} onRetry={() => placeQuery.refetch()} />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.lg }}
    >
      <PlaceDetailContent place={placeQuery.data} meta={metaQuery.data ?? null} />
    </ScrollView>
  );
}
