import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import { useMeta } from '@/api/queries';
import { Button } from '@/components/Button';
import { ErrorState } from '@/components/ErrorState';
import { Skeleton } from '@/components/Skeleton';
import { MIN_TOUCH_TARGET, sportColors } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

export default function HomeScreen() {
  const { theme, toggle } = useTheme();
  const { colors, spacing, radius, typography } = theme;
  const router = useRouter();
  const metaQuery = useMeta();
  const meta = metaQuery.data;
  const [locating, setLocating] = useState(false);

  async function openAroundMe() {
    setLocating(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Localisation', "Autorisation refusée. La carte s'ouvre sur la France.");
        router.push('/map');
        return;
      }
      const position = await Location.getCurrentPositionAsync({});
      router.push({
        pathname: '/map',
        params: {
          lat: String(position.coords.latitude),
          lon: String(position.coords.longitude),
        },
      });
    } catch {
      Alert.alert('Localisation', 'Localisation indisponible. Réessayez.');
    } finally {
      setLocating(false);
    }
  }

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }}>
        <View style={styles.headerRow}>
          <View style={[styles.flex, { gap: spacing.xs }]}>
            <Text style={[typography.title, { color: colors.text }]}>SpotMySport</Text>
            <Text style={[typography.body, { color: colors.textMuted }]}>
              Trouvez où pratiquer votre sport
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Changer de thème"
            onPress={toggle}
            style={{
              minWidth: MIN_TOUCH_TARGET,
              minHeight: MIN_TOUCH_TARGET,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: radius.full,
              backgroundColor: colors.surfaceAlt,
            }}
          >
            <Ionicons
              name={theme.scheme === 'dark' ? 'sunny' : 'moon'}
              size={22}
              color={colors.text}
            />
          </Pressable>
        </View>

        <View style={{ gap: spacing.md }}>
          <Button label="Rechercher un équipement" onPress={() => router.push('/search')} />
          <Button
            label={locating ? 'Localisation…' : 'Autour de moi'}
            variant="secondary"
            disabled={locating}
            onPress={openAroundMe}
          />
        </View>

        <View style={{ gap: spacing.sm }}>
          <Text style={[typography.subtitle, { color: colors.text }]}>Sports</Text>
          {metaQuery.isPending ? (
            <View style={styles.grid}>
              {Array.from({ length: 6 }, (_, index) => (
                <View key={index} style={styles.gridItem}>
                  <Skeleton height={48} radius={12} />
                </View>
              ))}
            </View>
          ) : metaQuery.isError ? (
            <ErrorState
              message={
                metaQuery.error instanceof ApiError
                  ? metaQuery.error.message
                  : 'Impossible de charger les catégories sportives.'
              }
              onRetry={() => metaQuery.refetch()}
            />
          ) : meta ? (
            <View style={styles.grid}>
              {meta.sports.map((sport) => (
                <Pressable
                  key={sport.key}
                  accessibilityRole="button"
                  accessibilityLabel={sport.label}
                  onPress={() =>
                    router.push({ pathname: '/search', params: { sport: sport.key } })
                  }
                  style={({ pressed }) => [
                    styles.gridItem,
                    styles.sportCard,
                    {
                      minHeight: MIN_TOUCH_TARGET,
                      padding: spacing.md,
                      borderRadius: radius.md,
                      borderColor: colors.border,
                      backgroundColor: colors.surface,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.dot,
                      { backgroundColor: sportColors[sport.key] ?? colors.textMuted },
                    ]}
                  />
                  <Text
                    style={[typography.body, { color: colors.text, flexShrink: 1 }]}
                    numberOfLines={2}
                  >
                    {sport.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Sources et licences"
          onPress={() => router.push('/sources')}
          style={{
            minHeight: MIN_TOUCH_TARGET,
            justifyContent: 'center',
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.xs,
          }}
        >
          <Text style={[typography.body, { color: colors.primary, fontWeight: '600' }]}>
            Sources et licences
          </Text>
          <Ionicons name="chevron-forward" size={18} color={colors.primary} />
        </Pressable>

        <Text style={[typography.caption, { color: colors.textMuted, textAlign: 'center' }]}>
          Données : Data ES (Etalab 2.0) · OpenStreetMap (ODbL)
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  gridItem: { width: '48.5%' },
  sportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
});
