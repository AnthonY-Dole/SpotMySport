import type { MapCollection } from '@/api/types';

export type Bbox = [number, number, number, number]; // minLon, minLat, maxLon, maxLat

export type RnToMapMessage =
  | { type: 'setStyle'; scheme: 'light' | 'dark' }
  | { type: 'setData'; data: MapCollection }
  | { type: 'setUserLocation'; lat: number; lon: number }
  | { type: 'flyTo'; lat: number; lon: number; zoom?: number }
  | { type: 'focusPlace'; lat: number; lon: number }
  | { type: 'setSelected'; id: number | null };

export type MapToRnMessage =
  | { type: 'ready' }
  | { type: 'idle'; bbox: Bbox; zoom: number }
  | { type: 'placePress'; id: number }
  | { type: 'clusterPress'; cell: string; bbox: Bbox };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isBbox(value: unknown): value is Bbox {
  if (!Array.isArray(value) || value.length !== 4) return false;
  if (!value.every(isFiniteNumber)) return false;
  const [minLon, minLat, maxLon, maxLat] = value as Bbox;
  return minLon < maxLon && minLat < maxLat;
}

export function parseMapMessage(raw: string): MapToRnMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;

  switch (data.type) {
    case 'ready':
      return { type: 'ready' };
    case 'idle': {
      if (!isBbox(data.bbox) || !isFiniteNumber(data.zoom)) return null;
      return { type: 'idle', bbox: data.bbox, zoom: data.zoom };
    }
    case 'placePress': {
      if (!Number.isInteger(data.id)) return null;
      return { type: 'placePress', id: data.id as number };
    }
    case 'clusterPress': {
      if (typeof data.cell !== 'string' || !isBbox(data.bbox)) return null;
      return { type: 'clusterPress', cell: data.cell, bbox: data.bbox };
    }
    default:
      return null;
  }
}

export function serializeRnMessage(message: RnToMapMessage): string {
  return JSON.stringify(message);
}
