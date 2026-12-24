import test from 'node:test';
import assert from 'node:assert/strict';
import { LayerClearing } from './clearSelectedLayers.js';

const answer = (cleared, notCleared = []) => ({
  targetIds: [...cleared, ...notCleared],
  items: [],
  clearedIds: cleared,
  notClearedIds: notCleared,
});

function setup(clearSelectedLayers) {
  const toasts = [];
  const busy = [];
  const clearing = new LayerClearing({
    getDataManager: () => ({ clearSelectedLayers }),
    showToast: (message) => toasts.push(message.replace(/[⁦-⁩]/g, '')),
    setClearBusy: (value) => busy.push(value),
  });
  return { clearing, toasts, busy };
}

test('a second press while clearing joins the first and clears once', async () => {
  let calls = 0;
  let finish;
  const { clearing, toasts, busy } = setup((options) => {
    calls += 1;
    assert.equal(options.origin, 'user');
    return new Promise((resolve) => (finish = resolve));
  });
  const first = clearing.clear();
  assert.equal(clearing.clear(), first);
  assert.deepEqual(busy, [true]);
  finish(answer(['flights', 'wind']));
  assert.deepEqual((await first).clearedIds, ['flights', 'wind']);
  assert.equal(calls, 1);
  assert.deepEqual(busy, [true, false]);
  assert.deepEqual(toasts, ['Cleared 2 data layers']);
});

test('the toast says when nothing was on, and when a layer would not clear', async () => {
  const none = setup(async () => answer([]));
  await none.clearing.clear();
  assert.deepEqual(none.toasts, ['No selected data layers']);
  const some = setup(async () => answer(['wind'], ['flights']));
  await some.clearing.clear();
  assert.deepEqual(some.toasts, ['1 data layer could not be cleared']);
});

test('a failed clear says so and lets the next one run', async (t) => {
  t.mock.method(console, 'warn', () => {});
  let fail = true;
  const { clearing, toasts, busy } = setup(async () => {
    if (fail) throw new Error('down');
    return answer(['wind']);
  });
  assert.match((await clearing.clear()).error.message, /down/);
  fail = false;
  await clearing.clear();
  assert.deepEqual(toasts, [
    'Selected data layers could not be cleared',
    'Cleared 1 data layer',
  ]);
  assert.deepEqual(busy, [true, false, true, false]);
});

test('destroyed mid-clear it stays silent, and starts no other', async () => {
  let finish;
  const { clearing, toasts, busy } = setup(
    () => new Promise((resolve) => (finish = resolve)),
  );
  const running = clearing.clear();
  clearing.destroy();
  finish(answer(['wind']));
  await running;
  assert.deepEqual(toasts, []);
  assert.deepEqual(busy, [true]);
  assert.equal((await clearing.clear()).cancelled, true);
});
