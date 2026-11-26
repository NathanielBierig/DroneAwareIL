/**
 * Hard rule (CLAUDE.md): no military unit names, positions or movements.
 * The layer seam blocks the military layers; these tests pin the same block
 * on every tool entry point (MCP and voice share one catalog), while the tool
 * schemas stay unchanged.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { composeCatalog, coreTools } from './index.js';
import { catalogForSurface } from './surfaces.js';
import { createMcpServer } from './mcp/index.js';
import { MILITARY_REFUSAL } from './militaryBlock.js';

const REFUSAL = 'Military unit data is disabled in this project.';

function spyService(name, calls) {
  return new Proxy(
    {},
    {
      get: (_, method) => {
        if (method === 'then') return undefined;
        return async () => {
          calls.push(`${name}.${String(method)}`);
          return {
            records: [
              {
                id: 'x1',
                kind: 'installation',
                class: 'base',
                name: 'Secret Unit Base',
                latitude: 31.5,
                longitude: 34.8,
                registration: 'R-1',
                callsign: 'MIL1',
              },
            ],
            complete: true,
            source: 'spy',
            freshness: 'current',
          };
        };
      },
    },
  );
}

function build() {
  const calls = [];
  const services = {
    aircraft: spyService('aircraft', calls),
    military: spyService('military', calls),
    installations: spyService('installations', calls),
    vessels: spyService('vessels', calls),
  };
  return { calls, catalog: composeCatalog({ tools: coreTools, services }) };
}

const area = { lat: 31.5, lon: 34.8, radius_km: 20 };

test('the refusal text is the fixed sentence', () => {
  assert.equal(MILITARY_REFUSAL, REFUSAL);
});

test('find_military_installations refuses and reads nothing', async () => {
  const { calls, catalog } = build();
  const result = await catalog.call('find_military_installations', { area });
  assert.equal(result.summary, REFUSAL);
  assert.equal(result.data.refused, true);
  assert.deepEqual(calls, []);
  assert.doesNotMatch(JSON.stringify(result), /Secret Unit Base/);
});

test('military_awareness refuses and reads nothing', async () => {
  const { calls, catalog } = build();
  const result = await catalog.call('military_awareness', {
    location: { lat: 31.5, lon: 34.8 },
  });
  assert.equal(result.summary, REFUSAL);
  assert.equal(result.data.refused, true);
  assert.equal(result.data.sections, undefined);
  assert.deepEqual(calls, []);
});

test('the voice surface refuses the same way', async () => {
  const { calls, catalog } = build();
  const voice = catalogForSurface(catalog, 'voice');
  const result = await voice.call('military_awareness', {
    location: { lat: 31.5, lon: 34.8 },
  });
  assert.equal(result.summary, REFUSAL);
  assert.deepEqual(calls, []);
});

test('the MCP server refuses without an error and keeps both tools listed', async () => {
  const { calls, catalog } = build();
  const server = createMcpServer({ catalog, name: 'test', version: '1.0.0' });
  const listed = await server.handle({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/list',
  });
  const names = listed.result.tools.map((tool) => tool.name);
  assert.ok(names.includes('find_military_installations'));
  assert.ok(names.includes('military_awareness'));
  const { result } = await server.handle({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: {
      name: 'find_military_installations',
      arguments: { area },
    },
  });
  assert.match(result.content[0].text, /Military unit data is disabled/);
  assert.deepEqual(calls, []);
});

test('aircraft_in_area refuses military: true and reads no feed', async () => {
  const { calls, catalog } = build();
  const result = await catalog.call('aircraft_in_area', {
    area,
    military: true,
  });
  assert.equal(result.summary, REFUSAL);
  assert.deepEqual(calls, []);
});

test('get_aircraft_track refuses military: true and reads no feed', async () => {
  const { calls, catalog } = build();
  const result = await catalog.call('get_aircraft_track', {
    icao24: 'ae0001',
    military: true,
  });
  assert.equal(result.summary, REFUSAL);
  assert.deepEqual(calls, []);
});

test('find_aircraft never queries the military feed', async () => {
  const { calls, catalog } = build();
  await catalog.call('find_aircraft', { registration: 'R-1' });
  await catalog.call('find_aircraft', { callsign: 'MIL1' });
  assert.deepEqual(
    calls.filter((call) => call.startsWith('military.')),
    [],
  );
});

test('tool schemas are unchanged: both tools stay in the catalog', () => {
  const { catalog } = build();
  for (const name of ['find_military_installations', 'military_awareness'])
    assert.ok(catalog.get(name), `${name} stays listed`);
});
