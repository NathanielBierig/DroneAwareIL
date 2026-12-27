import { createSurfaceServices } from './surfaceServices.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createApplicationCatalog } from './constructCatalog.js';
import { createStandaloneLayerSources } from '../standalone/layerSources.js';
import { catalogControlServices } from './catalog.js';
import { LayerLifecycle } from '../data/lifecycle.js';
import { worldClock } from '../time/worldClock.js';

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

test('catalogs construct distinct layers from their supplied sources', async (t) => {
  const a = new AbortController();
  const b = new AbortController();
  t.after(() => {
    a.abort();
    b.abort();
    worldClock.goLive();
  });
  const first = createApplicationCatalog({
    sources: createStandaloneLayerSources(),
    signal: a.signal,
    surface: fixtureSurface(a.signal),
  });
  const second = createApplicationCatalog({
    sources: createStandaloneLayerSources(),
    signal: b.signal,
    surface: fixtureSurface(b.signal),
  });
  assert.equal(first.layers.length, 7);
  assert.notEqual(first.weatherClock, second.weatherClock);
  // Time moves on the world clock, which the catalog's weather clock follows.
  assert.equal(first.weatherClock.world, worldClock);
  worldClock.seek(Date.parse('2026-09-21T12:00:00.000Z'));
  await flush();
  assert.match(
    first.get('wind').getRowControls().info,
    /Forecast · does not follow history/,
  );
  assert.equal(second.get('wind').getRowControls().summary.status, null);
  for (const id of ['weather-radar', 'weather-satellite', 'weather-lightning'])
    assert.equal(
      first.get(id).getDiagnostics().clock.target,
      '2026-09-21T12:00:00.000Z',
    );
  assert.ok(first.get('gnss-integrity'));
  assert.ok(first.get('drone-airspace'));
  assert.ok(!first.layers.some(({ id }) => id.startsWith('bhote-koshi')));
  const lifecycle = new LayerLifecycle({});
  for (const layer of first.layers) lifecycle.register(layer);
  const rows = lifecycle.getAll();
  assert.equal(
    rows.find((row) => row.id === 'flights')?.showInTogglePanel,
    true,
    'ordinary data layer entries remain visible',
  );
  assert.deepEqual(
    first.layers.map(({ id }) => id),
    second.layers.map(({ id }) => id),
  );
  for (const layer of first.layers)
    assert.notEqual(layer, second.get(layer.id));
  assert.equal(
    catalogControlServices(first).flightsLayer,
    first.get('flights'),
  );
  a.abort();
  worldClock.seek(Date.parse('2026-09-21T13:00:00.000Z'));
  await flush();
  assert.equal(
    first.weatherClock.getState().target,
    '2026-09-21T12:00:00.000Z',
    'an aborted catalog no longer follows the world clock',
  );
  assert.equal(
    second.weatherClock.getState().target,
    '2026-09-21T13:00:00.000Z',
  );
});

test('invalid or already cancelled construction fails', () => {
  const lifetime = new AbortController();
  assert.throws(
    () =>
      createApplicationCatalog({
        sources: { flights: {} },
        signal: lifetime.signal,
        surface: fixtureSurface(lifetime.signal),
      }),
    /catalog source/,
  );
  lifetime.abort();
  assert.throws(
    () =>
      createApplicationCatalog({
        sources: createStandaloneLayerSources(),
        signal: lifetime.signal,
      }),
    { name: 'AbortError' },
  );
});

test('a replay starting or ending hides and shows the live planes (issue 83)', async (t) => {
  const lifetime = new AbortController();
  t.after(() => lifetime.abort());
  t.mock.method(console, 'warn', () => {});
  const catalog = createApplicationCatalog({
    sources: createStandaloneLayerSources(),
    signal: lifetime.signal,
    surface: fixtureSurface(lifetime.signal),
  });
  const flights = catalog.get('flights');
  const gnss = catalog.get('gnss-integrity');
  assert.equal(flights.getStats().replayHidden, undefined);
  await gnss.setReplay({ day: '2025-06-13' });
  assert.equal(flights.getStats().replayHidden, true);
  await gnss.clearReplay();
  assert.equal(flights.getStats().replayHidden, undefined);
});

function fixtureSurface(signal) {
  return createSurfaceServices({
    terrainSource: { getHeights: async () => [] },
    signal,
    eventTarget: null,
  });
}

test('a GNSS integrity source can set the layer evidence window', (t) => {
  const lifetime = new AbortController();
  t.after(() => lifetime.abort());
  const gnssLayer = (descriptor) => {
    const sources = createStandaloneLayerSources();
    sources['gnss-integrity'] = {
      getSnapshot: async () => ({}),
      ...descriptor,
    };
    return createApplicationCatalog({
      sources,
      signal: lifetime.signal,
      surface: fixtureSurface(lifetime.signal),
    }).get('gnss-integrity');
  };
  const shows = (layer, minutes, hours) => {
    assert.equal(layer.provenance.window.minutes, minutes);
    const { info } = layer.getRowControls();
    // The window is the server's; since issue 24 the line reads it in hours
    // ("last 24 h"), not minutes.
    assert.match(info, new RegExp(`last ${hours.replace('.', '\\.')} h`));
  };
  shows(gnssLayer({ windowMs: 65 * 60_000 }), 65, '1.1');
  // The application's default live window is the server's 24 hours.
  shows(gnssLayer({}), 1440, '24');
  for (const windowMs of [
    undefined,
    null,
    NaN,
    Infinity,
    0,
    -60_000,
    '3600000',
  ])
    assert.equal(
      gnssLayer({ windowMs }).provenance.window.minutes,
      1440,
      `${String(windowMs)} falls back to the default`,
    );
});
