// The briefing page: pick a place, fetch two cached feeds, assess, render.
// Everything that decides anything lives in engine.js; this file only wires it.
import { assessBriefing } from './engine.js';
import {
  GNSS_BRIEF_ANCHOR,
  gnssAround,
  nearestMetar,
  outlookAround,
} from './inputs.js';
import { PLACES, describeSpot, parseCoordinates, placeName } from './places.js';
import { onLocaleChange, t } from '../i18n/index.js';
import {
  inZoneDataCoverage,
  zoneHeadlineHtml,
  zoneInfoAround,
  zoneSectionHtml,
} from './zoneInfo.js';
import {
  advisoriesCheckedOn,
  advisorySectionHtml,
  latestAdvisoryHtml,
} from './advisories.js';
import { freshnessText } from './sidebarText.js';
import { bindPinnedVerdict } from './pinnedVerdict.js';
import advisoryData from '../data/advisories/advisories.json' with { type: 'json' };
import { altitudeOptionsHtml, normalizeAircraftId } from './chips.js';
import { escapeHtml, renderBriefing } from './render.js';
import { gnssIndicatorHtml } from './gnssLine.js';
import { goToAskedSpot } from '../regionSidebar/briefAt.js';

const $ = (id) => document.getElementById(id);
const CUSTOM = 'custom';

async function getJson(url) {
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/** Fetch the feeds for a place. A failed feed is null: the engine says so. */
export async function briefPlace({ lat, lon, altitudeM, place, aircraft }) {
  const [gnssResult, weatherResult, tafResult, windResult, zonesResult] =
    await Promise.allSettled([
      getJson(
        `/api/gnss-integrity?lat=${GNSS_BRIEF_ANCHOR.lat}&lon=${GNSS_BRIEF_ANCHOR.lon}&res=5`,
      ),
      getJson('/api/aviation-weather/metar'),
      getJson('/api/aviation-weather/taf'),
      getJson('/api/open-meteo/wind'),
      getJson('/api/drone-airspace'),
    ]);
  const gnssCell =
    gnssResult.status === 'fulfilled'
      ? gnssAround(gnssResult.value?.window?.cells, lat, lon, {
          ageMs: gnssResult.value?.ageMs,
          resolution: gnssResult.value?.window?.resolution,
        })
      : null;
  // Outside the core area the no-data reason says we hold little data there.
  const gnss = gnssCell && {
    ...gnssCell,
    outsideCore: !inZoneDataCoverage(lat, lon),
  };
  const weather =
    weatherResult.status === 'fulfilled'
      ? nearestMetar(weatherResult.value.rows, lat, lon)
      : null;
  const rowsOf = (result) =>
    result.status === 'fulfilled' ? result.value.rows : null;
  const outlook = outlookAround(
    rowsOf(windResult),
    rowsOf(tafResult),
    lat,
    lon,
  );
  const zones = zonesResult.status === 'fulfilled' ? zonesResult.value : null;
  const zoneInfo = zoneInfoAround(zones?.rows ?? null, lat, lon, {
    asOf: zones?.asOf ?? null,
  });
  const brief = assessBriefing({
    now: Date.now(),
    altitudeM,
    gnss,
    weather,
    outlook,
    aircraft,
    zones: zoneInfo.zones,
    zoneStatus: zoneInfo.status,
  });
  const zoneHtml = zoneSectionHtml(zoneInfo);
  // Published advisories are region-wide context: shown for any spot, never part of the verdict.
  const now = Date.now();
  const advisoryHtml = advisorySectionHtml(advisoryData, now);
  const freshness = freshnessText({
    now,
    weatherObservedAt: weather?.observedAt ?? null,
    station: weather?.icao ?? null,
    gnssAgeMs: gnss?.ageMs ?? null,
    advisoriesChecked: advisoriesCheckedOn(advisoryData),
  });
  return renderBriefing(brief, {
    place,
    lat,
    lon,
    zoneHtml,
    zoneHeadlineHtml: zoneHeadlineHtml(zoneInfo, altitudeM),
    advisoryHtml,
    latestAdvisoryHtml: latestAdvisoryHtml(advisoryData, now),
    gnssLineHtml: gnssIndicatorHtml(gnss),
    freshness,
  });
}

function setupForm() {
  const select = $('place');
  const fillPlaces = () => {
    const chosen = select.value;
    const presets = PLACES.map(
      (p) =>
        `<option value="${escapeHtml(p.id)}">${escapeHtml(placeName(p))}</option>`,
    ).join('');
    const other = `<option value="${CUSTOM}">${escapeHtml(t('Other coordinates'))}</option>`;
    select.innerHTML = presets + other;
    if (chosen) select.value = chosen;
  };
  fillPlaces();
  const custom = [...document.querySelectorAll('.custom')];
  const toggleCustom = () => {
    const on = select.value === CUSTOM;
    for (const el of custom) el.hidden = !on;
  };
  select.addEventListener('change', toggleCustom);
  toggleCustom();

  // The planned-altitude list follows the aircraft class: a large UAV flies
  // far higher than an FPV drone.
  const syncAltitudes = () => {
    $('altitude').innerHTML = altitudeOptionsHtml(
      normalizeAircraftId(new FormData($('controls')).get('aircraft')),
    );
  };
  $('aircraft').addEventListener('change', syncAltitudes);
  syncAltitudes();

  // Only the latest brief is shown: a language switch can start a new one
  // while the first is still fetching.
  let latest = 0;
  $('controls').addEventListener('submit', async (event) => {
    event.preventDefault();
    const run = ++latest;
    const status = $('status');
    const result = $('result');
    let target;
    if (select.value === CUSTOM) {
      target = parseCoordinates($('lat').value, $('lon').value);
      if (target.error) {
        status.textContent = target.error;
        return;
      }
      target.place = describeSpot(target.lat, target.lon);
    } else {
      const p = PLACES.find((x) => x.id === select.value);
      target = { lat: p.lat, lon: p.lon, place: placeName(p) };
    }
    goToAskedSpot(globalThis.window, event.submitter, target);
    const button = $('go');
    button.disabled = true;
    status.textContent = t('Fetching live data...');
    // The old brief dims: it is for the previous spot.
    result.setAttribute('aria-busy', 'true');
    try {
      const html = await briefPlace({
        ...target,
        altitudeM: Number($('altitude').value),
        aircraft: normalizeAircraftId(
          new FormData($('controls')).get('aircraft'),
        ),
      });
      if (run !== latest) return;
      result.innerHTML = html;
      status.textContent = '';
      bindPinnedVerdict(result);
      globalThis.window?.dispatchEvent(new CustomEvent('briefing:rendered'));
    } catch (error) {
      if (run !== latest) return;
      status.textContent = t('The briefing could not be made: {error}', {
        error: error.message,
      });
    } finally {
      button.disabled = false;
      // Only the newest submit un-dims: an older one finishing late must not.
      if (run === latest) result.removeAttribute('aria-busy');
    }
  });
  // Brief the first place straight away so the page is never empty.
  $('controls').requestSubmit();

  // A language switch words the place list and the briefing again: the
  // briefing is markup made once per brief, so it is made again. That brief
  // fetches through the server's cache, like any other.
  onLocaleChange(() => {
    fillPlaces();
    const altitude = $('altitude').value;
    syncAltitudes();
    $('altitude').value = altitude;
    $('controls').requestSubmit();
  });
}

if (typeof document !== 'undefined' && document.getElementById('controls'))
  setupForm();
