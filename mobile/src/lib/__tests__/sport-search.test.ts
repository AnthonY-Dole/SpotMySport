import { highlightSportText, normalizeSportText, searchSports } from '@/lib/sport-search';
import type { Label } from '@/api/types';

const sports: Label[] = [
  { key: 'football', label: 'Football' },
  { key: 'vtt', label: 'VTT' },
  { key: 'cyclisme', label: 'Vélo' },
  { key: 'bmx', label: 'BMX' },
  { key: 'natation', label: 'Natation' },
  { key: 'sports_nautiques', label: 'Sports nautiques' },
  { key: 'tennis', label: 'Tennis' },
  { key: 'badminton', label: 'Badminton' },
  { key: 'tennis_de_table', label: 'Tennis de table' },
  { key: 'escalade', label: 'Escalade' },
];

describe('normalizeSportText', () => {
  it('lowercases, strips diacritics and collapses spaces', () => {
    expect(normalizeSportText('  Vélo   Tout-Terrain ')).toBe('velo tout-terrain');
    expect(normalizeSportText('ÉQUITATION')).toBe('equitation');
  });
});

describe('searchSports', () => {
  it('returns all sports alphabetically for an empty query', () => {
    expect(searchSports(sports, '   ').map((s) => s.label)).toEqual([
      'Badminton',
      'BMX',
      'Escalade',
      'Football',
      'Natation',
      'Sports nautiques',
      'Tennis',
      'Tennis de table',
      'Vélo',
      'VTT',
    ]);
  });

  it('finds related sports through keywords ("velo" -> Vélo, BMX, VTT)', () => {
    expect(searchSports(sports, 'velo').map((s) => s.key)).toEqual([
      'cyclisme',
      'bmx',
      'vtt',
    ]);
    expect(searchSports(sports, 'VÉLO').map((s) => s.key)).toEqual([
      'cyclisme',
      'bmx',
      'vtt',
    ]);
  });

  it('matches shared keywords such as eau and raquette', () => {
    expect(searchSports(sports, 'eau').map((s) => s.key)).toEqual([
      'natation',
      'sports_nautiques',
    ]);
    expect(searchSports(sports, 'raquette').map((s) => s.key)).toEqual([
      'badminton',
      'tennis',
      'tennis_de_table',
    ]);
  });

  it('returns an empty list when nothing matches', () => {
    expect(searchSports(sports, 'zzz')).toEqual([]);
  });
});

describe('highlightSportText', () => {
  it('splits around the accent-insensitive match', () => {
    expect(highlightSportText('Vélo tout-terrain', 'velo')).toEqual([
      { text: 'Vélo', match: true },
      { text: ' tout-terrain', match: false },
    ]);
  });

  it('keeps text whole when there is no match', () => {
    expect(highlightSportText('Bicross, vélo freestyle', 'bmx')).toEqual([
      { text: 'Bicross, vélo freestyle', match: false },
    ]);
  });
});
