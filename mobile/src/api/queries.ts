import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { fetchJson } from '@/api/client';
import type { CityList, Meta, PlaceDetail, PlacePage } from '@/api/types';
import { filtersToParams } from '@/lib/filters';
import type { SearchFilters } from '@/lib/filters';

export function useMeta() {
  return useQuery({
    queryKey: ['meta'],
    queryFn: ({ signal }) => fetchJson<Meta>('/meta', undefined, { signal }),
    staleTime: Infinity,
  });
}

export function useCities(q: string) {
  const query = q.trim();
  return useQuery({
    queryKey: ['cities', query],
    queryFn: ({ signal }) => fetchJson<CityList>('/cities', { q: query, limit: '10' }, { signal }),
    enabled: query.length >= 2,
    staleTime: 5 * 60_000,
  });
}

export function usePlace(id: number) {
  return useQuery({
    queryKey: ['place', id],
    queryFn: ({ signal }) => fetchJson<PlaceDetail>(`/places/${id}`, undefined, { signal }),
    enabled: Number.isFinite(id) && id > 0,
    staleTime: 60_000,
  });
}

export function usePlaceCount(filters: SearchFilters, enabled = true) {
  return useQuery({
    queryKey: ['places', 'count', filtersToParams(filters)],
    queryFn: ({ signal }) =>
      fetchJson<PlacePage>('/places', filtersToParams(filters, { page: 1, limit: 1 }), { signal }),
    select: (data) => data.total,
    enabled,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
}

export function usePlaceSearch(filters: SearchFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: ['places', filtersToParams(filters)],
    queryFn: ({ pageParam, signal }) =>
      fetchJson<PlacePage>(
        '/places',
        filtersToParams(filters, { page: pageParam, limit: 20 }),
        { signal },
      ),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.has_more ? last.page + 1 : undefined),
    enabled,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
}
