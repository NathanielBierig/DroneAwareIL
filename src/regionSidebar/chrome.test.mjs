import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PHONE_MAX_PX } from './collapse.js';

const read = (f) =>
  readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const sidebarCss = read('src/ui/styles/region-sidebar.css');
const focusCss = read('src/ui/styles/region-focus.css');

const desktopCss = (() => {
  const m = new RegExp(
    String.raw`@media \(min-width: ${PHONE_MAX_PX + 1}px\)\s*\{([\s\S]*?)\n\}`,
  ).exec(sidebarCss);
  return m ? m[1] : '';
})();

test('the left rail hides its label backdrop together with its labels (no empty grey box)', () => {
  // The rail draws a 170 px backdrop (::after) behind its text labels. With the
  // labels hidden for the narrow map pane it was left behind as an empty box.
  assert.match(
    desktopCss,
    /\.gev-panel-rail--left[^{]*\.ui-rail::after\s*\{[^}]*display:\s*none/,
  );
});

test('the empty Context panel and its target button are hidden, not removed', () => {
  // Hidden by CSS only, like the other upstream entry points: the app's own
  // services still expect the element to exist.
  assert.match(focusCss, /#right-context-rail/);
  const rule = /([^{}]*#right-context-rail[^{}]*)\{([^}]*)\}/.exec(focusCss);
  assert.ok(rule, 'a rule that targets #right-context-rail');
  assert.match(rule[2], /display:\s*none\s*!important/);
});

test('the layer rail itself stays (the layer toggles are the way to switch layers)', () => {
  assert.ok(!/\.gev-panel-rail--left\s*\{[^}]*display:\s*none/.test(sidebarCss));
  assert.ok(!/#left-panel-stack\s*\{[^}]*display:\s*none/.test(focusCss));
});

test('the style badge and the top-right round buttons are hidden, not removed (owner, 2026-11-25)', () => {
  for (const selector of ['#style-indicator', '#top-center-actions']) {
    const rule = new RegExp(
      String.raw`([^{}]*${selector}[^{}]*)\{([^}]*)\}`,
    ).exec(focusCss);
    assert.ok(rule, `a rule that targets ${selector}`);
    assert.match(rule[2], /display:\s*none\s*!important/);
  }
});
