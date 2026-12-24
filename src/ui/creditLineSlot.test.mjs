// Issue 67: OpenStreetMap's licence needs the map credit line visible. It has
// its own slot between the side panels, clear of the language button, in both
// languages. Positions were measured in a browser; these tests hold the rules
// that produce them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sheet = (name) =>
  readFileSync(new URL(`./styles/${name}`, import.meta.url), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );
const flat = (css) => css.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')');
const dock = flat(sheet('side-dock.css'));
const DESKTOP =
  'body:not(.mobile-shell):not(.cockpit-mode):not(.ui-clean-view):not(.recording-mode)';

/** The declarations of every rule with exactly this selector. */
function rules(css, selector) {
  const found = [];
  for (let at = css.indexOf(`${selector} {`); at >= 0; at = css.indexOf(`${selector} {`, at + 1)) {
    const open = css.indexOf('{', at);
    found.push(css.slice(open + 1, css.indexOf('}', open)));
  }
  return found;
}

test('on a desktop the credit line spans the map between the side panels', () => {
  const [anchor] = rules(dock, `${DESKTOP} #cesium-credits`);
  assert.ok(anchor, 'the slot rule exists');
  assert.match(anchor, /right: 12px !important/);
  assert.match(anchor, /container: map-credits \/ inline-size/);
  assert.match(dock, /left: calc\(var\(--side-dock-edge\) \+ 12px\) !important/);
});

test('the line starts at the left edge in Hebrew too, wraps, and stops short of the language button', () => {
  const [line, narrow] = rules(
    dock,
    `${DESKTOP} #cesium-credits .cesium-widget-credits`,
  );
  assert.match(line, /right: auto !important/);
  assert.match(line, /left: 0 !important/);
  assert.match(line, /white-space: normal !important/);
  assert.match(line, /max-width: calc\(100% - 6\.5rem\) !important/);
  // Too narrow for both: the line sits above the button.
  assert.match(dock, /@container map-credits \(max-width: 540px\)/);
  assert.match(narrow, /bottom: 2\.4rem/);
  assert.match(narrow, /max-width: 100% !important/);
});

test('the language button keeps the bottom right of the map in both languages', () => {
  const corner = rules(
    dock,
    'body:not(.mobile-shell):not(.cockpit-mode) #corner-actions',
  );
  assert.ok(
    corner.some((body) => /right: 0\.9rem/.test(body)),
    'it sits at the right',
  );
  assert.match(
    dock,
    /#corner-actions, body:not\(\.mobile-shell\):not\(\.cockpit-mode\) \.locale-picker-popup \{ right: 0; left: auto; \}/,
  );
});

test('on a phone the line stops short of the language button', () => {
  assert.match(
    flat(sheet('mobile-shell.css')),
    /#cesium-credits \{[^}]*width: calc\(\(100vw - 96px\) \/ 0\.72\) !important/,
  );
});

test('the leftover Utilities and Authoring panels are never drawn', () => {
  const hidden = /([^{}]*#command-dock,[^{}]*)\{\s*display: none !important;/.exec(
    sheet('region-focus.css'),
  );
  assert.ok(hidden, 'the hiding rule exists');
  for (const id of ['#utilities-panel', '#scene-panel'])
    assert.ok(hidden[1].split(',').some((s) => s.trim() === id), id);
  // The phone Layers sheet shows the layer list alone.
  const phone = flat(sheet('mobile-shell.css'));
  assert.match(phone, /\[data-mobile-sheet='layers'\] #left-panel-stack > #data-panel/);
  assert.doesNotMatch(phone, /#utilities-panel|#scene-panel/);
});
