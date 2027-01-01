import type { Nature } from '@/api/types';

export const SPORT_LABELS: Record<string, string> = {
  football: 'Football',
  basketball: 'Basket-ball',
  tennis: 'Tennis',
  rugby: 'Rugby',
  handball: 'Handball',
  volleyball: 'Volleyball',
  badminton: 'Badminton',
  tennis_de_table: 'Tennis de table',
  natation: 'Natation',
  athletisme: 'Athlétisme',
  escalade: 'Escalade',
  skatepark: 'Skatepark',
  fitness: 'Fitness / musculation',
  street_workout: 'Street workout',
  multisports: 'Multisports',
  cyclisme: 'Vélo',
  bmx: 'BMX',
  vtt: 'VTT',
  sports_combat: 'Sports de combat',
  sports_nautiques: 'Sports nautiques',
  tir: 'Tir',
  equitation: 'Équitation',
  golf: 'Golf',
  petanque: 'Pétanque / boules',
  sports_glace: 'Sports de glace',
  autre: 'Autre',
};

export const FEATURE_LABELS: Record<string, string> = {
  douche: 'Douche',
  sanitaires: 'Sanitaires',
  vestiaires: 'Vestiaires',
  eclairage: 'Éclairage',
  tribunes: 'Tribunes',
  sol: 'Sol',
};

export const DIMENSION_LABELS: Record<string, string> = {
  longueur: 'Longueur',
  largeur: 'Largeur',
  hauteur: 'Hauteur',
  surface: 'Surface',
  bassin_longueur: 'Longueur du bassin',
  bassin_largeur: 'Largeur du bassin',
  bassin_surface: 'Surface du bassin',
  bassin_profondeur_min: 'Profondeur min',
  bassin_profondeur_max: 'Profondeur max',
  piste_longueur: 'Longueur de piste',
  sae_hauteur: 'Hauteur SAE',
  sae_surface: 'Surface SAE',
  sae_couloirs: 'Couloirs',
};

export const SPORT_SHORT_LABELS: Record<string, string> = {
  football: 'Foot',
  basketball: 'Basket',
  tennis: 'Tennis',
  rugby: 'Rugby',
  handball: 'Hand',
  volleyball: 'Volley',
  badminton: 'Badminton',
  tennis_de_table: 'Ping-pong',
  natation: 'Natation',
  athletisme: 'Athlé',
  escalade: 'Escalade',
  skatepark: 'Skate',
  fitness: 'Fitness',
  street_workout: 'Street',
  multisports: 'Multi-sports',
  cyclisme: 'Vélo',
  bmx: 'BMX',
  vtt: 'VTT',
  sports_combat: 'Combat',
  sports_nautiques: 'Nautique',
  tir: 'Tir',
  equitation: 'Équitation',
  golf: 'Golf',
  petanque: 'Pétanque',
  sports_glace: 'Glace',
  autre: 'Sport',
};

export function formatNumber(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
}

export function sportLabel(key: string | null | undefined): string {
  if (!key) return 'Sport';
  return SPORT_LABELS[key] ?? key;
}

export function sportShortLabel(key: string | null | undefined): string {
  if (!key) return 'Sport';
  return SPORT_SHORT_LABELS[key] ?? sportLabel(key);
}

export function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
}

export function formatNature(nature: Nature | null | undefined): string | null {
  if (nature === 'interieur') return 'Intérieur';
  if (nature === 'exterieur') return 'Extérieur';
  return null;
}

export function formatAccessFree(value: boolean | null | undefined): string | null {
  if (value === true) return 'Accès libre : oui';
  if (value === false) return 'Accès libre : non';
  return null;
}

export function formatWheelchair(value: boolean | null | undefined): string | null {
  if (value === true) return 'Accessible PMR';
  if (value === false) return 'Non accessible PMR';
  return null;
}

export function formatAccessPublic(value: boolean | null | undefined): string | null {
  if (value === true) return 'Ouvert au public : oui';
  if (value === false) return 'Ouvert au public : non';
  return null;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return '';
  return `${match[3]}/${match[2]}/${match[1]}`;
}
