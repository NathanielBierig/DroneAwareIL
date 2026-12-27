import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = (name) =>
  readFileSync(new URL(`./styles/${name}.css`, import.meta.url), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );

/** Every `selector { body }` in a stylesheet, outer at-rules flattened. */
const rules = (source) =>
  [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selector: selector.trim(),
    body,
  }));

test('the overlay starts where the map starts (issue 88)', () => {
  // The plane box is drawn in map canvas coordinates, so any rule that moves
  // the map sideways has to move the overlay with it.
  for (const name of ['side-dock', 'foundation', 'mobile-shell', 'controls']) {
    for (const { selector, body } of rules(css(name))) {
      if (!selector.includes('#cesiumContainer')) continue;
      if (!/(^|[;\s])(left|right|width|margin|inset|transform)\s*:/.test(body))
        continue;
      // foundation.css gives each its own full-page box; mobile only trims
      // the bottom, so neither moves the origin.
      if (name === 'foundation' || /body\.mobile-shell/.test(selector))
        continue;
      assert.match(selector, /#world-overlay-root/, `${name}.css: ${selector}`);
    }
  }
  assert.match(
    css('side-dock'),
    /:is\(#cesiumContainer, #world-overlay-root\)\s*\{[^}]*left:\s*var\(--side-dock-edge\)/,
  );
});
