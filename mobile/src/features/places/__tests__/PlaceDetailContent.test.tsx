import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking, Platform } from 'react-native';

import type { Meta, PlaceDetail } from '@/api/types';
import { PlaceDetailContent } from '@/features/places/PlaceDetailContent';
import { directionsUrls } from '@/lib/directions';
import { ThemeProvider } from '@/theme/ThemeProvider';

const meta: Meta = {
  sports: [
    { key: 'football', label: 'Football' },
    { key: 'natation', label: 'Natation' },
  ],
  type_families: ['Terrain de grands jeux', 'Piscine'],
  natures: [
    { key: 'interieur', label: 'Intérieur' },
    { key: 'exterieur', label: 'Extérieur' },
  ],
  features: [
    { key: 'douche', label: 'Douche' },
    { key: 'sanitaires', label: 'Sanitaires' },
  ],
};

function makePlace(overrides: Partial<PlaceDetail> = {}): PlaceDetail {
  return {
    id: 42,
    name: 'Terrain de football',
    site_name: 'Stade Municipal',
    primary_sport: 'football',
    sports: ['football'],
    type_name: 'Terrain de football',
    type_famille: 'Terrain de grands jeux',
    city_name: 'Lyon',
    postal_code: '69001',
    lat: 45.764,
    lon: 4.8357,
    access_free: true,
    nature: 'exterieur',
    wheelchair: true,
    distance_m: null,
    description: null,
    address: null,
    department_code: null,
    department_name: null,
    region_name: null,
    website: null,
    phone: null,
    opening_hours: null,
    access_public: true,
    raw_activities: [],
    features: {},
    dimensions: {},
    sources: [
      {
        source: 'data_es',
        source_id: 'E001',
        source_updated_at: '2026-01-15',
        licence: 'Licence Ouverte / Etalab 2.0',
        source_url: 'https://equipements.sports.gouv.fr',
      },
    ],
    updated_at: '2026-02-03T10:00:00Z',
    ...overrides,
  };
}

function renderDetail(
  place: PlaceDetail,
  detailMeta: Meta | null = meta,
  props: { embedded?: boolean; onClose?: () => void } = {},
) {
  return render(
    <ThemeProvider>
      <PlaceDetailContent place={place} meta={detailMeta} {...props} />
    </ThemeProvider>,
  );
}

test('renders only the header and sources for a minimal place', async () => {
  await renderDetail(
    makePlace({
      site_name: null,
      type_name: null,
      type_famille: null,
      city_name: null,
      postal_code: null,
      access_free: null,
      access_public: null,
      wheelchair: null,
      nature: null,
    }),
  );

  expect(screen.getByText('Terrain de football')).toBeTruthy();
  expect(screen.getByText('Sources et licences')).toBeTruthy();

  for (const hidden of [
    'Horaires',
    'Téléphone',
    'Site web',
    'Description',
    'Équipements',
    'Dimensions',
    'Adresse',
    'Accès',
    'Nature',
    'Type',
    'Photos',
  ]) {
    expect(screen.queryByText(hidden)).toBeNull();
  }
});

test('renders every available section and never calls a non-free place paid', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await renderDetail(
    makePlace({
      description: 'Terrain synthétique éclairé.',
      address: '12 rue du Stade',
      website: 'https://example.org/stade',
      phone: '+33123456789',
      opening_hours: 'Lun-Ven 08:00-20:00',
      access_free: false,
      wheelchair: false,
      raw_activities: ['Football', 'Athlétisme'],
      sports: ['football', 'natation'],
      features: { douche: true, tribunes: 500, sol: 'Synthétique' },
      dimensions: { longueur: 105, surface: 7140, sae_couloirs: 12 },
      sources: [
        {
          source: 'data_es',
          source_id: 'E001',
          source_updated_at: '2026-01-15',
          licence: 'Licence Ouverte / Etalab 2.0',
          source_url: 'https://equipements.sports.gouv.fr',
        },
        {
          source: 'osm',
          source_id: 'way/123',
          source_updated_at: null,
          licence: 'ODbL 1.0',
          source_url: 'https://www.openstreetmap.org/way/123',
        },
      ],
    }),
  );

  expect(screen.getAllByText('Terrain de football').length).toBeGreaterThan(0);
  expect(screen.getByText('Stade Municipal')).toBeTruthy();
  expect(screen.getByText('Description')).toBeTruthy();
  expect(screen.getByText('Terrain synthétique éclairé.')).toBeTruthy();
  expect(screen.getByText('Adresse')).toBeTruthy();
  expect(screen.getByText('12 rue du Stade')).toBeTruthy();
  expect(screen.getByText('69001 Lyon')).toBeTruthy();
  expect(screen.getByText('Type')).toBeTruthy();
  expect(screen.getByText('Nature')).toBeTruthy();
  expect(screen.getByText('Extérieur')).toBeTruthy();
  expect(screen.getByText('Accès')).toBeTruthy();
  expect(screen.getByText('Accès libre : non')).toBeTruthy();
  expect(screen.getByText('Ouvert au public : oui')).toBeTruthy();
  expect(screen.getByText('Non accessible PMR')).toBeTruthy();
  expect(screen.queryByText(/payant/i)).toBeNull();

  expect(screen.getByText('Sports et activités')).toBeTruthy();
  expect(screen.getByText('Football')).toBeTruthy();
  expect(screen.getByText('Natation')).toBeTruthy();
  expect(screen.getByText('Activités déclarées : Football, Athlétisme')).toBeTruthy();

  expect(screen.getByText('Équipements')).toBeTruthy();
  expect(screen.getByText('Douche')).toBeTruthy();
  expect(screen.getByText('Tribunes')).toBeTruthy();
  expect(screen.getByText('Sol')).toBeTruthy();
  expect(screen.getByText('Synthétique')).toBeTruthy();

  expect(screen.getByText('Dimensions')).toBeTruthy();
  expect(screen.getByText('Longueur')).toBeTruthy();
  expect(screen.getByText('105 m')).toBeTruthy();
  expect(screen.getByText('Surface')).toBeTruthy();
  expect(screen.getByText('7140 m²')).toBeTruthy();
  expect(screen.getByText('Couloirs')).toBeTruthy();

  expect(screen.getByText('Site web')).toBeTruthy();
  expect(screen.getByText('https://example.org/stade')).toBeTruthy();
  await fireEvent.press(screen.getByRole('link', { name: 'https://example.org/stade' }));
  expect(openURL).toHaveBeenCalledWith('https://example.org/stade');

  expect(screen.getByText('Téléphone')).toBeTruthy();
  await fireEvent.press(screen.getByRole('link', { name: '+33123456789' }));
  expect(openURL).toHaveBeenCalledWith('tel:+33123456789');

  expect(screen.getByText('Horaires')).toBeTruthy();
  expect(screen.getByText('Lun-Ven 08:00-20:00')).toBeTruthy();

  expect(screen.getByText('Sources et licences')).toBeTruthy();
  expect(screen.getByText(/Data ES/)).toBeTruthy();
  expect(screen.getByText(/OpenStreetMap/)).toBeTruthy();
  expect(screen.getByText(/Licence Ouverte \/ Etalab 2\.0/)).toBeTruthy();
  expect(screen.getByText(/ODbL 1\.0/)).toBeTruthy();
  expect(screen.getByText(/15\/01\/2026/)).toBeTruthy();
  expect(screen.getByText(/Dernière mise à jour : 03\/02\/2026/)).toBeTruthy();

  openURL.mockRestore();
});

test('shows site_name only once when it equals name', async () => {
  await renderDetail(makePlace({ name: 'Gymnase', site_name: 'Gymnase' }));

  expect(screen.getAllByText('Gymnase')).toHaveLength(1);
});

test('embedded mode skips the hero and keeps the close action', async () => {
  const onClose = jest.fn();
  await renderDetail(makePlace(), meta, { embedded: true, onClose });

  expect(screen.queryByTestId('place-hero')).toBeNull();
  expect(screen.getAllByText('Terrain de football').length).toBeGreaterThan(0);
  await fireEvent.press(screen.getByRole('button', { name: 'Fermer' }));
  expect(onClose).toHaveBeenCalled();
});

test('shows the photo carousel only when photos are provided', async () => {
  await renderDetail(
    makePlace({
      photos: ['https://example.org/a.jpg', 'https://example.org/b.jpg'],
    }),
  );

  expect(screen.getByText('Photos')).toBeTruthy();
  expect(screen.getByLabelText('Photo 1')).toBeTruthy();
  expect(screen.getByLabelText('Photo 2')).toBeTruthy();
});

test('navigates with the platform maps URL', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  const place = makePlace({ name: "Stade de l'Est" });
  await renderDetail(place, meta, { embedded: true });

  await fireEvent.press(screen.getByRole('button', { name: 'Naviguer vers ce lieu' }));

  expect(openURL).toHaveBeenCalledWith(
    directionsUrls({ lat: place.lat, lon: place.lon, name: place.name }, Platform.OS).primary,
  );
  openURL.mockRestore();
});
