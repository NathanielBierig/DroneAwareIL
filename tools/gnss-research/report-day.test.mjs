import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { openStore } from './lib/store.mjs';
import { summarizeCells } from './report-day.mjs';

const STORE_PATH = 'C:/dev/data/gnss-store.sqlite';

const cell = (total, percent) => ({ total, percent });

test('summarizeCells counts cells by sample size and percent band', () => {
  const s = summarizeCells([
    cell(20, 80),
    cell(10, 30),
    cell(12, 10),
    cell(10, 2),
    cell(9, 90), // under 10 aircraft: counted in cells, not in the tested set
    cell(30, 0),
  ]);
  assert.equal(s.cells, 6);
  assert.equal(s.tested, 5);
  assert.equal(s.atLeast10, 3);
  assert.equal(s.atLeast25, 2);
  assert.equal(s.atLeast50, 1);
  assert.equal(s.max, 80);
});

test('summarizeCells of nothing is all zeros', () => {
  assert.deepEqual(summarizeCells([]), {
    cells: 0,
    tested: 0,
    atLeast10: 0,
    atLeast25: 0,
    atLeast50: 0,
    max: 0,
  });
});

test('the max is taken over cells with enough aircraft only', () => {
  assert.equal(summarizeCells([cell(5, 99), cell(10, 4)]).max, 4);
});

// Reproduction of docs/superpowers/specs/2026-11-22-gnss-go-no-go-report.md.
// Expected numbers are copied from that report, not from this run.
test(
  'the store reproduces the 2023-10-16 go/no-go numbers',
  { skip: existsSync(STORE_PATH) ? false : `no store at ${STORE_PATH}; run ingest-day.mjs` },
  () => {
    const store = openStore(STORE_PATH, { readOnly: true });
    try {
      const israel = summarizeCells(store.cellDay('2023-10-16', 'israel'));
      const control = summarizeCells(store.cellDay('2023-10-16', 'control'));
      assert.equal(israel.tested, 58, 'Israel cells with 10+ aircraft');
      assert.equal(israel.atLeast10, 54, 'Israel cells at 10%+');
      assert.equal(israel.atLeast25, 40, 'Israel cells at 25%+');
      assert.equal(israel.atLeast50, 17, 'Israel cells at 50%+');
      assert.equal(control.tested, 182, 'control cells with 10+ aircraft');
      assert.equal(control.atLeast10, 0, 'control cells at 10%+');
      assert.ok(Math.abs(israel.max - 82.6) < 0.05, `Israel max ${israel.max}`);
      assert.ok(Math.abs(control.max - 4.6) < 0.05, `control max ${control.max}`);
    } finally {
      store.close();
    }
  },
);
