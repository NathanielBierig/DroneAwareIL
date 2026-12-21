import assert from 'node:assert/strict';
import test from 'node:test';
import { apiRateLimitMiddleware } from './api-rate-limit.js';
import {
  addressKind,
  clientKeyShape,
  clientKeyShapeLine,
  shapeTag,
} from './client-ip-shape.js';

const req = (url, headers = {}, remoteAddress = '10.1.2.3') => ({
  url,
  headers,
  socket: { remoteAddress },
});

test('address kinds: scope, family and port, never the address', () => {
  assert.equal(addressKind('8.8.8.8'), 'public-v4');
  assert.equal(addressKind('8.8.8.8:51234'), 'public-v4:port');
  assert.equal(addressKind('10.0.0.7'), 'private-v4');
  assert.equal(addressKind('100.64.1.1'), 'private-v4');
  assert.equal(addressKind('172.20.0.1'), 'private-v4');
  assert.equal(addressKind('::ffff:192.168.1.1'), 'private-v4');
  assert.equal(addressKind('2a00:1450::1'), 'public-v6');
  assert.equal(addressKind('[2a00:1450::1]:443'), 'public-v6:port');
  assert.equal(addressKind('fd12::1'), 'private-v6');
  assert.equal(addressKind('unknown'), 'other');
});

test('the shape and its log line hold no address, and tags are stable per value', () => {
  const salt = Buffer.from('fixed-test-salt');
  const shape = clientKeyShape(
    req('/api/x', {
      'x-forwarded-for': '203.0.113.9, 10.9.8.7:4000',
      'x-real-ip': '203.0.113.9',
    }),
    { key: '10.9.8.7:4000', salt },
  );
  assert.deepEqual(
    shape.forwarded.map((e) => e.kind),
    ['public-v4', 'private-v4:port'],
  );
  assert.equal(shape.forwarded[0].tag, shape.realIp.tag);
  assert.equal(shape.key.tag, shapeTag('10.9.8.7:4000', salt));
  const text = JSON.stringify(shape) + clientKeyShapeLine(shape);
  for (const address of ['203.0.113.9', '10.9.8.7', '10.1.2.3'])
    assert.ok(!text.includes(address), `leaked ${address}`);
});

test('hosted: GET /api/client-key-shape answers the caller, counts toward the limit, logs the first 3', () => {
  const lines = [];
  const mw = apiRateLimitMiddleware({ limit: 2, log: (l) => lines.push(l) });
  const run = (url) => {
    const res = {
      headers: {},
      statusCode: 0,
      body: '',
      setHeader(k, v) {
        this.headers[k] = v;
      },
      end(b) {
        this.body = b;
      },
    };
    let passed = false;
    mw(req(url, { 'x-forwarded-for': '203.0.113.9' }), res, () => {
      passed = true;
    });
    return { res, passed };
  };
  const first = run('/api/client-key-shape');
  assert.equal(first.res.statusCode, 200);
  assert.equal(first.passed, false);
  assert.equal(JSON.parse(first.res.body).forwarded[0].kind, 'public-v4');
  assert.ok(!first.res.body.includes('203.0.113.9'));
  run('/api/flights');
  const third = run('/api/client-key-shape');
  assert.equal(third.res.statusCode, 429);
  run('/api/flights');
  assert.equal(lines.filter((l) => l.includes('address shape')).length, 3);
  assert.ok(lines.every((l) => !l.includes('203.0.113.9')));
});

test('not hosted: no shape route, the request passes on', () => {
  const mw = apiRateLimitMiddleware({ hosted: false, log: () => {} });
  let passed = false;
  mw(req('/api/client-key-shape'), { setHeader() {}, end() {} }, () => {
    passed = true;
  });
  assert.equal(passed, true);
});
