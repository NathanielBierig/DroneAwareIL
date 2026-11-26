/**
 * Hard rule (CLAUDE.md): no military unit names, positions or movements.
 *
 * The military map layers are blocked at the layer enable seam
 * (src/config/visibleLayers.js). The tool catalog serves MCP and voice, so it
 * gets the same block here. The tools stay in the catalog with their schemas
 * unchanged and answer with one fixed sentence instead.
 */

export const MILITARY_REFUSAL =
  'Military unit data is disabled in this project.';

/** A tool result that carries the refusal and no data from any source. */
export function militaryRefusal() {
  return {
    summary: MILITARY_REFUSAL,
    data: { refused: true, reason: 'military_unit_data_disabled' },
  };
}
