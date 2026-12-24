import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) =>
  readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
const currentState = read('docs/CURRENT-STATE.md');
const section = currentState.slice(
  currentState.indexOf('## Prohibited & Restricted Airspace'),
  currentState.indexOf('\n## ', currentState.indexOf('## Prohibited')) + 1,
);
const tokens = JSON.parse(read('src/data/layerStateTokenReservations.json'));

test('CURRENT-STATE names the reserved share-link token', () => {
  const token = JSON.stringify(tokens).match(
    /\["drone-airspace","([^"]+)"\]/,
  )?.[1];
  assert.ok(token, 'drone-airspace has a reserved token');
  assert.match(section, new RegExp(`share-link token \`${token}\``));
});

test('CURRENT-STATE states what the layer does not cover', () => {
  assert.match(section, /UAS Facility Map/);
  assert.match(section, /LAANC/);
  assert.match(section, /TFRs/);
});
