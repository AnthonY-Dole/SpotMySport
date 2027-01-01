import type { Bbox } from '@/api/types';

export type SearchFilters = {
  q?: string;
  cityCode?: string;
  sports?: string[];
  typeFamille?: string;
  accessFree?: boolean;
  nature?: 'interieur' | 'exterieur';
  wheelchair?: boolean;
  features?: string[];
  lat?: number;
  lon?: number;
  radiusKm?: number;
};

export const EMPTY_FILTERS: SearchFilters = { features: [] };
export type DefaultFilterValues = {
  sports: string[];
  typeFamille?: string;
  accessFree: boolean | null;
  nature: 'interieur' | 'exterieur' | null;
  wheelchair?: boolean;
  features: string[];
};

export const DEFAULT_FILTER_VALUES: DefaultFilterValues = {
  sports: [],
  accessFree: true,
  nature: 'exterieur',
  features: [],
};

export const DEFAULT_FILTERS: SearchFilters = {
  ...EMPTY_FILTERS,
  accessFree: true,
  nature: 'exterieur',
};

export function defaultValuesFromFilters(filters: SearchFilters): DefaultFilterValues {
  return {
    sports: filters.sports ? [...filters.sports] : [],
    ...(filters.typeFamille ? { typeFamille: filters.typeFamille } : {}),
    accessFree: filters.accessFree ?? null,
    nature: filters.nature ?? null,
    ...(filters.wheelchair !== undefined ? { wheelchair: filters.wheelchair } : {}),
    features: filters.features ? [...filters.features] : [],
  };
}

export function defaultValuesToFilters(values: DefaultFilterValues): SearchFilters {
  return {
    ...(values.sports.length > 0 ? { sports: [...values.sports] } : {}),
    ...(values.typeFamille ? { typeFamille: values.typeFamille } : {}),
    accessFree: values.accessFree === null ? undefined : values.accessFree,
    nature: values.nature === null ? undefined : values.nature,
    ...(values.wheelchair !== undefined ? { wheelchair: values.wheelchair } : {}),
    features: [...values.features],
  };
}

export function parseDefaultValues(input: unknown): DefaultFilterValues {
  if (typeof input !== 'object' || input === null) {
    return { ...DEFAULT_FILTER_VALUES, features: [...DEFAULT_FILTER_VALUES.features] };
  }
  const raw = input as Record<string, unknown>;
  const accessFree =
    raw.accessFree === true || raw.accessFree === false || raw.accessFree === null
      ? raw.accessFree
      : DEFAULT_FILTER_VALUES.accessFree;
  const nature =
    raw.nature === null ||
    raw.nature === 'interieur' ||
    raw.nature === 'exterieur'
      ? raw.nature
      : DEFAULT_FILTER_VALUES.nature;
  const features = Array.isArray(raw.features)
    ? raw.features.filter((item): item is string => typeof item === 'string' && item.length > 0)
    : [];
  const sports = Array.isArray(raw.sports)
    ? raw.sports.filter(
        (item): item is string => typeof item === 'string' && item.trim().length > 0,
      )
    : typeof raw.sport === 'string' && raw.sport.trim()
      ? [raw.sport.trim()]
      : [];
  const typeFamille =
    typeof raw.typeFamille === 'string' && raw.typeFamille.trim()
      ? raw.typeFamille.trim()
      : undefined;
  return {
    sports: Array.from(new Set(sports)),
    ...(typeFamille ? { typeFamille } : {}),
    accessFree,
    nature,
    ...(typeof raw.wheelchair === 'boolean' ? { wheelchair: raw.wheelchair } : {}),
    features,
  };
}

type ExtraParams = Record<string, string | number | undefined>;

export function filtersToParams(
  filters: SearchFilters,
  extra?: ExtraParams,
): Record<string, string> {
  const params: Record<string, string> = {};
  const q = filters.q?.trim();
  if (q) params.q = q;
  if (filters.cityCode) params.city_code = filters.cityCode;
  if (filters.sports && filters.sports.length > 0) params.sports = filters.sports.join(',');
  if (filters.typeFamille) params.type_famille = filters.typeFamille;
  if (filters.accessFree !== undefined) params.access_free = String(filters.accessFree);
  if (filters.nature) params.nature = filters.nature;
  if (filters.wheelchair !== undefined) params.wheelchair = String(filters.wheelchair);
  if (filters.features && filters.features.length > 0) {
    params.features = filters.features.join(',');
  }
  if (filters.lat !== undefined) params.lat = String(filters.lat);
  if (filters.lon !== undefined) params.lon = String(filters.lon);
  if (filters.radiusKm !== undefined && filters.lat !== undefined && filters.lon !== undefined) {
    params.radius_km = String(filters.radiusKm);
  }
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      if (value !== undefined) {
        params[key] = String(value);
      }
    }
  }
  return params;
}

export function filtersWithoutLocation(filters: SearchFilters): SearchFilters {
  const next = { ...filters };
  delete next.lat;
  delete next.lon;
  delete next.radiusKm;
  return next;
}

export function filtersWithoutQuery(filters: SearchFilters): SearchFilters {
  const next = { ...filters };
  delete next.q;
  return next;
}

export function filtersWithDefaults(
  filters: SearchFilters,
  defaults: SearchFilters,
): SearchFilters {
  return {
    ...(filters.q ? { q: filters.q } : {}),
    ...(filters.cityCode ? { cityCode: filters.cityCode } : {}),
    ...(filters.lat !== undefined ? { lat: filters.lat } : {}),
    ...(filters.lon !== undefined ? { lon: filters.lon } : {}),
    ...(filters.radiusKm !== undefined ? { radiusKm: filters.radiusKm } : {}),
    ...defaults,
    features: defaults.features ? [...defaults.features] : [],
  };
}

export function filtersAroundBbox(filters: SearchFilters, bbox: Bbox): SearchFilters {
  const [west, south, east, north] = bbox;
  return {
    ...filtersWithoutLocation(filters),
    lat: (south + north) / 2,
    lon: (west + east) / 2,
    radiusKm: Math.min(50, Math.max(5, Math.ceil(((north - south) * 111) / 2))),
  };
}

export function filtersForMapSuggestions(
  filters: SearchFilters,
  bbox: Bbox | null,
  query: string,
): SearchFilters {
  if (query.trim()) return filtersWithoutLocation(filters);
  return bbox ? filtersAroundBbox(filters, bbox) : filters;
}

export function filtersToMapParams(
  filters: SearchFilters,
  extra?: ExtraParams,
): Record<string, string> {
  const params = filtersToParams(filters, extra);
  delete params.lat;
  delete params.lon;
  delete params.radius_km;
  return params;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseBooleanParam(value: string | undefined): boolean | undefined {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return undefined;
}

function parseNumberParam(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function filtersFromParams(
  params: Record<string, string | string[] | undefined>,
): SearchFilters {
  const q = firstParam(params.q)?.trim() || undefined;
  const cityCode = firstParam(params.city_code)?.trim() || undefined;
  const sportValues = [
    ...(Array.isArray(params.sports) ? params.sports : [params.sports ?? '']),
    firstParam(params.sport) ?? '',
  ];
  const sports = Array.from(
    new Set(
      sportValues
        .flatMap((value) => value.split(','))
        .map((key) => key.trim())
        .filter(Boolean),
    ),
  );
  const typeFamille = firstParam(params.type_famille)?.trim() || undefined;
  const accessFree = parseBooleanParam(firstParam(params.access_free));
  const natureRaw = firstParam(params.nature);
  const nature = natureRaw === 'interieur' || natureRaw === 'exterieur' ? natureRaw : undefined;
  const wheelchair = parseBooleanParam(firstParam(params.wheelchair));
  const features = (firstParam(params.features) ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const latRaw = parseNumberParam(firstParam(params.lat));
  const lonRaw = parseNumberParam(firstParam(params.lon));
  const hasCoords =
    latRaw !== undefined &&
    lonRaw !== undefined &&
    latRaw >= -90 &&
    latRaw <= 90 &&
    lonRaw >= -180 &&
    lonRaw <= 180;
  const radiusRaw = parseNumberParam(firstParam(params.radius_km));
  const radiusKm =
    radiusRaw !== undefined && radiusRaw >= 1 && radiusRaw <= 50 ? radiusRaw : undefined;
  return {
    q,
    cityCode,
    sports,
    typeFamille,
    accessFree,
    nature,
    wheelchair,
    features,
    lat: hasCoords ? latRaw : undefined,
    lon: hasCoords ? lonRaw : undefined,
    radiusKm: hasCoords ? (radiusKm ?? 10) : undefined,
  };
}

export function filtersFromRoute(
  params: Record<string, string | string[] | undefined>,
  defaults: SearchFilters,
): SearchFilters {
  const parsed = filtersFromParams(params);
  if (firstParam(params.from_map) === '1') {
    return parsed;
  }
  const has = (key: string) => firstParam(params[key]) !== undefined;
  return {
    ...defaults,
    ...(has('q') ? { q: parsed.q } : {}),
    ...(has('city_code') ? { cityCode: parsed.cityCode } : {}),
    ...(has('sports') || has('sport') ? { sports: parsed.sports } : {}),
    ...(has('type_famille') ? { typeFamille: parsed.typeFamille } : {}),
    ...(has('access_free') ? { accessFree: parsed.accessFree } : {}),
    ...(has('nature') ? { nature: parsed.nature } : {}),
    ...(has('wheelchair') ? { wheelchair: parsed.wheelchair } : {}),
    ...(has('features') ? { features: parsed.features } : {}),
    ...(has('lat') || has('lon') || has('radius_km')
      ? { lat: parsed.lat, lon: parsed.lon, radiusKm: parsed.radiusKm }
      : {}),
  };
}

export function activeFilterCount(filters: SearchFilters): number {
  let count = 0;
  if (filters.sports && filters.sports.length > 0) count += 1;
  if (filters.typeFamille) count += 1;
  if (filters.accessFree !== undefined) count += 1;
  if (filters.nature) count += 1;
  if (filters.wheelchair !== undefined) count += 1;
  if (filters.features && filters.features.length > 0) count += 1;
  if (filters.lat !== undefined && filters.lon !== undefined) count += 1;
  return count;
}
