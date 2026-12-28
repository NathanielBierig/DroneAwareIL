import { createDroneAirspaceLayer } from '../../layers/droneAirspace/index.js';
import * as picking from '../../data/pickRegistry.js';
import { sideCards } from '../../ui/sideCards.js';
import {
  BRIEF_AT_EVENT,
  BRIEF_SPOT_EVENT,
  GO_TO_EVENT,
} from '../../regionSidebar/briefAt.js';
import {
  raisedSheetLeft,
  raisedSheetTop,
} from '../../regionSidebar/phoneSheet.js';
import { isPhoneWindow } from '../../config/phone.js';
import { PHONE_MAX_PX } from '../../regionSidebar/collapse.js';

/** How long after a turn the layout is read (ms). */
const TURN_SETTLE_MS = 500;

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
  // The spot last tapped or searched, and whether it showed when the map
  // last came to rest: a visitor who moved the map off it is left alone.
  let spot = null;
  let inView = false;
  let turning = null;
  const remember = (next) => {
    spot = next;
    inView = true;
  };
  /** Turning the phone changes the width; a browser bar only the height. */
  const keepSpotThroughTurns = () => {
    const win = globalThis.window;
    if (!win) return;
    let width = win.innerWidth;
    layer.onViewSettled(() => {
      if (spot && !turning)
        inView = layer.spotInView(spot, sheetTop(), sheetLeft());
    });
    win.addEventListener('resize', () => {
      if (win.innerWidth === width) return;
      width = win.innerWidth;
      clearTimeout(turning);
      // After the sheet and the map have taken their new size.
      turning = setTimeout(() => {
        turning = null;
        const phone = isPhoneWindow(win.innerWidth, PHONE_MAX_PX, win);
        if (phone && spot && inView)
          layer.keepSpotVisible(spot, sheetTop(), sheetLeft());
      }, TURN_SETTLE_MS);
    });
  };
  const layer = createDroneAirspaceLayer({
    // The zone card attaches to the side dock, not to the map (ticket 19).
    overlayHost: sideCards(),
    picking,
    // A click on the map asks the conditions sidebar to brief that spot.
    onGroundClick: (spot) => {
      remember(spot);
      globalThis.window?.dispatchEvent(
        new CustomEvent(BRIEF_AT_EVENT, { detail: spot }),
      );
      // On a phone that raised the sheet, which takes its height a tick later.
      setTimeout(() => layer.keepSpotAbove(spot, sheetTop(), sheetLeft()), 0);
    },
    onLoadState: (failed) => {
      const note = globalThis.document?.getElementById('zones-note');
      if (note) note.hidden = !failed;
    },
    ...options,
  });
  keepSpotThroughTurns();
  // A place picked in the sidebar search, or asked for with Brief: reticle
  // there, then fly over it (above the raised sheet on a phone).
  globalThis.window?.addEventListener(GO_TO_EVENT, (event) => {
    remember(event.detail);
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
  // The card changed spot (a list pick, typed numbers): the reticle goes with
  // it and the camera stays where it is (issues 113 and 128).
  globalThis.window?.addEventListener(BRIEF_SPOT_EVENT, ({ detail }) => {
    // A tap or search already noted this spot. For another one the camera has
    // not moved, so a later turn of the phone pans only if it shows now.
    const same =
      spot &&
      detail &&
      Math.abs(spot.lat - detail.lat) < 1e-4 &&
      Math.abs(spot.lon - detail.lon) < 1e-4;
    if (!same) {
      spot = detail;
      inView =
        Boolean(detail) && layer.spotInView(detail, sheetTop(), sheetLeft());
    }
    if (detail) layer.markSpot(detail);
    else layer.clearSpot();
  });
  return layer;
}
