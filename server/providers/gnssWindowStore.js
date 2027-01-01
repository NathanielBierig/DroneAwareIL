import { createHash, randomBytes } from 'node:crypto';
import { isValidCell } from 'h3-js';
import {
  readGnssHistoryFile,
  writeGnssHistoryFile,
} from './gnssHistoryFile.js';
import {
  GNSS_LIVE_WINDOW_MS,
  GNSS_WINDOW_MS,
  gnssCellKey,
  gnssIntegrityLevel,
} from '../../src/layers/gnss/records.js';
import { COVERAGE_MIN_AIRCRAFT } from '../../src/layers/gnss/coverage.js';
import {
  RECENT_DAYS_BACK,
  dayKeyBefore,
  israelDayKey,
  israelDayStartMs,
  israelHour,
} from '../../src/layers/gnss/recentDays.js';
import {
  replayPackGrid,
  smallReplayCellIds,
} from '../../src/layers/gnss/replay.js';

/** Length of one tally bucket. */
export const GNSS_HISTORY_BUCKET_MS = 60 * 60_000;
/** Whole Israel days kept before today, for the quick picks (issue 38). */
export const GNSS_HISTORY_PAST_DAYS = Math.max(...RECENT_DAYS_BACK);
/** Format version of the saved history file. */
export const GNSS_HISTORY_FILE_VERSION = 1;
/** Fewest milliseconds between two saves of the history file. */
const SAVE_EVERY_MS = 60_000;

const isCount = (n) => Number.isInteger(n) && n >= 0;
const isTime = (n) => Number.isFinite(n) && n > 0;

/**
 * Server-side GNSS history, kept as per-hex summaries (owner decision
 * 2026-12-10, ticket 9): the last 24 hours for the live view, and whole past
 * days for the quick picks (owner decision 2026-12-14, issue 38).
 *
 * For each H3 cell the store keeps one tally per hour: how many aircraft were
 * seen there, how many of them reported degraded integrity, and when the last
 * report and the last degraded report arrived. No aircraft identifier is kept
 * in the summaries, so they can be saved and reloaded as they are.
 *
 * Inside an hour each aircraft counts once per cell (once degraded, degraded
 * for that hour). To know that, the store holds salted aircraft keys for an
 * hour only while late snapshots can still land in it, then drops them. An
 * aircraft that stays in one cell across two hours counts once in each.
 *
 * "Flagged" means an hour whose tally reaches medium or high on
 * `gnssIntegrityLevel` (the gpsjam bands, which already discount one
 * aircraft), not a single degraded aircraft. A cell's last flagged time is
 * the last degraded report inside a flagged hour. The level word (low,
 * medium, high) is not scored per hour here: map and brief both take it from
 * the 24 h share (`gnssShare`, issue 56).
 *
 * The live view counts only hours that started within `windowMs`, so it spans
 * 23 to 24 hours. History is pruned by bucket start: hours from before the
 * Israel day `pastDays` days before today are dropped (72 hours plus today's).
 *
 * With `historyFile` set, the hourly summaries are saved there (at most once
 * a minute, after new evidence) and read back on start, so a restart keeps
 * the history (ticket 13). Only the summaries and the start time are
 * written: never the salt or the dedupe keys. A missing or broken file is an
 * empty start, and hours older than the window are dropped on load.
 *
 * The dedupe keys die with the process, so after a restart the store cannot
 * tell whether an aircraft in a still-open hour was already counted. Such an
 * hour keeps its loaded counts as a floor and counts afresh beside them; it
 * reports the larger of the two. That never counts an aircraft twice, and may
 * undercount an hour that spans a restart.
 *
 * @param {{
 *   windowMs?: number,
 *   pastDays?: number,
 *   now?: () => number,
 *   salt?: string,
 *   lateMs?: number,
 *   historyFile?: string|null,
 *   warn?: (...args: unknown[]) => void,
 * }} [options]
 */
export function createGnssWindowStore({
  windowMs = GNSS_LIVE_WINDOW_MS,
  pastDays = GNSS_HISTORY_PAST_DAYS,
  now = () => Date.now(),
  salt = randomBytes(16).toString('hex'),
  // How old a snapshot may be when it arrives; the proxy rejects older ones.
  lateMs = GNSS_WINDOW_MS,
  // Absolute path to save history at; null keeps it in memory only.
  historyFile = null,
  // The hexes one aircraft report counts in.
  cellsFor = (row) => [gnssCellKey(row.lat, row.lon)],
  saveEveryMs = SAVE_EVERY_MS,
  warn = (...args) => console.warn(...args),
} = {}) {
  /**
   * Plain, saveable summaries: cell id -> hour start -> tally. `carried`, set
   * only on an hour still open when it was loaded, holds the counts from
   * before the restart (see above).
   * @type {Map<string, Map<number, {aircraft: number, degraded: number, lastSeenAt: number, lastDegradedAt: number|null, carried?: {aircraft: number, degraded: number}}>>}
   */
  const cells = new Map();
  /**
   * Short-lived dedupe keys, never returned: hour start -> "cell|key" -> degraded.
   * @type {Map<number, Map<string, boolean>>}
   */
  const open = new Map();
  /** First time evidence entered the store; null until then. */
  let startedAt = null;

  const hide = (hex) =>
    createHash('sha256').update(`${salt}|${hex}`).digest('hex').slice(0, 16);
  const hourOf = (ms) =>
    Math.floor(ms / GNSS_HISTORY_BUCKET_MS) * GNSS_HISTORY_BUCKET_MS;
  const isClosed = (hour, at) => at >= hour + GNSS_HISTORY_BUCKET_MS + lateMs;

  /** A tally's counts, allowing for counts carried over a restart. */
  const countsOf = (tally) => ({
    aircraft: Math.max(tally.aircraft, tally.carried?.aircraft ?? 0),
    degraded: Math.max(tally.degraded, tally.carried?.degraded ?? 0),
  });

  // Worked out once per Israel day: the oldest moment still kept.
  let keptDay = null;
  let keptDayStart = 0;
  function keepFrom(at) {
    const day = dayKeyBefore(israelDayKey(at), pastDays);
    if (day !== keptDay) {
      keptDay = day;
      keptDayStart = israelDayStartMs(day);
    }
    return Math.min(keptDayStart, at - windowMs);
  }

  function prune(at) {
    const from = keepFrom(at);
    for (const [id, hours] of cells) {
      for (const hour of hours.keys()) if (hour < from) hours.delete(hour);
      if (hours.size === 0) cells.delete(id);
    }
    for (const hour of open.keys()) if (isClosed(hour, at)) open.delete(hour);
  }

  /** Plain data to save: summaries and start time, no ids, no salt. */
  function snapshot() {
    const tallies = [];
    for (const [cell, hours] of cells)
      for (const [hour, tally] of hours)
        tallies.push({
          cell,
          hour,
          ...countsOf(tally),
          lastSeenAt: tally.lastSeenAt,
          lastDegradedAt: tally.lastDegradedAt,
        });
    return {
      version: GNSS_HISTORY_FILE_VERSION,
      savedAt: now(),
      startedAt,
      tallies,
    };
  }

  /** Validated tallies from saved data, or null if its shape is wrong. */
  function readTallies(data, at) {
    if (
      !data ||
      typeof data !== 'object' ||
      data.version !== GNSS_HISTORY_FILE_VERSION ||
      !Array.isArray(data.tallies)
    )
      return null;
    const out = [];
    for (const t of data.tallies) {
      if (
        !t ||
        typeof t.cell !== 'string' ||
        !isValidCell(t.cell) ||
        !isTime(t.hour) ||
        t.hour % GNSS_HISTORY_BUCKET_MS !== 0 ||
        !isCount(t.aircraft) ||
        !isCount(t.degraded) ||
        t.degraded > t.aircraft ||
        !isTime(t.lastSeenAt) ||
        !(t.lastDegradedAt === null || isTime(t.lastDegradedAt))
      )
        return null;
      // Stale or future hours are dropped, not treated as a broken file.
      if (t.hour < keepFrom(at) || t.hour > at) continue;
      if (t.aircraft === 0) continue;
      out.push(t);
    }
    return out;
  }

  function load() {
    const data = readGnssHistoryFile(historyFile, warn);
    if (data === null) return;
    const at = now();
    const tallies = readTallies(data, at);
    if (tallies === null) {
      warn(
        `[gnss-history] ${historyFile} has an unexpected shape; starting empty`,
      );
      return;
    }
    let earliest = Infinity;
    for (const t of tallies) {
      let hours = cells.get(t.cell);
      if (!hours) cells.set(t.cell, (hours = new Map()));
      // A clock that went backwards must not leave times in the future.
      const lastSeenAt = Math.min(t.lastSeenAt, at);
      const lastDegradedAt =
        t.lastDegradedAt === null ? null : Math.min(t.lastDegradedAt, at);
      const counts = { aircraft: t.aircraft, degraded: t.degraded };
      hours.set(
        t.hour,
        isClosed(t.hour, at)
          ? { ...counts, lastSeenAt, lastDegradedAt }
          : {
              aircraft: 0,
              degraded: 0,
              lastSeenAt,
              lastDegradedAt,
              carried: counts,
            },
      );
      // Only the live window's hours count towards how full it is.
      if (at - t.hour <= windowMs) earliest = Math.min(earliest, t.hour);
    }
    if (earliest === Infinity) return;
    const saved = data.startedAt;
    startedAt = Math.max(
      isTime(saved) && saved <= at ? saved : earliest,
      at - windowMs,
    );
  }

  let lastSavedAt = -Infinity;
  // Unsaved evidence; a shutdown with nothing new writes nothing.
  let dirty = false;
  function save(at = now()) {
    if (!historyFile || !dirty) return false;
    prune(at);
    lastSavedAt = at;
    dirty = !writeGnssHistoryFile(historyFile, snapshot(), warn);
    return !dirty;
  }

  if (historyFile) load();

  /**
   * The small-hex replay of some held hours (issue 48), in the shape of
   * src/layers/gnss/replay.js: at the end of each hour, the counts of the
   * hours so far, as the live view counts them. `slots` is `[key, hourStart]`
   * in time order; an hour with no tally at all is left out.
   */
  function dayReplay(slots) {
    const place = new Map(smallReplayCellIds().map((id, i) => [id, i]));
    const sums = new Map();
    const hours = {};
    for (const [key, start] of slots) {
      let recorded = false;
      for (const [id, byHour] of cells) {
        const tally = byHour.get(start);
        if (!tally || !place.has(id)) continue;
        recorded = true;
        const counts = countsOf(tally);
        let sum = sums.get(id);
        if (!sum)
          sums.set(id, (sum = { aircraft: 0, degraded: 0, flagged: null }));
        sum.aircraft += counts.aircraft;
        sum.degraded += counts.degraded;
        const { level } = gnssIntegrityLevel(counts.aircraft, counts.degraded);
        if (level !== 'low' && tally.lastDegradedAt != null)
          sum.flagged = start;
      }
      if (!recorded) continue;
      hours[key] = [...sums]
        .filter(([, sum]) => sum.aircraft >= COVERAGE_MIN_AIRCRAFT)
        .map(([id, { aircraft, degraded, flagged }]) => [
          place.get(id),
          aircraft,
          degraded,
          ...(flagged === null
            ? []
            : [Math.round((start - flagged) / GNSS_HISTORY_BUCKET_MS)]),
        ])
        .sort((a, b) => a[0] - b[0]);
    }
    return { ...replayPackGrid(), hours };
  }

  return {
    dayReplay,

    windowMs,

    /**
     * Fold a fresh snapshot in.
     *
     * @param {{hex: string, lat: number, lon: number, degraded: boolean}[]} rows
     * @param {number} observedAt When the upstream snapshot was observed (ms).
     */
    add(rows, observedAt) {
      const at = now();
      if (startedAt === null) startedAt = at;
      prune(at);
      const seenAt = Math.min(
        Number.isFinite(observedAt) ? observedAt : at,
        at,
      );
      const hour = hourOf(seenAt);
      // Too old for the window, or its hour's dedupe keys are already gone.
      if (at - hour > windowMs || isClosed(hour, at)) return;
      let keys = open.get(hour);
      if (!keys) open.set(hour, (keys = new Map()));
      for (const row of rows || []) {
        if (!Number.isFinite(row?.lat) || !Number.isFinite(row?.lon)) continue;
        const id = hide(row.hex);
        for (const cell of cellsFor(row)) {
          let hours = cells.get(cell);
          if (!hours) cells.set(cell, (hours = new Map()));
          let tally = hours.get(hour);
          if (!tally)
            hours.set(
              hour,
              (tally = {
                aircraft: 0,
                degraded: 0,
                lastSeenAt: seenAt,
                lastDegradedAt: null,
              }),
            );
          const key = `${cell}|${id}`;
          const was = keys.get(key);
          if (was === undefined) tally.aircraft += 1;
          if (row.degraded && was !== true) tally.degraded += 1;
          keys.set(key, was === true || row.degraded === true);
          tally.lastSeenAt = Math.max(tally.lastSeenAt, seenAt);
          if (row.degraded)
            tally.lastDegradedAt = Math.max(
              tally.lastDegradedAt ?? seenAt,
              seenAt,
            );
        }
      }
      dirty = true;
      if (historyFile && at - lastSavedAt >= saveEveryMs) save(at);
    },

    /** Save history now (no-op without `historyFile`). Never throws. */
    save: () => save(),

    /**
     * What the browser needs: per-cell totals for the last 24 hours, how long
     * ago each cell was last flagged and last observed (measured on this
     * server's clock, so the browser never compares clocks), and how long the
     * store has been collecting. Prunes first. No aircraft identifier and no
     * exact report time is returned.
     */
    view() {
      const at = now();
      prune(at);
      const filledMs = startedAt === null ? 0 : Math.max(0, at - startedAt);
      const out = [];
      for (const [id, hours] of cells) {
        let aircraft = 0;
        let degraded = 0;
        let lastSeenAt = -Infinity;
        let lastFlaggedAt = -Infinity;
        for (const [hour, tally] of hours) {
          // Older hours are kept for the past-day picks, not for "live".
          if (at - hour > windowMs) continue;
          const counts = countsOf(tally);
          aircraft += counts.aircraft;
          degraded += counts.degraded;
          lastSeenAt = Math.max(lastSeenAt, tally.lastSeenAt);
          if (tally.lastDegradedAt == null) continue;
          const { level } = gnssIntegrityLevel(
            counts.aircraft,
            counts.degraded,
          );
          if (level === 'low') continue;
          lastFlaggedAt = Math.max(lastFlaggedAt, tally.lastDegradedAt);
        }
        if (aircraft === 0) continue;
        out.push({
          id,
          aircraft,
          degraded,
          flaggedAgoMs: Number.isFinite(lastFlaggedAt)
            ? Math.max(0, at - lastFlaggedAt)
            : null,
          observedAgoMs: Math.max(0, at - lastSeenAt),
        });
      }
      return {
        windowMs,
        filledMs: Math.min(filledMs, windowMs),
        filling: filledMs < windowMs,
        cells: out.sort((a, b) => a.id.localeCompare(b.id)),
      };
    },

    /**
     * The days before today that are still held (issue 38), each as a
     * small-hex replay keyed by Israel clock hour. Meant for the small store.
     */
    recentDays() {
      const at = now();
      prune(at);
      const today = israelDayKey(at);
      const starts = new Set();
      for (const byHour of cells.values())
        for (const start of byHour.keys()) starts.add(start);
      const slots = new Map();
      for (const start of [...starts].sort((a, b) => a - b)) {
        const day = israelDayKey(start);
        if (day >= today) continue;
        if (!slots.has(day)) slots.set(day, []);
        slots.get(day).push([israelHour(start), start]);
      }
      const days = {};
      for (const [day, list] of slots) days[day] = { day, ...dayReplay(list) };
      return { days };
    },

    /**
     * The last 24 hours as a small-hex replay (issue 50: the live events
     * list). Hours are keyed 0 (oldest) to 23 (the current one); `clockHours`
     * gives each one's Israel clock hour and `hourStarts` its start (ms), so
     * the browser can say "17:00 to 19:00" and how long ago. Built from the
     * held tallies, so it comes back from the saved history after a restart.
     * Meant for the small store.
     */
    last24Replay() {
      const at = now();
      prune(at);
      const first = hourOf(at) - 23 * GNSS_HISTORY_BUCKET_MS;
      const hourStarts = Array.from(
        { length: 24 },
        (_, i) => first + i * GNSS_HISTORY_BUCKET_MS,
      );
      return {
        ...dayReplay(hourStarts.map((start, i) => [i, start])),
        clockHours: hourStarts.map((start) => israelHour(start)),
        hourStarts,
      };
    },

    /** Every held tally of the hours that started within `spanMs`, added up. */
    total(spanMs) {
      const at = now();
      prune(at);
      const sum = { aircraft: 0, degraded: 0 };
      for (const hours of cells.values())
        for (const [hour, tally] of hours) {
          if (at - hour > spanMs) continue;
          const counts = countsOf(tally);
          sum.aircraft += counts.aircraft;
          sum.degraded += counts.degraded;
        }
      return sum;
    },

    /** Number of hourly tallies held (the store's size). */
    size: () => {
      let n = 0;
      for (const hours of cells.values()) n += hours.size;
      return n;
    },
  };
}
