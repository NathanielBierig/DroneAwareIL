import test from 'node:test';
import assert from 'node:assert/strict';
import { openMeteoRainProxy } from './openMeteoRain.js';
import { normalizeRain, rainCell } from '../../src/sources/openMeteoRain.js';

const HOUR = 3_600_000;
const START = 1_798_534_800;
const payload = () => ({
  hourly: {
    time: [START, START + 3600],
    precipitation: [0.3, null],
    precipitation_probability: [83, 90],
    weather_code: [80, 80],
  },
});

function rig({ answer = () => Response.json(payload()), ...options } = {}) {
  let clock = 0;
  const urls = [];
  let handler;
  openMeteoRainProxy({
    fetchImpl: async (url) => {
      urls.push(new URL(url));
      return answer();
    },
    monotonicNow: () => clock,
    warn: () => {},
    ...options,
  }).configureServer({ middlewares: { use: (_, h) => (handler = h) } });
  const get = async (query, method = 'GET') => {
    const res = {
      writeHead(status) { this.status = status; },
      end(body) { this.body = JSON.parse(body); },
    };
    await handler({ url: `/${query}`, method, headers: {}, socket: { remoteAddress: '1.2.3.4' } }, res);
    return res;
  };
  return { get, urls, wait: (ms) => (clock += ms) };
}

test('rain is for the hour before the time stamp, and a missing value stays null', () => {
  assert.deepEqual(normalizeRain(payload()), [
    { from: START * 1000 - HOUR, to: START * 1000, mm: 0.3, chance: 83, code: 80 },
    { from: START * 1000, to: START * 1000 + HOUR, mm: null, chance: 90, code: 80 },
  ]);
  assert.throws(() => normalizeRain({ hourly: { time: [] } }));
  assert.throws(() => normalizeRain({ hourly: { ...payload().hourly, weather_code: [1] } }));
});

test('only the rough cell leaves the server, and only inside the region', async () => {
  const { get, urls } = rig();
  assert.equal((await get('?lat=32.0853&lon=34.7818')).status, 200);
  assert.equal(urls[0].hostname, 'api.open-meteo.com');
  assert.equal(urls[0].searchParams.get('latitude'), '32.1');
  assert.equal(urls[0].searchParams.get('longitude'), '34.8');
  for (const bad of ['', '?lat=&lon=', '?lat=48.8&lon=2.3', '?lat=x&lon=34.8'])
    assert.equal((await get(bad)).status, 400, bad);
  assert.equal((await get('?lat=32&lon=35', 'POST')).status, 405);
  assert.equal(urls.length, 1);
  assert.equal(rainCell(40, 35), null);
});

test('neighbours share one call for an hour; an old copy covers a short outage only', async () => {
  let ok = true;
  const { get, urls, wait } = rig({
    answer: () => (ok ? Response.json(payload()) : new Response('', { status: 500 })),
  });
  await get('?lat=32.08&lon=34.78');
  await get('?lat=32.12&lon=34.81');
  assert.equal(urls.length, 1);
  ok = false;
  wait(61 * 60_000);
  assert.equal((await get('?lat=32.1&lon=34.8')).body.stale, true);
  wait(2 * HOUR);
  assert.equal((await get('?lat=32.1&lon=34.8')).status, 502);
});

test('new calls stop at the daily cap and start again the next day', async () => {
  const { get, urls, wait } = rig({ dailyCalls: 2 });
  for (const lat of [30, 31, 32]) await get(`?lat=${lat}&lon=35`);
  assert.equal(urls.length, 2);
  wait(24 * HOUR);
  assert.equal((await get('?lat=32&lon=35')).status, 200);
});
