export type SearchFilters = {
  q?: string;
  cityCode?: string;
  sport?: string;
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

type ExtraParams = Record<string, string | number | undefined>;

export function filtersToParams(
  filters: SearchFilters,
  extra?: ExtraParams,
): Record<string, string> {
  const params: Record<string, string> = {};
  const q = filters.q?.trim();
  if (q) params.q = q;
  if (filters.cityCode) params.city_code = filters.cityCode;
  if (filters.sport) params.sport = filters.sport;
  if (filters.typeFamille) params.type_famille = filters.typeFamille;
  if (filters.accessFree !== undefined) params.access_free = String(filters.accessFree);
  if (filters.nature) params.nature = filters.nature;
  if (filters.wheelchair !== undefined) params.wheelchair = String(filters.wheelchair);
  if (filters.features && filters.features.length > 0) {
    params.features = filters.features.join(',');
  }
  if (filters.lat !== undefined) params.lat = String(filters.lat);
  if (filters.lon !== undefined) params.lon = String(filters.lon);
  if (filters.radiusKm !== undefined) params.radius_km = String(filters.radiusKm);
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      if (value !== undefined) {
        params[key] = String(value);
      }
    }
  }
  return params;
}

export function activeFilterCount(filters: SearchFilters): number {
  let count = 0;
  if (filters.sport) count += 1;
  if (filters.typeFamille) count += 1;
  if (filters.accessFree !== undefined) count += 1;
  if (filters.nature) count += 1;
  if (filters.wheelchair !== undefined) count += 1;
  if (filters.features && filters.features.length > 0) count += 1;
  if (filters.radiusKm !== undefined) count += 1;
  return count;
}
