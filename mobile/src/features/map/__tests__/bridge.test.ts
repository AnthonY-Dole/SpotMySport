import { parseMapMessage, serializeRnMessage } from '../bridge';

describe('parseMapMessage', () => {
  it('parses a valid idle message', () => {
    expect(parseMapMessage('{"type":"idle","bbox":[1,45,5,47],"zoom":9}')).toEqual({
      type: 'idle',
      bbox: [1, 45, 5, 47],
      zoom: 9,
    });
  });

  it('parses ready, placePress and clusterPress messages', () => {
    expect(parseMapMessage('{"type":"ready"}')).toEqual({ type: 'ready' });
    expect(parseMapMessage('{"type":"placePress","id":12}')).toEqual({
      type: 'placePress',
      id: 12,
    });
    expect(
      parseMapMessage('{"type":"clusterPress","cell":"3:4","bbox":[1,45,5,47]}'),
    ).toEqual({ type: 'clusterPress', cell: '3:4', bbox: [1, 45, 5, 47] });
  });

  it('rejects invalid JSON, unknown types and malformed payloads', () => {
    expect(parseMapMessage('not json')).toBeNull();
    expect(parseMapMessage('{"type":"unknown"}')).toBeNull();
    expect(parseMapMessage('{"type":"placePress","id":"12"}')).toBeNull();
    expect(parseMapMessage('{"type":"placePress","id":1.5}')).toBeNull();
    expect(parseMapMessage('{"type":"idle","bbox":[5,45,1,47],"zoom":9}')).toBeNull();
    expect(parseMapMessage('{"type":"idle","bbox":[1,47,5,45],"zoom":9}')).toBeNull();
    expect(parseMapMessage('{"type":"idle","bbox":[1,45,5],"zoom":9}')).toBeNull();
    expect(parseMapMessage('{"type":"idle","bbox":[1,45,5,47],"zoom":"9"}')).toBeNull();
    expect(parseMapMessage('{"type":"clusterPress","cell":3,"bbox":[1,45,5,47]}')).toBeNull();
    expect(parseMapMessage('{"type":"clusterPress","cell":"3:4","bbox":[1,45,5,47,6]}')).toBeNull();
    expect(parseMapMessage('null')).toBeNull();
    expect(parseMapMessage('[]')).toBeNull();
  });
});

describe('serializeRnMessage', () => {
  it('round-trips RN to map messages', () => {
    expect(JSON.parse(serializeRnMessage({ type: 'setSelected', id: 3 }))).toEqual({
      type: 'setSelected',
      id: 3,
    });
    expect(JSON.parse(serializeRnMessage({ type: 'setStyle', scheme: 'dark' }))).toEqual({
      type: 'setStyle',
      scheme: 'dark',
    });
    expect(JSON.parse(serializeRnMessage({ type: 'flyTo', lat: 45.7, lon: 4.8, zoom: 14 }))).toEqual({
      type: 'flyTo',
      lat: 45.7,
      lon: 4.8,
      zoom: 14,
    });
    expect(JSON.parse(serializeRnMessage({ type: 'focusPlace', lat: 45.7, lon: 4.8 }))).toEqual({
      type: 'focusPlace',
      lat: 45.7,
      lon: 4.8,
    });
  });
});
