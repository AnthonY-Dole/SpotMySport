import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';

import type { Meta, PlaceSummary } from '@/api/types';
import { Card } from '@/components/Card';
import { formatDistance, sportLabel } from '@/lib/format';
import { sportIcon } from '@/lib/sport-icons';
import { fonts, gradients, softShadow } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

type PlaceListItemProps = {
  place: PlaceSummary;
  meta: Meta | undefined;
};

export function PlaceListItem({ place, meta }: PlaceListItemProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  const router = useRouter();
  const label =
    meta?.sports.find((sport) => sport.key === place.primary_sport)?.label ??
    sportLabel(place.primary_sport);
  const normalizedSiteName = place.site_name?.trim().toLocaleLowerCase();
  const showSiteName =
    Boolean(normalizedSiteName) && normalizedSiteName !== place.name.trim().toLocaleLowerCase();
  const details = [place.type_famille, place.city_name]
    .filter((value): value is string => Boolean(value))
    .join(' · ');

  return (
    <Card
      onPress={() => router.push(`/place/${place.id}`)}
      accessibilityLabel={place.name}
      style={{
        padding: 12,
        borderRadius: 24,
        backgroundColor: theme.scheme === 'dark' ? colors.surface : 'rgba(255,254,250,0.98)',
        borderColor: theme.scheme === 'dark' ? colors.border : 'rgba(255,255,255,0.95)',
        ...softShadow,
      }}
    >
      <View style={styles.row}>
        <LinearGradient
          colors={gradients.sage}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.iconTile}
        >
          <Ionicons name={sportIcon(place.primary_sport)} size={29} color={colors.primary} />
        </LinearGradient>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={2} style={[styles.title, { color: colors.text }]}>
            {place.name}
          </Text>
          {showSiteName ? (
            <Text numberOfLines={1} style={styles.sub}>
              {place.site_name}
            </Text>
          ) : null}
          <View style={styles.pillsRow}>
            <View style={[styles.pill, { backgroundColor: '#EAF1E7' }]}>
              <Text style={[styles.pillText, { color: '#2E6348' }]}>{label}</Text>
            </View>
            {place.access_free === true ? (
              <View style={[styles.pill, { backgroundColor: '#EAF1E7' }]}>
                <Text style={[styles.pillText, { color: '#2E6348' }]}>Accès libre</Text>
              </View>
            ) : null}
            {place.distance_m !== null ? (
              <View style={[styles.pill, { backgroundColor: '#FBF0E6' }]}>
                <Text style={[styles.pillText, { color: '#B45C2A' }]}>
                  {formatDistance(place.distance_m)}
                </Text>
              </View>
            ) : null}
          </View>
          {details ? (
            <Text numberOfLines={1} style={[styles.sub, { marginTop: 6 }]}>
              {details}
            </Text>
          ) : null}
        </View>
        <View style={styles.go}>
          <Ionicons name="chevron-forward" size={17} color="#233B2C" />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconTile: {
    width: 72,
    height: 72,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 15.5,
    letterSpacing: -0.4,
  },
  sub: {
    marginTop: 3,
    fontFamily: fonts.medium,
    fontSize: 11,
    color: '#768178',
  },
  pillsRow: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  pill: {
    height: 21,
    paddingHorizontal: 8,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontFamily: fonts.extrabold,
    fontSize: 9.5,
    letterSpacing: -0.05,
  },
  go: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F4EC',
    borderWidth: 1,
    borderColor: '#E9EDE3',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
