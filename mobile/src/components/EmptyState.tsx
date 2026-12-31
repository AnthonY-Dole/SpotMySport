import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { useTheme } from '@/theme/ThemeProvider';

type EmptyStateProps = {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function EmptyState({ title, message, actionLabel, onAction }: EmptyStateProps) {
  const { theme } = useTheme();
  const { colors, spacing, radius, typography } = theme;

  return (
    <View style={[styles.container, { padding: spacing.xl, gap: spacing.sm }]}>
      <View
        style={[
          styles.iconCircle,
          { backgroundColor: colors.surfaceAlt, borderRadius: radius.full },
        ]}
      >
        <Ionicons name="compass-outline" size={30} color={colors.textMuted} />
      </View>
      <Text
        style={[typography.subtitle, { color: colors.text, textAlign: 'center', marginTop: 4 }]}
      >
        {title}
      </Text>
      <Text style={[typography.body, { color: colors.textMuted, textAlign: 'center' }]}>
        {message}
      </Text>
      {actionLabel && onAction ? (
        <View style={{ marginTop: spacing.sm }}>
          <Button label={actionLabel} onPress={onAction} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircle: {
    width: 68,
    height: 68,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
