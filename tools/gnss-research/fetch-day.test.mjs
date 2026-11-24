import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { joinParts, pickAssets, releaseFor } from './fetch-day.mjs';

const asset = 'v2026.11.20-planes-readsb-prod-0.tar';

test('pickAssets takes a single tar as it is', () => {
  assert.deepEqual(pickAssets([{ name: asset, size: 5 }, { name: 'other.txt', size: 1 }], asset), [{ name: asset, size: 5 }]);
});

test('pickAssets returns split parts in order and ignores other files', () => {
  const list = [
    { name: `${asset}.ab`, size: 2 },
    { name: `${asset}.aa`, size: 3 },
    { name: `${asset}x`, size: 9 },
    { name: 'v2026.11.20-planes-readsb-mlatonly-0.tar.aa', size: 7 },
  ];
  assert.deepEqual(pickAssets(list, asset), [
    { name: `${asset}.aa`, size: 3 },
    { name: `${asset}.ab`, size: 2 },
  ]);
});

test('pickAssets throws when the release has no tar', () => {
  assert.throws(() => pickAssets([{ name: 'notes.txt', size: 1 }], asset), /no tar/i);
});

test('joinParts concatenates parts byte for byte, across chunk boundaries', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'join-'));
  try {
    const a = Buffer.alloc(100_000, 1);
    const b = Buffer.alloc(70_001, 2);
    writeFileSync(path.join(dir, 'p.aa'), a);
    writeFileSync(path.join(dir, 'p.ab'), b);
    const out = path.join(dir, 'p.tar');
    joinParts([path.join(dir, 'p.aa'), path.join(dir, 'p.ab')], out, 4096);
    assert.ok(readFileSync(out).equals(Buffer.concat([a, b])));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('releaseFor names the repo and tag from a day', () => {
  assert.deepEqual(releaseFor('2023-09-19'), {
    repo: 'adsblol/globe_history_2023',
    tag: 'v2023.09.19-planes-readsb-prod-0',
    asset: 'v2023.09.19-planes-readsb-prod-0.tar',
  });
});

test('releaseFor uses the day year for the repo', () => {
  assert.equal(releaseFor('2025-01-02').repo, 'adsblol/globe_history_2025');
});

test('releaseFor rejects a malformed day', () => {
  assert.throws(() => releaseFor('2023-9-19'), RangeError);
  assert.throws(() => releaseFor('2023-02-30'), RangeError);
});
