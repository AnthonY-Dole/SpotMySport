import {
  getSheetMetrics,
  resolveSheetSnap,
  sheetTargetOffset,
  shouldCaptureSheetDrag,
} from '@/features/map/sheet-layout';

test('leaves a map strip visible and puts collapsed sheet at 58%', () => {
  const metrics = getSheetMetrics(850, 47);
  expect(metrics.sheetHeight).toBe(747);
  expect(metrics.collapsedHeight).toBe(493);
  expect(metrics.collapsedOffset).toBe(254);
});

test('keeps sheet usable on a small window', () => {
  const metrics = getSheetMetrics(520, 20);
  expect(metrics.sheetHeight).toBe(444);
  expect(metrics.collapsedHeight).toBe(320);
  expect(metrics.collapsedOffset).toBe(124);
});

test('collapses an expanded sheet after a slow drag past halfway', () => {
  expect(
    resolveSheetSnap({ expanded: true, current: 200, vy: 0.2, collapsedOffset: 254 }),
  ).toBe('collapsed');
  expect(
    resolveSheetSnap({ expanded: true, current: 60, vy: 0.2, collapsedOffset: 254 }),
  ).toBe('expanded');
  expect(
    resolveSheetSnap({ expanded: true, current: 20, vy: 1, collapsedOffset: 254 }),
  ).toBe('collapsed');
});

test('resolves collapsed drags, flings and small movements', () => {
  expect(
    resolveSheetSnap({ expanded: false, current: 254, vy: 0.1, collapsedOffset: 254 }),
  ).toBe('collapsed');
  expect(
    resolveSheetSnap({ expanded: false, current: 254, vy: -1, collapsedOffset: 254 }),
  ).toBe('expanded');
  expect(
    resolveSheetSnap({ expanded: false, current: 354, vy: 0.1, collapsedOffset: 254 }),
  ).toBe('closed');
});

test('keeps an expanded sheet open when the window resizes', () => {
  const metrics = getSheetMetrics(850, 47);
  expect(sheetTargetOffset(true, metrics)).toBe(0);
  expect(sheetTargetOffset(false, metrics)).toBe(254);
});

test('captures downward drags from the top of expanded content', () => {
  expect(shouldCaptureSheetDrag({ expanded: true, scrollY: 0, dx: 4, dy: 20 })).toBe(true);
  expect(shouldCaptureSheetDrag({ expanded: true, scrollY: 80, dx: 4, dy: 20 })).toBe(false);
  expect(shouldCaptureSheetDrag({ expanded: true, scrollY: 0, dx: 4, dy: -20 })).toBe(false);
  expect(shouldCaptureSheetDrag({ expanded: false, scrollY: 0, dx: 4, dy: 20 })).toBe(false);
});
