// The phone sheet's three heights (issue 22): down (only the slim verdict
// bar), half and full. Pure maths, so the gesture rules can be tested without
// a browser; phoneSheet.js does the DOM work.

export const SNAPS = Object.freeze(['peek', 'half', 'full']);

/** Height of the sheet when down: the slim verdict bar and its padding. */
export const PEEK_PX = 52;
/** Map left visible above the sheet at full height (top buttons stay usable). */
export const FULL_TOP_GAP_PX = 96;
/** A flick faster than this (px per ms) goes one step that way, whatever the distance. */
export const FLICK_PX_PER_MS = 0.5;
/** Moves shorter than this are a tap, not a drag. */
export const TAP_SLOP_PX = 6;

/**
 * @param {number} viewportH window height in px
 * @param {number} raisedBottomPx distance from the bottom of the screen to the
 *   bottom of the raised sheet (the tab bar and its gap)
 * @param {number} handlePx height of the grab bar above the sheet
 */
export function snapHeights(viewportH, raisedBottomPx, handlePx) {
  const half = Math.round(viewportH * 0.52);
  const full = Math.max(
    half,
    Math.round(viewportH - raisedBottomPx - handlePx - FULL_TOP_GAP_PX),
  );
  return { peek: PEEK_PX, half, full };
}

/**
 * On a phone held sideways the sheet is a panel beside the map (issue 140): down,
 * or the whole height under its grab bar. Half and full are the same.
 */
export function sideHeights(viewportH, handlePx) {
  const full = Math.max(PEEK_PX, viewportH - handlePx);
  return { peek: PEEK_PX, half: full, full };
}

/** A tap on the grab bar steps up, and from full goes back down. */
export function snapAfterTap(snap, side = false) {
  if (snap === 'peek') return 'half';
  if (side) return 'peek';
  if (snap === 'half') return 'full';
  return 'peek';
}

/**
 * Where a drag lands: a quick flick goes one step in its direction, a slow
 * drag to the nearest height.
 * @param {{ from: string, height: number, velocity: number, heights: Record<string, number> }} input
 *   velocity in px per ms, positive when the finger moves UP (the sheet grows)
 */
export function snapAfterDrag({ from, height, velocity, heights }) {
  const at = SNAPS.indexOf(from) < 0 ? 0 : SNAPS.indexOf(from);
  if (velocity > FLICK_PX_PER_MS) {
    // Past the start height, or still at it: the next height up.
    const up = SNAPS.findIndex(
      (s) => heights[s] > Math.max(height, heights[SNAPS[at]]),
    );
    return SNAPS[up < 0 ? SNAPS.length - 1 : up];
  }
  if (velocity < -FLICK_PX_PER_MS) {
    const below = SNAPS.filter(
      (s) => heights[s] < Math.min(height, heights[SNAPS[at]]),
    );
    return below.length ? below[below.length - 1] : SNAPS[0];
  }
  let best = SNAPS[0];
  for (const s of SNAPS)
    if (Math.abs(heights[s] - height) < Math.abs(heights[best] - height))
      best = s;
  return best;
}

/** Keep a dragged height between a little under down and full. */
export function clampHeight(height, heights) {
  return Math.min(heights.full, Math.max(heights.peek * 0.6, height));
}
