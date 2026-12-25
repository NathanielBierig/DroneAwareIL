// Issue 67: OpenStreetMap's licence needs the map credit line visible. It has
// its own slot between the side panels, along the bottom edge (issue 72), in
// both languages. Positions were measured in a browser; these tests hold the rules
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
  'body:not(.mobile-shell):not(.ui-clean-view)';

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
  assert.match(dock, /left: calc\(var\(--side-dock-edge\) \+ 12px\) !important/);
});

test('the line starts at the left edge in Hebrew too, and wraps inside the map', () => {
  const [line] = rules(
    dock,
    `${DESKTOP} #cesium-credits .cesium-widget-credits`,
  );
  assert.match(line, /right: auto !important/);
  assert.match(line, /left: 0 !important/);
  assert.match(line, /white-space: normal !important/);
  assert.match(line, /max-width: 100% !important/);
  // A link too long for a narrow map wraps too, instead of running past it.
  const [link] = rules(
    dock,
    'body:not(.mobile-shell) #cesium-credits .cesium-widget-credits a:not(:has(img))',
  );
  assert.match(link, /max-width: 100%/);
  assert.match(link, /white-space: normal/);
});

test('on a desktop the line sits on the bottom edge, the GNSS note and the language button above it (issue 72)', () => {
  assert.match(
    flat(sheet('desktop-dock.css')),
    /:is\(#cesium-credits, #gev-credits\) \{ bottom: 0px; \}/,
  );
  const above = /bottom: calc\(var\(--credit-line-height, 28px\) \+ 6px/;
  // The measured height places both, so a line that wraps lifts them.
  const calm = flat(sheet('calm.css'));
  const [note] = rules(calm, '.gnss-note');
  assert.match(note, above);
  assert.doesNotMatch(note, /top:/);
  // No other rule may put the note anywhere else on a desktop.
  for (const [, body] of calm.matchAll(/\.gnss-note \{([^}]*)\}/g))
    if (body !== note) assert.doesNotMatch(body, /(?:^|\s)(?:top|bottom|inset):/);
  const corner = rules(dock, 'body:not(.mobile-shell) #corner-actions');
  assert.ok(corner.some((body) => above.test(body)));
});

test('on a phone the line stands on the tab bar, the sheets on the line, and the GNSS note on the sheets (issue 72)', () => {
  const phone = flat(sheet('mobile-shell.css'));
  const region = flat(sheet('region-sidebar.css'));
  const lines = [
    ...phone.matchAll(/#(?:cesium|gev)-credits \{([^}]*tab-space[^}]*)\}/g),
  ];
  assert.equal(lines.length, 2);
  for (const [, body] of lines)
    assert.match(body, /bottom: var\(--mobile-tab-space\) !important/);
  assert.match(
    phone,
    /--mobile-map-bottom: calc\(var\(--mobile-tab-space\) \+ var\(--credit-line-height, 22px\)\)/,
  );
  // Both sheets start at the top of the line.
  assert.match(region, /--region-sheet-bottom: var\(--mobile-map-bottom, 80px\)/);
  assert.match(
    phone,
    /#left-panel-stack \{ position: fixed; top: auto; right: 0; bottom: var\(--mobile-map-bottom\);/,
  );
  // The note is above the line, and above the sheet when one is there.
  const [note] = rules(phone, 'body.mobile-shell .gnss-note');
  assert.match(
    note,
    /bottom: calc\(max\(var\(--mobile-map-bottom\), var\(--region-sheet-top, 0px\)\) \+ 6px\)/,
  );
  const [open] = rules(phone, 'body.mobile-shell[data-mobile-sheet] .gnss-note');
  assert.match(
    open,
    /bottom: calc\(var\(--mobile-map-bottom\) \+ var\(--mobile-sheet-height, 0px\) \+ 6px\)/,
  );
});

test('the language button keeps the bottom right of the map in both languages', () => {
  const corner = rules(
    dock,
    'body:not(.mobile-shell) #corner-actions',
  );
  assert.ok(
    corner.some((body) => /right: 0\.9rem/.test(body)),
    'it sits at the right',
  );
  assert.match(
    dock,
    /#corner-actions, body:not\(\.mobile-shell\) \.locale-picker-popup \{ right: 0; left: auto; \}/,
  );
});

test('on a phone the line spans the map and wraps inside it', () => {
  assert.match(
    flat(sheet('mobile-shell.css')),
    /#cesium-credits \{[^}]*width: calc\(\(100% - 16px\) \/ 0\.72\) !important/,
  );
});

test('the leftover Utilities panel is never drawn', () => {
  const hidden = /([^{}]*#command-dock,[^{}]*)\{\s*display: none !important;/.exec(
    sheet('region-focus.css'),
  );
  assert.ok(hidden, 'the hiding rule exists');
  assert.ok(
    hidden[1].split(',').some((s) => s.trim() === '#utilities-panel'),
  );
  // The phone Layers sheet shows the layer list alone.
  const phone = flat(sheet('mobile-shell.css'));
  assert.match(phone, /\[data-mobile-sheet='layers'\] #left-panel-stack > #data-panel/);
  assert.doesNotMatch(phone, /#utilities-panel/);
});
