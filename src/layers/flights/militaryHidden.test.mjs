// Hard rule: no military aircraft on the map. The real classification registry
// feeds the real filter here; the military layer itself is gone, so this is the
// only thing between a military aircraft in the civil feed and the map.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createMilitaryRegistry } from '../aircraft/classification.js';
import { createCivilRegionPolicy } from './regionFilter.js';

const at = (id) => ({
  id,
  latitude: 32,
  longitude: 34.9,
  baroAltitudeM: 900,
});
const civil = at('738abc');
const military = at('AE0001');

function setup(getIdentities) {
  let time = 10_000_000;
  const registry = createMilitaryRegistry({
    now: () => time,
    source: { getSnapshot: async () => ({ records: [] }), getIdentities },
  });
  return {
    shown: createCivilRegionPolicy(registry),
    poll: () => registry.refreshMilitaryRegistryIfStale(),
    pass: (ms) => (time += ms),
  };
}

test('loaded: the civil aircraft shows, the military one stays hidden', async () => {
  const { shown, poll } = setup(async () => ['ae0001']);
  await poll();
  assert.equal(shown(civil), true);
  assert.equal(shown(military), false);
});

test('not loaded yet: nothing shows', () => {
  const { shown } = setup(async () => ['ae0001']);
  assert.equal(shown(military), false);
  assert.equal(shown(civil), false);
});

test('the classification fails to load: nothing shows, however often it is tried', async () => {
  const { shown, poll, pass } = setup(async () => {
    throw new Error('down');
  });
  for (let i = 0; i < 3; i++) {
    await poll();
    assert.equal(shown(military), false);
    assert.equal(shown(civil), false);
    pass(10 * 60_000);
  }
});

test('it loaded once and then keeps failing: nothing shows after 15 minutes', async () => {
  let down = false;
  const { shown, poll, pass } = setup(async () => {
    if (down) throw new Error('down');
    return ['ae0001'];
  });
  await poll();
  down = true;
  pass(15 * 60_000);
  await poll();
  assert.equal(shown(civil), true, 'still recent at 15 minutes');
  assert.equal(shown(military), false);
  pass(1);
  assert.equal(shown(civil), false);
  assert.equal(shown(military), false);
  down = false;
  pass(60_000);
  await poll();
  assert.equal(shown(civil), true, 'back once it loads again');
  assert.equal(shown(military), false);
});
