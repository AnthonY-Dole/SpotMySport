import type { ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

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
import { useTheme } from '@/theme/ThemeProvider';

type PlaceDetailContentProps = {
  place: PlaceDetail;
  meta: Meta | null;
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
      style={{ minHeight: 32, justifyContent: 'center' }}
    >
      <Text
        style={[
          theme.typography.body,
          { color: theme.colors.primary, textDecorationLine: 'underline' },
        ]}
      >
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
      <Text style={[typography.subtitle, { color: colors.text }]}>{title}</Text>
      {children}
    </View>
  );
}

function BodyText({ children }: { children: ReactNode }) {
  const { theme } = useTheme();
  return <Text style={[theme.typography.body, { color: theme.colors.text }]}>{children}</Text>;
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
  const label = source.source === 'data_es' ? 'Data ES' : 'OpenStreetMap';
  const updated = source.source_updated_at ? formatDate(source.source_updated_at) : '';
  return (
    <View style={{ gap: 2 }}>
      <BodyText>
        {label} · {source.source_id}
      </BodyText>
      <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
        {source.licence}
        {updated ? ` · Mis à jour le ${updated}` : ''}
      </Text>
      {isHttpUrl(source.source_url) ? (
        <LinkText label={source.source_url} url={source.source_url} />
      ) : (
        <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
          {source.source_url}
        </Text>
      )}
    </View>
  );
}

export function PlaceDetailContent({ place, meta }: PlaceDetailContentProps) {
  const { theme } = useTheme();
  const { colors, spacing, typography } = theme;

  const metaLabels = new Map((meta?.sports ?? []).map((sport) => [sport.key, sport.label]));
  const labelForSport = (key: string) => metaLabels.get(key) ?? SPORT_LABELS[key] ?? sportLabel(key);

  const headerSports = place.sports.length > 0 ? place.sports : [place.primary_sport];
  const siteName = place.site_name && place.site_name !== place.name ? place.site_name : null;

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
  const dimensionEntries = Object.entries(place.dimensions);
  const website = place.website?.trim() || null;
  const phone = place.phone?.trim() || null;
  const openingHours = place.opening_hours?.trim() || null;
  const updated = formatDate(place.updated_at);

  return (
    <View style={{ gap: spacing.lg }}>
      <View style={{ gap: spacing.xs }}>
        <Text style={[typography.title, { color: colors.text }]}>{place.name}</Text>
        {siteName ? (
          <Text style={[typography.subtitle, { color: colors.textMuted }]}>{siteName}</Text>
        ) : null}
        <View style={styles.sportLine}>
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            {headerSports.map(labelForSport).join(' · ')}
          </Text>
          {place.type_famille ? (
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              {place.type_famille}
            </Text>
          ) : null}
        </View>
      </View>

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
                <Text
                  key={sport.key}
                  style={[
                    typography.body,
                    {
                      color: colors.text,
                      borderColor: colors.border,
                      backgroundColor: colors.surfaceAlt,
                      borderRadius: theme.radius.full,
                      paddingHorizontal: spacing.sm,
                      paddingVertical: 2,
                    },
                  ]}
                >
                  {sport.label}
                </Text>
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
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  sportLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});
