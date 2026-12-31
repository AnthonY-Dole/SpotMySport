import { View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';

type SkeletonProps = {
  width?: number | `${number}%`;
  height?: number;
  radius?: number;
};

export function Skeleton({ width = '100%', height = 16, radius = 12 }: SkeletonProps) {
  const { theme } = useTheme();

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width,
        height,
        borderRadius: radius,
        backgroundColor: theme.colors.surfaceAlt,
      }}
    />
  );
}
