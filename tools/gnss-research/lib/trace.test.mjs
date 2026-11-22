import assert from 'node:assert/strict';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { observationsOf, parseTrace } from './trace.mjs';

const BASE = 1697414400; // 2023-10-16T00:00:00Z

const detail = (over = {}) => ({
  type: 'adsb_icao',
  nic: 8,
  nac_p: 10,
  version: 2,
  ...over,
});

const point = (offset, over = {}) => [
  offset,
  32.0,
  35.0,
  'alt' in over ? over.alt : 5000,
  400,
  90,
  0,
  0,
  over.detail === undefined ? detail() : over.detail,
  over.type ?? 'adsb_icao',
  null,
  null,
  null,
  null,
];

const trace = (points) => ({ icao: '0d0f00', timestamp: BASE, trace: points });
// What parseTrace returns, which is what observationsOf takes.
const parsed = (points) => ({ icao: '0d0f00', baseTs: BASE, points });

test('parseTrace reads gzip and plain JSON', () => {
  const json = JSON.stringify(trace([point(1)]));
  assert.equal(parseTrace(gzipSync(json)).icao, '0d0f00');
  assert.equal(parseTrace(Buffer.from(json)).icao, '0d0f00');
});

test('parseTrace returns null for garbage, an empty file or a wrong shape', () => {
  assert.equal(parseTrace(Buffer.from('not json')), null);
  assert.equal(parseTrace(Buffer.alloc(0)), null);
  assert.equal(parseTrace(Buffer.from('{"icao":"x"}')), null);
  assert.equal(parseTrace(gzipSync('{broken')), null);
});

test('a point without a detail block is not an observation', () => {
  const obs = observationsOf(parsed([point(1, { detail: null }), point(2)]));
  assert.equal(obs.length, 1);
});

test('a detail block without nic or nac_p is not an observation', () => {
  const obs = observationsOf(parsed([point(1, { detail: { type: 'adsb_icao', flight: 'X' } })]));
  assert.equal(obs.length, 0);
});

test('time is the trace timestamp plus the point offset, in epoch seconds', () => {
  const [o] = observationsOf(parsed([point(4787.23)]));
  assert.equal(o.t, BASE + 4787.23);
});

test('an observation carries the fields later phases need', () => {
  const [o] = observationsOf(parsed([point(1)]));
  assert.deepEqual(o, {
    icao: '0d0f00',
    t: BASE + 1,
    lat: 32,
    lon: 35,
    altFt: 5000,
    type: 'adsb_icao',
    version: 2,
    nic: 8,
    nacp: 10,
  });
});

test('the string "ground" altitude becomes 0 feet', () => {
  const [o] = observationsOf(parsed([point(1, { alt: 'ground' })]));
  assert.equal(o.altFt, 0);
});

test('a missing or non-numeric altitude is null, not zero', () => {
  const [o] = observationsOf(parsed([point(1, { alt: null })]));
  assert.equal(o.altFt, null);
});

test('missing nic or nac_p is null, the other is kept', () => {
  const [o] = observationsOf(
    parsed([point(1, { detail: { type: 'adsb_icao', nic: 0, version: 1 } })]),
  );
  assert.equal(o.nic, 0);
  assert.equal(o.nacp, null);
  assert.equal(o.version, 1);
});

test('the point type column wins over the detail type', () => {
  const [o] = observationsOf(
    parsed([point(1, { type: 'tisb_icao', detail: detail({ type: 'adsb_icao' }) })]),
  );
  assert.equal(o.type, 'tisb_icao');
});

test('points with non-finite coordinates are skipped', () => {
  const bad = point(1);
  bad[1] = null;
  assert.equal(observationsOf(parsed([bad, point(2)])).length, 1);
});
