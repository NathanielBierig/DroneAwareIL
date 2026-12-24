// Issue 67: features this app has switched off must not ask the server on
// load. The hosted server refuses those routes, and each refusal is a console
// error every visitor can see.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');

test('the page has no AI summary or voice route to ask', () => {
  for (const file of [
    'scene.js',
    'tools.js',
    '../services/requests.js',
  ])
    assert.doesNotMatch(read(file), /hud-summary|\/api\/(?:openai|gemini|gev)/);
});

test('Provider Settings is asked for under the dev server only', () => {
  assert.match(
    read('startupChrome.js'),
    /const initializeSettings = import\.meta\.env\?\.DEV \? initKeySetup : null;/,
  );
});
