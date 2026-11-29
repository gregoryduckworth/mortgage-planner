export interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface Placement {
  top: number;
  left: number;
  /** Where the note sits relative to the highlighted area, or "docked" to the bottom of the screen. */
  side: "below" | "above" | "right" | "left" | "docked";
}

/** Below this width the note always sits along the bottom of the screen. */
export const DOCK_BELOW_WIDTH = 640;
const GAP = 12;
const EDGE = 12;

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(value, max));

/**
 * Where to put the tour's note so it doesn't cover the highlighted area: below it, above it, to its
 * right or left, in that order of preference, kept inside the screen. On a narrow screen, or when
 * the area leaves no room on any side, the note docks to the bottom of the screen.
 */
export function placeNote(target: Box, note: { width: number; height: number }, viewport: { width: number; height: number }): Placement {
  const docked: Placement = {
    side: "docked",
    left: EDGE,
    top: viewport.height - note.height - EDGE,
  };
  if (viewport.width < DOCK_BELOW_WIDTH) return docked;

  const maxLeft = viewport.width - note.width - EDGE;
  const maxTop = viewport.height - note.height - EDGE;
  const alignedLeft = clamp(target.left, EDGE, maxLeft);
  const alignedTop = clamp(target.top, EDGE, maxTop);
  const bottom = target.top + target.height;
  const right = target.left + target.width;

  if (bottom + GAP + note.height <= viewport.height - EDGE) return { side: "below", top: bottom + GAP, left: alignedLeft };
  if (target.top - GAP - note.height >= EDGE) return { side: "above", top: target.top - GAP - note.height, left: alignedLeft };
  if (right + GAP + note.width <= viewport.width - EDGE) return { side: "right", top: alignedTop, left: right + GAP };
  if (target.left - GAP - note.width >= EDGE) return { side: "left", top: alignedTop, left: target.left - GAP - note.width };
  return { ...docked, left: maxLeft };
}
