import { countVisiblePlaces, findPlaceProperties } from '@/features/map/map-features';
import type { MapFeature } from '@/api/types';

const place = (id: number): MapFeature => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [4.8, 45.7] },
  properties: { kind: 'place', id, name: `P${id}`, primary_sport: 'vtt', type_famille: null, access_free: null, nature: null, city_name: null },
});
const trail = (id: number): MapFeature => ({
  type: 'Feature',
  geometry: { type: 'MultiLineString', coordinates: [[[4.8, 45.7], [4.9, 45.8]]] },
  properties: { kind: 'trail', id, name: `P${id}`, primary_sport: 'vtt', type_famille: null, access_free: null, nature: null, city_name: null },
});
const cluster = (count: number): MapFeature => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [4.8, 45.7] },
  properties: { kind: 'cluster', count, cell: '1:1', primary_sport: 'vtt', cell_bounds: [4, 45, 5, 46] },
});

describe('countVisiblePlaces', () => {
  it('counts places, trails and clusters without double-counting an id', () => {
    expect(countVisiblePlaces([place(1), trail(1), cluster(3)])).toBe(4);
    expect(countVisiblePlaces([place(1), trail(1), place(2), trail(2)])).toBe(2);
    expect(countVisiblePlaces([trail(1), trail(2), cluster(3)])).toBe(5);
  });
});

describe('findPlaceProperties', () => {
  it('finds places and falls back to trail features with the same id', () => {
    expect(findPlaceProperties([place(1)], 1)?.kind).toBe('place');
    expect(findPlaceProperties([trail(2)], 2)).toMatchObject({ kind: 'place', id: 2 });
    expect(findPlaceProperties([trail(2)], 1)).toBeNull();
    expect(findPlaceProperties([cluster(3)], 1)).toBeNull();
  });
});
