/**
 * The front door. The app is this fork's real map, so a visit with no share
 * link opens the coverage region, looking straight down, with the flights and
 * GNSS-interference layers on. It is also the address of the briefing page's
 * "Open the map" button (a test keeps the two equal).
 */
import { defaultPanelWidths } from '../ui/panelResize.js';

export const HOME_HASH =
  '#v=2&lat=31.400&lon=34.900&alt=440000&pitch=-90&heading=0&sc=0&map=outline&l=8.f.3.k.v&lo=f.e.1_k.o.n&ui=d.c.0';

// The view a visit actually opens on: the same as HOME_HASH but one step
// closer, so town names draw small. Eilat may fall off the bottom (#36).
const HOME_LAT = 31.8;
const HOME_ALT = 330000;
const HOME_LON = 34.9;

// Desktop layout (from 701 px, issue 53): the map canvas runs from the
// layers dock's edge to the Conditions sidebar, so its middle is the middle of
// the visible map and the home view needs no sideways shift. HOME_ALT was set
// for a canvas that also ran under the dock (the strip and the dock, about
// 348 px, on a 1440 px window), and the renderer's field of view spans the
// canvas width: the height scales with the canvas so the same ground fits.
// Estimates, good to a few pixels.
const DESKTOP_MIN_PX = 701;

// Keys the app writes into the address every time the view changes. Kept for
// the test that ties them to sharelink.js.
export const LIVE_KEYS = 'roll bloom bi bv si hud dm kf ko cr scf'.split(' ');

// A view address with no copy time (`at`) is the last visit's own address, an
// old bookmark or a hand-written link: the map opens zoomed out on the whole
// region all the same (owner, 2026-12-23). Only a copied link keeps its view.
function isLeftover(hash) {
  const params = new URLSearchParams(hash.slice(1));
  return !params.has('at') && params.has('lat');
}

/**
 * The home hash for this window: Israel in the middle of the visible map, at
 * the same ground scale on every desktop width (a phone has no side panel).
 */
function homeHashForWidth(viewportWidth, phone) {
  let alt = HOME_ALT;
  if (!phone && viewportWidth >= DESKTOP_MIN_PX) {
    const { strip, dock, sidebar } = defaultPanelWidths(viewportWidth);
    const canvas = viewportWidth - sidebar - strip - dock;
    if (canvas > 0)
      alt = Math.round((HOME_ALT * canvas) / (canvas + strip + dock));
  }
  return HOME_HASH.replace('lat=31.400', `lat=${HOME_LAT.toFixed(3)}`)
    .replace('lon=34.900', `lon=${HOME_LON.toFixed(3)}`)
    .replace('alt=440000', `alt=${alt}`);
}

/**
 * The hash to apply for a given current hash, or null to leave it alone. Every
 * visit starts straight, with the default layers: a bare address, the briefing
 * page's "Open the map" link and the last visit's own address all get the home
 * view, and so does any other view address with no copy time. A copied link
 * somebody sent is left alone.
 */
export function homeHashFor(
  currentHash,
  { viewportWidth, phone = false } = {},
) {
  const fresh =
    currentHash === '' ||
    currentHash === '#' ||
    currentHash === HOME_HASH ||
    isLeftover(currentHash);
  return fresh ? homeHashForWidth(viewportWidth, phone) : null;
}
