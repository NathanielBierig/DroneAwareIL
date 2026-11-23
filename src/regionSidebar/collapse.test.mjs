import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  COLLAPSED_CLASS,
  PHONE_MAX_PX,
  startsCollapsed,
  toggleCollapsed,
} from './collapse.js';

const read = (f) =>
  readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const css = read('src/ui/styles/region-sidebar.css');
const index = read('index.html');

test('the sidebar starts collapsed on a phone and open on a desktop', () => {
  assert.equal(startsCollapsed(390), true);
  assert.equal(startsCollapsed(PHONE_MAX_PX), true);
  assert.equal(startsCollapsed(PHONE_MAX_PX + 1), false);
  assert.equal(startsCollapsed(1280), false);
});

test('toggling flips the body class and reports the new state', () => {
  const classes = new Set();
  const body = {
    classList: {
      toggle: (name, force) => {
        const on = force ?? !classes.has(name);
        if (on) classes.add(name);
        else classes.delete(name);
        return on;
      },
      contains: (name) => classes.has(name),
    },
  };
  assert.equal(toggleCollapsed(body), true);
  assert.ok(classes.has(COLLAPSED_CLASS));
  assert.equal(toggleCollapsed(body), false);
  assert.ok(!classes.has(COLLAPSED_CLASS));
});

test('the page has a toggle button outside the sidebar, with a label for screen readers', () => {
  assert.match(index, /<button[^>]*id="region-sidebar-toggle"/);
  const button = /<button[^>]*id="region-sidebar-toggle"[^>]*>/.exec(index)[0];
  assert.match(button, /aria-label=/);
  assert.match(button, /aria-controls="region-sidebar"/);
});

test('css: collapsed hides the sidebar and gives the app chrome its place back', () => {
  assert.match(css, new RegExp(`body\.${COLLAPSED_CLASS} #region-sidebar`));
  assert.match(
    css,
    new RegExp(`body\.${COLLAPSED_CLASS}[^{]*\.gev-panel-rail--left`),
  );
});

test('css: phone width makes the sidebar a bottom sheet', () => {
  const m = new RegExp(
    String.raw`@media \(max-width: ${PHONE_MAX_PX}px\)\s*\{([\s\S]*?)\n\}`,
  ).exec(css);
  assert.ok(m, 'phone media query');
  assert.match(m[1], /#region-sidebar/);
  assert.match(m[1], /max-height/);
  assert.match(m[1], /translateX\(0\)/, 'chrome is not shifted on a phone');
});

test('css: below 1500px the shifted layer rail drops its text labels so it clears the Context panel', () => {
  assert.match(css, /@media \(max-width: 1500px\)/);
  assert.match(css, /\.ui-rail__label/);
});
