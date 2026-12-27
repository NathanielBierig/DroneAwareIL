// Where a ground spot shows on screen, and where the camera must be to show it
// at a given height on screen. Flat ground and a camera looking straight down
// (the region camera lock keeps it so): an estimate that is good to a few
// pixels at the region's zoom levels.
/** Metres in one degree of latitude. */
const METERS_PER_DEGREE = 111_320;

/** Ground metres per CSS pixel. */
const metresPerPixel = ({ height, fovy, canvasHeight }) =>
  (2 * height * Math.tan(fovy / 2)) / canvasHeight;

/** Screen y that keeps a spot well above `coveredTop`, clear of the top cards. */
export const visibleSpotY = (coveredTop) => coveredTop * 0.72;

/**
 * @param {{lat: number, lon: number}} spot
 * @param {{lat: number, lon: number, height: number, fovy: number,
 *   heading?: number, canvasHeight: number}} view
 * @returns {{y: number, across: number}} `y` in px from the canvas top,
 *   `across` in px right of its middle.
 */
export function spotOnScreen(spot, view) {
  const { lat, lon, heading = 0, canvasHeight } = view;
  const north = (spot.lat - lat) * METERS_PER_DEGREE;
  const east =
    (spot.lon - lon) * METERS_PER_DEGREE * Math.cos((spot.lat * Math.PI) / 180);
  const up = north * Math.cos(heading) + east * Math.sin(heading);
  const right = east * Math.cos(heading) - north * Math.sin(heading);
  const mpp = metresPerPixel(view);
  return { y: canvasHeight / 2 - up / mpp, across: right / mpp };
}

/** The camera position that puts `spot` at screen `y` and `across`. */
export function cameraForSpotAt(spot, view) {
  const { y, across = 0, heading = 0, canvasHeight } = view;
  const mpp = metresPerPixel(view);
  const up = (canvasHeight / 2 - y) * mpp;
  const right = across * mpp;
  const north = up * Math.cos(heading) - right * Math.sin(heading);
  const east = up * Math.sin(heading) + right * Math.cos(heading);
  return {
    lat: spot.lat - north / METERS_PER_DEGREE,
    lon:
      spot.lon -
      east / (METERS_PER_DEGREE * Math.cos((spot.lat * Math.PI) / 180)),
  };
}
