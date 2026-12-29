// The verdict counts drone zones (issue 46).
import test from 'node:test';
import assert from 'node:assert/strict';
import { assessBriefing } from './engine.js';
import { renderBriefing } from './render.js';
import { pinnedText } from './sidebarText.js';
import { setLocale } from '../i18n/index.js';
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
    raw: 'METAR LLBG 221140Z 24006KT CAVOK 20/10 Q1015',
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
  assert.equal(without.conditionsOnly, null);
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

// Altitude (issue 44): the plan is above ground, so only a floor given above
// ground (or the ground itself) can put it clearly below a zone.
test('only a floor above ground level can put the plan clearly below a zone', () => {
  const zone = row({ name: 'Restricted area X', lowerAltitude: '500 ft AGL' });
  assert.equal(counted(zone, 120), false); // 394 ft
  assert.equal(counted(zone, 180), true); // 591 ft
  assert.equal(counted(row({ lowerAltitude: '1,000 ft AGL' }), 304.8), true);
});

test('a sea-level floor is never compared with a height above ground', () => {
  for (const lowerAltitude of ['7,000 ft MSL', 'FL400'])
    assert.equal(counted(row({ lowerAltitude, upperAltitude: 'FL999' }), 120), true);
});

test('a ceiling never clears a zone', () => {
  for (const upperAltitude of ['900 ft MSL', '500 ft AGL', 'Unlimited'])
    assert.equal(counted(row({ upperAltitude }), 3000), true);
});

test('missing or unreadable limits count', () => {
  for (const limits of [null, '900 ft', 'by NOTAM'])
    assert.equal(counted(row({ lowerAltitude: limits, upperAltitude: limits }), 3000), true);
});

test('the headline does not name a zone the plan is clearly below', () => {
  const high = row({ name: 'Restricted area X', lowerAltitude: '1,000 ft AGL' });
  const info = zoneInfoAround([high], 32.1, 34.8);
  assert.equal(zoneHeadlineHtml(info, 120), '');
  assert.match(zoneHeadlineHtml(zoneInfoAround([prohibited], 32.1, 34.8), 120), /LLP12/);
});

// The conditions on their own (issue 44).
test('a zone NO-GO also gives the verdict on conditions alone', () => {
  assert.equal(brief([prohibited]).conditionsOnly, 'GO');
  const windy = { ...calm.weather, windKt: 13 };
  assert.equal(brief([restricted], { weather: windy }).conditionsOnly, 'CAUTION');
  const storm = { ...calm.weather, windKt: 40 };
  assert.equal(brief([restricted], { weather: storm }).conditionsOnly, 'NO-GO');
  assert.equal(brief([prohibited], { gnss: null, weather: null }).conditionsOnly, 'NO DATA');
});

test('without a zone NO-GO there is no second verdict', () => {
  for (const zones of [[orange], [danger], []]) assert.equal(brief(zones).conditionsOnly, null);
});

test('zone data that did not load, or does not cover the spot, is at best CAUTION', () => {
  for (const zoneStatus of ['unavailable', 'no-data']) {
    const out = assessBriefing({ now: NOW, altitudeM: 120, ...calm, zones: [], zoneStatus });
    assert.equal(out.verdict, 'CAUTION');
    assert.equal(out.reasons[0].id, 'zone-no-data');
    assert.match(out.reasons[0].text, /not the same as clear/);
  }
  for (const zoneStatus of ['none', 'near', 'inside'])
    assert.equal(
      assessBriefing({ now: NOW, altitudeM: 120, ...calm, zones: [], zoneStatus }).verdict,
      'GO',
    );
});

test('missing zone data does not soften a NO-GO', () => {
  const out = assessBriefing({
    now: NOW,
    altitudeM: 120,
    ...calm,
    weather: { ...calm.weather, windKt: 40 },
    zones: [],
    zoneStatus: 'unavailable',
  });
  assert.equal(out.verdict, 'NO-GO');
  assert.equal(out.conditionsOnly, null);
});

const html = (rows, extra, lat = 32.1, lon = 34.8) => {
  const info = zoneInfoAround(rows, lat, lon);
  const out = assessBriefing({
    now: NOW,
    altitudeM: 120,
    ...calm,
    ...extra,
    zones: info.zones,
    zoneStatus: info.status,
  });
  return renderBriefing(out, {
    place: 'Spot',
    lat,
    lon,
    zoneHeadlineHtml: zoneHeadlineHtml(info, 120),
  });
};

test('the card shows the zone NO-GO with the conditions verdict under it', () => {
  const out = html([restricted]);
  assert.match(out, /data-verdict="NO-GO"/);
  assert.ok(out.includes(pinnedText('NO-GO', 'Spot')));
  assert.match(out, /conditions set by the authority/);
  const line = 'Conditions alone, not counting the zone: GO. This is not permission to fly here.';
  assert.ok(out.indexOf(line) > out.indexOf('<p class="zone-headline'));
  assert.match(out, /Consult NOTAM/);
  assert.doesNotMatch(html([orange]), /Conditions alone/);
});

test('an official area outside the coverage keeps its line and wording under the pill', () => {
  const offshore = row({
    name: 'Restricted area LLR02 (AIP Israel)',
    polygons: [[[[33.9, 31.4], [34.2, 31.4], [34.2, 31.9], [33.9, 31.9], [33.9, 31.4]]]],
  });
  const out = html([offshore], {}, 31.6, 34.0);
  assert.match(out, /class="zone-headline official"/);
  assert.match(out, /Conditions alone, not counting the zone/);
});

test('"how this is decided" states the zone rules', () => {
  const out = html([]);
  assert.match(out, /zone data is unavailable or does not cover the spot/);
  assert.match(out, /conditions alone shown under it/);
  assert.match(out, /clearly below a floor given above ground level/);
});

test('the new lines have Hebrew wording', async (t) => {
  await setLocale('he');
  t.after(() => setLocale('en'));
  const inside = html([restricted]);
  assert.match(inside, /לפי התנאים בלבד, בלי להתחשב באזור/);
  assert.match(inside, /לפי התנאים בלבד מוצגת|ההערכה לפי התנאים בלבד/);
  assert.match(inside, /מהגבול התחתון של האזור/);
  assert.match(inside, /Consult NOTAM/);
  for (const zoneStatus of ['unavailable', 'no-data']) {
    const out = assessBriefing({ now: NOW, altitudeM: 120, ...calm, zones: [], zoneStatus });
    assert.doesNotMatch(out.reasons[0].text, /[a-z]{4}/i);
  }
});
