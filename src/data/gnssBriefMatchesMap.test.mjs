// Issue 56: the brief and the map give ONE GNSS answer for the same hex.
// A recorded three hours with known interference (2023-10-16) runs through the
// live server route; then, for every small hex the map draws, the brief read
// at that hex's centre must name the same level the map shades it by.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { cellToLatLng } from 'h3-js';
import { gnssIntegrityProxy } from '../../server/providers/gnssIntegrity.js';
import { assessBriefing } from '../briefing/engine.js';
import { gnssAround } from '../briefing/inputs.js';
import { conditionTiles } from '../briefing/levels.js';
import { COVERAGE_MIN_AIRCRAFT } from '../layers/gnss/coverage.js';
import { shareKind } from '../layers/gnss/look.js';
import { cellsFromTallies } from '../layers/gnss/records.js';

const fixture = JSON.parse(
  readFileSync(
    new URL('./testFixtures/gnss-2023-10-16-0600z.json', import.meta.url),
  ),
);

async function smallWindow() {
  let clock = 0;
  let ac = [];
  let handler;
  gnssIntegrityProxy({
    now: () => clock,
    monotonicNow: () => clock,
    fetchImpl: async () => Response.json({ now: clock, ac }),
  }).configureServer({
    middlewares: { use: (_path, callback) => (handler = callback) },
  });
  let callers = 0;
  const get = async (url) => {
    let body;
    await handler(
      {
        url,
        method: 'GET',
        headers: {},
        socket: { remoteAddress: `10.0.${(callers >> 8) & 255}.${callers++ & 255}` },
      },
      { writeHead() {}, end: (text) => (body = text) },
    );
    return JSON.parse(body);
  };
  for (const [offset, rows] of fixture.reads) {
    clock = (fixture.start + offset) * 1000;
    ac = rows.map(([id, lat, lon, version, nic, nacp]) => ({
      hex: id.toString(16).padStart(6, '0'),
      type: 'adsb_icao',
      version,
      alt_baro: 30000,
      lat,
      lon,
      nic,
      nac_p: nacp,
      seen_pos: 0,
    }));
    await get('/?lat=31&lon=35');
  }
  return (await get('/?lat=31&lon=35&res=5')).window;
}

/** What the map shows for a hex, as level words. */
const MAP_LEVEL = {
  'share-high': 'high',
  'share-mid': 'medium',
  'share-low': 'low',
};

test('for every drawn hex the brief names the level the map shades it by (issue 56)', async () => {
  const window = await smallWindow();
  assert.equal(window.resolution, 5);
  // The map draws a small hex only with enough aircraft.
  const drawn = cellsFromTallies(
    window.cells.filter((c) => c.aircraft >= COVERAGE_MIN_AIRCRAFT),
  );
  const seen = new Set();
  for (const cell of drawn) {
    const raw = window.cells.find((c) => c.id === cell.id);
    const kind = shareKind(cell, raw.flaggedAgoMs);
    seen.add(kind);
    const [lat, lon] = cellToLatLng(cell.id);
    const gnss = gnssAround(window.cells, lat, lon, {
      ageMs: 0,
      resolution: window.resolution,
    });
    const brief = assessBriefing({
      now: 0,
      altitudeM: 120,
      gnss,
      weather: null,
      aircraft: 'small-quad',
    });
    const tile = conditionTiles(brief)[0];
    const reason = brief.reasons.find((r) => r.component === 'gnss');
    const where = `${cell.id}: ${cell.aircraft} aircraft, ${cell.degraded} low, ${cell.percentDegraded}%, map ${kind}`;
    assert.equal(gnss.percent, cell.percentDegraded, where);
    if (MAP_LEVEL[kind]) {
      // Drawn solid ("Last 3 h"): same level word, and NO-GO only at high.
      assert.equal(gnss.look, 'recent', where);
      assert.equal(tile.level, MAP_LEVEL[kind], where);
      assert.equal(
        reason.severity,
        kind === 'share-high' ? 'no-go' : 'caution',
        where,
      );
    } else {
      // Striped or outline only: never a current level, never NO-GO.
      assert.notEqual(gnss.look, 'recent', where);
      assert.notEqual(reason.severity, 'no-go', where);
      assert.notEqual(tile.level, 'high', where);
    }
  }
  // The recorded morning has every solid tier, so each branch above ran.
  for (const kind of ['share-high', 'share-mid', 'share-low', 'share-normal'])
    assert.ok(seen.has(kind), `no ${kind} hex in the recording`);
});
