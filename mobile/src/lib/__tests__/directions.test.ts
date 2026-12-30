import { Linking } from 'react-native';

import { directionsUrls, openDirections } from '@/lib/directions';

const target = { lat: 45.764, lon: 4.8357, name: "Stade de l'Est" };

test('builds iOS and Android directions URLs with encoded name', () => {
  expect(directionsUrls(target, 'ios').primary).toBe(
    'http://maps.apple.com/?daddr=45.764,4.8357&q=Stade%20de%20l%27Est',
  );
  expect(directionsUrls(target, 'android').primary).toBe(
    'geo:45.764,4.8357?q=45.764,4.8357(Stade%20de%20l%27Est)',
  );
  expect(directionsUrls(target, 'web').primary).toBe(
    'https://www.google.com/maps/dir/?api=1&destination=45.764,4.8357',
  );
});

test('falls back to Google Maps web when native opening fails', async () => {
  const openURL = jest
    .spyOn(Linking, 'openURL')
    .mockRejectedValueOnce(new Error('no maps app'))
    .mockResolvedValueOnce(undefined);
  await openDirections(target, 'android');
  expect(openURL).toHaveBeenNthCalledWith(1, directionsUrls(target, 'android').primary);
  expect(openURL).toHaveBeenNthCalledWith(2, directionsUrls(target, 'android').fallback);
  openURL.mockRestore();
});
