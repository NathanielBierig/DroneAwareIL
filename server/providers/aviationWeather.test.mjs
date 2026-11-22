import test from 'node:test';
import assert from 'node:assert/strict';
import { aviationWeatherProxy } from './aviationWeather.js';
import { CIVIL_STATION_IDS } from '../../src/sources/aviationWeather.js';

let clock = Date.parse('2026-11-22T01:00:00Z');
const OBS = Math.floor(Date.parse('2026-11-22T00:50:00Z') / 1000);

const row = (icaoId, over = {}) => ({
  icaoId,
  obsTime: OBS,
  lat: 32.011,
  lon: 34.887,
  name: `${icaoId} Airport`,
  temp: 18,
  wdir: 270,
  wspd: 8,
  visib: '6+',
  clouds: [],
  fltCat: 'VFR',
  rawOb: `METAR ${icaoId}`,
  ...over,
});

function respond(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    body: { cancel: async () => {} },
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

function install({ fetchImpl, monotonic = () => clock } = {}) {
  let handler;
  const plugin = aviationWeatherProxy({
    fetchImpl,
    now: () => clock,
    monotonicNow: () => monotonic(),
    warn() {},
  });
  assert.equal(plugin.name, 'aviation-weather');
  plugin.configureServer({
    middlewares: {
      use(mount, callback) {
        assert.equal(mount, '/api/aviation-weather');
        handler = callback;
      },
    },
  });
  return async (url = '/metar', { method = 'GET', peer = 'local' } = {}) => {
    const res = {
      headers: {},
      writeHead(status, headers) {
        this.status = status;
        this.headers = headers;
      },
      end(value) {
        this.body = JSON.parse(value);
      },
    };
    await handler({ url, method, headers: {}, socket: { remoteAddress: peer } }, res);
    return res;
  };
}

test('returns normalized METARs for the civil stations and lists the silent ones', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  const call = install({
    fetchImpl: async () => respond(200, [row('LLBG'), row('LCLK')]),
  });
  const res = await call();
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.rows.map((r) => r.icao).sort(), ['LCLK', 'LLBG']);
  assert.ok(res.body.missing.includes('LLHA'), 'a silent station is listed as missing');
  assert.ok(!res.body.missing.includes('LLBG'));
  assert.equal(res.body.fetchedAt, clock);
  assert.match(res.body.notice, /no report is not clear/i);
});

test('asks upstream for exactly the fixed civil list, with a custom user agent', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  const seen = [];
  const call = install({
    fetchImpl: async (url, init) => {
      seen.push({ url: String(url), init });
      return respond(200, []);
    },
  });
  await call('/metar?ids=LCRA,OSDI');
  assert.equal(seen.length, 1);
  const url = new URL(seen[0].url);
  assert.equal(url.origin, 'https://aviationweather.gov');
  assert.equal(url.pathname, '/api/data/metar');
  assert.equal(url.searchParams.get('format'), 'json');
  assert.equal(url.searchParams.get('ids'), CIVIL_STATION_IDS.join(','));
  assert.ok(!seen[0].url.includes('LCRA'), 'a caller cannot choose stations');
  assert.match(seen[0].init.headers['User-Agent'], /osint-drone-map/);
});

test('a second request inside the cache window does not call upstream again', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  let calls = 0;
  const call = install({
    fetchImpl: async () => {
      calls += 1;
      return respond(200, [row('LLBG')]);
    },
  });
  await call();
  clock += 5 * 60_000;
  const res = await call();
  assert.equal(calls, 1);
  assert.equal(res.status, 200);
  assert.ok(res.body.ageMs >= 5 * 60_000);
});

test('after the cache window it fetches again', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  let calls = 0;
  const call = install({
    fetchImpl: async () => {
      calls += 1;
      return respond(200, [row('LLBG')]);
    },
  });
  await call();
  clock += 11 * 60_000;
  await call();
  assert.equal(calls, 2);
});

test('upstream failure serves the stale copy, marked stale, within three hours', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  let fail = false;
  const call = install({
    fetchImpl: async () => (fail ? respond(500, {}) : respond(200, [row('LLBG')])),
  });
  await call();
  fail = true;
  clock += 30 * 60_000;
  const res = await call();
  assert.equal(res.status, 200);
  assert.equal(res.body.stale, true);
  assert.equal(res.headers['X-Data-Stale'], 'true');
});

test('past three hours with upstream down it is an error, never old weather as current', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  let fail = false;
  const call = install({
    fetchImpl: async () => (fail ? respond(500, {}) : respond(200, [row('LLBG')])),
  });
  await call();
  fail = true;
  clock += 3 * 3_600_000 + 60_000;
  const res = await call();
  assert.equal(res.status, 502);
});

test('a 204 from upstream is a valid empty answer, not an error', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  const call = install({ fetchImpl: async () => respond(204, null) });
  const res = await call();
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.rows, []);
  assert.equal(res.body.missing.length, CIVIL_STATION_IDS.length);
});

test('an upstream 429 cools down and is not retried straight away', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  let calls = 0;
  const call = install({
    fetchImpl: async () => {
      calls += 1;
      return respond(429, {}, { 'retry-after': '120' });
    },
  });
  const first = await call();
  assert.equal(first.status, 429);
  assert.equal(first.headers['Retry-After'], '120');
  await call();
  assert.equal(calls, 1, 'the cooldown stops a second upstream call');
});

test('a malformed upstream body is a 502', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  const call = install({ fetchImpl: async () => respond(200, { error: 'nope' }) });
  assert.equal((await call()).status, 502);
});

test('only GET and only the metar route are served', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  const call = install({ fetchImpl: async () => respond(200, []) });
  assert.equal((await call('/metar', { method: 'POST' })).status, 405);
  assert.equal((await call('/pirep')).status, 404);
  assert.equal((await call('/taf', { method: 'POST' })).status, 405);
});

test('one noisy client is rate limited without calling upstream more', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  let calls = 0;
  const call = install({
    fetchImpl: async () => {
      calls += 1;
      return respond(200, []);
    },
  });
  let limited = 0;
  for (let i = 0; i < 80; i += 1) {
    const res = await call('/metar', { peer: '10.0.0.9' });
    if (res.status === 429) limited += 1;
  }
  assert.ok(limited > 0, 'some requests are limited');
  assert.equal(calls, 1, 'all of them were served from one upstream call');
});

const TAF_ISSUED = '2026-11-22T00:30:00.000Z';
const tafRow = (icaoId, over = {}) => ({
  icaoId,
  issueTime: TAF_ISSUED,
  validTimeFrom: Math.floor(Date.parse('2026-11-22T00:00:00Z') / 1000),
  validTimeTo: Math.floor(Date.parse('2026-11-23T00:00:00Z') / 1000),
  rawTAF: `TAF ${icaoId}`,
  lat: 32.011,
  lon: 34.887,
  name: `${icaoId} Airport`,
  fcsts: [
    {
      timeFrom: Math.floor(Date.parse('2026-11-22T00:00:00Z') / 1000),
      timeTo: Math.floor(Date.parse('2026-11-23T00:00:00Z') / 1000),
      wdir: 270, wspd: 8, wgst: null, visib: '6+', wxString: null, clouds: [],
    },
  ],
  ...over,
});

test('TAF route returns forecasts labelled as forecasts, and lists the silent stations', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  const call = install({
    fetchImpl: async () => respond(200, [tafRow('LLBG'), tafRow('LCLK')]),
  });
  const res = await call('/taf');
  assert.equal(res.status, 200);
  assert.equal(res.body.product, 'taf');
  assert.equal(res.body.rows.length, 2);
  assert.ok(res.body.rows.every((r) => r.isForecast === true));
  assert.equal(res.body.missing.length, CIVIL_STATION_IDS.length - 2);
  assert.ok(res.body.missing.includes('LLET'));
  assert.match(res.body.notice, /forecast/i);
  assert.match(res.body.notice, /not for flight decisions/i);
});

test('TAF asks upstream for the fixed civil list on the taf endpoint only', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  const seen = [];
  const call = install({
    fetchImpl: async (url, init) => {
      seen.push({ url: String(url), init });
      return respond(200, []);
    },
  });
  await call('/taf?ids=LCRA');
  const url = new URL(seen[0].url);
  assert.equal(url.pathname, '/api/data/taf');
  assert.equal(url.searchParams.get('ids'), CIVIL_STATION_IDS.join(','));
  assert.equal(url.searchParams.get('format'), 'json');
  assert.ok(!seen[0].url.includes('LCRA'), 'a caller cannot choose stations');
  assert.match(seen[0].init.headers['User-Agent'], /osint-drone-map/);
});

test('METAR and TAF are cached separately, each once inside the window', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  const paths = [];
  const call = install({
    fetchImpl: async (url) => {
      paths.push(new URL(String(url)).pathname);
      return respond(200, []);
    },
  });
  await call('/metar');
  await call('/taf');
  await call('/metar');
  await call('/taf');
  assert.deepEqual(paths, ['/api/data/metar', '/api/data/taf']);
});

test('an expired TAF is never served as a current forecast', async () => {
  clock = Date.parse('2026-11-23T02:00:00Z');
  const call = install({
    fetchImpl: async () => respond(200, [tafRow('LLBG')]),
  });
  const res = await call('/taf');
  assert.equal(res.status, 200);
  assert.equal(res.body.rows.length, 0);
  assert.ok(res.body.missing.includes('LLBG'), 'an expired TAF is no data');
});

test('an upstream 429 on METAR also cools down TAF, so we never hammer upstream', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  let calls = 0;
  const call = install({
    fetchImpl: async () => {
      calls += 1;
      return respond(429, {}, { 'retry-after': '120' });
    },
  });
  assert.equal((await call('/metar')).status, 429);
  assert.equal((await call('/taf')).status, 429);
  assert.equal(calls, 1);
});
