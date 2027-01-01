import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';

import { usePlaceCount } from '@/api/queries';
import type { Meta } from '@/api/types';
import { FilterSheet } from '@/components/FilterSheet';

jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(),
  getForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));
jest.mock('@/api/queries', () => ({ usePlaceCount: jest.fn() }));
const mockUsePlaceCount = usePlaceCount as jest.Mock;
jest.mock(
  '@/features/filters/DefaultFiltersProvider',
  () => ({
    useDefaultFilters: () => ({
      defaults: { accessFree: true, nature: 'exterieur', features: [] },
      saveDefaults: jest.fn(),
    }),
  }),
);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
}));

const meta: Meta = {
  sports: [
    { key: 'football', label: 'Football' },
    { key: 'cyclisme', label: 'Vélo' },
    { key: 'bmx', label: 'BMX' },
    { key: 'vtt', label: 'VTT' },
  ],
  type_families: ['Stade'],
  natures: [{ key: 'exterieur', label: 'Extérieur' }],
  features: [{ key: 'douches', label: 'Douches' }],
};

const mockRequestPermission = Location.requestForegroundPermissionsAsync as jest.Mock;
const mockGetForegroundPermission = Location.getForegroundPermissionsAsync as jest.Mock;
const mockGetPosition = Location.getCurrentPositionAsync as jest.Mock;

beforeEach(() => {
  mockUsePlaceCount.mockReturnValue({ data: undefined });
  mockRequestPermission.mockResolvedValue({ granted: true });
  mockGetForegroundPermission.mockResolvedValue({ granted: false });
  mockGetPosition.mockResolvedValue({ coords: { latitude: 45.764, longitude: 4.8357 } });
});

test('unfolds all sports then keeps only relevant ones while typing', async () => {
  const view = await render(
    <FilterSheet
      visible
      filters={{ features: [] }}
      meta={meta}
      resultCount={36}
      onApply={jest.fn()}
      onClose={jest.fn()}
    />,
  );

  expect(view.getAllByText('Tous les sports').length).toBeGreaterThan(0);
  expect(view.getByText('Football')).toBeTruthy();
  expect(view.getByText('Vélo')).toBeTruthy();
  expect(view.queryByText("Type d'installation")).toBeNull();
  expect(view.queryByText('Équipements')).toBeNull();
  expect(view.queryByText('Douches')).toBeNull();

  await fireEvent.changeText(view.getByLabelText('Rechercher un sport'), 'velo');

  expect(view.getByText('Sports pertinents')).toBeTruthy();
  expect(view.getAllByText('Vélo').length).toBeGreaterThan(0);
  expect(view.getByText('BMX')).toBeTruthy();
  expect(view.getByText('VTT')).toBeTruthy();
  expect(view.queryByText('Football')).toBeNull();
  expect(view.getByText('3 résultats')).toBeTruthy();
});

test('selects a sport and sends it to onApply', async () => {
  const onApply = jest.fn();
  const view = await render(
    <FilterSheet
      visible
      filters={{ features: [], accessFree: true }}
      meta={meta}
      resultCount={36}
      onApply={onApply}
      onClose={jest.fn()}
    />,
  );

  await fireEvent.changeText(view.getByLabelText('Rechercher un sport'), 'velo');
  await fireEvent.press(view.getByRole('checkbox', { name: 'VTT' }));
  await fireEvent.press(view.getByRole('button', { name: 'Afficher 36 spots' }));

  expect(onApply).toHaveBeenCalledWith(
    expect.objectContaining({ sports: ['vtt'], accessFree: true }),
  );
});

test('multi-selects sports and reflects the live result count in the CTA', async () => {
  mockUsePlaceCount.mockReturnValue({ data: 12 });
  const onApply = jest.fn();
  const view = await render(
    <FilterSheet
      visible
      filters={{ features: [], accessFree: true }}
      meta={meta}
      resultCount={36}
      onApply={onApply}
      onClose={jest.fn()}
    />,
  );

  await fireEvent.changeText(view.getByLabelText('Rechercher un sport'), 'velo');
  await fireEvent.press(view.getByRole('checkbox', { name: 'VTT' }));
  await fireEvent.press(view.getByRole('checkbox', { name: 'BMX' }));
  await fireEvent.press(view.getByRole('button', { name: 'Afficher 12 spots' }));

  expect(onApply).toHaveBeenCalledWith(
    expect.objectContaining({ sports: ['vtt', 'bmx'], accessFree: true }),
  );
});

test('keeps the distance slider usable without a location', async () => {
  const onApply = jest.fn();
  const view = await render(
    <FilterSheet
      visible
      filters={{ features: [] }}
      meta={meta}
      resultCount={36}
      onApply={onApply}
      onClose={jest.fn()}
    />,
  );

  expect(view.getByText('10 km')).toBeTruthy();
  expect(view.getByText('Déplacez le curseur pour filtrer autour de vous.')).toBeTruthy();
  await fireEvent.press(view.getByRole('button', { name: 'Augmenter la distance' }));
  expect(view.getByText('15 km')).toBeTruthy();
  await waitFor(() => expect(mockGetPosition).toHaveBeenCalled());
  await waitFor(() =>
    expect(view.queryByText('Déplacez le curseur pour filtrer autour de vous.')).toBeNull(),
  );
  await fireEvent.press(view.getByRole('button', { name: 'Afficher 36 spots' }));

  expect(onApply).toHaveBeenCalledWith(
    expect.objectContaining({ radiusKm: 15, lat: 45.764, lon: 4.8357 }),
  );
});

test('locates automatically when location permission was already granted', async () => {
  mockGetForegroundPermission.mockResolvedValue({ granted: true });
  const onApply = jest.fn();
  const view = await render(
    <FilterSheet
      visible
      filters={{ features: [] }}
      meta={meta}
      resultCount={36}
      onApply={onApply}
      onClose={jest.fn()}
    />,
  );

  await waitFor(() => expect(mockGetPosition).toHaveBeenCalled());
  await fireEvent.press(view.getByRole('button', { name: 'Afficher 36 spots' }));
  expect(onApply).toHaveBeenCalledWith(
    expect.objectContaining({ lat: 45.764, lon: 4.8357, radiusKm: 10 }),
  );
});

test('explains when location permission is denied while setting distance', async () => {
  mockRequestPermission.mockResolvedValue({ granted: false });
  const view = await render(
    <FilterSheet
      visible
      filters={{ features: [] }}
      meta={meta}
      resultCount={36}
      onApply={jest.fn()}
      onClose={jest.fn()}
    />,
  );

  await fireEvent.press(view.getByRole('button', { name: 'Augmenter la distance' }));

  await waitFor(() =>
    expect(view.getByText('Autorisez la localisation pour filtrer autour de vous.')).toBeTruthy(),
  );
});

test('shows a helpful empty state for an unknown query', async () => {
  const view = await render(
    <FilterSheet
      visible
      filters={{ features: [] }}
      meta={meta}
      onApply={jest.fn()}
      onClose={jest.fn()}
    />,
  );

  await fireEvent.changeText(view.getByLabelText('Rechercher un sport'), 'zzz');

  expect(view.getByText('Aucun sport trouvé pour « zzz »')).toBeTruthy();
  expect(view.getByText('Essayez « vélo », « eau », « raquette »…')).toBeTruthy();
});
