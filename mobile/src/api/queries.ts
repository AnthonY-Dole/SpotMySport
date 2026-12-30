import { useQuery } from '@tanstack/react-query';

import { fetchJson } from '@/api/client';
import type { CityList, Meta, PlaceDetail } from '@/api/types';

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
  });
}

export function usePlace(id: number) {
  return useQuery({
    queryKey: ['place', id],
    queryFn: ({ signal }) => fetchJson<PlaceDetail>(`/places/${id}`, undefined, { signal }),
    enabled: Number.isFinite(id) && id > 0,
  });
}
