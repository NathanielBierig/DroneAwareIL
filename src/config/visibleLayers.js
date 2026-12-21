/**
 * Which layers this fork shows, and which can never be turned on.
 *
 * Upstream layers are hidden, not deleted: the catalog's control services
 * require several of them to exist (CONTROL_LAYER_IDS in src/app/catalog.js).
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
 * These layers can never be enabled, by the panel, voice, a share link or
 * saved state. The enable seam in LayerLifecycle enforces it.
 */
export const HARD_BLOCKED_LAYER_IDS = Object.freeze(
  new Set(['military', 'military-awareness', 'military-installations']),
);

/** Whether a layer id is hard-blocked from being enabled. */
export function isLayerHardBlocked(id) {
  return HARD_BLOCKED_LAYER_IDS.has(id);
}
