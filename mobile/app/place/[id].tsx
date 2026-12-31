import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import { useMeta, usePlace } from '@/api/queries';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { Skeleton } from '@/components/Skeleton';
import { PlaceDetailContent } from '@/features/places/PlaceDetailContent';
import { subtleShadow } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

function parseId(raw: string | string[] | undefined): number | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === undefined || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function BackButton() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const { colors, radius } = theme;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Retour"
      onPress={() => router.back()}
      hitSlop={8}
      style={[
        styles.backButton,
        {
          top: insets.top + 10,
          backgroundColor: colors.surface,
          borderRadius: radius.full,
          ...subtleShadow,
        },
      ]}
    >
      <Ionicons name="arrow-back" size={21} color={colors.text} />
    </Pressable>
  );
}

export default function PlaceDetailScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, spacing, radius } = theme;
  const id = parseId(params.id);

  const placeQuery = usePlace(id ?? 0);
  const metaQuery = useMeta();

  if (id === null) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center' }}>
        <BackButton />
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
        contentContainerStyle={{ paddingBottom: spacing.xl * 2 }}
      >
        <BackButton />
        <View style={{ height: 205, backgroundColor: colors.primarySoft }} />
        <View
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.xl,
            borderTopRightRadius: radius.xl,
            marginTop: -28,
            padding: spacing.lg,
            paddingTop: spacing.xl,
            gap: spacing.md,
          }}
        >
          <Skeleton height={28} width="70%" />
          <Skeleton height={16} width="45%" />
          <Skeleton height={44} width="60%" radius={999} />
          <Skeleton height={90} radius={16} />
          <Skeleton height={90} radius={16} />
        </View>
      </ScrollView>
    );
  }

  if (placeQuery.isError) {
    const error = placeQuery.error;
    if (error instanceof ApiError && error.status === 404) {
      return (
        <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center' }}>
          <BackButton />
          <EmptyState
            title="Équipement introuvable"
            message="Cet équipement n'existe pas ou n'est plus référencé."
          />
        </View>
      );
    }
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center' }}>
        <BackButton />
        <ErrorState message={error.message} onRetry={() => placeQuery.refetch()} />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.surface }}
      contentContainerStyle={{
        paddingBottom: spacing.xl * 2,
      }}
    >
      <PlaceDetailContent
        place={placeQuery.data}
        meta={metaQuery.data ?? null}
        onClose={() => router.back()}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  backButton: {
    position: 'absolute',
    left: 16,
    zIndex: 2,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
