export type SourceKey = 'data_es' | 'osm';

export type Label = { key: string; label: string };

export type Meta = {
  sports: Label[];
  type_families: string[];
  natures: Label[];
  features: Label[];
};

export type City = {
  insee_code: string;
  name: string;
  department_name: string | null;
  lat: number | null;
  lon: number | null;
  place_count: number;
};

export type CityList = { items: City[] };

export type Nature = 'interieur' | 'exterieur';

export type PlaceSummary = {
  id: number;
  name: string;
  site_name: string | null;
  primary_sport: string;
  sports: string[];
  type_name: string | null;
  type_famille: string | null;
  city_name: string | null;
  postal_code: string | null;
  lat: number;
  lon: number;
  access_free: boolean | null;
  nature: Nature | null;
  wheelchair: boolean | null;
  distance_m: number | null;
  equipment_count?: number;
  equipment_breakdown?: Record<string, number>;
};

export type PlaceSource = {
  source: SourceKey;
  source_id: string;
  source_updated_at: string | null;
  licence: string;
  source_url: string;
};

export type PlaceDetail = PlaceSummary & {
  description: string | null;
  address: string | null;
  department_code: string | null;
  department_name: string | null;
  region_name: string | null;
  website: string | null;
  phone: string | null;
  opening_hours: string | null;
  access_public: boolean | null;
  raw_activities: string[];
  features: Record<string, unknown>;
  dimensions: Record<string, unknown>;
  sources: PlaceSource[];
  photos?: string[];
  updated_at: string;
};

export type PlacePage = {
  items: PlaceSummary[];
  total: number;
  page: number;
  limit: number;
  has_more: boolean;
};

export type Bbox = [number, number, number, number];

export type MapPlaceProperties = {
  kind: 'place';
  id: number;
  name: string;
  primary_sport: string;
  sport_label?: string;
  type_famille: string | null;
  access_free: boolean | null;
  nature: Nature | null;
  city_name: string | null;
};

export type MapClusterProperties = {
  kind: 'cluster';
  count: number;
  cell: string;
  primary_sport: string | null;
  cell_bounds: Bbox;
};

export type MapPlaceFeature = {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] };
  properties: MapPlaceProperties;
};

export type MapTrailProperties = Omit<MapPlaceProperties, 'kind'> & { kind: 'trail' };

export type MapTrailFeature = {
  type: 'Feature';
  geometry: { type: 'MultiLineString'; coordinates: number[][][] };
  properties: MapTrailProperties;
};

export type MapClusterFeature = {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] };
  properties: MapClusterProperties;
};

export type MapFeature = MapPlaceFeature | MapClusterFeature | MapTrailFeature;

export type MapCollection = {
  type: 'FeatureCollection';
  total?: number;
  features: MapFeature[];
};
