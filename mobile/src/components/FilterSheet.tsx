import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { useTheme } from '@/theme/ThemeProvider';
import type { Meta } from '@/api/types';
import type { SearchFilters } from '@/lib/filters';

type SheetDraft = Pick<
  SearchFilters,
  'typeFamille' | 'accessFree' | 'nature' | 'wheelchair' | 'features'
>;

type FilterSheetProps = {
  visible: boolean;
  filters: SearchFilters;
  meta: Meta | undefined;
  onApply: (filters: SearchFilters) => void;
  onClose: () => void;
};

const EMPTY_DRAFT: SheetDraft = { features: [] };

const FALLBACK_NATURES = [
  { key: 'interieur', label: 'Intérieur' },
  { key: 'exterieur', label: 'Extérieur' },
];

function draftFromFilters(filters: SearchFilters): SheetDraft {
  return {
    typeFamille: filters.typeFamille,
    accessFree: filters.accessFree,
    nature: filters.nature,
    wheelchair: filters.wheelchair,
    features: filters.features ?? [],
  };
}

export function FilterSheet({ visible, filters, meta, onApply, onClose }: FilterSheetProps) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      {visible ? (
        <FilterSheetContent
          filters={filters}
          meta={meta}
          onApply={onApply}
          onClose={onClose}
        />
      ) : null}
    </Modal>
  );
}

function FilterSheetContent({
  filters,
  meta,
  onApply,
  onClose,
}: Omit<FilterSheetProps, 'visible'>) {
  const { theme } = useTheme();
  const { colors, spacing, radius, typography } = theme;
  const [draft, setDraft] = useState<SheetDraft>(() => draftFromFilters(filters));

  const toggleFeature = (key: string) => {
    setDraft((current) => {
      const currentFeatures = current.features ?? [];
      return {
        ...current,
        features: currentFeatures.includes(key)
          ? currentFeatures.filter((item) => item !== key)
          : [...currentFeatures, key],
      };
    });
  };

  const apply = () => {
    onApply({ ...filters, ...draft, features: draft.features ?? [] });
  };

  const reset = () => {
    setDraft(EMPTY_DRAFT);
  };

  const natures = meta?.natures && meta.natures.length > 0 ? meta.natures : FALLBACK_NATURES;

  return (
    <View style={styles.backdrop}>
      <Pressable
        style={styles.backdropDismiss}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Fermer les filtres"
      />
      <View
        style={[
          styles.sheet,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderTopLeftRadius: radius.lg,
            borderTopRightRadius: radius.lg,
            padding: spacing.lg,
            gap: spacing.md,
          },
        ]}
      >
        <View style={styles.header}>
          <Text style={[typography.subtitle, { color: colors.text }]}>Filtres</Text>
          <Button label="Fermer" variant="ghost" onPress={onClose} />
        </View>

        <ScrollView contentContainerStyle={{ gap: spacing.lg, paddingBottom: spacing.md }}>
          <View style={{ gap: spacing.sm }}>
            <Text style={[typography.body, { color: colors.text, fontWeight: '600' }]}>
              Type d&apos;installation
            </Text>
            <View style={styles.chipsRow}>
              {(meta?.type_families ?? []).map((typeFamily) => (
                <Chip
                  key={typeFamily}
                  label={typeFamily}
                  selected={draft.typeFamille === typeFamily}
                  onPress={() =>
                    setDraft((current) => ({
                      ...current,
                      typeFamille: current.typeFamille === typeFamily ? undefined : typeFamily,
                    }))
                  }
                />
              ))}
            </View>
          </View>

          <View style={{ gap: spacing.sm }}>
            <Text style={[typography.body, { color: colors.text, fontWeight: '600' }]}>
              Accès libre
            </Text>
            <View style={styles.chipsRow}>
              <Chip
                label="Tous"
                selected={draft.accessFree === undefined}
                onPress={() => setDraft((current) => ({ ...current, accessFree: undefined }))}
              />
              <Chip
                label="Oui"
                selected={draft.accessFree === true}
                onPress={() => setDraft((current) => ({ ...current, accessFree: true }))}
              />
              <Chip
                label="Non"
                selected={draft.accessFree === false}
                onPress={() => setDraft((current) => ({ ...current, accessFree: false }))}
              />
            </View>
          </View>

          <View style={{ gap: spacing.sm }}>
            <Text style={[typography.body, { color: colors.text, fontWeight: '600' }]}>
              Nature
            </Text>
            <View style={styles.chipsRow}>
              {natures.map((nature) => (
                <Chip
                  key={nature.key}
                  label={nature.label}
                  selected={draft.nature === nature.key}
                  onPress={() =>
                    setDraft((current) => ({
                      ...current,
                      nature:
                        current.nature === nature.key
                          ? undefined
                          : nature.key === 'interieur'
                            ? 'interieur'
                            : nature.key === 'exterieur'
                              ? 'exterieur'
                              : undefined,
                    }))
                  }
                />
              ))}
            </View>
          </View>

          <View style={[styles.switchRow, { minHeight: 44 }]}>
            <Text style={[typography.body, { color: colors.text }]}>Accessible PMR</Text>
            <Switch
              accessibilityLabel="Accessible PMR"
              value={draft.wheelchair === true}
              onValueChange={(value) =>
                setDraft((current) => ({ ...current, wheelchair: value ? true : undefined }))
              }
            />
          </View>

          <View style={{ gap: spacing.sm }}>
            <Text style={[typography.body, { color: colors.text, fontWeight: '600' }]}>
              Équipements
            </Text>
            <View style={styles.chipsRow}>
              {(meta?.features ?? []).map((feature) => (
                <Chip
                  key={feature.key}
                  label={feature.label}
                  selected={(draft.features ?? []).includes(feature.key)}
                  onPress={() => toggleFeature(feature.key)}
                />
              ))}
            </View>
          </View>
        </ScrollView>

        <View style={[styles.actions, { gap: spacing.md }]}>
          <View style={{ flex: 1 }}>
            <Button label="Réinitialiser" variant="secondary" onPress={reset} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="Appliquer" onPress={apply} />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  backdropDismiss: {
    flex: 1,
  },
  sheet: {
    maxHeight: '85%',
    borderWidth: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
