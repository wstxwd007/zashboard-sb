// WheelEvent deltaMode: pixels (0), lines (1), pages (2).
export const chartScrollDelta = (delta: number, mode: number, height: number): number =>
  delta * (mode === 1 ? 16 : mode === 2 ? height : 1)
