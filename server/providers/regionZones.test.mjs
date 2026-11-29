import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { regionZonesProxy } from './regionZones.js';

const polygon = { type: 'Polygon', coordinates: [[[34, 32], [34.1, 32], [34.1, 32.1], [34, 32.1], [34, 32]]] };
const fixture = (over = {}) =>
  JSON.stringify({
    type: 'FeatureCollection',
    as_of: '2026-11-22',
    source: 'Test source',
    licence: 'Test licence',
    features: [
      { type: 'Feature', id: 'a:1', properties: { NAME: 'One', TYPE_CODE: 'U', CONT_AGENT: 'Source: test', CITY: 'Tel Aviv', STATE: 'IL' }, geometry: polygon },
    ],
    ...over,
  });

function install(readText) {
  let handler;
  regionZonesProxy({ readText }).configureServer({
    middlewares: { use(mount, cb) { assert.equal(mount, '/api/drone-airspace'); handler = cb; } },
  });
  return async (url = '/', { method = 'GET' } = {}) => {
    const res = {
      headers: {},
      writeHead(status, headers) { this.status = status; this.headers = headers; },
      end(value) { this.body = JSON.parse(value); },
    };
    await handler({ url, method, headers: {}, socket: { remoteAddress: '127.0.0.1' } }, res);
    return res;
  };
}

test('serves normalized rows with their dates, source and licence', async () => {
  const call = install(() => fixture());
  const res = await call();
  assert.equal(res.status, 200);
  assert.equal(res.body.rows.length, 1);
  assert.deepEqual(
    [res.body.rows[0].stableId, res.body.rows[0].typeCode, res.body.rows[0].type],
    ['a:1', 'U', 'Unconfirmed zone'],
  );
  assert.equal(res.body.asOf, '2026-11-22');
  assert.equal(res.body.source, 'Test source');
  assert.equal(res.body.licence, 'Test licence');
  assert.equal(res.body.stale, false);
  assert.equal(res.body.fetchedAt, Date.parse('2026-11-22T00:00:00Z'));
});

test('an empty zone file is a valid empty answer, not an error', async () => {
  const res = await install(() => fixture({ features: [] }))();
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.rows, []);
});

test('a missing or broken file is a 502, never an empty "clear" map', async () => {
  assert.equal((await install(() => { throw new Error('ENOENT'); })()).status, 502);
  assert.equal((await install(() => 'not json')()).status, 502);
  assert.equal((await install(() => JSON.stringify({ nope: true }))()).status, 502);
});

test('only GET on the root path is served', async () => {
  const call = install(() => fixture());
  assert.equal((await call('/', { method: 'POST' })).status, 405);
  assert.equal((await call('/other')).status, 404);
});

test('a file with no as_of date is rejected, because every zone must be dated', async () => {
  const res = await install(() => fixture({ as_of: undefined }))();
  assert.equal(res.status, 502);
});

test('the committed zone file loads: civil airport buffers only, all unconfirmed, none military-named', async () => {
  const text = readFileSync(new URL('../../src/data/zones/regional-zones.geojson', import.meta.url), 'utf8');
  const res = await install(() => text)();
  assert.equal(res.status, 200);
  assert.ok(res.body.rows.length >= 10, 'a useful number of zones');
  // Owner decision 2026-11-25: OpenAIP restricted areas (type C) count as official;
  // everything else stays unconfirmed. The source line must say which.
  assert.ok(res.body.rows.every((r) => r.typeCode === 'U' || r.typeCode === 'C'));
  for (const r of res.body.rows) {
    if (r.typeCode === 'C' && /AIP Israel/.test(r.agency)) {
      // Official areas from AIP Israel ENR 5.1 (2026-11-29): the Civil Aviation
      // Authority asked that the map says where the latest official source is.
      assert.match(r.agency, /effective \d{4}-\d{2}-\d{2}/);
      assert.match(r.agency, /most up-to-date information is in the official AIP/);
      assert.match(r.agency, /Consult NOTAM/);
    } else if (r.typeCode === 'C') {
      assert.match(r.agency, /counted as an official restriction by the project owner/);
      assert.match(r.agency, /community-maintained/, 'the source line discloses the community origin');
    } else {
      assert.match(r.agency, /not an official restriction/);
    }
  }
  assert.ok(res.body.rows.every((r) => !/air ?base|military|afb|iaf/i.test(r.name)));
  assert.match(res.body.asOf, /^\d{4}-\d{2}-\d{2}$/);
});
