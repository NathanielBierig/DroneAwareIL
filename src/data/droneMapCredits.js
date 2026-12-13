/**
 * The "Data attribution" list for DroneAwareIL: only the sources this map
 * uses. The upstream list (DATA_CREDITS in dataCredits.js) credits about 100
 * sources for layers this project removed (CCTV, bike share, ISS, ski pistes);
 * shown here it made the map look like a rebadged demo (UX review 2026-12-13).
 * Licence wording follows docs/sources.md. If you add a source, add it there
 * AND here.
 */

import { DATA_CREDITS } from './dataCredits.js';

const upstream = (key) => DATA_CREDITS.find((c) => c.key === key);

const link = (href, label) =>
  `<a href="${href}" target="_blank" rel="noopener">${label}</a>`;

export const DRONE_MAP_CREDITS = Object.freeze([
  {
    key: 'aip-israel',
    html:
      'Official airspace areas: AIP Israel ENR 5.1, Civil Aviation Authority of Israel, used with written permission. ' +
      'A snapshot; the latest official AIP is at ' +
      link('https://www.gov.il/en/pages/electronic-aip', 'gov.il/en/pages/electronic-aip') +
      '. Consult NOTAM.',
  },
  {
    key: 'openaip',
    html:
      'Unconfirmed airspace: ' +
      link('https://www.openaip.net', 'openaip.net') +
      ' (CC BY-NC 4.0), community data, not for navigation',
  },
  {
    key: 'ourairports',
    html:
      'Civil airport positions: ' +
      link('https://ourairports.com', 'OurAirports') +
      ' (public domain)',
  },
  {
    key: 'adsblol',
    html:
      'Aircraft positions, GNSS navigation accuracy and recorded days: ' +
      link('https://adsb.lol', 'adsb.lol') +
      ' (ODbL 1.0)',
  },
  // Verbatim upstream entry: it carries adsbdb's published route-data restriction.
  upstream('adsbdb'),
  {
    key: 'aviationweather',
    html:
      'Observed weather (METAR) and forecasts (TAF): ' +
      link('https://aviationweather.gov', 'aviationweather.gov') +
      ' (US NOAA / NWS)',
  },
  {
    key: 'open-meteo',
    html:
      'Wind and gust model estimates: ' +
      link('https://open-meteo.com/en/licence', 'Weather data by Open-Meteo.com') +
      ' (CC BY 4.0)',
  },
  {
    key: 'wind-gfs',
    html:
      'Wind layer: NOAA Global Forecast System (GFS) via ' +
      link('https://registry.opendata.aws/noaa-gfs-bdp-pds/', 'NOAA Open Data on AWS'),
  },
  {
    key: 'weather-noaa',
    html:
      'Rain radar: ' +
      link('https://nowcoast.noaa.gov/', 'NOAA nowCOAST') +
      ' · NWS/OAR MRMS. ' +
      link('https://oceanservice.noaa.gov/disclaimer.html', 'Source disclaimer'),
  },
  {
    key: 'easa',
    html:
      'Published advisories: ' +
      link('https://www.easa.europa.eu/en/domains/air-operations/czibs', 'EASA conflict zone information') +
      ' (source acknowledged; titles and dates only)',
  },
  {
    key: 'photon-geocoder',
    html:
      'Place search: ' + link('https://photon.komoot.io', 'Photon') + ' (komoot)',
  },
  {
    key: 'natural-earth-osm',
    html:
      'Base map: ' +
      link('https://www.naturalearthdata.com', 'Natural Earth') +
      ' (public domain) · ' +
      link('https://www.openstreetmap.org/copyright', '© OpenStreetMap contributors') +
      ' (' +
      link('https://opendatacommons.org/licenses/odbl/1-0/', 'ODbL') +
      ')',
  },
  {
    key: 'upstream',
    html:
      'Built on ' +
      link('https://github.com/bilawalsidhu/gods-eye-view', "God's Eye View") +
      ' (MIT)',
  },
]);
