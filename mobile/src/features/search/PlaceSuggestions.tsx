import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Nature } from '@/api/types';
import { formatNumber, sportLabel } from '@/lib/format';
import { sportIcon } from '@/lib/sport-icons';
import { fonts, gradients, softShadow } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

export type SuggestionPlace = {
  id: number;
  name: string;
  primary_sport: string;
  type_famille?: string | null;
  city_name?: string | null;
  nature?: Nature | null;
  access_free?: boolean | null;
  lat: number;
  lon: number;
};

type PlaceSuggestionsProps = {
  kicker: string;
  places: SuggestionPlace[];
  total: number;
  loading?: boolean;
  query?: string;
  onSelect: (place: SuggestionPlace) => void;
  onSeeAll: () => void;
};

const TILE_COLORS = [
  { bg: '#E6EFE2', fg: '#2E654B' },
  { bg: '#FBE9DC', fg: '#D66A31' },
  { bg: '#E3EFEF', fg: '#2E6570' },
];

export function PlaceSuggestions({
  kicker,
  places,
  total,
  loading = false,
  query,
  onSelect,
  onSeeAll,
}: PlaceSuggestionsProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  const items = places.slice(0, 3);
  const formattedTotal = formatNumber(total);
  const countLabel = `${formattedTotal} lieu${total > 1 ? 'x' : ''} trouvé${total > 1 ? 's' : ''}`;

  return (
    <View
      style={[
        styles.panel,
        {
          backgroundColor: theme.scheme === 'dark' ? colors.surface : 'rgba(255,254,250,0.985)',
          borderColor: theme.scheme === 'dark' ? colors.border : 'rgba(255,255,255,0.95)',
          ...softShadow,
        },
      ]}
    >
      <View style={styles.head}>
        <Text style={styles.kicker}>{kicker}</Text>
        <Text style={styles.count}>{loading ? 'Recherche…' : countLabel}</Text>
      </View>

      {loading && items.length === 0 ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : items.length === 0 ? (
        <View style={styles.loadingRow}>
          <Text style={styles.emptyText}>Aucun lieu trouvé pour cette recherche.</Text>
        </View>
      ) : (
        items.map((place, index) => {
          const active = index === 0;
          const tile = TILE_COLORS[index % TILE_COLORS.length];
          const displayName =
            place.name && place.name.trim() !== '?' && place.name.trim() !== ''
              ? place.name
              : (place.type_famille ?? sportLabel(place.primary_sport));
          const subtitle = [sportLabel(place.primary_sport), place.city_name]
            .filter(Boolean)
            .join(' · ');
          return (
            <Pressable
              key={place.id}
              accessibilityRole="button"
              accessibilityLabel={`${displayName}, ${subtitle}`}
              onPress={() => onSelect(place)}
              style={({ pressed }) => [
                styles.row,
                active && { backgroundColor: '#F1F5EE' },
                { opacity: pressed ? 0.78 : 1 },
              ]}
            >
              <View style={[styles.tile, { backgroundColor: tile.bg }]}>
                <Ionicons name={sportIcon(place.primary_sport)} size={19} color={tile.fg} />
              </View>
              <View style={styles.rowBody}>
                <View style={styles.titleRow}>
                  <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>
                    {displayName}
                  </Text>
                  {query && index === 0 ? (
                    <View style={styles.hot}>
                      <Text style={styles.hotText}>Populaire</Text>
                    </View>
                  ) : null}
                </View>
                <Text numberOfLines={1} style={styles.sub}>
                  {subtitle}
                </Text>
              </View>
              <View
                style={[
                  styles.endCircle,
                  active && { backgroundColor: colors.primary, borderColor: colors.primary },
                ]}
              >
                <Ionicons
                  name={active ? 'arrow-forward' : 'add'}
                  size={14}
                  color={active ? '#FFFFFF' : '#2A3B30'}
                />
              </View>
            </Pressable>
          );
        })
      )}

      <View style={styles.divider} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Voir les ${formattedTotal} spots`}
        onPress={onSeeAll}
        style={({ pressed }) => [styles.ctaWrap, { opacity: pressed ? 0.86 : 1 }]}
      >
        <LinearGradient
          colors={gradients.forest}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.cta}
        >
          <Text style={styles.ctaText}>Voir les {formattedTotal} spots</Text>
          <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
        </LinearGradient>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderRadius: 26,
    borderWidth: 1,
    paddingTop: 14,
    paddingHorizontal: 12,
    paddingBottom: 12,
    shadowColor: '#0F2016',
    shadowOpacity: 0.2,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    paddingBottom: 7,
  },
  kicker: {
    fontFamily: fonts.extrabold,
    fontSize: 10,
    letterSpacing: 1.1,
    color: '#7A847C',
  },
  count: {
    fontFamily: fonts.semibold,
    fontSize: 10.5,
    color: '#8A938B',
  },
  loadingRow: {
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  emptyText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: '#7A847C',
  },
  row: {
    height: 54,
    borderRadius: 16,
    paddingLeft: 6,
    paddingRight: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  tile: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 13,
    letterSpacing: -0.25,
    flexShrink: 1,
  },
  hot: {
    backgroundColor: '#FBE9DC',
    borderRadius: 99,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  hotText: {
    fontFamily: fonts.extrabold,
    fontSize: 8,
    letterSpacing: 0.35,
    color: '#C0662F',
    textTransform: 'uppercase',
  },
  sub: {
    marginTop: 3,
    fontFamily: fonts.medium,
    fontSize: 10.5,
    color: '#7A847C',
  },
  endCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E8E3D9',
    backgroundColor: '#FFFEFB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: 1,
    backgroundColor: '#EEE9DF',
    marginTop: 10,
    marginBottom: 10,
    marginHorizontal: 6,
  },
  ctaWrap: {
    borderRadius: 16,
    shadowColor: '#1B4331',
    shadowOpacity: 0.32,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  cta: {
    height: 48,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ctaText: {
    color: '#FFFFFF',
    fontFamily: fonts.extrabold,
    fontSize: 13,
    letterSpacing: -0.15,
  },
});
