import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { resolveTrustedPeers } from '../../scripts/docker-start.mjs';
import {
  GUEST_COOKIE,
  GUEST_MAX_WRONG_PER_CLIENT,
  GUEST_WINDOW_MS,
  HOST_MARKERS,
  MIN_GUEST_TOKEN_LENGTH,
  MIN_HOSTED_PASSWORD_LENGTH,
  guardUpgrades,
  isAuthorized,
  isHostedMode,
  resolveGuestToken,
  resolveSitePassword,
  sitePasswordMiddleware,
  sitePasswordPlugin,
} from './site-password.js';
import { standaloneConfig } from './vite.config.js';

const PASSWORD = 'correct horse: battery staple';
const basic = (user, password) =>
  `Basic ${Buffer.from(`${user}:${password}`, 'utf8').toString('base64')}`;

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

function run(middleware, url, authorization, extra = {}) {
  const req = {
    url,
    method: 'GET',
    socket: { remoteAddress: '203.0.113.9' },
    headers: { ...(authorization ? { authorization } : {}), ...extra },
  };
  const res = fakeResponse();
  let passed = false;
  middleware(req, res, () => {
    passed = true;
  });
  return { passed, res };
}

test('no password or a wrong one gets 401 on pages, assets and /api', () => {
  const gate = sitePasswordMiddleware(PASSWORD);
  for (const url of [
    '/',
    '/briefing.html',
    '/@vite/client',
    '/cesium/Cesium.js',
    '/api/gnss/hexes',
  ]) {
    for (const authorization of [
      undefined,
      basic('owner', 'wrong'),
      basic('owner', ''),
      'Basic !!!not-base64',
      `Basic ${Buffer.from('no-colon').toString('base64')}`,
      `Bearer ${PASSWORD}`,
    ]) {
      const { passed, res } = run(gate, url, authorization);
      assert.equal(passed, false, `${url} with ${authorization} must not pass`);
      assert.equal(res.statusCode, 401);
      assert.match(
        res.headers['www-authenticate'],
        /^Basic realm="DroneAwareIL", charset="UTF-8"$/,
      );
      assert.equal(res.headers['cache-control'], 'no-store');
      assert.equal(res.headers['x-content-type-options'], 'nosniff');
      assert.doesNotMatch(
        String(res.body),
        /battery/,
        'the password is never echoed',
      );
    }
  }
});

test('the right password passes with any user name, colons included', () => {
  const gate = sitePasswordMiddleware(PASSWORD);
  for (const user of ['owner', '', 'anyone']) {
    const { passed, res } = run(gate, '/api/gnss/hexes', basic(user, PASSWORD));
    assert.equal(passed, true);
    assert.equal(res.statusCode, 200);
  }
  assert.equal(
    isAuthorized(basic('a', `${PASSWORD}x`), PASSWORD),
    false,
    'a longer password fails',
  );
  assert.equal(
    isAuthorized(basic('a', PASSWORD.slice(0, -1)), PASSWORD),
    false,
    'a shorter one fails',
  );
});

test('hosted mode refuses to start without a long enough password', () => {
  assert.throws(
    () => resolveSitePassword({ GEV_HOSTED: '1' }),
    /GEV_SITE_PASSWORD is not set/,
  );
  assert.throws(
    () => resolveSitePassword({ GEV_HOSTED: 'true', GEV_SITE_PASSWORD: '' }),
    /not set/,
  );
  assert.throws(
    () =>
      resolveSitePassword({
        GEV_HOSTED: 'on',
        GEV_SITE_PASSWORD: 'x'.repeat(MIN_HOSTED_PASSWORD_LENGTH - 1),
      }),
    /at least 12 characters/,
  );
  assert.equal(
    resolveSitePassword({ GEV_HOSTED: '1', GEV_SITE_PASSWORD: PASSWORD }),
    PASSWORD,
  );
});

test('a Railway deployment counts as hosted even without GEV_HOSTED', () => {
  for (const marker of HOST_MARKERS) {
    assert.equal(isHostedMode({ [marker]: 'abc-123' }), true, marker);
    assert.throws(
      () => resolveSitePassword({ [marker]: 'abc-123' }),
      /not set/,
      marker,
    );
  }
  assert.equal(
    isHostedMode({ RAILWAY_PROJECT_ID: '  ' }),
    false,
    'a blank marker is not a host',
  );
  assert.equal(
    resolveTrustedPeers({ env: { RAILWAY_SERVICE_ID: 's' }, routeTable: '' }),
    '',
  );
});

test('outside hosted mode the gate follows the password alone', () => {
  assert.equal(resolveSitePassword({}), '', 'no password, no gate');
  assert.equal(resolveSitePassword({ GEV_HOSTED: '0' }), '');
  assert.equal(
    resolveSitePassword({ GEV_SITE_PASSWORD: 'short' }),
    'short',
    'a local password still gates',
  );
});

test('the plugin goes in front of every other middleware, in dev and preview', () => {
  const plugin = sitePasswordPlugin({ password: PASSWORD });
  assert.equal(plugin.enforce, 'pre');
  for (const hook of ['configureServer', 'configurePreviewServer']) {
    const stack = [{ route: '', handle: () => {} }];
    plugin[hook]({ middlewares: { stack }, httpServer: null });
    assert.equal(stack.length, 2);
    const { passed, res } = run(stack[0].handle, '/', undefined);
    assert.equal(passed, false, `${hook}: the first middleware is the gate`);
    assert.equal(res.statusCode, 401);
  }
  const stack = [];
  sitePasswordPlugin({ password: '' }).configureServer({
    middlewares: { stack },
    httpServer: null,
  });
  assert.equal(stack.length, 0, 'no password installs nothing');
});

test('hosted mode switches live reload off', () => {
  assert.deepEqual(
    sitePasswordPlugin({ password: PASSWORD, hosted: true }).config(),
    {
      server: { hmr: false },
    },
  );
  assert.equal(sitePasswordPlugin({ password: PASSWORD }).config(), undefined);
});

test('WebSocket upgrades need the password too', () => {
  const server = new EventEmitter();
  const reached = [];
  server.on('upgrade', (req) => reached.push(req.headers.authorization));
  guardUpgrades(server, PASSWORD);
  let written = '';
  const socket = { end: (text) => (written = text) };
  server.emit('upgrade', { headers: {} }, socket, Buffer.alloc(0));
  assert.match(written, /^HTTP\/1\.1 401 Unauthorized/);
  assert.deepEqual(reached, [], 'no other listener sees a refused upgrade');
  server.emit(
    'upgrade',
    { headers: { authorization: basic('u', PASSWORD) } },
    socket,
    Buffer.alloc(0),
  );
  assert.equal(reached.length, 1);
});

test('the standalone config puts the gate first and refuses hosted mode without a password', () => {
  const saved = { ...process.env };
  try {
    process.env.GEV_HOSTED = '1';
    process.env.GEV_SITE_PASSWORD = '';
    assert.throws(
      () => standaloneConfig({ command: 'serve', mode: 'test' }),
      /not set/,
    );

    process.env.GEV_SITE_PASSWORD = PASSWORD;
    const config = standaloneConfig({ command: 'serve', mode: 'test' });
    const names = config.plugins
      .flat()
      .filter(Boolean)
      .map((plugin) => plugin.name);
    assert.ok(names.includes('site-password'));
    assert.ok(
      names.indexOf('site-password') < names.indexOf('api-not-found'),
      'the gate is listed before the standalone routes',
    );
    assert.equal(
      JSON.stringify(config.define).includes(PASSWORD),
      false,
      'never reaches the browser bundle',
    );
  } finally {
    for (const key of Object.keys(process.env))
      if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
});

test('hosted Docker starts trust no gateway unless the operator names one', () => {
  const routeTable =
    'Iface\tDestination\tGateway\tFlags\neth0\t00000000\t010011AC\t0003\n';
  assert.equal(resolveTrustedPeers({ env: {}, routeTable }), '172.17.0.1');
  assert.equal(
    resolveTrustedPeers({ env: { GEV_HOSTED: '1' }, routeTable }),
    '',
  );
  assert.equal(
    resolveTrustedPeers({
      env: { GEV_HOSTED: '1', GEV_KEY_SETUP_TRUSTED_PEERS: '10.0.0.5' },
      routeTable,
    }),
    '10.0.0.5',
  );
});

// Guest link (issue 59).
const TOKEN = 'a'.repeat(20) + '0123456789abcdef0123456789abcdef';
const guestGate = (token = TOKEN, options = {}) =>
  sitePasswordMiddleware(PASSWORD, { guestToken: token, ...options });
const cookieOf = (res) =>
  /^gev_guest=([^;]+);/.exec(res.headers['set-cookie'])[1];
const withCookie = (value) => ({ cookie: `other=1; ${GUEST_COOKIE}=${value}` });

test('a valid guest link sets a safe cookie and redirects to / with no token', () => {
  const { passed, res } = run(guestGate(), `/guest/${TOKEN}`);
  assert.equal(passed, false, 'answered by the gate itself');
  assert.equal(res.statusCode, 302);
  assert.equal(res.headers.location, '/');
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.equal(res.headers['referrer-policy'], 'no-referrer');
  const setCookie = res.headers['set-cookie'];
  assert.match(
    setCookie,
    /^gev_guest=[0-9a-f]{64}; Path=\/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax$/,
  );
  assert.equal(setCookie.includes(TOKEN), false, 'the cookie is not the token');
  assert.equal(
    run(guestGate(), `/guest/${TOKEN}/?utm=x`).res.statusCode,
    302,
    'a trailing slash or query still works',
  );
});

test('the guest cookie passes pages and the data API', () => {
  const gate = guestGate();
  const cookie = cookieOf(run(gate, `/guest/${TOKEN}`).res);
  for (const url of [
    '/',
    '/briefing.html',
    '/api/gnss/hexes',
    '/cesium/Cesium.js',
  ]) {
    const { passed, res } = run(gate, url, undefined, withCookie(cookie));
    assert.equal(passed, true, url);
    assert.equal(res.statusCode, 200);
  }
  assert.equal(
    run(gate, '/api/gnss/hexes', undefined, withCookie(`${cookie}0`)).passed,
    false,
    'a changed cookie fails',
  );
  assert.equal(
    run(gate, '/api/gnss/hexes', undefined, withCookie(TOKEN)).passed,
    false,
    'the raw token as a cookie fails',
  );
});

test('a wrong guest token gets the plain password prompt, no hint', () => {
  const gate = guestGate();
  const plain = run(gate, '/').res;
  for (const url of [
    `/guest/${TOKEN}x`,
    `/guest/${TOKEN.slice(0, -1)}`,
    '/guest/',
    '/guest/%E0%A4%A',
    `/guest/${TOKEN}/more`,
  ]) {
    const { passed, res } = run(gate, url);
    assert.equal(passed, false, url);
    const seen = ({ statusCode, headers, body }) => ({
      statusCode,
      headers,
      body,
    });
    assert.deepEqual(
      seen(res),
      seen(plain),
      `${url} looks exactly like no password`,
    );
  }
  const req = {
    url: `/guest/${TOKEN}`,
    method: 'POST',
    socket: {},
    headers: {},
  };
  const res = fakeResponse();
  gate(req, res, () => {});
  assert.equal(res.statusCode, 401, 'only GET and HEAD');
});

test('a short guest token is refused with a warning that hides it', () => {
  const warnings = [];
  const short = 'x'.repeat(MIN_GUEST_TOKEN_LENGTH - 1);
  assert.equal(
    resolveGuestToken({ GEV_GUEST_TOKEN: short }, (m) => warnings.push(m)),
    '',
  );
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /shorter than 24 characters/);
  assert.equal(warnings[0].includes(short), false, 'never logs the token');
  assert.equal(
    resolveGuestToken({ GEV_GUEST_TOKEN: TOKEN }, () =>
      assert.fail('no warning'),
    ),
    TOKEN,
  );
});

test('changing the token revokes every old guest cookie', () => {
  const cookie = cookieOf(run(guestGate(), `/guest/${TOKEN}`).res);
  const rotated = guestGate(`${TOKEN}-new`);
  assert.equal(
    run(rotated, '/', undefined, withCookie(cookie)).res.statusCode,
    401,
  );
  assert.equal(
    run(rotated, `/guest/${TOKEN}`).res.statusCode,
    401,
    'old link dead',
  );
  const removed = sitePasswordMiddleware(PASSWORD);
  assert.equal(run(removed, '/', undefined, withCookie(cookie)).passed, false);
});

test('with no guest token the feature is fully off', () => {
  assert.equal(
    resolveGuestToken({}, () => assert.fail('no warning')),
    '',
  );
  assert.equal(resolveGuestToken({ GEV_GUEST_TOKEN: '  ' }), '');
  const gate = sitePasswordMiddleware(PASSWORD, { guestToken: '' });
  assert.equal(run(gate, `/guest/${TOKEN}`).res.statusCode, 401);
  assert.equal(
    run(
      gate,
      '/',
      undefined,
      withCookie(cookieOf(run(guestGate(), `/guest/${TOKEN}`).res)),
    ).passed,
    false,
  );
});

test('the password keeps working with a guest token set', () => {
  const { passed } = run(
    guestGate(),
    '/api/gnss/hexes',
    basic('owner', PASSWORD),
  );
  assert.equal(passed, true);
});

test('wrong guest tokens are rate-limited, then the right one waits too', () => {
  let clock = 1_000_000;
  const gate = guestGate(TOKEN, { now: () => clock });
  for (let i = 0; i < GUEST_MAX_WRONG_PER_CLIENT; i += 1)
    assert.equal(run(gate, `/guest/wrong-${i}`).res.statusCode, 401);
  const blocked = run(gate, `/guest/${TOKEN}`).res;
  assert.equal(blocked.statusCode, 401, 'blocked even with the right token');
  assert.equal(blocked.headers['set-cookie'], undefined);
  const other = {
    url: `/guest/${TOKEN}`,
    method: 'GET',
    socket: { remoteAddress: '198.51.100.7' },
    headers: {},
  };
  const res = fakeResponse();
  gate(other, res, () => {});
  assert.equal(res.statusCode, 302, 'another client is not blocked');
  clock += GUEST_WINDOW_MS;
  assert.equal(
    run(gate, `/guest/${TOKEN}`).res.statusCode,
    302,
    'the window ends',
  );
});

test('behind the host proxy the limit keys on the proxy-added address', () => {
  const gate = guestGate(TOKEN, { hosted: true });
  for (let i = 0; i < GUEST_MAX_WRONG_PER_CLIENT; i += 1)
    run(gate, `/guest/wrong-${i}`, undefined, {
      'x-forwarded-for': `10.0.0.${i}, 192.0.2.50`,
    });
  const { res } = run(gate, `/guest/${TOKEN}`, undefined, {
    'x-forwarded-for': '10.9.9.9, 192.0.2.50',
  });
  assert.equal(
    res.statusCode,
    401,
    'a typed X-Forwarded-For does not reset the count',
  );
});

test('WebSocket upgrades accept the guest cookie', () => {
  const server = new EventEmitter();
  let reached = 0;
  server.on('upgrade', () => (reached += 1));
  guardUpgrades(server, PASSWORD, TOKEN);
  const cookie = cookieOf(run(guestGate(), `/guest/${TOKEN}`).res);
  server.emit(
    'upgrade',
    { headers: withCookie(cookie) },
    { end() {} },
    Buffer.alloc(0),
  );
  assert.equal(reached, 1);
});

test('the standalone config never puts the guest token in the bundle', () => {
  const saved = { ...process.env };
  try {
    process.env.GEV_HOSTED = '1';
    process.env.GEV_SITE_PASSWORD = PASSWORD;
    process.env.GEV_GUEST_TOKEN = TOKEN;
    const config = standaloneConfig({ command: 'serve', mode: 'test' });
    assert.equal(JSON.stringify(config.define).includes(TOKEN), false);
  } finally {
    for (const key of Object.keys(process.env))
      if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
});
