import test from 'node:test';
import assert from 'node:assert/strict';
import { createMilitaryRegistry } from './classification.js';

test('classification instances have independent identities, listeners and active states', () => {
  let requests = 0;
  const source = {
    getSnapshot() {
      requests++;
    },
  };
  const first = createMilitaryRegistry({ source });
  const second = createMilitaryRegistry({ source });
  let firstEvents = 0;
  let secondEvents = 0;
  first.onMilitaryLayerActiveChange(() => firstEvents++);
  second.onMilitaryLayerActiveChange(() => secondEvents++);
  first.registerMilitaryIcaos([' ABC123 ']);
  first.setMilitaryLayerActive(true);
  assert.equal(first.isMilitaryIcao('abc123'), true);
  assert.equal(second.isMilitaryIcao('abc123'), false);
  assert.equal(firstEvents, 1);
  assert.equal(secondEvents, 0);
  assert.equal(second.isMilitaryLayerActive(), false);
  assert.equal(requests, 0);
  first.dispose();
  second.dispose();
});

test('classification uses normalized identities and respects its polling interval and active layer', async () => {
  let time = 120000;
  let calls = 0;
  const registry = createMilitaryRegistry({
    now: () => time,
    source: {
      async getSnapshot() {
        calls++;
        return { records: [{ id: 'abc123' }] };
      },
    },
  });
  await registry.refreshMilitaryRegistryIfStale();
  await registry.refreshMilitaryRegistryIfStale();
  assert.equal(calls, 1);
  assert.equal(registry.isMilitaryIcao('abc123'), true);
  time += 60000;
  registry.setMilitaryLayerActive(true);
  await registry.refreshMilitaryRegistryIfStale();
  assert.equal(calls, 1);
  registry.setMilitaryLayerActive(false);
  await registry.refreshMilitaryRegistryIfStale();
  assert.equal(calls, 2);
  registry.dispose();
});

test('source replacement rejects an old response and disposal cancels the current request', async () => {
  let resolveOld;
  let resolveNew;
  let oldSignal;
  let newSignal;
  const registry = createMilitaryRegistry({
    source: {
      getSnapshot(query, { signal }) {
        oldSignal = signal;
        return new Promise((resolve) => {
          resolveOld = resolve;
        });
      },
    },
  });
  const old = registry.refreshMilitaryRegistryIfStale();
  const application = new AbortController();
  registry.configureSource(
    {
      getSnapshot(query, { signal }) {
        newSignal = signal;
        return new Promise((resolve) => {
          resolveNew = resolve;
        });
      },
    },
    { signal: application.signal },
  );
  const current = registry.refreshMilitaryRegistryIfStale();
  resolveOld({ records: [{ id: 'abc123' }] });
  await old;
  application.abort();
  resolveNew({ records: [{ id: 'def456' }] });
  await current;
  assert.equal(oldSignal.aborted, true);
  assert.equal(newSignal.aborted, true);
  assert.equal(registry.isMilitaryIcao('abc123'), false);
  assert.equal(registry.isMilitaryIcao('def456'), false);
  registry.dispose();
});

test('a failed classification source preserves known identities and makes no fallback request', async () => {
  let time = 120000;
  let calls = 0;
  const registry = createMilitaryRegistry({
    now: () => time,
    source: {
      async getSnapshot() {
        calls++;
        throw new Error('fixture source unavailable');
      },
    },
  });
  registry.registerMilitaryIcaos(['abc123']);
  time += 60000;
  await assert.doesNotReject(registry.refreshMilitaryRegistryIfStale());
  assert.equal(calls, 1);
  assert.equal(registry.isMilitaryIcao('abc123'), true);
  registry.dispose();
  assert.equal(registry.isMilitaryIcao('abc123'), false);
});

test('disposing a registry fed directly by its layer also clears classification', () => {
  const registry = createMilitaryRegistry();
  registry.registerMilitaryIcaos(['abc123']);
  registry.dispose();
  assert.equal(registry.isMilitaryIcao('abc123'), false);
});

test('classification prefers an explicit identity capability over positioned observations', async () => {
  const registry = createMilitaryRegistry({
    source: {
      getSnapshot() {
        assert.fail(
          'position snapshots must not replace an available identity capability',
        );
      },
      async getIdentities() {
        return ['abc123'];
      },
    },
  });
  await registry.refreshMilitaryRegistryIfStale();
  assert.equal(registry.isMilitaryIcao('abc123'), true);
  registry.dispose();
});

// Hard rule: no military aircraft on the map. The region fork blocks the
// military layer, so the registry must classify aircraft without it.
test('the registry loads by itself while the military layer is never enabled', async () => {
  const source = {
    getSnapshot: async () => ({ records: [] }),
    getIdentities: async () => ['AE0001', 'ae0002'],
  };
  const registry = createMilitaryRegistry({ source });
  assert.equal(registry.isMilitaryLayerActive(), false);
  assert.equal(
    registry.isMilitaryIcao('ae0001'),
    false,
    'empty before the first poll',
  );
  await registry.refreshMilitaryRegistryIfStale();
  assert.equal(registry.isMilitaryIcao('ae0001'), true);
  assert.equal(registry.isMilitaryIcao('AE0002'), true);
});

test('isLoaded is false until a poll has succeeded, and ageMs is infinite', () => {
  const registry = createMilitaryRegistry({
    source: {
      getSnapshot: async () => ({ records: [] }),
      getIdentities: async () => [],
    },
  });
  assert.equal(registry.isLoaded(), false);
  assert.equal(registry.ageMs(), Infinity);
});

test('a successful poll makes the registry loaded, even with no military aircraft', async () => {
  let t = 1_000_000;
  const registry = createMilitaryRegistry({
    source: {
      getSnapshot: async () => ({ records: [] }),
      getIdentities: async () => [],
    },
    now: () => t,
  });
  await registry.refreshMilitaryRegistryIfStale();
  assert.equal(registry.isLoaded(), true);
  t += 90_000;
  assert.equal(registry.ageMs(), 90_000);
});

test('a failing source never marks the registry loaded', async () => {
  const registry = createMilitaryRegistry({
    source: {
      getSnapshot: async () => ({ records: [] }),
      getIdentities: async () => {
        throw new Error('down');
      },
    },
  });
  await registry.refreshMilitaryRegistryIfStale();
  assert.equal(registry.isLoaded(), false);
});

test('with no source configured the registry is never loaded', async () => {
  const registry = createMilitaryRegistry({});
  await registry.refreshMilitaryRegistryIfStale();
  assert.equal(registry.isLoaded(), false);
  assert.equal(registry.ageMs(), Infinity);
});

test('dispose returns the registry to not loaded', async () => {
  const registry = createMilitaryRegistry({
    source: {
      getSnapshot: async () => ({ records: [] }),
      getIdentities: async () => ['abc123'],
    },
  });
  await registry.refreshMilitaryRegistryIfStale();
  registry.dispose();
  assert.equal(registry.isLoaded(), false);
});
