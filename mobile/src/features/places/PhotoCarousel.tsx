import { Image, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';

type PhotoCarouselProps = {
  photos: string[];
};

export function PhotoCarousel({ photos }: PhotoCarouselProps) {
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(width * 0.72, 280);

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: theme.spacing.sm }}
    >
      {photos.map((uri, index) => (
        <View
          key={`${uri}-${index}`}
          style={[
            styles.card,
            {
              width: cardWidth,
              backgroundColor: theme.colors.surfaceAlt,
              borderRadius: theme.radius.lg,
            },
          ]}
        >
          <Image
            source={{ uri }}
            accessibilityRole="image"
            accessibilityLabel={`Photo ${index + 1}`}
            resizeMode="cover"
            style={styles.image}
          />
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: {
    height: 190,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
});
