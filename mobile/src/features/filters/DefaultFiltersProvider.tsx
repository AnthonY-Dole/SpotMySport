import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import {
  DEFAULT_FILTERS,
  DEFAULT_FILTER_VALUES,
  defaultValuesFromFilters,
  defaultValuesToFilters,
  filtersWithDefaults,
  parseDefaultValues,
} from '@/lib/filters';
import type { SearchFilters } from '@/lib/filters';

const STORAGE_KEY = 'spotmysport.default_filters';

type DefaultFiltersContextValue = {
  defaults: SearchFilters;
  saveDefaults: (filters: SearchFilters) => void;
  resetDefaults: () => void;
};

const DefaultFiltersContext = createContext<DefaultFiltersContextValue | null>(null);

export function DefaultFiltersProvider({ children }: { children: ReactNode }) {
  const [defaults, setDefaults] = useState<SearchFilters>(DEFAULT_FILTERS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!active || !raw) return;
        setDefaults(defaultValuesToFilters(parseDefaultValues(JSON.parse(raw) as unknown)));
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const saveDefaults = useCallback((filters: SearchFilters) => {
    const values = defaultValuesFromFilters(filters);
    setDefaults(defaultValuesToFilters(values));
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(values)).catch(() => undefined);
  }, []);

  const resetDefaults = useCallback(() => {
    setDefaults(DEFAULT_FILTERS);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_FILTER_VALUES)).catch(() => undefined);
  }, []);

  const value = useMemo<DefaultFiltersContextValue>(
    () => ({ defaults, saveDefaults, resetDefaults }),
    [defaults, saveDefaults, resetDefaults],
  );

  if (!ready) return null;

  return <DefaultFiltersContext.Provider value={value}>{children}</DefaultFiltersContext.Provider>;
}

export function useDefaultFilters(): DefaultFiltersContextValue {
  const value = useContext(DefaultFiltersContext);
  if (!value) {
    throw new Error('useDefaultFilters must be used inside DefaultFiltersProvider');
  }
  return value;
}

export function useDefaultSyncedFilters(initial: SearchFilters) {
  const { defaults } = useDefaultFilters();
  const [filters, setFilters] = useState<SearchFilters>(initial);
  const defaultsRef = useRef(defaults);

  useEffect(() => {
    if (defaultsRef.current === defaults) return;
    defaultsRef.current = defaults;
    setFilters((current) => filtersWithDefaults(current, defaults));
  }, [defaults]);

  return [filters, setFilters] as const;
}
