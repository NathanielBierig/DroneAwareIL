import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { GNSS_REPLAY } from './gnss.js';

const packDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../data/gnss-replay',
);

test('every day in the replay index has a pack file and a loader that returns it', async () => {
  const files = readdirSync(packDir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f));
  assert.deepEqual(
    GNSS_REPLAY.days.map((d) => `${d.day}.json`).sort(),
    files.sort(),
  );
  for (const { day } of GNSS_REPLAY.days) {
    const pack = await GNSS_REPLAY.loadPack(day);
    assert.equal(pack.format, 'gnss-replay-pack/1');
    assert.equal(pack.day, day);
    assert.ok(pack.hours && typeof pack.hours === 'object');
  }
});

test('a day with no pack rejects instead of returning something', async () => {
  await assert.rejects(GNSS_REPLAY.loadPack('1999-01-01'), /no replay pack/);
  await assert.rejects(GNSS_REPLAY.loadPack('__proto__'), /no replay pack/);
});

test('the four approved days are offered, newest-style labels kept', () => {
  assert.deepEqual(
    GNSS_REPLAY.days.map((d) => d.day),
    ['2025-06-13', '2023-10-16', '2023-09-18', '2026-11-20'],
  );
});

test('the day aggregates cover every replay day, carry no aircraft identifiers and only clusters of 5 or more', async () => {
  const { default: agg } = await import('../../data/gnss-replay/day-aggregates.json', {
    with: { type: 'json' },
  });
  assert.deepEqual(
    Object.keys(agg.days).sort(),
    GNSS_REPLAY.days.map((d) => d.day).sort(),
  );
  assert.equal(/icao|hex"/.test(JSON.stringify(agg)), false);
  for (const day of Object.values(agg.days))
    for (const c of [...day.clusters.fixedPoints, ...day.clusters.attractors])
      assert.ok(c.aircraft >= 5);
});
