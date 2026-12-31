import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DefaultFiltersProvider } from '@/features/filters/DefaultFiltersProvider';
import { FavoritesProvider } from '@/features/favorites/FavoritesProvider';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

const FONT_ASSETS = {
  Manrope_400Regular: require('../assets/fonts/Manrope-Regular.ttf'),
  Manrope_500Medium: require('../assets/fonts/Manrope-Medium.ttf'),
  Manrope_600SemiBold: require('../assets/fonts/Manrope-SemiBold.ttf'),
  Manrope_700Bold: require('../assets/fonts/Manrope-Bold.ttf'),
  Manrope_800ExtraBold: require('../assets/fonts/Manrope-ExtraBold.ttf'),
  DMMono_400Regular: require('../assets/fonts/DMMono-Regular.ttf'),
  DMMono_500Medium: require('../assets/fonts/DMMono-Medium.ttf'),
};

function RootNavigator() {
  const { theme } = useTheme();

  return (
    <>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.colors.surface },
          headerTintColor: theme.colors.text,
          headerTitleStyle: { fontWeight: '600' },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: theme.colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="place/[id]" options={{ headerShown: false }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts(FONT_ASSETS);
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 60_000, retry: 1, refetchOnWindowFocus: false },
        },
      }),
  );

  if (!fontsLoaded) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <SafeAreaProvider>
          <FavoritesProvider>
            <DefaultFiltersProvider>
              <RootNavigator />
            </DefaultFiltersProvider>
          </FavoritesProvider>
        </SafeAreaProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
