/**
 * Builds src/data/gnss-receivers/*.json from downloaded station files:
 * node tools/gnss-research/ground-receivers.mjs <folder>
 *
 * normals.json: each receiver's usual signal by satellite height, used live.
 * recorded.json: the replay days, judged against the weeks around that year.
 * It also prints the false alarm rate at the quiet control stations.
 * The folder holds the archive's files as they are (docs/research/ground-receivers.md).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  readEquipment,
  readGpsSignals,
} from '../../src/sources/groundReceivers/crinex.js';
import { readGpsOrbits } from '../../src/sources/groundReceivers/orbit.js';
import {
  learnNormal,
  readingsOf,
  weakMinutes,
} from '../../src/sources/groundReceivers/signal.js';
import {
  RECEIVERS,
  dayOfYear,
} from '../../src/sources/groundReceivers/stations.js';

const folder = process.argv[2];
const only = process.argv[3]; // one station a process: the runs are independent
const CONTROLS = [
  ['NICO00CYP', 35.14099, 33.39645, 190],
  ['ZIM200CHE', 46.877098, 7.465039, 956],
  ['WTZR00DEU', 49.144199, 12.87891, 666],
].map(([name, lat, lon, heightM]) => ({
  id: name.slice(0, 4),
  lat,
  lon,
  heightM,
  control: true,
  file: (year, day) => `${name}_R_${year}${day}0000_01D_30S_MO.crx.gz`,
}));
/** Normal days, then the days judged against them. None is in both. */
const PERIODS = [
  { normal: ['2023-08-28', '2023-09-17'], judge: ['2023-09-18', '2023-10-16'] },
  { normal: ['2025-05-22', '2025-06-12'], judge: ['2025-06-13'] },
  { normal: ['2026-11-14', '2026-12-06'], judge: [], live: true },
];

const DAY_MS = 86_400_000;
const start = (iso) => Date.parse(`${iso}T00:00:00Z`);
const range = (from, to) => {
  const days = [];
  for (let at = start(from); at <= start(to); at += DAY_MS)
    days.push(new Date(at).toISOString().slice(0, 10));
  return days;
};
const unzip = (name) =>
  zlib.gunzipSync(fs.readFileSync(path.join(folder, name))).toString('latin1');

const equipment = {}; // station and day -> receiver and antenna
const files = new Set(fs.readdirSync(folder));
function readingsFor(station, iso) {
  const { year, day } = dayOfYear(iso);
  const nav = `BRDC00WRD_R_${year}${day}0000_01D_MN.rnx.gz`;
  const file = station.file(year, day);
  if (!files.has(file) || !files.has(nav)) return [];
  const text = unzip(file);
  (equipment[station.id] ??= {})[iso] = readEquipment(text);
  return readingsOf(readGpsSignals(text), readGpsOrbits(unzip(nav)), station);
}

for (const station of [...RECEIVERS, ...CONTROLS]) {
  if (only && station.id !== only) continue;
  const result = { id: station.id, recorded: {} };
  for (const { normal, judge, live } of PERIODS) {
    if (station.control && !live) continue;
    equipment[station.id] = {};
    const learned = range(...normal);
    const readings = learned.flatMap((iso) => readingsFor(station, iso));
    if (!readings.length) continue;
    const usual = learnNormal(readings);
    const pairs = () => new Set(Object.values(equipment[station.id]));
    if (pairs().size > 1) throw new Error(`${station.id}: ${[...pairs()]}`);
    if (live)
      Object.assign(result, { normal: usual, equipment: [...pairs()][0] });
    // Six days before the normal period ends are judged too, live: 20 Nov is a
    // replay day inside it. A median over weeks barely moves for one day.
    const days = live ? range('2026-11-14', '2026-12-28') : judge;
    for (const iso of days) {
      const minutes = weakMinutes(readingsFor(station, iso), usual, start(iso));
      if (pairs().size > 1) throw new Error(`${station.id} changed: ${iso}`);
      if (minutes.some((m) => m !== null)) result.recorded[iso] = minutes;
    }
  }
  fs.writeFileSync(
    path.join(folder, `result-${station.id}.json`),
    JSON.stringify(result),
  );
  const hours = Object.values(result.recorded)
    .flat()
    .filter((m) => m !== null);
  console.log(
    station.id,
    station.control ? 'control' : 'Israel',
    `${hours.filter((m) => m > 0).length} of ${hours.length} hours flagged`,
  );
}

// Once every station has run: the two files the map uses.
if (only === undefined || only === 'pack') {
  const read = (id) =>
    JSON.parse(fs.readFileSync(path.join(folder, `result-${id}.json`)));
  const save = (name, value) =>
    fs.writeFileSync(
      new URL(`../../src/data/gnss-receivers/${name}`, import.meta.url),
      `${JSON.stringify(value, null, 1)}\n`,
    );
  const results = RECEIVERS.map(({ id }) => read(id));
  save(
    'normals.json',
    Object.fromEntries(
      results.map(({ id, normal, equipment: pair }) => [
        id,
        { equipment: pair, normal },
      ]),
    ),
  );
  const replayDays = ['2023-09-18', '2023-10-16', '2025-06-13', '2026-11-20'];
  save(
    'recorded.json',
    Object.fromEntries(
      replayDays.map((iso) => [
        iso,
        Object.fromEntries(
          results.map(({ id, recorded }) => [id, recorded[iso] ?? null]),
        ),
      ]),
    ),
  );
}
