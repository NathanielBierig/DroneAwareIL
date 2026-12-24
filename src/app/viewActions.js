/**
 * The actions a view runs on the app: a shared link's marks and a view an
 * embedding page posts (see app/embed.js). Each answers `{ok, error?}`.
 */

import { stopFollowing } from '../data/followed.js';

const FLIGHTS = 'flights';
const FLIGHTS_TRACKING_KEY = 'selectedFlightsTrackingId';
/** A posted view is not the visitor's own choice, so nothing is saved. */
const ORIGIN = Object.freeze({ origin: 'programmatic' });

const refused = (error) => ({ ok: false, error });

/**
 * @param {{viewer: object, styleManager: object, dataManager: object,
 *   annotations: object}} app
 * @returns {(name: string, args?: object, options?: {signal?: AbortSignal})
 *   => Promise<{ok: boolean, error?: string|null}>}
 */
export function createViewActions({
  viewer,
  styleManager,
  dataManager,
  annotations,
}) {
  const flights = () => dataManager.layers.get(FLIGHTS)?.module;

  const actions = {
    set_visual_style({ style }) {
      styleManager.setStyle(style, { userInitiated: true });
      return { ok: true };
    },

    set_map_stack: ({ stack }) => styleManager.setMapStack(stack),

    async set_layer_visibility({ layerId, enabled }, { signal } = {}) {
      if (!dataManager.layers.has(layerId))
        return refused(`Unknown data layer: ${layerId}`);
      await dataManager.setEnabled(layerId, enabled, {
        ...ORIGIN,
        ...(signal ? { signal } : {}),
      });
      return dataManager.isEnabled(layerId) === enabled
        ? { ok: true }
        : refused(`Could not turn ${layerId} ${enabled ? 'on' : 'off'}`);
    },

    /** Follow an aircraft the Flights layer shows, by its ICAO address. */
    track_entity({ query }) {
      const layer = flights();
      if (!dataManager.isEnabled(FLIGHTS) || !layer)
        return refused('Flights is off');
      const found = layer.findByQuery(query);
      if (!found) return refused(`Nothing matched "${query}"`);
      const followed = styleManager.runImmediateNavigation('aircraft', () =>
        Boolean(layer.trackById(found.icao24, { origin: 'tool' })),
      );
      return followed === true
        ? { ok: true }
        : refused('The aircraft could not be followed');
    },

    stop_tracking() {
      const layer = flights();
      if (layer?.getTrackedInfo?.()) layer.stopTracking(ORIGIN);
      dataManager.setLayerParams(
        FLIGHTS,
        { [FLIGHTS_TRACKING_KEY]: null },
        ORIGIN,
      );
      stopFollowing(viewer);
      return layer?.getTrackedInfo?.()
        ? refused('Tracking could not be cleared')
        : { ok: true };
    },

    /** Enter the cockpit of the aircraft being followed. */
    control_cockpit: ({ action, targetLayer }) =>
      styleManager.controlCockpit(action, { targetLayer }),

    clear_annotations() {
      annotations.clear();
      return { ok: true };
    },

    async annotate_map({ annotations: specs }) {
      const result = await annotations.annotate(specs, {
        clearPrevious: false,
        persist: true,
        flyTo: false,
      });
      return {
        ok: result.drawn > 0,
        error: result.failed > 0 ? 'Could not place every annotation' : null,
      };
    },
  };

  return async function run(name, args = {}, options = {}) {
    if (!Object.hasOwn(actions, name))
      throw new TypeError(`Unknown view action: ${name}`);
    return actions[name](args, options);
  };
}
