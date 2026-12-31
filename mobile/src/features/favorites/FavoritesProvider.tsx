import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import type { Nature } from '@/api/types';

const STORAGE_KEY = 'spotmysport.favorites';

export type FavoritePlace = {
  id: number;
  name: string;
  primary_sport: string | null;
  type_famille: string | null;
  city_name: string | null;
  nature: Nature | null;
  access_free: boolean | null;
  savedAt: number;
};

type FavoriteInput = Pick<
  FavoritePlace,
  'id' | 'name' | 'primary_sport' | 'type_famille' | 'city_name' | 'nature' | 'access_free'
>;

type FavoritesContextValue = {
  favorites: FavoritePlace[];
  isFavorite: (id: number) => boolean;
  toggleFavorite: (place: FavoriteInput) => void;
};

const FavoritesContext = createContext<FavoritesContextValue | null>(null);

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const [favorites, setFavorites] = useState<FavoritePlace[]>([]);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!active || !raw) return;
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setFavorites(
            parsed.filter(
              (item): item is FavoritePlace =>
                Boolean(item) &&
                typeof item === 'object' &&
                typeof (item as FavoritePlace).id === 'number' &&
                typeof (item as FavoritePlace).name === 'string',
            ),
          );
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const toggleFavorite = useCallback((place: FavoriteInput) => {
    setFavorites((current) => {
      const exists = current.some((item) => item.id === place.id);
      const next = exists
        ? current.filter((item) => item.id !== place.id)
        : [{ ...place, savedAt: Date.now() }, ...current];
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  }, []);

  const value = useMemo<FavoritesContextValue>(
    () => ({
      favorites,
      isFavorite: (id) => favorites.some((item) => item.id === id),
      toggleFavorite,
    }),
    [favorites, toggleFavorite],
  );

  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}

export function useFavorites(): FavoritesContextValue {
  const value = useContext(FavoritesContext);
  if (!value) {
    throw new Error('useFavorites must be used inside FavoritesProvider');
  }
  return value;
}
