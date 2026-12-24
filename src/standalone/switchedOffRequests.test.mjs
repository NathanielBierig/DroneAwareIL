// Issue 67: features this app has switched off must not ask the server on
// load. The hosted server refuses those routes, and each refusal is a console
// error every visitor can see.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { GevRealtimeController } from '../voice/realtimeController.js';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');

test('the standalone app switches off the AI summary request', () => {
  assert.match(
    read('scene.js'),
    /createApplicationRequestServices\(\{\s*endpoints: \{ summary: null \},\s*\}\)/,
  );
});

test('the standalone app gives voice no debug log to post to', () => {
  assert.match(read('tools.js'), /debugSink: null,/);
});

test('Provider Settings is asked for under the dev server only', () => {
  assert.match(
    read('startupChrome.js'),
    /const initializeSettings = import\.meta\.env\?\.DEV \? initKeySetup : null;/,
  );
});

test('a voice controller with no debug sink posts nothing', (t) => {
  const asked = [];
  const fetchBefore = globalThis.fetch;
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    return new Response('{}');
  };
  t.after(() => {
    globalThis.fetch = fetchBefore;
  });
  const controller = new GevRealtimeController({ debugSink: null });
  controller.debugLog('test', { a: 1 });
  assert.deepEqual(asked, []);
});
