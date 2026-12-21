import assert from 'node:assert/strict';
import test from 'node:test';
import { smallCellsNear } from '../../../server/providers/gnssSmallHexes.js';
import { REGION_BBOX } from '../../../src/config/region.js';
import { CONTROL_BBOX } from '../regions.mjs';
import { mainBriefTier, mainMapTier } from './levels.mjs';
import { smallHexDay, tallyHexDay } from './smallHexDay.mjs';

const day = '2023-10-16';
const DAY_START = Date.parse(`${day}T00:00:00Z`) / 1000;
const report = (icao, t, degraded, lat = 32, lon = 34.9) => ({
  icao,
  t,
  lat,
  lon,
  altFt: 30000,
  type: 'adsb_icao',
  version: 2,
  nic: degraded ? 0 : 8,
  nacp: degraded ? 0 : 10,
});
let batch = 0;
/** `n` aircraft at one time, the first `bad` degraded; ids are six hex digits. */
const crowd = (n, bad, t, at = {}) => {
  batch += 1;
  const prefix = batch.toString(16).padStart(3, '0');
  return Array.from({ length: n }, (_, i) =>
    report(`${prefix}${i.toString(16).padStart(3, '0')}`, t, i < bad, at.lat, at.lon),
  );
};

test('smallCellsNear keeps the map region by default and takes another region', () => {
  const alps = { lat: 48, lon: 11 };
  assert.deepEqual(smallCellsNear(alps), []);
  assert.ok(smallCellsNear(alps, CONTROL_BBOX).length > 0);
  assert.deepEqual(smallCellsNear({ lat: 32, lon: 34.9 }, REGION_BBOX), smallCellsNear({ lat: 32, lon: 34.9 }));
});

test('mainMapTier follows the map: recent flag needed, tier by 24 h share', () => {
  assert.equal(mainMapTier({ aircraft: 100, degraded: 50, flaggedAgoMs: null }), 0);
  assert.equal(mainMapTier({ aircraft: 100, degraded: 50, flaggedAgoMs: 4 * 3600_000 }), 0);
  assert.equal(mainMapTier({ aircraft: 100, degraded: 5, flaggedAgoMs: 0 }), 1);
  assert.equal(mainMapTier({ aircraft: 100, degraded: 15, flaggedAgoMs: 0 }), 2);
  assert.equal(mainMapTier({ aircraft: 100, degraded: 30, flaggedAgoMs: 0 }), 3);
});

test('mainBriefTier reads the server recent level', () => {
  assert.equal(mainBriefTier({ recentLevel: null }), 0);
  assert.equal(mainBriefTier({ recentLevel: 'medium' }), 2);
  assert.equal(mainBriefTier({ recentLevel: 'high' }), 3);
});

test('a clean day is tested and never flagged', () => {
  const rows = crowd(20, 0, DAY_START + 7 * 3600);
  const t = tallyHexDay(smallHexDay(rows, { day, bbox: REGION_BBOX }));
  assert.ok(t.tested > 0);
  assert.deepEqual(t.flagged, [0, 0, 0, 0]);
});

test('one degraded aircraft is discounted; four of ten flag the hexes high', () => {
  const one = tallyHexDay(smallHexDay(crowd(10, 1, DAY_START + 7 * 3600), { day, bbox: REGION_BBOX }));
  assert.equal(one.flagged[1], 0);
  const three = tallyHexDay(smallHexDay(crowd(10, 4, DAY_START + 7 * 3600), { day, bbox: REGION_BBOX }));
  assert.equal(three.flagged[3], three.tested);
  assert.ok(three.hexHours.flagged[1] > 0);
});

test('fewer than five aircraft is not tested', () => {
  const t = tallyHexDay(smallHexDay(crowd(4, 4, DAY_START + 7 * 3600), { day, bbox: REGION_BBOX }));
  assert.equal(t.tested, 0);
});

test('a flag inside an hour that fades by the hour end counts at a read only', () => {
  // 07:02: 10 aircraft, 2 degraded -> 10% after the discount: flagged.
  // 07:30: 90 more clean aircraft in the same hour -> 1%: the hour is no longer flagged.
  const rows = [...crowd(10, 2, DAY_START + 7 * 3600 + 100), ...crowd(90, 0, DAY_START + 7 * 3600 + 1790)];
  const t = tallyHexDay(smallHexDay(rows, { day, bbox: REGION_BBOX }));
  assert.equal(t.flagged[1], t.tested);
  assert.equal(t.flaggedAtHourEnd[1], 0);
});

test('the control region is measured with its own box', () => {
  const rows = crowd(10, 3, DAY_START + 7 * 3600, { lat: 48, lon: 11 });
  const t = tallyHexDay(smallHexDay(rows, { day, bbox: CONTROL_BBOX }));
  assert.ok(t.tested > 0);
  assert.equal(t.flagged[1], t.tested);
});
