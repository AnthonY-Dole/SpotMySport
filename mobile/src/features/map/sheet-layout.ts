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

export type SheetSnap = 'expanded' | 'collapsed' | 'closed';

export function resolveSheetSnap({
  expanded,
  current,
  vy,
  collapsedOffset,
}: {
  expanded: boolean;
  current: number;
  vy: number;
  collapsedOffset: number;
}): SheetSnap {
  if (expanded) {
    return current > collapsedOffset / 2 || vy > 0.9 ? 'collapsed' : 'expanded';
  }
  if (current > collapsedOffset + 90 || vy > 0.9) return 'closed';
  if (current < collapsedOffset - 60 || vy < -0.9) return 'expanded';
  return 'collapsed';
}

export function sheetTargetOffset(expanded: boolean, metrics: SheetMetrics): number {
  return expanded ? 0 : metrics.collapsedOffset;
}

export function shouldCaptureSheetDrag({
  expanded,
  scrollY,
  dx,
  dy,
}: {
  expanded: boolean;
  scrollY: number;
  dx: number;
  dy: number;
}): boolean {
  return expanded && scrollY <= 0 && dy > 10 && Math.abs(dy) > Math.abs(dx);
}
