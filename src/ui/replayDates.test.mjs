import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// Issue 85: in a narrow panel the last replay date was cut off, because the
// one-line switch hides what does not fit. Real widths are checked in a browser.
const calm = readFileSync(new URL('./styles/calm.css', import.meta.url), 'utf8');

test('the replay date switch wraps instead of cutting a date off', () => {
  const rule = calm.match(
    /\.data-toggle-segmented\[data-segmented-id='replay-day'\]\s*\{([^}]*)\}/,
  );
  assert.ok(rule, 'a rule for the replay switch');
  assert.match(rule[1], /flex-wrap:\s*wrap/);
  assert.match(rule[1], /max-width:\s*none/);
});
