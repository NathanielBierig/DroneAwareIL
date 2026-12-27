import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const read = (name) =>
  readFileSync(new URL(`./styles/${name}`, import.meta.url), 'utf8');
const css = read('mobile-shell.css');

test('on a phone the status notice stands under the REPLAY banner (issue 108)', () => {
  const rule =
    /body\.mobile-shell:has\(#replay-banner:not\(\[hidden\]\)\) #global-loading-status \{\s*top: var\(\s*--replay-banner-space,/.exec(
      css,
    );
  assert.ok(rule, 'the notice starts where the measured banner ends');
  // Same specificity as the hint rule, so it must come after it to win.
  assert.ok(
    rule.index >
      css.indexOf(
        'body.mobile-shell:has(#click-hint:not([hidden])) #global-loading-status',
      ),
  );
  // It moves and stays visible: failed feeds are reported in the same place.
  assert.doesNotMatch(
    /#replay-banner:not\(\[hidden\]\)\) #global-loading-status \{[^}]*\}/.exec(
      css,
    )[0],
    /display|visibility|opacity/,
  );
});

test('on a computer the notice only moves down, and only during a replay', () => {
  const rules = [
    ...read('side-dock.css').matchAll(
      /body:not\(\.mobile-shell\):has\(#replay-banner:not\(\[hidden\]\)\)\s+#global-loading-status \{\s*top: max\(\s*([^;]+?),\s*var\(--replay-banner-space/g,
    ),
  ].map((match) => match[1].trim());
  // Each starts from the usual place in status.css and desktop-dock.css.
  assert.deepEqual(rules, [
    '74px',
    'calc(clamp(86px, 9.55vh, 108px) + 42px)',
  ]);
  assert.match(read('status.css'), /#global-loading-status \{[^}]*top: 74px;/);
  assert.ok(
    read('desktop-dock.css').includes(
      'top: calc(clamp(86px, 9.55vh, 108px) + 42px);',
    ),
  );
});
