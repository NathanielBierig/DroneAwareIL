import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createGnssWindowStore } from '../../../server/providers/gnssWindowStore.js';
import { smallCellsNear } from '../../../server/providers/gnssSmallHexes.js';
import { shareKind } from '../../../src/layers/gnss/look.js';
import {
  GNSS_CLASSIFIER,
  cellsFromTallies,
  normalizeGnssAircraft,
} from '../../../src/layers/gnss/records.js';
import {
  REPLAY_PACK_FORMAT,
  replayCells,
  smallReplayCellIds,
} from '../../../src/layers/gnss/replay.js';
import { buildReplayPack } from './replayPack.mjs';

const meta = { day: '2023-10-16', region: 'israel' };
const DAY_START = Date.parse('2023-10-16T00:00:00Z') / 1000;
const report = (icao, t, degraded = false) => ({
  icao,
  t,
  lat: 32,
  lon: 34.9,
  altFt: 30000,
  type: 'adsb_icao',
  version: 2,
  nic: degraded ? 0 : 8,
  nacp: degraded ? 0 : 10,
});
/** `n` aircraft read at one time of the day, the first `bad` degraded. */
const crowd = (n, bad, t = DAY_START + 7 * 3600, prefix = 'ac00') =>
  Array.from({ length: n }, (_, i) => report(`${prefix}${i.toString(16).padStart(2, '0')}`, t, i < bad));

test('the pack names its format, day, grid, rule, source and licence', () => {
  const pack = buildReplayPack(crowd(6, 0), meta);
  assert.equal(pack.format, REPLAY_PACK_FORMAT);
  assert.equal(pack.day, '2023-10-16');
  assert.equal(pack.region, 'israel');
  assert.equal(pack.h3Resolution, 5);
  assert.equal(pack.radiusKm, 20);
  assert.equal(pack.cells, smallReplayCellIds().length);
  assert.equal(pack.classifier, GNSS_CLASSIFIER.id);
  assert.match(pack.licence, /ODbL/);
  assert.match(pack.source, /adsb\.lol/);
  assert.match(pack.limits, /history, not live/i);
});

test('a hex appears once five aircraft were counted since the day began', () => {
  const pack = buildReplayPack(
    [...crowd(3, 0), ...crowd(2, 0, DAY_START + 9 * 3600, 'bb00')],
    meta,
  );
  assert.deepEqual(pack.hours[7], []);
  assert.equal(replayCells(pack, 9)[0].aircraft, 5);
});

test('no aircraft identifier and no report time appears in the pack', () => {
  const text = JSON.stringify(
    buildReplayPack(crowd(6, 2, DAY_START + 7 * 3600, 'abc1'), meta),
  );
  assert.doesNotMatch(text, /abc1|1697/);
});

test('an injected exclusion drops matching aircraft before counting', () => {
  const pack = buildReplayPack(crowd(7, 0), meta, {
    exclude: (icao) => icao === 'ac0000' || icao === 'ac0001',
  });
  assert.equal(replayCells(pack, 7)[0].aircraft, 5);
  assert.equal(pack.excluded, 2);
});

test('bad input fails loudly: no day, no icao, a report from another day', () => {
  assert.throws(() => buildReplayPack([], { region: 'israel' }), /day/);
  assert.throws(() => buildReplayPack([report('', DAY_START)], meta), /icao/);
  assert.throws(
    () => buildReplayPack([report('a', DAY_START - 5)], meta),
    /not from 2023-10-16/,
  );
});

test('each replay hour equals what the live map would show at its end', () => {
  const fixture = JSON.parse(
    readFileSync(
      new URL(
        '../../../src/data/testFixtures/gnss-2023-10-16-0600z.json',
        import.meta.url,
      ),
    ),
  );
  const rows = fixture.reads.flatMap(([offset, list]) =>
    list.map(([id, lat, lon, version, nic, nacp]) => ({
      icao: id.toString(16).padStart(6, '0'),
      t: fixture.start + offset,
      lat,
      lon,
      altFt: 30000,
      type: 'adsb_icao',
      version,
      nic,
      nacp,
    })),
  );
  const pack = buildReplayPack(rows, meta);

  let compared = 0;
  for (const hour of [6, 7, 8]) {
    const end = (DAY_START + (hour + 1) * 3600) * 1000 - 1;
    let clock = 0;
    const live = createGnssWindowStore({
      now: () => clock,
      cellsFor: smallCellsNear,
      pastDays: 0,
    });
    for (const [offset] of fixture.reads) {
      clock = (fixture.start + offset) * 1000;
      if (clock > end) break;
      const read = rows.filter((r) => r.t === fixture.start + offset);
      live.add(
        normalizeGnssAircraft({
          ac: read.map((r) => ({
            hex: r.icao,
            type: r.type,
            version: r.version,
            alt_baro: r.altFt,
            lat: r.lat,
            lon: r.lon,
            nic: r.nic,
            nac_p: r.nacp,
            seen_pos: 0,
          })),
        }),
        clock,
      );
    }
    clock = end;
    const seen = live.view().cells.filter((c) => c.aircraft >= 5);
    const ago = new Map(seen.map((c) => [c.id, c.flaggedAgoMs]));
    const look = (cells, agoOf) =>
      cells
        .map((c) => [c.id, c.aircraft, c.degraded, shareKind(c, agoOf(c))])
        .sort(([a], [b]) => a.localeCompare(b));
    assert.deepEqual(
      look(replayCells(pack, hour), (c) => c.flaggedAgoMs),
      look(cellsFromTallies(seen), (c) => ago.get(c.id)),
    );
    compared += seen.length;
  }
  assert.ok(compared > 50, `hexes compared: ${compared}`);
});
