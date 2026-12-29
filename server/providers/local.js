import path from 'node:path';
import { flightsProxy } from './aircraft/flights.js';
import { regionFeedFromEnv } from './aircraftFeed.js';
import { terrainHeightsProxy } from './terrain.js';
import { adsbdbProxy } from './aircraft/enrichment.js';
import { overpassProxy } from './overpass.js';
import { regionalBriefProxy } from './regional/briefing.js';
import { geocodeProxy, NOMINATIM_CACHE_DIR } from './regional/place.js';
import { weatherEffectsProxy } from './regional/weather-effects.js';
import { defaultSourceRoot } from './common/source-root.js';
import { adsbLolProxy } from './aircraft/adsb-lol.js';
import { militaryTrackProxy } from './aircraft/tracks.js';
import { googlePlacesContextProxy } from './places.js';
import { keySetupEndpoint } from '../standalone/key-setup.js';
import { weatherProxy } from './weather.js';
import {
  adsbLolKeyFromEnv,
  gnssIntegrityProxy,
  gnssPollerFromEnv,
} from './gnssIntegrity.js';
import {
  gnssHistoryFileFromEnv,
  usableGnssHistoryFile,
} from './gnssHistoryFile.js';
import { aviationWeatherProxy } from './aviationWeather.js';
import { openMeteoRainProxy } from './openMeteoRain.js';
import { groundReceiversProxy } from './groundReceivers.js';
import { openMeteoWindProxy } from './openMeteoWind.js';
import { regionZonesProxy } from './regionZones.js';
import { windProxy } from './wind.js';

/**
 * Construct the local provider plugins in their established order.
 * `nominatimStorageDir` binds an owned absolute directory before construction;
 * omission retains the durable per-source cache and policy state.
 */
function localProviderPlugins({
  nominatimStorageDir = NOMINATIM_CACHE_DIR,
} = {}) {
  const regionFeed = regionFeedFromEnv(process.env);
  if (
    typeof nominatimStorageDir !== 'string' ||
    !nominatimStorageDir.trim() ||
    !path.isAbsolute(nominatimStorageDir)
  )
    throw new TypeError('nominatimStorageDir must be an absolute directory');
  return [
    flightsProxy({ regionFeed }),
    terrainHeightsProxy(),
    adsbdbProxy(),
    overpassProxy(),
    regionalBriefProxy(),
    geocodeProxy({ storageDir: nominatimStorageDir }),
    weatherEffectsProxy(),
    adsbLolProxy(),
    militaryTrackProxy(),
    googlePlacesContextProxy(),
    windProxy(),
    weatherProxy(),
    gnssIntegrityProxy({
      historyFile: usableGnssHistoryFile(
        gnssHistoryFileFromEnv(process.env, defaultSourceRoot),
        defaultSourceRoot,
      ),
      poller: gnssPollerFromEnv(process.env),
      apiKey: adsbLolKeyFromEnv(process.env),
      regionFeed,
    }),
    aviationWeatherProxy(),
    openMeteoWindProxy(),
    openMeteoRainProxy(),
    groundReceiversProxy(),
    regionZonesProxy(),
    keySetupEndpoint(),
  ];
}

export { localProviderPlugins };

export { googlePlacesContextProxy } from './places.js';
export { googleServerApiKey } from './places.js';
export { keylessGooglePlacesResponse } from './places.js';
export { keylessGoogleGeocodeResponse } from './places.js';
export { validateGeocodeAddress } from './places.js';
export { geocodeBounds } from './places.js';
export { adsbLolFallbackAnchor } from './aircraft/flights.js';
export { readResponseTextCapped } from './common/http.js';
export { readResponseJsonCapped } from './common/http.js';
export { coalesceProxyRequest } from './common/http.js';
export { requiredFiniteQueryNumber } from './common/query.js';
export { isOverpassBoundaryQuery } from './overpass/query.js';
export { simplifyOverpassPayloadBody } from './overpass/geometry.js';
export { readOverpassDisk } from './overpass/cache.js';
export { resolveOverpassPreflight } from './overpass/cache.js';
export { overpassPayloadIsData } from './overpass/transport.js';
export { fetchOverpassPayload } from './overpass/transport.js';
export { validRegionalPoint } from './regional/query.js';
export { regionalBriefHasAnySource } from './regional/briefing.js';
