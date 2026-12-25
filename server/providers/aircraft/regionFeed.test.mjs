import test from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { gnssIntegrityProxy } from '../gnssIntegrity.js';
import { adsbLolProxy } from './adsb-lol.js';
import { flightsProxy } from './flights.js';
import { createRegionFeed } from './regionFeed.js';
import { regionFeedFromEnv } from '../aircraftFeed.js';
import { createMilitarySource } from '../../../src/sources/live/standalone.js';
import { createMilitaryRegistry } from '../../../src/layers/aircraft/classification.js';

const DAY_MS = 86_400_000;

function install(plugin) {
  const routes = new Map();
  plugin.configureServer({
    middlewares: { use: (path, handler) => routes.set(path, handler) },
  });
  return async (path, query = '') => {
    let body = '';
    const headers = {};
    const res = {
      statusCode: 200,
      setHeader: (k, v) => (headers[k.toLowerCase()] = v),
      writeHead(status, extra = {}) {
        this.statusCode = status;
        for (const [k, v] of Object.entries(extra)) this.setHeader(k, v);
      },
      end: (chunk = '') => (body = String(chunk)),
    };
    const req = {
      method: 'GET',
      url: `/${query}`,
      headers: {},
      socket: { remoteAddress: '127.0.0.1' },
    };
    await routes.get(path)(req, res, () => assert.fail(`no route ${path}`));
    return { status: res.statusCode, headers, json: JSON.parse(body) };
  };
}

/** A clock, a fetch that records every upstream call, and the three proxies. */
function site(t, env = {}) {
  let clock = 1_800_000_000_000;
  const calls = [];
  t.mock.method(Date, 'now', () => clock);
  t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url: String(url), headers: options?.headers ?? {} });
    return Response.json({
      now: clock,
      ac: [
        { hex: 'abc123', lat: 31.5, lon: 35, alt_baro: 3000, seen_pos: 1 },
        { hex: 'def456', lat: 31.6, lon: 35, alt_baro: 3000, dbFlags: 1 },
      ],
    });
  });
  const regionFeed = regionFeedFromEnv(env);
  const flights = install(flightsProxy({ regionFeed }));
  const military = install(adsbLolProxy({ regionFeed }));
  const gnss = install(
    gnssIntegrityProxy({ regionFeed, monotonicNow: () => clock }),
  );
  return {
    calls,
    flights,
    military,
    gnss,
    advance: (ms) => (clock += ms),
  };
}

async function dayOfVisitors(s) {
  const views = [
    '?lat=31.4&lon=34.9',
    '?lat=33.1&lon=35.6',
    '?lat=29.6&lon=34.9',
  ];
  for (let t = 0; t < DAY_MS; t += 30_000) {
    for (const view of views) {
      await s.flights('/api/flights', view);
      await s.military('/api/military');
      await s.gnss('/api/gnss-integrity', view);
    }
    s.advance(30_000);
  }
}

for (const [name, env, limit] of [
  ['with a key', { GEV_ADSBLOL_API_KEY: 'test-key' }, 1000],
  ['without a key', { GEV_GNSS_POLL_SECONDS: '180' }, 500],
]) {
  test(`a day of visitors stays inside the adsb.lol limit ${name}`, async (t) => {
    const s = site(t, env);
    await dayOfVisitors(s);
    assert.ok(s.calls.length < limit, `${s.calls.length} reads`);
    assert.ok(s.calls.length > limit / 2, `${s.calls.length} reads`);
    assert.equal(
      s.calls[0].headers['x-api-key'],
      env.GEV_ADSBLOL_API_KEY,
    );
  });
}

test('one read serves civil flights, the military list and GNSS', async (t) => {
  const s = site(t);
  const flights = await s.flights('/api/flights', '?lat=31&lon=35');
  const military = await s.military('/api/military');
  const gnss = await s.gnss('/api/gnss-integrity', '?lat=31&lon=35');
  assert.equal(s.calls.length, 1);
  assert.equal(flights.headers['x-flight-source'], 'adsb.lol');
  assert.deepEqual(
    flights.json.states.map((state) => state[0]),
    ['abc123'],
  );
  assert.deepEqual(
    military.json.ac.map((aircraft) => aircraft.hex),
    ['def456'],
  );
  assert.equal(gnss.status, 200);
});

/** Made-up aircraft: `civ…` ids are civil, `mil…` ids are marked military. */
const markedPayload = () => ({
  now: Date.now(),
  ac: [
    { hex: 'civ001', dbFlags: 0 },
    { hex: 'mil001', dbFlags: 1 },
    { hex: 'mil003', dbFlags: 3, emergency: 'general' },
    { hex: 'mil009', dbFlags: 9 },
    { hex: 'civ002' },
    { hex: 'civ008', dbFlags: 8 },
  ].map((aircraft) => ({
    lat: 31.5,
    lon: 35,
    alt_baro: 3000,
    seen_pos: 1,
    t: 'TEST',
    flight: `CALL-${aircraft.hex}`,
    ...aircraft,
  })),
});

function assertOnlyCivil(flights) {
  assert.equal(flights.status, 200);
  assert.deepEqual(
    flights.json.states.map((state) => state[0]),
    ['civ001', 'civ002', 'civ008'],
  );
  // Nor in the type and emergency lists beside the states, or as a callsign.
  assert.equal(JSON.stringify(flights.json).includes('mil'), false);
  assert.equal(flights.headers['x-flight-count'], '3');
}

test('/api/flights never returns a record marked military, even on first sight', async (t) => {
  let reads = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    reads += 1;
    return Response.json(markedPayload());
  });
  const regionFeed = regionFeedFromEnv({});
  const flights = install(flightsProxy({ regionFeed }));
  // The very first request: no military list was asked for before it.
  assertOnlyCivil(await flights('/api/flights', '?lat=31&lon=35'));
  assert.equal(reads, 1);
});

test('the read around a view centre drops records marked military too', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json(markedPayload()),
  );
  // A fresh module, so no snapshot of another test is reused.
  const fresh = await import('./flights.js?military-point');
  const flights = install(fresh.flightsProxy());
  const first = await flights('/api/flights', '?lat=31&lon=35');
  assert.equal(first.headers['x-feed-cache'], 'MISS');
  assertOnlyCivil(first);
  // And from its own cache.
  const cached = await flights('/api/flights', '?lat=31&lon=35');
  assert.equal(cached.headers['x-feed-cache'], 'HIT');
  assertOnlyCivil(cached);
});

/** Everything an old deploy may still have set for OpenSky, made up. */
const OLD_OPENSKY_ENV = {
  GEV_OPENSKY: 'on',
  OPENSKY_AUTH_MODE: 'oauth',
  OPENSKY_CLIENT_ID: 'old-id',
  OPENSKY_CLIENT_SECRET: 'old-secret',
  OPENSKY_CREDENTIALS_FILE: '/nowhere/credentials.json',
  OPENSKY_USERNAME: 'old-user',
  OPENSKY_PASSWORD: 'old-password',
};

test('/api/flights only ever asks adsb.lol, which marks military aircraft, whatever is set or fails', async (t) => {
  for (const [name, value] of Object.entries(OLD_OPENSKY_ENV)) {
    const before = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (before === undefined) delete process.env[name];
      else process.env[name] = before;
    });
  }
  let clock = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => clock);
  t.mock.method(console, 'warn', () => {});
  t.mock.method(console, 'error', () => {});
  const answers = {
    good: () => Response.json(markedPayload()),
    empty: () => Response.json({ now: clock, ac: [] }),
    'too many requests': () => new Response('', { status: 429 }),
    'server error': () => new Response('', { status: 503 }),
    'not a snapshot': () => Response.json({}),
    offline: () => {
      throw new Error('offline');
    },
  };
  for (const [name, answer] of Object.entries(answers))
    for (const shared of [true, false]) {
      const asked = [];
      t.mock.method(globalThis, 'fetch', async (url) => {
        asked.push(new URL(url));
        return answer();
      });
      const { flightsProxy: fresh } = await import(
        `./flights.js?only-adsb-lol=${name}-${shared}`
      );
      const flights = install(
        fresh(shared ? { regionFeed: regionFeedFromEnv(process.env) } : {}),
      );
      // First sight, then after every cache and wait has run out.
      for (let i = 0; i < 3; i += 1) {
        const result = await flights('/api/flights', '?lat=31&lon=35');
        if (name === 'good') assertOnlyCivil(result);
        clock += 5 * 60 * 60_000;
      }
      assert.equal(asked.length, 3, `${name}: every round asked upstream`);
      for (const url of asked) {
        assert.equal(url.origin, 'https://api.adsb.lol', name);
        assert.match(url.pathname, /^\/v2\/lat\//, name);
      }
    }
});

test('no shipped code can reach OpenSky, whose records carry no military mark', () => {
  const root = new URL('../../../', import.meta.url);
  const files = globSync('{server,src,build,scripts}/**/*.{js,mjs,vue,sh}', {
    cwd: root,
  }).filter((file) => !file.endsWith('.test.mjs'));
  assert.ok(files.length > 500, `${files.length} files read`);
  const named = files.filter((file) =>
    /opensky-network|OPENSKY_|GEV_OPENSKY/.test(
      readFileSync(new URL(file, root), 'utf8'),
    ),
  );
  assert.deepEqual(named, []);
});

/** One made-up record with every kind of field the feed sends. */
const fullRecord = (hex) => ({
  hex,
  type: 'adsb_icao',
  flight: 'SECRET1',
  r: 'SECRET-REG',
  t: 'SECRET-TYPE',
  desc: 'SECRET DESC',
  ownOp: 'SECRET OP',
  lat: 31.5,
  lon: 35.25,
  lastPosition: { lat: 31.5, lon: 35.25 },
  gpsOkLat: 31.5,
  gpsOkLon: 35.25,
  alt_baro: 3000,
  alt_geom: 3100,
  gs: 250,
  track: 90,
  true_heading: 91,
  squawk: '1234',
  seen: 1,
  seen_pos: 1,
  dst: 12,
  dir: 45,
  version: 2,
  nic: 8,
  nac_p: 9,
  dbFlags: 1,
});

const idsOnly = (answer, ids) =>
  assert.deepEqual(answer.json, { ac: ids.map((hex) => ({ hex })) });

test('/api/military from the shared region read sends ids and nothing else', async (t) => {
  let now = 1_800_000_000_000;
  let up = true;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async () =>
    up
      ? Response.json({
          now,
          total: 2,
          msg: 'SECRET',
          ac: [fullRecord('aaaaa1'), { ...fullRecord('bbbbb2'), dbFlags: 0 }],
        })
      : new Response(JSON.stringify({ ac: [fullRecord('aaaaa1')] }), {
          status: 503,
        }),
  );
  const regionFeed = regionFeedFromEnv({});
  const military = install(adsbLolProxy({ regionFeed }));
  idsOnly(await military('/api/military'), ['aaaaa1']);
  // The last good read, once upstream fails and it counts as stale.
  up = false;
  now += regionFeed.ttlMs + 61_000;
  const stale = await military('/api/military');
  assert.equal(stale.headers['x-feed-cache'], 'STALE');
  idsOnly(stale, ['aaaaa1']);
  // And once it is too old to serve: an error, not an empty list.
  now += 60 * 60_000;
  const gone = await military('/api/military');
  assert.equal(gone.status, 502);
  assert.deepEqual(gone.json, { error: 'adsb.lol unavailable' });
});

test('/api/military straight from /v2/mil sends ids and nothing else, cached and stale too', async (t) => {
  let now = 1_800_000_000_000;
  let respond;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(console, 'warn', () => {});
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async () => respond());
  const list = { now, msg: 'SECRET', ac: [fullRecord('AAAAA1')] };
  const military = install(adsbLolProxy());
  const read = async (cache) => {
    const answer = await military('/api/military');
    assert.equal(answer.status, 200);
    assert.equal(answer.headers['x-feed-cache'], cache);
    idsOnly(answer, ['aaaaa1']);
  };
  respond = () => Response.json(list);
  await read('MISS');
  await read('HIT');
  now += 13_000;
  respond = () => new Response(JSON.stringify(list), { status: 503 });
  await read('STALE'); // the failing read
  await read('STALE'); // inside its cooldown
  now += 60_000;
  respond = () => {
    throw new Error('offline');
  };
  await read('STALE');
  // A good status without a list must not replace the known ids with none.
  respond = () => Response.json({ msg: 'SECRET' });
  await read('STALE');
});

test('/api/military never relays an upstream error body or passes a broken answer off as empty', async (t) => {
  t.mock.method(console, 'warn', () => {});
  t.mock.method(console, 'error', () => {});
  const secret = JSON.stringify({ ac: [fullRecord('aaaaa1')] });
  for (const status of [403, 429, 503]) {
    t.mock.method(
      globalThis,
      'fetch',
      async () => new Response(secret, { status }),
    );
    const answer = await install(adsbLolProxy())('/api/military');
    assert.equal(answer.status, status);
    assert.deepEqual(answer.json, { error: `adsb.lol HTTP ${status}` });
  }
  for (const body of ['{}', 'null', '[]', '{"ac":null}', 'not json']) {
    t.mock.method(globalThis, 'fetch', async () => new Response(body));
    const answer = await install(adsbLolProxy())('/api/military');
    assert.equal(answer.status, 502, body);
  }
});

test('the ids alone still load the military filter, and a list of unusable rows does not', async (t) => {
  let ac = [fullRecord('aaaaa1'), { lat: 31.5, lon: 35.25 }];
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ac }));
  const registryFor = () => {
    const military = install(adsbLolProxy());
    const source = createMilitarySource({
      fetchImpl: async (url) => {
        const { status, headers, json } = await military(url);
        return Response.json(json, { status, headers });
      },
    });
    return createMilitaryRegistry({ source });
  };
  const registry = registryFor();
  assert.equal(registry.isLoaded(), false);
  assert.equal(await registry.refreshMilitaryRegistryIfStale(), true);
  assert.equal(registry.isLoaded(), true, 'civil aircraft may now be drawn');
  assert.equal(registry.isMilitaryIcao('AAAAA1'), true);
  assert.equal(registry.isMilitaryIcao('bbbbb2'), false);
  // Nothing usable in a list that is not empty: unknown, so still closed.
  ac = [{ ...fullRecord('aaaaa1'), hex: 'SECRET' }];
  const broken = registryFor();
  assert.equal(await broken.refreshMilitaryRegistryIfStale(), false);
  assert.equal(broken.isLoaded(), false);
});

test('a read two minutes old is not called stale', async (t) => {
  const s = site(t);
  await s.gnss('/api/gnss-integrity', '?lat=31&lon=35');
  s.advance(110_000);
  const gnss = await s.gnss('/api/gnss-integrity', '?lat=31&lon=35');
  const military = await s.military('/api/military');
  assert.equal(gnss.headers['x-data-stale'], undefined);
  assert.equal(military.headers['x-feed-cache'], 'HIT');
});

test('a failed read is not retried early and old data expires', async (t) => {
  let clock = 1_800_000_000_000;
  let up = true;
  let calls = 0;
  const feed = createRegionFeed({
    anchor: { lat: 31, lon: 35 },
    ttlMs: 115_000,
    now: () => clock,
    fetchImpl: async () => {
      calls += 1;
      return up
        ? Response.json({ now: clock, ac: [] })
        : new Response('', { status: 429, headers: { 'retry-after': '600' } });
    },
  });
  await feed.read();
  up = false;
  clock += 120_000;
  assert.equal((await feed.read()).payload.ac.length, 0);
  clock += 300_000;
  await feed.read();
  assert.equal(calls, 2);
  clock += 15 * 60_000;
  await assert.rejects(feed.read(), { status: 429 });
});

test('the military route and the read around a view centre send the adsb.lol key', async (t) => {
  const saved = process.env.GEV_ADSBLOL_API_KEY;
  process.env.GEV_ADSBLOL_API_KEY = 'test-key';
  t.after(() => {
    if (saved === undefined) delete process.env.GEV_ADSBLOL_API_KEY;
    else process.env.GEV_ADSBLOL_API_KEY = saved;
  });
  t.mock.method(console, 'warn', () => {});
  const keys = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    keys.push(options.headers['x-api-key']);
    return Response.json({ now: Date.now(), ac: [] });
  });
  await install(adsbLolProxy())('/api/military');
  await install(flightsProxy())('/api/flights', '?lat=31&lon=35');
  assert.deepEqual(keys, ['test-key', 'test-key']);
});

test('after adsb.lol says too many requests, the feed waits longer each time, and a good read resets it', async (t) => {
  t.mock.method(console, 'warn', () => {});
  let clock = 1_800_000_000_000;
  let status = 429;
  const asked = [];
  const feed = createRegionFeed({
    anchor: { lat: 31, lon: 35 },
    ttlMs: 300_000,
    now: () => clock,
    fetchImpl: async () => {
      asked.push(clock);
      return status === 429
        ? new Response('', { status: 429 })
        : Response.json({ now: clock, ac: [] });
    },
  });
  const MIN = 60_000;
  await assert.rejects(feed.read());
  assert.equal(asked.length, 1);
  clock += 10 * MIN; // inside the 15 min wait: no new upstream read
  await assert.rejects(feed.read());
  assert.equal(asked.length, 1);
  clock += 6 * MIN; // 16 min after the first refusal
  await assert.rejects(feed.read());
  assert.equal(asked.length, 2);
  clock += 25 * MIN; // second refusal means a 30 min wait
  await assert.rejects(feed.read());
  assert.equal(asked.length, 2);
  clock += 6 * MIN;
  status = 200;
  await feed.read();
  assert.equal(asked.length, 3);
  status = 429;
  clock += 6 * MIN; // past the normal 5 min interval
  await feed.read().catch(() => {}); // the last good data may still be served
  assert.equal(asked.length, 4);
  clock += 14 * MIN; // the count was reset, so the wait is 15 min again
  await feed.read().catch(() => {});
  assert.equal(asked.length, 4);
  clock += 2 * MIN;
  await feed.read().catch(() => {});
  assert.equal(asked.length, 5);
});
