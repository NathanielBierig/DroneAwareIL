import test from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { gnssIntegrityProxy } from '../gnssIntegrity.js';
import { adsbLolProxy } from './adsb-lol.js';
import { flightsProxy } from './flights.js';
import { createRegionFeed } from './regionFeed.js';
import { regionFeedFromEnv } from '../aircraftFeed.js';
import { civilSnapshot, isMilitaryRecord } from './militaryFilter.js';
import { localProviderPlugins } from '../local.js';
import { statesMilitaryFilter } from '../../../src/sources/live/militaryFilter.js';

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
  const military = install(adsbLolProxy());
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

test('one read serves civil flights and GNSS, and the retired military list asks nothing', async (t) => {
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
  assertRefused(military);
  assert.equal(gnss.status, 200);
});

/** What /api/military answers, whatever the feed holds. */
function assertRefused(answer) {
  assert.equal(answer.status, 410);
  assert.deepEqual(answer.json, {
    error: 'This list is no longer published. Reload the page.',
  });
  assert.equal(answer.headers['cache-control'], 'no-store');
}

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
  assert.equal(statesMilitaryFilter(flights.json), true);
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

test('/api/military is refused whatever the feed holds or does, and asks nothing', async (t) => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls += 1;
    return Response.json({ ac: [fullRecord('aaaaa1')] });
  });
  const regionFeed = regionFeedFromEnv({});
  await regionFeed.read();
  // A composition that still passes the feed gets the same refusal.
  for (const plugin of [adsbLolProxy(), adsbLolProxy({ regionFeed })]) {
    const military = install(plugin);
    assertRefused(await military('/api/military'));
    assertRefused(await military('/api/military', '?hex=aaaaa1'));
  }
  assert.equal(calls, 1, 'only the region read itself');
});

test('no public response holds the id of a marked aircraft, from any route, header or log', async (t) => {
  const ids = ['ae0a01', 'ae0a02', 'ae0a03'];
  const secret = /ae0a0|SECRET/i;
  let now = 1_800_000_000_000;
  let up = true;
  t.mock.method(Date, 'now', () => now);
  const logged = [];
  for (const level of ['log', 'info', 'warn', 'error', 'debug'])
    t.mock.method(console, level, (...args) =>
      logged.push(args.map((arg) => arg?.stack ?? String(arg)).join(' ')),
    );
  const upstream = () => ({
    now,
    msg: 'SECRET',
    ac: [
      fullRecord(ids[0]),
      { ...fullRecord(' AE0A02 '), dbFlags: 3 },
      { hex: ids[2], dbFlags: 1, seen: 3 }, // no position
      {
        ...fullRecord('738abc'),
        flight: 'ELY1',
        r: '4X-ABC',
        t: 'B738',
        dbFlags: 0,
      },
    ],
  });
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (new URL(url).hostname !== 'api.adsb.lol') throw new Error('offline');
    return up
      ? Response.json(upstream())
      : new Response(JSON.stringify(upstream()), { status: 503 });
  });
  for (const name of ['GEV_GNSS_POLLER', 'GEV_GNSS_HISTORY_FILE']) {
    const before = process.env[name];
    process.env[name] = 'off';
    t.after(() => {
      if (before === undefined) delete process.env[name];
      else process.env[name] = before;
    });
  }
  const routes = new Map();
  for (const plugin of [localProviderPlugins(), flightsProxy()].flat())
    plugin?.configureServer?.({
      middlewares: {
        use: (path, handler) =>
          typeof path === 'string' &&
          routes.set(routes.has(path) ? `${path}#` : path, handler),
      },
      httpServer: { once() {}, on() {} },
      config: { root: process.cwd(), logger: console, env: {} },
    });
  assert.ok(routes.has('/api/flights#'), 'the read around a view centre too');
  for (const path of ['/api/flights', '/api/military', '/api/gnss-integrity'])
    assert.ok(routes.has(path), path);
  const ask = async (path, url) => {
    let body = '';
    const headers = [];
    let status = 200;
    const done = new Promise((resolve) => {
      const res = {
        headersSent: false,
        destroyed: false,
        on() {},
        once() {},
        setHeader: (k, v) => headers.push(`${k}: ${v}`),
        getHeader() {},
        writeHead(code, extra = {}) {
          status = code;
          for (const [k, v] of Object.entries(extra)) this.setHeader(k, v);
          return this;
        },
        write: (chunk) => (body += String(chunk)),
        end(chunk = '') {
          body += String(chunk);
          resolve();
        },
        set statusCode(code) {
          status = code;
        },
        get statusCode() {
          return status;
        },
      };
      Promise.resolve(
        routes.get(path)(
          {
            method: 'GET',
            url,
            headers: { host: 'localhost' },
            socket: { remoteAddress: '127.0.0.1' },
            on() {},
            once() {},
          },
          res,
          () => resolve(),
        ),
      ).catch(() => resolve());
    });
    await done;
    return { status, text: `${headers.join('\n')}\n${body}` };
  };
  const paths = [...routes.keys()].filter((path) => path.startsWith('/api/'));
  assert.ok(paths.length > 10, `${paths.length} routes`);
  let civilSeen = 0;
  // Fresh, then from cache, then upstream failing, then nothing left to serve.
  for (const [step, wait] of [
    ['fresh', 0],
    ['cached', 1000],
    ['failing', 6 * 60_000],
    ['expired', 60 * 60_000],
  ]) {
    now += wait;
    up = step === 'fresh' || step === 'cached';
    for (const path of paths)
      for (const url of [
        '/?lat=31.5&lon=35.25',
        '/?lat=31.5&lon=35.25&res=5',
        '/last24',
        '/recent',
        '/track',
      ]) {
        const { status, text } = await ask(path, url);
        assert.doesNotMatch(text, secret, `${step} ${path}${url}`);
        if (path.startsWith('/api/flights') && url === '/?lat=31.5&lon=35.25') {
          if (step === 'expired') assert.equal(status, 502, path);
          else if (text.includes('738abc')) civilSeen += 1;
        }
      }
  }
  assert.equal(civilSeen, 6, 'the civil aircraft was served by both reads');
  for (const line of logged) assert.doesNotMatch(line, secret);
});

test('an aircraft marked in one read stays hidden when a later read drops the mark', async (t) => {
  let now = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => now);
  let ac = [fullRecord('ae0b01'), { ...fullRecord('738abd'), dbFlags: 0 }];
  t.mock.method(globalThis, 'fetch', async () => Response.json({ now, ac }));
  const regionFeed = regionFeedFromEnv({});
  // Noted by the read itself, though no visitor asked for flights then.
  await regionFeed.read();
  now += regionFeed.ttlMs + 1;
  ac = ac.map((aircraft) => ({
    ...aircraft,
    hex: aircraft.hex.toUpperCase(),
    dbFlags: undefined,
  }));
  const flights = install(flightsProxy({ regionFeed }));
  const answer = await flights('/api/flights');
  assert.deepEqual(
    answer.json.states.map((state) => state[0]),
    ['738abd'],
  );
});

test('a mark that cannot be read hides the aircraft; a missing or clear one does not', () => {
  for (const dbFlags of ['1', '0', 'mil', true, {}, [], 1.5, NaN, 1, 3, 9])
    assert.equal(isMilitaryRecord({ dbFlags }), true, String(dbFlags));
  for (const dbFlags of [undefined, null, 0, 2, 8])
    assert.equal(isMilitaryRecord({ dbFlags }), false, String(dbFlags));
});

test('a read without an aircraft list is an error on both paths, never a filtered empty sky', async (t) => {
  t.mock.method(console, 'warn', () => {});
  for (const payload of [undefined, null, {}, { ac: null }, { ac: {} }])
    assert.throws(() => civilSnapshot(payload, 1), /invalid_snapshot/);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ now: 1 }));
  const fresh = await import('./flights.js?no-list');
  for (const plugin of [
    fresh.flightsProxy(),
    fresh.flightsProxy({ regionFeed: regionFeedFromEnv({}) }),
  ]) {
    const answer = await install(plugin)('/api/flights', '?lat=31&lon=35');
    assert.equal(answer.status, 502);
    assert.equal(statesMilitaryFilter(answer.json), false);
  }
});

test('the filter statement names the read it was made from', () => {
  const now = 1_800_000_000_000;
  const { time, civilOnly } = civilSnapshot({ now, ac: [] }, 5);
  assert.equal(time, now / 1000);
  assert.deepEqual(civilOnly, { applied: true, readTime: time });
  // An answer without its own time is dated by when it was read.
  assert.equal(civilSnapshot({ ac: [] }, now).civilOnly.readTime, time);
});

test('a read two minutes old is not called stale', async (t) => {
  const s = site(t);
  await s.gnss('/api/gnss-integrity', '?lat=31&lon=35');
  s.advance(110_000);
  const gnss = await s.gnss('/api/gnss-integrity', '?lat=31&lon=35');
  assert.equal(gnss.headers['x-data-stale'], undefined);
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

test('the read around a view centre sends the adsb.lol key', async (t) => {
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
  await install(flightsProxy())('/api/flights', '?lat=31&lon=35');
  assert.deepEqual(keys, ['test-key']);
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
