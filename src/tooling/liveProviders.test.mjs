import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import * as providers from '../../server/providers/live.js';
import * as portable from '../../src/data/adsbLolFallback.js';

function install(plugin, preview = false) {
  const routes = new Map();
  plugin[preview ? 'configurePreviewServer' : 'configureServer']({
    middlewares: {
      use(route, handler) {
        routes.set(route, handler);
      },
    },
  });
  return async (route, url = '/', method = 'GET', headers = {}) => {
    assert.ok(routes.has(route), `registered route: ${route}`);
    const response = {
      statusCode: 200,
      headers: {},
      setHeader(key, value) {
        this.headers[key.toLowerCase()] = value;
      },
      writeHead(status, headers = {}) {
        this.statusCode = status;
        for (const [key, value] of Object.entries(headers))
          this.setHeader(key, value);
      },
      end(body) {
        this.body = body;
      },
    };
    await routes.get(route)({ url, method, headers }, response);
    return response;
  };
}

/** A response that streams 1 MiB chunks of `text` well past every cap, then ends. */
function oversizedResponse(text, init = {}) {
  const state = { pulled: 0, cancelled: false };
  const chunk = new TextEncoder().encode(
    text.repeat(Math.ceil((1 << 20) / text.length)),
  );
  const response = new Response(
    new ReadableStream(
      {
        pull(controller) {
          if (++state.pulled > 40) controller.close();
          else controller.enqueue(chunk);
        },
        cancel() {
          state.cancelled = true;
        },
      },
      { highWaterMark: 0 },
    ),
    init,
  );
  return { response, state };
}

test('live entry resolves in Node and aircraft normalization stays independently portable', async () => {
  const entry = await import('gods-eye-view/server/providers/live');
  assert.equal(entry.flightsProxy, providers.flightsProxy);
  assert.equal(entry.aisLiveProxy, providers.aisLiveProxy);
  const normalizer = await import('gods-eye-view/sources/adsb-lol');
  assert.equal(
    normalizer.normalizeAdsbLolAircraftState,
    portable.normalizeAdsbLolAircraftState,
  );
});

/** One aircraft from adsb.lol; its numbers are made up. */
const regionalFallback = () =>
  Response.json({
    now: Date.now() / 1000,
    ac: [{ hex: 'abc123', lat: 30, lon: -97, alt_baro: 10000 }],
  });

test('without a shared region read, flights come from adsb.lol around the view centre, and outlive a failure', async (t) => {
  t.mock.method(console, 'warn', () => {});
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const calls = [];
  let up = true;
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(String(url));
    return up ? regionalFallback() : new Response('', { status: 503 });
  });
  const fresh = await import(
    `../../server/providers/aircraft/flights.js?point=${now}`
  );
  const flights = install(fresh.flightsProxy());
  const first = await flights('/api/flights', '?lat=30.1&lon=-97');
  assert.equal(first.statusCode, 200);
  assert.equal(first.headers['x-flight-source'], 'adsb.lol');
  assert.equal(first.headers['x-feed-cache'], 'MISS');
  assert.equal(JSON.parse(first.body).states[0][0], 'abc123');
  // The same 0.25 degree cell: no second read.
  const again = await flights('/api/flights', '?lat=30.05&lon=-97');
  assert.equal(again.headers['x-feed-cache'], 'HIT');
  assert.deepEqual(calls, ['https://api.adsb.lol/v2/lat/30/lon/-97/dist/250']);
  now += 13_000;
  up = false;
  const stale = await flights('/api/flights', '?lat=30&lon=-97');
  assert.equal(stale.statusCode, 200);
  assert.equal(stale.headers['x-feed-cache'], 'STALE');
  assert.equal(stale.body, first.body);
  // Never seen, or no view centre: an error, not an empty list.
  for (const query of ['?lat=31&lon=35', '/']) {
    const none = await flights('/api/flights', query);
    assert.equal(none.statusCode, 502);
    assert.deepEqual(JSON.parse(none.body), { error: 'adsb.lol unavailable' });
  }
});

test('the read around a view centre answers 502 to an oversized body without caching it', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const bodies = [];
  t.mock.method(globalThis, 'fetch', async () => {
    const oversized = oversizedResponse('{"ac":[]}');
    bodies.push(oversized.state);
    return oversized.response;
  });
  const fresh =
    await import('../../server/providers/aircraft/flights.js?oversized');
  const request = install(fresh.flightsProxy());
  const first = await request('/api/flights', '?lat=30&lon=-97');
  assert.equal(first.statusCode, 502);
  assert.equal(bodies[0].cancelled, true);
  assert.ok(bodies[0].pulled <= 9, 'reading stops at the 8 MiB cap');
  const again = await request('/api/flights', '?lat=30&lon=-97');
  assert.equal(again.statusCode, 502, 'nothing was cached');
  assert.equal(bodies.length, 2);
});

test('the read around a view centre is not served once it is over 15 minutes old', async (t) => {
  t.mock.method(console, 'warn', () => {});
  let now = Date.now();
  let up = true;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'fetch', async () => {
    if (!up) throw new Error('offline');
    return regionalFallback();
  });
  const fresh =
    await import('../../server/providers/aircraft/flights.js?expired');
  const request = install(fresh.flightsProxy());
  const read = () => request('/api/flights', '?lat=30&lon=-97');
  assert.equal((await read()).statusCode, 200);
  up = false;
  now += 15 * 60_000;
  assert.equal((await read()).headers['x-feed-cache'], 'STALE');
  now += 1;
  assert.equal((await read()).statusCode, 502);
});

test('the retired military list is refused with no upstream call', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    throw new Error(`upstream must not be reached: ${url}`);
  });
  for (const preview of [false, true]) {
    const answer = await install(
      providers.adsbLolProxy(),
      preview,
    )('/api/military');
    assert.equal(answer.statusCode, 410);
    assert.equal(answer.headers['cache-control'], 'no-store');
    assert.deepEqual(Object.keys(JSON.parse(answer.body)), ['error']);
  }
});

test('the aircraft snapshot routes decline a non-GET before any upstream work', async (t) => {
  // A fetch that throws proves the refusal comes before any upstream call.
  t.mock.method(globalThis, 'fetch', async (url) => {
    throw new Error(`upstream must not be reached: ${url}`);
  });
  const cases = [
    [install(providers.flightsProxy()), '/api/flights'],
    [install(providers.adsbLolProxy()), '/api/military'],
  ];
  for (const [request, route] of cases) {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const response = await request(route, '/', method);
      assert.equal(response.statusCode, 405, `${method} ${route}`);
      // RFC 9110 section 15.5.6: a 405 names the methods it accepts.
      assert.equal(response.headers.allow, 'GET', `${method} ${route}`);
      assert.deepEqual(JSON.parse(response.body), {
        error: 'Method Not Allowed',
      });
    }
  }
});

test('the snapshot method check hands each /track path on', async () => {
  // The snapshot mount also matches /track, so it must hand /track on
  // before it checks the method.
  for (const [plugin, route] of [
    [providers.flightsProxy(), '/api/flights'],
    [providers.adsbLolProxy(), '/api/military'],
  ]) {
    const routes = new Map();
    plugin.configureServer({
      middlewares: { use: (path, handler) => routes.set(path, handler) },
    });
    const res = {
      statusCode: 200,
      writeHead(s) {
        this.statusCode = s;
      },
      end() {},
    };
    let handedOn = false;
    await routes.get(route)(
      { url: '/track?icao24=abc123', method: 'POST' },
      res,
      () => {
        handedOn = true;
      },
    );
    assert.ok(handedOn, `${route}/track reaches next()`);
    assert.equal(
      res.statusCode,
      200,
      `${route}/track is not answered by the snapshot handler`,
    );
  }
});

test('the flight snapshot is compressed for clients that ask', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      now: Date.now() / 1000,
      ac: Array.from({ length: 200 }, (_, index) => ({
        hex: `abc${index}`,
        lat: 30,
        lon: -97,
        alt_baro: 10000,
      })),
    }),
  );
  const fresh =
    await import('../../server/providers/aircraft/flights.js?compression');
  const flights = install(fresh.flightsProxy());
  const ask = (headers) =>
    flights('/api/flights', '?lat=30&lon=-97', 'GET', headers);
  const compressed = await ask({ 'accept-encoding': 'gzip, deflate, br' });
  assert.equal(compressed.statusCode, 200);
  assert.equal(compressed.headers['content-encoding'], 'gzip');
  assert.equal(compressed.headers.vary, 'Accept-Encoding');
  assert.ok(Buffer.isBuffer(compressed.body));

  // The same cached snapshot without Accept-Encoding: identity bytes, which
  // the frame above must decode to.
  const identity = await ask({});
  assert.equal(identity.headers['x-feed-cache'], 'HIT');
  assert.equal(identity.headers['content-encoding'], undefined);
  assert.equal(identity.headers.vary, 'Accept-Encoding');
  assert.equal(gunzipSync(compressed.body).toString(), identity.body);
  assert.equal(JSON.parse(identity.body).states.length, 200);

  // `gzip;q=0` refuses gzip.
  const refused = await ask({ 'accept-encoding': 'gzip;q=0' });
  assert.equal(refused.headers['content-encoding'], undefined);
  assert.equal(refused.body, identity.body);
});

test('retired military history refuses without upstream I/O while validating identifiers', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    assert.fail('retired history must not contact the upstream');
  });
  const route = install(providers.militaryTrackProxy());
  for (const hex of ['abc123', 'abc456']) {
    const response = await route('/api/military/track', '?hex=' + hex);
    assert.equal(response.statusCode, 503);
    assert.equal(JSON.parse(response.body).code, 'history_unavailable');
    assert.equal(response.headers['retry-after'], '1800');
    assert.equal(response.headers['cache-control'], 'no-store');
  }
  assert.equal(
    (await route('/api/military/track', '?hex=invalid')).statusCode,
    400,
  );
});

test('aircraft snapshots coalesce cold and expired callers and clear rejected flights', async (t) => {
  t.mock.method(console, 'warn', () => {});
  t.mock.method(console, 'error', () => {});
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const module = await import(
    `../../server/providers/aircraft/flights.js?coalesce=${Math.random()}`
  );
  const request = install(module.flightsProxy());
  let calls = 0;
  let release;
  let blocked;
  let fail = false;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    await blocked;
    if (fail) throw new Error('fixture connection failed');
    return Response.json({ now: now / 1000, ac: [] });
  });
  for (const phase of ['cold', 'expired', 'failed', 'recovered']) {
    now += 13000;
    fail = phase === 'failed';
    blocked = new Promise((resolve) => {
      release = resolve;
    });
    const before = calls;
    const pending = Array.from({ length: 5 }, () =>
      request('/api/flights', '?lat=30&lon=-97'),
    );
    await new Promise(setImmediate);
    assert.equal(calls - before, 1, `${phase}: one refresh starts`);
    release();
    const responses = await Promise.all(pending);
    assert.equal(calls - before, 1);
    assert.ok(responses.every((res) => res.statusCode === 200));
    assert.ok(responses.every((res) => res.body === responses[0].body));
  }
});
