import type { ReactNode } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';

import { MIN_TOUCH_TARGET } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

type LinkRowProps = {
  label: string;
  url: string;
};

function LinkRow({ label, url }: LinkRowProps) {
  const { theme } = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={() => {
        Linking.openURL(url).catch(() => undefined);
      }}
      style={{ minHeight: MIN_TOUCH_TARGET, justifyContent: 'center' }}
    >
      <Text style={[theme.typography.body, { color: theme.colors.primary, fontWeight: '600' }]}>
        {label}
      </Text>
    </Pressable>
  );
}

type SectionProps = {
  title: string;
  children: ReactNode;
};

function Section({ title, children }: SectionProps) {
  const { theme } = useTheme();
  const { colors, spacing, typography } = theme;
  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={[typography.subtitle, { color: colors.text }]}>{title}</Text>
      {children}
    </View>
  );
}

export default function SourcesScreen() {
  const { theme } = useTheme();
  const { colors, spacing, typography } = theme;
  const body = [typography.body, { color: colors.text }];

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.xl }}
    >
      <Section title="Data ES">
        <Text style={body}>
          Recensement des équipements sportifs du ministère chargé des Sports, publié sur
          equipements.sports.gouv.fr. Source de référence des fiches (nom, adresse, sports, accès,
          équipements).
        </Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          Licence Ouverte / Etalab 2.0
        </Text>
        <LinkRow label="equipements.sports.gouv.fr" url="https://equipements.sports.gouv.fr" />
      </Section>

      <Section title="OpenStreetMap">
        <Text style={body}>
          Données cartographiques collaboratives, utilisées pour enrichir les fiches (site web,
          téléphone, horaires, accessibilité, description) et ajouter des lieux absents de Data ES.
        </Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>ODbL 1.0</Text>
        <LinkRow
          label="www.openstreetmap.org/copyright"
          url="https://www.openstreetmap.org/copyright"
        />
      </Section>

      <Section title="OpenFreeMap">
        <Text style={body}>
          Fond de carte et styles clair/sombre, sans clé d&apos;API. © OpenStreetMap contributors.
        </Text>
        <LinkRow label="openfreemap.org" url="https://openfreemap.org" />
      </Section>

      <Section title="Données absentes">
        <Text style={body}>
          Aucune photo n&apos;est disponible dans les sources. Les horaires et le téléphone ne sont
          renseignés que lorsqu&apos;OpenStreetMap les fournit. « Accès libre : non » ne signifie
          pas que l&apos;accès est payant : l&apos;information n&apos;est pas connue.
        </Text>
      </Section>
    </ScrollView>
  );
}
