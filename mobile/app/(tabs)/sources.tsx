import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Chip } from '@/components/Chip';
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
      style={({ pressed }) => ({
        minHeight: MIN_TOUCH_TARGET,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text
        style={[
          theme.typography.body,
          { color: theme.colors.primary, fontWeight: '600', flexShrink: 1 },
        ]}
      >
        {label}
      </Text>
      <Ionicons name="open-outline" size={15} color={theme.colors.primary} />
    </Pressable>
  );
}

type SectionProps = {
  title: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  children: ReactNode;
};

function Section({ title, icon, children }: SectionProps) {
  const { theme } = useTheme();
  const { colors, spacing, radius, typography } = theme;
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        padding: spacing.lg,
        gap: spacing.sm,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View
          style={{
            width: 34,
            height: 34,
            borderRadius: radius.full,
            backgroundColor: colors.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={icon} size={18} color={colors.primary} />
        </View>
        <Text style={[typography.subtitle, { color: colors.text, fontSize: 17 }]}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

export default function SourcesScreen() {
  const { theme, toggle } = useTheme();
  const scheme = theme.scheme;
  const { colors, spacing, typography } = theme;
  const insets = useSafeAreaInsets();
  const body = [typography.body, { color: colors.text }];
  const bottomInset = Math.max(insets.bottom, 22) + 80;

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{
        paddingTop: insets.top + spacing.md,
        paddingHorizontal: spacing.md,
        paddingBottom: bottomInset,
        gap: spacing.md,
      }}
    >
      <View style={styles.headerRow}>
        <Text style={[typography.title, { color: colors.text }]}>Infos</Text>
        <Chip
          label={scheme === 'dark' ? 'Mode clair' : 'Mode sombre'}
          icon={scheme === 'dark' ? 'sunny-outline' : 'moon-outline'}
          accessibilityLabel={
            scheme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'
          }
          onPress={toggle}
        />
      </View>

      <Section title="Data ES" icon="server-outline">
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

      <Section title="OpenStreetMap" icon="map-outline">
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

      <Section title="OpenFreeMap" icon="layers-outline">
        <Text style={body}>
          Fond de carte et styles clair/sombre, sans clé d&apos;API. © OpenStreetMap contributors.
        </Text>
        <LinkRow label="openfreemap.org" url="https://openfreemap.org" />
      </Section>

      <Section title="Données absentes" icon="information-circle-outline">
        <Text style={body}>
          Aucune photo n&apos;est disponible dans les sources. Les horaires et le téléphone ne sont
          renseignés que lorsqu&apos;OpenStreetMap les fournit. « Accès libre : non » ne signifie
          pas que l&apos;accès est payant : l&apos;information n&apos;est pas connue.
        </Text>
      </Section>
    </ScrollView>
  );
}

const styles = {
  headerRow: {
    flexDirection: 'column' as const,
    alignItems: 'flex-start' as const,
    gap: 10,
  },
};
