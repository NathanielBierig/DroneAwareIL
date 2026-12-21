import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { openMeteoWindProxy } from './openMeteoWind.js';
import {
  WIND_ALL_POINTS,
  WIND_REFRESH_MINUTES,
} from '../../src/sources/openMeteoWind.js';

let clock = Date.parse('2026-11-22T01:00:00Z');

const payload = () =>
  WIND_ALL_POINTS.map((p) => ({
    latitude: p.lat,
    longitude: p.lon,
    elevation: 10,
    hourly: {
      time: [1795330800, 1795334400],
      wind_speed_10m: [3, 4],
      wind_speed_80m: [5, 6],
      wind_speed_120m: [6, 7],
      wind_speed_180m: [7, 8],
      wind_direction_10m: [180, 181],
      wind_direction_80m: [190, 191],
      wind_direction_120m: [200, 201],
      wind_direction_180m: [210, 211],
      wind_gusts_10m: [8, 9],
      ...Object.fromEntries(
        [975, 950, 925, 850, 700].flatMap((hpa, k) => [
          [`wind_speed_${hpa}hPa`, [10 + k, 11 + k]],
          [`wind_direction_${hpa}hPa`, [230, 231]],
          [
            `geopotential_height_${hpa}hPa`,
            [[386, 608, 835, 1555, 3176][k], [386, 608, 835, 1555, 3176][k]],
          ],
        ]),
      ),
    },
  }));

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

function install({ fetchImpl } = {}) {
  let handler;
  const plugin = openMeteoWindProxy({
    fetchImpl,
    now: () => clock,
    monotonicNow: () => clock,
    warn() {},
  });
  assert.equal(plugin.name, 'open-meteo-wind');
  plugin.configureServer({
    middlewares: {
      use(mount, callback) {
        assert.equal(mount, '/api/open-meteo');
        handler = callback;
      },
    },
  });
  return async (
    url = '/wind',
    { method = 'GET', peer = 'local', headers = {} } = {},
  ) => {
    const res = {
      headers: {},
      writeHead(status, headers) {
        this.status = status;
        this.headers = headers;
      },
      end(value) {
        this.raw = value;
        this.body = JSON.parse(
          this.headers['Content-Encoding'] === 'gzip'
            ? gunzipSync(value).toString('utf8')
            : value,
        );
      },
    };
    await handler(
      { url, method, headers, socket: { remoteAddress: peer } },
      res,
    );
    return res;
  };
}

test('returns wind for the fixed points, labelled a forecast with attribution', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  const call = install({ fetchImpl: async () => respond(200, payload()) });
  const res = await call();
  assert.equal(res.status, 200);
  assert.equal(res.body.product, 'wind');
  assert.equal(res.body.rows.length, WIND_ALL_POINTS.length);
  assert.ok(res.body.rows.every((r) => r.isForecast === true));
  assert.match(res.body.notice, /forecast/i);
  assert.match(res.body.notice, /not for flight decisions/i);
  assert.match(res.body.attribution, /Open-Meteo\.com/);
  assert.match(res.body.attribution, /CC BY 4\.0/);
});

test('asks Open-Meteo for the fixed points only, with a custom user agent', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  const seen = [];
  const call = install({
    fetchImpl: async (url, init) => {
      seen.push({ url: String(url), init });
      return respond(200, payload());
    },
  });
  await call('/wind?latitude=1&longitude=2');
  assert.equal(seen.length, 1);
  const url = new URL(seen[0].url);
  assert.equal(url.origin, 'https://api.open-meteo.com');
  assert.equal(url.pathname, '/v1/forecast');
  assert.equal(
    url.searchParams.get('latitude').split(',').length,
    WIND_ALL_POINTS.length,
  );
  assert.ok(
    !url.searchParams.get('latitude').startsWith('1,'),
    'a caller cannot choose coordinates',
  );
  assert.equal(url.searchParams.get('wind_speed_unit'), 'kn');
  assert.match(seen[0].init.headers['User-Agent'], /osint-drone-map/);
});

test('one upstream call serves everyone inside the cache window, then it refetches', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  let calls = 0;
  const call = install({
    fetchImpl: async () => {
      calls += 1;
      return respond(200, payload());
    },
  });
  await call();
  clock += 10 * 60_000;
  await call();
  assert.equal(calls, 1);
  // Past the refresh interval (10 minutes are already gone).
  clock += (WIND_REFRESH_MINUTES - 10 + 1) * 60_000;
  await call();
  assert.equal(calls, 2);
});

test('upstream failure serves the stale copy marked stale, but not past three hours', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  let fail = false;
  const call = install({
    fetchImpl: async () => (fail ? respond(500, {}) : respond(200, payload())),
  });
  await call();
  fail = true;
  clock += 60 * 60_000;
  const stale = await call();
  assert.equal(stale.status, 200);
  assert.equal(stale.body.stale, true);
  assert.equal(stale.headers['X-Data-Stale'], 'true');
  clock += 3 * 3_600_000;
  assert.equal((await call()).status, 502);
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
  assert.equal((await call()).status, 429);
  assert.equal((await call()).status, 429);
  assert.equal(calls, 1);
});

test('a body that does not match the points is a 502, never misassigned wind', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  const call = install({
    fetchImpl: async () => respond(200, payload().slice(1)),
  });
  assert.equal((await call()).status, 502);
});

test('only GET and only the wind route are served', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  const call = install({ fetchImpl: async () => respond(200, payload()) });
  assert.equal((await call('/wind', { method: 'POST' })).status, 405);
  assert.equal((await call('/metar')).status, 404);
});

test('one noisy client is rate limited without calling upstream more', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  let calls = 0;
  const call = install({
    fetchImpl: async () => {
      calls += 1;
      return respond(200, payload());
    },
  });
  let limited = 0;
  for (let i = 0; i < 80; i += 1)
    if ((await call('/wind', { peer: '10.0.0.9' })).status === 429)
      limited += 1;
  assert.ok(limited > 0);
  assert.equal(calls, 1);
});

test('the cache lasts as long as the refresh interval the call budget was sized for', () => {
  // The route caches for WIND_REFRESH_MINUTES: a shorter cache would multiply
  // the weighted calls (see the budget test in src/sources/openMeteoWind.test.mjs).
  assert.ok(WIND_REFRESH_MINUTES >= 60);
});

test('wind JSON is gzipped for a browser that accepts it, and decodes to the same data', async () => {
  clock = Date.parse('2026-11-22T01:00:00Z');
  const call = install({ fetchImpl: async () => respond(200, payload()) });
  const plain = await call();
  const zipped = await call('/wind', {
    headers: { 'accept-encoding': 'gzip, deflate, br' },
  });
  assert.equal(plain.headers['Content-Encoding'], undefined);
  assert.equal(plain.headers.Vary, 'Accept-Encoding');
  assert.equal(zipped.headers['Content-Encoding'], 'gzip');
  assert.equal(zipped.headers.Vary, 'Accept-Encoding');
  assert.ok(zipped.raw.byteLength < Buffer.byteLength(plain.raw));
  assert.deepEqual(zipped.body.rows, plain.body.rows);
});
