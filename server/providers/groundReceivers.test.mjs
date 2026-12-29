import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gzipSync } from 'node:zlib';
import { groundReceiversProxy } from './groundReceivers.js';

const NOW = Date.UTC(2026, 10, 27, 12);
const ramo = fs.readFileSync(
  new URL(
    '../../src/sources/groundReceivers/fixtures/ramo-crinex1.txt',
    import.meta.url,
  ),
);

function start(answer, clock = { now: NOW }) {
  const asked = [];
  let handler;
  groundReceiversProxy({
    now: () => clock.now,
    warn: () => {},
    fetchImpl: async (url) => {
      asked.push(url);
      const body = answer(url);
      return body === null
        ? new Response('', { status: 404 })
        : new Response(gzipSync(body));
    },
  }).configureServer({ middlewares: { use: (_, h) => (handler = h) } });
  const get = () =>
    new Promise((resolve) => {
      let status;
      handler(
        { method: 'GET', url: '/' },
        {
          writeHead: (code) => (status = code),
          end: (body) => resolve({ status, body: JSON.parse(body) }),
        },
      );
    });
  return { get, asked, clock };
}

test('missing files are "no data", asked for again only hours later', async () => {
  const { get, asked, clock } = start(() => null);
  const { status, body } = await get();
  assert.equal(status, 200);
  assert.deepEqual(
    body.receivers.map(({ id, day, hours }) => [id, day, hours]),
    ['BSHM', 'DRAG', 'RAMO'].map((id) => [id, null, null]),
  );
  assert.equal(asked.length, 9); // three receivers, three days
  await get();
  assert.equal(asked.length, 9);
  clock.now += 3 * 3_600_000;
  await get();
  assert.equal(asked.length, 18);
});

test('an orbit file with no GPS in it is never read as a quiet sky', async () => {
  const { get, asked } = start((url) =>
    url.includes('/ramo3300.26d.gz') ? ramo : url.includes('BRDC') ? 'x' : null,
  );
  const { body } = await get();
  assert.equal(body.receivers[2].hours, null);
  assert.equal(asked.filter((url) => url.includes('BRDC')).length, 3);
});

test('a swapped antenna is not judged against the old normal', async () => {
  const { get, asked } = start((url) =>
    url.includes('/ramo3300.26d.gz')
      ? ramo.toString('latin1').replace('ASH701945B_M', 'ASH701945C_M')
      : null,
  );
  const { body } = await get();
  assert.equal(body.receivers[2].hours, null);
  assert.equal(asked.filter((url) => url.includes('BRDC')).length, 0);
});
