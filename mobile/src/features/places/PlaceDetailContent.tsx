import type { ComponentProps, ReactNode } from 'react';
import { Linking, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import type { Meta, PlaceDetail, PlaceSource } from '@/api/types';
import {
  DIMENSION_LABELS,
  FEATURE_LABELS,
  SPORT_LABELS,
  formatAccessFree,
  formatAccessPublic,
  formatDate,
  formatNature,
  formatWheelchair,
  sportLabel,
} from '@/lib/format';
import { PhotoCarousel } from '@/features/places/PhotoCarousel';
import { openDirections } from '@/lib/directions';
import { sportIcon } from '@/lib/sport-icons';
import { useTheme } from '@/theme/ThemeProvider';

type PlaceDetailContentProps = {
  place: PlaceDetail;
  meta: Meta | null;
  onClose?: () => void;
  embedded?: boolean;
};

const SURFACE_KEYS = new Set(['surface', 'bassin_surface', 'sae_surface']);
const METER_KEYS = new Set([
  'longueur',
  'largeur',
  'hauteur',
  'bassin_longueur',
  'bassin_largeur',
  'bassin_profondeur_min',
  'bassin_profondeur_max',
  'piste_longueur',
  'sae_hauteur',
]);

function formatNumber(value: unknown): string {
  if (typeof value === 'number') {
    return Number.isInteger(value) ? String(value) : String(value).replace('.', ',');
  }
  return String(value);
}

function formatDimension(key: string, value: unknown): string {
  const text = formatNumber(value);
  if (SURFACE_KEYS.has(key)) return `${text} m²`;
  if (METER_KEYS.has(key)) return `${text} m`;
  return text;
}

function formatFeature(value: unknown): string {
  if (value === true) return 'Oui';
  if (value === false) return 'Non';
  return formatNumber(value);
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

function LinkText({
  label,
  url,
  accessibilityLabel,
}: {
  label: string;
  url: string;
  accessibilityLabel?: string;
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={() => {
        Linking.openURL(url).catch(() => undefined);
      }}
      style={{ minHeight: 44, justifyContent: 'center' }}
    >
      <Text style={[theme.typography.body, { color: theme.colors.primary, fontWeight: '600' }]}>
        {label}
      </Text>
    </Pressable>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { theme } = useTheme();
  const { colors, spacing, typography } = theme;
  return (
    <View style={{ gap: spacing.xs }}>
      <Text style={[typography.subtitle, { color: colors.text, fontSize: 17 }]}>{title}</Text>
      <View style={{ gap: 6 }}>{children}</View>
    </View>
  );
}

function BodyText({ children }: { children: ReactNode }) {
  const { theme } = useTheme();
  return (
    <Text style={[theme.typography.body, { color: theme.colors.text, lineHeight: 23 }]}>
      {children}
    </Text>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const { theme } = useTheme();
  const { colors, typography } = theme;
  return (
    <View style={styles.row}>
      <Text style={[typography.body, { color: colors.textMuted, flex: 1 }]}>{label}</Text>
      <Text style={[typography.body, { color: colors.text, flex: 1, textAlign: 'right' }]}>
        {value}
      </Text>
    </View>
  );
}

function SourceEntry({ source }: { source: PlaceSource }) {
  const { theme } = useTheme();
  const { colors, spacing, radius } = theme;
  const label = source.source === 'data_es' ? 'Data ES' : 'OpenStreetMap';
  const updated = source.source_updated_at ? formatDate(source.source_updated_at) : '';
  return (
    <View
      style={{
        gap: 2,
        backgroundColor: colors.background,
        borderRadius: radius.md,
        padding: spacing.md,
      }}
    >
      <BodyText>
        {label} · {source.source_id}
      </BodyText>
      <Text style={[theme.typography.caption, { color: colors.textMuted }]}>
        {source.licence}
        {updated ? ` · Mis à jour le ${updated}` : ''}
      </Text>
      {isHttpUrl(source.source_url) ? (
        <LinkText label={source.source_url} url={source.source_url} />
      ) : (
        <Text style={[theme.typography.caption, { color: colors.textMuted }]}>
          {source.source_url}
        </Text>
      )}
    </View>
  );
}

function ActionPill({
  label,
  icon,
  onPress,
  primary = false,
  accessibilityLabel,
}: {
  label: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  onPress: () => void;
  primary?: boolean;
  accessibilityLabel?: string;
}) {
  const { theme } = useTheme();
  const { colors, radius, typography } = theme;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionPill,
        {
          backgroundColor: primary ? colors.text : colors.surfaceAlt,
          borderRadius: radius.full,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <Ionicons name={icon} size={15} color={primary ? colors.surface : colors.text} />
      <Text
        style={[
          typography.caption,
          { color: primary ? colors.surface : colors.text, fontWeight: '600' },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function PlaceDetailContent({
  place,
  meta,
  onClose,
  embedded = false,
}: PlaceDetailContentProps) {
  const { theme } = useTheme();
  const { colors, spacing, radius, typography } = theme;

  const metaLabels = new Map((meta?.sports ?? []).map((sport) => [sport.key, sport.label]));
  const labelForSport = (key: string) => metaLabels.get(key) ?? SPORT_LABELS[key] ?? sportLabel(key);

  const headerSports = place.sports.length > 0 ? place.sports : [place.primary_sport];
  const siteName =
    place.site_name &&
    place.site_name.trim().toLocaleLowerCase() !== place.name.trim().toLocaleLowerCase()
      ? place.site_name
      : null;

  const description = place.description?.trim() || null;
  const address = place.address?.trim() || null;
  const cityLine = [place.postal_code, place.city_name].filter(Boolean).join(' ');
  const hasAddress = Boolean(address || cityLine);
  const hasType = Boolean(place.type_name || place.type_famille);
  const natureLabel = formatNature(place.nature);
  const accessLines = [
    formatAccessFree(place.access_free),
    formatAccessPublic(place.access_public),
    formatWheelchair(place.wheelchair),
  ].filter((line): line is string => Boolean(line));
  const sports = place.sports.map((key) => ({ key, label: labelForSport(key) }));
  const rawActivities = place.raw_activities.filter((activity) => activity.trim() !== '');
  const hasSports = sports.length > 0 || rawActivities.length > 0;
  const featureEntries = Object.entries(place.features);
  const equipmentEntries = Object.entries(place.equipment_breakdown ?? {});
  const equipmentCount = place.equipment_count ?? 1;
  const dimensionEntries = Object.entries(place.dimensions);
  const website = place.website?.trim() || null;
  const phone = place.phone?.trim() || null;
  const openingHours = place.opening_hours?.trim() || null;
  const updated = formatDate(place.updated_at);
  const headerLine = [headerSports.map(labelForSport).join(' · '), place.type_famille]
    .filter((value): value is string => Boolean(value))
    .join(' · ');
  const coordinates = `${Math.abs(place.lat).toFixed(4)}° ${place.lat >= 0 ? 'N' : 'S'}, ${Math.abs(place.lon).toFixed(4)}° ${place.lon >= 0 ? 'E' : 'O'}`;
  const osmUrl = `https://www.openstreetmap.org/?mlat=${place.lat}&mlon=${place.lon}#map=17/${place.lat}/${place.lon}`;

  const sharePlace = () => {
    Share.share({
      message: `${place.name}\n${coordinates}\n${osmUrl}`,
    }).catch(() => undefined);
  };

  return (
    <View>
      {!embedded ? (
        <View testID="place-hero" style={[styles.hero, { backgroundColor: colors.primarySoft }]}>
          <View
            pointerEvents="none"
            style={[styles.heroPark, { backgroundColor: colors.surface }]}
          />
          <View
            pointerEvents="none"
            style={[styles.heroWater, { backgroundColor: colors.surface }]}
          />
          <View
            pointerEvents="none"
            style={[styles.heroRoadA, { backgroundColor: colors.surface }]}
          />
          <View
            pointerEvents="none"
            style={[styles.heroRoadB, { backgroundColor: colors.surface }]}
          />
          <View
            style={[
              styles.heroPin,
              {
                backgroundColor: colors.accent,
                borderColor: colors.surface,
                borderRadius: radius.full,
                ...styles.heroPinShadow,
              },
            ]}
          >
            <Ionicons name="location" size={30} color="#FFFFFF" />
          </View>
        </View>
      ) : null}

      <View
        style={[
          {
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.xl,
            borderTopRightRadius: radius.xl,
            paddingHorizontal: spacing.lg,
            paddingTop: embedded ? spacing.md : 8,
            paddingBottom: spacing.xl,
            gap: spacing.lg,
            marginTop: embedded ? 0 : -28,
          },
        ]}
      >
        {!embedded ? <View style={[styles.handle, { backgroundColor: colors.border }]} /> : null}

        <View style={[styles.headerRow, { gap: spacing.md }]}>
          <View
            style={[
              styles.pinBadge,
              { backgroundColor: colors.accentSoft, borderRadius: radius.full },
            ]}
          >
            <Ionicons name="location" size={21} color={colors.accent} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[typography.title, { color: colors.text, fontSize: 22 }]}>
              {place.name}
            </Text>
            {siteName ? (
              <Text style={[typography.body, { color: colors.textMuted, fontSize: 14 }]}>
                {siteName}
              </Text>
            ) : null}
            <View style={styles.coordsRow}>
              <Ionicons name="navigate-outline" size={13} color={colors.textMuted} />
              <Text style={[typography.caption, { color: colors.textMuted, fontSize: 12 }]}>
                {coordinates}
              </Text>
            </View>
          </View>
          {onClose ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fermer"
              onPress={onClose}
              hitSlop={6}
              style={[
                styles.closeButton,
                { backgroundColor: colors.surfaceAlt, borderRadius: radius.full },
              ]}
            >
              <Ionicons name="close" size={19} color={colors.text} />
            </Pressable>
          ) : null}
        </View>

        <View style={[styles.actionsRow, { gap: spacing.sm }]}>
          <ActionPill
            label="Naviguer"
            icon="navigate-outline"
            primary
            accessibilityLabel="Naviguer vers ce lieu"
            onPress={() => {
              void openDirections({ lat: place.lat, lon: place.lon, name: place.name });
            }}
          />
          <ActionPill label="Partager" icon="share-social-outline" onPress={sharePlace} />
          <ActionPill
            label="OSM"
            icon="map-outline"
            accessibilityLabel="Ouvrir dans OpenStreetMap"
            onPress={() => {
              Linking.openURL(osmUrl).catch(() => undefined);
            }}
          />
        </View>

        {place.photos && place.photos.length > 0 ? (
          <Section title="Photos">
            <PhotoCarousel photos={place.photos} />
          </Section>
        ) : null}

        {headerLine || place.access_free === true ? (
          <View style={[styles.wrap, { marginTop: -4 }]}>
            {headerLine ? (
              <Text style={[typography.caption, { color: colors.primary, fontSize: 14 }]}>
                {headerLine}
              </Text>
            ) : null}
            {place.access_free === true ? (
              <View
                style={[
                  styles.badge,
                  { backgroundColor: colors.primarySoft, borderRadius: radius.full },
                ]}
              >
                <Ionicons name="checkmark-circle" size={14} color={colors.primary} />
                <Text style={[typography.caption, { color: colors.primary, fontWeight: '700' }]}>
                  Accès libre
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {description ? (
          <Section title="Description">
            <BodyText>{description}</BodyText>
          </Section>
        ) : null}

        {hasAddress ? (
          <Section title="Adresse">
            {address ? <BodyText>{address}</BodyText> : null}
            {cityLine ? <BodyText>{cityLine}</BodyText> : null}
          </Section>
        ) : null}

        {hasType ? (
          <Section title="Type">
            {place.type_name ? <BodyText>{place.type_name}</BodyText> : null}
            {place.type_famille ? <BodyText>{place.type_famille}</BodyText> : null}
          </Section>
        ) : null}

        {natureLabel ? (
          <Section title="Nature">
            <BodyText>{natureLabel}</BodyText>
          </Section>
        ) : null}

        {accessLines.length > 0 ? (
          <Section title="Accès">
            {accessLines.map((line) => (
              <BodyText key={line}>{line}</BodyText>
            ))}
          </Section>
        ) : null}

        {hasSports ? (
          <Section title="Sports et activités">
            {sports.length > 0 ? (
              <View style={styles.wrap}>
                {sports.map((sport) => (
                  <View
                    key={sport.key}
                    style={[
                      styles.sportPill,
                      {
                        backgroundColor: colors.primarySoft,
                        borderRadius: radius.full,
                      },
                    ]}
                  >
                    <Ionicons
                      name={sportIcon(sport.key)}
                      size={14}
                      color={colors.primary}
                    />
                    <Text
                      style={[
                        typography.body,
                        { color: colors.primary, fontSize: 14, fontWeight: '600' },
                      ]}
                    >
                      {sport.label}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            {rawActivities.length > 0 ? (
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Activités déclarées : {rawActivities.join(', ')}
              </Text>
            ) : null}
          </Section>
        ) : null}

        {equipmentCount > 1 ? (
          <Section title="Équipements du site">
            <BodyText>{equipmentCount} équipements sur ce site</BodyText>
            {equipmentEntries.map(([label, count]) => (
              <Row key={label} label={label} value={String(count)} />
            ))}
          </Section>
        ) : null}

        {featureEntries.length > 0 ? (
          <Section title="Équipements">
            {featureEntries.map(([key, value]) => (
              <Row key={key} label={FEATURE_LABELS[key] ?? key} value={formatFeature(value)} />
            ))}
          </Section>
        ) : null}

        {dimensionEntries.length > 0 ? (
          <Section title="Dimensions">
            {dimensionEntries.map(([key, value]) => (
              <Row
                key={key}
                label={DIMENSION_LABELS[key] ?? key}
                value={formatDimension(key, value)}
              />
            ))}
          </Section>
        ) : null}

        {website ? (
          <Section title="Site web">
            {isHttpUrl(website) ? (
              <LinkText label={website} url={website} />
            ) : (
              <BodyText>{website}</BodyText>
            )}
          </Section>
        ) : null}

        {phone ? (
          <Section title="Téléphone">
            <LinkText label={phone} url={`tel:${phone}`} accessibilityLabel={phone} />
          </Section>
        ) : null}

        {openingHours ? (
          <Section title="Horaires">
            <BodyText>{openingHours}</BodyText>
          </Section>
        ) : null}

        <Section title="Sources et licences">
          {place.sources.map((source) => (
            <SourceEntry key={`${source.source}-${source.source_id}`} source={source} />
          ))}
          {updated ? (
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              Dernière mise à jour : {updated}
            </Text>
          ) : null}
        </Section>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    height: 205,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 44,
    overflow: 'hidden',
  },
  heroPark: {
    position: 'absolute',
    width: 210,
    height: 130,
    borderRadius: 70,
    right: -40,
    top: 25,
    opacity: 0.42,
  },
  heroWater: {
    position: 'absolute',
    width: 150,
    height: 90,
    borderRadius: 50,
    left: -35,
    bottom: 18,
    opacity: 0.3,
  },
  heroRoadA: {
    position: 'absolute',
    width: 420,
    height: 18,
    opacity: 0.55,
    transform: [{ rotate: '-16deg' }],
  },
  heroRoadB: {
    position: 'absolute',
    width: 380,
    height: 12,
    opacity: 0.42,
    transform: [{ rotate: '22deg' }],
  },
  heroPin: {
    width: 58,
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
  },
  heroPinShadow: {
    shadowColor: '#0F2A1E',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: -2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  pinBadge: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  coordsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 1,
  },
  closeButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  actionPill: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  sportPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
});
