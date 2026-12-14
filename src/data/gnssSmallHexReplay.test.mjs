// A recorded three hours with known interference (2023-10-16) through the live path:
// server route, both tallies, browser source and map layer (issue 47).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { cellToLatLng, greatCircleDistance } from 'h3-js';
import { gnssIntegrityProxy } from '../../server/providers/gnssIntegrity.js';
import { REGION_BBOX, inRegion } from '../config/region.js';
import { createGnssIntegrityLayer } from '../layers/gnss/index.js';
import { createAdsbGnssSource } from '../layers/gnss/source.js';
import { bindFakeDraw } from '../testSupport/fakeDrawPort.mjs';

const fixture = JSON.parse(
  readFileSync(
    new URL('./testFixtures/gnss-2023-10-16-0600z.json', import.meta.url),
  ),
);

async function replay({ healthy = false } = {}) {
  let clock = 0;
  let ac = [];
  let handler;
  gnssIntegrityProxy({
    now: () => clock,
    monotonicNow: () => clock,
    fetchImpl: async () => Response.json({ now: clock, ac }),
  }).configureServer({
    middlewares: { use: (_path, callback) => (handler = callback) },
  });
  // A new caller each read: the route's rate limit runs on the real clock.
  let callers = 0;
  const get = async (url) => {
    let body;
    await handler(
      {
        url,
        method: 'GET',
        headers: {},
        socket: { remoteAddress: `10.0.0.${callers++}` },
      },
      { writeHead() {}, end: (text) => (body = text) },
    );
    return new Response(body);
  };
  for (const [offset, rows] of fixture.reads) {
    clock = (fixture.start + offset) * 1000;
    ac = rows.map(([id, lat, lon, version, nic, nacp]) => ({
      hex: id.toString(16).padStart(6, '0'),
      type: 'adsb_icao',
      version,
      alt_baro: 30000,
      lat,
      lon,
      nic: healthy ? 8 : nic,
      nac_p: healthy ? 10 : nacp,
      seen_pos: 0,
    }));
    await get('/?lat=31&lon=35');
  }
  const big = (await (await get('/?lat=31&lon=35')).json()).window.cells;

  const viewer = {};
  const { draw, unbind } = bindFakeDraw(viewer);
  const layer = createGnssIntegrityLayer({
    source: createAdsbGnssSource({
      fetchImpl: (url) => get(url.replace('/api/gnss-integrity', '/')),
      now: () => clock,
    }),
    viewAnchor: () => ({ latitude: 31, longitude: 35 }),
    coverageBbox: REGION_BBOX,
  });
  layer.init(viewer);
  layer.enable();
  await layer.update();
  const shaded = [...draw.sets.values()]
    .flatMap((set) => [...set.items.values()])
    .filter((item) => item.fill)
    .map((item) => item.id.split(':').at(-1));
  layer.disable();
  unbind();
  const purple = big
    .filter((c) => c.flaggedAgoMs != null && inRegion(...cellToLatLng(c.id)))
    .map((c) => c.id);
  return { purple, shaded };
}

test('a recorded interference morning shades small hexes where the big ones are purple', async () => {
  const { purple, shaded } = await replay();
  assert.ok(purple.length >= 10, `purple big hexes: ${purple.length}`);
  assert.ok(
    shaded.length >= purple.length,
    `shaded small hexes: ${shaded.length}`,
  );
  const alone = purple.filter((big) =>
    shaded.every(
      (small) =>
        greatCircleDistance(cellToLatLng(big), cellToLatLng(small), 'km') > 30,
    ),
  );
  assert.ok(
    alone.length <= purple.length / 5,
    `purple with no shade near: ${alone.length}`,
  );
});

test('the same flights all reporting well shade nothing', async () => {
  const { purple, shaded } = await replay({ healthy: true });
  assert.equal(purple.length, 0);
  assert.equal(shaded.length, 0);
});
