import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { resolveTrustedPeers } from '../../scripts/docker-start.mjs';
import {
  HOST_MARKERS,
  MIN_HOSTED_PASSWORD_LENGTH,
  guardUpgrades,
  isAuthorized,
  isHostedMode,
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

function run(middleware, url, authorization) {
  const req = { url, headers: authorization ? { authorization } : {} };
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
