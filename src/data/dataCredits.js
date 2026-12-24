import { creditFromMarkup } from '../render/creditMarkup.js';
import { findCredits } from '../render/rendererOf.js';

/**
 * Per-layer data attribution registered into Cesium's credit display.
 *
 * Legal requirement (see DATA_SOURCES.md, findings H10/H11 in
 * docs/pre-ship-audit-2026-07-01.md): every third-party data layer this app can
 * display carries its own license and required attribution — ODbL (OSM
 * datacenters/dams, adsb.lol), NOAA, ECMWF (CC BY 4.0).
 * The MIT code license does NOT cover this data.
 *
 * These credits are registered ONCE at init as STATIC credits with
 * showOnScreen=false, so they live in the expandable bottom-left "Data
 * attribution" lightbox (Cesium's credit popover) rather than cluttering the
 * on-globe line. Always-present is intentional and reversible: the lightbox is
 * the app's canonical attribution surface and DATA_SOURCES.md is the
 * machine-readable index. Strings are copied verbatim from DATA_SOURCES.md — if
 * you add a data source, add it there AND here.
 */

/**
 * Attribution entries. `html` is the credit markup; keep it minimal and
 * link out where DATA_SOURCES.md provides a canonical URL. Order roughly
 * follows DATA_SOURCES.md (live sources, then bundled snapshots).
 * @type {{ key: string, html: string }[]}
 */
export const OSM_CREDIT = {
  key: 'openstreetmap',
  html: 'Map and place data <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a> (<a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">ODbL</a>)',
};
export const OPENMAPTILES_CREDIT = {
  key: 'openfreemap',
  html: 'Vector tiles: <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://openmaptiles.org" target="_blank" rel="noopener">OpenMapTiles</a>',
};

const osmDisplays = new WeakMap();

/** The short inline OSM credits, as the renderer's credits port takes them. */
const OSM_INLINE_CREDITS = Object.freeze({
  osm: Object.freeze({
    text: '© OpenStreetMap',
    href: 'https://www.openstreetmap.org/copyright',
    inline: true,
  }),
  tiles: Object.freeze({
    text: '© OpenMapTiles',
    href: 'https://openmaptiles.org',
    inline: true,
  }),
});

function updateOsmDisplay(viewer, state) {
  const osm = state.owners.size > 0;
  let tiles = false;
  for (const usesTiles of state.owners.values()) tiles ||= usesTiles;
  for (const [key, visible] of [
    ['osm', osm],
    ['tiles', tiles],
  ]) {
    if (Boolean(state.offs[key]) === visible) continue;
    if (visible) {
      // Looked up each time: a renderer bound later takes over.
      const credits = findCredits(viewer);
      if (credits) state.offs[key] = credits.addStatic(OSM_INLINE_CREDITS[key]);
    } else {
      state.offs[key]();
      state.offs[key] = null;
    }
  }
}

/**
 * Keep one short inline credit, through the renderer's credits port, while
 * an OSM display owner has visible data.
 */
export function showOsmCredit(viewer, owner, { openMapTiles = false } = {}) {
  if (!owner || !findCredits(viewer)) return false;
  let state = osmDisplays.get(viewer);
  if (!state) {
    state = { owners: new Map(), offs: { osm: null, tiles: null } };
    osmDisplays.set(viewer, state);
  }
  if (state.owners.get(owner) === openMapTiles) return false;
  state.owners.set(owner, openMapTiles);
  updateOsmDisplay(viewer, state);
  return true;
}

/** Release only this owner's credit; other displayed OSM sources retain theirs. */
export function hideOsmCredit(viewer, owner) {
  const state = osmDisplays.get(viewer);
  if (!state?.owners.delete(owner)) return false;
  updateOsmDisplay(viewer, state);
  return true;
}

export const DATA_CREDITS = [
  // ── Live sources ────────────────────────────────────────────────
  {
    key: 'opensky',
    html:
      'Flights: OpenSky Network — Schäfer et al., ' +
      '“Bringing Up OpenSky”, IPSN 2014 · ' +
      '<a href="https://opensky-network.org" target="_blank" rel="noopener">opensky-network.org</a> ' +
      '(non-commercial)',
  },
  {
    key: 'adsblol',
    html:
      'Military classification filter, aircraft traces, bounded regional flight fallback &amp; GNSS navigation integrity: ' +
      '<a href="https://adsb.lol" target="_blank" rel="noopener">adsb.lol</a> ' +
      '(ODbL 1.0)',
  },
  {
    key: 'adsbdb',
    html:
      'Aircraft type, registration &amp; flight routes: ' +
      '<a href="https://www.adsbdb.com" target="_blank" rel="noopener">adsbdb</a> ' +
      '· aircraft data from PlaneBase · ICAO-to-N-number conversion by ' +
      'Guillaume Michel · route data is the work of ' +
      'David Taylor, Edinburgh, and Jim Mason, Glasgow, and may not be ' +
      'copied, published, or incorporated into other databases without the ' +
      'explicit permission of David J Taylor, Edinburgh',
  },
  {
    key: 'planespotters',
    html:
      'Aircraft photos: ' +
      '<a href="https://www.planespotters.net" target="_blank" rel="noopener">Planespotters.net</a> ' +
      '· each photo is © its photographer, credited beside it',
  },
  {
    key: 'openseamap',
    html:
      'Sea marks overlay: ' +
      '<a href="https://www.openseamap.org" target="_blank" rel="noopener">© OpenSeaMap contributors</a> (CC BY-SA 2.0) · ' +
      'Data © OpenStreetMap contributors (ODbL)',
  },
  {
    key: 'opensnowmap',
    html:
      'Ski pistes overlay: ' +
      '<a href="https://www.opensnowmap.org" target="_blank" rel="noopener">© www.opensnowmap.org</a> (CC BY-SA) · ' +
      'Data © OpenStreetMap contributors (ODbL)',
  },
  {
    key: 'faa-sua',
    html:
      'Prohibited & restricted airspace: ' +
      '<a href="https://adds-faa.opendata.arcgis.com/" target="_blank" rel="noopener">FAA Special Use Airspace</a>' +
      ' (prohibited and restricted zones; informational only)',
  },
  OSM_CREDIT,
  OPENMAPTILES_CREDIT,
  {
    key: 'photon-geocoder',
    html: 'Keyless place search: <a href="https://photon.komoot.io" target="_blank" rel="noopener">Photon</a> (komoot)',
  },
  {
    key: 'open-meteo',
    html:
      'Cockpit current conditions: ' +
      '<a href="https://open-meteo.com/en/licence" target="_blank" rel="noopener">Weather data by Open-Meteo.com</a> ' +
      '(CC BY 4.0)',
  },
  {
    key: 'google-news-rss',
    html:
      'Cockpit regional headlines: ' +
      '<a href="https://policies.google.com/terms" target="_blank" rel="noopener">Google News RSS</a> ' +
      '(location-matched article links; publisher terms apply)',
  },
  {
    key: 'gdelt',
    html:
      'Cockpit regional headlines: ' +
      '<a href="https://www.gdeltproject.org/about.html" target="_blank" rel="noopener">GDELT Project</a> ' +
      '(location-matched article links; publisher terms apply)',
  },
  {
    key: 'osrm-routing',
    // The service asks for its attribution to carry a "fix the map" link, so
    // a reader who spots a wrong turn can go and correct the data it came from.
    html:
      'Routing (route annotations): OSRM on the FOSSGIS servers — ' +
      '<a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noopener">routing.openstreetmap.de</a> · ' +
      '<a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">fix the map</a>',
  },
  {
    key: 'reearth-terrain',
    html:
      'Terrain (keyless globe stacks): ' +
      '<a href="https://terrain.reearth.land" target="_blank" rel="noopener">Re:Earth Terrain</a> / ' +
      'Mapterhorn (CC BY 4.0) / EGM2008 (NGA)',
  },
  {
    key: 'weather-noaa',
    html: 'Observed weather: <a href="https://nowcoast.noaa.gov/" target="_blank" rel="noopener">NOAA nowCOAST</a> · NWS/OAR MRMS radar; NESDIS GOES and global satellite partners. <a href="https://oceanservice.noaa.gov/disclaimer.html" target="_blank" rel="noopener">Source disclaimer</a>.',
  },
  {
    key: 'weather-lightning',
    html: 'Lightning density: NOAA/NWS nowCOAST · derived from Vaisala NLDN/GLD360. <a href="https://ocean.weather.gov/lightning/lightning_pdd.php" target="_blank" rel="noopener">Public derived density product</a>, not raw detections.',
  },
  {
    key: 'wind-gfs',
    html:
      'Wind: resampled NOAA Global Forecast System (GFS) 10 m wind via ' +
      '<a href="https://registry.opendata.aws/noaa-gfs-bdp-pds/" target="_blank" rel="noopener">NOAA Open Data on AWS</a> ' +
      '(U.S. public domain; forecast, not observations)',
  },
  {
    key: 'ecmwf-ifs',
    html:
      'This service is based on data and products of the European Centre for Medium-Range Weather Forecasts (ECMWF). ' +
      '<a href="https://www.ecmwf.int/en/forecasts/datasets/open-data" target="_blank" rel="noopener">ECMWF Open Data</a> · ' +
      '<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>. ' +
      'Modified: resampled 10 m IFS forecast vectors and animated display. ' +
      'ECMWF does not accept any liability whatsoever for any error or omission in the data, their availability, or for any loss or damage arising from their use.',
  },
  // ── Bundled snapshots ───────────────────────────────────────────
  {
    key: 'sky-background',
    html:
      'Stars: <a href="https://cdsarc.cds.unistra.fr/viz-bin/cat/V/50" target="_blank" rel="noopener">Yale Bright Star Catalogue</a> ' +
      '(Hoffleit &amp; Warren, via CDS). Milky Way: <a href="https://www.eso.org/public/images/eso0932a/" target="_blank" rel="noopener">ESO/S. Brunier</a> ' +
      '(<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>; stars removed, blurred and reprojected)',
  },
  {
    key: 'dams',
    html: 'Dams: Open Infrastructure Map',
  },
];

// Conditional credits: registered via `registerDynamicCredit` only when what
// they cover is first shown, so they are not part of DATA_CREDITS.

/** Registered when the first Natural Earth region or state/province outline
 * resolves (public domain — no attribution required; credited as a courtesy). */
export const NATURAL_EARTH_CREDIT = {
  key: 'natural-earth',
  html:
    'Country, state/province and physical region boundaries from ' +
    '<a href="https://www.naturalearthdata.com" target="_blank" rel="noopener">Natural Earth</a> (public domain)',
};

/** Registered when a name from the bundled Wikidata places packs is first
 * shown (CC0 — no attribution required; credited as a courtesy). */
export const WIKIDATA_PLACES_CREDIT = {
  key: 'wikidata-places',
  html:
    'City, town and village names from ' +
    '<a href="https://www.wikidata.org" target="_blank" rel="noopener">Wikidata</a> (CC0)',
};

/** Registered when the first bundled US county or place outline resolves
 * (public domain — credited as a courtesy). */
export const US_CENSUS_CREDIT = {
  key: 'us-census-counties',
  html:
    'US county and place boundaries from the ' +
    '<a href="https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html" target="_blank" rel="noopener">U.S. Census Bureau</a> (public domain)',
};

/** Registered when the first bundled Who's On First neighborhood outline
 * resolves. The link leads to the pack's per-source credits and licences and
 * says how the boundaries were modified. */
export const WOF_CREDIT = {
  key: 'wof-neighborhoods',
  html:
    'Neighborhood boundaries: ' +
    '<a href="https://whosonfirst.org/docs/licenses/" target="_blank" rel="noopener">Who\'s On First</a> and contributors, simplified (' +
    '<a href="https://github.com/bilawalsidhu/gods-eye-view/blob/main/src/data/local_data/wof_neighborhoods/ATTRIBUTION.md" target="_blank" rel="noopener">sources and licences</a>)',
};

/** A link, its whole element. */
const LINK = /<a\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/a\s*>/gi;
/**
 * The separators text between two links can break at; it breaks at its
 * last. A semicolon ending a character reference is not one. A full stop
 * after an abbreviation reads as one, so keep "Dr." and "e.g." out of the
 * text between links.
 */
const SEPARATOR = /\s*(?:[,·—–]|(?<!&#?\w+);)\s*|\.\s+|\s+(?=\()/g;

/**
 * A credit's markup as the renderer's credits, one link each: the
 * contract's credit carries one link, so markup with several becomes one
 * credit per link, shown together in order. The text between two links
 * breaks at its last separator (a comma, semicolon, dot or dash, a full
 * stop, or before an opening bracket); closing brackets right after a link
 * stay with it, and a break's comma, semicolon, dot or dash is dropped.
 * @param {string} html
 * @returns {import('../render/contract/credits').Credit[]}
 */
export function creditsFromMarkup(html) {
  const markup = String(html);
  const pieces = [''];
  let at = 0;
  for (const link of markup.matchAll(LINK)) {
    let gap = markup.slice(at, link.index);
    if (at > 0) {
      const close = /^[)\]]*/.exec(gap)[0];
      gap = gap.slice(close.length);
      const cut = [...gap.matchAll(SEPARATOR)].at(-1);
      const before = cut ? gap.slice(0, cut.index) : '';
      const stop = cut && cut[0].trimStart().startsWith('.') ? '.' : '';
      pieces[pieces.length - 1] += close + before + stop;
      pieces.push(cut ? gap.slice(cut.index + cut[0].length) : gap);
    } else pieces[0] += gap;
    pieces[pieces.length - 1] += link[0];
    at = link.index + link[0].length;
  }
  pieces[pieces.length - 1] += markup.slice(at);
  return pieces
    .map((piece) => ({ ...creditFromMarkup(piece), inline: false }))
    .filter((credit) => credit.text);
}

/** Add a data credit to the attribution list through the renderer. */
function addDataCredit(viewer, credit) {
  const credits = findCredits(viewer);
  if (!credits) return null;
  return creditsFromMarkup(credit.html).map((one) => credits.addStatic(one));
}

/** @type {Set<string>} Keys of dynamic credits already registered this session. */
const _dynamicCreditKeys = new Set();

/**
 * Register a conditional credit at the moment its data source activates.
 * Idempotent per `credit.key`; lands in the same "Data attribution" list
 * as the static credits, through the renderer's credits port.
 * @param {object} viewer — the scene object the renderer is bound to
 * @param {{ key: string, html: string }} credit — e.g. `NATURAL_EARTH_CREDIT`
 * @returns {boolean} True when the credit is (now) registered.
 */
export function registerDynamicCredit(viewer, credit) {
  if (!viewer || !credit?.key || !credit?.html) return false;
  if (_dynamicCreditKeys.has(credit.key)) return Boolean(findCredits(viewer));
  if (!addDataCredit(viewer, credit)) return false;
  _dynamicCreditKeys.add(credit.key);
  return true;
}

/**
 * Register every per-layer data credit through the renderer's credits
 * port. Safe to call once at init. Credits are static and always present
 * in the "Data attribution" list, not on the map's credit line.
 * @param {object} viewer — the scene object the renderer is bound to
 */
export function registerDataCredits(viewer, credits = DATA_CREDITS) {
  if (!viewer) return () => {};
  const offs = credits.flatMap((credit) => addDataCredit(viewer, credit) ?? []);
  return () => {
    for (const off of offs.splice(0)) off?.();
  };
}
