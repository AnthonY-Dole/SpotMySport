import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { GestureResponderEvent, LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Meta } from '@/api/types';
import type { SearchFilters } from '@/lib/filters';
import { formatNumber, sportLabel } from '@/lib/format';
import { fonts, gradients } from '@/theme/tokens';
import { useDefaultFilters } from '@/features/filters/DefaultFiltersProvider';
import { useTheme } from '@/theme/ThemeProvider';

type SheetDraft = Pick<
  SearchFilters,
  'sport' | 'radiusKm' | 'typeFamille' | 'accessFree' | 'nature' | 'wheelchair' | 'features'
>;

type FilterSheetProps = {
  visible: boolean;
  filters: SearchFilters;
  meta: Meta | undefined;
  resultCount?: number;
  onApply: (filters: SearchFilters) => void;
  onClose: () => void;
};

const MIN_RADIUS = 5;
const MAX_RADIUS = 50;
const RADIUS_TICKS = [5, 15, 25, 35, 50];

const FALLBACK_NATURES = [
  { key: 'interieur', label: 'Intérieur' },
  { key: 'exterieur', label: 'Extérieur' },
];

function draftFromFilters(filters: SearchFilters): SheetDraft {
  return {
    sport: filters.sport,
    radiusKm: Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, filters.radiusKm ?? 10)),
    typeFamille: filters.typeFamille,
    accessFree: filters.accessFree,
    nature: filters.nature,
    wheelchair: filters.wheelchair,
    features: filters.features ?? [],
  };
}

function FilterChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={{ top: 5, bottom: 5 }}
      style={({ pressed }) => [
        styles.fchip,
        selected
          ? { backgroundColor: '#1F4937', borderColor: '#1F4937' }
          : { backgroundColor: '#FFFEFB', borderColor: '#E9E4DA' },
        { opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Text style={[styles.fchipText, { color: selected ? '#FFFFFF' : '#2A3B30' }]}>{label}</Text>
    </Pressable>
  );
}

function DistanceSlider({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const ratio = (value - MIN_RADIUS) / (MAX_RADIUS - MIN_RADIUS);

  const updateFromEvent = (event: GestureResponderEvent) => {
    if (width <= 0) return;
    const nextRatio = Math.min(1, Math.max(0, event.nativeEvent.locationX / width));
    const raw = MIN_RADIUS + nextRatio * (MAX_RADIUS - MIN_RADIUS);
    const snapped = Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, Math.round(raw / 5) * 5));
    onChange(snapped);
  };

  return (
    <View>
      <View
        style={styles.sliderHit}
        onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={updateFromEvent}
        onResponderMove={updateFromEvent}
      >
        <View style={styles.track}>
          <View style={[styles.trackFill, { width: `${ratio * 100}%` }]} />
        </View>
        <View style={[styles.thumb, { left: Math.max(0, ratio * width - 10) }]} />
      </View>
      <View style={styles.ticks}>
        {RADIUS_TICKS.map((tick) => {
          const percent = ((tick - MIN_RADIUS) / (MAX_RADIUS - MIN_RADIUS)) * 100;
          return (
            <Text
              key={tick}
              style={[styles.tickText, styles.tickLabel, { left: `${percent}%` }]}
            >
              {tick} km
            </Text>
          );
        })}
      </View>
    </View>
  );
}

export function FilterSheet({
  visible,
  filters,
  meta,
  resultCount,
  onApply,
  onClose,
}: FilterSheetProps) {
  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="slide"
      onRequestClose={onClose}
    >
      {visible ? (
        <FilterSheetContent
          filters={filters}
          meta={meta}
          resultCount={resultCount}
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
  resultCount,
  onApply,
  onClose,
}: Omit<FilterSheetProps, 'visible'>) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<SheetDraft>(() => draftFromFilters(filters));
  const { defaults, saveDefaults } = useDefaultFilters();
  const [savedNotice, setSavedNotice] = useState(false);
  const dark = theme.scheme === 'dark';
  const hasLocation = filters.lat !== undefined && filters.lon !== undefined;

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
    onApply({
      ...filters,
      ...draft,
      radiusKm: filters.lat !== undefined || filters.lon !== undefined ? draft.radiusKm : filters.radiusKm,
      features: draft.features ?? [],
    });
  };

  const reset = () => {
    setDraft({
      ...draftFromFilters(defaults),
      radiusKm: 10,
      features: defaults.features ? [...defaults.features] : [],
    });
    setSavedNotice(false);
  };

  const saveAsDefaults = () => {
    saveDefaults({ ...filters, ...draft });
    setSavedNotice(true);
  };

  const natures = meta?.natures && meta.natures.length > 0 ? meta.natures : FALLBACK_NATURES;
  const selectedSportLabel = draft.sport
    ? (meta?.sports.find((sport) => sport.key === draft.sport)?.label ??
      sportLabel(draft.sport))
    : null;
  const sheetTop = insets.top + 212;
  const sheetBottom = Math.max(insets.bottom, 22) + 76;
  const ctaLabel =
    resultCount !== undefined
      ? `Afficher ${formatNumber(resultCount)} spots`
      : 'Afficher les spots';

  return (
    <View style={styles.backdrop}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Fermer les filtres"
      />
      <View style={[styles.sheet, { top: sheetTop, bottom: sheetBottom }]}>
        <LinearGradient
          colors={dark ? ['#16201B', '#111A15'] : gradients.paper}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.sheetSurface}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={[styles.title, { color: dark ? '#F3F6F3' : '#16241C' }]}>Filtres</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Réinitialiser les filtres"
              onPress={reset}
              hitSlop={10}
              style={({ pressed }) => [styles.reset, { opacity: pressed ? 0.7 : 1 }]}
            >
              <Ionicons name="refresh-outline" size={13} color="#C76731" />
              <Text style={styles.resetText}>Réinitialiser</Text>
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Définir ces filtres comme filtres par défaut"
            onPress={saveAsDefaults}
            hitSlop={6}
            style={({ pressed }) => [
              styles.saveDefaults,
              {
                backgroundColor: dark ? '#1B3528' : '#EAF1E7',
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <Ionicons
              name={savedNotice ? 'checkmark-circle' : 'bookmark-outline'}
              size={13}
              color={dark ? '#CDE7D7' : '#24503B'}
            />
            <Text style={[styles.saveDefaultsText, { color: dark ? '#CDE7D7' : '#24503B' }]}>
              {savedNotice ? 'Filtres par défaut enregistrés' : 'Définir comme défauts'}
            </Text>
          </Pressable>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            <View style={styles.group}>
              <View style={styles.labelRow}>
                <Text style={styles.groupLabel}>Activité</Text>
                {selectedSportLabel ? (
                  <View style={styles.valuePill}>
                    <Text style={styles.valuePillText}>{selectedSportLabel}</Text>
                  </View>
                ) : null}
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsRow}
              >
                <FilterChip
                  label="Toutes"
                  selected={draft.sport === undefined}
                  onPress={() => setDraft((current) => ({ ...current, sport: undefined }))}
                />
                {(meta?.sports ?? []).map((sport) => (
                  <FilterChip
                    key={sport.key}
                    label={sport.label}
                    selected={draft.sport === sport.key}
                    onPress={() =>
                      setDraft((current) => ({
                        ...current,
                        sport: current.sport === sport.key ? undefined : sport.key,
                      }))
                    }
                  />
                ))}
              </ScrollView>
            </View>

            <View style={[styles.group, { marginTop: 11 }]}>
              <View style={styles.labelRow}>
                <Text style={styles.groupLabel}>Distance</Text>
                {hasLocation ? (
                  <View style={styles.valuePill}>
                    <Text style={styles.valuePillText}>{draft.radiusKm ?? 10} km</Text>
                  </View>
                ) : null}
              </View>
              {hasLocation ? (
                <DistanceSlider
                  value={draft.radiusKm ?? 10}
                  onChange={(next) => setDraft((current) => ({ ...current, radiusKm: next }))}
                />
              ) : (
                <Text style={[styles.rowSub, { marginTop: 5 }]}>
                  Activez « Autour » sur la carte pour filtrer par distance.
                </Text>
              )}
            </View>

            <View style={[styles.group, { marginTop: 11 }]}>
              <Text style={styles.groupLabel}>Accès libre</Text>
              <View style={styles.segment}>
                {[
                  { label: 'Tous', value: undefined },
                  { label: 'Oui', value: true },
                  { label: 'Non', value: false },
                ].map((option) => {
                  const selected = draft.accessFree === option.value;
                  return (
                    <Pressable
                      key={option.label}
                      accessibilityRole="button"
                      accessibilityLabel={`Accès libre : ${option.label}`}
                      accessibilityState={{ selected }}
                      onPress={() =>
                        setDraft((current) => ({ ...current, accessFree: option.value }))
                      }
                      style={[
                        styles.segmentItem,
                        selected && { backgroundColor: dark ? '#26342C' : '#FFFEFB' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentText,
                          { color: selected ? (dark ? '#F3F6F3' : '#1B3124') : '#6E7A72' },
                        ]}
                      >
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={[styles.group, { marginTop: 11 }]}>
              <Text style={styles.groupLabel}>Nature</Text>
              <View style={styles.segment}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Toutes les natures"
                  accessibilityState={{ selected: draft.nature === undefined }}
                  onPress={() => setDraft((current) => ({ ...current, nature: undefined }))}
                  style={[
                    styles.segmentItem,
                    draft.nature === undefined && {
                      backgroundColor: dark ? '#26342C' : '#FFFEFB',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color:
                          draft.nature === undefined
                            ? dark
                              ? '#F3F6F3'
                              : '#1B3124'
                            : '#6E7A72',
                      },
                    ]}
                  >
                    Toutes
                  </Text>
                </Pressable>
                {natures.map((nature) => {
                  const selected = draft.nature === nature.key;
                  return (
                    <Pressable
                      key={nature.key}
                      accessibilityRole="button"
                      accessibilityLabel={nature.label}
                      accessibilityState={{ selected }}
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
                      style={[
                        styles.segmentItem,
                        selected && { backgroundColor: dark ? '#26342C' : '#FFFEFB' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentText,
                          { color: selected ? (dark ? '#F3F6F3' : '#1B3124') : '#6E7A72' },
                        ]}
                      >
                        {nature.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={[styles.row, { marginTop: 11 }]}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={[styles.rowTitle, { color: dark ? '#F3F6F3' : '#1B2C21' }]}>
                  Accessible PMR
                </Text>
                <Text style={styles.rowSub}>Accès aux personnes à mobilité réduite</Text>
              </View>
              <Pressable
                accessibilityRole="switch"
                accessibilityLabel="Accessible PMR"
                accessibilityState={{ checked: draft.wheelchair === true }}
                onPress={() =>
                  setDraft((current) => ({
                    ...current,
                    wheelchair: current.wheelchair === true ? undefined : true,
                  }))
                }
                hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
              >
                {draft.wheelchair === true ? (
                  <LinearGradient
                    colors={gradients.forest}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.switchTrack}
                  >
                    <View style={[styles.switchKnob, { left: 19 }]} />
                  </LinearGradient>
                ) : (
                  <View style={[styles.switchTrack, { backgroundColor: '#E3DED4' }]}>
                    <View style={[styles.switchKnob, { left: 3 }]} />
                  </View>
                )}
              </Pressable>
            </View>

            {(meta?.type_families ?? []).length > 0 ? (
              <View style={[styles.group, { marginTop: 11 }]}>
                <Text style={styles.groupLabel}>Type d&apos;installation</Text>
                <View style={styles.wrapChips}>
                  {(meta?.type_families ?? []).map((typeFamily) => (
                    <FilterChip
                      key={typeFamily}
                      label={typeFamily}
                      selected={draft.typeFamille === typeFamily}
                      onPress={() =>
                        setDraft((current) => ({
                          ...current,
                          typeFamille:
                            current.typeFamille === typeFamily ? undefined : typeFamily,
                        }))
                      }
                    />
                  ))}
                </View>
              </View>
            ) : null}

            {(meta?.features ?? []).length > 0 ? (
              <View style={[styles.group, { marginTop: 11 }]}>
                <Text style={styles.groupLabel}>Équipements</Text>
                <View style={styles.wrapChips}>
                  {(meta?.features ?? []).map((feature) => (
                    <FilterChip
                      key={feature.key}
                      label={feature.label}
                      selected={(draft.features ?? []).includes(feature.key)}
                      onPress={() => toggleFeature(feature.key)}
                    />
                  ))}
                </View>
              </View>
            ) : null}
          </ScrollView>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ctaLabel}
            onPress={apply}
            style={({ pressed }) => [styles.ctaWrap, { opacity: pressed ? 0.86 : 1 }]}
          >
            <LinearGradient
              colors={gradients.forest}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.cta}
            >
              <Text style={styles.ctaText}>{ctaLabel}</Text>
              <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
            </LinearGradient>
          </Pressable>
        </LinearGradient>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(13,27,19,0.32)',
  },
  sheet: {
    position: 'absolute',
    left: 14,
    right: 14,
    borderRadius: 30,
    overflow: 'hidden',
    shadowColor: '#0D1E14',
    shadowOpacity: 0.32,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 18 },
    elevation: 20,
  },
  sheetSurface: {
    flex: 1,
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D8D2C5',
    marginTop: 10,
  },
  header: {
    marginTop: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 22,
    letterSpacing: -0.6,
  },
  reset: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  resetText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: '#C76731',
  },
  scrollContent: {
    paddingBottom: 84,
  },
  group: {
    marginTop: 12,
  },
  labelRow: {
    height: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  groupLabel: {
    fontFamily: fonts.extrabold,
    fontSize: 10,
    letterSpacing: 0.9,
    color: '#78837B',
    textTransform: 'uppercase',
  },
  valuePill: {
    height: 20,
    paddingHorizontal: 9,
    borderRadius: 999,
    backgroundColor: '#E7EFE4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  valuePillText: {
    fontFamily: fonts.extrabold,
    fontSize: 10.5,
    color: '#24503B',
  },
  chipsRow: {
    marginTop: 7,
    gap: 7,
    paddingRight: 8,
  },
  fchip: {
    height: 35,
    paddingHorizontal: 11,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fchipText: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    letterSpacing: -0.05,
  },
  sliderHit: {
    marginTop: 7,
    height: 32,
    marginHorizontal: 9,
    justifyContent: 'center',
  },
  track: {
    height: 6,
    borderRadius: 99,
    backgroundColor: '#E8E3D9',
    overflow: 'hidden',
  },
  trackFill: {
    height: 6,
    borderRadius: 99,
    backgroundColor: '#1F4937',
  },
  thumb: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 5,
    borderColor: '#1F4937',
    shadowColor: '#0D1E14',
    shadowOpacity: 0.2,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  ticks: {
    marginTop: 2,
    height: 14,
    position: 'relative',
  },
  tickText: {
    fontFamily: fonts.semibold,
    fontSize: 9.5,
    color: '#8D968E',
  },
  tickLabel: {
    position: 'absolute',
    width: 34,
    marginLeft: -17,
    textAlign: 'center',
  },
  segment: {
    marginTop: 7,
    height: 38,
    padding: 4,
    borderRadius: 14,
    backgroundColor: '#EFEBE2',
    flexDirection: 'row',
  },
  segmentItem: {
    flex: 1,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentText: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 12.5,
    letterSpacing: -0.1,
  },
  rowSub: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 10,
    color: '#7A847C',
  },
  switchTrack: {
    width: 42,
    height: 26,
    borderRadius: 999,
    padding: 3,
    justifyContent: 'center',
  },
  switchKnob: {
    position: 'absolute',
    top: 3,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    shadowColor: '#0D1E14',
    shadowOpacity: 0.2,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  wrapChips: {
    marginTop: 7,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  ctaWrap: {
    marginTop: 8,
    borderRadius: 17,
    shadowColor: '#1B4331',
    shadowOpacity: 0.34,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 9 },
    elevation: 10,
  },
  cta: {
    height: 50,
    borderRadius: 17,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  ctaText: {
    fontFamily: fonts.extrabold,
    fontSize: 13.5,
    letterSpacing: -0.15,
    color: '#FFFFFF',
  },
  saveDefaults: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 999,
    marginTop: 6,
  },
  saveDefaultsText: {
    fontFamily: fonts.bold,
    fontSize: 10.5,
  },
});
