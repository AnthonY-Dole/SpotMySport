import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { useTheme } from '@/theme/ThemeProvider';

type ErrorStateProps = {
  message: string;
  onRetry: () => void;
  retryLabel?: string;
};

export function ErrorState({ message, onRetry, retryLabel = 'Réessayer' }: ErrorStateProps) {
  const { theme } = useTheme();
  const { colors, spacing, typography } = theme;

  return (
    <View style={[styles.container, { padding: spacing.xl, gap: spacing.md }]}>
      <Text style={[typography.body, { color: colors.danger, textAlign: 'center' }]}>
        {message}
      </Text>
      <Button label={retryLabel} onPress={onRetry} variant="secondary" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
