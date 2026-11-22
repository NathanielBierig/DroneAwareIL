import assert from 'node:assert/strict';
import test from 'node:test';
import { openStore } from '../lib/store.mjs';
import { evaluate } from './evaluate.mjs';

const T0 = 1697414400;
let n = 0;

/** `total` aircraft in the cell around (lat, lon); `bad` of them degraded. */
function cell(lat, lon, total, bad, t = T0 + 100) {
  return Array.from({ length: total }, (_, i) => ({
    icao: `ac${n++}`,
    t,
    lat,
    lon,
    altFt: 3000,
    type: 'adsb_icao',
    version: 2,
    nic: i < bad ? 0 : 8,
    nacp: i < bad ? 0 : 9,
  }));
}

const table = {
  events: [
    {
      id: 'tlv',
      label: 'positive event',
      kind: 'positive',
      region: 'israel',
      days: ['2023-10-16'],
      source: { name: 'a source name', url: 'https://x', accessed: '2026-11-22' },
      confidence: 'a stated confidence',
    },
    {
      id: 'jt',
      label: 'controlled test',
      kind: 'controlled-test',
      region: 'andoya',
      testDays: ['2023-09-19'],
      baselineDays: ['2023-09-14'],
      postDays: ['2023-09-26'],
      source: { name: 'a source name', url: 'https://x', accessed: '2026-11-22' },
      confidence: 'a stated confidence',
    },
  ],
};

function fixtureStore() {
  const store = openStore(':memory:');
  // Israel, event day: 4 tested cells, 2 flagged (30% and 20%), one clean, one with a single bad (discounted to 0%).
  store.addDay('2023-10-16', [
    ...cell(31, 34, 10, 4),
    ...cell(32, 35, 10, 3),
    ...cell(33, 36, 10, 0),
    ...cell(30, 35, 10, 1),
    ...cell(31, 36, 4, 4), // under 10 aircraft: not tested
    // control the same day: 2 tested cells, none flagged
    ...cell(48, 8, 10, 0),
    ...cell(49, 10, 10, 1),
  ]);
  // Andøya: test day 1 of 2 tested cells flagged; baseline 0 of 2; post 0 of 2.
  const t = (d) => T0 + (Date.parse(`${d}T00:00:00Z`) / 1000 - T0) + 100;
  store.addDay('2023-09-19', [...cell(69, 16, 10, 5, t('2023-09-19')), ...cell(68, 14, 10, 0, t('2023-09-19'))]);
  store.addDay('2023-09-14', [...cell(69, 16, 10, 0, t('2023-09-14')), ...cell(68, 14, 10, 0, t('2023-09-14'))]);
  store.addDay('2023-09-26', [...cell(69, 16, 10, 0, t('2023-09-26')), ...cell(68, 14, 10, 1, t('2023-09-26'))]);
  return store;
}

test('recall: tested and flagged Israel cell-days on the event day', () => {
  const r = evaluate({ store: fixtureStore(), table });
  const e = r.positives.find((x) => x.id === 'tlv');
  assert.equal(e.tested, 4);
  assert.equal(e.flagged, 2);
  assert.equal(e.rate.p, 0.5);
});

test('pooled recall equals the positive events combined', () => {
  const r = evaluate({ store: fixtureStore(), table });
  assert.equal(r.recall.tested, 4);
  assert.equal(r.recall.flagged, 2);
});

test('false positive rate: control region cell-days flagged', () => {
  const r = evaluate({ store: fixtureStore(), table });
  assert.equal(r.control.tested, 2);
  assert.equal(r.control.flagged, 0);
  assert.equal(r.control.rate.p, 0);
  assert.ok(r.control.rate.high > 0, 'a zero count still has an upper bound');
});

test('the controlled test compares test days with baseline and post', () => {
  const r = evaluate({ store: fixtureStore(), table });
  const j = r.controlled.find((x) => x.id === 'jt');
  assert.equal(j.test.tested, 2);
  assert.equal(j.test.flagged, 1);
  assert.equal(j.baseline.flagged, 0);
  assert.equal(j.post.flagged, 0);
  assert.equal(j.testVsBaseline.diff, 0.5);
  assert.equal(j.testVsPost.diff, 0.5);
});

test('days missing from the store are reported, not silently skipped', () => {
  const store = openStore(':memory:');
  store.addDay('2023-10-16', cell(31, 34, 10, 4));
  const r = evaluate({ store, table });
  const j = r.controlled.find((x) => x.id === 'jt');
  assert.deepEqual(j.missingDays.sort(), ['2023-09-14', '2023-09-19', '2023-09-26']);
  assert.equal(j.test.tested, 0);
  assert.ok(Number.isNaN(j.testVsBaseline.diff));
});

test('precision in this sample counts flagged positives against all flagged', () => {
  const r = evaluate({ store: fixtureStore(), table });
  // 2 flagged in positives, 0 flagged in control.
  assert.equal(r.precisionInSample.flagged, 2);
  assert.equal(r.precisionInSample.p, 1);
  assert.match(r.precisionInSample.caveat, /prevalence/i);
});

test('the threshold and minimum are parameters and are reported', () => {
  const r = evaluate({ store: fixtureStore(), table, thresholdPercent: 25, minAircraft: 10 });
  assert.equal(r.params.thresholdPercent, 25);
  assert.equal(r.positives[0].flagged, 1); // only the 30% cell
});

test('a smaller minimum tests more cells', () => {
  const r = evaluate({ store: fixtureStore(), table, minAircraft: 4 });
  assert.equal(r.positives[0].tested, 5);
});

test('excludeDays removes those days from every tally without calling them missing', () => {
  const r = evaluate({
    store: fixtureStore(),
    table,
    excludeDays: ['2023-09-19'],
  });
  const j = r.controlled.find((x) => x.id === 'jt');
  assert.equal(j.test.tested, 0);
  assert.equal(j.test.flagged, 0);
  assert.ok(!j.missingDays.includes('2023-09-19'));
  assert.deepEqual(r.excludeDays, ['2023-09-19']);
});

test('excluding the event day empties its positive tally', () => {
  const r = evaluate({
    store: fixtureStore(),
    table,
    excludeDays: ['2023-10-16'],
  });
  assert.equal(r.positives[0].tested, 0);
  assert.equal(r.control.tested, 0);
});

test('by default nothing is excluded', () => {
  assert.deepEqual(evaluate({ store: fixtureStore(), table }).excludeDays, []);
});

test('Israel on days outside the documented events is tallied apart, never as a control', () => {
  const store = openStore(':memory:');
  const day = '2023-09-15';
  const at = Date.parse(`${day}T00:00:00Z`) / 1000 + 100;
  store.addDay('2023-10-16', cell(31, 34, 10, 4));
  store.addDay(day, [...cell(31, 34, 10, 4, at), ...cell(32, 35, 10, 0, at)]);
  const r = evaluate({ store, table });
  const o = r.otherDays.find((x) => x.region === 'israel');
  assert.deepEqual(o.days, [day], 'the event day is not counted here');
  assert.equal(o.tested, 2);
  assert.equal(o.flagged, 1);
  assert.equal(r.control.tested, 0, 'it never feeds the control');
  assert.equal(r.recall.tested, 1, 'it never feeds recall');
});
