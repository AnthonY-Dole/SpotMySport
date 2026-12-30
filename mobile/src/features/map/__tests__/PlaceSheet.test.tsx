import { fireEvent, render } from '@testing-library/react-native';
import { Animated } from 'react-native';

import { usePlace } from '@/api/queries';
import type { MapPlaceProperties, Meta } from '@/api/types';
import { PlaceSheet } from '@/features/map/PlaceSheet';
import { ThemeProvider } from '@/theme/ThemeProvider';

jest.mock('@/api/queries', () => ({ usePlace: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
}));

const usePlaceMock = usePlace as jest.Mock;
const summary: MapPlaceProperties = {
  kind: 'place',
  id: 42,
  name: 'Terrain de football',
  primary_sport: 'football',
  type_famille: null,
  access_free: true,
  nature: null,
  city_name: 'Lyon',
};
const meta: Meta = { sports: [], type_families: [], natures: [], features: [] };

function mockQuery(overrides: Record<string, unknown>) {
  usePlaceMock.mockReturnValue({
    isPending: false,
    isError: false,
    data: undefined,
    error: null,
    refetch: jest.fn(),
    ...overrides,
  });
}

function renderSheet(onClose = jest.fn()) {
  return render(
    <ThemeProvider>
      <PlaceSheet placeId={42} summary={summary} meta={meta} onClose={onClose} />
    </ThemeProvider>,
  );
}

beforeEach(() => {
  usePlaceMock.mockReset();
  jest.spyOn(Animated, 'spring').mockImplementation(
    () => ({ start: jest.fn(), stop: jest.fn() }) as unknown as Animated.CompositeAnimation,
  );
  jest.spyOn(Animated, 'timing').mockImplementation(
    (_value, config) =>
      ({
        start: (callback?: (result: { finished: boolean }) => void) =>
          callback?.({ finished: true }),
        stop: jest.fn(),
      }) as unknown as Animated.CompositeAnimation,
  );
});

afterEach(() => {
  jest.restoreAllMocks();
});

test('shows a close button while loading and closes the sheet', async () => {
  mockQuery({ isPending: true });
  const onClose = jest.fn();
  const view = await renderSheet(onClose);

  await fireEvent.press(view.getByRole('button', { name: 'Fermer' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('allows closing and retrying from the error state', async () => {
  const refetch = jest.fn();
  mockQuery({ isError: true, error: new Error('boom'), refetch });
  const onClose = jest.fn();
  const view = await renderSheet(onClose);

  await fireEvent.press(view.getByRole('button', { name: 'Fermer' }));
  expect(onClose).toHaveBeenCalledTimes(1);

  await fireEvent.press(view.getByRole('button', { name: 'Réessayer' }));
  expect(refetch).toHaveBeenCalledTimes(1);
});

test('toggles the sheet between collapsed and expanded', async () => {
  mockQuery({ isPending: true });
  const view = await renderSheet();

  const handle = view.getByLabelText('Agrandir le panneau');
  expect(handle.props.accessibilityState).toEqual({ expanded: false });
  await fireEvent(handle, 'accessibilityTap');
  expect(view.getByLabelText('Réduire le panneau').props.accessibilityState).toEqual({
    expanded: true,
  });
});
