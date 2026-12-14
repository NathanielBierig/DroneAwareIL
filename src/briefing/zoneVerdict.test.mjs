// The verdict counts drone zones (issue 46).
import test from 'node:test';
import assert from 'node:assert/strict';
import { assessBriefing } from './engine.js';
import { zoneHeadlineHtml, zoneInfoAround, zonesAtAltitude } from './zoneInfo.js';

const NOW = Date.parse('2026-12-14T12:00:00Z');
const AIP =
  'Source: AIP Israel ENR 5.1, Civil Aviation Authority of Israel, AIRAC AMDT 002/2026, effective 2026-11-26. This is a snapshot of that one edition. The most up-to-date information is in the official AIP at https://www.gov.il/en/pages/electronic-aip . Consult NOTAM.';

const square = [[[34.7, 32.0], [34.9, 32.0], [34.9, 32.2], [34.7, 32.2], [34.7, 32.0]]];
const row = (extra) => ({
  typeCode: 'C',
  category: 'restricted',
  lowerAltitude: 'SFC',
  upperAltitude: '3,000 ft MSL',
  agency: AIP,
  polygons: [square],
  ...extra,
});
const prohibited = row({ name: 'Prohibited area LLP12 (AIP Israel)' });
const restricted = row({ name: 'Restricted area LLR05 (AIP Israel)' });
const danger = row({ name: 'Danger area LLD01 (AIP Israel)' });
const orange = row({ typeCode: 'U', name: 'Community zone', agency: 'Source: OpenAIP' });

const calm = {
  gnss: { coverage: 'observed', aircraft: 30, degraded: 0, percent: 0, level: 'low', ageMs: 60_000 },
  weather: {
    icao: 'LLBG',
    distanceKm: 10,
    observedAt: NOW - 600_000,
    windKt: 4,
    gustKt: null,
    visibilityM: 10_000,
    ceilingFt: null,
    flightCategory: 'VFR',
  },
};

const zonesAt = (rows, lat = 32.1, lon = 34.8) => zoneInfoAround(rows, lat, lon).zones;
const brief = (rows, { altitudeM = 120, at, ...feeds } = {}) =>
  assessBriefing({ now: NOW, altitudeM, ...calm, ...feeds, zones: rows && zonesAt(rows, ...(at ?? [])) });
const counted = (zone, altitudeM) => zonesAtAltitude(zonesAt([zone]), altitudeM).length === 1;

test('inside an official prohibited area is NO-GO with the zone first', () => {
  const out = brief([prohibited]);
  assert.equal(out.verdict, 'NO-GO');
  assert.equal(out.reasons[0].id, 'zone-no-go');
  assert.match(out.reasons[0].text, /LLP12.*not allowed/);
  // The CAA wording comes with the zone, as published.
  assert.equal(out.reasons[0].evidence, AIP.replace('Source: ', ''));
});

test('inside an official restricted area is NO-GO', () => {
  assert.equal(brief([restricted]).verdict, 'NO-GO');
});

test('the zone stays first ahead of a weather NO-GO', () => {
  const out = brief([prohibited], { weather: { ...calm.weather, windKt: 40 } });
  assert.equal(out.reasons[0].id, 'zone-no-go');
});

test('an orange zone, or another official area, is CAUTION', () => {
  for (const zone of [orange, danger]) {
    const out = brief([zone]);
    assert.equal(out.verdict, 'CAUTION');
    assert.equal(out.reasons[0].id, 'zone-caution');
  }
});

test('outside every zone, or without zone data, the brief is unchanged', () => {
  const without = assessBriefing({ now: NOW, altitudeM: 120, ...calm });
  assert.equal(without.verdict, 'GO');
  assert.deepEqual(brief([prohibited], { at: [32.5, 34.8] }), without);
  assert.deepEqual(brief([]), without);
  assert.deepEqual(brief(null), without);
});

test('an offshore zone outside the land coverage still counts', () => {
  const offshore = row({
    name: 'Restricted area LLR02 (AIP Israel)',
    polygons: [[[[33.9, 31.4], [34.2, 31.4], [34.2, 31.9], [33.9, 31.9], [33.9, 31.4]]]],
  });
  assert.equal(brief([offshore], { at: [31.6, 34.0] }).verdict, 'NO-GO');
});

test('with both feeds missing, a prohibited area is NO-GO, not NO DATA', () => {
  const out = brief([prohibited], { gnss: null, weather: null });
  assert.equal(out.verdict, 'NO-GO');
  assert.equal(out.partialData, true);
});

test('a floor above ground level is compared directly; at the floor counts', () => {
  const zone = row({ name: 'Restricted area X', lowerAltitude: '500 ft AGL' });
  assert.equal(counted(zone, 120), false); // 394 ft
  assert.equal(counted(zone, 180), true); // 591 ft
  assert.equal(counted(row({ lowerAltitude: '1,000 ft AGL' }), 304.8), true);
});

test('a sea-level floor drops the zone only when no ground could reach it', () => {
  assert.equal(counted(row({ lowerAltitude: 'FL400', upperAltitude: 'FL999' }), 3000), false);
  // 7,000 ft MSL can be below a 120 m plan over high ground, so it counts.
  assert.equal(counted(row({ lowerAltitude: '7,000 ft MSL' }), 120), true);
});

test('a ceiling drops the zone only when the plan is surely above it', () => {
  const low = row({ upperAltitude: '900 ft MSL' });
  assert.equal(counted(low, 120), true); // the ground here could be below sea level
  assert.equal(counted(low, 1000), false);
  assert.equal(counted(row({ upperAltitude: '500 ft AGL' }), 300), false);
  assert.equal(counted(row({ upperAltitude: 'Unlimited' }), 3000), true);
});

test('missing or unreadable limits count', () => {
  for (const limits of [null, '900 ft', 'by NOTAM'])
    assert.equal(counted(row({ lowerAltitude: limits, upperAltitude: limits }), 3000), true);
});

test('the headline does not name a zone the plan is clearly outside', () => {
  const high = row({ name: 'Restricted area X', lowerAltitude: 'FL400', upperAltitude: 'FL999' });
  const info = zoneInfoAround([high], 32.1, 34.8);
  assert.equal(zoneHeadlineHtml(info, 120), '');
  assert.match(zoneHeadlineHtml(zoneInfoAround([prohibited], 32.1, 34.8), 120), /LLP12/);
});
