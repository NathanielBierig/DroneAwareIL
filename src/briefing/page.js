// The briefing page: pick a place, fetch two cached feeds, assess, render.
// Everything that decides anything lives in engine.js; this file only wires it.
import { assessBriefing, readableTime } from './engine.js';
import {
  GNSS_BRIEF_ANCHOR,
  gnssAround,
  nearestMetar,
  outlookAround,
} from './inputs.js';
import { pointRows, rainHours, zoneAnswer } from './feedShapes.js';
import { rainCell } from '../sources/openMeteoRain.js';
import {
  PLACES,
  decimalSpot,
  describeSpot,
  parseCoordinates,
  placeName,
} from './places.js';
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
import { gnssIndicatorHtml, israelScoreHtml } from './gnssLine.js';
import { briefSpotAnnouncer, goToAskedSpot } from '../regionSidebar/briefAt.js';

const $ = (id) => document.getElementById(id);
const CUSTOM = 'custom';
/** Pause after the last changed choice before briefing again (issue 113). */
export const REBRIEF_DELAY_MS = 800;

/** A feed that has not answered by then counts as missing (issue 119). */
export const FEED_TIMEOUT_MS = 10_000;

async function getJson(url, timeoutMs) {
  // The signal also covers an answer whose body never finishes.
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/** Fetch the feeds for a place. A failed feed is null: the engine says so. */
export async function briefPlace({
  lat,
  lon,
  altitudeM,
  place,
  aircraft,
  timeoutMs = FEED_TIMEOUT_MS,
}) {
  const feed = (url) => getJson(url, timeoutMs);
  // Only the spot's rough cell is asked for, never the exact spot.
  const cell = rainCell(lat, lon);
  const [
    gnssResult,
    weatherResult,
    tafResult,
    windResult,
    zonesResult,
    rainResult,
  ] = await Promise.allSettled([
    feed(
      `/api/gnss-integrity?lat=${GNSS_BRIEF_ANCHOR.lat}&lon=${GNSS_BRIEF_ANCHOR.lon}&res=5`,
    ),
    feed('/api/aviation-weather/metar'),
    feed('/api/aviation-weather/taf'),
    feed('/api/open-meteo/wind'),
    feed('/api/drone-airspace'),
    cell && feed(`/api/open-meteo-rain?lat=${cell.lat}&lon=${cell.lon}`),
  ]);
  const gnssCell =
    gnssResult.status === 'fulfilled'
      ? gnssAround(gnssResult.value?.window?.cells, lat, lon, {
          ageMs: gnssResult.value?.ageMs,
          resolution: Number.isInteger(gnssResult.value?.window?.resolution)
            ? gnssResult.value.window.resolution
            : undefined,
        })
      : null;
  // Outside the core area the no-data reason says we hold little data there.
  const gnssWindow = gnssResult.value?.window;
  const gnss = gnssCell && {
    ...gnssCell,
    outsideCore: !inZoneDataCoverage(lat, lon),
    filling: gnssWindow?.filling === true,
    filledMs: gnssWindow?.filledMs,
  };
  const rowsOf = (result) =>
    result.status === 'fulfilled' ? pointRows(result.value) : null;
  const weather = nearestMetar(rowsOf(weatherResult) ?? [], lat, lon);
  const outlook = outlookAround(
    rowsOf(windResult),
    rowsOf(tafResult),
    lat,
    lon,
    rainHours(rainResult.value),
  );
  const zones =
    zonesResult.status === 'fulfilled' ? zoneAnswer(zonesResult.value) : null;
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
    weatherObservedAt: readableTime(weather?.observedAt, now)
      ? weather.observedAt
      : null,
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
    // A reading the engine set aside (too old) is not described either.
    gnssLineHtml: gnssIndicatorHtml(
      gnss,
      brief.reasons.find((r) => r.component === 'gnss' && r.stale)?.text,
    ),
    israelScoreHtml: israelScoreHtml(gnssResult.value?.israel),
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
  const button = $('go');
  let latest = 0;
  // The verdict on screen always matches the choices on screen (issue 113):
  // a changed choice dims the old one at once and briefs again. Several quick
  // changes make one brief, and none of them moves the map.
  const form = $('controls');
  const choices = () =>
    JSON.stringify([
      select.value,
      select.value === CUSTOM ? [$('lat').value, $('lon').value] : null,
      $('altitude').value,
      new FormData(form).get('aircraft'),
    ]);
  // The marker and Share name the spot the card is for (issue 128). A typed
  // spot outside the region is still a spot: the card says so about it.
  const announceSpot = briefSpotAnnouncer(
    () => {
      if (select.value !== CUSTOM) {
        const { lat, lon } = PLACES.find((x) => x.id === select.value);
        return { lat, lon };
      }
      return decimalSpot($('lat').value, $('lon').value);
    },
    () => select.value === PLACES[0].id,
  );
  let asked = null;
  let pending = null;
  const briefAgain = () => {
    if (choices() === asked) return;
    latest += 1; // A brief still being fetched is for the old choices.
    asked = null;
    announceSpot(globalThis.window);
    $('result').setAttribute('aria-busy', 'true');
    clearTimeout(pending);
    pending = setTimeout(() => form.requestSubmit(), REBRIEF_DELAY_MS);
  };
  form.addEventListener('input', briefAgain);
  form.addEventListener('change', briefAgain);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearTimeout(pending);
    asked = choices();
    announceSpot(globalThis.window, Boolean(event.submitter));
    const run = ++latest;
    const status = $('status');
    const result = $('result');
    let target;
    if (select.value === CUSTOM) {
      target = parseCoordinates($('lat').value, $('lon').value);
      if (target.error) {
        // No verdict is better than one for another spot. Fields not filled in
        // yet are not an error until Brief is pressed.
        const filled = $('lat').value.trim() && $('lon').value.trim();
        status.textContent = event.submitter || filled ? target.error : '';
        result.innerHTML = '';
        result.removeAttribute('aria-busy');
        button.disabled = false;
        return;
      }
      target.place = describeSpot(target.lat, target.lon);
    } else {
      const p = PLACES.find((x) => x.id === select.value);
      target = { lat: p.lat, lon: p.lon, place: placeName(p) };
    }
    goToAskedSpot(globalThis.window, event.submitter, target);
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
      result.innerHTML = '';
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
