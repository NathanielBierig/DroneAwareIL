import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  KEY_BIG_STEP_PX,
  KEY_STEP_PX,
  MAP_MIN_PX,
  PANELS,
  clampWidth,
  defaultPanelWidths,
  maxWidth,
  widthFromKey,
  widthFromPointer,
} from './panelResize.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

test('a panel stays between its limits on a wide window', () => {
  const room = { viewport: 1900, reserved: 48 + 440 };
  assert.equal(clampWidth('left', 100, room), PANELS.left.min);
  assert.equal(clampWidth('left', 2000, room), PANELS.left.max);
  assert.equal(clampWidth('right', 400, room), 400);
});

test('a panel never squeezes the map below MAP_MIN_PX', () => {
  const room = { viewport: 1000, reserved: 48 + 340 };
  assert.equal(maxWidth('left', room), 1000 - 48 - 340 - MAP_MIN_PX);
  assert.equal(clampWidth('left', 500, room), 1000 - 48 - 340 - MAP_MIN_PX);
});

test('on a tiny window the minimum wins over the map', () => {
  const room = { viewport: 800, reserved: 48 + 440 };
  assert.equal(maxWidth('left', room), PANELS.left.min);
  assert.equal(clampWidth('left', 400, room), PANELS.left.min);
});

test('the pointer sets the width from the physical edge', () => {
  const frame = { viewport: 1250, strip: 48 };
  assert.equal(widthFromPointer('left', 400, frame), 352);
  assert.equal(widthFromPointer('right', 850, frame), 400);
});

test('arrow keys move the edge the way the arrow points, in both languages', () => {
  const room = { viewport: 1900, reserved: 500 };
  assert.equal(widthFromKey('left', 'ArrowRight', { width: 300, room }), 300 + KEY_STEP_PX);
  assert.equal(widthFromKey('right', 'ArrowRight', { width: 400, room }), 400 - KEY_STEP_PX);
  assert.equal(
    widthFromKey('right', 'ArrowLeft', { width: 400, shift: true, room }),
    400 + KEY_BIG_STEP_PX,
  );
  assert.equal(widthFromKey('left', 'Home', { width: 300, room }), PANELS.left.min);
  assert.equal(widthFromKey('right', 'End', { width: 300, room }), maxWidth('right', room));
  assert.equal(widthFromKey('left', 'a', { width: 300, room }), null);
});

test('the page has a labelled, focusable resize handle for each panel', () => {
  const index = read('index.html');
  for (const [id, controls] of [
    ['side-dock-resize', 'data-panel'],
    ['region-sidebar-resize', 'region-sidebar'],
  ]) {
    const tag = new RegExp(`<div[^>]*id="${id}"[^>]*>`).exec(index)?.[0];
    assert.ok(tag, id);
    assert.match(tag, /role="separator"/);
    assert.match(tag, /tabindex="0"/);
    assert.match(tag, /aria-orientation="vertical"/);
    assert.match(tag, new RegExp(`aria-controls="${controls}"`));
    assert.match(tag, /aria-label="[^"]+"/);
  }
  const toggle = /<button[^>]*id="side-dock-toggle"[^>]*>/.exec(index)?.[0];
  assert.ok(toggle, 'a collapse button for the data layers panel');
  assert.match(toggle, /aria-controls="data-panel"/);
  assert.match(toggle, /aria-label="[^"]+"/);
});

test('nothing about the panel sizes is stored between visits (owner, 2026-12-16)', () => {
  const src = read('src/ui/panelResize.js') + read('src/regionSidebar/boot.js');
  assert.ok(!/localStorage|sessionStorage|indexedDB|document\.cookie/.test(src));
});

test('the default widths match the clamps in the stylesheets', () => {
  const dockCss = read('src/ui/styles/side-dock.css');
  const sidebarCss = read('src/ui/styles/region-sidebar.css');
  assert.match(dockCss, /--side-dock-width:\s*clamp\(240px, 24vw, 300px\)/);
  assert.match(sidebarCss, /--region-sidebar-width:\s*clamp\(320px, 34vw, 440px\)/);
  assert.deepEqual(defaultPanelWidths(1000), { strip: 48, dock: 240, sidebar: 340 });
  assert.deepEqual(defaultPanelWidths(1900), { strip: 48, dock: 300, sidebar: 440 });
});

test('css: the map canvas starts at the dock edge, so it ends exactly at each panel', () => {
  const dockCss = read('src/ui/styles/side-dock.css');
  assert.match(dockCss, /#cesiumContainer[^{]*\{[^}]*left:\s*var\(--side-dock-edge\)/);
});
