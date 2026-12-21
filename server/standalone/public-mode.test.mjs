// Issue 60: public mode, browser caching, per-visitor /api limit, and key
// setup locked for visitors.
import assert from 'node:assert/strict';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { build, preview } from 'vite';
import { apiResponseHeadersPlugin } from '../../build/vite.js';
import { resolveTrustedPeers } from '../../scripts/docker-start.mjs';
import { makeFixtureRoot } from '../../src/tooling/fixtureRoot.mjs';
import { apiNotFoundPlugin } from './api-not-found.js';
import {
  API_LIMIT_PER_WINDOW,
  API_WINDOW_MS,
  apiRateLimitMiddleware,
  apiRateLimitPlugin,
  proxyHeaderShape,
  resolveApiLimit,
} from './api-rate-limit.js';
import { clientIp, trustedProxyHops } from './client-ip.js';
import { keySetupEndpoint } from './key-setup.js';
import {
  isPublicMode,
  resolveSitePassword,
  sitePasswordPlugin,
} from './site-password.js';
import {
  DAY,
  IMMUTABLE,
  REVALIDATE,
  cachePolicy,
  staticCacheMiddleware,
  staticCachePlugin,
} from './static-cache.js';

const PASSWORD = 'correct horse: battery staple';

// 1. Public mode switch.

test('GEV_PUBLIC opens a hosted site with no password', () => {
  const logs = [];
  assert.equal(
    resolveSitePassword({ GEV_HOSTED: '1', GEV_PUBLIC: '1' }, (line) =>
      logs.push(line),
    ),
    '',
  );
  assert.equal(
    resolveSitePassword(
      { RAILWAY_PROJECT_ID: 'p', GEV_PUBLIC: 'true' },
      () => {},
    ),
    '',
    'on Railway too',
  );
  assert.match(logs.join('\n'), /public mode/);
});

test('public mode ignores a leftover password and never logs it', () => {
  const logs = [];
  assert.equal(
    resolveSitePassword(
      { GEV_HOSTED: '1', GEV_PUBLIC: 'yes', GEV_SITE_PASSWORD: PASSWORD },
      (line) => logs.push(line),
    ),
    '',
  );
  assert.match(logs.join('\n'), /ignored/);
  assert.equal(logs.join('\n').includes(PASSWORD), false);
});

test('without an exact GEV_PUBLIC on-word, hosted still refuses to start with no password', () => {
  for (const value of [
    undefined,
    '',
    '0',
    'false',
    'off',
    'public',
    'yes please',
  ])
    assert.throws(
      () => resolveSitePassword({ GEV_HOSTED: '1', GEV_PUBLIC: value }),
      /not set/,
      String(value),
    );
  assert.equal(isPublicMode({ GEV_PUBLIC: ' ON ' }), true);
});

test('a password without GEV_PUBLIC still gates, so the guest link keeps working', () => {
  assert.equal(
    resolveSitePassword({ GEV_HOSTED: '1', GEV_SITE_PASSWORD: PASSWORD }),
    PASSWORD,
  );
});

// 3. Visitor address and /api limit.

const req = (url, headers = {}, remoteAddress = '10.0.0.1') => ({
  url,
  method: 'GET',
  headers,
  socket: { remoteAddress },
});

function fakeResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    end(body) {
      this.body = body;
    },
  };
}

function hit(middleware, request) {
  const res = fakeResponse();
  let passed = false;
  middleware(request, res, () => {
    passed = true;
  });
  return { passed, res };
}

test('the visitor address is the proxy-added X-Forwarded-For entry, not a typed one', () => {
  const xff = (value) => req('/api/x', { 'x-forwarded-for': value });
  assert.equal(
    clientIp(xff('1.1.1.1, 203.0.113.9'), { hosted: true }),
    '203.0.113.9',
  );
  assert.equal(clientIp(xff('203.0.113.9'), { hosted: true }), '203.0.113.9');
  assert.equal(
    clientIp(xff('1.1.1.1, 203.0.113.9, 10.1.2.3'), { hosted: true, hops: 2 }),
    '203.0.113.9',
    'one internal hop skipped',
  );
  assert.equal(
    clientIp(req('/api/x', { 'x-real-ip': '1.1.1.1' }), { hosted: true }),
    '10.0.0.1',
    'X-Real-IP is never trusted',
  );
  assert.equal(
    clientIp(xff('1.1.1.1'), { hosted: false }),
    '10.0.0.1',
    'off a host the socket peer decides',
  );
  assert.equal(trustedProxyHops({}), 1);
  assert.equal(trustedProxyHops({ GEV_TRUSTED_PROXY_HOPS: '2' }), 2);
  assert.equal(trustedProxyHops({ GEV_TRUSTED_PROXY_HOPS: 'lots' }), 1);
  // Railway sends [visitor, Railway edge] (measured live 2026-12-21).
  assert.equal(trustedProxyHops({ RAILWAY_SERVICE_ID: 'svc' }), 2);
  assert.equal(
    trustedProxyHops({
      RAILWAY_SERVICE_ID: 'svc',
      GEV_TRUSTED_PROXY_HOPS: '1',
    }),
    1,
  );
  assert.equal(
    clientIp(
      { headers: { 'x-forwarded-for': '198.51.100.7, 203.0.113.50' } },
      { hosted: true, hops: trustedProxyHops({ RAILWAY_SERVICE_ID: 'svc' }) },
    ),
    '198.51.100.7',
    'on Railway the visitor entry, not the changing edge entry',
  );
});

test('a burst from one address gets 429 with Retry-After; other visitors do not', () => {
  let clock = 1_000_000;
  const limit = apiRateLimitMiddleware({ now: () => clock, log: () => {} });
  const from = (ip, typed = '6.6.6.6') =>
    req('/api/flights', { 'x-forwarded-for': `${typed}, ${ip}` });
  for (let i = 0; i < API_LIMIT_PER_WINDOW; i += 1)
    assert.equal(hit(limit, from('198.51.100.7', `9.9.9.${i}`)).passed, true);
  clock += 20_000;
  const { passed, res } = hit(limit, from('198.51.100.7', '8.8.8.8'));
  assert.equal(
    passed,
    false,
    'a forged leftmost entry does not reset the count',
  );
  assert.equal(res.statusCode, 429);
  assert.equal(res.headers['retry-after'], '40');
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.match(res.body, /Too many requests/);
  assert.equal(
    hit(limit, from('198.51.100.8')).passed,
    true,
    'another visitor',
  );
  assert.equal(
    hit(limit, req('/index.html', { 'x-forwarded-for': '198.51.100.7' }))
      .passed,
    true,
    'only /api is limited',
  );
  clock += 40_000;
  assert.equal(
    hit(limit, from('198.51.100.7')).passed,
    true,
    'the window ends',
  );
});

test('/api in any spelling the router accepts is limited', () => {
  const limit = apiRateLimitMiddleware({ limit: 10, log: () => {} });
  const paths = ['/API/flights', '/api', '/api.json', '/api/x?y=1'];
  for (let i = 0; i < 10; i += 1) hit(limit, req(paths[i % paths.length]));
  for (const path of paths)
    assert.equal(hit(limit, req(path)).res.statusCode, 429, path);
});

test('a normal session with refreshes never meets the limit', () => {
  let clock = 0;
  const limit = apiRateLimitMiddleware({ now: () => clock, log: () => {} });
  const visitor = req('/api/flights', { 'x-forwarded-for': '198.51.100.20' });
  // Measured 2026-12-21: a page load makes 16 /api requests, an idle tab
  // about 2 a minute, a pan or zoom to a new area about 6. Here: a load and
  // five reloads plus 20 map moves, all in one minute, then 30 minutes of a
  // busy tab at 60 a minute.
  for (let reload = 0; reload < 6; reload += 1)
    for (let i = 0; i < 16; i += 1)
      assert.equal(hit(limit, visitor).passed, true);
  for (let move = 0; move < 20; move += 1)
    for (let i = 0; i < 6; i += 1)
      assert.equal(hit(limit, visitor).passed, true);
  for (let minute = 1; minute <= 30; minute += 1) {
    clock = minute * API_WINDOW_MS;
    for (let i = 0; i < 60; i += 1)
      assert.equal(hit(limit, visitor).passed, true);
  }
});

test('the first hosted /api request logs the proxy header shape once, never an address', () => {
  const logs = [];
  const limit = apiRateLimitMiddleware({ log: (line) => logs.push(line) });
  hit(limit, req('/index.html', { 'x-forwarded-for': '198.51.100.30' }));
  assert.equal(logs.length, 0, 'not for pages');
  hit(
    limit,
    req('/api/flights', {
      'x-forwarded-for': '6.6.6.6, 198.51.100.30',
      'x-real-ip': '198.51.100.30',
    }),
  );
  hit(limit, req('/api/flights', { 'x-forwarded-for': '198.51.100.31' }));
  const headerLines = logs.filter((l) => l.includes('proxy headers'));
  assert.equal(headerLines.length, 1, 'once');
  assert.match(headerLines[0], /2 X-Forwarded-For entries, X-Real-IP present/);
  for (const line of logs)
    assert.equal(/\d+\.\d+\.\d+\.\d+/.test(line), false, 'no address');
  assert.match(
    proxyHeaderShape(req('/api/x')),
    /NO X-Forwarded-For.*code change/,
  );
  const quiet = [];
  hit(
    apiRateLimitMiddleware({ hosted: false, log: (l) => quiet.push(l) }),
    req('/api/x'),
  );
  assert.equal(quiet.length, 0, 'off a host nothing is logged');
});

test('the limit can be tuned but not switched off or set absurdly', () => {
  assert.equal(resolveApiLimit({}), 300);
  assert.equal(resolveApiLimit({ GEV_API_LIMIT_PER_MIN: '300' }), 300);
  for (const bad of ['0', '5', '999999', 'many'])
    assert.equal(resolveApiLimit({ GEV_API_LIMIT_PER_MIN: bad }), 300, bad);
});

// 2. Browser caching.

test('cache policy: hashed assets forever, Cesium and models a day, everything else revalidates', () => {
  assert.equal(cachePolicy('/assets/main-D_C458S4.js'), IMMUTABLE);
  assert.equal(cachePolicy('/assets/main-ADVbLTU4.css?x=1'), IMMUTABLE);
  assert.equal(cachePolicy('/cesium/Cesium.js'), DAY);
  assert.equal(cachePolicy('/cesium/Workers/x.js'), DAY);
  assert.equal(cachePolicy('/models/fleet/a320.glb'), DAY);
  assert.equal(cachePolicy('/icons/icon-192.png'), DAY);
  for (const page of [
    '/',
    '/index.html',
    '/briefing.html',
    '/manifest.webmanifest',
    '/logo.svg',
  ])
    assert.equal(cachePolicy(page), REVALIDATE, page);
  for (const own of ['/api/flights', '/API', '/mcp', '/guest/abc'])
    assert.equal(cachePolicy(own), null, own);
  assert.equal(IMMUTABLE.includes('immutable'), true);
  assert.equal(REVALIDATE, 'no-cache');
});

test('the policy replaces the file server header, and errors are never cached', () => {
  const sent = (url, status, headers) => {
    const res = {
      headers: {},
      setHeader(name, value) {
        this.headers[name.toLowerCase()] = value;
      },
      writeHead(code, obj) {
        this.code = code;
        this.obj = obj;
      },
    };
    staticCacheMiddleware()(req(url), res, () => {});
    res.writeHead(status, headers);
    return res;
  };
  const ok = sent('/assets/a-123.js', 200, {
    'Cache-Control': 'no-cache',
    ETag: 'W/"1"',
  });
  assert.equal(ok.headers['cache-control'], IMMUTABLE);
  assert.equal(ok.obj['Cache-Control'], undefined, 'sirv header dropped');
  assert.equal(ok.obj.ETag, 'W/"1"');
  assert.equal(
    sent('/assets/a-123.js', 304).headers['cache-control'],
    IMMUTABLE,
  );
  assert.equal(
    sent('/assets/gone.js', 404).headers['cache-control'],
    'no-store',
  );
  assert.equal(
    sent('/assets/gone.js', 200, { 'Content-Type': 'text/html;charset=utf-8' })
      .headers['cache-control'],
    REVALIDATE,
    'the index.html fallback for a missing asset is not kept',
  );
  assert.equal(sent('/api/flights', 200).headers['cache-control'], undefined);
});

// Real built-preview server, configured as the hosted public site.

test('hosted public preview: no prompt, cached assets, limited /api, no key setup', async (t) => {
  const root = await makeFixtureRoot('gev-public-mode-');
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
  const [asset] = (await readdir(path.join(root, 'dist', 'assets'))).filter(
    (name) => name.endsWith('.js'),
  );
  const env = {
    GEV_HOSTED: '1',
    GEV_PUBLIC: '1',
    GEV_API_LIMIT_PER_MIN: '20',
  };
  const server = await preview({
    ...base,
    plugins: [
      apiResponseHeadersPlugin(),
      sitePasswordPlugin({
        password: resolveSitePassword(env, () => {}),
        hosted: true,
      }),
      apiRateLimitPlugin({ hosted: true, env }),
      staticCachePlugin(),
      keySetupEndpoint(),
      {
        name: 'fixture-api',
        configurePreviewServer(s) {
          s.middlewares.use('/api/ping', (_req, res) => {
            res.setHeader('Content-Type', 'application/json');
            res.end('{"ok":true}');
          });
        },
      },
      apiNotFoundPlugin(),
    ],
    preview: { host: '127.0.0.1', port: 0 },
  });
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;

  const page = await fetch(`${origin}/`);
  assert.equal(page.status, 200, 'no password prompt');
  assert.equal(page.headers.get('www-authenticate'), null);
  assert.equal(page.headers.get('cache-control'), REVALIDATE);

  const file = await fetch(`${origin}/assets/${asset}`);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('cache-control'), IMMUTABLE);
  const again = await fetch(`${origin}/assets/${asset}`, {
    headers: { 'if-none-match': file.headers.get('etag') },
  });
  assert.equal(again.status, 304);
  assert.equal(again.headers.get('cache-control'), IMMUTABLE);
  const missing = await fetch(`${origin}/assets/missing-x.js`);
  assert.notEqual(
    missing.headers.get('cache-control'),
    IMMUTABLE,
    'a missing asset (HTML fallback or 404) is never kept',
  );

  const setup = await fetch(`${origin}/api/setup/status`, {
    headers: { 'x-forwarded-for': '192.0.2.200' },
  });
  assert.equal(setup.status, 404, 'Provider Settings is not mounted');
  const keys = await fetch(`${origin}/api/setup/keys`, {
    method: 'POST',
    headers: {
      'x-forwarded-for': '192.0.2.200',
      'content-type': 'application/json',
    },
    body: '{"OPENAI_API_KEY":"x"}',
  });
  assert.equal(keys.status, 404, 'no key can be written');
  assert.equal(
    resolveTrustedPeers({
      env: { ...env, GEV_KEY_SETUP_TRUSTED_PEERS: '10.0.0.5' },
      routeTable: '',
    }),
    '',
    'public mode trusts no address, even one the operator names',
  );

  const visitor = { 'x-forwarded-for': '203.0.113.50' };
  const statuses = [];
  for (let i = 0; i < 21; i += 1)
    statuses.push(
      (await fetch(`${origin}/api/ping`, { headers: visitor })).status,
    );
  assert.deepEqual(statuses.slice(0, 20), Array(20).fill(200));
  const limited = await fetch(`${origin}/api/ping`, {
    headers: { 'x-forwarded-for': '1.2.3.4, 203.0.113.50' },
  });
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) >= 1);
  assert.equal(limited.headers.get('x-content-type-options'), 'nosniff');
  const other = await fetch(`${origin}/api/ping`, {
    headers: { 'x-forwarded-for': '203.0.113.51' },
  });
  assert.equal(other.status, 200, 'another visitor is unaffected');
});
