import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const read = (name) =>
  readFileSync(new URL(`./styles/${name}`, import.meta.url), 'utf8');
const css = read('mobile-shell.css');

const selector = (scope) =>
  `${scope}:has\\(#replay-banner:not\\(\\[hidden\\]\\)\\)`;
const dock = read('side-dock.css');

test('on a phone the status notice stands under the REPLAY banner (issue 108)', () => {
  const rule = new RegExp(
    `${selector('body\\.mobile-shell')} #global-loading-status \\{[^}]*\\}`,
  ).exec(css);
  assert.match(rule?.[0] ?? '', /top: var\(--replay-notice-top\);/);
  // Same specificity as the hint rule, so it must come after it to win.
  assert.ok(
    rule.index >
      css.indexOf(
        'body.mobile-shell:has(#click-hint:not([hidden])) #global-loading-status',
      ),
  );
  // It moves and stays visible: failed feeds are reported in the same place.
  assert.doesNotMatch(rule[0], /display|visibility|opacity/);
  assert.match(dock, /--replay-notice-top: var\(\s*--replay-banner-space,/);
});

test('on a computer the notice only moves down, and only during a replay', () => {
  const tops = [
    ...dock.matchAll(
      /--replay-notice-top: max\(\s*([^;]+?),\s*var\(--replay-banner-space/g,
    ),
  ].map((match) => match[1].trim());
  // Each starts from the usual place in status.css and desktop-dock.css.
  assert.deepEqual(tops, ['74px', 'calc(clamp(86px, 9.55vh, 108px) + 42px)']);
  assert.match(read('status.css'), /#global-loading-status \{[^}]*top: 74px;/);
  assert.ok(
    read('desktop-dock.css').includes(
      'top: calc(clamp(86px, 9.55vh, 108px) + 42px);',
    ),
  );
});

test("the tapped spot's card starts below the notice, not on it", () => {
  assert.match(
    dock,
    /\.side-cards:not\(\[data-place='low'\]\) \{\s*top: calc\(var\(--replay-notice-top\) \+ var\(--replay-notice-room\)\);/,
  );
});

test('a card at the bottom of the map cannot grow up into the notice', () => {
  assert.match(
    dock,
    /\.side-cards\[data-place='low'\] \.side-card \{\s*max-height: min\(\s*45vh,\s*calc\(\s*100dvh - var\(--replay-notice-top\) - var\(--replay-notice-room\)/,
  );
});

test('on a sideways phone the notice stays over the map, clear of the sheet', () => {
  assert.match(
    read('phone-sideways.css'),
    new RegExp(
      `body\\.mobile-shell #global-loading-status \\{\\s*left: calc\\(\\(100% \\+ var\\(--map-left\\) - var\\(--map-right\\)\\) / 2\\)`,
    ),
  );
});
