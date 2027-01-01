import { fireEvent, render } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import {
  DefaultFiltersProvider,
  useDefaultFilters,
  useDefaultSyncedFilters,
} from '@/features/filters/DefaultFiltersProvider';

function Harness() {
  const { saveDefaults } = useDefaultFilters();
  const [filters] = useDefaultSyncedFilters({
    q: 'tennis',
    sports: ['football'],
    accessFree: true,
    nature: 'exterieur',
    features: ['douche'],
    lat: 45.7,
    lon: 4.8,
    radiusKm: 15,
  });

  return (
    <>
      <Text testID="filters">{JSON.stringify(filters)}</Text>
      <Pressable
        testID="save"
        onPress={() =>
          saveDefaults({
            sports: ['tennis'],
            accessFree: false,
            nature: 'interieur',
            features: [],
          })
        }
      />
    </>
  );
}

test('applies newly saved defaults to the mounted screen while keeping query and location', async () => {
  const view = await render(
    <DefaultFiltersProvider>
      <Harness />
    </DefaultFiltersProvider>,
  );

  await view.findByTestId('filters');
  await fireEvent.press(view.getByTestId('save'));

  expect(JSON.parse(view.getByTestId('filters').props.children)).toEqual({
    q: 'tennis',
    sports: ['tennis'],
    accessFree: false,
    nature: 'interieur',
    features: [],
    lat: 45.7,
    lon: 4.8,
    radiusKm: 15,
  });
});
