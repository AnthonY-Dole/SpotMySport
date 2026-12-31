import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { Tabs } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { gradients, softShadow } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

const TAB_ICONS = {
  index: 'compass-outline',
  favorites: 'heart-outline',
  contribute: 'add-circle-outline',
} as const;

export default function TabsLayout() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { colors } = theme;

  const renderIcon = (name: keyof typeof TAB_ICONS, focused: boolean) => {
    if (focused) {
      return (
        <LinearGradient
          colors={gradients.forest}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.activeSlot}
        >
          <Ionicons name={TAB_ICONS[name]} color={colors.onPrimary} size={22} />
        </LinearGradient>
      );
    }
    return (
      <View
        style={[
          styles.inactiveSlot,
          { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
        ]}
      >
        <Ionicons name={TAB_ICONS[name]} color="#26372C" size={21} />
      </View>
    );
  };

  const bottomInset = Math.max(insets.bottom, 22);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        tabBarHideOnKeyboard: true,
        tabBarItemStyle: styles.tabItem,
        tabBarIconStyle: styles.iconWrapper,
        tabBarStyle: {
          position: 'absolute',
          left: 18,
          right: 18,
          bottom: bottomInset,
          height: 64,
          borderRadius: 32,
          borderWidth: 1,
          borderColor: theme.scheme === 'dark' ? colors.border : 'rgba(255,255,255,0.9)',
          backgroundColor: colors.surface,
          paddingHorizontal: 8,
          paddingBottom: 0,
          paddingTop: 0,
          ...softShadow,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Carte',
          tabBarAccessibilityLabel: 'Carte',
          tabBarIcon: ({ focused }) => renderIcon('index', focused),
        }}
      />
      <Tabs.Screen
        name="favorites"
        options={{
          title: 'Favoris',
          tabBarAccessibilityLabel: 'Favoris',
          tabBarIcon: ({ focused }) => renderIcon('favorites', focused),
        }}
      />
      <Tabs.Screen
        name="contribute"
        options={{
          title: 'Contribuer',
          tabBarAccessibilityLabel: 'Contribuer',
          tabBarIcon: ({ focused }) => renderIcon('contribute', focused),
        }}
      />
      <Tabs.Screen name="sports" options={{ href: null }} />
      <Tabs.Screen name="search" options={{ href: null }} />
      <Tabs.Screen name="sources" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  // The inner pressable only extracts `flex` from this style; keep it to a plain flex:1.
  tabItem: {
    flex: 1,
  },
  iconWrapper: {
    width: 76,
    height: 50,
  },
  activeSlot: {
    width: 76,
    height: 50,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#1B4331',
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  inactiveSlot: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
