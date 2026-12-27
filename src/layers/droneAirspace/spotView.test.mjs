import assert from 'node:assert/strict';
import test from 'node:test';
import { cameraForSpotAt, spotOnScreen } from './spotView.js';

const view = { height: 100_000, fovy: Math.PI / 3, canvasHeight: 800 };
const spot = { lat: 32, lon: 35 };

for (const heading of [0, Math.PI / 2, 2.4])
  test(`the camera found for a screen place shows the spot there (heading ${heading})`, () => {
    const at = cameraForSpotAt(spot, { ...view, heading, y: 200, across: -90 });
    const seen = spotOnScreen(spot, { ...view, ...at, heading });
    assert.ok(Math.abs(seen.y - 200) < 0.01);
    assert.ok(Math.abs(seen.across + 90) < 0.01);
  });

test('north up, a spot north of the camera shows above the middle', () => {
  const seen = spotOnScreen({ lat: 32.1, lon: 35 }, { ...view, ...spot });
  assert.ok(seen.y < 400);
});
