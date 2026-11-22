import assert from 'node:assert/strict';
import test from 'node:test';
import { chunkTestFiles } from '../scripts/run-unit-tests.mjs';

test('chunkTestFiles keeps every file once and in order', () => {
  const files = Array.from({ length: 50 }, (_, i) => `src/a/file-${i}.test.mjs`);
  const chunks = chunkTestFiles(files, 200);
  assert.deepEqual(chunks.flat(), files);
});

test('chunkTestFiles keeps each chunk under the character budget', () => {
  const files = Array.from({ length: 50 }, (_, i) => `src/a/file-${i}.test.mjs`);
  for (const chunk of chunkTestFiles(files, 200)) {
    assert.ok(chunk.join(' ').length <= 200, 'chunk over budget');
  }
});

test('chunkTestFiles gives an oversized single file its own chunk', () => {
  const long = 'x'.repeat(300);
  assert.deepEqual(chunkTestFiles(['a', long, 'b'], 100), [['a'], [long], ['b']]);
});

test('chunkTestFiles of nothing is nothing', () => {
  assert.deepEqual(chunkTestFiles([], 100), []);
});

test('discoverUnitTestFiles skips a test root that does not exist', async () => {
  const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { discoverUnitTestFiles } = await import('../scripts/run-unit-tests.mjs');
  const root = mkdtempSync(join(tmpdir(), 'gev-roots-'));
  try {
    mkdirSync(join(root, 'src'));
    writeFileSync(join(root, 'src', 'a.test.mjs'), '');
    // No server/ or tools/ directory at all.
    assert.deepEqual(discoverUnitTestFiles(root), ['src/a.test.mjs']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
