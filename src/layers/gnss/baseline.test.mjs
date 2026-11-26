import assert from 'node:assert/strict';
import test from 'node:test';
import { BASELINE_LABEL, createBaselineLoader, getBaseline } from './baseline.js';

const fixture = {
  default: {
    days: [
      { day: '2023-09-13', cells: [{ cell: 'c1', aircraft: 20, degraded: 2, percent: 5 }, { cell: 'c2', aircraft: 20, degraded: 1, percent: 0 }] },
      { day: '2023-09-14', cells: [{ cell: 'c1', aircraft: 20, degraded: 3, percent: 10 }] },
    ],
  },
};

test('label text is the agreed wording', () => {
  assert.equal(BASELINE_LABEL, 'compared with September 2023 until a rolling baseline exists');
});

test('loader gives per-cell percents across the reference days, and loads once', async () => {
  let loads = 0;
  const loader = createBaselineLoader(async () => { loads += 1; return fixture; });
  const a = await loader.getBaseline();
  const b = await loader.getBaseline();
  assert.deepEqual(a.get('c1'), [5, 10]);
  assert.deepEqual(a.get('c2'), [0]);
  assert.equal(a, b);
  assert.equal(loads, 1);
});

test('a failed load is not cached, so a retry can succeed', async () => {
  let n = 0;
  const loader = createBaselineLoader(async () => {
    n += 1;
    if (n === 1) throw new Error('offline');
    return fixture;
  });
  await assert.rejects(loader.getBaseline(), /offline/);
  assert.equal((await loader.getBaseline()).size, 2);
});

test('the committed file loads through the default loader', async () => {
  const baseline = await getBaseline();
  assert.ok(baseline instanceof Map && baseline.size > 0);
  for (const values of baseline.values()) assert.ok(values.every((v) => typeof v === 'number'));
});
