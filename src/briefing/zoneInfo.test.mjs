import assert from 'node:assert/strict';
import test from 'node:test';
import {
  inZoneDataCoverage,
  pointInRing,
  zoneInfoAround,
  zoneSectionHtml,
} from './zoneInfo.js';

// A 0.2 degree square around Tel Aviv (lon 34.7 to 34.9, lat 32.0 to 32.2).
const square = [
  [34.7, 32.0],
  [34.9, 32.0],
  [34.9, 32.2],
  [34.7, 32.2],
  [34.7, 32.0],
];
const row = (over = {}) => ({
  stableId: 'z1',
  name: 'BEN GURION CTR',
  typeCode: 'U',
  category: 'control',
  lowerAltitude: 'SFC',
  upperAltitude: '2,000 ft MSL',
  agency: 'Source: OpenAIP (CC BY-NC 4.0), community data, not an official restriction. As of 2026-11-23.',
  polygons: [[square]],
  ...over,
});

test('pointInRing: inside, outside and on a corner area', () => {
  assert.equal(pointInRing(32.1, 34.8, square), true);
  assert.equal(pointInRing(32.3, 34.8, square), false);
  assert.equal(pointInRing(32.1, 35.5, square), false);
});

test('zone data covers Israel and nothing beyond it', () => {
  assert.equal(inZoneDataCoverage(32.0853, 34.7818), true, 'Tel Aviv');
  assert.equal(inZoneDataCoverage(31.7683, 35.2137), true, 'Jerusalem');
  assert.equal(inZoneDataCoverage(29.5577, 34.9519), true, 'Eilat');
  assert.equal(inZoneDataCoverage(33.8938, 35.5018), false, 'Beirut');
  assert.equal(inZoneDataCoverage(33.5138, 36.2765), false, 'Damascus');
  assert.equal(inZoneDataCoverage(31.9454, 35.9284), false, 'Amman');
  assert.equal(inZoneDataCoverage(30.0444, 31.2357), false, 'Cairo');
  assert.equal(inZoneDataCoverage(34.0, 34.0), false, 'open sea, far off');
});

test('outside Israel the answer is no data, never clear', () => {
  const info = zoneInfoAround([row()], 33.8938, 35.5018, { asOf: '2026-11-23' });
  assert.equal(info.status, 'no-data');
  assert.deepEqual(info.zones, []);
  assert.match(zoneSectionHtml(info), /no zone data/i);
  assert.doesNotMatch(zoneSectionHtml(info), /\bclear\b(?! )|all clear/i);
});

test('a spot inside a zone lists it with altitude limits and source', () => {
  const info = zoneInfoAround([row()], 32.1, 34.8, { asOf: '2026-11-23' });
  assert.equal(info.status, 'inside');
  assert.equal(info.zones.length, 1);
  assert.equal(info.zones[0].name, 'BEN GURION CTR');
  const html = zoneSectionHtml(info);
  assert.match(html, /BEN GURION CTR/);
  assert.match(html, /SFC to 2,000 ft MSL/);
  assert.match(html, /OpenAIP/);
  assert.match(html, /2026-11-23/);
  assert.match(html, /not an official restriction|unconfirmed/i);
});

test('a spot just outside a zone is "near", within the distance given', () => {
  // 0.01 degrees of latitude is about 1.1 km north of the square.
  const near = zoneInfoAround([row()], 32.21, 34.86, { asOf: '2026-11-23' });
  assert.equal(near.status, 'near');
  const far = zoneInfoAround([row()], 32.4, 35.0, { asOf: '2026-11-23' });
  assert.equal(far.status, 'none');
});

test('none drawn here is said as incomplete data, never as clear', () => {
  const info = zoneInfoAround([row()], 31.5, 34.9, { asOf: '2026-11-23' });
  assert.equal(info.status, 'none');
  const html = zoneSectionHtml(info);
  assert.match(html, /no zone drawn/i);
  assert.match(html, /not the same as clear/i);
});

test('missing zone data reads as unavailable, not as none', () => {
  const info = zoneInfoAround(null, 32.1, 34.8, { asOf: null });
  assert.equal(info.status, 'unavailable');
  assert.match(zoneSectionHtml(info), /unavailable/i);
});

test('zone text is HTML-escaped', () => {
  const info = zoneInfoAround([row({ name: '<b>x</b>' })], 32.1, 34.8, {
    asOf: '2026-11-23',
  });
  assert.doesNotMatch(zoneSectionHtml(info), /<b>x<\/b>/);
});

test('inside zones list before near ones, small before large', () => {
  const big = row({ stableId: 'big', name: 'BIG', polygons: [[[[34.0, 31.0], [35.5, 31.0], [35.5, 33.0], [34.0, 33.0], [34.0, 31.0]]]] });
  const info = zoneInfoAround([big, row()], 32.1, 34.8, { asOf: '2026-11-23' });
  assert.deepEqual(info.zones.map((z) => z.name), ['BEN GURION CTR', 'BIG']);
});

test('outside Israel, zones the map still draws are listed, under the no-data framing', () => {
  // The map draws airport buffers beyond Israel (for example Taba, Port Said).
  const taba = row({
    stableId: 'ourairports:HETB',
    name: 'Taba International Airport (HETB) airport buffer',
    category: 'airport',
    lowerAltitude: null,
    upperAltitude: null,
    agency: 'Source: OurAirports (public domain). Indicative 5 km airport buffer, not an official restriction. As of 2026-11-23.',
    polygons: [[[[31.2, 30.0], [31.3, 30.0], [31.3, 30.1], [31.2, 30.1], [31.2, 30.0]]]],
  });
  const info = zoneInfoAround([taba], 30.05, 31.25, { asOf: '2026-11-23' });
  assert.equal(info.status, 'no-data', 'still no data, never clear');
  assert.equal(info.zones.length, 1);
  const html = zoneSectionHtml(info);
  assert.match(html, /No zone data for this area/);
  assert.match(html, /Taba International Airport/);
  assert.match(html, /nothing is known about other restrictions/i);
  assert.doesNotMatch(html, /not the same as clear/i);
});

test('outside Israel with nothing drawn, only the no-data text shows', () => {
  const info = zoneInfoAround([row()], 33.8938, 35.5018, { asOf: '2026-11-23' });
  assert.deepEqual(info.zones, []);
  assert.doesNotMatch(zoneSectionHtml(info), /zone-list/);
});

test('coverage follows Natural Earth: Israel, Gaza and the West Bank are one core area', () => {
  assert.equal(inZoneDataCoverage(31.5, 34.45), true, 'Gaza');
  assert.equal(inZoneDataCoverage(31.9, 35.2), true, 'Ramallah');
  assert.equal(inZoneDataCoverage(31.253, 34.7915), true, "Be'er Sheva");
  assert.equal(inZoneDataCoverage(33.0, 35.8), true, 'Golan');
  assert.equal(inZoneDataCoverage(32.7959, 35.5312), true, 'Tiberias');
});

test('in the West Bank, OpenAIP restricted zones are listed without claiming only airport buffers are drawn', () => {
  const restricted = row({
    stableId: 'openaip:r1',
    name: 'Restricted area (OpenAIP)',
    typeCode: 'C',
    category: 'restricted',
    polygons: [[[[35.1, 31.8], [35.3, 31.8], [35.3, 32.0], [35.1, 32.0], [35.1, 31.8]]]],
  });
  const info = zoneInfoAround([restricted], 31.9, 35.2, { asOf: '2026-11-23' });
  assert.equal(info.status, 'inside', 'covered now, zone listed as a normal result');
  assert.equal(info.zones.length, 1);
  const html = zoneSectionHtml(info);
  assert.match(html, /Restricted area/);
  assert.doesNotMatch(html, /airport buffers/i);
  assert.doesNotMatch(html, /covers Israel only/i);
  // One core area: no separate lower-tier banner. The zone's own source line
  // (community data, unconfirmed) carries the data-quality caveat.
  assert.doesNotMatch(html, /partial and community-only/i);
  assert.match(html, /Official restriction/);
  assert.doesNotMatch(html, /Unconfirmed/);
});

test('Gaza with no zone drawn: the same "not the same as clear" wording as Israel', () => {
  const gaza = zoneSectionHtml(zoneInfoAround([row()], 31.5, 34.45, { asOf: '2026-11-24' }));
  const telAviv = zoneSectionHtml(zoneInfoAround([row()], 31.5, 34.9, { asOf: '2026-11-24' }));
  assert.equal(zoneInfoAround([row()], 31.5, 34.45).status, 'none');
  assert.match(gaza, /not the same as clear/i);
  assert.doesNotMatch(gaza, /partial/i);
  assert.equal(gaza, telAviv, 'no special tier text for Gaza');
});

test('the core area has no partial flag; outside it stays no-data, never clear', () => {
  assert.equal('partial' in zoneInfoAround([row()], 32.0, 34.8), false, 'Tel Aviv');
  const beirut = zoneInfoAround([row()], 33.8938, 35.5018);
  assert.equal(beirut.status, 'no-data');
  assert.equal('partial' in beirut, false);
});

test('the no-data text names the core area (Israel, Gaza and the West Bank), not Israel only', () => {
  const html = zoneSectionHtml(zoneInfoAround([row()], 33.8938, 35.5018));
  assert.match(html, /Israel, Gaza and the West Bank/);
  assert.doesNotMatch(html, /covers Israel only|complete only for Israel/i);
});

test('only airport buffers listed: the airport wording is kept', () => {
  const buffer = row({
    category: 'airport',
    name: 'Taba (HETB) airport buffer',
    polygons: [[[[31.2, 30.0], [31.3, 30.0], [31.3, 30.1], [31.2, 30.1], [31.2, 30.0]]]],
  });
  const html = zoneSectionHtml(zoneInfoAround([buffer], 30.05, 31.25, { asOf: '2026-11-23' }));
  assert.match(html, /indicative airport buffers/i);
});

test('a listed zone says in plain words what it is and where it comes from', () => {
  const official = row({ name: 'Prohibited area LLP19 (AIP Israel)', typeCode: 'C', category: 'restricted', lowerAltitude: 'SFC', upperAltitude: 'FL999', agency: 'Source: AIP Israel ENR 5.1' });
  const html = zoneSectionHtml(zoneInfoAround([official], 32.1, 34.8));
  assert.match(html, /flying here is not allowed/);
  assert.match(html, /SFC = ground level/);
  assert.match(html, /FL999 = no practical upper limit/);
  assert.match(html, /Where this comes from: AIP Israel ENR 5\.1/);
  const community = zoneSectionHtml(zoneInfoAround([row()], 32.1, 34.8));
  assert.match(community, /not an official source/);
});

test('an official AIP area at sea is not called community data (issue 6)', () => {
  // LLR01 lies off Haifa, outside the land coverage area.
  const llr01 = row({
    stableId: 'aip:LLR01',
    name: 'Restricted area LLR01 (AIP Israel)',
    typeCode: 'C',
    category: 'restricted',
    agency: 'Source: AIP Israel ENR 5.1, Civil Aviation Authority of Israel, AIRAC AMDT 002/2026, effective 2026-11-26. This is a snapshot of that one edition. The most up-to-date information is in the official AIP at https://www.gov.il/en/pages/electronic-aip . Consult NOTAM.',
    polygons: [[[[34.4, 32.7], [34.7, 32.7], [34.7, 32.9], [34.4, 32.9], [34.4, 32.7]]]],
  });
  const info = zoneInfoAround([llr01], 32.8, 34.58);
  assert.equal(info.status, 'no-data', 'still no data, never clear');
  const html = zoneSectionHtml(info);
  assert.doesNotMatch(html, /Some community zones are drawn here/);
  assert.match(html, /official AIP area/i);
  assert.match(html, /nothing is known about other restrictions/i);
  assert.match(html, /Restricted area LLR01/);
  assert.match(html, /Official restriction/);
  assert.match(html, /snapshot/);
  assert.match(html, /https:\/\/www\.gov\.il\/en\/pages\/electronic-aip/);
  assert.match(html, /Consult NOTAM/);
});

test('the headline names only the strictest zone you are inside', async () => {
  // UX review 2026-12-13 (owner): put the strictest zone right under the
  // verdict and do not mention the others there; the fold below lists all.
  const { zoneHeadlineHtml } = await import('./zoneInfo.js');
  const info = {
    status: 'inside',
    asOf: '2026-12-01',
    zones: [
      { name: 'BEN GURION CTR', category: 'control', typeCode: 'D', inside: true, source: 'OpenAIP' },
      { name: 'Restricted area LLR1', category: 'restricted', typeCode: 'C', inside: true, source: 'AIP Israel ENR 5.1' },
      { name: 'Prohibited area LLP1', category: 'restricted', typeCode: 'C', inside: false, distanceM: 900, source: 'AIP Israel ENR 5.1' },
    ],
  };
  const html = zoneHeadlineHtml(info);
  assert.match(html, /Restricted area LLR1/);
  assert.match(html, /class="zone-headline official"/);
  assert.match(html, /Consult NOTAM/);
  assert.doesNotMatch(html, /BEN GURION/);
  assert.doesNotMatch(html, /LLP1/);
});

test('a prohibited area beats a restricted one, and an unconfirmed zone draws orange', async () => {
  const { zoneHeadlineHtml } = await import('./zoneInfo.js');
  const both = {
    status: 'inside',
    zones: [
      { name: 'Restricted area LLR1', typeCode: 'C', inside: true },
      { name: 'Prohibited area LLP1', typeCode: 'C', inside: true },
    ],
  };
  assert.match(zoneHeadlineHtml(both), /Prohibited area LLP1/);
  const community = {
    status: 'inside',
    zones: [{ name: 'Some CTR', category: 'control', typeCode: 'D', inside: true }],
  };
  assert.match(zoneHeadlineHtml(community), /class="zone-headline unconfirmed"/);
  for (const status of ['none', 'near', 'no-data', 'unavailable'])
    assert.equal(zoneHeadlineHtml({ status, zones: [] }), '');
});

test('a zone of type P counts as official in the headline, as on the map', async () => {
  const { zoneHeadlineHtml } = await import('./zoneInfo.js');
  const html = zoneHeadlineHtml({
    status: 'inside',
    zones: [{ name: 'Prohibited area LLP2', typeCode: 'P', inside: true }],
  });
  assert.match(html, /class="zone-headline official"/);
});

test('an official headline carries the AIP wording the CAA asked for', async () => {
  const { zoneHeadlineHtml } = await import('./zoneInfo.js');
  const html = zoneHeadlineHtml({
    status: 'inside',
    zones: [{ name: 'Restricted area LLR1', typeCode: 'C', inside: true,
      source: 'Source: AIP Israel ENR 5.1, Civil Aviation Authority of Israel, AIRAC AMDT 002/2026, effective 2026-11-26. This is a snapshot of that one edition. The most up-to-date information is in the official AIP at https://www.gov.il/en/pages/electronic-aip . Consult NOTAM.' }],
  });
  assert.match(html, /AIRAC AMDT 002\/2026/);
  assert.match(html, /snapshot/);
  assert.match(html, /https:\/\/www\.gov\.il\/en\/pages\/electronic-aip/);
  assert.match(html, /Consult NOTAM/);
});

const AIP_SOURCE =
  'Source: AIP Israel ENR 5.1, Civil Aviation Authority of Israel, AIRAC AMDT 002/2026, effective 2026-11-26. This is a snapshot of that one edition. The most up-to-date information is in the official AIP at https://www.gov.il/en/pages/electronic-aip . Consult NOTAM.';
const NEWER = /A newer AIP edition may be out\. Check the official AIP\. https:\/\/www\.gov\.il\/en\/pages\/electronic-aip/;
// The notice comes from the recorded AIP check (src/data/zones/aip-status.json,
// issue 54): it shows once that check is over 45 days old.
const { AIP_STATUS } = await import('../data/zones/aipEdition.js');
// A zone on the shipped edition, whatever it is by then.
const SHIPPED_SOURCE = AIP_SOURCE.replace('AIRAC AMDT 002/2026', AIP_STATUS.edition.amendment).replace('2026-11-26', AIP_STATUS.edition.effectiveDate);
const afterCheck = (days) => Date.parse(`${AIP_STATUS.lastCheck}T00:00:00Z`) + days * 86_400_000;

test('when the AIP check is stuck, official cards and the headline add the newer-edition line (issues 52, 54)', async () => {
  const { zoneHeadlineHtml } = await import('./zoneInfo.js');
  const info = {
    status: 'inside',
    zones: [{ name: 'Restricted area LLR1', typeCode: 'C', inside: true, distanceM: 0, source: SHIPPED_SOURCE }],
  };
  const before = afterCheck(30);
  const after = afterCheck(46);
  assert.doesNotMatch(zoneHeadlineHtml(info, undefined, { now: before }), NEWER);
  assert.doesNotMatch(zoneSectionHtml(info, { now: before }), NEWER);
  const headline = zoneHeadlineHtml(info, undefined, { now: after });
  const section = zoneSectionHtml(info, { now: after });
  for (const html of [headline, section]) {
    assert.match(html, NEWER);
    // The CAA wording stays whole next to it.
    assert.ok(html.includes(AIP_STATUS.edition.amendment));
    assert.match(html, /snapshot/);
    assert.match(html, /Consult NOTAM/);
  }
});

test('the newer-edition line is never added to a community zone', async () => {
  const { zoneHeadlineHtml } = await import('./zoneInfo.js');
  const info = {
    status: 'inside',
    zones: [{ name: 'Some CTR', category: 'control', typeCode: 'D', inside: true, distanceM: 0,
      source: 'Source: OpenAIP (CC BY-NC 4.0), community data. Not in AIP Israel ENR 5.1 (edition effective 2026-11-26).' }],
  };
  const later = Date.parse('2027-06-01T00:00:00Z');
  assert.doesNotMatch(zoneHeadlineHtml(info, undefined, { now: later }), /newer AIP edition/);
  assert.doesNotMatch(zoneSectionHtml(info, { now: later }), /newer AIP edition/);
});

test('the newer-edition line is in Hebrew on a Hebrew page, link kept', async () => {
  const { setLocale } = await import('../i18n/index.js');
  await setLocale('he');
  try {
    const html = zoneSectionHtml(
      { status: 'inside', zones: [{ name: 'Restricted area LLR1', typeCode: 'C', inside: true, distanceM: 0, source: SHIPPED_SOURCE }] },
      { now: afterCheck(46) },
    );
    assert.match(html, /ייתכן שיצאה מהדורה חדשה יותר של ה-AIP/);
    assert.match(html, /https:\/\/www\.gov\.il\/en\/pages\/electronic-aip/);
  } finally {
    await setLocale('en');
  }
});

test('Hebrew: an official zone reads as a Hebrew label with its ID, the English name in the source line (issue 75)', async () => {
  const { zoneHeadlineHtml, zoneReasons } = await import('./zoneInfo.js');
  const { setLocale } = await import('../i18n/index.js');
  const name = 'Prohibited area LLP13 (AIP Israel)';
  const zones = [{ name, typeCode: 'C', inside: true, distanceM: 0, source: SHIPPED_SOURCE }];
  const info = { status: 'inside', zones };
  const plain = (text) => text.replace(/[\u2068\u2069]/g, '');
  const published = `${name} · ${SHIPPED_SOURCE.replace('Source: ', '')}`;
  assert.ok(zoneHeadlineHtml(info).includes(`<strong dir="auto">${name}</strong>`));
  await setLocale('he');
  try {
    const [reason] = zoneReasons(zones, 50);
    for (const html of [zoneHeadlineHtml(info), zoneSectionHtml(info)]) {
      assert.ok(plain(html).includes('<strong dir="auto">אזור אסור LLP13</strong>'));
      assert.ok(plain(html).includes(published));
    }
    assert.match(plain(reason.text), /אזור אסור LLP13/);
    assert.doesNotMatch(reason.text, /Prohibited/);
    assert.equal(plain(reason.evidence), published);
  } finally {
    await setLocale('en');
  }
});
