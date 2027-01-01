import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  DIMENSION_LABELS,
  FEATURE_LABELS,
  formatAccessFree,
  formatAccessPublic,
  formatDate,
  formatDistance,
  formatNature,
  formatWheelchair,
  SPORT_LABELS,
  SPORT_SHORT_LABELS,
  sportShortLabel,
} from '@/lib/format';

describe('formatDistance', () => {
  it('formats metres below one kilometre', () => {
    expect(formatDistance(850)).toBe('850 m');
    expect(formatDistance(42.4)).toBe('42 m');
  });

  it('formats kilometres with one decimal and a French comma', () => {
    expect(formatDistance(1234)).toBe('1,2 km');
    expect(formatDistance(1000)).toBe('1,0 km');
  });
});

describe('formatNature', () => {
  it('translates both values and returns null when unknown', () => {
    expect(formatNature('interieur')).toBe('Intérieur');
    expect(formatNature('exterieur')).toBe('Extérieur');
    expect(formatNature(null)).toBeNull();
  });
});

describe('access and accessibility labels', () => {
  it('never labels access_free=false as paid', () => {
    expect(formatAccessFree(true)).toBe('Accès libre : oui');
    expect(formatAccessFree(false)).toBe('Accès libre : non');
    expect(formatAccessFree(false)).not.toContain('payant');
    expect(formatAccessFree(null)).toBeNull();
    expect(formatAccessFree(undefined)).toBeNull();
  });

  it('formats wheelchair and public access', () => {
    expect(formatWheelchair(true)).toBe('Accessible PMR');
    expect(formatWheelchair(false)).toBe('Non accessible PMR');
    expect(formatWheelchair(null)).toBeNull();
    expect(formatAccessPublic(true)).toBe('Ouvert au public : oui');
    expect(formatAccessPublic(false)).toBe('Ouvert au public : non');
    expect(formatAccessPublic(null)).toBeNull();
  });
});

describe('formatDate', () => {
  it('formats ISO dates without shifting date-only values', () => {
    expect(formatDate('2026-12-30')).toBe('30/12/2026');
    expect(formatDate('2026-03-05T23:30:00+01:00')).toBe('05/03/2026');
    expect(formatDate('invalid')).toBe('');
  });
});

describe('labels', () => {
  it('exposes French labels for sports, features and dimensions', () => {
    expect(SPORT_LABELS.football).toBe('Football');
    expect(SPORT_LABELS.tennis_de_table).toBe('Tennis de table');
    expect(SPORT_LABELS.petanque).toBe('Pétanque / boules');
    expect(SPORT_LABELS.sports_glace).toBe('Sports de glace');
    expect(SPORT_SHORT_LABELS.petanque).toBe('Pétanque');
    expect(SPORT_SHORT_LABELS.sports_glace).toBe('Glace');
    expect(SPORT_LABELS.cyclisme).toBe('Vélo');
    expect(SPORT_LABELS.bmx).toBe('BMX');
    expect(SPORT_LABELS.vtt).toBe('VTT');
    expect(SPORT_SHORT_LABELS.cyclisme).toBe('Vélo');
    expect(SPORT_SHORT_LABELS.bmx).toBe('BMX');
    expect(SPORT_SHORT_LABELS.vtt).toBe('VTT');
    expect(FEATURE_LABELS.douche).toBe('Douche');
    expect(FEATURE_LABELS.vestiaires).toBe('Vestiaires');
    expect(DIMENSION_LABELS.longueur).toBe('Longueur');
  });

  it('keeps map marker short labels in sync with RN labels', () => {
    expect(sportShortLabel('football')).toBe('Foot');
    expect(sportShortLabel('inconnu')).toBe('inconnu');
    const template = readFileSync(
      join(__dirname, '../../features/map/map-template.html'),
      'utf8',
    );
    for (const label of Object.values(SPORT_SHORT_LABELS)) {
      expect(template).toContain(`'${label}'`);
    }
    expect(template).toContain("'trails-layer'");
    expect(template).toContain("['==', ['get', 'kind'], 'trail']");
    expect(template).toContain("map.on('click', 'trails-layer', onPlaceClick)");
  });
});
