import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openStore } from '../lib/store.mjs';
import { runValidation } from './run.mjs';

const T0 = 1697414400; // 2023-10-16T00:00:00Z

const rows = (lat, lon, total, bad) =>
  Array.from({ length: total }, (_, i) => ({
    icao: `${lat}-${lon}-${i}`,
    t: T0 + 100,
    lat,
    lon,
    altFt: 3000,
    type: 'adsb_icao',
    version: 2,
    nic: i < bad ? 0 : 8,
    nacp: i < bad ? 0 : 9,
  }));

test('runValidation reads the store and the committed events and returns markdown', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gnss-run-'));
  try {
    const storePath = join(dir, 's.sqlite');
    const store = openStore(storePath);
    store.addDay('2023-10-16', [...rows(31, 34, 10, 5), ...rows(48, 8, 10, 0)]);
    store.close();
    const md = runValidation({ storePath, generated: '2026-11-22' });
    assert.match(md, /# Validation of the GNSS interference indicators/);
    assert.match(md, /1 of 1/);
    assert.match(md, /0 of 1/);
    assert.match(md, /Jammertest 2023/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an empty store still renders, with no data rather than zeros', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gnss-run-'));
  try {
    const storePath = join(dir, 'empty.sqlite');
    openStore(storePath).close();
    const md = runValidation({ storePath, generated: '2026-11-22' });
    assert.match(md, /no data/i);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('with a Kp file the report has a space-weather section and a sensitivity run', async () => {
  const { writeFileSync } = await import('node:fs');
  const dir = mkdtempSync(join(tmpdir(), 'gnss-run-'));
  try {
    const storePath = join(dir, 's.sqlite');
    const store = openStore(storePath);
    store.addDay('2023-10-16', [...rows(31, 34, 10, 5), ...rows(48, 8, 10, 0)]);
    store.close();
    const kpPath = join(dir, 'kp.json');
    writeFileSync(
      kpPath,
      JSON.stringify({
        Kp: [6, 2],
        datetime: ['2023-10-16T00:00:00Z', '2023-10-17T00:00:00Z'],
      }),
    );
    const md = runValidation({ storePath, kpPath, generated: '2026-11-22' });
    assert.match(md, /## Space weather/);
    assert.match(md, /\| 2023-10-16 \| 6\.0 \| yes \|/);
    assert.match(md, /Excluded days: 2023-10-16/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('without a Kp file the report still renders, without the section', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gnss-run-'));
  try {
    const storePath = join(dir, 's.sqlite');
    openStore(storePath).close();
    const md = runValidation({
      storePath,
      kpPath: join(dir, 'missing.json'),
      generated: '2026-11-22',
    });
    assert.doesNotMatch(md, /## Space weather/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the report includes the position-jump section', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gnss-run-'));
  try {
    const storePath = join(dir, 's.sqlite');
    const store = openStore(storePath);
    store.addDay('2023-10-16', rows(31, 34, 10, 5));
    store.addJumps('2023-10-16', {
      jumps: [],
      pairsByRegion: { israel: { pairs: 500, aircraft: 20 } },
    });
    store.close();
    const md = runValidation({
      storePath,
      kpPath: join(dir, 'none.json'),
      generated: '2026-11-22',
    });
    assert.match(md, /## Position jumps/);
    assert.match(md, /500/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
