import assert from 'node:assert/strict';
import test from 'node:test';
import { REGION_BBOX } from '../../src/config/region.js';
import { convertOpenAipAirspaces } from './openaipZones.mjs';
import { fetchOpenAipCountries } from './openaipFetch.mjs';

const square = (west, south, size = 0.1) => [
  [west, south],
  [west + size, south],
  [west + size, south + size],
  [west, south + size],
  [west, south],
];
const item = (over = {}) => ({
  _id: 'z1',
  name: 'SOME ZONE',
  type: 4,
  country: 'LB',
  lowerLimit: { value: 0, unit: 1, referenceDatum: 0 },
  upperLimit: { value: 3000, unit: 1, referenceDatum: 1 },
  geometry: { type: 'Polygon', coordinates: [square(35.4, 33.2)] },
  ...over,
});

test('neighbour countries (LB, SY, EG) convert, and the state is the item country', () => {
  for (const country of ['LB', 'SY', 'EG', 'IL', 'PS']) {
    const c = convertOpenAipAirspaces([item({ country })], { asOf: '2026-11-25' });
    assert.equal(c.features.length, 1, country);
    assert.equal(c.features[0].properties.STATE, country);
  }
});

test('a country outside the list is still skipped', () => {
  const c = convertOpenAipAirspaces([item({ country: 'JO' })], { asOf: '2026-11-25' });
  assert.equal(c.features.length, 0);
  assert.equal(c.skipped, 1);
});

test('neighbour restricted areas keep the generic label, never the name', () => {
  const c = convertOpenAipAirspaces(
    [item({ type: 1, name: 'SENSITIVE SITE NAME', country: 'SY' })],
    { asOf: '2026-11-25' },
  );
  assert.equal(c.features[0].properties.CATEGORY, 'restricted');
  assert.doesNotMatch(c.features[0].properties.NAME, /SENSITIVE/);
  assert.match(c.features[0].properties.CONT_AGENT, /counted as an official restriction/);
  assert.match(c.features[0].properties.CONT_AGENT, /community-maintained/);
});

test('with a bbox, items entirely outside it are dropped and counted; overlapping ones stay', () => {
  const inside = item({ _id: 'in' });
  const outside = item({
    _id: 'out',
    country: 'SY',
    geometry: { type: 'Polygon', coordinates: [square(38.5, 35.0)] },
  });
  // A country-sized polygon that merely overlaps the box must stay.
  const big = item({
    _id: 'big',
    country: 'EG',
    geometry: { type: 'Polygon', coordinates: [square(25.0, 22.0, 12)] },
  });
  const c = convertOpenAipAirspaces([inside, outside, big], {
    asOf: '2026-11-25',
    bbox: REGION_BBOX,
  });
  assert.deepEqual(
    c.features.map((f) => f.id).sort(),
    ['openaip:big', 'openaip:in'],
  );
  assert.equal(c.outside, 1);
});

test('MultiPolygon geometry is clipped by the bbox too', () => {
  const multi = item({
    _id: 'multi',
    geometry: {
      type: 'MultiPolygon',
      coordinates: [[square(50, 10)], [square(35.0, 33.0)]],
    },
  });
  const c = convertOpenAipAirspaces([multi], { asOf: '2026-11-25', bbox: REGION_BBOX });
  assert.equal(c.features.length, 1);
});

test('without a bbox nothing is clipped (existing behaviour)', () => {
  const far = item({ geometry: { type: 'Polygon', coordinates: [square(60, 10)] } });
  const c = convertOpenAipAirspaces([far], { asOf: '2026-11-25' });
  assert.equal(c.features.length, 1);
});

test('the note no longer says Israel only', () => {
  const c = convertOpenAipAirspaces([item()], { asOf: '2026-11-25' });
  assert.doesNotMatch(c.note, /Israel only/);
});

// ---- fetch module (no network: a fake fetch) ----

const okResponse = (items, totalCount) => ({
  ok: true,
  status: 200,
  json: async () => ({ items, totalCount }),
});
const noSleep = async () => {};

test('fetch: pages a country until a short page, sends the key as a header', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, key: init.headers['x-openaip-api-key'] });
    const page = Number(new URL(url).searchParams.get('page'));
    return okResponse(Array.from({ length: page === 1 ? 200 : 3 }, (_, i) => ({ _id: `${page}-${i}` })), 203);
  };
  const out = await fetchOpenAipCountries(['LB'], { key: 'SECRET', fetchImpl, sleep: noSleep });
  assert.equal(out.items.length, 203);
  assert.deepEqual(out.perCountry, { LB: 203 });
  assert.equal(calls.length, 2);
  assert.ok(calls.every((c) => c.key === 'SECRET'));
  assert.match(calls[0].url, /country=LB/);
});

test('fetch: several countries are fetched in order and counted separately', async () => {
  const fetchImpl = async (url) => {
    const country = new URL(url).searchParams.get('country');
    return okResponse([{ _id: `${country}-1` }], 1);
  };
  const out = await fetchOpenAipCountries(['IL', 'SY', 'EG'], { key: 'k', fetchImpl, sleep: noSleep });
  assert.deepEqual(out.perCountry, { IL: 1, SY: 1, EG: 1 });
  assert.deepEqual(out.items.map((i) => i._id), ['IL-1', 'SY-1', 'EG-1']);
});

test('fetch: an HTTP error throws with the status and country, never the key', async () => {
  const fetchImpl = async () => ({ ok: false, status: 429, json: async () => ({}) });
  await assert.rejects(
    fetchOpenAipCountries(['LB'], { key: 'SECRET', fetchImpl, sleep: noSleep }),
    (error) => /429/.test(error.message) && /LB/.test(error.message) && !/SECRET/.test(error.message),
  );
});

test('fetch: refuses a missing key and a malformed country code before any request', async () => {
  let called = 0;
  const fetchImpl = async () => {
    called += 1;
    return okResponse([], 0);
  };
  await assert.rejects(fetchOpenAipCountries(['LB'], { key: '', fetchImpl, sleep: noSleep }), /key/i);
  await assert.rejects(
    fetchOpenAipCountries(['LB&limit=9999'], { key: 'k', fetchImpl, sleep: noSleep }),
    /country/i,
  );
  assert.equal(called, 0);
});

test('fetch: stops at the page cap instead of looping forever', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return okResponse(Array.from({ length: 200 }, (_, i) => ({ _id: `${calls}-${i}` })), 1e9);
  };
  const out = await fetchOpenAipCountries(['LB'], { key: 'k', fetchImpl, sleep: noSleep, maxPages: 3 });
  assert.equal(calls, 3);
  assert.equal(out.items.length, 600);
});
