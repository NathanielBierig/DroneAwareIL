import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readEquipment, readGpsSignals } from './crinex.js';
import { receiverFrame, satelliteHeights } from './orbit.js';
import { learnNormal, weakMinutes } from './signal.js';
import { RECEIVERS, dayOfYear } from './stations.js';

const fixture = (name) =>
  fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'latin1');

// Expected values: the same excerpts unpacked with the official Hatanaka tool.
test('CRINEX 1: follows the differences past a "logging restarted" record', () => {
  const epochs = readGpsSignals(fixture('ramo-crinex1.txt'));
  assert.equal(epochs.length, 3);
  assert.equal(
    new Date(epochs[2].at).toISOString(),
    '2026-11-26T09:13:30.000Z',
  );
  assert.equal(
    epochs.reduce((n, { signals }) => n + signals.size, 0),
    33,
  );
  assert.equal(epochs[2].signals.get('G09'), 33.5);
  assert.equal(epochs[2].signals.get('G30'), 48.75);
});

test('CRINEX 3: reads GPS only, among other satellite systems', () => {
  const text = fixture('bshm-crinex3.txt');
  const epochs = readGpsSignals(text);
  assert.equal(epochs.length, 3);
  assert.equal(epochs[2].signals.size, 9);
  assert.equal(epochs[2].signals.get('G02'), 49.844);
  assert.equal(readEquipment(text), 'SEPT POLARX5 | TRM59800.00 SCIS');
});

test('a file that is not CRINEX is refused', () => {
  assert.throws(() => readGpsSignals('<html>'), /not_crinex/);
});

test('a satellite straight above a receiver stands at 90 degrees', () => {
  const at = Date.UTC(2026, 0, 4); // a GPS week starts: toe 0
  const orbit = {
    ...Object.fromEntries(
      'crs deltaN m0 cuc e cus toe cic omega0 cis i0 crc omega omegaDot iDot'
        .split(' ')
        .map((key) => [key, 0]),
    ),
    sqrtA: 5153.7,
    at: (at - Date.UTC(1980, 0, 6)) / 1000,
    healthy: true,
  };
  const heights = (extra, lon) =>
    satelliteHeights(
      new Map([['G01', [{ ...orbit, ...extra }]]]),
      receiverFrame({ lat: 0, lon }),
      at,
    ).get('G01');
  assert.ok(heights({}, 0) > 89.99);
  assert.ok(heights({}, 180) < 0);
  assert.equal(heights({ healthy: false }, 0), undefined);
  assert.equal(heights({ at: orbit.at - 5 * 3600 }, 0), undefined);
});

const HOUR = 3_600_000;
const sky = (value) => [20, 30, 40, 50, 60, 70].map((h) => [h, value]);
const hourOf = (hour, value, epochs = 120) =>
  Array.from({ length: epochs }, (_, i) => ({
    at: hour * HOUR + i * 30_000,
    sky: value(i),
  }));

test('an hour is weak from five minutes on, and thin data is no data', () => {
  const normal = learnNormal(hourOf(0, () => sky(45)));
  const hours = weakMinutes(
    [
      ...hourOf(0, () => sky(45)),
      ...hourOf(1, (i) => sky(i < 20 ? 42 : 45)),
      ...hourOf(2, (i) => sky(i < 9 ? 42 : 45)),
      ...hourOf(3, () => sky(0)), // awake, but hears no satellite
      ...hourOf(4, () => sky(42), 59),
      // One satellite down is not most of them.
      ...hourOf(5, () => [[20, 20], ...sky(45).slice(1)]),
    ],
    normal,
    0,
  );
  assert.deepEqual(hours.slice(0, 7), [0, 10, 0, 60, null, 0, null]);
});

test('archive names count the days of the year', () => {
  assert.deepEqual(dayOfYear('2026-12-28'), { year: 2026, day: '362' });
  const { year, day } = dayOfYear('2027-01-01');
  assert.equal(
    RECEIVERS.find(({ id }) => id === 'RAMO').file(year, day),
    'ramo0010.27d.gz',
  );
});
