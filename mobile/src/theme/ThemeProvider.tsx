import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { darkTheme, lightTheme } from '@/theme/tokens';
import type { ColorScheme, Theme } from '@/theme/tokens';

const STORAGE_KEY = 'spotmysport.theme';

type ThemeContextValue = {
  theme: Theme;
  setScheme: (scheme: ColorScheme) => void;
  toggle: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [stored, setStored] = useState<ColorScheme | null>(null);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((value) => {
        if (active && (value === 'light' || value === 'dark')) {
          setStored(value);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const scheme: ColorScheme = stored ?? (systemScheme === 'dark' ? 'dark' : 'light');

  const setScheme = useCallback((next: ColorScheme) => {
    setStored(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
  }, []);

  const toggle = useCallback(() => {
    setScheme(scheme === 'dark' ? 'light' : 'dark');
  }, [scheme, setScheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({ theme: scheme === 'dark' ? darkTheme : lightTheme, setScheme, toggle }),
    [scheme, setScheme, toggle],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return value;
}
