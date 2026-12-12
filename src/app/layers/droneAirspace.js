import { createDroneAirspaceLayer } from '../../layers/droneAirspace/index.js';
import * as picking from '../../data/pickRegistry.js';
import { sideCards } from '../../ui/sideCards.js';
import { BRIEF_AT_EVENT, GO_TO_EVENT } from '../../regionSidebar/briefAt.js';

/** Wire FAA special-use airspace into the application catalog. */
export function createApplicationDroneAirspace(options) {
  const layer = createDroneAirspaceLayer({
    // The zone card attaches to the side dock, not to the map (ticket 19).
    overlayHost: sideCards(),
    picking,
    // A click on the map asks the conditions sidebar to brief that spot.
    onGroundClick: (spot) =>
      globalThis.window?.dispatchEvent(
        new CustomEvent(BRIEF_AT_EVENT, { detail: spot }),
      ),
    ...options,
  });
  // A place picked in the sidebar search: reticle there, then fly over it.
  globalThis.window?.addEventListener(GO_TO_EVENT, (event) => {
    layer.markSpot(event.detail);
    layer.flyToSpot(event.detail);
  });
  return layer;
}
