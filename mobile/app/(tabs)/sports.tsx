import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMeta } from '@/api/queries';
import { ErrorState } from '@/components/ErrorState';
import { Skeleton } from '@/components/Skeleton';
import { sportIcon } from '@/lib/sport-icons';
import { sportColors, softShadow } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

export default function SportsScreen() {
  const { theme } = useTheme();
  const { colors, spacing, radius, typography } = theme;
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const metaQuery = useMeta();
  const sports = metaQuery.data?.sports ?? [];
  const bottomInset = Math.max(insets.bottom, 22) + 80;

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{
        paddingTop: insets.top + spacing.md,
        paddingHorizontal: spacing.md,
        paddingBottom: bottomInset,
        gap: spacing.md,
      }}
    >
      <View style={styles.header}>
        <Text style={[typography.title, { color: colors.text, fontSize: 21 }]}>Sports</Text>
      </View>

      {metaQuery.isPending ? (
        <View style={{ gap: spacing.sm }}>
          {Array.from({ length: 8 }, (_, index) => (
            <View
              key={index}
              style={{
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderWidth: 1,
                borderRadius: radius.lg,
                padding: spacing.md,
              }}
            >
              <Skeleton height={46} radius={16} />
            </View>
          ))}
        </View>
      ) : metaQuery.isError ? (
        <ErrorState
          message="Impossible de charger les sports."
          onRetry={() => void metaQuery.refetch()}
        />
      ) : (
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.xl,
              paddingHorizontal: spacing.md,
              ...softShadow,
            },
          ]}
        >
          {sports.map((sport, index) => (
            <Pressable
              key={sport.key}
              accessibilityRole="button"
              accessibilityLabel={`Rechercher ${sport.label}`}
              onPress={() =>
                router.push({ pathname: '/search', params: { sports: sport.key } })
              }
              style={({ pressed }) => [
                styles.row,
                {
                  minHeight: 62,
                  gap: spacing.md,
                  borderTopColor: colors.border,
                  borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <View
                style={[
                  styles.iconTile,
                  {
                    backgroundColor: colors.primarySoft,
                    borderRadius: radius.md,
                  },
                ]}
              >
                <Ionicons
                  name={sportIcon(sport.key)}
                  size={21}
                  color={sportColors[sport.key] ?? colors.primary}
                />
              </View>
              <Text style={[typography.body, { color: colors.text, fontWeight: '600', flex: 1 }]}>
                {sport.label}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: {
    alignItems: 'center',
    paddingVertical: 2,
  },
  card: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconTile: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
