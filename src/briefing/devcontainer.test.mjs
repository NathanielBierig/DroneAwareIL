import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isAllowedHost, resolveAllowedHosts } from '../../build/allowedHosts.js';

const config = JSON.parse(
  readFileSync(new URL('../../.devcontainer/devcontainer.json', import.meta.url), 'utf8'),
);
const start = String(config.postStartCommand);

test('the container runs a Node 24 image, which the project requires', () => {
  assert.match(config.image, /javascript-node:24/);
});

test('dependencies install once at creation with the lockfile', () => {
  assert.equal(config.postCreateCommand, 'npm ci');
});

test('the dev server port is forwarded', () => {
  assert.deepEqual(config.forwardPorts, [4173]);
});

test('the server starts on every start and listens on all interfaces at port 4173', () => {
  assert.match(start, /HOST=0\.0\.0\.0/);
  assert.match(start, /PORT=4173/);
  assert.match(start, /npm run dev/);
});

test('only the exact forwarded host name is allowed, never a wildcard', () => {
  const match = /GEV_ALLOWED_HOSTS="([^"]+)"/.exec(start);
  assert.ok(match, 'GEV_ALLOWED_HOSTS is set');
  assert.equal(match[1], '${CODESPACE_NAME}-4173.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}');
  assert.doesNotMatch(match[1], /\*/);
  assert.ok(!match[1].startsWith('.'));
});

test('with a real codespace name, that host is accepted and others are rejected', () => {
  const host = 'fuzzy-space-4173.app.github.dev';
  const allowed = resolveAllowedHosts(host);
  assert.equal(isAllowedHost(host, allowed), true);
  assert.equal(isAllowedHost('other-codespace-4173.app.github.dev', allowed), false);
  assert.equal(isAllowedHost('evil.example.com', allowed), false);
  assert.ok(allowed.every((h) => !h.startsWith('.') && !h.includes('*')));
});

test('the server is started in the background so the terminal stays usable', () => {
  assert.match(start, /nohup/);
  assert.match(start, /&\s*$/);
});

// Found on 2026-11-24: the start command reported success but its background
// server died when the lifecycle shell exited, so the forwarded page was empty.
test('the server is detached from the start script so it survives it (setsid, no stdin)', () => {
  assert.match(start, /setsid/);
  assert.match(start, /<\s*\/dev\/null/);
  assert.match(start, />\s*~?\/?[\w./-]*dev-server\.log/);
});
