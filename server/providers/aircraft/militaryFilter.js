import { normalizeAdsbLolPointResponse } from '../../../src/data/adsbLolFallback.js';
import { militaryFilterStatement } from '../../../src/sources/live/militaryFilter.js';

// Hard rule (CLAUDE.md): no military aircraft leaves this server, nor any sign
// of which aircraft were left out. Everything here stays in memory: never log,
// save or send it.

/** How long an aircraft stays hidden after the feed last marked it. */
const REMEMBER_MS = 24 * 60 * 60_000;
/** Lowercase aircraft id -> when a read last marked it. */
const marked = new Map();

const idOf = (aircraft) =>
  String(aircraft?.hex ?? '')
    .trim()
    .toLowerCase();

/**
 * adsb.lol marks military aircraft in bit 1 of `dbFlags`, and leaves the field
 * out when no bit is set. A value that cannot be read counts as marked.
 */
export function isMilitaryRecord(aircraft) {
  const flags = aircraft?.dbFlags;
  if (flags === undefined || flags === null) return false;
  return !Number.isInteger(flags) || (flags & 1) === 1;
}

/** Note the aircraft a read marks, so a later read without the mark still hides them. */
export function rememberMilitary(aircraft, now = Date.now()) {
  for (const row of aircraft)
    if (isMilitaryRecord(row)) marked.set(idOf(row), now);
  for (const [id, at] of marked) if (now - at > REMEMBER_MS) marked.delete(id);
}

/**
 * An adsb.lol read as the /api/flights body, without military aircraft. The
 * one place that writes the filter statement, so no body can carry it
 * unfiltered. Throws on a read without an aircraft list: never "no aircraft".
 * @param {object} payload adsb.lol v2 answer.
 * @param {number} readAtMs When it was read, for an answer without its own time.
 */
export function civilSnapshot(payload, readAtMs) {
  if (!Array.isArray(payload?.ac)) throw new Error('invalid_snapshot');
  rememberMilitary(payload.ac);
  const snapshot = normalizeAdsbLolPointResponse({
    ...payload,
    now: payload.now ?? readAtMs,
    ac: payload.ac.filter(
      (row) => !isMilitaryRecord(row) && !marked.has(idOf(row)),
    ),
  });
  return {
    ...snapshot,
    civilOnly: militaryFilterStatement(snapshot.time),
  };
}
