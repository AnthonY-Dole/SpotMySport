import { useQuery } from '@tanstack/react-query';

import { fetchJson } from '@/api/client';
import type { Meta } from '@/api/types';

export function useMeta() {
  return useQuery({
    queryKey: ['meta'],
    queryFn: ({ signal }) => fetchJson<Meta>('/meta', undefined, { signal }),
    staleTime: Infinity,
  });
}
