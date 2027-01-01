import type { Label } from '@/api/types';

type SportSearchMeta = {
  sub: string;
  keywords: string[];
};

export const SPORT_SEARCH_META: Record<string, SportSearchMeta> = {
  athletisme: { sub: 'Course, piste, saut', keywords: ['course', 'piste', 'run', 'jogging'] },
  autre: { sub: 'Autres activités', keywords: ['divers', 'autre'] },
  badminton: { sub: 'Raquette, volant', keywords: ['raquette', 'volant', 'balle'] },
  basketball: {
    sub: 'Ballon, panier',
    keywords: ['basket', 'ballon', 'panier', 'basketball'],
  },
  bmx: {
    sub: 'Bicross, vélo freestyle',
    keywords: ['velo', 'bike', 'bicross', 'roue', 'piste', 'freestyle'],
  },
  cyclisme: {
    sub: 'Cyclisme, balade, trajet',
    keywords: ['velo', 'cyclisme', 'bicyclette', 'bike', 'roue', 'piste cyclable'],
  },
  equitation: { sub: 'Cheval, poney', keywords: ['cheval', 'poney', 'equitation'] },
  escalade: {
    sub: 'Grimpe, bloc, falaise',
    keywords: ['grimpe', 'bloc', 'falaise', 'montagne', 'mur'],
  },
  fitness: {
    sub: 'Musculation, cardio',
    keywords: ['musculation', 'salle', 'cardio', 'gym', 'forme'],
  },
  football: {
    sub: 'Ballon, city stade',
    keywords: ['foot', 'ballon', 'city stade', 'soccer'],
  },
  golf: { sub: 'Parcours, practice', keywords: ['green', 'parcours', 'club'] },
  handball: { sub: 'Ballon, but', keywords: ['ballon', 'hand', 'but'] },
  multisports: {
    sub: 'Terrain multi-activités',
    keywords: ['terrain', 'plusieurs', 'city stade', 'sport'],
  },
  natation: {
    sub: 'Piscine, baignade, nage',
    keywords: ['eau', 'piscine', 'nage', 'baignade', 'bassin', 'aquatique'],
  },
  petanque: {
    sub: 'Boules, boulodrome',
    keywords: ['boules', 'boulodrome', 'petanque', 'precision'],
  },
  rugby: { sub: 'Ballon, plaquage', keywords: ['ballon', 'ovalie', 'plaquage'] },
  skatepark: {
    sub: 'Skate, roller, glisse',
    keywords: ['skate', 'roller', 'glisse', 'roue', 'board'],
  },
  sports_combat: {
    sub: 'Judo, boxe, arts martiaux',
    keywords: ['combat', 'judo', 'boxe', 'karate', 'lutte', 'arts martiaux'],
  },
  sports_glace: {
    sub: 'Patinoire, glace',
    keywords: ['glace', 'patinoire', 'hockey', 'glisse', 'hiver'],
  },
  sports_nautiques: {
    sub: 'Voile, kayak, canoë, surf',
    keywords: ['eau', 'voile', 'kayak', 'canoe', 'surf', 'nautique', 'plage'],
  },
  street_workout: {
    sub: 'Tractions, agrès, parcours',
    keywords: ['tractions', 'agres', 'parcours', 'musculation', 'forme', 'callisthenie'],
  },
  tennis: { sub: 'Raquette, court', keywords: ['raquette', 'court', 'balle'] },
  tennis_de_table: {
    sub: 'Ping-pong, raquette',
    keywords: ['raquette', 'ping pong', 'ping-pong', 'pong', 'balle'],
  },
  tir: {
    sub: "Tir à l'arc, cible",
    keywords: ['arc', 'archerie', 'cible', 'precision', 'fleche'],
  },
  vtt: {
    sub: 'Vélo tout-terrain',
    keywords: ['velo', 'tout terrain', 'tout-terrain', 'cyclisme', 'bike', 'roue', 'sentier'],
  },
  volleyball: { sub: 'Ballon, filet', keywords: ['volley', 'ballon', 'filet', 'balle'] },
};

const DIACRITICS: Record<string, string> = {
  à: 'a', â: 'a', ä: 'a', á: 'a', ã: 'a', å: 'a',
  ç: 'c',
  é: 'e', è: 'e', ê: 'e', ë: 'e',
  î: 'i', ï: 'i', í: 'i', ì: 'i',
  ñ: 'n',
  ô: 'o', ö: 'o', ó: 'o', ò: 'o', õ: 'o',
  ù: 'u', û: 'u', ü: 'u', ú: 'u',
  ý: 'y', ÿ: 'y',
};

export function normalizeSportText(value: string): string {
  let out = '';
  for (const char of value.toLowerCase()) {
    out += DIACRITICS[char] ?? char;
  }
  return out.replace(/\s+/g, ' ').trim();
}

function rankSport(sport: Label, query: string): number {
  const label = normalizeSportText(sport.label);
  if (label === query) return 0;
  if (label.startsWith(query)) return 1;
  if (label.includes(query)) return 2;
  const meta = SPORT_SEARCH_META[sport.key];
  if (!meta) return -1;
  if (normalizeSportText(meta.keywords.join(' ')).includes(query)) return 3;
  if (normalizeSportText(meta.sub).includes(query)) return 4;
  return -1;
}

function sortByLabel(sports: Label[]): Label[] {
  return [...sports].sort((a, b) => a.label.localeCompare(b.label, 'fr'));
}

/** Sports list for the sheet: alphabetical when the query is empty, ranked by relevance otherwise. */
export function searchSports(sports: Label[], query: string): Label[] {
  const normalized = normalizeSportText(query);
  if (!normalized) return sortByLabel(sports);
  return sports
    .map((sport) => ({ sport, rank: rankSport(sport, normalized) }))
    .filter((item) => item.rank >= 0)
    .sort(
      (a, b) =>
        a.rank - b.rank || a.sport.label.localeCompare(b.sport.label, 'fr'),
    )
    .map((item) => item.sport);
}

export type HighlightPart = { text: string; match: boolean };

/** Splits text around the matched query so the sheet can highlight it. */
export function highlightSportText(text: string, query: string): HighlightPart[] {
  const normalizedQuery = normalizeSportText(query);
  if (!normalizedQuery) return [{ text, match: false }];
  const normalizedText = normalizeSportText(text);
  const index = normalizedText.indexOf(normalizedQuery);
  if (index < 0) return [{ text, match: false }];
  const parts: HighlightPart[] = [];
  if (index > 0) parts.push({ text: text.slice(0, index), match: false });
  parts.push({ text: text.slice(index, index + normalizedQuery.length), match: true });
  if (index + normalizedQuery.length < text.length) {
    parts.push({ text: text.slice(index + normalizedQuery.length), match: false });
  }
  return parts;
}
