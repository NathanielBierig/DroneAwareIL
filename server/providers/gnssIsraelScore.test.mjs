import test from 'node:test';
import assert from 'node:assert/strict';
import { gnssIntegrityProxy } from './gnssIntegrity.js';

test('the whole-area tally counts an aircraft once an hour, Israel only', async () => {
  let at = Date.UTC(2027, 0, 1, 10, 5);
  let ac = [];
  let mono = 0;
  let handler;
  gnssIntegrityProxy({
    now: () => at,
    monotonicNow: () => mono,
    warn: () => {},
    fetchImpl: async () => Response.json({ now: at / 1000, ac }),
  }).configureServer({ middlewares: { use: (_, h) => (handler = h) } });
  const read = () =>
    new Promise((resolve) => {
      handler(
        {
          method: 'GET',
          url: '/?lat=31&lon=35&res=5',
          headers: {},
          socket: {},
        },
        { writeHead() {}, end: (body) => resolve(JSON.parse(body).israel) },
      );
    });
  const plane = (hex, lat, lon, nac_p) => ({
    hex,
    lat,
    lon,
    nic: nac_p ? 8 : 0,
    nac_p,
    seen_pos: 1,
    type: 'adsb_icao',
    version: 2,
    alt_baro: 20000,
  });
  const step = (ms) => {
    at += ms;
    mono += ms;
  };
  ac = [
    plane('a00001', 32.08, 34.85, 9), // Tel Aviv
    plane('a00002', 31.3, 34.9, 0), // the south, low accuracy
    plane('a00003', 31.95, 35.93, 0), // Amman
    plane('a00004', 32, 33.5, 0), // over the sea
  ];
  const first = await read();
  assert.deepEqual(first.recent, { aircraft: 2, degraded: 1 });
  // The same aircraft far away from there, in the same hour.
  ac = [plane('a00001', 30.6, 34.8, 9)];
  step(10 * 60_000);
  assert.deepEqual((await read()).day, { aircraft: 2, degraded: 1 });
  // Four hours later the first hour has left the 3 h score only.
  step(4 * 3_600_000);
  const later = await read();
  assert.deepEqual(later.recent, { aircraft: 1, degraded: 0 });
  assert.deepEqual(later.day, { aircraft: 3, degraded: 1 });
  assert.doesNotMatch(JSON.stringify(later), /a0000/);
});
