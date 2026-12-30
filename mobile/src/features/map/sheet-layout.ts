export type SheetMetrics = {
  sheetHeight: number;
  collapsedHeight: number;
  collapsedOffset: number;
};

export function getSheetMetrics(windowHeight: number, topInset: number): SheetMetrics {
  const sheetHeight = Math.round(Math.min(windowHeight - topInset - 56, windowHeight * 0.9));
  const collapsedHeight = Math.min(
    sheetHeight,
    Math.max(320, Math.round(windowHeight * 0.58)),
  );
  return {
    sheetHeight,
    collapsedHeight,
    collapsedOffset: sheetHeight - collapsedHeight,
  };
}
