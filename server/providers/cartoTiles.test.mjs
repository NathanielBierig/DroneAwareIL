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

test('a tile is fetched from CARTO dark with the key, and the key never reaches the browser', async () => {
  const calls = [];
  const p = cartoTilesProxy({
    fetchImpl: upstream(calls),
    keyOf: () => 'SECRETKEY',
  });
  const r = await run(p, { url: '/5/18/12.png' });
  assert.equal(r.status, 200);
  assert.equal(r.headers['Content-Type'], 'image/png');
  assert.match(
    calls[0],
    /^https:\/\/basemaps\.cartocdn\.com\/dark_all\/5\/18\/12\.png\?key=SECRETKEY$/,
  );
  assert.ok(!JSON.stringify(r.headers).includes('SECRETKEY'));
  assert.ok(!String(r.body).includes('SECRETKEY'));
  assert.match(r.headers['Cache-Control'], /max-age=\d+/);
});

test('a tile asked for twice is fetched once', async () => {
  const calls = [];
  const p = cartoTilesProxy({ fetchImpl: upstream(calls), keyOf: () => 'K' });
  await run(p, { url: '/5/18/12.png' });
  await run(p, { url: '/5/18/12.png' });
  assert.equal(calls.length, 1);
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

test('an upstream failure is 502, never an empty tile', async () => {
  const p = cartoTilesProxy({
    fetchImpl: upstream([], { ok: false, status: 429 }),
    keyOf: () => 'K',
  });
  const r = await run(p, { url: '/5/18/12.png' });
  assert.equal(r.status, 502);
});

test('a cross-site browser request is refused', async () => {
  const p = cartoTilesProxy({ fetchImpl: upstream([]), keyOf: () => 'K' });
  const r = await run(p, {
    url: '/5/18/12.png',
    headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' },
  });
  assert.equal(r.status, 403);
});
