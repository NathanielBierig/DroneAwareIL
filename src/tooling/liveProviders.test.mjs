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

test('military aircraft route answers 502 to an oversized body without caching it', async (t) => {
  t.mock.method(console, 'error', () => {});
  const bodies = [];
  t.mock.method(globalThis, 'fetch', async () => {
    const oversized = oversizedResponse('{"ac":[]}');
    bodies.push(oversized.state);
    return oversized.response;
  });
  const request = install(providers.adsbLolProxy());
  const first = await request('/api/military');
  assert.equal(first.statusCode, 502);
  assert.equal(bodies[0].cancelled, true);
  assert.ok(bodies[0].pulled <= 9, 'reading stops at the 8 MiB cap');
  const again = await request('/api/military');
  assert.equal(again.statusCode, 502, 'nothing was cached');
  assert.equal(bodies.length, 2);
});

test('military aircraft route preserves fresh cache and stale response after upstream failure', async (t) => {
  let now = Date.now();
  let calls = 0;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async () => {
    if (++calls > 1) throw Error('offline');
    return Response.json({ ac: [{ hex: 'abc123' }] });
  });
  const request = install(providers.adsbLolProxy());
  const first = await request('/api/military');
  assert.equal((await request('/api/military')).body, first.body);
  assert.equal(calls, 1);
  now += 13_000;
  assert.equal((await request('/api/military')).body, first.body);
  assert.equal(calls, 2);
});

test('military aircraft route serves stale cache on an upstream 429 and cools down for Retry-After', async (t) => {
  let now = Date.now();
  let calls = 0;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async () => {
    calls += 1;
    if (calls === 1) return Response.json({ ac: [{ hex: 'abc123' }] });
    return new Response(JSON.stringify({ error: 'rate limited' }), {
      status: 429,
      headers: { 'Retry-After': '20' },
    });
  });
  const request = install(providers.adsbLolProxy());
  const first = await request('/api/military');
  assert.equal(first.statusCode, 200);
  now += 13_000;
  const limited = await request('/api/military');
  assert.equal(calls, 2);
  assert.equal(
    limited.statusCode,
    200,
    'a 429 with a cached body is never relayed',
  );
  assert.equal(limited.body, first.body);
  assert.equal(limited.headers['x-feed-cache'], 'STALE');
  assert.equal(limited.headers['x-ads-b-upstream-status'], '429');
  assert.equal(limited.headers['x-feed-age-ms'], '13000');
  now += 5_000;
  const cooling = await request('/api/military');
  assert.equal(calls, 2, 'no upstream call inside the Retry-After window');
  assert.equal(cooling.headers['x-feed-cache'], 'STALE');
  assert.equal(cooling.headers['x-feed-age-ms'], '18000');
  now += 16_000;
  await request('/api/military');
  assert.equal(calls, 3, 'upstream is retried once Retry-After elapses');
});

test('military aircraft route relays an upstream 429 when nothing is cached', async (t) => {
  t.mock.method(console, 'warn', () => {});
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls += 1;
    return new Response('{"error":"rate limited"}', { status: 429 });
  });
  const request = install(providers.adsbLolProxy());
  const limited = await request('/api/military');
  assert.equal(limited.statusCode, 429);
  assert.ok(limited.headers['retry-after']);
  const again = await request('/api/military');
  assert.equal(again.statusCode, 429);
  assert.equal(
    calls,
    1,
    'the cooldown still protects upstream with nothing cached',
  );
  assert.ok(
    again.headers['retry-after'],
    'a cooling-down miss carries Retry-After',
  );
});

test('military fallback cancels a stalled 5xx body and starts cooldown at receipt', async (t) => {
  let now = 1_800_000_000_000;
  let calls = 0;
  let cancelled = false;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async () => {
    if (++calls === 1) return Response.json({ ac: [] });
    now += 10000;
    return new Response(
      new ReadableStream({
        cancel() {
          cancelled = true;
        },
      }),
      {
        status: 503,
        headers: { 'Retry-After': new Date(now + 20000).toUTCString() },
      },
    );
  });
  const request = install(providers.adsbLolProxy());
  await request('/api/military');
  now += 1000;
  const hit = await request('/api/military');
  assert.equal(hit.headers['x-feed-age-ms'], '1000');
  now += 12000;
  const fallback = await request('/api/military');
  assert.equal(fallback.statusCode, 200);
  assert.equal(cancelled, true);
  assert.equal(fallback.headers['x-feed-age-ms'], '23000');
  assert.equal(fallback.headers['x-ads-b-retry-after-seconds'], '20');
  now += 19000;
  await request('/api/military');
  assert.equal(calls, 2);
  now += 2000;
  await request('/api/military');
  assert.equal(calls, 3);
});

test('military cooldown bounds untrusted Retry-After and defaults server errors', async (t) => {
  t.mock.method(console, 'warn', () => {});
  for (const [status, raw, seconds] of [
    [429, '1', 5],
    [429, '99999', 120],
    [503, 'invalid', 15],
  ]) {
    t.mock.method(
      globalThis,
      'fetch',
      async () =>
        new Response('{}', {
          status,
          headers: { 'Retry-After': raw },
        }),
    );
    const result = await install(providers.adsbLolProxy())('/api/military');
    assert.equal(Number(result.headers['retry-after']), seconds);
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
  for (const kind of ['flights', 'military']) {
    const module =
      kind === 'flights'
        ? await import(
            `../../server/providers/aircraft/flights.js?coalesce=${Math.random()}`
          )
        : await import('../../server/providers/aircraft/adsb-lol.js');
    const request = install(
      kind === 'flights' ? module.flightsProxy() : module.adsbLolProxy(),
    );
    const route = kind === 'flights' ? '/api/flights' : '/api/military';
    const query = kind === 'flights' ? '?lat=30&lon=-97' : '/';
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
      const pending = Array.from({ length: 5 }, () => request(route, query));
      await new Promise(setImmediate);
      assert.equal(calls - before, 1, `${kind} ${phase}: one refresh starts`);
      release();
      const responses = await Promise.all(pending);
      assert.equal(calls - before, 1);
      assert.ok(responses.every((res) => res.statusCode === 200));
      assert.ok(responses.every((res) => res.body === responses[0].body));
    }
  }
});
