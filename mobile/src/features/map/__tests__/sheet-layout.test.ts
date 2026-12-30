import { getSheetMetrics } from '@/features/map/sheet-layout';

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
