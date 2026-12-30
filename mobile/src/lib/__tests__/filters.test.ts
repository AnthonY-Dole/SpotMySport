import { activeFilterCount, EMPTY_FILTERS, filtersToParams } from '@/lib/filters';

describe('filtersToParams', () => {
  it('maps camelCase filters to API params and merges extras', () => {
    expect(
      filtersToParams(
        {
          q: 'stade',
          cityCode: '69123',
          sport: 'football',
          features: ['douche', 'eclairage'],
          accessFree: false,
          lat: 45.764,
          lon: 4.8357,
          radiusKm: 10,
        },
        { page: 2, limit: 20 },
      ),
    ).toEqual({
      q: 'stade',
      city_code: '69123',
      sport: 'football',
      features: 'douche,eclairage',
      access_free: 'false',
      lat: '45.764',
      lon: '4.8357',
      radius_km: '10',
      page: '2',
      limit: '20',
    });
  });

  it('maps typeFamille, nature and wheelchair and drops empty values', () => {
    expect(
      filtersToParams({
        q: '   ',
        typeFamille: 'Piscine',
        nature: 'exterieur',
        wheelchair: false,
        features: [],
        cityCode: '',
      }),
    ).toEqual({
      type_famille: 'Piscine',
      nature: 'exterieur',
      wheelchair: 'false',
    });
  });

  it('drops extras that are undefined and keeps numeric zero values', () => {
    expect(filtersToParams(EMPTY_FILTERS, { page: 1, extra: undefined })).toEqual({
      page: '1',
    });
  });
});

describe('activeFilterCount', () => {
  it('ignores text and city and counts every set refinement', () => {
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0);
    expect(
      activeFilterCount({
        q: 'piscine',
        cityCode: '69123',
        sport: 'natation',
        typeFamille: 'Piscine',
        accessFree: false,
        nature: 'interieur',
        wheelchair: true,
        features: ['douche', 'vestiaires'],
        radiusKm: 10,
      }),
    ).toBe(7);
  });

  it('counts latitude/longitude pairs only once via radius', () => {
    expect(
      activeFilterCount({ lat: 45.7, lon: 4.8, radiusKm: 5, wheelchair: false }),
    ).toBe(2);
  });
});
