import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MIN_TOUCH_TARGET } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

type ChipProps = {
  label: string;
  onPress: () => void;
  selected?: boolean;
  color?: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
  accessibilityLabel?: string;
};

export function Chip({
  label,
  onPress,
  selected = false,
  color,
  icon,
  accessibilityLabel,
}: ChipProps) {
  const { theme } = useTheme();
  const { colors, spacing, radius, typography } = theme;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          minHeight: MIN_TOUCH_TARGET,
          paddingHorizontal: spacing.md,
          borderRadius: radius.full,
          backgroundColor: selected ? colors.primary : colors.surface,
          borderColor: selected ? colors.primary : colors.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      {icon ? (
        <Ionicons name={icon} size={16} color={selected ? colors.onPrimary : colors.text} />
      ) : color ? (
        <View style={[styles.dot, { backgroundColor: selected ? colors.onPrimary : color }]} />
      ) : null}
      <Text
        style={[
          typography.caption,
          { color: selected ? colors.onPrimary : colors.text, fontSize: 14 },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
});
