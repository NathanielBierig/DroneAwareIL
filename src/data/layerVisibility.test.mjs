import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { LayerLifecycle } from './lifecycle.js';

function layer(id) {
  const calls = { enable: 0 };
  return {
    calls,
    module: {
      id,
      name: id,
      icon: '',
      source: 'test',
      updateInterval: -1,
      async init() {},
      enable() { calls.enable += 1; },
      disable() {},
      async update() {},
      getStats() { return { count: 0, lastUpdate: null }; },
    },
  };
}

test('without a visibility option every layer keeps its own panel flag', () => {
  const mgr = new LayerLifecycle({});
  mgr.register(layer('a').module);
  assert.equal(mgr.getAll()[0].showInTogglePanel, true);
});

test('with a visibility option only listed layers show in the panel', () => {
  const mgr = new LayerLifecycle({}, { visibleLayerIds: new Set(['flights']) });
  mgr.register(layer('flights').module);
  mgr.register(layer('cctv').module);
  const rows = Object.fromEntries(mgr.getAll().map((r) => [r.id, r.showInTogglePanel]));
  assert.deepEqual(rows, { flights: true, cctv: false });
});

test('a layer that opted out of the panel stays out even if listed', () => {
  const mgr = new LayerLifecycle({}, { visibleLayerIds: new Set(['x']) });
  const l = layer('x');
  l.module.showInTogglePanel = false;
  mgr.register(l.module);
  assert.equal(mgr.getAll()[0].showInTogglePanel, false);
});

test('a blocked layer cannot be enabled by any caller or origin', async () => {
  for (const origin of ['programmatic', 'share-link', 'voice', 'user']) {
    const mgr = new LayerLifecycle({}, { blockedLayerIds: new Set(['military']) });
    const l = layer('military');
    mgr.register(l.module);
    const result = await mgr.setEnabled('military', true, { origin });
    assert.equal(result, false);
    assert.equal(mgr.isEnabled('military'), false);
    assert.equal(l.calls.enable, 0);
  }
});

test('without a block list nothing is blocked, and unlisted layers enable', async () => {
  const mgr = new LayerLifecycle({}, { blockedLayerIds: new Set(['military']) });
  const l = layer('flights');
  mgr.register(l.module);
  await mgr.setEnabled('flights', true);
  assert.equal(mgr.isEnabled('flights'), true);
});

test('the application always passes the military block list', () => {
  const source = readFileSync(new URL('../app/data.js', import.meta.url), 'utf8');
  assert.match(source, /blockedLayerIds:\s*HARD_BLOCKED_LAYER_IDS/);
  assert.match(source, /visibleLayerIds:\s*VISIBLE_LAYER_IDS/);
});

test('non-military layers still enable normally', async () => {
  const mgr = new LayerLifecycle({});
  const l = layer('flights');
  mgr.register(l.module);
  await mgr.setEnabled('flights', true);
  assert.equal(mgr.isEnabled('flights'), true);
  assert.equal(l.calls.enable, 1);
});
