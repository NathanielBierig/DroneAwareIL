// Zone information for a briefed spot: which drone-airspace zones contain it
// or lie close by, with altitude limits, source and date. Pure functions; the
// page fetches the zone rows (the same ones the map layer draws).
//
// Hard rules kept here: zone data exists for one core area (Israel, Gaza and the
// West Bank, owner decision 2026-11-25), so outside it the answer is "no data"
// (never "clear"); a spot with no zone drawn is described as "no zone drawn in
// our data", which is not the same as clear; and every zone is shown as
// unconfirmed community data unless its source says otherwise (the per-zone
// source line carries the data-quality caveat, there is no separate tier).

import { ZONE_COVERAGE } from '../data/zones/zoneCoverage.js';
import { zoneSummary } from './sidebarText.js';
import { isolate, t } from './i18nText.js';
import { newerEditionNoteFor } from '../data/zones/aipEdition.js';

/** Distance in metres within which a zone counts as "near" the spot. */
export const NEAR_ZONE_M = 2000;

const METRES_PER_DEGREE = 111_320;

/** Ray casting. `ring` is [[lon, lat], ...]; works with a closed or open ring. */
export function pointInRing(lat, lon, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}

/** Whether zone data covers this spot: the core area (Israel, Gaza and the West Bank), as Natural Earth draws it. */
export function inZoneDataCoverage(lat, lon) {
  return ZONE_COVERAGE.polygons.some(
    ([outer, ...holes]) =>
      pointInRing(lat, lon, outer) &&
      !holes.some((hole) => pointInRing(lat, lon, hole)),
  );
}

/** Metres from a point to a segment, on a local flat approximation. */
function distanceToSegmentM(lat, lon, [x1, y1], [x2, y2]) {
  const kx = METRES_PER_DEGREE * Math.cos((lat * Math.PI) / 180);
  const ky = METRES_PER_DEGREE;
  const px = (lon - x1) * kx;
  const py = (lat - y1) * ky;
  const dx = (x2 - x1) * kx;
  const dy = (y2 - y1) * ky;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * dx + py * dy) / len2));
  return Math.hypot(px - t * dx, py - t * dy);
}

function distanceToRingM(lat, lon, ring) {
  let best = Infinity;
  for (let i = 0; i < ring.length - 1; i++)
    best = Math.min(best, distanceToSegmentM(lat, lon, ring[i], ring[i + 1]));
  return best;
}

/** Rough size, for putting small zones before large ones. */
function bboxArea(polygons) {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const rings of polygons)
    for (const [lon, lat] of rings[0]) {
      minLon = Math.min(minLon, lon);
      maxLon = Math.max(maxLon, lon);
      minLat = Math.min(minLat, lat);
      maxLat = Math.max(maxLat, lat);
    }
  return (maxLon - minLon) * (maxLat - minLat);
}

function relationOf(row, lat, lon, nearM) {
  let nearest = Infinity;
  for (const rings of row.polygons) {
    const [outer, ...holes] = rings;
    const inHole = holes.some((h) => pointInRing(lat, lon, h));
    if (pointInRing(lat, lon, outer) && !inHole) return { inside: true };
    nearest = Math.min(nearest, distanceToRingM(lat, lon, outer));
  }
  return nearest <= nearM ? { inside: false, distanceM: nearest } : null;
}

/**
 * @param {Array|null} rows normalized zone rows (records.js), or null when the
 *   zone data could not be loaded
 * @returns {{status: 'no-data'|'unavailable'|'inside'|'near'|'none',
 *   zones: object[], asOf: string|null}}
 */
export function zoneInfoAround(rows, lat, lon, { asOf = null, nearM = NEAR_ZONE_M } = {}) {
  const covered = inZoneDataCoverage(lat, lon);
  if (!covered && !Array.isArray(rows))
    return { status: 'no-data', zones: [], asOf };
  if (!Array.isArray(rows)) return { status: 'unavailable', zones: [], asOf };
  const found = [];
  for (const row of rows) {
    const relation = relationOf(row, lat, lon, nearM);
    if (!relation) continue;
    found.push({
      name: row.name ?? 'Unnamed zone',
      category: row.category ?? 'other',
      typeCode: row.typeCode,
      lowerAltitude: row.lowerAltitude ?? null,
      upperAltitude: row.upperAltitude ?? null,
      source: row.agency ?? null,
      timesOfUse: row.timesOfUse ?? null,
      inside: relation.inside,
      distanceM: relation.inside ? 0 : Math.round(relation.distanceM),
      area: bboxArea(row.polygons),
    });
  }
  found.sort((a, b) => Number(b.inside) - Number(a.inside) || a.area - b.area);
  const zones = found.map(({ area, ...zone }) => zone);
  // Outside the covered area the status stays 'no-data' even when the map
  // draws something there (indicative airport buffers): those zones are listed
  // under the no-data framing, never as a sign that the rest is free.
  const status = !covered
    ? 'no-data'
    : zones.some((z) => z.inside)
      ? 'inside'
      : zones.length
        ? 'near'
        : 'none';
  return { status, zones, asOf };
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);

function altitudeText(zone) {
  if (zone.lowerAltitude && zone.upperAltitude)
    return t('{lower} to {upper}', { lower: zone.lowerAltitude, upper: zone.upperAltitude });
  if (zone.upperAltitude) return t('up to {upper}', { upper: zone.upperAltitude });
  if (zone.lowerAltitude) return t('from {lower}', { lower: zone.lowerAltitude });
  return t('altitude limits not given');
}

/** One plain sentence saying what kind of zone this is. */
export function zoneMeaning(zone) {
  if (zone.typeCode === 'C') {
    if (/^Prohibited/i.test(zone.name)) return t('Prohibited area: flying here is not allowed.');
    if (/^Restricted/i.test(zone.name))
      return t('Restricted area: flying here is allowed only under conditions set by the authority.');
    return t('An officially published restriction.');
  }
  if (zone.category === 'airport')
    return t('A ring we drew around a civil airport as a warning. It is not an official boundary.');
  if (zone.category === 'control')
    return t('Controlled airspace, usually around an airfield. Permission may be needed. Not confirmed by us.');
  return t('A zone from community data. Not confirmed by an official source, so check before flying.');
}

/** What the aviation shorthand in the limits means, only for the terms present. */
function altitudeHelp(text) {
  const terms = [
    [/\bSFC\b|\bGND\b/, () => t('SFC = ground level')],
    [/\bFL ?999\b/, () => t('FL999 = no practical upper limit')],
    [/\bFL ?(?!999)\d/, () => t('FL = flight level, in hundreds of feet')],
    [/\bMSL\b|\bAMSL\b/, () => t('MSL = above sea level, not above ground')],
  ];
  const found = terms.filter(([pattern]) => pattern.test(text)).map(([, meaning]) => meaning());
  return found.length ? ` (${found.join('; ')})` : '';
}

/** The newer-edition line for an official zone, as HTML, or '' (issue 52). */
function newerEditionHtml(zone, now, tag = 'p') {
  const note = isOfficial(zone) ? newerEditionNoteFor(zone.source, now) : null;
  return note ? `<${tag} class="aip-newer" dir="auto">${esc(note)}</${tag}>` : '';
}

function zoneItem(zone, now) {
  const where = zone.inside
    ? t('You are inside this zone.')
    : t('About {km} km from this zone.', { km: (zone.distanceM / 1000).toFixed(1) });
  const official = zone.typeCode === 'C';
  const active = zone.timesOfUse ? ` ${t('Active: {times}.', { times: zone.timesOfUse })}` : '';
  const limits = t('Limits: {limits}', {
    limits: `${altitudeText(zone)}${altitudeHelp(altitudeText(zone))}`,
  });
  // The zone name and its source line stay as published (AIP edition, gov.il
  // link, "Consult NOTAM"), left to right inside a right-to-left page.
  return `<li class="zone-item"><p><strong dir="auto">${esc(zone.name)}</strong> <span class="tag">${esc(official ? t('Official restriction') : t('Unconfirmed'))}</span></p><p>${esc(zoneMeaning(zone))}</p><p>${esc(where)} ${esc(limits)}.${esc(active)}</p>${zone.source ? `<p class="evidence">${esc(t('Where this comes from:'))} ${esc(zone.source.replace(/^Source: /, ''))}</p>` : ''}${newerEditionHtml(zone, now)}</li>`;
}

/** How strict a zone is, for picking the one to name first. */
const isOfficial = (zone) => zone.typeCode === 'C' || zone.typeCode === 'P';

function strictness(zone) {
  if (isOfficial(zone)) {
    if (/^Prohibited/i.test(zone.name)) return 5;
    if (/^Restricted/i.test(zone.name)) return 4;
    return 3;
  }
  if (zone.category === 'control') return 2;
  return 1;
}

/** The official areas that stop a flight; every other zone is a caution. */
const stopsFlight = (zone) => strictness(zone) >= 4;

// Ground height bounds for turning a height above ground into a height above
// sea level. We hold no terrain height per spot, so these are the extremes of
// the region (estimates, rounded outwards): the Lebanon peaks and the Dead Sea
// shore. A zone is only dropped when no ground in between could put it in reach.
const HIGHEST_GROUND_M = 3100;
const LOWEST_GROUND_M = -450;
const METRES_PER_FOOT = 0.3048;

/**
 * A published limit ("SFC", "500 ft AGL", "3,000 ft MSL", "FL400",
 * "Unlimited") as metres and what they are measured from, or null when it
 * cannot be read. Flight levels are taken as heights above sea level.
 */
function readLimit(text) {
  if (text === 'SFC') return { m: 0, aboveGround: true };
  const level = /^FL ?(\d+)$/.exec(text ?? '');
  if (level) return { m: Number(level[1]) * 100 * METRES_PER_FOOT, aboveGround: false };
  const feet = /^([\d,]+) ft (AGL|MSL)$/.exec(text ?? '');
  if (!feet) return null;
  return { m: Number(feet[1].replace(/,/g, '')) * METRES_PER_FOOT, aboveGround: feet[2] === 'AGL' };
}

/** False only when the plan (metres above ground) is surely below or above the zone. */
function reaches(zone, altitudeM) {
  const floor = readLimit(zone.lowerAltitude);
  if (floor && altitudeM + (floor.aboveGround ? 0 : HIGHEST_GROUND_M) < floor.m) return false;
  const ceiling = readLimit(zone.upperAltitude);
  return !(ceiling && altitudeM + (ceiling.aboveGround ? 0 : LOWEST_GROUND_M) > ceiling.m);
}

/** The zones the spot is inside at the planned altitude, strictest first. */
export function zonesAtAltitude(zones, altitudeM) {
  return (zones ?? [])
    .filter((z) => z.inside && reaches(z, altitudeM))
    .sort((a, b) => strictness(b) - strictness(a));
}

/** The zone's source line as published; an official one always carries the CAA wording. */
function sourceText(zone) {
  const text = (zone.source ?? '').replace(/^Source: /, '');
  // A source line without the link does not carry the whole wording.
  if (!isOfficial(zone) || text.includes('gov.il/en/pages/electronic-aip')) return text;
  return `${text} ${aipNote()}`.trim();
}

/** The verdict's reasons for the zones the spot is inside (issue 46). */
export function zoneReasons(zones, altitudeM) {
  return zonesAtAltitude(zones, altitudeM).map((zone) => {
    const stop = stopsFlight(zone);
    return {
      id: stop ? 'zone-no-go' : 'zone-caution',
      component: 'zone',
      severity: stop ? 'no-go' : 'caution',
      text: `${t('You are inside {name}, and your planned altitude is not clearly outside its limits.', { name: isolate(zone.name) })} ${zoneMeaning(zone)}`,
      evidence: sourceText(zone),
    };
  });
}

/**
 * One line right under the verdict naming the strictest zone the spot is
 * inside, and only that one (owner, UX review 2026-12-13): the fold below
 * still lists every zone with its source and the AIP wording. Red for an
 * official area, orange for an unconfirmed one, as on the map. Empty when
 * the spot is not inside a zone.
 */
export function zoneHeadlineHtml(info, altitudeM, { now = Date.now() } = {}) {
  if (info?.status !== 'inside') return '';
  const inside = Number.isFinite(altitudeM)
    ? zonesAtAltitude(info.zones, altitudeM)
    : info.zones.filter((z) => z.inside);
  if (!inside.length) return '';
  const zone = inside.reduce((a, b) => (strictness(b) > strictness(a) ? b : a));
  const official = isOfficial(zone);
  // An official area never appears without the CAA's wording (edition,
  // snapshot, gov.il link, "Consult NOTAM"), and the fold below starts closed,
  // so the headline carries it: the zone's own source line, as published.
  const wording = official
    ? `<span class="zone-headline-source" dir="auto">${esc(sourceText(zone))}</span>`
    : '';
  const newer = official ? newerEditionHtml(zone, now, 'span') : '';
  return `<p class="zone-headline ${official ? 'official' : 'unconfirmed'}">${esc(t('Inside:'))} <strong dir="auto">${esc(zone.name)}</strong>. ${esc(zoneMeaning(zone))}${wording}${newer}</p>`;
}

/**
 * What the Civil Aviation Authority of Israel asked us to say when its AIP is
 * used (2026-11-29): not only the source, but where the most up-to-date
 * source is. Shown whenever official areas are listed.
 */
export const AIP_NOTE =
  'Official areas are from one edition of AIP Israel ENR 5.1 (Civil Aviation Authority of Israel). The most up-to-date information is in the official AIP at https://www.gov.il/en/pages/electronic-aip . Consult NOTAM.';

/** AIP_NOTE in the active locale: the link and "Consult NOTAM" stay as written. */
export const aipNote = () =>
  t(
    'Official areas are from one edition of AIP Israel ENR 5.1 (Civil Aviation Authority of Israel). The most up-to-date information is in the official AIP at {url} . {notam}',
    { url: 'https://www.gov.il/en/pages/electronic-aip', notam: 'Consult NOTAM.' },
  );

/** The briefing's drone zones toggle ("Drone zones here"). */
export function zoneSectionHtml(info, { now = Date.now() } = {}) {
  const item = (zone) => zoneItem(zone, now);
  let body;
  switch (info.status) {
    case 'no-data': {
      const onlyAirports =
        info.zones.length > 0 && info.zones.every((z) => z.category === 'airport');
      const lead = info.zones.length
        ? `<p>${esc(t('No zone data for this area: our zone data covers Israel, Gaza and the West Bank.'))}</p>`
        : `<p>${esc(t('No zone data for this area. Our zone data covers Israel, Gaza and the West Bank, so this tells you nothing about restrictions here.'))}</p>`;
      // An official AIP area can reach out here (at sea, for example), so do
      // not call every listed zone community data.
      const anyOfficial = info.zones.some((z) => z.typeCode === 'C');
      const list = info.zones.length
        ? `<p>${esc(
            onlyAirports
              ? t('Only indicative airport buffers are drawn here; nothing is known about other restrictions.')
              : anyOfficial
                ? t('An official AIP area reaches out here and is listed below, but zone data outside Israel, Gaza and the West Bank is incomplete; nothing is known about other restrictions.')
                : t('Some community zones are drawn here, but zone data outside Israel, Gaza and the West Bank is incomplete; nothing is known about other restrictions.'),
          )}</p><ul class="zone-list">${info.zones.map(item).join('')}</ul>`
        : '';
      body = lead + list;
      break;
    }
    case 'unavailable':
      body = `<p>${esc(t('Zone data is unavailable right now. Nothing can be said about zones here.'))}</p>`;
      break;
    case 'none':
      body = `<p>${esc(
        info.asOf
          ? t('No zone drawn here in our data (as of {date}). Our zone data is incomplete, so this is not the same as clear.', { date: info.asOf })
          : t('No zone drawn here in our data. Our zone data is incomplete, so this is not the same as clear.'),
      )}</p>`;
      break;
    default:
      body = `<ul class="zone-list">${info.zones.map(item).join('')}</ul>`;
  }
  const showsOfficial = info.zones.some((z) => z.typeCode === 'C' && /AIP Israel/.test(z.source ?? ''));
  const note =
    (info.zones.length
      ? `<p class="evidence">${esc(t('Community and indicative data, not for flight planning. Check the official sources before any flight.'))}</p>`
      : '') + (showsOfficial ? `<p class="evidence">${esc(aipNote())}</p>` : '');
  // A toggle, closed by default (issue 18). Its title is a plain summary that
  // makes sense while closed and never reads as clear.
  return `<details class="zones fold"><summary><span class="fold-title">${esc(zoneSummary(info))}</span></summary><div class="fold-body">${body}${note}</div></details>`;
}
