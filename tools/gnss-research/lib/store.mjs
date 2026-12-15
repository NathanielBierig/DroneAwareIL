// A small SQLite store of ADS-B navigation-quality observations, for research.
// Kept outside the repo (C:\dev\data). Node-only; uses the built-in node:sqlite.
import { DatabaseSync } from 'node:sqlite';
import { cellToLatLng, latLngToCell } from 'h3-js';
import { GNSS_H3_RESOLUTION } from '../../../src/layers/gnss/records.js';
import { regionOf } from '../regions.mjs';
import { isDegraded } from './classify.mjs';

/** Cells with fewer unique aircraft than this are flagged, never dropped. */
export const LOW_SAMPLE_AIRCRAFT = 10;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS obs (
    day TEXT NOT NULL,
    region TEXT NOT NULL,
    icao TEXT NOT NULL,
    t REAL NOT NULL,
    hour INTEGER NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    altFt REAL,
    type TEXT NOT NULL,
    version INTEGER,
    nic INTEGER,
    nacp INTEGER,
    degraded INTEGER NOT NULL,
    cell TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS obs_day_region_cell ON obs (day, region, cell);
  CREATE TABLE IF NOT EXISTS jumps (
    day TEXT NOT NULL,
    region TEXT NOT NULL,
    icao TEXT NOT NULL,
    t REAL NOT NULL,
    dt REAL NOT NULL,
    km REAL NOT NULL,
    speed REAL NOT NULL,
    fromLat REAL NOT NULL,
    fromLon REAL NOT NULL,
    toLat REAL NOT NULL,
    toLon REAL NOT NULL,
    gs REAL
  );
  CREATE INDEX IF NOT EXISTS jumps_day_region ON jumps (day, region);
  CREATE TABLE IF NOT EXISTS pairstats (
    day TEXT NOT NULL,
    region TEXT NOT NULL,
    pairs INTEGER NOT NULL,
    aircraft INTEGER NOT NULL,
    PRIMARY KEY (day, region)
  );
`;

// The classifier population: ADS-B (not MLAT or TIS-B) at DO-260 version 1 or 2.
// An unknown version is kept, as in the go/no-go scan.
const CLASSIFIED = `type = 'adsb_icao' AND (version IS NULL OR version IN (1, 2))`;

/**
 * Open (creating if needed) a store. Use ':memory:' for tests.
 *
 * @param {string} path
 * @param {{readOnly?: boolean}} [options] A read-only store never changes the
 *   file, its schema or its journal mode, so it is safe beside a running ingest.
 */
export function openStore(path, { readOnly = false } = {}) {
  const db = new DatabaseSync(path, { readOnly });
  // Wait for a competing writer instead of failing, and let readers and a
  // writer coexist (the ingest runs while reports read the same file).
  db.exec('PRAGMA busy_timeout = 30000');
  if (!readOnly) {
    if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
    db.exec(SCHEMA);
  }
  const insert = db.prepare(
    `INSERT INTO obs (day, region, icao, t, hour, lat, lon, altFt, type, version, nic, nacp, degraded, cell)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  return {
    /**
     * Replace one day's rows. Rows outside both regions are dropped. Runs in
     * one transaction, so calling it again with the same rows changes nothing.
     * @returns {number} rows stored
     */
    addDay(day, rows) {
      let stored = 0;
      db.exec('BEGIN');
      try {
        db.prepare('DELETE FROM obs WHERE day = ?').run(day);
        for (const row of rows) {
          const region = regionOf(row.lat, row.lon);
          if (!region) continue;
          insert.run(
            day,
            region,
            row.icao,
            row.t,
            Math.floor(row.t / 3600) % 24,
            row.lat,
            row.lon,
            row.altFt ?? null,
            row.type,
            row.version ?? null,
            row.nic ?? null,
            row.nacp ?? null,
            isDegraded(row) ? 1 : 0,
            latLngToCell(row.lat, row.lon, GNSS_H3_RESOLUTION),
          );
          stored += 1;
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return stored;
    },

    /**
     * Replace one day's position-jump events and pair counts (the denominator
     * of the jump rate). Runs in one transaction; repeating it changes nothing.
     */
    addJumps(day, { jumps, pairsByRegion }) {
      db.exec('BEGIN');
      try {
        db.prepare('DELETE FROM jumps WHERE day = ?').run(day);
        db.prepare('DELETE FROM pairstats WHERE day = ?').run(day);
        const addJump = db.prepare(
          `INSERT INTO jumps (day, region, icao, t, dt, km, speed, fromLat, fromLon, toLat, toLon, gs)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const j of jumps)
          addJump.run(day, j.region, j.icao, j.t, j.dt, j.km, j.speed, j.fromLat, j.fromLon, j.toLat, j.toLon, j.gs ?? null);
        const addPairs = db.prepare(
          'INSERT INTO pairstats (day, region, pairs, aircraft) VALUES (?, ?, ?, ?)',
        );
        for (const [region, { pairs, aircraft }] of Object.entries(pairsByRegion))
          addPairs.run(day, region, pairs, aircraft);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },

    /** Pairs, aircraft, jumps and jumping aircraft for a day and region. */
    jumpRate(day, region) {
      const stats = db
        .prepare('SELECT pairs, aircraft FROM pairstats WHERE day = ? AND region = ?')
        .get(day, region) ?? { pairs: 0, aircraft: 0 };
      const j = db
        .prepare(
          'SELECT COUNT(*) AS jumps, COUNT(DISTINCT icao) AS jumpAircraft FROM jumps WHERE day = ? AND region = ?',
        )
        .get(day, region);
      return {
        pairs: stats.pairs,
        aircraft: stats.aircraft,
        jumps: j.jumps,
        jumpAircraft: j.jumpAircraft,
      };
    },

    /**
     * Places where jump endpoints pile up. Each jump adds one event to the
     * grid cell of its start and one to the cell of its end (once if both
     * are in the same cell). A fixed-point source that relocates aircraft to
     * one place makes a strong attractor; it says where, not why.
     *
     * @returns {{lat: number, lon: number, events: number, aircraft: number}[]}
     */
    attractors(day, region, { gridDeg = 0.1, minEvents = 3, minAircraft = 2 } = {}) {
      const rows = db
        .prepare(
          'SELECT icao, fromLat, fromLon, toLat, toLon FROM jumps WHERE day = ? AND region = ?',
        )
        .all(day, region);
      const snap = (v) => Number((Math.round(v / gridDeg) * gridDeg).toFixed(4));
      const cells = new Map();
      const bump = (lat, lon, icao) => {
        const key = `${snap(lat)},${snap(lon)}`;
        const c = cells.get(key) ?? { lat: snap(lat), lon: snap(lon), events: 0, ac: new Set() };
        c.events += 1;
        c.ac.add(icao);
        cells.set(key, c);
      };
      for (const r of rows) {
        const a = `${snap(r.fromLat)},${snap(r.fromLon)}`;
        const b = `${snap(r.toLat)},${snap(r.toLon)}`;
        bump(r.fromLat, r.fromLon, r.icao);
        if (a !== b) bump(r.toLat, r.toLon, r.icao);
      }
      return [...cells.values()]
        .map((c) => ({ lat: c.lat, lon: c.lon, events: c.events, aircraft: c.ac.size }))
        .filter((c) => c.events >= minEvents && c.aircraft >= minAircraft)
        .sort((x, y) => y.events - x.events || y.aircraft - x.aircraft);
    },

    /** Both ends of every jump for a day and region. */
    jumpEndpoints(day, region) {
      return db
        .prepare(
          'SELECT icao, fromLat, fromLon, toLat, toLon FROM jumps WHERE day = ? AND region = ?',
        )
        .all(day, region);
    },

    /** Days that have rows, oldest first. */
    days() {
      return db
        .prepare('SELECT DISTINCT day FROM obs ORDER BY day')
        .all()
        .map((r) => r.day);
    },

    /**
     * One day's classified observations for a region, row by row: aircraft
     * identifier, UTC hour, H3 cell and whether the row was degraded. Only for
     * building aggregated replay packs; the identifiers never leave the build.
     * @returns {{icao: string, hour: number, cell: string, degraded: number}[]}
     */
    replayRows(day, region) {
      return db
        .prepare(
          `SELECT icao, hour, cell, degraded
             FROM obs
            WHERE day = ? AND region = ? AND ${CLASSIFIED}`,
        )
        .all(day, region)
        .map(({ icao, hour, cell, degraded }) => ({ icao, hour, cell, degraded }));
    },

    /** One day's reports as the live feed carries them, for the replay packs. */
    reportRows(day, region) {
      return db
        .prepare(
          `SELECT icao, t, lat, lon, altFt, type, version, nic, nacp
             FROM obs WHERE day = ? AND region = ? ORDER BY t`,
        )
        .all(day, region);
    },

    /**
     * One day's ADS-B reports with positions, for the position-cluster summary
     * (MLAT positions are computed, not reported, so they are left out). The
     * identifiers never leave the build.
     * @returns {{icao: string, hour: number, lat: number, lon: number, altFt: number|null}[]}
     */
    positionRows(day, region) {
      return db
        .prepare(
          `SELECT icao, hour, lat, lon, altFt
             FROM obs
            WHERE day = ? AND region = ? AND type = 'adsb_icao'`,
        )
        .all(day, region)
        .map(({ icao, hour, lat, lon, altFt }) => ({ icao, hour, lat, lon, altFt }));
    },

    /** Where and when every jump of a day and region landed. */
    jumpLandings(day, region) {
      return db
        .prepare('SELECT icao, t, toLat, toLon FROM jumps WHERE day = ? AND region = ?')
        .all(day, region)
        .map(({ icao, t, toLat, toLon }) => ({ icao, t, toLat, toLon }));
    },

    /** Rows stored for a day (all types). */
    count(day) {
      return db.prepare('SELECT COUNT(*) AS n FROM obs WHERE day = ?').get(day).n;
    },

    /**
     * One day's H3 cells for a region: unique aircraft, how many were bad at
     * any point, and the gpsjam percent `100 * max(0, bad - 1) / total`.
     * Highest percent first.
     */
    cellDay(day, region) {
      const rows = db
        .prepare(
          `SELECT cell,
                  COUNT(DISTINCT icao) AS total,
                  COUNT(DISTINCT CASE WHEN degraded = 1 THEN icao END) AS bad
             FROM obs
            WHERE day = ? AND region = ? AND ${CLASSIFIED}
            GROUP BY cell`,
        )
        .all(day, region);
      return rows
        .map(({ cell, total, bad }) => {
          const [lat, lon] = cellToLatLng(cell);
          return {
            cell,
            lat,
            lon,
            total,
            bad,
            percent: (100 * Math.max(0, bad - 1)) / total,
            lowSample: total < LOW_SAMPLE_AIRCRAFT,
          };
        })
        .sort((a, b) => b.percent - a.percent || a.cell.localeCompare(b.cell));
    },

    /** Unique aircraft and bad aircraft per cell per UTC hour. */
    cellHour(day, region) {
      return db
        .prepare(
          `SELECT hour, cell,
                  COUNT(DISTINCT icao) AS total,
                  COUNT(DISTINCT CASE WHEN degraded = 1 THEN icao END) AS bad
             FROM obs
            WHERE day = ? AND region = ? AND ${CLASSIFIED}
            GROUP BY hour, cell
            ORDER BY hour, cell`,
        )
        .all(day, region);
    },

    /** The SQLite journal mode, for tests. */
    journalMode() {
      return db.prepare('PRAGMA journal_mode').get().journal_mode;
    },

    close() {
      db.close();
    },
  };
}
