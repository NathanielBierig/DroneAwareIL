/**
 * The front door. The app is this fork's real map, so a visit with no share
 * link opens the coverage region, looking straight down, with the flights and
 * GNSS-interference layers on. It is the same view the briefing page's "Open
 * the map" button uses (a test keeps the two equal). Any share link the user
 * brought is never touched.
 */
export const HOME_HASH =
  '#v=2&lat=31.400&lon=34.900&alt=440000&pitch=-90&heading=0&sc=0&map=outline&l=8.f.3.k.v&lo=f.e.1_k.o.n&ui=d.c.0';

// Desktop layout (src/ui/styles/region-sidebar.css, from 701 px): the map
// canvas is the window minus the Conditions sidebar, and the open layers
// panel covers about LAYERS_PANEL_PX of its left side. At the home height the
// canvas spans about HOME_SPAN_DEG of longitude (measured 2026-12-13: 200 px
// per degree on a 1000 px canvas). Estimates, good to a few pixels.
const DESKTOP_MIN_PX = 701;
const SIDEBAR_PX = 440;
const LAYERS_PANEL_PX = 345;
const HOME_SPAN_DEG = 5;
const HOME_LON = 34.9;

/**
 * The home hash for this window. On a desktop window the view shifts west by
 * half the layers panel, so Israel sits mid-way between the two panels
 * (UX review 2026-12-13); a phone gets HOME_HASH as it is.
 */
function homeHashForWidth(viewportWidth) {
  const canvasPx = viewportWidth - SIDEBAR_PX;
  if (!(viewportWidth >= DESKTOP_MIN_PX) || !(canvasPx > LAYERS_PANEL_PX))
    return HOME_HASH;
  const shiftDeg = ((LAYERS_PANEL_PX / 2) * HOME_SPAN_DEG) / canvasPx;
  const lon = (HOME_LON - shiftDeg).toFixed(3);
  return HOME_HASH.replace('lon=34.900', `lon=${lon}`);
}

/** The hash to apply for a given current hash, or null to leave it alone. */
export function homeHashFor(currentHash, { viewportWidth } = {}) {
  if (currentHash !== '' && currentHash !== '#') return null;
  return homeHashForWidth(viewportWidth);
}
