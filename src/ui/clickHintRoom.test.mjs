import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const css = (name) =>
  readFileSync(new URL(`./styles/${name}`, import.meta.url), 'utf8');

test('the first-visit hint leaves room for the button that hides the conditions bar', () => {
  // The button is 28px wide on the map's edge; the hint starts 12px in.
  const wide =
    /\.click-hint \{[^}]*100% - var\(--side-dock-edge\) - (\d+)px/.exec(
      css('side-dock.css'),
    );
  assert.ok(Number(wide?.[1]) >= 12 + 28 + 12);
  const narrow =
    /\(min-width: 701px\) and \(pointer: none\) \{\s*body\.mobile-shell \.click-hint,[^}]*right: (\d+)px/.exec(
      css('mobile-shell.css'),
    );
  assert.ok(Number(narrow?.[1]) >= 28 + 10);
});
