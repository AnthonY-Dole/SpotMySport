import { Linking, Platform } from 'react-native';

export type DirectionsTarget = { lat: number; lon: number; name: string };

function encodeLabel(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function directionsUrls(
  target: DirectionsTarget,
  platform: string,
): { primary: string; fallback: string } {
  const coords = `${target.lat},${target.lon}`;
  const label = encodeLabel(target.name);
  const fallback = `https://www.google.com/maps/dir/?api=1&destination=${coords}`;
  if (platform === 'ios') {
    return {
      primary: `http://maps.apple.com/?daddr=${coords}&q=${label}`,
      fallback,
    };
  }
  if (platform === 'android') {
    return {
      primary: `geo:${coords}?q=${coords}(${label})`,
      fallback,
    };
  }
  return { primary: fallback, fallback };
}

export async function openDirections(
  target: DirectionsTarget,
  platform: string = Platform.OS,
): Promise<void> {
  const { primary, fallback } = directionsUrls(target, platform);
  try {
    await Linking.openURL(primary);
  } catch {
    if (fallback !== primary) {
      await Linking.openURL(fallback).catch(() => undefined);
    }
  }
}
