export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Room for the pill and a two-line message; the rest of the window is transparent. */
export const PILL_SIZE = { width: 380, height: 84 } as const;
/** Above the Dock or taskbar (the work area already leaves them out). */
const BOTTOM_GAP = 20;

/** Where the pill sits: centred at the bottom of the screen the pointer is on. */
export function pillBounds(workArea: Rect, size: { width: number; height: number } = PILL_SIZE): Rect {
  return {
    x: Math.round(workArea.x + (workArea.width - size.width) / 2),
    y: Math.round(workArea.y + workArea.height - size.height - BOTTOM_GAP),
    width: size.width,
    height: size.height,
  };
}
