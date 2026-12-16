import { cellToLatLng, getResolution, greatCircleDistance } from 'h3-js';
import { smallCellsNear } from './gnssSmallHexes.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { gnssCellKey } from '../../src/layers/gnss/records.js';
import { createGnssWindowStore } from './gnssWindowStore.js';
import {
  gnssHistoryFileFromEnv,
  usableGnssHistoryFile,
} from './gnssHistoryFile.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
// Near Tel Aviv; all rows below land in one H3 cell.
const at = (hex, degraded = false) => ({
  hex,
  lat: 32.0,
  lon: 34.8,
  degraded,
});

// Starts exactly on an hour, so advancing never crosses a bucket by surprise.
function clocked() {
  let t = 1_000_000_800_000;
  return {
    now: () => t,
    advance: (ms) => (t += ms),
  };
}

const fresh = (clock) => createGnssWindowStore({ now: clock.now, salt: 's' });

test('aircraft seen in several snapshots of one hour count once per cell', () => {
  const clock = clocked();
  const store = fresh(clock);
  store.add([at('aaaaaa'), at('bbbbbb')], clock.now());
  clock.advance(10 * MIN);
  store.add([at('aaaaaa'), at('cccccc')], clock.now());
  const { cells } = store.view();
  assert.equal(cells.length, 1);
  assert.equal(cells[0].aircraft, 3);
});

test('an aircraft that stays across two hours counts once in each', () => {
  const clock = clocked();
  const store = fresh(clock);
  store.add([at('aaaaaa')], clock.now());
  clock.advance(HOUR);
  store.add([at('aaaaaa')], clock.now());
  assert.equal(store.view().cells[0].aircraft, 2);
});

test('the live view lasts 24 hours; the hour itself is kept for the past-day picks', () => {
  const clock = clocked();
  const store = fresh(clock);
  store.add([at('aaaaaa')], clock.now());
  clock.advance(23 * HOUR + 59 * MIN);
  assert.equal(store.view().cells[0].aircraft, 1);
  clock.advance(MIN + 1);
  assert.equal(store.view().cells.length, 0);
  assert.equal(store.size(), 1);
  clock.advance(4 * 24 * HOUR);
  store.view();
  assert.equal(store.size(), 0);
});

test('one degraded aircraft is not a flag; a medium or high hour is', () => {
  const clock = clocked();
  const store = fresh(clock);
  const clean = (n, tag) =>
    Array.from({ length: n }, (_, i) => at(`${tag}${i}`));
  // 1 of 10 degraded: gpsjam discounts one aircraft, so this hour is low.
  store.add([at('bad0', true), ...clean(9, 'ok')], clock.now());
  let [cell] = store.view().cells;
  assert.equal(cell.degraded, 1);
  assert.equal(cell.flaggedAgoMs, null);
  // Next hour, 3 of 10 degraded: 20 %, high.
  clock.advance(HOUR);
  store.add(
    [at('bad1', true), at('bad2', true), at('bad3', true), ...clean(7, 'ok')],
    clock.now(),
  );
  [cell] = store.view().cells;
  assert.equal(cell.flaggedAgoMs, 0);
  assert.equal(cell.observedAgoMs, 0);
});

test('tells "no planes since" apart from "newer reports looked fine"', () => {
  const clock = clocked();
  const store = fresh(clock);
  store.add([at('bad1', true), at('bad2', true), at('ok1')], clock.now());
  clock.advance(2 * HOUR);
  // No planes since: last flagged and last observed are the same moment.
  let [cell] = store.view().cells;
  assert.equal(cell.flaggedAgoMs, 2 * HOUR);
  assert.equal(cell.observedAgoMs, 2 * HOUR);
  // A clean report arrives: observed is newer than flagged.
  store.add([at('ok2')], clock.now());
  clock.advance(5 * MIN);
  [cell] = store.view().cells;
  assert.equal(cell.flaggedAgoMs, 2 * HOUR + 5 * MIN);
  assert.equal(cell.observedAgoMs, 5 * MIN);
});

test('recentLevel is the worst flagged hour in the last 3 hours (issue 23)', () => {
  const clock = clocked();
  const store = fresh(clock);
  const clean = (n, tag) =>
    Array.from({ length: n }, (_, i) => at(`${tag}${i}`));
  // Never flagged: null.
  store.add(clean(10, 'a'), clock.now());
  assert.equal(store.view().cells[0].recentLevel, null);
  // 2 of 50 degraded: 2 %, a medium hour.
  clock.advance(HOUR);
  store.add([at('m1', true), at('m2', true), ...clean(48, 'b')], clock.now());
  assert.equal(store.view().cells[0].recentLevel, 'medium');
  // 3 of 10 degraded: 20 %, a high hour; then a medium hour after it.
  clock.advance(HOUR);
  store.add([at('h1', true), at('h2', true), at('h3', true), ...clean(7, 'c')], clock.now());
  assert.equal(store.view().cells[0].recentLevel, 'high');
  clock.advance(HOUR);
  store.add([at('n1', true), at('n2', true), ...clean(48, 'd')], clock.now());
  // The newer hour is medium, but the high hour is still inside 3 hours.
  assert.equal(store.view().cells[0].recentLevel, 'high');
  // Exactly 3 hours after the high hour's report: still recent, as on the map.
  clock.advance(2 * HOUR);
  assert.equal(store.view().cells[0].recentLevel, 'high');
  // Past 3 hours the high hour drops out; the medium hour is 2 h 1 ms old.
  clock.advance(1);
  assert.equal(store.view().cells[0].recentLevel, 'medium');
  // Past 3 hours for every flagged hour: null, though flaggedAgoMs remains.
  clock.advance(HOUR);
  const [cell] = store.view().cells;
  assert.equal(cell.recentLevel, null);
  assert.equal(cell.flaggedAgoMs, 3 * HOUR + 1);
});

test('a snapshot older than the window, or too late for its hour, adds nothing', () => {
  const clock = clocked();
  const store = fresh(clock);
  store.add([at('aaaaaa')], clock.now() - 25 * HOUR);
  assert.equal(store.view().cells.length, 0);
  // Two hours late: that hour's dedupe keys are gone, so it cannot be counted.
  store.add([at('aaaaaa')], clock.now() - 2 * HOUR);
  assert.equal(store.view().cells.length, 0);
});

test('reports collecting until 24 hours have passed, then not', () => {
  const clock = clocked();
  const store = fresh(clock);
  assert.deepEqual(
    { filling: store.view().filling, filledMs: store.view().filledMs },
    { filling: true, filledMs: 0 },
  );
  store.add([at('aaaaaa')], clock.now());
  clock.advance(45 * MIN);
  assert.equal(store.view().filling, true);
  assert.equal(store.view().filledMs, 45 * MIN);
  clock.advance(24 * HOUR);
  assert.equal(store.view().filling, false);
  assert.equal(store.view().filledMs, 24 * HOUR);
  assert.equal(store.view().windowMs, 24 * HOUR);
});

test('no aircraft identifier or exact report time is returned', () => {
  const clock = clocked();
  const store = fresh(clock);
  store.add([at('abc123', true)], clock.now());
  const out = JSON.stringify(store.view());
  assert.ok(!out.includes('abc123'));
  assert.ok(!out.includes(String(clock.now())));
  assert.deepEqual(Object.keys(store.view().cells[0]).sort(), [
    'aircraft',
    'degraded',
    'flaggedAgoMs',
    'id',
    'observedAgoMs',
    'recentLevel',
  ]);
});

test('a busy full day is kept whole, with no size limit cutting it short', () => {
  const clock = clocked();
  const store = fresh(clock);
  // Hour 0 only: a cell no later traffic touches.
  const first = { lat: 29.3, lon: 32.3 };
  const firstCell = gnssCellKey(first.lat, first.lon);
  // A snapshot every 30 minutes, 800 aircraft each, spread over the region.
  const grid = [];
  for (let lat = 29.8; lat < 35.5; lat += 0.25)
    for (let lon = 32.8; lon < 37.5; lon += 0.25) grid.push({ lat, lon });
  let rows = 0;
  for (let step = 0; step < 24 * 2; step += 1) {
    const hour = Math.floor(step / 2);
    const snapshot = Array.from({ length: 800 }, (_, i) => ({
      hex: `h${hour}-${(i + step * 37) % 1600}`,
      ...(hour === 0 && i < 5 ? first : grid[i % grid.length]),
      degraded: i % 40 === 0,
    }));
    rows += snapshot.length;
    store.add(snapshot, clock.now());
    clock.advance(30 * MIN);
  }
  clock.advance(-30 * MIN); // 23.5 hours after the first snapshot
  const view = store.view();
  const cells = view.cells.length;
  console.log(
    `full day: ${rows} rows in, ${cells} cells, ${store.size()} hourly tallies held`,
  );
  assert.ok(view.cells.some((cell) => cell.id === firstCell));
  assert.ok(store.size() <= cells * 24);
});

// Ticket 13: history saved to disk survives a restart.

function tempFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gnss-history-'));
  test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'sub', 'gnss-history.json');
}

const saved = (clock, historyFile, salt, warn = () => {}) =>
  createGnssWindowStore({ now: clock.now, salt, historyFile, warn });

test('history survives a restart', () => {
  const clock = clocked();
  const file = tempFile();
  const before = saved(clock, file, 'one');
  before.add([at('aaaaaa'), at('bbbbbb', true)], clock.now());
  clock.advance(2 * HOUR);
  before.add([at('cccccc')], clock.now());
  const expected = before.view();
  const after = saved(clock, file, 'two');
  assert.deepEqual(after.view(), expected);
  assert.equal(after.view().cells[0].aircraft, 3);
  assert.equal(after.view().filling, true);
  assert.equal(after.view().filledMs, 2 * HOUR);
});

test('an aircraft seen before and after a restart in one hour counts once', () => {
  const clock = clocked();
  const file = tempFile();
  const before = saved(clock, file, 'one');
  before.add([at('aaaaaa', true), at('bbbbbb')], clock.now());
  clock.advance(5 * MIN);
  const after = saved(clock, file, 'two');
  after.add([at('aaaaaa', true)], clock.now());
  let cell = after.view().cells[0];
  assert.equal(cell.aircraft, 2);
  assert.equal(cell.degraded, 1);
  // New aircraft beyond the carried count still show.
  after.add([at('cccccc'), at('dddddd'), at('eeeeee')], clock.now());
  cell = after.view().cells[0];
  assert.equal(cell.aircraft, 4);
  assert.equal(cell.observedAgoMs, 0);
  // A later hour counts normally.
  clock.advance(HOUR);
  after.add([at('aaaaaa')], clock.now());
  assert.equal(after.view().cells[0].aircraft, 5);
});

test('stale hours are pruned on load', () => {
  const clock = clocked();
  const file = tempFile();
  const before = saved(clock, file, 'one');
  before.add([at('aaaaaa')], clock.now());
  clock.advance(5 * HOUR);
  before.add([at('bbbbbb')], clock.now());
  clock.advance(20 * HOUR);
  const after = saved(clock, file, 'two');
  assert.equal(after.view().cells[0].aircraft, 1);
  clock.advance(5 * HOUR);
  // Out of the live 24 hours: not counted, and not called a full window.
  const later = saved(clock, file, 'three');
  assert.equal(later.view().cells.length, 0);
  assert.equal(later.view().filledMs, 0);
  clock.advance(4 * 24 * HOUR);
  assert.equal(saved(clock, file, 'four').size(), 0);
});

test('a missing file is a quiet empty start', () => {
  const clock = clocked();
  const warnings = [];
  const store = saved(clock, tempFile(), 's', (m) => warnings.push(m));
  assert.equal(store.size(), 0);
  assert.equal(store.view().filledMs, 0);
  assert.deepEqual(warnings, []);
});

test('a broken or wrong-shape file is an empty start with a warning', () => {
  const clock = clocked();
  const file = tempFile();
  const good = saved(clock, file, 'one');
  good.add([at('aaaaaa')], clock.now());
  const valid = JSON.parse(fs.readFileSync(file, 'utf8'));
  const bad = [
    '{not json',
    '[]',
    JSON.stringify({ ...valid, version: 99 }),
    JSON.stringify({ ...valid, tallies: [{ ...valid.tallies[0], cell: 'x' }] }),
    JSON.stringify({ ...valid, tallies: [{ ...valid.tallies[0], degraded: 5 }] }),
    JSON.stringify({ ...valid, tallies: [{ ...valid.tallies[0], aircraft: -1 }] }),
  ];
  for (const text of bad) {
    fs.writeFileSync(file, text);
    const warnings = [];
    const store = saved(clock, file, 's', (m) => warnings.push(m));
    assert.equal(store.size(), 0, text);
    assert.equal(warnings.length, 1, text);
  }
});

test('no aircraft id, salt or dedupe key is written to disk', () => {
  const clock = clocked();
  const file = tempFile();
  const store = saved(clock, file, 'secret-salt');
  store.add([at('abc123'), at('def456', true)], clock.now());
  const text = fs.readFileSync(file, 'utf8');
  for (const word of ['abc123', 'def456', 'secret-salt', 'hex']) assert.ok(!text.includes(word), word);
  const data = JSON.parse(text);
  assert.deepEqual(Object.keys(data).sort(), ['savedAt', 'startedAt', 'tallies', 'version']);
  for (const t of data.tallies)
    assert.deepEqual(Object.keys(t).sort(), [
      'aircraft', 'cell', 'degraded', 'hour', 'lastDegradedAt', 'lastSeenAt',
    ]);
});

test('saves at most once a minute, and save() flushes', () => {
  const clock = clocked();
  const file = tempFile();
  const store = saved(clock, file, 's');
  store.add([at('aaaaaa')], clock.now());
  clock.advance(30_000);
  store.add([at('bbbbbb')], clock.now());
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8')).tallies[0].aircraft;
  assert.equal(read(), 1);
  assert.equal(store.save(), true);
  assert.equal(read(), 2);
  // Nothing new since: no write.
  assert.equal(store.save(), false);
});

test('a start and shutdown with no new evidence writes no file', () => {
  const clock = clocked();
  const file = tempFile();
  assert.equal(saved(clock, file, 's').save(), false);
  assert.equal(fs.existsSync(file), false);
});

test('without a history file nothing is written', () => {
  const clock = clocked();
  const store = fresh(clock);
  store.add([at('aaaaaa')], clock.now());
  assert.equal(store.save(), false);
});

test('the save path comes from GEV_GNSS_HISTORY_FILE', () => {
  const root = path.resolve('/srv/app');
  assert.equal(
    gnssHistoryFileFromEnv({}, root),
    path.join(root, '.gev-cache', 'gnss-history.json'),
  );
  assert.equal(gnssHistoryFileFromEnv({ GEV_GNSS_HISTORY_FILE: ' off ' }, root), null);
  assert.equal(
    gnssHistoryFileFromEnv({ GEV_GNSS_HISTORY_FILE: '/data/g.json' }, root),
    path.resolve(root, '/data/g.json'),
  );
  assert.equal(
    gnssHistoryFileFromEnv({ GEV_GNSS_HISTORY_FILE: 'x/g.json' }, root),
    path.join(root, 'x', 'g.json'),
  );
});

test('a hex under five aircraft so far that day is not sent', () => {
  let clock = Date.parse('2026-12-14T06:00:00Z');
  const store = createGnssWindowStore({
    now: () => clock,
    salt: 's',
    lateMs: 48 * 3600_000,
    cellsFor: smallCellsNear,
  });
  const two = (from) =>
    [from, from + 1].map((i) => ({ hex: `b${i}`, lat: 32, lon: 35, degraded: true }));
  store.add(two(0), Date.parse('2026-12-13T07:10:00Z'));
  store.add(two(2), Date.parse('2026-12-13T08:10:00Z'));
  store.add(two(4), Date.parse('2026-12-13T11:10:00Z'));
  const { hours } = store.recentDays().days['2026-12-13'];
  assert.deepEqual(hours[9], []);
  assert.deepEqual(hours[10], []);
  // Flagged in this hour (two degraded at once): zero hours ago.
  assert.deepEqual(hours[13][0].slice(1), [6, 6, 0]);
});

test('held hours of earlier Israel days come back as replay hours (issue 38)', () => {
  // 08:00 in Israel on 14 Dec.
  let clock = Date.parse('2026-12-14T06:00:00Z');
  const store = createGnssWindowStore({
    now: () => clock,
    salt: 's',
    lateMs: 24 * 3600_000,
    cellsFor: smallCellsNear,
  });
  const rows = (n) =>
    Array.from({ length: n }, (_, i) => ({ hex: `a${i}`, lat: 32, lon: 35, degraded: i === 0 }));
  store.add(rows(6), Date.parse('2026-12-13T07:10:00Z')); // yesterday 09:10
  store.add(rows(2), Date.parse('2026-12-13T08:10:00Z')); // yesterday 10:10
  store.add(rows(6), Date.parse('2026-12-13T22:30:00Z')); // today 00:30
  const { days } = store.recentDays();
  assert.deepEqual(Object.keys(days), ['2026-12-13']);
  const { hours, format } = days['2026-12-13'];
  assert.equal(format, 'gnss-replay-pack/2');
  assert.deepEqual(Object.keys(hours).sort(), ['10', '9']);
  // Counts run from the start of the day, as the live view counts them.
  assert.deepEqual(hours[9][0].slice(1), [6, 1]);
  assert.deepEqual(hours[10][0].slice(1), [8, 2]);
  assert.ok(!JSON.stringify(days).includes('a0'));
  // Three days later the 13th is "3 days ago" and still held; then it goes.
  clock = Date.parse('2026-12-16T21:30:00Z'); // 23:30 on 16 Dec
  assert.ok(store.recentDays().days['2026-12-13']);
  assert.equal(store.view().cells.length, 0);
  clock = Date.parse('2026-12-16T22:30:00Z'); // 00:30 on 17 Dec
  assert.equal(store.recentDays().days['2026-12-13'], undefined);
});

test('three days of history survive a restart', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gnss3-')), 'h.json');
  let clock = Date.parse('2026-12-11T06:00:00Z');
  const options = {
    now: () => clock,
    salt: 's',
    historyFile: file,
    cellsFor: smallCellsNear,
  };
  const first = createGnssWindowStore(options);
  first.add([at('aaaaaa')], clock);
  first.save();
  clock = Date.parse('2026-12-14T06:00:00Z');
  const second = createGnssWindowStore(options);
  assert.deepEqual(Object.keys(second.recentDays().days), ['2026-12-11']);
  // Old hours never leak into the live 24 hours.
  assert.equal(second.view().cells.length, 0);
});

test('history goes on the host volume when there is one, unless told otherwise', () => {
  const root = path.resolve('/app');
  const env = { RAILWAY_VOLUME_MOUNT_PATH: '/data' };
  assert.equal(gnssHistoryFileFromEnv(env, root), path.resolve('/data/gnss-history.json'));
  assert.equal(gnssHistoryFileFromEnv({ ...env, GEV_GNSS_HISTORY_FILE: 'off' }, root), null);
  assert.equal(
    gnssHistoryFileFromEnv({ ...env, GEV_GNSS_HISTORY_FILE: 'x.json' }, root),
    path.join(root, 'x.json'),
  );
});

test('an unwritable history folder falls back to the default and says so', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gnss-root-'));
  // A file where the folder should be: nothing can be created under it.
  const blocker = path.join(root, 'blocked');
  fs.writeFileSync(blocker, '');
  const warnings = [];
  const quiet = { warn: (m) => warnings.push(m), log: () => {} };
  const used = usableGnssHistoryFile(path.join(blocker, 'h.json'), root, quiet);
  assert.equal(used, path.join(root, '.gev-cache', 'gnss-history.json'));
  assert.match(warnings[0], /a redeploy erases/);
  const fine = path.join(root, 'vol', 'h.json');
  assert.equal(usableGnssHistoryFile(fine, root, quiet), fine);
  assert.equal(usableGnssHistoryFile(null, root, quiet), null);
});

test('small hexes: one aircraft counts in every hex within 20 km of it', () => {
  const clock = clocked();
  const store = createGnssWindowStore({
    now: clock.now,
    salt: 's',
    cellsFor: smallCellsNear,
  });
  store.add([at('aaaaaa')], clock.now());
  store.add([at('bbbbbb', true)], clock.now());
  const { cells } = store.view();
  assert.ok(cells.length > 2);
  const { lat, lon } = at('aaaaaa');
  for (const cell of cells) {
    assert.equal(getResolution(cell.id), 5);
    assert.equal(cell.aircraft, 2);
    assert.ok(greatCircleDistance([lat, lon], cellToLatLng(cell.id), 'km') <= 20);
  }
});

test('the last 24 hours come back from the saved history after a restart (issue 50)', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gnss24-')), 'h.res5.json');
  let clock = Date.parse('2026-12-14T15:10:00Z');
  const options = {
    now: () => clock,
    salt: 's',
    historyFile: file,
    cellsFor: smallCellsNear,
  };
  const rows = ['a1', 'a2', 'a3', 'a4', 'a5'].map((hex) => at(hex, true));
  const first = createGnssWindowStore(options);
  first.add(rows, clock);
  first.save();
  clock += 2 * HOUR;
  const before = first.last24Replay();
  // 23 hours back to the current one; 15:00 UTC is 17:00 in Israel.
  assert.equal(before.hourStarts.length, 24);
  assert.equal(before.clockHours[21], 17);
  assert.deepEqual(Object.keys(before.hours), ['21']);
  const second = createGnssWindowStore(options);
  assert.deepEqual(second.last24Replay(), before);
  clock += 24 * HOUR;
  assert.deepEqual(second.last24Replay().hours, {});
});
