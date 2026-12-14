/**
 * The front door. The app is this fork's real map, so a visit with no share
 * link opens the coverage region, looking straight down, with the flights and
 * GNSS-interference layers on. It is also the address of the briefing page's
 * "Open the map" button (a test keeps the two equal).
 */
export const HOME_HASH =
  '#v=2&lat=31.400&lon=34.900&alt=440000&pitch=-90&heading=0&sc=0&map=outline&l=8.f.3.k.v&lo=f.e.1_k.o.n&ui=d.c.0';

// The view a visit actually opens on: the same as HOME_HASH but one step
// closer, so town names draw small. Eilat may fall off the bottom (#36).
const HOME_LAT = 31.8;
const HOME_ALT = 330000;
const HOME_LON = 34.9;

// Desktop layout (src/ui/styles/region-sidebar.css, from 701 px): the map
// canvas is the window minus the Conditions sidebar, and the open layers
// panel covers about LAYERS_PANEL_PX of its left side. At 440 km the canvas
// spans about 5 degrees of longitude (measured 2026-12-13: 200 px per degree
// on a 1000 px canvas), and the span grows with height. Estimates, good to a
// few pixels.
const DESKTOP_MIN_PX = 701;
const SIDEBAR_PX = 440;
const LAYERS_PANEL_PX = 345;
const HOME_SPAN_DEG = (5 * HOME_ALT) / 440000;

// Keys the app writes into the address every time the view changes, and that
// no hand-written link carries in full. With no copy time (`at`), such an
// address is what the last visit left behind, not a link someone sent.
export const LIVE_KEYS = 'roll bloom bi bv si hud dm kf ko cr scf'.split(' ');

function isLeftover(hash) {
  const params = new URLSearchParams(hash.slice(1));
  return !params.has('at') && LIVE_KEYS.every((key) => params.has(key));
}

/**
 * The home hash for this window. On a desktop window the view shifts west by
 * half the layers panel, so Israel sits mid-way between the two panels
 * (UX review 2026-12-13); a phone has no side panel.
 */
function homeHashForWidth(viewportWidth) {
  const canvasPx = viewportWidth - SIDEBAR_PX;
  const shiftDeg =
    viewportWidth >= DESKTOP_MIN_PX && canvasPx > LAYERS_PANEL_PX
      ? ((LAYERS_PANEL_PX / 2) * HOME_SPAN_DEG) / canvasPx
      : 0;
  return HOME_HASH.replace('lat=31.400', `lat=${HOME_LAT.toFixed(3)}`)
    .replace('lon=34.900', `lon=${(HOME_LON - shiftDeg).toFixed(3)}`)
    .replace('alt=440000', `alt=${HOME_ALT}`);
}

/**
 * The hash to apply for a given current hash, or null to leave it alone. Every
 * visit starts straight, with the default layers: a bare address, the briefing
 * page's "Open the map" link and the last visit's own address all get the home
 * view. A link somebody sent is left alone.
 */
export function homeHashFor(currentHash, { viewportWidth } = {}) {
  const fresh =
    currentHash === '' ||
    currentHash === '#' ||
    currentHash === HOME_HASH ||
    isLeftover(currentHash);
  return fresh ? homeHashForWidth(viewportWidth) : null;
}
