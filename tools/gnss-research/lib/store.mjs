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
`;

// The classifier population: ADS-B (not MLAT or TIS-B) at DO-260 version 1 or 2.
// An unknown version is kept, as in the go/no-go scan.
const CLASSIFIED = `type = 'adsb_icao' AND (version IS NULL OR version IN (1, 2))`;

/**
 * Open (creating if needed) a store. Use ':memory:' for tests.
 *
 * @param {string} path
 */
export function openStore(path) {
  const db = new DatabaseSync(path);
  db.exec(SCHEMA);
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

    /** Days that have rows, oldest first. */
    days() {
      return db
        .prepare('SELECT DISTINCT day FROM obs ORDER BY day')
        .all()
        .map((r) => r.day);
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

    close() {
      db.close();
    },
  };
}
