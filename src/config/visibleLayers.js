/**
 * Which layers this fork shows, and which can never be turned on.
 *
 * The catalog still holds three layers this list leaves out (rain radar,
 * which covers only the United States, satellite clouds and lightning
 * density); they never reach the panel.
 */

/**
 * Layers shown in the panel. Phases 2 and 8 add ids here (coverage, METAR).
 */
export const VISIBLE_LAYER_IDS = Object.freeze(
  new Set(['flights', 'gnss-integrity', 'drone-airspace', 'wind']),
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

/**
 * Everything that can never be switched on: the hard rule above, and the rain
 * radar, which has no data here. An old link or saved view may still name it.
 */
export const BLOCKED_LAYER_IDS = Object.freeze(
  new Set([...HARD_BLOCKED_LAYER_IDS, 'weather-radar']),
);

/** Whether a layer id is hard-blocked from being enabled. */
export function isLayerHardBlocked(id) {
  return HARD_BLOCKED_LAYER_IDS.has(id);
}
