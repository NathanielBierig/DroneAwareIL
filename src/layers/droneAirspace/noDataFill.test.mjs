import assert from 'node:assert/strict';
import test from 'node:test';
import { noDataFill } from './index.js';
import { NO_DATA_COLOR, NO_DATA_FILL_ALPHA } from './noData.js';

test('the grey wash reaches the renderer in its own 0 to 1 colour units', () => {
  const [r, g, b, alpha] = noDataFill();
  for (const channel of [r, g, b])
    assert.ok(channel > 0 && channel <= 1, `channel ${channel}`);
  assert.deepEqual(
    [r, g, b].map((channel) => Math.round(channel * 255)),
    [...NO_DATA_COLOR],
  );
  assert.equal(alpha, NO_DATA_FILL_ALPHA);
});
