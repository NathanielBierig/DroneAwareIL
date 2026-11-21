import { toRadians } from './geo/index.js';
import { cameraOf } from './render/rendererOf.js';
import { regionCenter, regionFramingHeightM } from './config/region.js';

/**
 * The view the renderer starts from: the whole coverage region (see
 * config/region.js), looking straight down. This fork starts at its region,
 * not the planet.
 */
export const START_VIEW = Object.freeze({
  lon: regionCenter().lon,
  lat: regionCenter().lat,
  height: Math.round(regionFramingHeightM()),
});

/**
 * Put the camera at a start view without a flight. A host may pass a city
 * (`{ lon, lat, height, heading?, pitch? }`, angles in degrees) instead of
 * the planet.
 */
export function applyStartView(viewer, view = START_VIEW) {
  const { lon, lat, height, heading = 0, pitch = -90 } = view;
  cameraOf(viewer).setView({
    destination: { lon, lat, height },
    orientation: {
      heading: toRadians(heading),
      pitch: toRadians(pitch),
      roll: 0,
    },
  });
}
