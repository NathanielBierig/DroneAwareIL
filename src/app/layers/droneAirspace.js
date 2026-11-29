import { createDroneAirspaceLayer } from '../../layers/droneAirspace/index.js';
import * as picking from '../../data/pickRegistry.js';
import * as overlays from '../../overlays/worldOverlay.js';
import { BRIEF_AT_EVENT, GO_TO_EVENT } from '../../regionSidebar/briefAt.js';

/** Wire FAA special-use airspace into the application catalog. */
export function createApplicationDroneAirspace(options) {
  const layer = createDroneAirspaceLayer({
    overlayHost: {
      setEntries: overlays.setOverlayEntries,
      setVisible: overlays.setOverlaySourceVisible,
      clearSource: overlays.clearOverlaySource,
      hitTest: overlays.hitTestWorldOverlay,
    },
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
