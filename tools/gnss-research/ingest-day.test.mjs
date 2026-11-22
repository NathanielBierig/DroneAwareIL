import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { dayStartEpoch, ingestDay } from './ingest-day.mjs';
import { openStore } from './lib/store.mjs';

const DAY = '2023-10-16';
const BASE = 1697414400;

const point = (offset, { lat = 32, lon = 35, detail } = {}) => [
  offset,
  lat,
  lon,
  3000,
  400,
  90,
  0,
  0,
  detail === undefined
    ? { type: 'adsb_icao', nic: 8, nac_p: 9, version: 2 }
    : detail,
  'adsb_icao',
  null,
  null,
  null,
  null,
];

function fixture(files) {
  const dir = mkdtempSync(join(tmpdir(), 'gnss-ingest-'));
  const traces = join(dir, 'traces');
  for (const [path, content] of Object.entries(files)) {
    const full = join(traces, path);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
  }
  return { dir, traces };
}

const trace = (icao, points, timestamp = BASE) =>
  JSON.stringify({ icao, timestamp, trace: points });

test('dayStartEpoch is midnight UTC', () => {
  assert.equal(dayStartEpoch(DAY), BASE);
});

test('dayStartEpoch rejects a malformed day', () => {
  assert.throws(() => dayStartEpoch('2023-13-45'), RangeError);
  assert.throws(() => dayStartEpoch('16 Oct 2023'), RangeError);
});

test('ingests gzip and plain traces, counts a corrupt file as skipped', () => {
  const { dir, traces } = fixture({
    '0a/trace_full_aaa.json': gzipSync(trace('aaa', [point(10)])),
    '0b/trace_full_bbb.json': trace('bbb', [point(20), point(30)]),
    '0c/trace_full_ccc.json': 'not a trace',
  });
  try {
    const store = openStore(':memory:');
    const result = ingestDay({ day: DAY, tracesDir: traces, store });
    assert.deepEqual(result, {
      files: 3,
      skipped: 1,
      observations: 3,
      outsideDay: 0,
      jumps: 0,
    });
    assert.equal(store.count(DAY), 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('running twice does not double count', () => {
  const { dir, traces } = fixture({
    '0a/trace_full_aaa.json': trace('aaa', [point(10)]),
  });
  try {
    const store = openStore(':memory:');
    ingestDay({ day: DAY, tracesDir: traces, store });
    ingestDay({ day: DAY, tracesDir: traces, store });
    assert.equal(store.count(DAY), 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('rows outside the named UTC day are dropped and counted', () => {
  const { dir, traces } = fixture({
    '0a/trace_full_aaa.json': trace('aaa', [point(10), point(86400 + 5)]),
  });
  try {
    const store = openStore(':memory:');
    const result = ingestDay({ day: DAY, tracesDir: traces, store });
    assert.equal(result.outsideDay, 1);
    assert.equal(store.count(DAY), 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('positions outside both research regions are not stored', () => {
  const { dir, traces } = fixture({
    '0a/trace_full_aaa.json': trace('aaa', [point(10, { lat: 10, lon: 10 }), point(20)]),
  });
  try {
    const store = openStore(':memory:');
    ingestDay({ day: DAY, tracesDir: traces, store });
    assert.equal(store.count(DAY), 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a missing traces directory is an error, not an empty success', () => {
  const store = openStore(':memory:');
  assert.throws(
    () => ingestDay({ day: DAY, tracesDir: join(tmpdir(), 'does-not-exist-gnss'), store }),
    /traces directory/i,
  );
});

test('points with no detail block add nothing', () => {
  const { dir, traces } = fixture({
    '0a/trace_full_aaa.json': trace('aaa', [point(10, { detail: null })]),
  });
  try {
    const store = openStore(':memory:');
    const result = ingestDay({ day: DAY, tracesDir: traces, store });
    assert.equal(result.observations, 0);
    assert.equal(store.count(DAY), 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a trace with an impossible position jump is recorded as a jump', () => {
  const { dir, traces } = fixture({
    '0a/trace_full_aaa.json': trace('aaa', [point(10), point(70, { lat: 33.2 })]),
  });
  try {
    const store = openStore(':memory:');
    const result = ingestDay({ day: DAY, tracesDir: traces, store });
    assert.equal(result.jumps, 1);
    const rate = store.jumpRate(DAY, 'israel');
    assert.equal(rate.jumps, 1);
    assert.equal(rate.pairs, 1);
    assert.equal(rate.aircraft, 1);
    assert.equal(rate.jumpAircraft, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('ingesting twice does not double count jumps', () => {
  const { dir, traces } = fixture({
    '0a/trace_full_aaa.json': trace('aaa', [point(10), point(70, { lat: 33.2 })]),
  });
  try {
    const store = openStore(':memory:');
    ingestDay({ day: DAY, tracesDir: traces, store });
    ingestDay({ day: DAY, tracesDir: traces, store });
    assert.equal(store.jumpRate(DAY, 'israel').jumps, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pairs are counted for every aircraft, jump or not', () => {
  const { dir, traces } = fixture({
    '0a/trace_full_aaa.json': trace('aaa', [point(10), point(70), point(130)]),
    '0b/trace_full_bbb.json': trace('bbb', [point(10), point(70, { lat: 33.2 })]),
  });
  try {
    const store = openStore(':memory:');
    ingestDay({ day: DAY, tracesDir: traces, store });
    const rate = store.jumpRate(DAY, 'israel');
    assert.equal(rate.pairs, 3);
    assert.equal(rate.aircraft, 2);
    assert.equal(rate.jumpAircraft, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
