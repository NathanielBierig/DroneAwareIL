import assert from 'node:assert/strict';
import test from 'node:test';
import { cartoTilesProxy, parseTilePath } from './cartoTiles.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

function run(plugin, { url, method = 'GET', headers = {} } = {}) {
  let handler;
  plugin.configureServer({
    middlewares: { use: (mount, fn) => (handler = fn) },
  });
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      headers: {},
      writeHead(code, h) {
        this.statusCode = code;
        Object.assign(this.headers, h);
      },
      setHeader(k, v) {
        this.headers[k] = v;
      },
      end(body) {
        resolve({ status: this.statusCode, headers: this.headers, body });
      },
    };
    handler(
      {
        url,
        method,
        headers: { host: 'localhost:4173', ...headers },
        socket: {},
      },
      res,
    );
  });
}

const upstream =
  (calls, over = {}) =>
  async (url) => {
    calls.push(String(url));
    return {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'image/png' }),
      arrayBuffer: async () =>
        PNG.buffer.slice(PNG.byteOffset, PNG.byteOffset + PNG.length),
      ...over,
    };
  };

test('parseTilePath accepts a valid tile and rejects everything else', () => {
  assert.deepEqual(parseTilePath('/5/18/12.png'), { z: 5, x: 18, y: 12 });
  assert.equal(parseTilePath('/5/32/0.png'), null, 'x out of range for z=5');
  assert.equal(parseTilePath('/25/0/0.png'), null, 'zoom too deep');
  assert.equal(parseTilePath('/5/1/2.jpg'), null);
  assert.equal(parseTilePath('/5/1/../2.png'), null);
  assert.equal(parseTilePath('/a/b/c.png'), null);
  assert.equal(parseTilePath('/5/1/2.png?x=1'), null);
});

test('a tile request is redirected to CARTO, which serves it directly (terms: no server-side proxying or caching)', async () => {
  const calls = [];
  const p = cartoTilesProxy({
    fetchImpl: upstream(calls),
    keyOf: () => 'SECRETKEY',
  });
  const r = await run(p, { url: '/5/18/12.png' });
  assert.equal(r.status, 302);
  assert.equal(
    r.headers.Location,
    'https://basemaps.cartocdn.com/dark_all/5/18/12.png?key=SECRETKEY',
  );
  assert.equal(calls.length, 0, 'our server must not fetch or store tiles');
  assert.ok(!r.body, 'no tile bytes pass through our server');
});

test('the key is URL-encoded in the redirect', async () => {
  const p = cartoTilesProxy({ keyOf: () => 'a b&c' });
  const r = await run(p, { url: '/1/0/0.png' });
  assert.match(r.headers.Location, /\?key=a%20b%26c$/);
});

test('without a key the answer is 503 and nothing is fetched', async () => {
  const calls = [];
  const p = cartoTilesProxy({ fetchImpl: upstream(calls), keyOf: () => '' });
  const r = await run(p, { url: '/5/18/12.png' });
  assert.equal(r.status, 503);
  assert.equal(calls.length, 0);
});

test('a bad tile path is 400, and only GET is allowed', async () => {
  const calls = [];
  const p = cartoTilesProxy({ fetchImpl: upstream(calls), keyOf: () => 'K' });
  assert.equal((await run(p, { url: '/x/y/z.png' })).status, 400);
  assert.equal(
    (await run(p, { url: '/5/18/12.png', method: 'POST' })).status,
    405,
  );
  assert.equal(calls.length, 0);
});

test('a cross-site browser request is refused', async () => {
  const p = cartoTilesProxy({ fetchImpl: upstream([]), keyOf: () => 'K' });
  const r = await run(p, {
    url: '/5/18/12.png',
    headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' },
  });
  assert.equal(r.status, 403);
});
