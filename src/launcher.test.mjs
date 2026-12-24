import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  isDirectInvocation,
  loadViteFromCanonicalRoot,
} from '../scripts/launcher.mjs';

const LINK = process.platform === 'win32' ? 'junction' : 'dir';

test('a launcher recognizes direct execution through a linked app directory', async (t) => {
  const fixture = await mkdtemp(path.join(os.tmpdir(), 'gev-entry-'));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const target = path.join(fixture, 'candidate');
  const linked = path.join(fixture, 'installed-app');
  const other = path.join(fixture, 'other.mjs');
  const modulePath = path.join(target, 'scripts', 'start.mjs');
  await mkdir(path.dirname(modulePath), { recursive: true });
  await writeFile(modulePath, '');
  await writeFile(other, '');
  await symlink(target, linked, LINK);

  assert.equal(
    isDirectInvocation(path.join(linked, 'scripts', 'start.mjs'), modulePath),
    true,
  );
  assert.equal(isDirectInvocation(other, modulePath), false);
});

test('the direct execution fallback stays exact for missing paths', () => {
  const missing = path.join(os.tmpdir(), 'gev-missing-start.mjs');
  const differentMissing = path.join(os.tmpdir(), 'gev-other-start.mjs');
  assert.equal(isDirectInvocation(missing, missing), true);
  assert.equal(isDirectInvocation(differentMissing, missing), false);
  assert.equal(isDirectInvocation('', missing), false);
});

test('a launcher enters the canonical app root before loading Vite', async (t) => {
  const fixture = await mkdtemp(path.join(os.tmpdir(), 'gev-root-'));
  const originalCwd = process.cwd();
  t.after(async () => {
    process.chdir(originalCwd);
    await rm(fixture, { recursive: true, force: true });
  });
  const target = path.join(fixture, 'candidate');
  const linked = path.join(fixture, 'installed-app');
  await mkdir(target, { recursive: true });
  await symlink(target, linked, LINK);
  const sentinel = { createServer: Symbol('createServer') };

  const loaded = await loadViteFromCanonicalRoot(linked, async () => {
    assert.equal(process.cwd(), realpathSync(target));
    return sentinel;
  });
  assert.equal(loaded, sentinel);
});
