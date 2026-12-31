import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { fonts, softShadow } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

type SearchPillProps = {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  accessibilityLabel: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
  right?: ReactNode;
  testID?: string;
  onFocus?: () => void;
  onBlur?: () => void;
  onSubmitEditing?: () => void;
  autoFocus?: boolean;
};

export function SearchPill({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  icon = 'search',
  right,
  testID,
  onFocus,
  onBlur,
  onSubmitEditing,
  autoFocus,
}: SearchPillProps) {
  const { theme } = useTheme();
  const { colors } = theme;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.scheme === 'dark' ? colors.surface : 'rgba(255,254,250,0.96)',
          borderColor: theme.scheme === 'dark' ? colors.border : 'rgba(255,255,255,0.92)',
          paddingRight: right ? 10 : 12,
          ...softShadow,
        },
      ]}
    >
      <Ionicons name={icon} size={19} color="#6D7971" />
      <TextInput
        accessibilityLabel={accessibilityLabel}
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        onBlur={onBlur}
        onSubmitEditing={onSubmitEditing}
        autoFocus={autoFocus}
        placeholder={placeholder}
        placeholderTextColor="#7A847C"
        selectionColor={colors.accent}
        cursorColor={colors.accent}
        returnKeyType="search"
        testID={testID}
        style={[styles.input, { color: theme.scheme === 'dark' ? colors.text : '#17271E' }]}
      />
      {value.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Effacer la recherche"
          onPress={() => onChangeText('')}
          hitSlop={8}
          style={styles.clear}
        >
          <Ionicons name="close" size={15} color="#6A766E" />
        </Pressable>
      ) : null}
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 18,
    paddingLeft: 15,
    shadowColor: '#0F2016',
    shadowOpacity: 0.24,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  input: {
    flex: 1,
    height: 48,
    paddingVertical: 0,
    fontFamily: fonts.bold,
    fontSize: 13.8,
    letterSpacing: -0.15,
  },
  clear: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#F0ECE3',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
