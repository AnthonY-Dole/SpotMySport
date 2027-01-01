import type { ComponentProps, ReactNode } from 'react';
import { Linking, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import type { Meta, PlaceDetail } from '@/api/types';
import { PhotoCarousel } from '@/features/places/PhotoCarousel';
import { openDirections } from '@/lib/directions';
import {
  DIMENSION_LABELS,
  FEATURE_LABELS,
  SPORT_LABELS,
  formatAccessFree,
  formatAccessPublic,
  formatNature,
  formatWheelchair,
} from '@/lib/format';
import { sportIcon } from '@/lib/sport-icons';
import { fonts, softShadow, subtleShadow } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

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

function formatNumber(value: number | string): string {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return String(value);
  if (Number.isInteger(numeric)) return String(numeric);
  return String(numeric).replace('.', ',');
}

function formatDimension(key: string, value: number | string): string {
  const formatted = formatNumber(value);
  if (SURFACE_KEYS.has(key)) return `${formatted} m²`;
  if (METER_KEYS.has(key)) return `${formatted} m`;
  return formatted;
}

function formatFeature(value: boolean | number | string): string {
  if (typeof value === 'boolean') return value ? 'Oui' : 'Non';
  if (typeof value === 'number') return formatNumber(value);
  if (value !== '' && !Number.isNaN(Number(value))) return formatNumber(value);
  return String(value);
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

type ActionPillProps = {
  label: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  onPress: () => void;
  primary?: boolean;
  accessibilityLabel?: string;
};

function ActionPill({ label, icon, onPress, primary = false, accessibilityLabel }: ActionPillProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionPill,
        {
          backgroundColor: primary ? colors.primary : colors.surfaceAlt,
          borderColor: primary ? colors.primary : colors.border,
          opacity: pressed ? 0.78 : 1,
        },
      ]}
    >
      <Ionicons name={icon} size={15} color={primary ? colors.onPrimary : colors.text} />
      <Text style={[styles.actionText, { color: primary ? colors.onPrimary : colors.text }]}>
        {label}
      </Text>
    </Pressable>
  );
}

type SectionProps = {
  title: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
  tone?: 'sage' | 'peach';
  children: ReactNode;
};

function Section({ title, icon, tone = 'sage', children }: SectionProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  const isPeach = tone === 'peach';
  return (
    <View
      style={[
        styles.sectionCard,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          ...subtleShadow,
        },
      ]}
    >
      <View style={styles.sectionHeader}>
        {icon ? (
          <View
            style={[
              styles.sectionIcon,
              { backgroundColor: isPeach ? colors.accentSoft : colors.primarySoft },
            ]}
          >
            <Ionicons name={icon} size={14} color={isPeach ? colors.accent : colors.primary} />
          </View>
        ) : null}
        <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>{title}</Text>
      </View>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function BodyText({ children }: { children: ReactNode }) {
  const { theme } = useTheme();
  return <Text style={[styles.bodyText, { color: theme.colors.text }]}>{children}</Text>;
}

function Row({ label, value }: { label: string; value: string }) {
  const { theme } = useTheme();
  const { colors } = theme;
  return (
    <View style={[styles.row, { borderTopColor: colors.border }]}>
      <Text style={[styles.rowLabel, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[styles.rowValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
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
      style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
    >
      <Text style={[styles.linkText, { color: theme.colors.primary }]}>{label}</Text>
    </Pressable>
  );
}

type DashboardCardProps = {
  kicker: string;
  value: string;
  subtitle: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  tone?: 'sage' | 'peach';
};

function DashboardCard({ kicker, value, subtitle, icon, tone = 'sage' }: DashboardCardProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  const isPeach = tone === 'peach';
  return (
    <View
      style={[
        styles.dashboardCard,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          ...subtleShadow,
        },
      ]}
    >
      <View style={styles.dashboardHeader}>
        <View
          style={[
            styles.dashboardIcon,
            { backgroundColor: isPeach ? colors.accentSoft : colors.primarySoft },
          ]}
        >
          <Ionicons name={icon} size={12} color={isPeach ? colors.accent : colors.primary} />
        </View>
        <Text style={[styles.dashboardKicker, { color: colors.textMuted }]}>{kicker}</Text>
      </View>
      <Text style={[styles.dashboardValue, { color: colors.text }]}>{value}</Text>
      <Text style={[styles.dashboardSub, { color: colors.textMuted }]}>{subtitle}</Text>
    </View>
  );
}

type PlaceDetailContentProps = {
  place: PlaceDetail;
  meta: Meta | null;
  onClose?: () => void;
  embedded?: boolean;
};

export function PlaceDetailContent({
  place,
  meta,
  onClose,
  embedded = false,
}: PlaceDetailContentProps) {
  const { theme } = useTheme();
  const { colors } = theme;

  const metaLabels = new Map<string, string>();
  for (const item of meta?.sports ?? []) {
    metaLabels.set(item.key, item.label);
  }
  const labelForSport = (key: string | null | undefined): string => {
    if (!key) return '';
    return metaLabels.get(key) ?? SPORT_LABELS[key] ?? key;
  };

  const headerSports =
    place.sports.length > 0 ? place.sports : place.primary_sport ? [place.primary_sport] : [];
  const siteName =
    place.site_name && place.site_name.trim().toLowerCase() !== place.name.trim().toLowerCase()
      ? place.site_name.trim()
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
  const sports = place.sports.map((key) => ({
    key,
    label: labelForSport(key),
    icon: sportIcon(key),
  }));
  const rawActivities = place.raw_activities.map((item) => item.trim()).filter(Boolean);
  const hasSports = sports.length > 0 || rawActivities.length > 0;
  const featureEntries = Object.entries(place.features ?? {});
  const equipmentEntries = Object.entries(place.equipment_breakdown ?? {});
  const equipmentCount = place.equipment_count ?? 1;
  const dimensionEntries = Object.entries(place.dimensions ?? {});
  const website = place.website?.trim() || null;
  const phone = place.phone?.trim() || null;
  const openingHours = place.opening_hours?.trim() || null;
  const headerLine = [
    headerSports.map(labelForSport).filter(Boolean).join(' · '),
    place.type_famille,
  ]
    .filter(Boolean)
    .join(' · ');
  const coordinates = `${Math.abs(place.lat).toFixed(4)}° ${place.lat >= 0 ? 'N' : 'S'}, ${Math.abs(place.lon).toFixed(4)}° ${place.lon >= 0 ? 'E' : 'O'}`;

  const sharePlace = () => {
    Share.share({
      message: `${place.name}\n${coordinates}`,
    }).catch(() => undefined);
  };

  const accessValue =
    place.access_free === true ? 'Oui' : place.access_free === false ? 'Non' : '—';
  const accessSubtitle =
    place.access_free === true
      ? 'Entrée gratuite'
      : place.access_free === false
        ? 'Accès restreint'
        : 'Non renseigné';
  const hasAccessCard =
    place.access_free !== null && place.access_free !== undefined
      ? true
      : accessLines.length > 0;
  const pmrValue =
    place.wheelchair === true ? 'Oui' : place.wheelchair === false ? 'Non' : '—';
  const pmrSubtitle =
    place.wheelchair === true
      ? 'Accès adapté'
      : place.wheelchair === false
        ? 'Accès réduit'
        : 'Non renseigné';
  const hasPmrCard = place.wheelchair !== null && place.wheelchair !== undefined;
  const typeValue = place.type_name ?? place.type_famille ?? '—';
  const typeSubtitle =
    place.type_famille && place.type_famille !== place.type_name
      ? place.type_famille
      : 'Installation sportive';

  return (
    <View style={{ backgroundColor: colors.background }}>
      {!embedded ? (
        <View testID="place-hero" style={[styles.hero, { backgroundColor: colors.primarySoft }]}>
          <View style={styles.heroOrbLarge} />
          <View style={styles.heroOrbSmall} />
          <View style={[styles.heroPin, { backgroundColor: colors.accent, ...softShadow }]}>
            <Ionicons name="location" size={30} color="#FFFFFF" />
          </View>
        </View>
      ) : null}

      <View
        style={[
          styles.surface,
          {
            backgroundColor: colors.background,
            marginTop: embedded ? 0 : -26,
            paddingTop: embedded ? 6 : 8,
          },
        ]}
      >
        {!embedded ? <View style={[styles.handle, { backgroundColor: '#D8D2C5' }]} /> : null}

        <View style={styles.headerRow}>
          <View style={[styles.pinBadge, { backgroundColor: colors.accentSoft }]}>
            <Ionicons name="location" size={21} color={colors.accent} />
          </View>
          <View style={styles.headerText}>
            <Text style={[styles.title, { color: colors.text }]}>{place.name}</Text>
            {siteName ? (
              <Text style={[styles.siteName, { color: colors.textMuted }]}>{siteName}</Text>
            ) : null}
            <View style={styles.coordsRow}>
              <Ionicons name="navigate-outline" size={13} color={colors.textMuted} />
              <Text style={[styles.coords, { color: colors.textMuted }]}>{coordinates}</Text>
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
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.actionsRow}>
          <ActionPill
            label="Naviguer"
            icon="navigate-outline"
            primary
            accessibilityLabel="Naviguer vers ce lieu"
            onPress={() => {
              openDirections({
                lat: place.lat,
                lon: place.lon,
                name: place.name,
              });
            }}
          />
          <ActionPill label="Partager" icon="share-social-outline" onPress={sharePlace} />
        </View>

        {headerLine || place.access_free === true ? (
          <View style={styles.tagsRow}>
            {headerLine ? (
              <Text style={[styles.headerLine, { color: colors.primary }]}>{headerLine}</Text>
            ) : null}
            {place.access_free === true ? (
              <View style={[styles.accessBadge, { backgroundColor: colors.primarySoft }]}>
                <Ionicons name="checkmark-circle" size={13} color={colors.primary} />
                <Text style={[styles.accessBadgeText, { color: colors.primary }]}>Accès libre</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {place.photos && place.photos.length > 0 ? (
          <Section title="Photos" icon="images-outline" tone="peach">
            <PhotoCarousel photos={place.photos} />
          </Section>
        ) : null}

        {hasAccessCard || natureLabel || hasType || hasPmrCard ? (
          <View style={styles.dashboardGrid}>
            {hasAccessCard ? (
              <DashboardCard
                kicker="Accès libre"
                value={accessValue}
                subtitle={accessSubtitle}
                icon="checkmark-circle-outline"
                tone="sage"
              />
            ) : null}
            {natureLabel ? (
              <DashboardCard
                kicker="Nature"
                value={natureLabel}
                subtitle={natureLabel === 'Extérieur' ? 'Plein air' : 'En intérieur'}
                icon="leaf-outline"
                tone="peach"
              />
            ) : null}
            {hasType ? (
              <DashboardCard
                kicker="Type"
                value={typeValue}
                subtitle={typeSubtitle}
                icon="business-outline"
                tone="sage"
              />
            ) : null}
            {hasPmrCard ? (
              <DashboardCard
                kicker="PMR"
                value={pmrValue}
                subtitle={pmrSubtitle}
                icon="accessibility-outline"
                tone="peach"
              />
            ) : null}
          </View>
        ) : null}

        {hasAddress ? (
          <Section title="Adresse" icon="location-outline" tone="sage">
            {address ? <BodyText>{address}</BodyText> : null}
            {cityLine ? <BodyText>{cityLine}</BodyText> : null}
          </Section>
        ) : null}

        {description ? (
          <Section title="Description" icon="document-text-outline" tone="peach">
            <BodyText>{description}</BodyText>
          </Section>
        ) : null}

        {accessLines.length > 0 ? (
          <Section title="Accès" icon="shield-checkmark-outline" tone="sage">
            {accessLines.map((line) => (
              <View key={line} style={styles.accessLine}>
                <Ionicons name="checkmark-circle-outline" size={15} color={colors.primary} />
                <Text style={[styles.accessLineText, { color: colors.text }]}>{line}</Text>
              </View>
            ))}
          </Section>
        ) : null}

        {hasSports ? (
          <Section title="Sports et activités" icon="football-outline" tone="peach">
            {sports.length > 0 ? (
              <View style={styles.wrap}>
                {sports.map((sport) => (
                  <View
                    key={sport.key}
                    style={[styles.sportPill, { backgroundColor: colors.primarySoft }]}
                  >
                    <Ionicons name={sport.icon} size={14} color={colors.primary} />
                    <Text style={[styles.sportPillText, { color: colors.primary }]}>
                      {sport.label}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            {rawActivities.length > 0 ? (
              <Text style={[styles.activitiesText, { color: colors.textMuted }]}>
                Activités déclarées : {rawActivities.join(', ')}
              </Text>
            ) : null}
          </Section>
        ) : null}

        {equipmentCount > 1 ? (
          <Section title="Équipements du site" icon="business-outline" tone="sage">
            <BodyText>{equipmentCount} équipements sur ce site</BodyText>
            {equipmentEntries.map(([key, count]) => (
              <Row key={key} label={key} value={String(count)} />
            ))}
          </Section>
        ) : null}

        {featureEntries.length > 0 ? (
          <Section title="Équipements" icon="construct-outline" tone="sage">
            {featureEntries.map(([key, value]) => (
              <Row
                key={key}
                label={FEATURE_LABELS[key] ?? key}
                value={formatFeature(value as boolean | number | string)}
              />
            ))}
          </Section>
        ) : null}

        {dimensionEntries.length > 0 ? (
          <Section title="Dimensions" icon="resize-outline" tone="peach">
            <View style={styles.dimensionGrid}>
              {dimensionEntries.map(([key, value]) => (
                <View
                  key={key}
                  style={[
                    styles.dimensionItem,
                    { backgroundColor: colors.background, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.dimensionLabel, { color: colors.textMuted }]}>
                    {DIMENSION_LABELS[key] ?? key}
                  </Text>
                  <Text style={[styles.dimensionValue, { color: colors.text }]}>
                    {formatDimension(key, value as number | string)}
                  </Text>
                </View>
              ))}
            </View>
          </Section>
        ) : null}

        {website ? (
          <Section title="Site web" icon="globe-outline" tone="sage">
            {isHttpUrl(website) ? (
              <LinkText label={website} url={website} />
            ) : (
              <BodyText>{website}</BodyText>
            )}
          </Section>
        ) : null}

        {phone ? (
          <Section title="Téléphone" icon="call-outline" tone="peach">
            <LinkText label={phone} url={`tel:${phone}`} accessibilityLabel={phone} />
          </Section>
        ) : null}

        {openingHours ? (
          <Section title="Horaires" icon="time-outline" tone="sage">
            <BodyText>{openingHours}</BodyText>
          </Section>
        ) : null}

      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    height: 205,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  heroOrbLarge: {
    position: 'absolute',
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(204,217,182,0.5)',
    top: -90,
    left: -70,
  },
  heroOrbSmall: {
    position: 'absolute',
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(255,254,250,0.55)',
    bottom: -40,
    right: -30,
  },
  heroPin: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
  },
  surface: {
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: 18,
    paddingBottom: 40,
    gap: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  pinBadge: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 23,
    lineHeight: 28,
    letterSpacing: -0.65,
  },
  siteName: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  coordsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 5,
  },
  coords: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    letterSpacing: -0.1,
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  actionPill: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
  },
  actionText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    letterSpacing: -0.15,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: -2,
  },
  headerLine: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
    letterSpacing: -0.15,
  },
  accessBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  accessBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 10.5,
  },
  dashboardGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  dashboardCard: {
    flexBasis: '47%',
    flexGrow: 1,
    borderRadius: 20,
    borderWidth: 1,
    padding: 13,
    gap: 3,
  },
  dashboardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  dashboardIcon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dashboardKicker: {
    fontFamily: fonts.extrabold,
    fontSize: 9.5,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  dashboardValue: {
    fontFamily: fonts.extrabold,
    fontSize: 19,
    lineHeight: 24,
    letterSpacing: -0.5,
  },
  dashboardSub: {
    fontFamily: fonts.medium,
    fontSize: 10.5,
    lineHeight: 14,
  },
  sectionCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 14,
    gap: 9,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  sectionIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 10.5,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  sectionBody: {
    gap: 7,
  },
  bodyText: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 21,
  },
  linkText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 21,
    textDecorationLine: 'underline',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
    paddingTop: 7,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rowLabel: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
  },
  rowValue: {
    flex: 1,
    textAlign: 'right',
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
  },
  accessLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  accessLineText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    lineHeight: 20,
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  sportPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  sportPillText: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
    letterSpacing: -0.1,
  },
  activitiesText: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    lineHeight: 17,
  },
  dimensionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  dimensionItem: {
    flexBasis: '47%',
    flexGrow: 1,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 9,
    gap: 2,
  },
  dimensionLabel: {
    fontFamily: fonts.semibold,
    fontSize: 10.5,
    lineHeight: 14,
  },
  dimensionValue: {
    fontFamily: fonts.monoMedium,
    fontSize: 15,
    lineHeight: 20,
  },
});
