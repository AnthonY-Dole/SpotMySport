import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { MapPlaceProperties } from '@/api/types';
import { useFavorites } from '@/features/favorites/FavoritesProvider';
import { sportShortLabel } from '@/lib/format';
import { sportIcon } from '@/lib/sport-icons';
import { fonts, gradients, softShadow } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

type SpotCardProps = {
  place: MapPlaceProperties;
  onOpen: () => void;
};

export function SpotCard({ place, onOpen }: SpotCardProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  const { isFavorite, toggleFavorite } = useFavorites();
  const favorite = isFavorite(place.id);
  const label = place.sport_label ?? sportShortLabel(place.primary_sport);
  const subtitle = [label, place.city_name ?? 'France'].join(' · ');
  const natureLabel =
    place.nature === 'interieur' ? 'Intérieur' : place.nature === 'exterieur' ? 'Extérieur' : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ouvrir ${place.name}`}
      onPress={onOpen}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: theme.scheme === 'dark' ? colors.surface : 'rgba(255,254,250,0.98)',
          borderColor: theme.scheme === 'dark' ? colors.border : 'rgba(255,255,255,0.95)',
          opacity: pressed ? 0.92 : 1,
          ...softShadow,
        },
      ]}
    >
      <LinearGradient
        colors={gradients.sage}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.thumb}
      >
        <Ionicons name={sportIcon(place.primary_sport)} size={34} color={colors.primary} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
          accessibilityState={{ selected: favorite }}
          hitSlop={8}
          onPress={(event) => {
            event.stopPropagation();
            toggleFavorite(place);
          }}
          style={styles.fav}
        >
          <Ionicons
            name={favorite ? 'heart' : 'heart-outline'}
            size={13}
            color={colors.accent}
          />
        </Pressable>
      </LinearGradient>

      <View style={styles.body}>
        <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>
          {place.name}
        </Text>
        <Text numberOfLines={1} style={styles.subtitle}>
          {subtitle}
        </Text>
        <View style={styles.meta}>
          {place.type_famille && place.type_famille.length <= 14 ? (
            <View style={[styles.pill, { backgroundColor: '#EAF1E7' }]}>
              <Text style={[styles.pillText, { color: '#2E6348' }]}>{place.type_famille}</Text>
            </View>
          ) : null}
          {place.access_free === true ? (
            <View style={[styles.pill, { backgroundColor: '#EAF1E7' }]}>
              <Text style={[styles.pillText, { color: '#2E6348' }]}>Accès libre</Text>
            </View>
          ) : null}
          {natureLabel ? (
            <View style={[styles.pill, { backgroundColor: '#FBF0E6' }]}>
              <Text style={[styles.pillText, { color: '#B45C2A' }]}>{natureLabel}</Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.go}>
        <Ionicons name="chevron-forward" size={18} color="#233B2C" />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 18,
    minHeight: 104,
    borderRadius: 26,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    shadowColor: '#0F2016',
    shadowOpacity: 0.22,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
  thumb: {
    width: 80,
    height: 80,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  fav: {
    position: 'absolute',
    top: 7,
    left: 7,
    width: 24,
    height: 24,
    borderRadius: 9,
    backgroundColor: 'rgba(255,254,250,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 16.5,
    letterSpacing: -0.45,
  },
  subtitle: {
    marginTop: 4,
    fontFamily: fonts.medium,
    fontSize: 11,
    color: '#768178',
  },
  meta: {
    marginTop: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexWrap: 'nowrap',
    overflow: 'hidden',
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
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F4EC',
    borderWidth: 1,
    borderColor: '#E9EDE3',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
