import { createDroneAirspaceLayer } from '../../layers/droneAirspace/index.js';
import * as picking from '../../data/pickRegistry.js';
import { sideCards } from '../../ui/sideCards.js';
import { BRIEF_AT_EVENT, GO_TO_EVENT } from '../../regionSidebar/briefAt.js';
import {
  raisedSheetLeft,
  raisedSheetTop,
} from '../../regionSidebar/phoneSheet.js';

/** Wire FAA special-use airspace into the application catalog. */
export function createApplicationDroneAirspace(options) {
  const sheetTop = () =>
    globalThis.document
      ? raisedSheetTop(globalThis.window, globalThis.document)
      : null;
  const sheetLeft = () =>
    globalThis.document
      ? raisedSheetLeft(globalThis.window, globalThis.document)
      : null;
  const layer = createDroneAirspaceLayer({
    // The zone card attaches to the side dock, not to the map (ticket 19).
    overlayHost: sideCards(),
    picking,
    // A click on the map asks the conditions sidebar to brief that spot.
    onGroundClick: (spot) => {
      globalThis.window?.dispatchEvent(
        new CustomEvent(BRIEF_AT_EVENT, { detail: spot }),
      );
      // On a phone that raised the sheet, which takes its height a tick later.
      setTimeout(() => layer.keepSpotAbove(spot, sheetTop(), sheetLeft()), 0);
    },
    ...options,
  });
  // A place picked in the sidebar search, or asked for with Brief: reticle
  // there, then fly over it (above the raised sheet on a phone).
  globalThis.window?.addEventListener(GO_TO_EVENT, (event) => {
    layer.markSpot(event.detail);
    // A shared link keeps its own camera; the spot only stays out from under
    // a raised phone sheet, as after a tap.
    if (event.detail.keepView) {
      const { detail } = event;
      setTimeout(() => layer.keepSpotAbove(detail, sheetTop(), sheetLeft()), 0);
      return;
    }
    layer.flyToSpot(event.detail, undefined, {
      coveredTop: sheetTop(),
      coveredLeft: sheetLeft(),
    });
  });
  return layer;
}
