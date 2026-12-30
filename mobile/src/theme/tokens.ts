import type { TextStyle } from 'react-native';

import sportColorsJson from '@/theme/sport-colors.json';

export type ColorScheme = 'light' | 'dark';

export type ThemeColors = {
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  primary: string;
  onPrimary: string;
  border: string;
  danger: string;
  success: string;
};

export type Theme = {
  scheme: ColorScheme;
  colors: ThemeColors;
  spacing: { xs: number; sm: number; md: number; lg: number; xl: number };
  radius: { sm: number; md: number; lg: number; full: number };
  typography: Record<'title' | 'subtitle' | 'body' | 'caption', TextStyle>;
};

// Every interactive control must be at least 44x44 logical pixels.
export const MIN_TOUCH_TARGET = 44;

const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
const radius = { sm: 8, md: 12, lg: 20, full: 999 } as const;
const typography: Theme['typography'] = {
  title: { fontSize: 24, lineHeight: 30, fontWeight: '700' },
  subtitle: { fontSize: 18, lineHeight: 24, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' },
};

export const lightTheme: Theme = {
  scheme: 'light',
  colors: {
    background: '#F8FAFC',
    surface: '#FFFFFF',
    surfaceAlt: '#F1F5F9',
    text: '#0F172A',
    textMuted: '#475569',
    primary: '#0F766E',
    onPrimary: '#FFFFFF',
    border: '#CBD5E1',
    danger: '#B91C1C',
    success: '#15803D',
  },
  spacing,
  radius,
  typography,
};

export const darkTheme: Theme = {
  scheme: 'dark',
  colors: {
    background: '#0B1220',
    surface: '#111A2B',
    surfaceAlt: '#1A2438',
    text: '#F8FAFC',
    textMuted: '#A8B3C7',
    primary: '#2DD4BF',
    onPrimary: '#042F2E',
    border: '#334155',
    danger: '#F87171',
    success: '#4ADE80',
  },
  spacing,
  radius,
  typography,
};

export const sportColors: Record<string, string> = sportColorsJson;
