import { StyleSheet, Text, TextInput, View } from 'react-native';

import { MIN_TOUCH_TARGET } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

type TextFieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  accessibilityLabel?: string;
  autoFocus?: boolean;
  onSubmitEditing?: () => void;
  multiline?: boolean;
  testID?: string;
};

export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  autoFocus,
  onSubmitEditing,
  multiline = false,
  testID,
}: TextFieldProps) {
  const { theme } = useTheme();
  const { colors, spacing, typography } = theme;

  return (
    <View style={{ gap: 6 }}>
      <Text style={[styles.label, { color: colors.textMuted }]}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={accessibilityLabel ?? label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        autoFocus={autoFocus}
        onSubmitEditing={onSubmitEditing}
        returnKeyType={multiline ? 'default' : 'search'}
        multiline={multiline}
        numberOfLines={multiline ? 5 : 1}
        textAlignVertical={multiline ? 'top' : 'center'}
        testID={testID}
        style={[
          styles.input,
          multiline && styles.inputMultiline,
          typography.body,
          {
            minHeight: multiline ? 120 : Math.max(MIN_TOUCH_TARGET, 48),
            paddingHorizontal: spacing.lg,
            paddingVertical: multiline ? 14 : 0,
            borderRadius: multiline ? 18 : 16,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            color: colors.text,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    marginLeft: 4,
    fontFamily: 'Manrope_700Bold',
    fontSize: 11,
  },
  input: {
    borderWidth: 1,
  },
  inputMultiline: {
    minHeight: 120,
  },
});
