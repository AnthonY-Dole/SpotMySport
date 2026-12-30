import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import { usePlace } from '@/api/queries';
import type { MapPlaceProperties, Meta } from '@/api/types';
import { ErrorState } from '@/components/ErrorState';
import { Skeleton } from '@/components/Skeleton';
import {
  getSheetMetrics,
  resolveSheetSnap,
  sheetTargetOffset,
  shouldCaptureSheetDrag,
} from '@/features/map/sheet-layout';
import { PlaceDetailContent } from '@/features/places/PlaceDetailContent';
import { sportLabel } from '@/lib/format';
import { softShadow } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

type PlaceSheetProps = {
  placeId: number;
  summary: MapPlaceProperties;
  meta: Meta | undefined;
  onClose: () => void;
};

export function PlaceSheet({ placeId, summary, meta, onClose }: PlaceSheetProps) {
  const { theme } = useTheme();
  const { colors, spacing, radius, typography } = theme;
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const metrics = getSheetMetrics(height, insets.top);
  const metricsRef = useRef(metrics);
  const scrollYRef = useRef(0);

  const [translateY] = useState(() => new Animated.Value(metrics.sheetHeight));
  const startRef = useRef(metrics.collapsedOffset);
  const movedRef = useRef(false);
  const expandedRef = useRef(false);
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    metricsRef.current = metrics;
    onCloseRef.current = onClose;
  }, [metrics, onClose]);

  const placeQuery = usePlace(placeId);

  useEffect(() => {
    Animated.spring(translateY, {
      toValue: sheetTargetOffset(expandedRef.current, metricsRef.current),
      useNativeDriver: true,
      friction: 9,
      tension: 60,
    }).start();
  }, [metrics.collapsedOffset, translateY]);

  function snapTo(next: boolean) {
    expandedRef.current = next;
    setExpanded(next);
    Animated.spring(translateY, {
      toValue: sheetTargetOffset(next, metricsRef.current),
      useNativeDriver: true,
      friction: 9,
      tension: 60,
    }).start();
  }

  function closeSheet() {
    if (closingRef.current) return;
    closingRef.current = true;
    Animated.timing(translateY, {
      toValue: metricsRef.current.sheetHeight,
      duration: 180,
      useNativeDriver: true,
    }).start(() => onCloseRef.current());
  }

  function onGrant() {
    movedRef.current = false;
    translateY.stopAnimation((value) => {
      startRef.current = value;
    });
  }

  function onMove(_: unknown, gesture: { dy: number }) {
    if (Math.abs(gesture.dy) > 2) movedRef.current = true;
    const { sheetHeight } = metricsRef.current;
    translateY.setValue(Math.min(sheetHeight, Math.max(0, startRef.current + gesture.dy)));
  }

  function settle(gesture: { dy: number; vy: number }) {
    const { collapsedOffset, sheetHeight } = metricsRef.current;
    const current = Math.min(sheetHeight, Math.max(0, startRef.current + gesture.dy));
    const snap = resolveSheetSnap({
      expanded: expandedRef.current,
      current,
      vy: gesture.vy,
      collapsedOffset,
    });
    if (snap === 'closed') closeSheet();
    else snapTo(snap === 'expanded');
  }

  const handlePan = useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: onGrant,
        onPanResponderMove: onMove,
        onPanResponderRelease: (_, gesture) => {
          if (!movedRef.current || (Math.abs(gesture.dy) < 6 && Math.abs(gesture.dx) < 6)) {
            snapTo(!expandedRef.current);
          } else {
            settle(gesture);
          }
        },
        onPanResponderTerminate: (_, gesture) => settle(gesture),
      }),
    // Handlers only read refs and stable values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const outerPan = useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, gesture) =>
          shouldCaptureSheetDrag({
            expanded: expandedRef.current,
            scrollY: scrollYRef.current,
            dx: gesture.dx,
            dy: gesture.dy,
          }),
        onMoveShouldSetPanResponder: (_, gesture) =>
          !expandedRef.current &&
          Math.abs(gesture.dy) > 10 &&
          Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderGrant: onGrant,
        onPanResponderMove: onMove,
        onPanResponderRelease: (_, gesture) => settle(gesture),
        onPanResponderTerminate: (_, gesture) => settle(gesture),
      }),
    // Handlers only read refs and stable values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const errorMessage =
    placeQuery.error instanceof ApiError
      ? placeQuery.error.message
      : 'Impossible de charger la fiche de ce lieu.';

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Animated.View
        {...outerPan.panHandlers}
        style={[
          styles.sheet,
          {
            height: metrics.sheetHeight,
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.xl,
            borderTopRightRadius: radius.xl,
            transform: [{ translateY }],
            ...softShadow,
          },
        ]}
      >
        <View
          {...handlePan.panHandlers}
          accessible
          accessibilityRole="button"
          accessibilityLabel={expanded ? 'Réduire le panneau' : 'Agrandir le panneau'}
          accessibilityState={{ expanded }}
          onAccessibilityTap={() => snapTo(!expandedRef.current)}
          style={styles.handleBar}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
        </View>

        {!placeQuery.data ? (
          <View style={[styles.fallbackHeader, { paddingHorizontal: spacing.lg, gap: spacing.md }]}>
            <Text style={[typography.title, styles.fallbackTitle, { color: colors.text }]}>
              {summary.name}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fermer"
              onPress={closeSheet}
              hitSlop={6}
              style={[
                styles.closeButton,
                { backgroundColor: colors.surfaceAlt, borderRadius: radius.full },
              ]}
            >
              <Ionicons name="close" size={19} color={colors.text} />
            </Pressable>
          </View>
        ) : null}

        <ScrollView
          scrollEnabled={expanded}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={(event) => {
            scrollYRef.current = event.nativeEvent.contentOffset.y;
          }}
          contentContainerStyle={{ paddingBottom: insets.bottom + 84 }}
        >
          {placeQuery.isPending ? (
            <View style={{ paddingHorizontal: spacing.lg, gap: spacing.md }}>
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                {sportLabel(summary.primary_sport)}
                {summary.city_name ? ` · ${summary.city_name}` : ''}
              </Text>
              <Skeleton width="70%" height={22} />
              <Skeleton width="45%" height={14} />
              <Skeleton height={84} />
              <Skeleton height={84} />
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Chargement de la fiche…
              </Text>
            </View>
          ) : placeQuery.isError ? (
            <ErrorState message={errorMessage} onRetry={() => void placeQuery.refetch()} />
          ) : placeQuery.data ? (
            <PlaceDetailContent
              place={placeQuery.data}
              meta={meta ?? null}
              onClose={closeSheet}
              embedded
            />
          ) : null}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  handleBar: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  fallbackHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 12,
  },
  fallbackTitle: {
    flex: 1,
    fontSize: 22,
  },
  closeButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
