import Ionicons from '@expo/vector-icons/Ionicons';
import * as Location from 'expo-location';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import {
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { GestureResponderEvent, LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePlaceCount } from '@/api/queries';
import type { Meta } from '@/api/types';
import type { SearchFilters } from '@/lib/filters';
import { formatNumber } from '@/lib/format';
import {
  highlightSportText,
  normalizeSportText,
  searchSports,
  SPORT_SEARCH_META,
} from '@/lib/sport-search';
import { sportIcon } from '@/lib/sport-icons';
import { fonts, gradients } from '@/theme/tokens';
import { useDefaultFilters } from '@/features/filters/DefaultFiltersProvider';

type SheetDraft = Pick<
  SearchFilters,
  'radiusKm' | 'accessFree' | 'nature' | 'wheelchair' | 'lat' | 'lon'
> & { sports: string[] };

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
const RADIUS_STEP = 5;

const FALLBACK_NATURES = [
  { key: 'interieur', label: 'Intérieur' },
  { key: 'exterieur', label: 'Extérieur' },
];

function draftFromFilters(filters: SearchFilters): SheetDraft {
  return {
    sports: [...(filters.sports ?? [])],
    radiusKm: Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, filters.radiusKm ?? 10)),
    accessFree: filters.accessFree,
    nature: filters.nature,
    wheelchair: filters.wheelchair,
    lat: filters.lat,
    lon: filters.lon,
  };
}

function applyDraft(filters: SearchFilters, draft: SheetDraft): SearchFilters {
  return {
    ...filters,
    ...draft,
    typeFamille: undefined,
    features: [],
    radiusKm: draft.radiusKm,
  };
}

function HighlightedText({
  text,
  query,
  style,
  highlightStyle,
}: {
  text: string;
  query: string;
  style: object;
  highlightStyle: object;
}) {
  const parts = highlightSportText(text, query);
  return (
    <Text style={style} numberOfLines={1}>
      {parts.map((part, index) =>
        part.match ? (
          <Text key={index} style={highlightStyle}>
            {part.text}
          </Text>
        ) : (
          part.text
        ),
      )}
    </Text>
  );
}

function SportRow({
  icon,
  label,
  sub,
  selected,
  query,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  sub: string;
  selected: boolean;
  query: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.sportRow,
        selected && styles.sportRowSelected,
        { opacity: pressed ? 0.75 : 1 },
      ]}
    >
      <View style={[styles.sportIcon, selected && styles.sportIconSelected]}>
        <Ionicons name={icon} size={18} color="#24503B" />
      </View>
      <View style={styles.sportText}>
        <HighlightedText
          text={label}
          query={query}
          style={styles.sportName}
          highlightStyle={styles.highlight}
        />
        {sub ? (
          <HighlightedText
            text={sub}
            query={query}
            style={[styles.sportSub, selected && styles.sportSubSelected]}
            highlightStyle={styles.highlight}
          />
        ) : null}
      </View>
      <View style={[styles.sportRadio, selected && styles.sportRadioSelected]}>
        {selected ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
      </View>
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
    const snapped = Math.min(
      MAX_RADIUS,
      Math.max(MIN_RADIUS, Math.round(raw / RADIUS_STEP) * RADIUS_STEP),
    );
    onChange(snapped);
  };

  const step = (delta: number) => {
    onChange(Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, value + delta)));
  };

  return (
    <View>
      <View style={styles.sliderRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Réduire la distance"
          accessibilityState={{ disabled: value <= MIN_RADIUS }}
          disabled={value <= MIN_RADIUS}
          onPress={() => step(-RADIUS_STEP)}
          style={({ pressed }) => [
            styles.stepButton,
            (pressed || value <= MIN_RADIUS) && { opacity: value <= MIN_RADIUS ? 0.35 : 0.7 },
          ]}
        >
          <Ionicons name="remove" size={20} color="#1F4937" />
        </Pressable>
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
          <View style={[styles.thumb, { left: ratio * Math.max(0, width - 26) }]} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Augmenter la distance"
          accessibilityState={{ disabled: value >= MAX_RADIUS }}
          disabled={value >= MAX_RADIUS}
          onPress={() => step(RADIUS_STEP)}
          style={({ pressed }) => [
            styles.stepButton,
            (pressed || value >= MAX_RADIUS) && { opacity: value >= MAX_RADIUS ? 0.35 : 0.7 },
          ]}
        >
          <Ionicons name="add" size={20} color="#1F4937" />
        </Pressable>
      </View>
      <View style={styles.scale}>
        <Text style={styles.scaleText}>5 km</Text>
        <Text style={styles.scaleText}>25 km</Text>
        <Text style={styles.scaleText}>50 km</Text>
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
  const insets = useSafeAreaInsets();
  const { defaults, saveDefaults } = useDefaultFilters();
  const [draft, setDraft] = useState<SheetDraft>(() => draftFromFilters(filters));
  const [sportQuery, setSportQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const locatingRef = useRef(false);
  const hasLocation = draft.lat !== undefined && draft.lon !== undefined;

  const liveFilters = useMemo(() => applyDraft(filters, draft), [filters, draft]);
  const [debouncedFilters, setDebouncedFilters] = useState<SearchFilters>(liveFilters);
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedFilters(liveFilters), 250);
    return () => clearTimeout(timer);
  }, [liveFilters]);
  const previewCount = usePlaceCount(debouncedFilters);
  const displayCount = previewCount.data ?? resultCount;

  const appliedFilters = (): SearchFilters => liveFilters;

  const apply = () => {
    onApply(liveFilters);
  };

  const ensureLocation = async () => {
    if (locatingRef.current) return;
    locatingRef.current = true;
    setLocating(true);
    setLocationError(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setLocationError('Autorisez la localisation pour filtrer autour de vous.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setDraft((current) => ({
        ...current,
        lat: position.coords.latitude,
        lon: position.coords.longitude,
      }));
    } catch {
      setLocationError('Localisation indisponible. Réessayez.');
    } finally {
      locatingRef.current = false;
      setLocating(false);
    }
  };

  const changeRadius = (next: number) => {
    setDraft((current) => ({ ...current, radiusKm: next }));
    if (draft.lat === undefined || draft.lon === undefined) void ensureLocation();
  };

  useEffect(() => {
    if (draft.lat !== undefined || draft.lon !== undefined) return;
    let cancelled = false;
    void (async () => {
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (cancelled || !permission.granted) return;
      } catch {
        return;
      }
      if (!cancelled) void ensureLocation();
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  const toggleSport = (key: string) => {
    setDraft((current) => ({
      ...current,
      sports: current.sports.includes(key)
        ? current.sports.filter((item) => item !== key)
        : [...current.sports, key],
    }));
  };

  const reset = () => {
    const nextDraft: SheetDraft = {
      ...draftFromFilters(defaults),
      radiusKm: 10,
      lat: draft.lat,
      lon: draft.lon,
    };
    setLocationError(null);
    setDraft(nextDraft);
    setSportQuery('');
    setSavedNotice(false);
  };

  const saveAsDefaults = () => {
    saveDefaults(appliedFilters());
    setSavedNotice(true);
  };

  const natures = meta?.natures && meta.natures.length > 0 ? meta.natures : FALLBACK_NATURES;
  const metaSports = meta?.sports ?? [];
  const queryEmpty = normalizeSportText(sportQuery).length === 0;
  const filteredSports = searchSports(metaSports, sportQuery);
  const resultLabel = `${filteredSports.length} résultat${filteredSports.length > 1 ? 's' : ''}`;
  const sheetTop = insets.top + 6;
  const footerBottom = Math.max(insets.bottom, 20);
  const ctaLabel =
    displayCount !== undefined
      ? `Afficher ${formatNumber(displayCount)} spots`
      : 'Afficher les spots';

  return (
    <View style={styles.backdrop}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Fermer les filtres"
      />
      <View style={[styles.sheet, { top: sheetTop, bottom: 0 }]}>
        <LinearGradient
          colors={gradients.paper}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.sheetSurface}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>Filtres</Text>
            <View style={styles.headerActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Réinitialiser les filtres"
                onPress={reset}
                hitSlop={4}
                style={({ pressed }) => [styles.reset, { opacity: pressed ? 0.7 : 1 }]}
              >
                <Ionicons name="refresh-outline" size={15} color="#C76731" />
                <Text style={styles.resetText}>Réinitialiser</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Fermer les filtres"
                onPress={onClose}
                style={({ pressed }) => [styles.closeButton, { opacity: pressed ? 0.7 : 1 }]}
              >
                <Ionicons name="close" size={20} color="#16241C" />
              </Pressable>
            </View>
          </View>

          <ScrollView
            style={styles.scroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}
          >
            <View style={styles.searchWrap}>
              <View
                style={[
                  styles.searchField,
                  searchFocused && { borderColor: '#2A5A44' },
                ]}
              >
                <Ionicons
                  name="search-outline"
                  size={18}
                  color={searchFocused || sportQuery ? '#1F4937' : '#5F6B63'}
                />
                <TextInput
                  value={sportQuery}
                  onChangeText={setSportQuery}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setSearchFocused(false)}
                  placeholder="Rechercher un sport…"
                  placeholderTextColor="#8C958D"
                  style={styles.searchInput}
                  autoCorrect={false}
                  autoCapitalize="none"
                  returnKeyType="search"
                  accessibilityLabel="Rechercher un sport"
                />
                {sportQuery.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Effacer la recherche"
                    onPress={() => setSportQuery('')}
                    hitSlop={7}
                    style={styles.clearButton}
                  >
                    <Ionicons name="close" size={13} color="#5F6B63" />
                  </Pressable>
                ) : null}
              </View>
            </View>

            <View style={styles.sportPanel}>
              <View style={styles.listHead}>
                <Text style={styles.listHeadText}>
                  {queryEmpty ? 'Tous les sports' : 'Sports pertinents'}
                </Text>
                <Text style={styles.listHeadText}>
                  {queryEmpty
                    ? String(metaSports.length)
                    : resultLabel}
                </Text>
              </View>
              {queryEmpty || filteredSports.length > 0 ? (
                <ScrollView
                  style={styles.sportList}
                  nestedScrollEnabled
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  {queryEmpty ? (
                    <SportRow
                      icon="apps-outline"
                      label="Tous les sports"
                      sub="Aucun sport sélectionné"
                      selected={draft.sports.length === 0}
                      query=""
                      onPress={() => {
                        setDraft((current) => ({ ...current, sports: [] }));
                        Keyboard.dismiss();
                      }}
                    />
                  ) : null}
                  {filteredSports.map((sport) => (
                    <SportRow
                      key={sport.key}
                      icon={sportIcon(sport.key)}
                      label={sport.label}
                      sub={SPORT_SEARCH_META[sport.key]?.sub ?? ''}
                      selected={draft.sports.includes(sport.key)}
                      query={sportQuery}
                      onPress={() => {
                        toggleSport(sport.key);
                        Keyboard.dismiss();
                      }}
                    />
                  ))}
                </ScrollView>
              ) : (
                <View style={styles.noResult}>
                  <Text style={styles.noResultText}>
                    Aucun sport trouvé pour « {sportQuery.trim()} »
                  </Text>
                  <Text style={styles.noResultHint}>
                    Essayez « vélo », « eau », « raquette »…
                  </Text>
                </View>
              )}
            </View>

            <View style={styles.filters}>
              <View style={styles.section}>
                <View style={styles.labelRow}>
                  <Text style={styles.groupLabel}>Distance</Text>
                  <View style={styles.valuePill}>
                    <Text style={styles.valuePillText}>{draft.radiusKm ?? 10} km</Text>
                  </View>
                </View>
                <DistanceSlider value={draft.radiusKm ?? 10} onChange={changeRadius} />
                {!hasLocation || locationError ? (
                  <Text style={[styles.rowSub, { marginTop: 6 }]}>
                    {locating
                      ? 'Recherche de votre position…'
                      : (locationError ?? 'Déplacez le curseur pour filtrer autour de vous.')
                    }
                  </Text>
                ) : null}
              </View>

              <View style={styles.section}>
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
                        hitSlop={{ top: 3, bottom: 3 }}
                        onPress={() =>
                          setDraft((current) => ({ ...current, accessFree: option.value }))
                        }
                        style={[styles.segmentItem, selected && styles.segmentItemSelected]}
                      >
                        <Text
                          style={[
                            styles.segmentText,
                            { color: selected ? '#16241C' : '#68746C' },
                          ]}
                        >
                          {option.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.section}>
                <Text style={styles.groupLabel}>Nature</Text>
                <View style={styles.segment}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Toutes les natures"
                    accessibilityState={{ selected: draft.nature === undefined }}
                    hitSlop={{ top: 3, bottom: 3 }}
                    onPress={() => setDraft((current) => ({ ...current, nature: undefined }))}
                    style={[
                      styles.segmentItem,
                      draft.nature === undefined && styles.segmentItemSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        { color: draft.nature === undefined ? '#16241C' : '#68746C' },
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
                        hitSlop={{ top: 3, bottom: 3 }}
                        onPress={() =>
                          setDraft((current) => ({
                            ...current,
                            nature:
                              current.nature === nature.key
                                ? undefined
                                : nature.key === 'interieur' || nature.key === 'exterieur'
                                  ? nature.key
                                  : undefined,
                          }))
                        }
                        style={[styles.segmentItem, selected && styles.segmentItemSelected]}
                      >
                        <Text
                          style={[
                            styles.segmentText,
                            { color: selected ? '#16241C' : '#68746C' },
                          ]}
                        >
                          {nature.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.pmr}>
                <View style={styles.pmrText}>
                  <Text style={styles.pmrTitle}>Accessible PMR</Text>
                  <Text style={styles.pmrSub}>Accès aux personnes à mobilité réduite</Text>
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
                  style={styles.switchButton}
                >
                  {draft.wheelchair === true ? (
                    <LinearGradient
                      colors={gradients.forest}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.switchTrack}
                    >
                      <View style={[styles.switchKnob, { left: 27 }]} />
                    </LinearGradient>
                  ) : (
                    <View style={[styles.switchTrack, { backgroundColor: '#E3DED4' }]}>
                      <View style={[styles.switchKnob, { left: 3 }]} />
                    </View>
                  )}
                </Pressable>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Définir ces filtres comme filtres par défaut"
                onPress={saveAsDefaults}
                style={({ pressed }) => [styles.saveDefaults, { opacity: pressed ? 0.75 : 1 }]}
              >
                <Ionicons
                  name={savedNotice ? 'checkmark-circle' : 'bookmark-outline'}
                  size={15}
                  color="#24503B"
                />
                <Text style={styles.saveDefaultsText}>
                  {savedNotice ? 'Filtres par défaut enregistrés' : 'Définir comme défauts'}
                </Text>
              </Pressable>
            </View>
          </ScrollView>

          <View style={[styles.ctaFooter, { paddingBottom: footerBottom }]}>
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
                <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
              </LinearGradient>
            </Pressable>
          </View>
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
    left: 0,
    right: 0,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    overflow: 'hidden',
    shadowColor: '#0D1E14',
    shadowOpacity: 0.32,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 18 },
    elevation: 20,
  },
  sheetSurface: {
    flex: 1,
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D8D2C5',
    marginTop: 8,
  },
  header: {
    height: 48,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 24,
    letterSpacing: -0.7,
    color: '#16241C',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  reset: {
    minHeight: 44,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  resetText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#C76731',
  },
  closeButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#EFEBE2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 4,
  },
  searchWrap: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 10,
  },
  searchField: {
    height: 50,
    borderRadius: 16,
    backgroundColor: '#FFFEFB',
    borderWidth: 1.5,
    borderColor: '#E3DED2',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 15,
    paddingRight: 8,
  },
  searchInput: {
    flex: 1,
    height: 48,
    paddingVertical: 0,
    fontFamily: fonts.bold,
    fontSize: 15,
    color: '#16241C',
  },
  clearButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#EFEBE2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sportPanel: {
    marginHorizontal: 20,
    marginBottom: 10,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: '#E7E2D7',
    backgroundColor: '#FFFEFB',
    overflow: 'hidden',
    shadowColor: '#16241C',
    shadowOpacity: 0.04,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  listHead: {
    height: 28,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F7F4ED',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEE9DF',
  },
  listHeadText: {
    fontFamily: fonts.extrabold,
    fontSize: 10,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: '#8D968E',
  },
  sportList: {
    maxHeight: 198,
  },
  sportRow: {
    minHeight: 52,
    paddingLeft: 10,
    paddingRight: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F1EDE4',
  },
  sportRowSelected: {
    backgroundColor: '#EAF2E6',
  },
  sportIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: '#EEF3EA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sportIconSelected: {
    backgroundColor: '#DCEBD5',
  },
  sportText: {
    flex: 1,
    minWidth: 0,
  },
  sportName: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    letterSpacing: -0.1,
    color: '#1B2C21',
  },
  sportSub: {
    marginTop: 1,
    fontFamily: fonts.semibold,
    fontSize: 11.5,
    color: '#8C958D',
  },
  sportSubSelected: {
    color: '#5E7265',
  },
  highlight: {
    backgroundColor: '#FBE3D1',
  },
  sportRadio: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#DCD6C9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sportRadioSelected: {
    backgroundColor: '#1F4937',
    borderColor: '#1F4937',
  },
  noResult: {
    paddingVertical: 18,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  noResultText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: '#7A847C',
    textAlign: 'center',
  },
  noResultHint: {
    marginTop: 4,
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#1F4937',
    textAlign: 'center',
  },
  filters: {
    paddingHorizontal: 20,
  },
  section: {
    marginBottom: 10,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  groupLabel: {
    fontFamily: fonts.extrabold,
    fontSize: 10.5,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
    color: '#77847B',
  },
  valuePill: {
    height: 22,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: '#E6EFE2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  valuePillText: {
    fontFamily: fonts.extrabold,
    fontSize: 12,
    color: '#24503B',
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#E7E2D7',
    backgroundColor: '#FFFEFB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sliderHit: {
    flex: 1,
    height: 44,
    justifyContent: 'center',
  },
  track: {
    height: 8,
    borderRadius: 99,
    backgroundColor: '#E8E3D9',
    overflow: 'hidden',
  },
  trackFill: {
    height: 8,
    borderRadius: 99,
    backgroundColor: '#1F4937',
  },
  thumb: {
    position: 'absolute',
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#FFFFFF',
    borderWidth: 7,
    borderColor: '#1F4937',
    shadowColor: '#0D1E14',
    shadowOpacity: 0.24,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  scale: {
    marginTop: 2,
    marginHorizontal: 54,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  scaleText: {
    fontFamily: fonts.semibold,
    fontSize: 10.5,
    color: '#8D968E',
  },
  segment: {
    height: 46,
    padding: 4,
    borderRadius: 15,
    backgroundColor: '#EFEBE2',
    flexDirection: 'row',
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentItemSelected: {
    backgroundColor: '#FFFEFB',
    shadowColor: '#16241C',
    shadowOpacity: 0.14,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  segmentText: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
  },
  pmr: {
    height: 56,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: '#E7E2D7',
    backgroundColor: '#FFFEFB',
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 9,
  },
  pmrText: {
    flex: 1,
    paddingRight: 8,
  },
  pmrTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 14,
    color: '#16241C',
  },
  pmrSub: {
    marginTop: 1,
    fontFamily: fonts.semibold,
    fontSize: 11,
    color: '#8C958D',
  },
  switchButton: {
    width: 56,
    height: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  switchTrack: {
    width: 54,
    height: 30,
    borderRadius: 999,
    justifyContent: 'center',
  },
  switchKnob: {
    position: 'absolute',
    top: 3,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    shadowColor: '#0D1E14',
    shadowOpacity: 0.24,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  saveDefaults: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    marginTop: 12,
    backgroundColor: '#EAF1E7',
  },
  saveDefaultsText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#24503B',
  },
  rowSub: {
    marginTop: 5,
    fontFamily: fonts.medium,
    fontSize: 12,
    color: '#7A847C',
  },
  ctaFooter: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  ctaWrap: {
    borderRadius: 18,
    shadowColor: '#1B4331',
    shadowOpacity: 0.34,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  cta: {
    height: 56,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  ctaText: {
    fontFamily: fonts.extrabold,
    fontSize: 15.5,
    letterSpacing: -0.2,
    color: '#FFFFFF',
  },
});
