import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importJson } from './jsonModule.js';

test('importJson: uses the attribute import when it works (Node, production build)', async () => {
  let plain = 0;
  const mod = await importJson(
    async () => ({ default: { a: 1 } }),
    async () => {
      plain++;
      return { default: { a: 2 } };
    },
  );
  assert.deepEqual(mod.default, { a: 1 });
  assert.equal(plain, 0);
});

test('importJson: falls back to the plain import when the attribute import is refused (Vite dev server)', async () => {
  const mod = await importJson(
    async () => {
      throw new TypeError('Failed to fetch dynamically imported module');
    },
    async () => ({ default: { a: 2 } }),
  );
  assert.deepEqual(mod.default, { a: 2 });
});

test('importJson: when both fail, the plain import error is the one reported', async () => {
  await assert.rejects(
    importJson(
      async () => {
        throw new Error('first');
      },
      async () => {
        throw new Error('second');
      },
    ),
    /second/,
  );
});
