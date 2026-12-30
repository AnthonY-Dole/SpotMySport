import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';

import type { Meta, PlaceSummary } from '@/api/types';
import { Card } from '@/components/Card';
import { formatDistance, sportLabel } from '@/lib/format';
import { sportColors } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

type PlaceListItemProps = {
  place: PlaceSummary;
  meta: Meta | undefined;
};

export function PlaceListItem({ place, meta }: PlaceListItemProps) {
  const { theme } = useTheme();
  const { colors, spacing, typography } = theme;
  const router = useRouter();
  const label =
    meta?.sports.find((sport) => sport.key === place.primary_sport)?.label ??
    sportLabel(place.primary_sport);
  const showSiteName = Boolean(place.site_name) && place.site_name !== place.name;
  const details = [place.type_famille, place.city_name]
    .filter((value): value is string => Boolean(value))
    .join(' · ');

  return (
    <Card onPress={() => router.push(`/place/${place.id}`)} style={{ gap: spacing.xs }}>
      <Text style={[typography.subtitle, { color: colors.text }]}>{place.name}</Text>
      {showSiteName ? (
        <Text style={[typography.body, { color: colors.textMuted }]}>{place.site_name}</Text>
      ) : null}
      <View style={styles.sportRow}>
        <View
          style={[
            styles.dot,
            { backgroundColor: sportColors[place.primary_sport] ?? colors.textMuted },
          ]}
        />
        <Text style={[typography.body, { color: colors.text, flexShrink: 1 }]}>{label}</Text>
        {place.distance_m !== null ? (
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            {formatDistance(place.distance_m)}
          </Text>
        ) : null}
      </View>
      {details ? (
        <Text style={[typography.caption, { color: colors.textMuted }]}>{details}</Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  sportRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
