import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FLEET_ICON_SIZE_PX,
  NORMAL_SCALE_BY_DISTANCE,
} from './aircraftIconLayer.js';
import { nearFarScalarValueAtDistance } from './focusDeemphasis.js';

// Owner-approved design (2026-11-24, step 5): small plane icons on the home
// map, about 9 px, so a crowd over Tel Aviv does not hide the zones.
const sizeAt = (distanceM) =>
  FLEET_ICON_SIZE_PX *
  nearFarScalarValueAtDistance(NORMAL_SCALE_BY_DISTANCE, distanceM);

test('at the home view (440 km) a plane icon is about 9 px', () => {
  const px = sizeAt(440_000);
  assert.ok(px >= 8 && px <= 10, `drawn at ${px.toFixed(1)} px`);
});

test('zoomed far out the icon stays readable (not below 8 px)', () => {
  assert.ok(sizeAt(8_000_000) >= 8);
});

test('close up the icon keeps its established large size', () => {
  assert.ok(sizeAt(1_000) >= 55, `close up ${sizeAt(1_000)} px`);
});
