import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const css = readFileSync(
  new URL('./styles/mobile-shell.css', import.meta.url),
  'utf8',
);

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
