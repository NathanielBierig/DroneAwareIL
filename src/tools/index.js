/**
 * Tools that answer questions from God's Eye View data, independent of the
 * surface that exposes them. See docs/TOOLS.md.
 */

import {
  aircraftInArea,
  findAircraft,
  getAircraftInfo,
  getAircraftTrack,
} from './queries/aviation.js';
import { getWeatherMap, getWind } from './queries/atmosphere.js';
import { situationBrief } from './queries/brief.js';
import {
  getMapFeatures,
  getRegionalBrief,
  getTerrainHeight,
  getWeather,
} from './queries/environment.js';
import { findInfrastructure } from './queries/infrastructure.js';
import { placesNearby, searchPlaces } from './queries/places.js';
import { panelRequest } from './queries/panelRequest.js';
import { showInGodsEyeView } from './queries/share.js';
export {
  defineTool,
  composeCatalog,
  ToolError,
  TOOL_ERROR_CODES,
} from './catalog.js';
export {
  AREA_SCHEMA,
  resolveArea,
  areaCenter,
  areaContains,
  distanceKm,
} from './area.js';
export { LIMIT_SCHEMA, DEFAULT_LIMIT, MAX_LIMIT, capRows } from './results.js';
export {
  SURFACES,
  TOOL_SURFACES,
  catalogForSurface,
  toolsForSurface,
} from './surfaces.js';
export {
  createGeocodePlaceService,
  createPlaceSearchService,
  placeFromGeocodeResult,
} from './places.js';

/** Every query Core defines, in a stable order. */
export const coreTools = Object.freeze([
  aircraftInArea,
  findAircraft,
  getAircraftTrack,
  getAircraftInfo,
  searchPlaces,
  placesNearby,
  getWeather,
  getWeatherMap,
  getWind,
  findInfrastructure,
  getRegionalBrief,
  getTerrainHeight,
  getMapFeatures,
  situationBrief,
  showInGodsEyeView,
  panelRequest,
]);
