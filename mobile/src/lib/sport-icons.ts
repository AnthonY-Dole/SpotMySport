import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

const SPORT_ICONS: Record<string, IoniconName> = {
  football: 'football',
  basketball: 'basketball',
  tennis: 'tennisball',
  rugby: 'american-football',
  handball: 'hand-left',
  volleyball: 'football',
  badminton: 'fitness',
  tennis_de_table: 'tennisball',
  natation: 'water',
  athletisme: 'walk',
  escalade: 'trail-sign',
  skatepark: 'bicycle',
  fitness: 'barbell',
  street_workout: 'barbell',
  multisports: 'apps',
  cyclisme: 'bicycle',
  bmx: 'bicycle',
  vtt: 'bicycle',
  sports_combat: 'flame',
  sports_nautiques: 'boat',
  tir: 'locate',
  equitation: 'walk',
  golf: 'golf',
  petanque: 'ellipse',
  sports_glace: 'snow',
  autre: 'ellipse',
};

export function sportIcon(key: string | null | undefined): IoniconName {
  return (key ? SPORT_ICONS[key] : undefined) ?? 'ellipse';
}
