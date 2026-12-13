import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { MOBILE_TABS } from './mobileShell.js';

// UX review 2026-12-13: upstream group names ("Infrastructure", "Events"),
// the phone tab "Context" and chips whose on/off state was unclear.
const panel = readFileSync(new URL('./layerPanel.js', import.meta.url), 'utf8');

test('the layer groups for zones and GNSS say what they are', () => {
  const groups = panel.slice(panel.indexOf('const PANEL_GROUPS ='));
  assert.match(groups, /label: msg\('Airspace'\),\s*ids: \[[^\]]*'drone-airspace'/);
  assert.match(groups, /label: msg\('Navigation signals'\),\s*ids: \[[^\]]*'gnss-integrity'/);
});

test('the phone tab with the brief is called Briefing', () => {
  const tab = MOBILE_TABS.find((entry) => entry.sheet === 'context');
  assert.equal(String(tab.label), 'Briefing');
});

test('a chip that is on shows a tick', () => {
  const css = readFileSync(new URL('./styles/calm.css', import.meta.url), 'utf8');
  assert.match(css, /\.data-toggle-chip\.active::before \{\s*content: '✓';/);
});
