// Issue 61: private visitor counter (owner only).
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { cachePolicy } from './static-cache.js';
import {
  KEEP_DAYS,
  MIN_STATS_TOKEN_LENGTH,
  createVisitorStats,
  dayKey,
  isPageLoad,
  resolveStatsToken,
  visitorStatsFileFromEnv,
} from './visitor-stats.js';

const PASSWORD = 'correct horse: battery staple';
const TOKEN = 'a'.repeat(40);
const basic = (pw) => `Basic ${Buffer.from(`anyone:${pw}`).toString('base64')}`;

function fakeReq({
  url = '/',
  method = 'GET',
  ip = '203.0.113.7',
  headers = {},
} = {}) {
  return {
    url,
    method,
    socket: { remoteAddress: 'proxy' },
    headers: {
      'x-forwarded-for': `9.9.9.9, ${ip}`,
      'sec-fetch-dest': 'document',
      accept: 'text/html',
      'user-agent': 'Mozilla/5.0',
      ...headers,
    },
  };
}

function fakeRes() {
  const res = new EventEmitter();
  res.statusCode = 200;
  res.headers = {};
  res.body = '';
  res.setHeader = (name, value) => {
    res.headers[name.toLowerCase()] = value;
  };
  res.end = (body = '') => {
    res.body = String(body);
    res.emit('finish');
  };
  return res;
}

/** Run one request through the middleware, then finish it like sirv would. */
function load(stats, reqOptions, status = 200) {
  const req = fakeReq(reqOptions);
  const res = fakeRes();
  let passed = false;
  stats.middleware(req, res, () => {
    passed = true;
  });
  if (passed) {
    res.statusCode = status;
    res.emit('finish');
  }
  return { res, passed };
}

async function tempDir() {
  return mkdtemp(path.join(os.tmpdir(), 'gev-visits-'));
}

// The day, in Israel time.
const DAY1 = Date.parse('2026-12-21T10:00:00Z');
const DAY2 = Date.parse('2026-12-22T10:00:00Z');

test('days are Israel calendar days', () => {
  assert.equal(dayKey(Date.parse('2026-12-21T21:59:00Z')), '2026-12-21');
  assert.equal(dayKey(Date.parse('2026-12-21T22:01:00Z')), '2026-12-22');
});

test('only a real page load of / or /index.html counts', () => {
  assert.equal(isPageLoad(fakeReq()), true);
  assert.equal(isPageLoad(fakeReq({ url: '/?lang=he' })), true);
  assert.equal(isPageLoad(fakeReq({ url: '/index.html' })), true);
  for (const url of [
    '/api/flights',
    '/assets/app.js',
    '/wp-login.php',
    '/guest/x',
    '/api/visits/x',
  ])
    assert.equal(isPageLoad(fakeReq({ url })), false, url);
  assert.equal(isPageLoad(fakeReq({ method: 'HEAD' })), false);
  assert.equal(
    isPageLoad(fakeReq({ headers: { 'sec-fetch-dest': 'image' } })),
    false,
  );
  assert.equal(
    isPageLoad(fakeReq({ headers: { 'sec-fetch-dest': '', accept: '*/*' } })),
    false,
    'no fetch-dest header and no text/html: not a page',
  );
  assert.equal(
    isPageLoad(fakeReq({ headers: { 'sec-fetch-dest': '' } })),
    true,
    'older browsers without Sec-Fetch-Dest still count by Accept',
  );
});

test('counts loads and distinct visitors per day; API calls and errors do not count', () => {
  let now = DAY1;
  const stats = createVisitorStats({ file: null, now: () => now, log() {} });
  load(stats, { ip: '203.0.113.7' });
  load(stats, { ip: '203.0.113.7' });
  load(stats, { ip: '198.51.100.2' });
  load(stats, { ip: '198.51.100.2' }, 304);
  load(stats, { ip: '198.51.100.3' }, 500);
  load(stats, { url: '/api/flights', ip: '192.0.2.50' });
  const today = stats.snapshot().days['2026-12-21'];
  assert.equal(today.loads, 4);
  assert.equal(today.visitors, 2);
  now = DAY2;
  load(stats, { ip: '203.0.113.7' });
  const days = stats.snapshot().days;
  assert.equal(days['2026-12-22'].visitors, 1, 'a new day starts fresh');
  assert.equal(days['2026-12-21'].visitors, 2, 'yesterday is kept');
});

test('the visitor is the proxy-added address, so a forged header is not a new visitor', () => {
  const stats = createVisitorStats({ file: null, now: () => DAY1, log() {} });
  for (let i = 0; i < 5; i++)
    load(stats, {
      headers: { 'x-forwarded-for': `10.0.0.${i}, 203.0.113.7` },
    });
  assert.equal(stats.snapshot().days['2026-12-21'].visitors, 1);
});

test('obvious bots are counted apart and are not visitors', () => {
  const stats = createVisitorStats({ file: null, now: () => DAY1, log() {} });
  load(stats, { headers: { 'user-agent': 'Googlebot/2.1' } });
  load(stats, { headers: { 'user-agent': 'curl/8.0' }, ip: '192.0.2.9' });
  load(stats, {});
  const today = stats.snapshot().days['2026-12-21'];
  assert.equal(today.loads, 1);
  assert.equal(today.visitors, 1);
  assert.equal(today.bots, 2);
});

test('while a password is set, visits split into password and guest link', () => {
  const stats = createVisitorStats({
    file: null,
    now: () => DAY1,
    password: PASSWORD,
    log() {},
  });
  load(stats, { headers: { authorization: basic(PASSWORD) }, ip: '1.1.1.1' });
  load(stats, { headers: { authorization: basic(PASSWORD) }, ip: '1.1.1.1' });
  // The gate already let it through, so no password means the guest cookie.
  load(stats, { headers: { cookie: 'gev_guest=x' }, ip: '2.2.2.2' });
  const today = stats.snapshot().days['2026-12-21'];
  assert.deepEqual(
    {
      loads: today.loads,
      visitors: today.visitors,
      passwordLoads: today.passwordLoads,
      passwordVisitors: today.passwordVisitors,
      guestLoads: today.guestLoads,
      guestVisitors: today.guestVisitors,
    },
    {
      loads: 3,
      visitors: 2,
      passwordLoads: 2,
      passwordVisitors: 1,
      guestLoads: 1,
      guestVisitors: 1,
    },
  );
});

test('public mode has no password or guest split', () => {
  const stats = createVisitorStats({ file: null, now: () => DAY1, log() {} });
  load(stats, {});
  const today = stats.snapshot().days['2026-12-21'];
  assert.equal(today.passwordLoads, undefined);
  assert.equal(today.guestLoads, undefined);
});

test('nothing stored can identify a person: no addresses, hashes or salt in the file', async () => {
  const dir = await tempDir();
  try {
    const file = path.join(dir, 'visits.json');
    const stats = createVisitorStats({ file, now: () => DAY1, log() {} });
    load(stats, { ip: '203.0.113.7' });
    stats.flush();
    const text = await readFile(file, 'utf8');
    assert.equal(text.includes('203.0.113'), false);
    assert.equal(/[0-9a-f]{16,}/i.test(text), false, 'no hash or salt');
    assert.equal(text.includes('9.9.9.9'), false);
    const saved = JSON.parse(text);
    assert.equal(saved.days['2026-12-21'].visitors, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the salt rotates daily: the same address hashes differently on two days', () => {
  let now = DAY1;
  const stats = createVisitorStats({ file: null, now: () => now, log() {} });
  const first = stats.visitorHash('203.0.113.7');
  assert.equal(stats.visitorHash('203.0.113.7'), first, 'stable within a day');
  now = DAY2;
  assert.notEqual(stats.visitorHash('203.0.113.7'), first);
});

test('counts survive a restart (the volume file); the restart day is marked', async () => {
  const dir = await tempDir();
  try {
    const file = path.join(dir, 'visits.json');
    const before = createVisitorStats({ file, now: () => DAY1, log() {} });
    load(before, { ip: '1.1.1.1' });
    load(before, { ip: '2.2.2.2' });
    before.flush();
    const after = createVisitorStats({ file, now: () => DAY1, log() {} });
    load(after, { ip: '3.3.3.3' });
    const today = after.snapshot().days['2026-12-21'];
    assert.equal(today.loads, 3);
    assert.equal(today.visitors, 3);
    assert.equal(today.restarted, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('keeps about 90 days and ignores a broken file', async () => {
  const dir = await tempDir();
  try {
    const file = path.join(dir, 'visits.json');
    const days = {};
    for (let i = 0; i < 120; i++) {
      const d = new Date(DAY1 - i * 86400000).toISOString().slice(0, 10);
      days[d] = { loads: 1, visitors: 1 };
    }
    await writeFile(file, JSON.stringify({ version: 1, days }));
    const stats = createVisitorStats({ file, now: () => DAY1, log() {} });
    stats.flush();
    assert.equal(Object.keys(stats.snapshot().days).length, KEEP_DAYS);
    await writeFile(file, '{not json');
    const warnings = [];
    const fresh = createVisitorStats({
      file,
      now: () => DAY1,
      log() {},
      warn: (line) => warnings.push(line),
    });
    assert.deepEqual(fresh.snapshot().days, {});
    assert.equal(warnings.length, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('one summary line a day, with counts only', () => {
  let now = DAY1;
  const logs = [];
  const stats = createVisitorStats({
    file: null,
    now: () => now,
    log: (line) => logs.push(line),
  });
  load(stats, { ip: '203.0.113.7' });
  stats.tick();
  assert.equal(logs.length, 0, 'no line until the day ends');
  now = DAY2;
  stats.tick();
  stats.tick();
  assert.equal(logs.length, 1);
  assert.match(
    logs[0],
    /^\[visitor-stats\] 2026-12-21: 1 page load, 1 visitor/,
  );
  assert.equal(logs[0].includes('203.0.113'), false);
});

test('the stats view needs the exact token; otherwise it is the plain API 404', () => {
  const stats = createVisitorStats({
    file: null,
    now: () => DAY1,
    token: TOKEN,
    log() {},
  });
  load(stats, {});
  const ok = load(stats, { url: `/api/visits/${TOKEN}` });
  assert.equal(ok.passed, false);
  assert.equal(ok.res.statusCode, 200);
  assert.equal(ok.res.headers['cache-control'], 'no-store');
  assert.equal(ok.res.headers['x-robots-tag'], 'noindex');
  const body = JSON.parse(ok.res.body);
  assert.equal(body.days[0].day, '2026-12-21');
  assert.equal(body.days[0].visitors, 1);
  for (const url of [
    '/api/visits/',
    '/api/visits',
    `/api/visits/${TOKEN}x`,
    `/api/visits/${TOKEN.slice(1)}`,
  ]) {
    const wrong = load(stats, { url });
    assert.equal(wrong.passed, true, `${url} falls through to the API 404`);
  }
  assert.equal(
    stats.snapshot().days['2026-12-21'].loads,
    1,
    'the stats view is not a page load',
  );
});

test('without a token the stats view does not exist', () => {
  const stats = createVisitorStats({ file: null, now: () => DAY1, log() {} });
  assert.equal(load(stats, { url: `/api/visits/${TOKEN}` }).passed, true);
});

test('the token needs 24+ characters and is never logged', () => {
  const warnings = [];
  assert.equal(
    resolveStatsToken({ GEV_STATS_TOKEN: 'zq7xk' }, (l) => warnings.push(l)),
    '',
  );
  assert.equal(warnings.join('').includes('zq7xk'), false);
  assert.match(warnings[0], new RegExp(String(MIN_STATS_TOKEN_LENGTH)));
  assert.equal(resolveStatsToken({ GEV_STATS_TOKEN: ` ${TOKEN} ` }), TOKEN);
  assert.equal(resolveStatsToken({}), '');
});

test('file goes on the Railway volume next to the GNSS history', () => {
  const root = path.resolve('/repo');
  assert.equal(
    visitorStatsFileFromEnv({ RAILWAY_VOLUME_MOUNT_PATH: '/data' }, root),
    path.resolve('/data', 'visits.json'),
  );
  assert.equal(
    visitorStatsFileFromEnv({}, root),
    path.join(root, '.gev-cache', 'visits.json'),
  );
  assert.equal(visitorStatsFileFromEnv({ GEV_VISITS_FILE: 'off' }, root), null);
});

test('the stats route keeps its own cache header', () => {
  assert.equal(cachePolicy(`/api/visits/${TOKEN}`), null);
});

test('real server: gate first, page loads counted, stats with the token, API 404 without', async (t) => {
  const { mkdir } = await import('node:fs/promises');
  const { build, preview } = await import('vite');
  const { apiResponseHeadersPlugin } = await import('../../build/vite.js');
  const { makeFixtureRoot } = await import('../../src/tooling/fixtureRoot.mjs');
  const { apiNotFoundPlugin } = await import('./api-not-found.js');
  const { sitePasswordPlugin } = await import('./site-password.js');
  const { staticCachePlugin } = await import('./static-cache.js');
  const { visitorStatsPlugin } = await import('./visitor-stats.js');

  const root = await makeFixtureRoot('gev-visits-');
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'src'));
  await writeFile(
    path.join(root, 'src', 'app.js'),
    'document.title = "app";\n',
  );
  await writeFile(
    path.join(root, 'index.html'),
    '<!doctype html><title>Fixture</title><script type="module" src="/src/app.js"></script>',
  );
  const base = {
    root,
    configFile: false,
    envFile: false,
    publicDir: false,
    logLevel: 'silent',
  };
  await build(base);
  const env = { GEV_STATS_TOKEN: TOKEN, GEV_VISITS_FILE: 'visits.json' };
  const server = await preview({
    ...base,
    plugins: [
      apiResponseHeadersPlugin(),
      sitePasswordPlugin({ password: PASSWORD, hosted: true }),
      staticCachePlugin(),
      visitorStatsPlugin({ hosted: true, password: PASSWORD, env, root }),
      apiNotFoundPlugin(),
    ],
    preview: { host: '127.0.0.1', port: 0 },
  });
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const owner = {
    authorization: basic(PASSWORD),
    accept: 'text/html',
    'x-forwarded-for': '203.0.113.60',
  };

  assert.equal((await fetch(`${origin}/`)).status, 401, 'the gate runs first');
  assert.equal((await fetch(`${origin}/`, { headers: owner })).status, 200);
  assert.equal(
    (await fetch(`${origin}/wp-login.php`, { headers: owner })).status,
    200,
    'the HTML fallback answers a probe',
  );
  const wrong = await fetch(`${origin}/api/visits/${TOKEN}x`, {
    headers: owner,
  });
  assert.equal(wrong.status, 404);
  assert.deepEqual(await wrong.json(), { error: 'Unknown API route' });
  const ok = await fetch(`${origin}/api/visits/${TOKEN}`, { headers: owner });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  const [today] = (await ok.json()).days;
  assert.equal(today.loads, 1, 'only the / load counted, not the probe');
  assert.equal(today.passwordVisitors, 1);
});
