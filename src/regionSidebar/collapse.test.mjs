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

/**
 * The rules from a desktop width up: everything the phone sheet does not
 * cover. The block is read up to the closing brace at the start of a line.
 */
const desktopCss = (() => {
  const m = new RegExp(
    String.raw`@media \(min-width: 961px\),[^{]*\(min-width: ${PHONE_MAX_PX + 1}px\) and \(pointer: none\)\s*\{([\s\S]*?)\n\}`,
  ).exec(css);
  return m ? m[1] : '';
})();

test('css: collapsed hides the sidebar, and the map takes all but a thin strip with the button (issue 53)', () => {
  assert.match(
    css,
    new RegExp(String.raw`body\.${COLLAPSED_CLASS} #region-sidebar`),
  );
  assert.match(
    desktopCss,
    new RegExp(
      String.raw`body\.${COLLAPSED_CLASS}\s*\{[^}]*width:\s*calc\(100vw - var\(--region-sidebar-strip\)\)`,
    ),
  );
  assert.match(
    desktopCss,
    new RegExp(
      String.raw`body\.${COLLAPSED_CLASS}::after\s*\{[^}]*left:\s*100%`,
    ),
  );
});

test('css: from desktop width the map takes most of the screen, the conditions a fixed column on the right (owner, 2026-12-10)', () => {
  assert.ok(desktopCss, 'a min-width media query for desktop');
  // The body is the map pane: the screen less the sidebar column, and a transformed box, so every
  // fixed control inside it is placed against the map and not the whole screen.
  assert.match(
    desktopCss,
    /body\s*\{[^}]*width:\s*calc\(100vw - var\(--region-sidebar-width, 440px\)\)/,
  );
  assert.match(desktopCss, /body\s*\{[^}]*transform:\s*translateZ\(0\)/);
  // The app's own stylesheet sets overflow: hidden on the body, which would
  // clip the sidebar (it sits past the body's edge): the body must not clip.
  assert.match(desktopCss, /body\s*\{[^}]*overflow:\s*visible/);
  // The sidebar starts where the map pane ends, one fixed-width column.
  assert.match(desktopCss, /#region-sidebar\s*\{[^}]*left:\s*100%/);
  assert.match(
    desktopCss,
    /#region-sidebar\s*\{[^}]*width:\s*var\(--region-sidebar-width, 440px\)/,
  );
});

test('css: the map no longer shifts its controls to clear a floating sidebar', () => {
  assert.ok(!/translateX\(414px\)/.test(css), 'the old 414 px shift is gone');
});

test('css: phone width makes the sidebar a bottom sheet', () => {
  const m = new RegExp(
    String.raw`@media \(max-width: ${PHONE_MAX_PX}px\),[^{]*\{([\s\S]*?)\n\}`,
  ).exec(css);
  assert.ok(m, 'phone media query');
  assert.match(m[1], /#region-sidebar/);
  assert.match(m[1], /max-height/);
  assert.match(m[1], /translateX\(0\)/, 'chrome is not shifted on a phone');
});

test('css: from desktop width the layer rail drops its text labels (the map pane is narrow)', () => {
  assert.match(desktopCss, /\.ui-rail__label/);
  assert.match(desktopCss, /display:\s*none/);
});

test('css: in Hebrew the body does not clip the sidebar placed past its edge (it showed black)', () => {
  assert.match(
    desktopCss,
    /html\[dir='rtl'\] body:not\(\.mobile-shell\)\s*\{[^}]*overflow-x:\s*visible/,
  );
});
