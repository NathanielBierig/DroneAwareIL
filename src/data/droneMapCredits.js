/**
 * The "Data attribution" list for DroneAwareIL: only the sources this map
 * uses. The upstream list (DATA_CREDITS in dataCredits.js) credits about 100
 * sources for layers this project removed (CCTV, bike share, ISS, ski pistes);
 * shown here it made the map look like a rebadged demo (UX review 2026-12-13).
 * Licence wording follows docs/sources.md. If you add a source, add it there
 * AND here.
 */

import { DATA_CREDITS, registerDataCredits } from './dataCredits.js';
import { msg, onLocaleChange, t } from '../i18n/index.js';

const upstream = (key) => DATA_CREDITS.find((c) => c.key === key);

const link = (href, label) =>
  `<a href="${href}" target="_blank" rel="noopener">${label}</a>`;

// ODbL share-alike for a public site with a private repo: every derived
// database the site serves can be downloaded from it. Each path is written out
// in full so the bundler ships the file (docs/sources.md, "Public site").
const OPEN_DATA = [
  [
    msg('place search list'),
    null,
    new URL('../briefing/searchPlaces.js', import.meta.url),
  ],
  [
    msg('place search list'),
    null,
    new URL('./places/osmPlaces.json', import.meta.url),
  ],
  [
    msg('OpenStreetMap places and roads'),
    null,
    new URL('./basemap/osmDetail.json', import.meta.url),
  ],
  [
    msg('GNSS baseline {month}'),
    { month: '2023-09' },
    new URL('./gnss/baseline-2023-09.json', import.meta.url),
  ],
  [
    msg('day {date}'),
    { date: '2023-09-18' },
    new URL('./gnss-replay/2023-09-18.json', import.meta.url),
  ],
  [
    msg('day {date}'),
    { date: '2023-10-16' },
    new URL('./gnss-replay/2023-10-16.json', import.meta.url),
  ],
  [
    msg('day {date}'),
    { date: '2025-06-13' },
    new URL('./gnss-replay/2025-06-13.json', import.meta.url),
  ],
  [
    msg('day {date}'),
    { date: '2026-11-20' },
    new URL('./gnss-replay/2026-11-20.json', import.meta.url),
  ],
  [
    msg('day totals'),
    null,
    new URL('./gnss-replay/day-aggregates.json', import.meta.url),
  ],
];

const download = (href, label) =>
  `<a href="${href}" target="_blank" rel="noopener" download>${label}</a>`;

/** The adsbdb entry's lead, before its verbatim route-data restriction. */
const ADSBDB_LEAD = 'Aircraft type, registration &amp; flight routes: ';

/**
 * The list, with its own wording through `tr` (issue 66). Provider names,
 * link text, licences and the route-data restriction stay as written; the
 * AIP entry keeps "AIP Israel ENR 5.1", the snapshot, the gov.il link and
 * "Consult NOTAM" in every language.
 * @param {(text: string, values?: object) => string} tr
 */
function buildDroneMapCredits(tr) {
  const adsbdb = upstream('adsbdb');
  return [
    {
      key: 'aip-israel',
      html: tr(
        msg(
          'Official airspace areas: AIP Israel ENR 5.1, Civil Aviation Authority of Israel, used with written permission. A snapshot; the latest official AIP is at {link}. Consult NOTAM.',
        ),
        {
          link: link(
            'https://www.gov.il/en/pages/electronic-aip',
            'gov.il/en/pages/electronic-aip',
          ),
        },
      ),
    },
    {
      key: 'openaip',
      html: tr(
        msg(
          'Unofficial airspace: {site} ({licence}), modified (clipped and reclassified), community data, not for navigation',
        ),
        {
          site: link('https://www.openaip.net', 'openaip.net'),
          licence: link(
            'https://creativecommons.org/licenses/by-nc/4.0/',
            'CC BY-NC 4.0',
          ),
        },
      ),
    },
    {
      key: 'ourairports',
      html: tr(msg('Civil airport positions: {site} (public domain)'), {
        site: link('https://ourairports.com', 'OurAirports'),
      }),
    },
    {
      key: 'adsblol',
      html: tr(
        msg(
          'Aircraft positions, GNSS navigation accuracy and recorded days: {site} ({licence})',
        ),
        { site: link('https://adsb.lol', 'adsb.lol'), licence: 'ODbL 1.0' },
      ),
    },
    // Upstream entry: its published route-data restriction stays verbatim;
    // only the lead is ours to translate.
    adsbdb.html.startsWith(ADSBDB_LEAD)
      ? {
          ...adsbdb,
          html: `${tr(msg('Aircraft type, registration & flight routes:')).replace(/&/g, '&amp;')} ${adsbdb.html.slice(ADSBDB_LEAD.length)}`,
        }
      : adsbdb,
    {
      key: 'aviationweather',
      html: tr(
        msg(
          'Observed weather (METAR) and forecasts (TAF): {site} (US NOAA / NWS)',
        ),
        { site: link('https://aviationweather.gov', 'aviationweather.gov') },
      ),
    },
    {
      key: 'open-meteo',
      html: tr(msg('Wind and gust model estimates: {site} ({licence})'), {
        site: link(
          'https://open-meteo.com/en/licence',
          tr(msg('Weather data by Open-Meteo.com')),
        ),
        licence: 'CC BY 4.0',
      }),
    },
    {
      key: 'wind-gfs',
      html: tr(
        msg('Wind layer: NOAA Global Forecast System (GFS) via {site}'),
        {
          site: link(
            'https://registry.opendata.aws/noaa-gfs-bdp-pds/',
            'NOAA Open Data on AWS',
          ),
        },
      ),
    },
    {
      key: 'weather-noaa',
      html: tr(msg('Rain radar: {site} · NWS/OAR MRMS. {disclaimer}'), {
        site: link('https://nowcoast.noaa.gov/', 'NOAA nowCOAST'),
        disclaimer: link(
          'https://oceanservice.noaa.gov/disclaimer.html',
          tr(msg('Source disclaimer')),
        ),
      }),
    },
    {
      key: 'easa',
      html: tr(
        msg(
          'Published advisories: {site} (source acknowledged; titles and dates only)',
        ),
        {
          site: link(
            'https://www.easa.europa.eu/en/domains/air-operations/czibs',
            'EASA conflict zone information',
          ),
        },
      ),
    },
    {
      key: 'photon-geocoder',
      html: tr(msg('Place search: {site} (komoot)'), {
        site: link('https://photon.komoot.io', 'Photon'),
      }),
    },
    {
      key: 'natural-earth-osm',
      html: tr(msg('Base map: {base} (public domain) · {osm} ({licence})'), {
        base: link('https://www.naturalearthdata.com', 'Natural Earth'),
        osm: link(
          'https://www.openstreetmap.org/copyright',
          '© OpenStreetMap contributors',
        ),
        licence: link('https://opendatacommons.org/licenses/odbl/1-0/', 'ODbL'),
      }),
    },
    {
      key: 'open-data',
      html: tr(msg('Open data from this map, under {licence}: {files}.'), {
        licence: link(
          'https://opendatacommons.org/licenses/odbl/1-0/',
          'ODbL 1.0',
        ),
        files: [
          ...OPEN_DATA.map(([label, values, url]) =>
            download(url.href, tr(label, values ?? undefined)),
          ),
          link(
            '/api/gnss-integrity?lat=31&amp;lon=35',
            tr(msg('live GNSS counts')),
          ),
        ].join(', '),
      }),
    },
    {
      key: 'upstream',
      html: tr(msg('Built on {project} ({licence})'), {
        project: link(
          'https://github.com/bilawalsidhu/gods-eye-view',
          "God's Eye View",
        ),
        licence: 'MIT',
      }),
    },
  ].map((credit) => Object.freeze(credit));
}

/** Fill `{name}` slots without translating: the English list. */
const english = (text, values = {}) =>
  text.replace(/\{(\w+)\}/g, (slot, name) => values[name] ?? slot);

/** The list in English, as written for the licences (docs/sources.md). */
export const DRONE_MAP_CREDITS = Object.freeze(buildDroneMapCredits(english));

/**
 * The list in the page language. Values are inserted as they are: t() would
 * wrap them in direction isolates, which the credit parser then keeps as
 * stray text around each link.
 */
export const localizedDroneMapCredits = () =>
  Object.freeze(
    buildDroneMapCredits((text, values) => english(t(text), values)),
  );

/**
 * Put the list in the "Data attribution" panel and keep it in the page
 * language. Returns a function that takes it out.
 */
export function bindDroneMapCredits(viewer) {
  let off = registerDataCredits(viewer, localizedDroneMapCredits());
  const stopLocale = onLocaleChange(() => {
    off();
    off = registerDataCredits(viewer, localizedDroneMapCredits());
  });
  return () => {
    stopLocale();
    off();
  };
}
