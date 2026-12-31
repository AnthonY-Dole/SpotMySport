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
  primarySoft: string;
  onPrimary: string;
  accent: string;
  accentSoft: string;
  border: string;
  danger: string;
  success: string;
};

export type Theme = {
  scheme: ColorScheme;
  colors: ThemeColors;
  spacing: { xs: number; sm: number; md: number; lg: number; xl: number };
  radius: { sm: number; md: number; lg: number; xl: number; full: number };
  typography: Record<'title' | 'subtitle' | 'body' | 'caption', TextStyle>;
};

// Every interactive control must be at least 44x44 logical pixels.
export const MIN_TOUCH_TARGET = 44;

export const fonts = {
  regular: 'Manrope_400Regular',
  medium: 'Manrope_500Medium',
  semibold: 'Manrope_600SemiBold',
  bold: 'Manrope_700Bold',
  extrabold: 'Manrope_800ExtraBold',
  mono: 'DMMono_400Regular',
  monoMedium: 'DMMono_500Medium',
} as const;

export const gradients = {
  forest: ['#25523E', '#1B4331'] as const,
  forestSoft: ['#24503D', '#1B4331'] as const,
  filter: ['#24503D', '#1B4331'] as const,
  paper: ['#FCFAF6', '#FAF8F2'] as const,
  sage: ['#E6EFE2', '#D5E2CE'] as const,
};

const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
const radius = { sm: 10, md: 14, lg: 20, xl: 26, full: 999 } as const;
const typography: Theme['typography'] = {
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontFamily: fonts.extrabold,
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: fonts.bold,
    letterSpacing: -0.25,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    fontFamily: fonts.medium,
    letterSpacing: -0.1,
  },
  caption: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fonts.semibold,
    letterSpacing: -0.05,
  },
};

export const softShadow = {
  shadowColor: '#0D1E14',
  shadowOpacity: 0.16,
  shadowRadius: 22,
  shadowOffset: { width: 0, height: 12 },
  elevation: 10,
} as const;

export const subtleShadow = {
  shadowColor: '#0F2A1E',
  shadowOpacity: 0.1,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 5 },
  elevation: 4,
} as const;

export const lightTheme: Theme = {
  scheme: 'light',
  colors: {
    background: '#FAF8F2',
    surface: '#FFFEFB',
    surfaceAlt: '#F6F3EC',
    text: '#16241C',
    textMuted: '#7A847C',
    primary: '#1F4937',
    primarySoft: '#E6EFE2',
    onPrimary: '#FCFBF6',
    accent: '#D96B2B',
    accentSoft: '#FBE9DC',
    border: '#ECE7DC',
    danger: '#C0452C',
    success: '#2E6348',
  },
  spacing,
  radius,
  typography,
};

export const darkTheme: Theme = {
  scheme: 'dark',
  colors: {
    background: '#0E1512',
    surface: '#16201B',
    surfaceAlt: '#1D2A24',
    text: '#F3F6F3',
    textMuted: '#A2AFA8',
    primary: '#4E9B76',
    primarySoft: '#1B3528',
    onPrimary: '#FBFDF9',
    accent: '#E8A15D',
    accentSoft: '#33261B',
    border: '#2C3B33',
    danger: '#F08A70',
    success: '#63D49B',
  },
  spacing,
  radius,
  typography,
};

export const sportColors: Record<string, string> = sportColorsJson;
