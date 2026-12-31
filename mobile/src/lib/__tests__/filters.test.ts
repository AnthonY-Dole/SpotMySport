import {
  activeFilterCount,
  DEFAULT_FILTERS,
  DEFAULT_FILTER_VALUES,
  defaultValuesFromFilters,
  defaultValuesToFilters,
  EMPTY_FILTERS,
  filtersFromParams,
  filtersFromRoute,
  filtersAroundBbox,
  filtersForMapSuggestions,
  filtersToMapParams,
  filtersToParams,
  filtersWithoutLocation,
  filtersWithoutQuery,
  filtersWithDefaults,
  parseDefaultValues,
} from '@/lib/filters';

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

  it('strips location filters for global text search without mutating the source', () => {
    const filters = {
      q: 'toulouse',
      sport: 'tennis',
      lat: 43.71,
      lon: 7.26,
      radiusKm: 10,
    };
    expect(filtersWithoutLocation(filters)).toEqual({
      q: 'toulouse',
      sport: 'tennis',
    });
    expect(filters.lat).toBe(43.71);
  });

  it('builds nearby filters from the visible map center', () => {
    const filters = { accessFree: true, lat: 43.7, lon: 7.2, radiusKm: 5 };
    expect(filtersAroundBbox(filters, [1, 45, 3, 47])).toEqual({
      accessFree: true,
      lat: 46,
      lon: 2,
      radiusKm: 50,
    });
  });

  it('uses the visible map center for nearby suggestions and ignores location for searches', () => {
    const filters = { accessFree: true, lat: 43.7, lon: 7.2, radiusKm: 5 };
    expect(filtersForMapSuggestions(filters, [1, 45, 3, 47], '')).toEqual({
      accessFree: true,
      lat: 46,
      lon: 2,
      radiusKm: 50,
    });
    expect(filtersForMapSuggestions(filters, [1, 45, 3, 47], 'toulouse')).toEqual({
      accessFree: true,
    });
    expect(filtersForMapSuggestions(filters, null, '')).toEqual(filters);
  });

  it('clears the text query without dropping the other filters', () => {
    const filters = { q: 'Stade Yvon Toulouse', sport: 'football', accessFree: true };
    expect(filtersWithoutQuery(filters)).toEqual({ sport: 'football', accessFree: true });
    expect(filters.q).toBe('Stade Yvon Toulouse');
  });

  it('applies new defaults while keeping the current query, city and location', () => {
    const current = {
      q: 'tennis',
      cityCode: '69123',
      sport: 'football',
      nature: 'exterieur' as const,
      features: ['douche'],
      lat: 45.7,
      lon: 4.8,
      radiusKm: 15,
    };
    const defaults = {
      sport: 'tennis',
      accessFree: false,
      nature: 'interieur' as const,
      features: [],
    };
    expect(filtersWithDefaults(current, defaults)).toEqual({
      q: 'tennis',
      cityCode: '69123',
      sport: 'tennis',
      accessFree: false,
      nature: 'interieur',
      features: [],
      lat: 45.7,
      lon: 4.8,
      radiusKm: 15,
    });
  });

  it('keeps the map viewport independent from a stale nearby location', () => {
    expect(
      filtersToMapParams(
        {
          q: 'tennis',
          sport: 'tennis',
          accessFree: true,
          lat: 43.71,
          lon: 7.26,
          radiusKm: 10,
        },
        { bbox: '1,2,3,4', zoom: 12 },
      ),
    ).toEqual({
      q: 'tennis',
      sport: 'tennis',
      access_free: 'true',
      bbox: '1,2,3,4',
      zoom: '12',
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

describe('filtersFromParams', () => {
  it('parses every filter from route params', () => {
    expect(
      filtersFromParams({
        q: 'stade',
        city_code: '69123',
        sport: 'football',
        type_famille: 'Terrain de grands jeux',
        access_free: 'false',
        nature: 'exterieur',
        wheelchair: 'true',
        features: 'douche,eclairage',
        lat: '45.764',
        lon: '4.8357',
        radius_km: '25',
      }),
    ).toEqual({
      q: 'stade',
      cityCode: '69123',
      sport: 'football',
      typeFamille: 'Terrain de grands jeux',
      accessFree: false,
      nature: 'exterieur',
      wheelchair: true,
      features: ['douche', 'eclairage'],
      lat: 45.764,
      lon: 4.8357,
      radiusKm: 25,
    });
  });

  it('ignores malformed booleans, coordinates and radius', () => {
    expect(
      filtersFromParams({
        access_free: 'yes',
        lat: '999',
        lon: '4.8',
        radius_km: '500',
        nature: 'mixte',
      }),
    ).toEqual({
      q: undefined,
      cityCode: undefined,
      sport: undefined,
      typeFamille: undefined,
      accessFree: undefined,
      nature: undefined,
      wheelchair: undefined,
      features: [],
      lat: undefined,
      lon: undefined,
      radiusKm: undefined,
    });
  });

  it('round-trips through filtersToParams', () => {
    const filters = {
      q: 'piscine',
      sport: 'natation',
      accessFree: true,
      features: ['douche'],
      lat: 45.7,
      lon: 4.8,
      radiusKm: 15,
    };
    expect(filtersFromParams(filtersToParams(filters))).toEqual({
      ...filters,
      cityCode: undefined,
      typeFamille: undefined,
      nature: undefined,
      wheelchair: undefined,
    });
  });
});

describe('default filters', () => {
  it('defaults to free outdoor places with no equipment filter', () => {
    expect(DEFAULT_FILTERS).toMatchObject({
      accessFree: true,
      nature: 'exterieur',
      features: [],
    });
    expect(DEFAULT_FILTER_VALUES).toEqual({
      accessFree: true,
      nature: 'exterieur',
      features: [],
    });
  });

  it('persists explicit Tous values as null and round-trips them', () => {
    const values = defaultValuesFromFilters({
      ...EMPTY_FILTERS,
      sport: 'football',
      accessFree: undefined,
      nature: undefined,
      features: ['douche'],
    });
    expect(values).toMatchObject({
      sport: 'football',
      accessFree: null,
      nature: null,
      features: ['douche'],
    });
    expect(defaultValuesToFilters(values)).toMatchObject({
      sport: 'football',
      accessFree: undefined,
      nature: undefined,
      features: ['douche'],
    });
  });

  it('falls back to defaults for malformed stored values', () => {
    expect(parseDefaultValues(null)).toEqual(DEFAULT_FILTER_VALUES);
    expect(
      parseDefaultValues({ accessFree: 'oui', nature: 'mixte', features: 'douche', sport: 42 }),
    ).toEqual(DEFAULT_FILTER_VALUES);
  });

  it('merges saved defaults on direct routes but keeps map filters exact', () => {
    expect(filtersFromRoute({ q: 'stade' }, DEFAULT_FILTERS)).toMatchObject({
      q: 'stade',
      accessFree: true,
      nature: 'exterieur',
    });
    expect(
      filtersFromRoute({ sport: 'football', access_free: 'all', nature: 'interieur' }, DEFAULT_FILTERS),
    ).toMatchObject({
      sport: 'football',
      accessFree: undefined,
      nature: 'interieur',
    });
    expect(
      filtersFromRoute({ sport: 'football', from_map: '1' }, DEFAULT_FILTERS),
    ).toMatchObject({
      sport: 'football',
      accessFree: undefined,
      nature: undefined,
    });
  });
});
