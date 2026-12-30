import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MIN_TOUCH_TARGET } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

type ChipProps = {
  label: string;
  onPress: () => void;
  selected?: boolean;
  color?: string;
  accessibilityLabel?: string;
};

export function Chip({ label, onPress, selected = false, color, accessibilityLabel }: ChipProps) {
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
          backgroundColor: selected ? colors.primary : colors.surfaceAlt,
          borderColor: selected ? colors.primary : colors.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      {color ? (
        <View style={[styles.dot, { backgroundColor: color }]} />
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
    width: 10,
    height: 10,
    borderRadius: 5,
  },
});
