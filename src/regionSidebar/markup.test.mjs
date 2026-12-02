import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (f) =>
  readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const idsIn = (html) => [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
const index = read('index.html');
const briefing = read('briefing.html');
const sidebar =
  /<aside id="region-sidebar"[\s\S]*?<\/aside>/.exec(index)?.[0] ?? '';

test('the map page has the conditions sidebar', () => {
  assert.ok(sidebar, 'aside#region-sidebar exists');
});

test('the sidebar has every control id the briefing form code needs', () => {
  const need = [
    'controls',
    'place',
    'lat',
    'lon',
    'altitude',
    'aircraft',
    'go',
    'status',
    'result',
  ];
  const have = idsIn(sidebar);
  for (const id of need) assert.ok(have.includes(id), `sidebar id ${id}`);
  const inBriefing = idsIn(briefing);
  for (const id of need)
    assert.ok(inBriefing.includes(id), `briefing id ${id}`);
});

test('no id in the sidebar is used elsewhere on the map page', () => {
  const rest = index.replace(sidebar, '');
  for (const id of idsIn(sidebar))
    assert.ok(!idsIn(rest).includes(id), `duplicate id ${id}`);
});

test('the aircraft chips in the sidebar match the briefing page', () => {
  const chips = (h) =>
    [...h.matchAll(/name="aircraft" value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(chips(sidebar), chips(briefing));
});

test('the page title is not the upstream name', () => {
  assert.doesNotMatch(index, /<title>God's Eye View<\/title>/);
});

test('the sidebar says military aircraft are missing', () => {
  assert.match(sidebar, /Military aircraft are not shown\. An empty sky is not a clear sky\./);
});
