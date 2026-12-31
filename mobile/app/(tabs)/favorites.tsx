import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { useFavorites } from '@/features/favorites/FavoritesProvider';
import type { FavoritePlace } from '@/features/favorites/FavoritesProvider';
import { formatNumber, formatNature, sportLabel } from '@/lib/format';
import { sportIcon } from '@/lib/sport-icons';
import { fonts, gradients, softShadow } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

export default function FavoritesScreen() {
  const { theme } = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { favorites, toggleFavorite } = useFavorites();
  const bottomInset = Math.max(insets.bottom, 22) + 80;

  const renderItem = ({ item }: { item: FavoritePlace }) => {
    const nature = formatNature(item.nature);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Ouvrir ${item.name}`}
        onPress={() => router.push(`/place/${item.id}`)}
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
          style={styles.iconTile}
        >
          <Ionicons name={sportIcon(item.primary_sport)} size={29} color={colors.primary} />
        </LinearGradient>
        <View style={styles.body}>
          <Text numberOfLines={2} style={[styles.title, { color: colors.text }]}>
            {item.name}
          </Text>
          <Text numberOfLines={1} style={styles.sub}>
            {[sportLabel(item.primary_sport), item.city_name ?? 'France'].join(' · ')}
          </Text>
          <View style={styles.pillsRow}>
            <View style={[styles.pill, { backgroundColor: '#EAF1E7' }]}>
              <Text style={[styles.pillText, { color: '#2E6348' }]}>{sportLabel(item.primary_sport)}</Text>
            </View>
            {item.access_free ? (
              <View style={[styles.pill, { backgroundColor: '#EAF1E7' }]}>
                <Text style={[styles.pillText, { color: '#2E6348' }]}>Accès libre</Text>
              </View>
            ) : null}
            {nature ? (
              <View style={[styles.pill, { backgroundColor: '#FBF0E6' }]}>
                <Text style={[styles.pillText, { color: '#B45C2A' }]}>{nature}</Text>
              </View>
            ) : null}
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Retirer ${item.name} des favoris`}
          hitSlop={8}
          onPress={(event) => {
            event.stopPropagation();
            toggleFavorite(item);
          }}
          style={styles.remove}
        >
          <Ionicons name="heart" size={18} color={colors.accent} />
        </Pressable>
      </Pressable>
    );
  };

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <FlatList
        data={favorites}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderItem}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews
        contentContainerStyle={{
          paddingTop: insets.top + 14,
          paddingHorizontal: 18,
          paddingBottom: bottomInset,
          gap: 12,
          flexGrow: 1,
        }}
        ListHeaderComponent={
          <View style={styles.header}>
            <View>
              <Text style={styles.kicker}>VOTRE SÉLECTION</Text>
              <Text style={[styles.heading, { color: colors.text }]}>Favoris</Text>
            </View>
            {favorites.length > 0 ? (
              <View style={[styles.countPill, { backgroundColor: colors.primarySoft }]}>
                <Text style={[styles.countText, { color: colors.primary }]}>
                  {formatNumber(favorites.length)}
                </Text>
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="heart-outline" size={32} color={colors.primary} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>Aucun favori</Text>
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>
              Touchez le cœur sur un spot de la carte pour le retrouver ici.
            </Text>
            <Button label="Explorer la carte" onPress={() => router.push('/')} />
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  kicker: {
    fontFamily: fonts.extrabold,
    fontSize: 10,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    color: '#7A847C',
  },
  heading: {
    marginTop: 2,
    fontFamily: fonts.extrabold,
    fontSize: 27,
    letterSpacing: -0.7,
  },
  countPill: {
    minWidth: 34,
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: {
    fontFamily: fonts.extrabold,
    fontSize: 13,
  },
  card: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconTile: {
    width: 72,
    height: 72,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, minWidth: 0 },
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
    flexWrap: 'wrap',
    gap: 6,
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
  },
  remove: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FBF0E6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 12,
    paddingBottom: 40,
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 20,
    letterSpacing: -0.5,
  },
  emptyText: {
    textAlign: 'center',
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 6,
  },
});
