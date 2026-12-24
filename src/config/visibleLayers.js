/**
 * Which layers this fork shows, and which can never be turned on.
 *
 * The catalog still holds a few layers this list leaves out (data centres,
 * dams, sea marks and the like); they never reach the panel.
 */

/**
 * Layers shown in the panel. Phases 2 and 8 add ids here (coverage, METAR).
 */
export const VISIBLE_LAYER_IDS = Object.freeze(
  new Set([
    'flights',
    'gnss-integrity',
    'drone-airspace',
    'wind',
    'weather-radar',
  ]),
);

/**
 * Hard rule (CLAUDE.md): no military unit positions or force movements.
 * The layers are gone from the code; the ids stay blocked so that none added
 * under them later can ever be enabled, by the panel, voice, a share link or
 * saved state. The enable seam in LayerLifecycle enforces it.
 */
export const HARD_BLOCKED_LAYER_IDS = Object.freeze(
  new Set(['military', 'military-awareness', 'military-installations']),
);

/** Whether a layer id is hard-blocked from being enabled. */
export function isLayerHardBlocked(id) {
  return HARD_BLOCKED_LAYER_IDS.has(id);
}
