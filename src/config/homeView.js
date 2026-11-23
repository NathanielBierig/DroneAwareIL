/**
 * The front door. The app is this fork's real map, so a visit with no share
 * link opens the coverage region, looking straight down, with the flights and
 * GNSS-interference layers on. It is the same view the briefing page's "Open
 * the map" button uses (a test keeps the two equal). Any share link the user
 * brought is never touched.
 */
export const HOME_HASH =
  '#v=2&lat=32.250&lon=34.750&alt=814630&pitch=-90&heading=0&sc=0&map=carto-dark&l=8.f.3&lo=f.e.1_k.o.n';

/** The hash to apply for a given current hash, or null to leave it alone. */
export function homeHashFor(currentHash) {
  return currentHash === '' || currentHash === '#' ? HOME_HASH : null;
}
